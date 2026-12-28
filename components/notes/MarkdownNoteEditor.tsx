"use client";

import React, { useEffect, useRef } from "react";
import {
  Bold,
  CheckSquare,
  Code,
  Heading2,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Quote,
  RemoveFormatting,
  Strikethrough,
  Underline,
} from "lucide-react";
import { Tooltip } from "@/components/ui/Tooltip";

interface MarkdownNoteEditorProps {
  value: string;
  onChange: (next: string) => void;
  onPaste?: (e: React.ClipboardEvent<HTMLDivElement>) => void;
  placeholder?: string;
  rows?: number;
}

function isSafeHref(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("/") || trimmed.startsWith("#")) return true;
  try {
    const parsed = new URL(trimmed);
    return (
      parsed.protocol === "https:" ||
      parsed.protocol === "http:" ||
      parsed.protocol === "mailto:"
    );
  } catch {
    return false;
  }
}

/**
 * Safely populates an element with inline markdown (**bold**, *italic*, ~~strike~~,
 * __underline__, `code`, [label](url)) using DOM APIs only (zero innerHTML / XSS).
 */
function appendInlineNodes(target: HTMLElement, text: string) {
  const tokenRe =
    /(\*\*[^*]+\*\*|__[^_]+__|~~[^~]+~~|`[^`]+`|\*[^*\n]+\*|\[[^\]]+\]\([^)]+\))/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > lastIdx) {
      target.appendChild(document.createTextNode(text.slice(lastIdx, match.index)));
    }
    const token = match[0];

    if (token.startsWith("**") && token.endsWith("**")) {
      const el = document.createElement("strong");
      el.textContent = token.slice(2, -2);
      target.appendChild(el);
    } else if (token.startsWith("__") && token.endsWith("__")) {
      const el = document.createElement("u");
      el.textContent = token.slice(2, -2);
      target.appendChild(el);
    } else if (token.startsWith("~~") && token.endsWith("~~")) {
      const el = document.createElement("s");
      el.textContent = token.slice(2, -2);
      target.appendChild(el);
    } else if (token.startsWith("`") && token.endsWith("`")) {
      const el = document.createElement("code");
      el.className = "rounded bg-[#1E1A16] border border-[#2C2621] px-1.5 py-0.5 font-mono text-[12px] text-[#FDBA74]";
      el.textContent = token.slice(1, -1);
      target.appendChild(el);
    } else if (token.startsWith("*") && token.endsWith("*")) {
      const el = document.createElement("em");
      el.textContent = token.slice(1, -1);
      target.appendChild(el);
    } else if (token.startsWith("[")) {
      const linkMatch = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (linkMatch && isSafeHref(linkMatch[2])) {
        const a = document.createElement("a");
        a.href = linkMatch[2].trim();
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.className = "text-[#FB923C] underline decoration-[#FB923C]/50 hover:text-[#FDBA74]";
        a.textContent = linkMatch[1];
        target.appendChild(a);
      } else {
        target.appendChild(document.createTextNode(token));
      }
    } else {
      target.appendChild(document.createTextNode(token));
    }
    lastIdx = tokenRe.lastIndex;
  }

  if (lastIdx < text.length) {
    target.appendChild(document.createTextNode(text.slice(lastIdx)));
  }
}

function createChecklistRow(checked: boolean, text: string): HTMLDivElement {
  const row = document.createElement("div");
  row.setAttribute("data-checklist", "true");
  row.className = "flex items-start gap-2 my-1";

  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.checked = checked;
  checkbox.contentEditable = "false";
  checkbox.className = "mt-1 h-3.5 w-3.5 shrink-0 accent-[#F97316] cursor-pointer select-none";

  const label = document.createElement("span");
  label.className = checked ? "flex-1 min-w-0 line-through text-zinc-500 outline-none" : "flex-1 min-w-0 outline-none";
  if (text) {
    appendInlineNodes(label, text);
  } else {
    label.appendChild(document.createElement("br"));
  }

  row.appendChild(checkbox);
  row.appendChild(label);
  return row;
}

/**
 * Parses stored Markdown / plain text into safe DOM nodes inside the editor root.
 */
function renderMarkdownIntoRoot(root: HTMLElement, markdown: string) {
  root.textContent = "";
  const lines = (markdown || "").replace(/\r\n/g, "\n").split("\n");
  let currentUl: HTMLUListElement | null = null;
  let currentOl: HTMLOListElement | null = null;

  const closeLists = () => {
    currentUl = null;
    currentOl = null;
  };

  for (const line of lines) {
    const trimmed = line.trim();

    if (!trimmed) {
      closeLists();
      const p = document.createElement("p");
      p.appendChild(document.createElement("br"));
      root.appendChild(p);
      continue;
    }

    if (/^---+$/.test(trimmed)) {
      closeLists();
      const hr = document.createElement("hr");
      hr.className = "my-3 border-[#2C2621]";
      root.appendChild(hr);
      continue;
    }

    const headingMatch = line.match(/^(#{1,3})\s+(.*)$/);
    if (headingMatch) {
      closeLists();
      const level = headingMatch[1].length;
      const tag = level === 1 ? "h1" : level === 2 ? "h2" : "h3";
      const h = document.createElement(tag);
      h.className =
        level === 1
          ? "text-lg font-extrabold text-white mt-2 mb-1"
          : level === 2
          ? "text-base font-bold text-white mt-2 mb-1"
          : "text-sm font-bold text-zinc-100 mt-1.5 mb-0.5";
      appendInlineNodes(h, headingMatch[2]);
      root.appendChild(h);
      continue;
    }

    const checkMatch = line.match(/^\s*-\s\[([ xX])\]\s?(.*)$/);
    if (checkMatch) {
      closeLists();
      root.appendChild(
        createChecklistRow(checkMatch[1].toLowerCase() === "x", checkMatch[2])
      );
      continue;
    }

    const quoteMatch = line.match(/^>\s?(.*)$/);
    if (quoteMatch) {
      closeLists();
      const bq = document.createElement("blockquote");
      bq.className = "my-1 border-l-2 border-[#F97316]/60 bg-[#F97316]/5 pl-3 py-1 italic text-zinc-300";
      appendInlineNodes(bq, quoteMatch[1]);
      root.appendChild(bq);
      continue;
    }

    const olMatch = line.match(/^\s*\d+\.\s+(.*)$/);
    if (olMatch) {
      currentUl = null;
      if (!currentOl) {
        currentOl = document.createElement("ol");
        currentOl.className = "list-decimal pl-6 my-1 space-y-0.5";
        root.appendChild(currentOl);
      }
      const li = document.createElement("li");
      appendInlineNodes(li, olMatch[1]);
      currentOl.appendChild(li);
      continue;
    }

    const ulMatch = line.match(/^\s*[-*•]\s+(.*)$/);
    if (ulMatch) {
      currentOl = null;
      if (!currentUl) {
        currentUl = document.createElement("ul");
        currentUl.className = "list-disc pl-6 my-1 space-y-0.5";
        root.appendChild(currentUl);
      }
      const li = document.createElement("li");
      appendInlineNodes(li, ulMatch[1]);
      currentUl.appendChild(li);
      continue;
    }

    closeLists();
    const p = document.createElement("p");
    appendInlineNodes(p, line);
    root.appendChild(p);
  }
}

function serializeInline(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return (node.textContent || "").replace(/\u00a0/g, " ");
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return "";
  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();
  if (tag === "br") return "";
  const inner = Array.from(el.childNodes).map(serializeInline).join("");
  if (!inner) return "";

  if (tag === "strong" || tag === "b") return `**${inner}**`;
  if (tag === "em" || tag === "i") return `*${inner}*`;
  if (tag === "u") return `__${inner}__`;
  if (tag === "s" || tag === "strike" || tag === "del") return `~~${inner}~~`;
  if (tag === "code") return `\`${inner}\``;
  if (tag === "a") {
    const href = el.getAttribute("href") || "";
    return isSafeHref(href) ? `[${inner}](${href})` : inner;
  }
  return inner;
}

