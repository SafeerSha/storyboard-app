"use client";

import React, { useState, useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import {
  BotMessageSquare,
  X,
  Send,
  Loader2,
  RotateCcw,
  Bot,
  User,
  CheckCircle2,
  ExternalLink,
  ChevronRight,
  Maximize2,
  Minimize2,
  Plus,
  History,
  Trash2,
  Clock,
  MessageSquare,
  Sparkles,
  Copy,
  Check,
  FolderGit2,
  ArrowUpRight,
  Layers,
  CheckSquare,
  Square,
  LayoutGrid,
  List,
  Search,
  ShieldAlert,
  Wrench,
} from "lucide-react";
import { toast } from "@/lib/toast";

export interface AgentSource {
  entityType: string;
  entityId: string;
  similarity: number;
}

export interface AgentToolCall {
  tool: string;
  args: Record<string, unknown>;
  ok: boolean;
}

export interface AgentPendingAction {
  tool: string;
  args: Record<string, unknown>;
}

export interface ActionReceipt {
  type: "story_created" | "task_created" | "story_updated" | "stories_bulk_created";
  title: string;
  id?: string;
  projectId?: string;
  epicId?: string;
  details?: Record<string, any>;
  url?: string;
}

export interface CopilotMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  actionReceipts?: ActionReceipt[];
  sources?: AgentSource[];
  toolCalls?: AgentToolCall[];
  pendingActions?: AgentPendingAction[];
  originalPrompt?: string;
  timestamp: string;
}

export interface RecordedConversation {
  id: string;
  title: string;
  project_id?: string | null;
  created_at: string;
  updated_at: string;
}