/**
 * Serializes the editor DOM back into clean, human-readable Markdown for DB storage,
 * sidebar previews, search, and AI story conversion.
 */
function serializeRootToMarkdown(root: HTMLElement): string {
  const lines: string[] = [];

  for (const child of Array.from(root.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      const txt = (child.textContent || "").replace(/\u00a0/g, " ").trim();
      if (txt) lines.push(txt);
      continue;
    }
    if (child.nodeType !== Node.ELEMENT_NODE) continue;
    const el = child as HTMLElement;
    const tag = el.tagName.toLowerCase();

    if (el.getAttribute("data-checklist") === "true") {
      const checkbox = el.querySelector('input[type="checkbox"]') as HTMLInputElement | null;
      const span = el.querySelector("span");
      const text = span ? serializeInline(span).trim() : "";
      lines.push(`- [${checkbox?.checked ? "x" : " "}] ${text}`);
      continue;
    }

    if (tag === "hr") {
      lines.push("---");
      continue;
    }
    if (tag === "h1") {
      lines.push(`# ${Array.from(el.childNodes).map(serializeInline).join("").trim()}`);
      continue;
    }
    if (tag === "h2") {
      lines.push(`## ${Array.from(el.childNodes).map(serializeInline).join("").trim()}`);
      continue;
    }
    if (tag === "h3") {
      lines.push(`### ${Array.from(el.childNodes).map(serializeInline).join("").trim()}`);
      continue;
    }
    if (tag === "blockquote") {
      const text = Array.from(el.childNodes).map(serializeInline).join("").trim();
      lines.push(`> ${text}`);
      continue;
    }
    if (tag === "ul") {
      for (const li of Array.from(el.children)) {
        lines.push(`- ${Array.from(li.childNodes).map(serializeInline).join("").trim()}`);
      }
      continue;
    }
    if (tag === "ol") {
      Array.from(el.children).forEach((li, i) => {
        lines.push(`${i + 1}. ${Array.from(li.childNodes).map(serializeInline).join("").trim()}`);
      });
      continue;
    }
    if (tag === "pre") {
      lines.push("```", el.textContent || "", "```");
      continue;
    }

    const txt = Array.from(el.childNodes).map(serializeInline).join("");
    lines.push(txt);
  }

  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd();
}

export function MarkdownNoteEditor({
  value,
  onChange,
  onPaste,
  placeholder = "Start writing your note...",
}: MarkdownNoteEditorProps) {
  const editorRef = useRef<HTMLDivElement>(null);
  const lastEmittedRef = useRef<string | null>(null);

  // Sync external note switches / loads into the WYSIWYG DOM without fighting active typing
  useEffect(() => {
    const root = editorRef.current;
    if (!root) return;
    if (lastEmittedRef.current === value) return;
    renderMarkdownIntoRoot(root, value || "");
    lastEmittedRef.current = value || "";
  }, [value]);

  const emitChange = () => {
    const root = editorRef.current;
    if (!root) return;
    const md = serializeRootToMarkdown(root);
    lastEmittedRef.current = md;
    onChange(md);
  };

  const exec = (command: string, val?: string) => {
    const root = editorRef.current;
    if (!root) return;
    root.focus();
    document.execCommand(command, false, val);
    emitChange();
  };

  const insertChecklistItem = () => {
    const root = editorRef.current;
    if (!root) return;
    root.focus();
    const sel = window.getSelection();
    const selectedText = sel && !sel.isCollapsed ? sel.toString().trim() : "";
    const row = createChecklistRow(false, selectedText);

    if (sel && sel.rangeCount > 0) {
      const range = sel.getRangeAt(0);
      let block: Node | null = range.startContainer;
      while (block && block.parentNode !== root) {
        block = block.parentNode;
      }
      if (block && block.parentNode === root) {
        if (selectedText && block.nodeType === Node.ELEMENT_NODE) {
          root.replaceChild(row, block);
        } else {
          root.insertBefore(row, block.nextSibling);
        }
      } else {
        root.appendChild(row);
      }
    } else {
      root.appendChild(row);
    }

    const span = row.querySelector("span");
    if (span) {
      const newRange = document.createRange();
      newRange.selectNodeContents(span);
      newRange.collapse(false);
      sel?.removeAllRanges();
      sel?.addRange(newRange);
    }
    emitChange();
  };

  const toggleBlock = (tag: "h2" | "blockquote" | "p") => {
    const root = editorRef.current;
    if (!root) return;
    root.focus();
    document.execCommand("formatBlock", false, tag === "blockquote" ? "BLOCKQUOTE" : tag.toUpperCase());
    emitChange();
  };

  const insertInlineCode = () => {
    const root = editorRef.current;
    if (!root) return;
    root.focus();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const text = sel.toString() || "code";
    const range = sel.getRangeAt(0);
    range.deleteContents();
    const code = document.createElement("code");
    code.className = "rounded bg-[#1E1A16] border border-[#2C2621] px-1.5 py-0.5 font-mono text-[12px] text-[#FDBA74]";
    code.textContent = text;
    range.insertNode(code);
    range.setStartAfter(code);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
    emitChange();
  };

  const insertLink = () => {
    const root = editorRef.current;
    if (!root) return;
    const raw = window.prompt("Enter URL (https://...)");
    if (!raw) return;
    const url = raw.trim();
    if (!isSafeHref(url)) return;
    root.focus();
    document.execCommand("createLink", false, url);
    const links = root.querySelectorAll("a");
    links.forEach((a) => {
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.className = "text-[#FB923C] underline decoration-[#FB923C]/50 hover:text-[#FDBA74]";
    });
    emitChange();
  };

  const insertDivider = () => {
    const root = editorRef.current;
    if (!root) return;
    root.focus();
    const hr = document.createElement("hr");
    hr.className = "my-3 border-[#2C2621]";
    const p = document.createElement("p");
    p.appendChild(document.createElement("br"));

    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
      let block: Node | null = sel.getRangeAt(0).startContainer;
      while (block && block.parentNode !== root) block = block.parentNode;
      if (block && block.parentNode === root) {
        root.insertBefore(hr, block.nextSibling);
        root.insertBefore(p, hr.nextSibling);
      } else {
        root.appendChild(hr);
        root.appendChild(p);
      }
    } else {
      root.appendChild(hr);
      root.appendChild(p);
    }
    const r = document.createRange();
    r.setStart(p, 0);
    r.collapse(true);
    sel?.removeAllRanges();
    sel?.addRange(r);
    emitChange();
  };

  const handleEditorClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.tagName === "INPUT" && (target as HTMLInputElement).type === "checkbox") {
      const checked = (target as HTMLInputElement).checked;
      const span = target.parentElement?.querySelector("span");
      if (span) {
        span.className = checked
          ? "flex-1 min-w-0 line-through text-zinc-500 outline-none"
          : "flex-1 min-w-0 outline-none";
      }
      emitChange();
    }
  };

  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey) {
      const k = e.key.toLowerCase();
      if (k === "b") {
        e.preventDefault();
        exec("bold");
        return;
      }
      if (k === "i") {
        e.preventDefault();
        exec("italic");
        return;
      }
      if (k === "u") {
        e.preventDefault();
        exec("underline");
        return;
      }
      if (k === "k") {
        e.preventDefault();
        insertLink();
        return;
      }
    }

    // Enter inside a checklist item creates a new checklist row below (or exits if empty)
    if (e.key === "Enter" && !e.shiftKey) {
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) return;
      let node: Node | null = sel.getRangeAt(0).startContainer;
      while (node && node !== editorRef.current) {
        if (
          node.nodeType === Node.ELEMENT_NODE &&
          (node as HTMLElement).getAttribute("data-checklist") === "true"
        ) {
          e.preventDefault();
          const rowEl = node as HTMLElement;
          const span = rowEl.querySelector("span");
          const text = (span?.textContent || "").trim();
          const root = editorRef.current;
          if (!root) return;

          if (!text) {
            const p = document.createElement("p");
            p.appendChild(document.createElement("br"));
            root.replaceChild(p, rowEl);
            const r = document.createRange();
            r.setStart(p, 0);
            r.collapse(true);
            sel.removeAllRanges();
            sel.addRange(r);
          } else {
            const newRow = createChecklistRow(false, "");
            root.insertBefore(newRow, rowEl.nextSibling);
            const newSpan = newRow.querySelector("span");
            if (newSpan) {
              const r = document.createRange();
              r.setStart(newSpan, 0);
              r.collapse(true);
              sel.removeAllRanges();
              sel.addRange(r);
            }
          }
          emitChange();
          return;
        }
        node = node.parentNode;
      }
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    // Let parent handle image/screenshot pastes
    const hasImage = Array.from(e.clipboardData?.items || []).some((item) =>
      item.type.startsWith("image/")
    );
    if (hasImage) {
      onPaste?.(e);
      return;
    }
    // Strip untrusted HTML on text paste — insert safe plain text only
    e.preventDefault();
    const plain = e.clipboardData?.getData("text/plain") || "";
    document.execCommand("insertText", false, plain);
    emitChange();
  };

  const toolBtn =
    "grid h-7 w-7 place-items-center rounded-lg text-zinc-400 hover:bg-[#241F1B] hover:text-zinc-100 transition cursor-pointer";

  const preventBlur = (fn: () => void) => (e: React.MouseEvent) => {
    e.preventDefault();
    fn();
  };

  return (
    <div className="flex flex-1 flex-col rounded-xl border border-[#26211D] bg-[#0B0A09] transition focus-within:border-[#F97316]/55 focus-within:ring-2 focus-within:ring-[#F97316]/15">
      {/* Live WYSIWYG Formatting Toolbar */}
      <div className="flex flex-wrap items-center gap-0.5 border-b border-[#221E1A] bg-[#12100E] px-2.5 py-1.5 rounded-t-xl">
        <Tooltip content="Bold (Ctrl+B)">
          <button type="button" onMouseDown={preventBlur(() => exec("bold"))} className={toolBtn} aria-label="Bold">
            <Bold size={14} />
          </button>
        </Tooltip>
        <Tooltip content="Italic (Ctrl+I)">
          <button type="button" onMouseDown={preventBlur(() => exec("italic"))} className={toolBtn} aria-label="Italic">
            <Italic size={14} />
          </button>
        </Tooltip>
        <Tooltip content="Underline (Ctrl+U)">
          <button type="button" onMouseDown={preventBlur(() => exec("underline"))} className={toolBtn} aria-label="Underline">
            <Underline size={14} />
          </button>
        </Tooltip>
        <Tooltip content="Strikethrough">
          <button type="button" onMouseDown={preventBlur(() => exec("strikeThrough"))} className={toolBtn} aria-label="Strikethrough">
            <Strikethrough size={14} />
          </button>
        </Tooltip>
        <Tooltip content="Heading">
          <button type="button" onMouseDown={preventBlur(() => toggleBlock("h2"))} className={toolBtn} aria-label="Heading">
            <Heading2 size={14} />
          </button>
        </Tooltip>

        <span className="mx-1 h-4 w-[1px] bg-[#2C2621]" />

        <Tooltip content="Bullet list">
          <button type="button" onMouseDown={preventBlur(() => exec("insertUnorderedList"))} className={toolBtn} aria-label="Bullet list">
            <List size={14} />
          </button>
        </Tooltip>
        <Tooltip content="Numbered list">
          <button type="button" onMouseDown={preventBlur(() => exec("insertOrderedList"))} className={toolBtn} aria-label="Numbered list">
            <ListOrdered size={14} />
          </button>
        </Tooltip>
        <Tooltip content="Checklist">
          <button type="button" onMouseDown={preventBlur(insertChecklistItem)} className={toolBtn} aria-label="Checklist">
            <CheckSquare size={14} />
          </button>
        </Tooltip>

        <span className="mx-1 h-4 w-[1px] bg-[#2C2621]" />

        <Tooltip content="Quote">
          <button type="button" onMouseDown={preventBlur(() => toggleBlock("blockquote"))} className={toolBtn} aria-label="Quote">
            <Quote size={14} />
          </button>
        </Tooltip>
        <Tooltip content="Inline code">
          <button type="button" onMouseDown={preventBlur(insertInlineCode)} className={toolBtn} aria-label="Inline code">
            <Code size={14} />
          </button>
        </Tooltip>
        <Tooltip content="Link (Ctrl+K)">
          <button type="button" onMouseDown={preventBlur(insertLink)} className={toolBtn} aria-label="Link">
            <Link2 size={14} />
          </button>
        </Tooltip>
        <Tooltip content="Divider">
          <button type="button" onMouseDown={preventBlur(insertDivider)} className={toolBtn} aria-label="Divider">
            <Minus size={14} />
          </button>
        </Tooltip>

        <span className="mx-1 h-4 w-[1px] bg-[#2C2621]" />

        <Tooltip content="Clear formatting">
          <button type="button" onMouseDown={preventBlur(() => exec("removeFormat"))} className={toolBtn} aria-label="Clear formatting">
            <RemoveFormatting size={14} />
          </button>
        </Tooltip>
      </div>

      {/* Live WYSIWYG Editable Canvas */}
      <div
        ref={editorRef}
        contentEditable
        suppressContentEditableWarning
        onInput={emitChange}
        onClick={handleEditorClick}
        onKeyDown={handleEditorKeyDown}
        onPaste={handlePaste}
        data-placeholder={placeholder}
        style={{ outline: "none", boxShadow: "none", border: "none" }}
        className="min-h-[260px] flex-1 overflow-y-auto rounded-b-xl p-4 text-xs sm:text-sm text-zinc-100 leading-relaxed outline-none focus:outline-none focus-visible:outline-none focus:ring-0 font-sans [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6 [&_blockquote]:border-l-2 [&_blockquote]:border-[#F97316]/60 [&_blockquote]:bg-[#F97316]/5 [&_blockquote]:pl-3 [&_blockquote]:py-1 [&_blockquote]:italic [&_h1]:text-lg [&_h1]:font-extrabold [&_h2]:text-base [&_h2]:font-bold [&_h3]:text-sm [&_h3]:font-bold [&_strong]:font-bold [&_strong]:text-white [&_b]:font-bold [&_b]:text-white [&_s]:line-through [&_s]:text-zinc-500 [&_hr]:my-3 [&_hr]:border-[#2C2621] empty:before:content-[attr(data-placeholder)] empty:before:text-zinc-500 empty:before:whitespace-pre-wrap"
      />
    </div>
  );
}