function renderInlineMarkdown(text: string, onLinkClick?: () => void): React.ReactNode[] {
  const tokens: React.ReactNode[] = [];
  const regex = /(\[.*?\]\(.*?\)|\*\*.*?\*\*|\*[^*\n]+\*|`.*?`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith("[") && token.includes("](") && token.endsWith(")")) {
      const linkMatch = token.match(/^\[(.*?)\]\((.*?)\)$/);
      if (linkMatch) {
        const linkText = linkMatch[1];
        const linkUrl = linkMatch[2];
        tokens.push(
          <Link
            key={match.index}
            href={linkUrl}
            onClick={onLinkClick}
            className="text-[#FB923C] hover:text-[#F3E5C8] underline font-medium inline-flex items-center gap-0.5"
          >
            {linkText}
          </Link>
        );
      } else {
        tokens.push(token);
      }
    } else if (token.startsWith("**") && token.endsWith("**")) {
      tokens.push(
        <strong key={match.index} className="font-semibold text-white">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith("*") && token.endsWith("*") && token.length > 2) {
      tokens.push(
        <em key={match.index} className="italic text-slate-300">
          {token.slice(1, -1)}
        </em>
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      tokens.push(
        <code
          key={match.index}
          className="rounded bg-slate-900/90 px-1.5 py-0.5 font-mono text-[11px] text-[#FB923C] border border-slate-700/60"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    tokens.push(text.slice(lastIndex));
  }

  return tokens;
}

function CodeBlockSnippet({ code, language }: { code: string; language?: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(code);
    setCopied(true);
    toast.success("Code copied to clipboard");
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="my-2.5 overflow-hidden rounded-xl border border-slate-800 bg-[#0E0C17] shadow-inner text-xs">
      <div className="flex items-center justify-between border-b border-slate-800/80 bg-[#161424] px-3 py-1.5 text-[11px] text-slate-400 font-mono">
        <span>{language || "code"}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-slate-800 hover:text-white transition"
          title="Copy code"
        >
          {copied ? <Check size={11} className="text-emerald-400" /> : <Copy size={11} />}
          <span>{copied ? "Copied" : "Copy"}</span>
        </button>
      </div>
      <pre className="overflow-x-auto p-3 text-slate-200 font-mono leading-relaxed">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function SmartVisualTable({
  headers,
  rows,
  onLinkClick,
}: {
  headers: string[];
  rows: string[][];
  onLinkClick?: () => void;
}) {
  const [viewMode, setViewMode] = useState<"cards" | "table">("cards");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopyId = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    navigator.clipboard.writeText(id);
    setCopiedId(id);
    toast.success("ID copied to clipboard");
    setTimeout(() => setCopiedId(null), 2000);
  };

  // Detect if this table represents workspace projects
  const isProjectTable =
    headers.some((h) => /project/i.test(h)) &&
    (headers.some((h) => /id/i.test(h)) ||
      rows.some((r) => r.some((c) => /[0-9a-f]{8}-[0-9a-f]{4}/i.test(c))));

  if (isProjectTable) {
    const projNameIdx = headers.findIndex((h) => /project.*name|project/i.test(h));
    const descIdx = headers.findIndex((h) => /desc/i.test(h));
    const idIdx = headers.findIndex((h) => /id/i.test(h));
    const updatedIdx = headers.findIndex((h) => /update|date|time/i.test(h));

    const projects = rows.map((row) => {
      const rawName = projNameIdx >= 0 ? row[projNameIdx] : row[0] || "Project";
      const cleanName = rawName
        .replace(/^\*\*|\*\*$/g, "")
        .replace(/^\[(.*?)\]\(.*?\)$/, "$1")
        .trim();

      // Extract ID from ID column or markdown link
      let rawId = idIdx >= 0 ? row[idIdx] : "";
      rawId = rawId.replace(/^`|`$/g, "").trim();
      if (!rawId || rawId === "—") {
        const linkMatch = rawName.match(/\/project\/([a-zA-Z0-9-]+)/);
        if (linkMatch) rawId = linkMatch[1];
      }

      const rawDesc = descIdx >= 0 ? row[descIdx] : "";
      const cleanDesc = rawDesc === "—" || rawDesc === "-" ? "" : rawDesc.trim();

      const rawUpdated = updatedIdx >= 0 ? row[updatedIdx] : "";
      const cleanUpdated = rawUpdated === "—" || rawUpdated === "-" ? "" : rawUpdated.trim();

      return {
        name: cleanName,
        id: rawId,
        description: cleanDesc,
        lastUpdated: cleanUpdated,
      };
    });

    return (
      <div className="my-3 space-y-2.5">
        {/* Header Bar with View Switcher */}
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
            <FolderGit2 size={15} className="text-[#FB923C]" />
            <span>Workspace Projects</span>
            <span className="rounded-full bg-[#F97316]/20 text-[#FB923C] px-1.5 py-0.2 text-[10px] font-bold border border-[#F97316]/30">
              {projects.length}
            </span>
          </div>

          <div className="flex items-center rounded-lg bg-slate-900 border border-slate-800 p-0.5 text-[10px]">
            <button
              type="button"
              onClick={() => setViewMode("cards")}
              className={`flex items-center gap-1 px-2 py-0.5 rounded-md transition cursor-pointer ${viewMode === "cards"
                  ? "bg-[#F97316] text-white font-semibold shadow-xs"
                  : "text-slate-400 hover:text-white"
                }`}
              title="Cards View"
            >
              <LayoutGrid size={11} />
              <span>Cards</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("table")}
              className={`flex items-center gap-1 px-2 py-0.5 rounded-md transition cursor-pointer ${viewMode === "table"
                  ? "bg-[#F97316] text-white font-semibold shadow-xs"
                  : "text-slate-400 hover:text-white"
                }`}
              title="Table View"
            >
              <List size={11} />
              <span>Table</span>
            </button>
          </div>
        </div>

        {/* View Mode: Interactive Project Cards */}
        {viewMode === "cards" ? (
          <div className="grid grid-cols-1 gap-2">
            {projects.map((proj, pIdx) => {
              const shortId = proj.id ? proj.id.slice(0, 8) : "";
              const projectUrl = proj.id ? `/project/${proj.id}` : "#";

              return (
                <div
                  key={pIdx}
                  className="group relative flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-xl border border-slate-800/90 bg-gradient-to-br from-[#161423] to-[#110F1B] hover:border-[#F97316]/50 hover:bg-[#1A1729] transition-all duration-200 shadow-sm"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="h-8 w-8 rounded-lg bg-[#F97316]/15 border border-[#F97316]/30 flex items-center justify-center text-[#FB923C] shrink-0 mt-0.5 group-hover:scale-105 transition-transform">
                      <FolderGit2 size={16} />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h5 className="font-semibold text-white text-xs sm:text-sm tracking-tight truncate group-hover:text-[#F3E5C8] transition-colors">
                          {proj.name}
                        </h5>
                        {shortId && (
                          <button
                            type="button"
                            onClick={(e) => handleCopyId(e, proj.id)}
                            className="inline-flex items-center gap-1 font-mono text-[10px] text-slate-400 bg-slate-900/90 hover:text-[#FB923C] px-1.5 py-0.5 rounded border border-slate-800 transition cursor-pointer"
                            title={`Click to copy full ID: ${proj.id}`}
                          >
                            <span>#{shortId}</span>
                            {copiedId === proj.id ? (
                              <Check size={10} className="text-emerald-400" />
                            ) : (
                              <Copy size={10} />
                            )}
                          </button>
                        )}
                      </div>

                      {proj.description ? (
                        <p className="text-[11px] text-slate-400 line-clamp-2 mt-0.5 leading-relaxed">
                          {proj.description}
                        </p>
                      ) : (
                        <p className="text-[11px] text-slate-500 italic mt-0.5">
                          No description provided
                        </p>
                      )}

                      {proj.lastUpdated && (
                        <span className="text-[10px] text-slate-500 font-mono mt-1 block">
                          Updated {proj.lastUpdated}
                        </span>
                      )}
                    </div>
                  </div>

                  {proj.id && (
                    <Link
                      href={projectUrl}
                      onClick={onLinkClick}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#F97316]/20 hover:bg-[#F97316] text-[#F3E5C8] hover:text-white border border-[#F97316]/40 px-3 py-1.5 text-xs font-semibold transition shrink-0 active:scale-95 shadow-xs self-end sm:self-center cursor-pointer"
                    >
                      <span>Open Project</span>
                      <ArrowUpRight size={13} />
                    </Link>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          /* View Mode: Modern Glassmorphic Table */
          <div className="overflow-x-auto rounded-xl border border-slate-800 bg-[#12101B]/90 shadow-inner">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-[#F97316]/20 bg-[#181525]">
                  <th className="px-3 py-2 font-semibold text-[#FB923C]">Project</th>
                  <th className="px-3 py-2 font-semibold text-slate-300">Description</th>
                  <th className="px-3 py-2 font-semibold text-slate-300">ID</th>
                  <th className="px-3 py-2 font-semibold text-slate-300 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {projects.map((proj, pIdx) => (
                  <tr key={pIdx} className="hover:bg-slate-800/30 transition-colors">
                    <td className="px-3 py-2 font-semibold text-white truncate max-w-[140px]">
                      {proj.name}
                    </td>
                    <td className="px-3 py-2 text-slate-400 truncate max-w-[160px]">
                      {proj.description || "—"}
                    </td>
                    <td className="px-3 py-2 font-mono text-[10px] text-slate-400">
                      {proj.id ? (
                        <button
                          type="button"
                          onClick={(e) => handleCopyId(e, proj.id)}
                          className="hover:text-[#FB923C] underline inline-flex items-center gap-1 cursor-pointer"
                          title="Copy UUID"
                        >
                          #{proj.id.slice(0, 8)}
                        </button>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {proj.id && (
                        <Link
                          href={`/project/${proj.id}`}
                          onClick={onLinkClick}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#FB923C] hover:text-[#F3E5C8]"
                        >
                          <span>Open</span>
                          <ArrowUpRight size={12} />
                        </Link>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  // General Table — defaults to crisp zero-overflow Cards when 4+ columns, with Cards/Table toggle
  const isWideTable = headers.length >= 4;
  const renderCellBadge = (cell: string) => {
    const clean = cell.replace(/^\*+|\*+$/g, "").trim();
    const lower = clean.toLowerCase();
    if (lower === "urgent" || lower === "high" || lower === "blocked") {
      return (
        <span className="rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/40 px-2 py-0.5 text-[10px] font-semibold">
          {clean}
        </span>
      );
    }
    if (
      lower === "medium" ||
      lower === "in_progress" ||
      lower === "in progress" ||
      lower === "active" ||
      lower === "pending"
    ) {
      return (
        <span className="rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 px-2 py-0.5 text-[10px] font-semibold">
          {clean}
        </span>
      );
    }
    if (lower === "done" || lower === "completed" || lower === "reimbursed") {
      return (
        <span className="rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 px-2 py-0.5 text-[10px] font-semibold">
          {clean}
        </span>
      );
    }
    if (lower === "low" || lower === "todo" || lower === "draft" || lower === "new") {
      return (
        <span className="rounded-full bg-slate-800 text-slate-300 border border-slate-700 px-2 py-0.5 text-[10px] font-medium">
          {clean}
        </span>
      );
    }
    return null;
  };

  const renderRichCell = (cell: string) => {
    const uuidMatch = cell.match(
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i
    );
    if (uuidMatch) {
      const uuid = uuidMatch[0];
      return (
        <button
          type="button"
          onClick={(e) => handleCopyId(e, uuid)}
          className="font-mono text-[10px] text-slate-400 hover:text-[#FB923C] bg-slate-900 px-1.5 py-0.5 rounded border border-slate-800 inline-flex items-center gap-1 cursor-pointer"
          title={`Click to copy: ${uuid}`}
        >
          <span>#{uuid.slice(0, 8)}</span>
          <Copy size={10} />
        </button>
      );
    }
    return renderCellBadge(cell) || renderInlineMarkdown(cell, onLinkClick);
  };

  // Detect semantic columns for clean card layout
  const codeIdx = headers.findIndex((h) => /\b(code|id)\b/i.test(h));
  const titleIdx = headers.findIndex(
    (h, idx) => idx !== codeIdx && /(title|name|task|story|bug|expense|item|subject|meeting)/i.test(h)
  );
  const effectiveTitleIdx =
    titleIdx >= 0 ? titleIdx : headers.findIndex((_, idx) => idx !== codeIdx);
  const metricIdx = headers.findIndex(
    (h, idx) =>
      idx !== codeIdx &&
      idx !== effectiveTitleIdx &&
      /(logged|elapsed|duration|time|amount|total|spend|cost|hours)/i.test(h)
  );
  const effectiveViewMode = isWideTable ? viewMode : "table";

  return (
    <div className="my-3 space-y-2">
      {isWideTable && (
        <div className="flex items-center justify-between gap-2 text-[11px] px-0.5">
          <span className="font-medium text-slate-400 tabular-nums">
            {rows.length} {rows.length === 1 ? "item" : "items"}
          </span>
          <div className="flex items-center gap-1 bg-slate-900/80 border border-slate-800 rounded-lg p-0.5 text-[10px]">
            <button
              type="button"
              onClick={() => setViewMode("cards")}
              className={`flex items-center gap-1 px-2 py-0.5 rounded-md transition cursor-pointer ${
                viewMode === "cards"
                  ? "bg-[#F97316] text-white font-semibold"
                  : "text-slate-400 hover:text-white"
              }`}
              title="Card View"
            >
              <LayoutGrid size={11} />
              <span>Cards</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("table")}
              className={`flex items-center gap-1 px-2 py-0.5 rounded-md transition cursor-pointer ${
                viewMode === "table"
                  ? "bg-[#F97316] text-white font-semibold"
                  : "text-slate-400 hover:text-white"
              }`}
              title="Table View"
            >
              <List size={11} />
              <span>Table</span>
            </button>
          </div>
        </div>
      )}

      {effectiveViewMode === "cards" ? (
        <div className="space-y-1.5">
          {rows.map((row, rIdx) => {
            const codeVal = codeIdx >= 0 ? row[codeIdx] ?? "" : "";
            const titleVal = effectiveTitleIdx >= 0 ? row[effectiveTitleIdx] ?? "" : "";
            const metricVal = metricIdx >= 0 ? row[metricIdx] ?? "" : "";
            const metaEntries = headers
              .map((h, idx) => ({ label: h, value: row[idx] ?? "", idx }))
              .filter(
                (e) =>
                  e.idx !== codeIdx &&
                  e.idx !== effectiveTitleIdx &&
                  e.idx !== metricIdx &&
                  e.value.trim() !== ""
              );

            return (
              <div
                key={rIdx}
                className="rounded-xl border border-slate-800/90 bg-gradient-to-br from-[#161423] to-[#110F1B] hover:border-[#F97316]/45 px-3 py-2.5 space-y-2 transition-colors"
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    {codeVal && (
                      <div className="inline-flex items-center rounded border border-slate-700/70 bg-slate-900/90 px-1.5 py-0 font-mono text-[10px] font-semibold text-[#FB923C]">
                        {renderRichCell(codeVal)}
                      </div>
                    )}
                    <div className="text-xs font-semibold text-white leading-snug break-words">
                      {renderInlineMarkdown(titleVal, onLinkClick)}
                    </div>
                  </div>
                  {metricVal && (
                    <div className="shrink-0 rounded-lg border border-slate-700/70 bg-slate-900/80 px-2 py-1 font-mono text-[11px] font-semibold tabular-nums text-slate-100 whitespace-nowrap">
                      {renderInlineMarkdown(metricVal, onLinkClick)}
                    </div>
                  )}
                </div>

                {metaEntries.length > 0 && (
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 border-t border-slate-800/70 pt-2 text-[11px]">
                    {metaEntries.map((entry) => (
                      <div key={entry.idx} className="inline-flex items-center gap-1 min-w-0">
                        <span className="text-[10px] text-slate-500 uppercase tracking-wide shrink-0">
                          {entry.label.replace(/\(s\)/i, "")}:
                        </span>
                        <span className="text-slate-200 truncate max-w-[180px]">
                          {renderRichCell(entry.value)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-800 bg-[#12101B]/90 shadow-inner">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-[#F97316]/20 bg-[#181525]">
                {headers.map((h, hIdx) => (
                  <th key={hIdx} className="px-3 py-2 font-semibold text-[#FB923C] whitespace-nowrap">
                    {renderInlineMarkdown(h, onLinkClick)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {rows.map((row, rIdx) => (
                <tr key={rIdx} className="hover:bg-slate-800/30 transition-colors">
                  {row.map((cell, cIdx) => (
                    <td key={cIdx} className="px-3 py-2 text-slate-300">
                      {renderRichCell(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function FormattedMessageContent({
  content,
  onLinkClick,
}: {
  content: string;
  onLinkClick?: () => void;
}) {
  const lines = content.split("\n");
  const elements: React.ReactNode[] = [];

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];

    // 1. Detect Fenced Code Blocks: ```lang ... ```
    if (line.trim().startsWith("```")) {
      const lang = line.trim().slice(3).trim();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i++;
      }
      i++; // skip closing ```
      elements.push(
        <CodeBlockSnippet
          key={`code-${i}`}
          code={codeLines.join("\n")}
          language={lang}
        />
      );
      continue;
    }

    // 2. Detect Tables: line starts with '|' and next line has dashes '| :---'
    if (
      line.trim().startsWith("|") &&
      i + 1 < lines.length &&
      lines[i + 1].trim().startsWith("|") &&
      lines[i + 1].includes("---")
    ) {
      const tableLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        tableLines.push(lines[i].trim());
        i++;
      }

      if (tableLines.length >= 2) {
        const headerRow = tableLines[0]
          .split("|")
          .slice(1, -1)
          .map((s) => s.trim());
        const dataRows = tableLines
          .slice(2)
          .map((row) => row.split("|").slice(1, -1).map((s) => s.trim()));

        elements.push(
          <SmartVisualTable
            key={`table-${i}`}
            headers={headerRow}
            rows={dataRows}
            onLinkClick={onLinkClick}
          />
        );
        continue;
      }
    }

    // 3. Detect KPI / Metric Sentences (e.g., "You have **10** projects, **45** stories, and **12** open tasks")
    const kpiMatch = line.match(
      /(\d+)\s*(?:\*\*)?\s*projects?,?\s*(\d+)\s*(?:\*\*)?\s*stories?,?\s*(?:and)?\s*(\d+)\s*(?:\*\*)?\s*open tasks?/i
    );
    if (kpiMatch) {
      const [_, pCount, sCount, tCount] = kpiMatch;
      elements.push(
        <div key={`kpi-${i}`} className="grid grid-cols-1 sm:grid-cols-3 gap-2 my-2.5">
          <div className="p-2.5 rounded-xl bg-gradient-to-br from-[#1C182B] to-[#13111F] border border-[#F97316]/30 flex items-center gap-2.5 shadow-sm">
            <div className="h-8 w-8 rounded-lg bg-[#F97316]/20 text-[#FB923C] flex items-center justify-center shrink-0">
              <FolderGit2 size={16} />
            </div>
            <div>
              <p className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider">
                Projects
              </p>
              <p className="text-sm font-bold text-white font-mono">{pCount}</p>
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-gradient-to-br from-[#1C182B] to-[#13111F] border border-[#F97316]/30 flex items-center gap-2.5 shadow-sm">
            <div className="h-8 w-8 rounded-lg bg-[#F97316]/20 text-[#FB923C] flex items-center justify-center shrink-0">
              <Layers size={16} />
            </div>
            <div>
              <p className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider">
                Stories
              </p>
              <p className="text-sm font-bold text-white font-mono">{sCount}</p>
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-gradient-to-br from-[#1C182B] to-[#13111F] border border-[#F97316]/30 flex items-center gap-2.5 shadow-sm">
            <div className="h-8 w-8 rounded-lg bg-[#F97316]/20 text-[#FB923C] flex items-center justify-center shrink-0">
              <CheckCircle2 size={16} />
            </div>
            <div>
              <p className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider">
                Open Tasks
              </p>
              <p className="text-sm font-bold text-white font-mono">{tCount}</p>
            </div>
          </div>
        </div>
      );
      i++;
      continue;
    }

    // 4. Headings
    if (line.startsWith("### ")) {
      elements.push(
        <h4
          key={`h4-${i}`}
          className="text-sm font-bold text-white mt-2.5 mb-1 flex items-center gap-1.5"
        >
          {renderInlineMarkdown(line.slice(4), onLinkClick)}
        </h4>
      );
      i++;
      continue;
    }
    if (line.startsWith("#### ")) {
      elements.push(
        <h5
          key={`h5-${i}`}
          className="text-xs font-bold text-[#FB923C] mt-2 mb-1 uppercase tracking-wider"
        >
          {renderInlineMarkdown(line.slice(5), onLinkClick)}
        </h5>
      );
      i++;
      continue;
    }
    if (line.startsWith("## ") || line.startsWith("# ")) {
      elements.push(
        <h3
          key={`h3-${i}`}
          className="text-sm font-extrabold text-white mt-3 mb-1.5"
        >
          {renderInlineMarkdown(line.replace(/^#+\s*/, ""), onLinkClick)}
        </h3>
      );
      i++;
      continue;
    }

    // 5. Checklists: - [ ] or - [x]
    if (/^\s*[-*]\s+\[([ xX])\]\s+/.test(line)) {
      const isChecked = /^\s*[-*]\s+\[[xX]\]\s+/.test(line);
      const text = line.replace(/^\s*[-*]\s+\[[ xX]\]\s+/, "");
      elements.push(
        <div key={`chk-${i}`} className="flex items-start gap-2 my-1 pl-1">
          {isChecked ? (
            <CheckSquare size={14} className="text-emerald-400 mt-0.5 shrink-0" />
          ) : (
            <Square size={14} className="text-slate-500 mt-0.5 shrink-0" />
          )}
          <div
            className={`text-xs sm:text-sm leading-relaxed ${isChecked ? "text-slate-400 line-through" : "text-slate-200"
              }`}
          >
            {renderInlineMarkdown(text, onLinkClick)}
          </div>
        </div>
      );
      i++;
      continue;
    }

    // 6. Unordered list: - or *
    if (/^\s*[-*]\s+/.test(line)) {
      const bulletText = line.replace(/^\s*[-*]\s+/, "");
      elements.push(
        <div key={`li-${i}`} className="flex items-start gap-2 my-1 pl-1">
          <span className="text-[#FB923C] text-xs leading-5 shrink-0">•</span>
          <div className="leading-relaxed text-slate-300 text-xs sm:text-sm">
            {renderInlineMarkdown(bulletText, onLinkClick)}
          </div>
        </div>
      );
      i++;
      continue;
    }

    // 7. Blockquote: > ...
    if (line.trim().startsWith(">")) {
      const quoteText = line.trim().replace(/^>\s*/, "");
      elements.push(
        <div
          key={`quote-${i}`}
          className="my-2 rounded-r-xl border-l-2 border-[#F97316] bg-[#F97316]/5 p-2.5 text-xs text-slate-300 italic"
        >
          {renderInlineMarkdown(quoteText, onLinkClick)}
        </div>
      );
      i++;
      continue;
    }

    // 8. Empty line spacer
    if (!line.trim()) {
      elements.push(<div key={`sp-${i}`} className="h-1.5" />);
      i++;
      continue;
    }

    // 9. Standard paragraph line
    elements.push(
      <p
        key={`p-${i}`}
        className="leading-relaxed text-slate-300 text-xs sm:text-sm my-0.5"
      >
        {renderInlineMarkdown(line, onLinkClick)}
      </p>
    );
    i++;
  }

  return <div className="space-y-0.5">{elements}</div>;
}

function AssistantMessageBubble({
  message,
  onLinkClick,
  onConfirmAction,
  onDismissAction,
  loading,
}: {
  message: CopilotMessage;
  onLinkClick?: () => void;
  onConfirmAction?: (message: CopilotMessage) => void;
  onDismissAction?: (messageId: string) => void;
  loading?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const [showMeta, setShowMeta] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(message.content);
    setCopied(true);
    toast.success("Response copied to clipboard");
    setTimeout(() => setCopied(false), 2000);
  };

  const toolCount = message.toolCalls?.length ?? 0;
  const sourceCount = message.sources?.length ?? 0;
  const hasMeta = toolCount > 0 || sourceCount > 0;

  return (
    <div className="reqly-agent-response group/resp space-y-2.5 pt-0.5 text-stone-200">
      {/* Compact collapsible activity chip (GPT / Gemini style) */}
      {hasMeta && (
        <div>
          <button
            type="button"
            onClick={() => setShowMeta((prev) => !prev)}
            className="reqly-meta-toggle inline-flex items-center gap-1.5 rounded-full border border-[#2B231D] bg-[#161210] px-2.5 py-1 text-[11px] font-medium text-stone-400 hover:text-stone-200 hover:border-orange-500/35 transition cursor-pointer"
          >
            <Wrench size={11} className="text-orange-400/90" />
            <span>
              {[
                toolCount > 0 ? `Used ${toolCount} tool${toolCount === 1 ? "" : "s"}` : "",
                sourceCount > 0 ? `${sourceCount} source${sourceCount === 1 ? "" : "s"}` : "",
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
            <ChevronRight
              size={12}
              className={`transition-transform duration-150 ${showMeta ? "rotate-90" : ""}`}
            />
          </button>

          {showMeta && (
            <div className="mt-2 space-y-2 rounded-xl border border-[#26201B] bg-[#14100D] p-2.5">
              {message.toolCalls && message.toolCalls.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {message.toolCalls.map((tc, idx) => (
                    <span
                      key={`${tc.tool}-${idx}`}
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-mono ${
                        tc.ok
                          ? "border-emerald-500/25 bg-emerald-950/25 text-emerald-300"
                          : "border-rose-500/25 bg-rose-950/25 text-rose-300"
                      }`}
                    >
                      <Wrench size={10} />
                      <span>{tc.tool}</span>
                    </span>
                  ))}
                </div>
              )}

              {message.sources && message.sources.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider text-stone-500 mr-0.5">
                    <Search size={10} />
                    Sources
                  </span>
                  {message.sources.slice(0, 5).map((src, idx) => (
                    <span
                      key={`${src.entityType}-${src.entityId}-${idx}`}
                      className="inline-flex items-center gap-1 rounded-md border border-[#2C241E] bg-[#181310] px-1.5 py-0.5 text-[10px] text-stone-300"
                    >
                      <span className="capitalize text-orange-300">
                        {src.entityType.replace("_", " ")}
                      </span>
                      <span className="font-mono text-stone-500">
                        {Math.round(Math.max(0, Math.min(1, src.similarity)) * 100)}%
                      </span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Open-canvas response body (no nested card border, generous reading rhythm) */}
      <div className="text-[13px] sm:text-sm leading-[1.68] tracking-[-0.005em]">
        <FormattedMessageContent
          content={message.content}
          onLinkClick={onLinkClick}
        />
      </div>

      {/* Human-in-the-loop Confirmation Card for Write Actions */}
      {message.pendingActions && message.pendingActions.length > 0 && (
        <div className="rounded-xl border border-amber-500/35 bg-amber-950/20 p-3 space-y-2.5">
          <div className="flex items-start gap-2 text-amber-200">
            <ShieldAlert size={15} className="shrink-0 mt-0.5 text-amber-400" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-amber-100">
                Approval required before modifying workspace
              </p>
              <ul className="mt-1 space-y-1 text-[11px] font-mono text-amber-200/80">
                {message.pendingActions.map((act, idx) => (
                  <li key={`${act.tool}-${idx}`} className="truncate">
                    • {act.tool}
                    {typeof act.args?.title === "string" ? `: "${act.args.title}"` : ""}
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <div className="flex items-center gap-2 pt-0.5">
            <button
              type="button"
              disabled={loading}
              onClick={() => onConfirmAction?.(message)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#F97316] hover:bg-[#EA580C] px-3 py-1.5 text-[11px] font-semibold text-white transition active:scale-95 disabled:opacity-50 cursor-pointer"
            >
              <Check size={12} />
              <span>Confirm & Execute</span>
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => onDismissAction?.(message.id)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#332A23] bg-[#181411] hover:bg-[#221C18] px-3 py-1.5 text-[11px] font-medium text-stone-300 transition cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Action Receipts Preview Cards */}
      {message.actionReceipts && message.actionReceipts.length > 0 && (
        <div className="space-y-2 pt-1">
          {message.actionReceipts.map((receipt, idx) => (
            <div
              key={idx}
              className="flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-2.5 sm:p-3 text-emerald-200"
            >
              <div className="flex items-center gap-2 min-w-0">
                <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold truncate text-white">
                    {receipt.title}
                  </p>
                  <p className="text-[10px] text-emerald-400/80 uppercase tracking-wider font-mono">
                    {receipt.type.replace(/_/g, " ")}
                  </p>
                </div>
              </div>

              {receipt.url && (
                <Link
                  href={receipt.url}
                  onClick={onLinkClick}
                  className="flex items-center gap-1 rounded-lg bg-emerald-500/20 px-2.5 py-1.5 text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/30 active:scale-95 transition shrink-0 ml-2 cursor-pointer"
                >
                  <span>Open</span>
                  <ExternalLink size={11} />
                </Link>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Minimal GPT / Gemini-style icon action bar */}
      <div className="flex items-center gap-1.5 pt-0.5 text-[10px] text-stone-500">
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-stone-500 hover:bg-[#1E1916] hover:text-stone-200 transition cursor-pointer"
          title="Copy response"
          aria-label="Copy response"
        >
          {copied ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
          <span className="text-[10px]">{copied ? "Copied" : "Copy"}</span>
        </button>
        <span className="font-mono text-[10px] text-stone-500/80 ml-1">
          {message.timestamp}
        </span>
      </div>
    </div>
  );
}

function AgentThinkingBubble() {
  const phases = [
    "Searching your workspace...",
    "Reading relevant context...",
    "Running workspace tools...",
    "Synthesizing response...",
  ];
  const [phaseIdx, setPhaseIdx] = useState(0);
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    const stepTimer = setInterval(() => {
      setPhaseIdx((prev) => (prev + 1) % phases.length);
    }, 2200);
    const secTimer = setInterval(() => {
      setSeconds((prev) => prev + 1);
    }, 1000);
    return () => {
      clearInterval(stepTimer);
      clearInterval(secTimer);
    };
  }, [phases.length]);

  return (
    <div className="flex gap-2.5 sm:gap-3 items-start">
      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-[#F97316] to-[#EA580C] text-white shadow-sm shadow-orange-500/30 mt-0.5">
        <Sparkles size={13} />
      </div>

      <div className="reqly-thinking-card flex-1 max-w-[85%] rounded-2xl rounded-tl-sm border border-[#2B231D] bg-[#14100D] px-4 py-3 space-y-2.5 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <span className="flex items-center gap-1 shrink-0" aria-hidden="true">
              <span className="h-1.5 w-1.5 rounded-full bg-orange-400 animate-bounce [animation-delay:-0.3s]" />
              <span className="h-1.5 w-1.5 rounded-full bg-orange-400 animate-bounce [animation-delay:-0.15s]" />
              <span className="h-1.5 w-1.5 rounded-full bg-orange-400 animate-bounce" />
            </span>
            <span className="reqly-shimmer-text text-xs font-medium truncate">
              {phases[phaseIdx]}
            </span>
          </div>
          {seconds > 0 && (
            <span className="text-[10px] font-mono text-stone-500 tabular-nums shrink-0">
              {seconds}s
            </span>
          )}
        </div>

        {/* Soft GPT/Gemini-style skeleton lines */}
        <div className="space-y-1.5 pt-0.5" aria-hidden="true">
          <div className="reqly-shimmer-bar h-2 w-[92%] rounded-full" />
          <div className="reqly-shimmer-bar h-2 w-[74%] rounded-full" />
          <div className="reqly-shimmer-bar h-2 w-[52%] rounded-full" />
        </div>
      </div>
    </div>
  );
}

interface WorkspaceCopilotProps {
  initialUser?: { id: string; name: string; email: string; role: string } | null;
}

export function WorkspaceCopilot({ initialUser }: WorkspaceCopilotProps) {
  const pathname = usePathname();
  const [isOpen, setIsOpen] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  // Launcher pill state: idle shows robot icon only; hover/focus/click reveals the full labelled button
  const [isLauncherExpanded, setLauncherExpanded] = useState(false);
  const [messages, setMessages] = useState<CopilotMessage[]>([]);
  const [inputValue, setInputValue] = useState("");
  const [loading, setLoading] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);

  // Conversation history states
  const [showHistory, setShowHistory] = useState(false);
  const [conversations, setConversations] = useState<RecordedConversation[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Extract active project ID from URL if inside a project view
  const activeProjectId = React.useMemo(() => {
    if (!pathname) return null;
    const match = pathname.match(/\/project\/([a-zA-Z0-9-]+)/);
    return match ? match[1] : null;
  }, [pathname]);

  // Lock body scroll on mobile when drawer is open
  useEffect(() => {
    if (!isOpen) return;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = originalOverflow;
    };
  }, [isOpen]);

  // Global Keyboard Shortcut: Ctrl + J or Cmd + J and custom event trigger
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "j") {
        e.preventDefault();
        setIsOpen((prev) => !prev);
      } else if (e.key === "Escape" && isOpen) {
        setIsOpen(false);
      }
    };
    const handleCustomTrigger = () => setIsOpen(true);

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("storyboard:open-copilot", handleCustomTrigger);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("storyboard:open-copilot", handleCustomTrigger);
    };
  }, [isOpen]);

  // Focus textarea when opened (on desktop only, to avoid sudden keyboard pop on mobile)
  useEffect(() => {
    if (isOpen && window.innerWidth >= 768 && !showHistory) {
      setTimeout(() => textareaRef.current?.focus(), 150);
    }
  }, [isOpen, showHistory]);

  // Scroll to bottom on new messages
  useEffect(() => {
    if (isOpen && !showHistory) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, loading, isOpen, showHistory]);

  // Fetch conversations list when history is toggled or when Copilot opens
  const fetchConversations = async () => {
    setLoadingHistory(true);
    try {
      const res = await fetch("/api/bot/conversations", {
        headers: { "x-skip-loader": "1" },
      });
      const data = await res.json();
      const list = Array.isArray(data)
        ? data
        : Array.isArray(data?.conversations)
          ? data.conversations
          : [];
      if (res.ok) {
        setConversations(list);
      }
    } catch {
      // Ignore background error
    } finally {
      setLoadingHistory(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchConversations();
    }
  }, [isOpen]);

  // Start a fresh, clean chat session
  const handleStartNewChat = () => {
    setMessages([]);
    setConversationId(null);
    setShowHistory(false);
    toast.success("Started a new chat session");
  };

  // Switch to a recorded conversation from history
  const handleSelectConversation = async (conv: RecordedConversation) => {
    setLoading(true);
    setShowHistory(false);
    setConversationId(conv.id);

    try {
      const res = await fetch(`/api/bot/conversations?id=${conv.id}`, {
        headers: { "x-skip-loader": "1" },
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.messages)) {
        const loadedMessages: CopilotMessage[] = data.messages.map((m: any) => ({
          id: m.id,
          role: m.sender_type === "user" ? "user" : "assistant",
          content: m.content,
          actionReceipts: m.metadata?.actionReceipts || [],
          sources: Array.isArray(m.metadata?.sources) ? m.metadata.sources : [],
          toolCalls: Array.isArray(m.metadata?.toolCalls) ? m.metadata.toolCalls : [],
          timestamp: new Date(m.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        }));
        setMessages(loadedMessages);
      } else {
        toast.error("Could not load recorded messages.");
      }
    } catch {
      toast.error("Failed to load conversation history.");
    } finally {
      setLoading(false);
    }
  };

  // Delete a recorded conversation
  const handleDeleteConversation = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    try {
      const res = await fetch(`/api/bot/conversations?id=${id}`, {
        method: "DELETE",
        headers: { "x-skip-loader": "1" },
      });
      if (res.ok) {
        setConversations((prev) => prev.filter((c) => c.id !== id));
        if (conversationId === id) {
          setMessages([]);
          setConversationId(null);
        }
        toast.success("Chat deleted from history");
      }
    } catch {
      toast.error("Failed to delete chat");
    }
  };

  // Send message to Copilot
  const handleSendMessage = async (
    textToSend?: string,
    options?: { allowWrites?: boolean },
  ) => {
    const text = (textToSend || inputValue).trim();
    if (!text || loading) return;

    const userMessage: CopilotMessage = {
      id: "usr-" + Date.now(),
      role: "user",
      content: options?.allowWrites ? `Confirmed: ${text}` : text,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    };

    setMessages((prev) => [...prev, userMessage]);
    if (!options?.allowWrites) setInputValue("");
    setLoading(true);

    try {
      const res = await fetch("/api/bot/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-skip-loader": "1",
        },
        body: JSON.stringify({
          message: text,
          ...(conversationId ? { conversationId } : {}),
          ...(activeProjectId ? { projectId: activeProjectId } : {}),
          ...(options?.allowWrites ? { allowWrites: true } : {}),
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data?.error || "Failed to communicate with Copilot.");
      }

      if (data.conversationId) {
        setConversationId(data.conversationId);
        // Refresh conversations in background so history reflects new chat
        fetchConversations();
      }

      const botMessage: CopilotMessage = {
        id: "bot-" + Date.now(),
        role: "assistant",
        content: data.reply ?? data.content ?? "No response generated.",
        actionReceipts: data.actionReceipts || [],
        sources: Array.isArray(data.sources) ? data.sources : [],
        toolCalls: Array.isArray(data.toolCalls) ? data.toolCalls : [],
        pendingActions: Array.isArray(data.pendingActions) ? data.pendingActions : [],
        originalPrompt: text,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      };

      setMessages((prev) => [...prev, botMessage]);

      if (data.actionReceipts && data.actionReceipts.length > 0) {
        toast.success(`Copilot executed ${data.actionReceipts.length} action(s)`);
      }
    } catch (err: any) {
      toast.error(err.message || "Something went wrong.");
      const errorMessage: CopilotMessage = {
        id: "err-" + Date.now(),
        role: "assistant",
        content: `⚠️ **Error:** ${err.message || "Failed to process request."}`,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      };
      setMessages((prev) => [...prev, errorMessage]);
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmPendingAction = (message: CopilotMessage) => {
    setMessages((prev) =>
      prev.map((m) => (m.id === message.id ? { ...m, pendingActions: [] } : m)),
    );
    const prompt = message.originalPrompt;
    if (prompt) {
      void handleSendMessage(prompt, { allowWrites: true });
    }
  };

  const handleDismissPendingAction = (messageId: string) => {
    setMessages((prev) =>
      prev.map((m) => (m.id === messageId ? { ...m, pendingActions: [] } : m)),
    );
    toast.info("Write action cancelled.");
  };

  const starterSuggestions: Array<{
    title: string;
    subtitle: string;
    prompt: string;
    icon: "layers" | "sparkles" | "task" | "search";
  }> = activeProjectId
    ? [
        {
          title: "Project Pulse",
          subtitle: "Summarize epics & pending stories",
          prompt: "Summarize this project's epics and pending stories",
          icon: "layers",
        },
        {
          title: "Break Down Auth",
          subtitle: "Turn requirement into stories",
          prompt: "Break down: User can authenticate with Google & Email",
          icon: "sparkles",
        },
        {
          title: "Create Urgent Task",
          subtitle: "Set up Stripe webhook handler",
          prompt: "Create an urgent task: Set up Stripe webhook handler",
          icon: "task",
        },
        {
          title: "Find Bottlenecks",
          subtitle: "Scan open tasks & blockers",
          prompt: "Check open tasks and priority bottlenecks",
          icon: "search",
        },
      ]
    : [
        {
          title: "Workspace Overview",
          subtitle: "High-level view of all projects",
          prompt: "Show high-level overview of all workspace projects",
          icon: "layers",
        },
        {
          title: "Active Projects",
          subtitle: "List everything in progress",
          prompt: "List all active projects in the workspace",
          icon: "sparkles",
        },
        {
          title: "AC Best Practices",
          subtitle: "Structure criteria for a new MVP",
          prompt: "How do I structure acceptance criteria for a new MVP?",
          icon: "search",
        },
        {
          title: "Open Tasks Count",
          subtitle: "Check unfinished work across teams",
          prompt: "How many unfinished tasks are currently open?",
          icon: "task",
        },
      ];

  return (
    <>
      {/* 1. Ambient Floating Trigger Button — idle state shows the robot icon only, peeking from the screen edge */}
      <div
        className="fixed bottom-20 right-2.5 sm:bottom-6 sm:right-4 z-40 transition-all duration-200"
        onMouseEnter={() => setLauncherExpanded(true)}
        onMouseLeave={() => setLauncherExpanded(false)}
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setLauncherExpanded(true);
            setIsOpen((prev) => !prev);
          }}
          onFocus={() => setLauncherExpanded(true)}
          onBlur={() => setLauncherExpanded(false)}
          className={`reqly-copilot-trigger group relative flex items-center justify-center rounded-full bg-[#121118] border border-[#F97316]/40 hover:border-[#F97316]/85 text-white shadow-[0_12px_32px_rgba(0,0,0,0.40),0_0_20px_rgba(249,115,22,0.16)] transition-all duration-300 hover:scale-105 hover:shadow-[0_16px_40px_rgba(0,0,0,0.50),0_0_25px_rgba(249,115,22,0.28)] focus:outline-none focus:ring-2 focus:ring-[#F97316]/60 focus:ring-offset-2 focus:ring-offset-[#121118] active:scale-95 cursor-pointer ${
            isLauncherExpanded ? "gap-2.5 px-4 py-2.5 sm:px-4 sm:py-2.5" : "p-3 sm:p-3.5"
          }`}
          aria-label="Open REQly AI Copilot"
          aria-expanded={isLauncherExpanded}
          title="Open REQly AI Copilot"
        >
          <div className="relative flex items-center justify-center">
            <BotMessageSquare size={19} className="reqly-copilot-trigger-icon text-[#FB923C] transition-transform group-hover:scale-110" />
            <span className="absolute -top-1 -right-1 flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500"></span>
            </span>
          </div>

          {isLauncherExpanded && (
            <span className="text-xs font-semibold tracking-wide text-white whitespace-nowrap">Copilot</span>
          )}
        </button>
      </div>

      {/* 2. Slide-Over Drawer Backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 z-[90] bg-slate-950/65 backdrop-blur-sm transition-opacity duration-300"
          onClick={() => setIsOpen(false)}
        />
      )}

      {/* 3. Copilot Slide-Over Drawer Container (Full viewport height 100dvh on mobile) */}
      <aside
        className={`reqly-copilot-drawer fixed inset-y-0 right-0 z-[95] flex flex-col h-[100dvh] max-h-[100dvh] bg-[#100E17] border-l border-[#F97316]/20 text-slate-100 shadow-2xl transition-all duration-300 ease-out ${isOpen
            ? "translate-x-0 opacity-100 visible pointer-events-auto"
            : "translate-x-full opacity-0 invisible pointer-events-none"
          } ${isExpanded ? "w-full md:w-[760px]" : "w-full sm:w-[480px] md:w-[520px]"
          }`}
        aria-hidden={!isOpen}
      >
        {/* Mobile Pull Indicator */}
        <div className="sm:hidden pt-2 pb-0.5 flex justify-center bg-[#161420]">
          <div className="h-1 w-10 rounded-full bg-[#F97316]/40" />
        </div>

        {/* Top Header */}
        <div className="flex items-center justify-between border-b border-[#F97316]/15 px-3 sm:px-4 py-2.5 sm:py-3 bg-[#161420]/80 backdrop-blur-md">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <div className="flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-tr from-[#C2410C] to-[#F97316] text-white shadow-md shadow-[#F97316]/25">
              <BotMessageSquare size={17} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center">
                <h3 className="text-xs sm:text-sm font-semibold text-white tracking-tight truncate">REQly Copilot</h3>
              </div>
              <p className="text-[10px] sm:text-[11px] text-slate-400 truncate">
                {activeProjectId ? (
                  <span className="text-[#FB923C]">Scoped to Project</span>
                ) : (
                  "Workspace Mode · Autonomous"
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            {/* + New Chat Button */}
            <button
              type="button"
              onClick={handleStartNewChat}
              className="flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-[#F97316]/30 to-[#C2410C]/30 hover:from-[#F97316]/45 hover:to-[#C2410C]/45 text-[#F5E8C8] border border-[#F97316]/50 px-2.5 py-1 text-xs font-semibold shadow-xs transition active:scale-95 cursor-pointer"
              title="Start a new recorded conversation"
            >
              <Plus size={13} className="text-[#FB923C]" />
              <span>New Chat</span>
            </button>

            {/* History Toggle Button */}
            <button
              type="button"
              onClick={() => {
                setShowHistory((prev) => !prev);
                if (!showHistory) fetchConversations();
              }}
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium border transition cursor-pointer ${showHistory
                  ? "bg-[#F97316] text-white border-[#F97316]"
                  : "bg-slate-900 text-slate-300 hover:bg-slate-850 hover:text-white border-slate-800"
                }`}
              title="View recorded chat history"
            >
              <History size={13} />
              <span className="hidden sm:inline">History</span>
              {conversations.length > 0 && (
                <span className="ml-0.5 rounded-full bg-black/30 px-1.5 py-0.2 text-[10px] font-bold text-[#FB923C]">
                  {conversations.length}
                </span>
              )}
            </button>

            {/* Expand / Minimize */}
            <button
              type="button"
              onClick={() => setIsExpanded((prev) => !prev)}
              className="hidden md:inline-flex rounded-lg p-1.5 text-slate-400 hover:bg-slate-850 hover:text-white transition"
              title={isExpanded ? "Standard width" : "Expand drawer"}
            >
              {isExpanded ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
            </button>

            {/* Close */}
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-850 hover:text-white transition"
              title="Close Copilot"
              aria-label="Close Copilot"
            >
              <X size={17} />
            </button>
          </div>
        </div>

        {/* Sync Status Banner */}
        <div className="bg-[#0F0C0A]/90 border-b border-[#241D18] px-4 py-1.5 flex items-center justify-between text-[10px] text-stone-400">
          <div className="flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.75)]" />
            <span className="text-stone-300">Auto-saved · Tool-calling & semantic search ready</span>
          </div>
          {conversationId ? (
            <span className="rounded bg-[#1B1612] border border-[#2C241E] px-1.5 py-0.5 font-mono text-[10px] text-orange-300 truncate max-w-[130px]">
              #{conversationId.slice(0, 8)}
            </span>
          ) : (
            <span className="rounded bg-emerald-950/40 border border-emerald-500/25 px-1.5 py-0.5 text-[10px] text-emerald-300 font-medium">
              Ready
            </span>
          )}
        </div>

        {/* View Mode: Recorded History OR Active Chat Feed */}
        {showHistory ? (
          /* ========================================================================= */
          /* RECORDED CONVERSATIONS SCREEN                                            */
          /* ========================================================================= */
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-slate-800/80">
              <div>
                <h4 className="text-sm font-semibold text-white">Recorded Conversations</h4>
                <p className="text-[11px] text-slate-400">Select any past conversation to continue</p>
              </div>
              <button
                type="button"
                onClick={handleStartNewChat}
                className="flex items-center gap-1.5 rounded-lg bg-[#F97316] text-white px-2.5 py-1 text-xs font-semibold hover:bg-[#B58422] transition active:scale-95 shadow-sm shadow-[#F97316]/25"
              >
                <Plus size={13} />
                <span>New Chat</span>
              </button>
            </div>

            {loadingHistory ? (
              <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-slate-400">
                <Loader2 size={18} className="animate-spin text-[#F97316]" />
                <span>Loading recorded conversations...</span>
              </div>
            ) : conversations.length === 0 ? (
              <div className="py-12 text-center space-y-2">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-900 border border-slate-800 text-slate-500 mx-auto">
                  <MessageSquare size={22} />
                </div>
                <p className="text-xs text-slate-300 font-medium">No recorded chats yet</p>
                <p className="text-[11px] text-slate-500 max-w-xs mx-auto">
                  Send your first message or choose a suggestion below to start a recorded discussion.
                </p>
              </div>
            ) : (
              <div className="space-y-2 pt-1">
                {conversations.map((conv) => {
                  const isActive = conv.id === conversationId;
                  return (
                    <div
                      key={conv.id}
                      onClick={() => handleSelectConversation(conv)}
                      className={`group flex items-center justify-between rounded-xl p-3 border text-left transition cursor-pointer ${isActive
                          ? "bg-[#1C1828] border-[#F97316]/60 text-white shadow-sm"
                          : "bg-[#14121D] border-slate-800/80 text-slate-300 hover:border-[#F97316]/40 hover:bg-[#181524] hover:text-white"
                        }`}
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <MessageSquare
                          size={15}
                          className={`mt-0.5 shrink-0 ${isActive ? "text-[#FB923C]" : "text-slate-500 group-hover:text-[#FB923C]"
                            }`}
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold truncate text-white">{conv.title}</p>
                          <div className="flex items-center gap-2 text-[10px] text-slate-400 mt-0.5 font-mono">
                            <span className="flex items-center gap-1">
                              <Clock size={10} />
                              {new Date(conv.updated_at || conv.created_at).toLocaleDateString([], {
                                month: "short",
                                day: "numeric",
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </span>
                            {isActive && (
                              <span className="text-[#FB923C] font-sans font-medium">· Active Session</span>
                            )}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => handleDeleteConversation(e, conv.id)}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-500/20 hover:text-rose-400 transition opacity-0 group-hover:opacity-100"
                        title="Delete conversation"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          /* ========================================================================= */
          /* ACTIVE CHAT FEED                                                         */
          /* ========================================================================= */
          <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-4 text-xs sm:text-sm">
            {messages.length === 0 ? (
              <div className="flex flex-col items-center justify-center text-center pt-5 sm:pt-7 pb-4">
                {/* Ambient Hero Icon */}
                <div className="relative mb-4">
                  <div className="absolute -inset-4 rounded-full bg-orange-500/15 blur-2xl pointer-events-none" />
                  <div className="relative flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#261B14] to-[#120E0B] border border-orange-500/35 text-orange-400 shadow-[0_12px_32px_rgba(249,115,22,0.18)]">
                    <Sparkles size={24} />
                  </div>
                </div>

                <h4 className="text-base sm:text-lg font-semibold tracking-tight text-stone-100 mb-1.5">
                  Hi {initialUser?.name || "there"}, what should we build?
                </h4>
                <p className="text-xs text-stone-400 max-w-xs mb-6 leading-relaxed">
                  Search by meaning, inspect live epics and tasks, or draft updates with your approval.
                </p>

                {/* 2x2 Bento Suggested Actions */}
                <div className="w-full space-y-2.5 text-left mb-5">
                  <p className="text-[10px] font-semibold tracking-[0.14em] text-stone-500 uppercase px-1">
                    Quick Actions
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {starterSuggestions.map((item, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => handleSendMessage(item.prompt)}
                        disabled={loading}
                        className="group flex flex-col justify-between gap-2.5 rounded-2xl border border-[#26201B] bg-gradient-to-b from-[#171310] to-[#110E0C] p-3.5 text-left hover:border-orange-500/45 hover:bg-[#1C1612] transition-all active:scale-[0.98] cursor-pointer"
                      >
                        <div className="flex items-center justify-between w-full">
                          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-orange-500/12 border border-orange-500/20 text-orange-400 group-hover:scale-105 transition-transform">
                            {item.icon === "layers" && <Layers size={14} />}
                            {item.icon === "sparkles" && <Sparkles size={14} />}
                            {item.icon === "task" && <CheckSquare size={14} />}
                            {item.icon === "search" && <Search size={14} />}
                          </span>
                          <ArrowUpRight
                            size={13}
                            className="text-stone-600 group-hover:text-orange-400 transition-colors"
                          />
                        </div>
                        <div>
                          <p className="text-xs font-semibold text-stone-100 group-hover:text-white">
                            {item.title}
                          </p>
                          <p className="text-[11px] text-stone-500 mt-0.5 line-clamp-1">
                            {item.subtitle}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Recent Recorded Conversations */}
                {conversations.length > 0 && (
                  <div className="w-full space-y-2 text-left">
                    <div className="flex items-center justify-between px-1">
                      <p className="text-[10px] font-semibold tracking-[0.14em] text-stone-500 uppercase flex items-center gap-1.5">
                        <History size={11} className="text-orange-400" />
                        <span>Recent Threads</span>
                      </p>
                      <button
                        type="button"
                        onClick={() => setShowHistory(true)}
                        className="text-[11px] text-orange-400 hover:text-orange-300 font-medium transition cursor-pointer"
                      >
                        View all ({conversations.length})
                      </button>
                    </div>

                    <div className="space-y-1.5">
                      {conversations.slice(0, 3).map((conv) => (
                        <button
                          key={conv.id}
                          type="button"
                          onClick={() => handleSelectConversation(conv)}
                          className="flex w-full items-center justify-between rounded-xl border border-[#241E19] bg-[#13100E] px-3 py-2 text-xs text-stone-300 hover:border-orange-500/40 hover:bg-[#191512] hover:text-white transition group cursor-pointer text-left"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <MessageSquare size={12} className="text-orange-400/80 shrink-0" />
                            <span className="truncate font-medium">{conv.title}</span>
                          </div>
                          <span className="text-[10px] text-stone-500 font-mono shrink-0 ml-2">
                            {new Date(conv.updated_at || conv.created_at).toLocaleDateString([], {
                              month: "short",
                              day: "numeric",
                            })}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              messages.map((m) => {
                const isUser = m.role === "user";
                return (
                  <div key={m.id} className={`flex gap-2.5 sm:gap-3 ${isUser ? "justify-end" : "justify-start"}`}>
                    {!isUser && (
                      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#181622] border border-[#F97316]/30 text-[#FB923C] mt-1 shadow-sm">
                        <BotMessageSquare size={14} />
                      </div>
                    )}

                    <div className="max-w-[92%] sm:max-w-[88%] space-y-2">
                      {isUser ? (
                        <div className="rounded-2xl rounded-tr-xs bg-[#F97316] text-white px-3.5 sm:px-4 py-2.5 sm:py-3 leading-relaxed shadow-md shadow-[#F97316]/20 font-medium">
                          <div className="whitespace-pre-wrap font-sans text-xs sm:text-sm break-words">
                            {m.content}
                          </div>
                          <div className="text-[10px] mt-1.5 font-mono text-amber-100/90 text-right">
                            {m.timestamp}
                          </div>
                        </div>
                      ) : (
                        <AssistantMessageBubble
                          message={m}
                          onLinkClick={() => setIsOpen(false)}
                          onConfirmAction={handleConfirmPendingAction}
                          onDismissAction={handleDismissPendingAction}
                          loading={loading}
                        />
                      )}
                    </div>

                    {isUser && (
                      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-slate-300 mt-1">
                        <User size={13} />
                      </div>
                    )}
                  </div>
                );
              })
            )}

            {/* Loading Indicator (GPT / Gemini-style thinking card) */}
            {loading && <AgentThinkingBubble />}

            <div ref={messagesEndRef} />
          </div>
        )}

        {/* Input Bar (includes dynamic safe-area insets for mobile home indicators) */}
        {!showHistory && (
          <div className="border-t border-slate-800/80 bg-slate-900/80 p-2.5 sm:p-4 backdrop-blur-md pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)] sm:pb-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendMessage();
              }}
              className="relative flex items-center rounded-2xl border border-slate-700/80 bg-slate-950 p-1 sm:p-1.5 focus-within:border-[#F97316] focus-within:ring-1 focus-within:ring-[#F97316]/40 transition shadow-inner"
            >
              <textarea
                ref={textareaRef}
                rows={1}
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSendMessage();
                  }
                }}
                placeholder={
                  activeProjectId
                    ? "Ask about this project, create stories or tasks..."
                    : "Ask anything, break down requirements, or create tasks..."
                }
                // 16px font-size (text-base) on mobile prevents iOS Safari auto-zoom
                className="max-h-24 sm:max-h-28 min-h-[38px] flex-1 resize-none bg-transparent px-3 py-2 text-base sm:text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none"
              />

              <button
                type="submit"
                disabled={!inputValue.trim() || loading}
                className="flex h-9 w-9 sm:h-8 sm:w-8 items-center justify-center rounded-xl bg-[#F97316] text-white transition hover:bg-[#B58422] active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed shrink-0 shadow-sm shadow-[#F97316]/30"
                aria-label="Send message"
              >
                <Send size={15} />
              </button>
            </form>

            <div className="mt-1.5 flex items-center justify-between px-1 text-[10px] text-slate-500 font-mono">
              <span>Enter to send · Shift+Enter new line</span>
              <span className="hidden sm:inline">Ctrl + J to toggle</span>
            </div>
          </div>
        )}
      </aside>
    </>
  );
}
