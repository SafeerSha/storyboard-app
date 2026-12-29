"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  FileText,
  FolderKanban,
  Loader2,
  Search,
  Sparkles,
  Calendar,
  CheckSquare,
  BookOpen,
  X,
} from "lucide-react";

type EntityType = "project" | "story" | "epic" | "note" | "task" | "meeting" | "inbox_item";

interface SearchHit {
  entityType: EntityType;
  entityId: string;
  projectId: string | null;
  projectName?: string | null;
  chunkIndex: number;
  visibility: string;
  content: string;
  similarity: number;
}

const FILTER_OPTIONS: Array<{ label: string; value: EntityType | "all" }> = [
  { label: "All", value: "all" },
  { label: "Projects", value: "project" },
  { label: "Stories", value: "story" },
  { label: "Epics", value: "epic" },
  { label: "Tasks", value: "task" },
  { label: "Notes", value: "note" },
  { label: "Meetings", value: "meeting" },
];

function getEntityIcon(type: EntityType) {
  switch (type) {
    case "project":
      return <FolderKanban size={14} className="text-orange-500" />;
    case "story":
      return <BookOpen size={14} className="text-orange-400" />;
    case "epic":
      return <FolderKanban size={14} className="text-amber-400" />;
    case "task":
      return <CheckSquare size={14} className="text-emerald-400" />;
    case "note":
      return <FileText size={14} className="text-sky-400" />;
    case "meeting":
      return <Calendar size={14} className="text-violet-400" />;
    default:
      return <Sparkles size={14} className="text-stone-400" />;
  }
}

function getEntityHref(hit: SearchHit): string | null {
  if (!hit.projectId) return null;
  const pid = encodeURIComponent(hit.projectId);
  const eid = encodeURIComponent(hit.entityId);
  if (hit.entityType === "story") {
    return `/project/${pid}/stories/${eid}`;
  }
  if (hit.entityType === "task") {
    return `/project/${pid}?taskId=${eid}`;
  }
  return `/project/${pid}`;
}

function formatSnippet(content: string): string {
  const lines = content
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("Type:"));
  const joined = lines.join(" · ");
  return joined.length > 180 ? `${joined.slice(0, 177)}...` : joined;
}

export function SemanticSearchDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<EntityType | "all">("all");
  const [results, setResults] = useState<SearchHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const id = requestAnimationFrame(() => inputRef.current?.focus());
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setError(null);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch("/api/search/semantic", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            query: trimmed,
            ...(filter !== "all" ? { entityTypes: [filter] } : {}),
            limit: 10,
          }),
          signal: controller.signal,
        });
        if (!res.ok) {
          throw new Error(`Search failed (${res.status})`);
        }
        const data = (await res.json()) as { results?: SearchHit[] };
        setResults(Array.isArray(data.results) ? data.results : []);
      } catch (err) {
        if ((err as { name?: string }).name === "AbortError") return;
        setError("Could not run semantic search right now.");
        setResults([]);
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }, 250);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, query, filter]);

  if (!open) return null;

  const handleSelect = (hit: SearchHit) => {
    const href = getEntityHref(hit);
    if (!href) return;
    onClose();
    router.push(href);
  };

  return (
    <div
      className="reqly-search-backdrop fixed inset-0 z-50 flex items-start justify-center bg-black/70 px-4 pt-16 sm:pt-24 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Semantic workspace search"
      onClick={onClose}
    >
      <div
        className="reqly-search-dialog w-full max-w-2xl overflow-hidden rounded-2xl border border-[#2C2520] bg-[#120F0D] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="reqly-search-dialog-divider flex items-center gap-3 border-b border-[#26211D] px-4 py-3">
          <Search size={18} className="shrink-0 text-orange-400" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search stories, epics, tasks, notes, or meetings by meaning..."
            className="reqly-search-dialog-input w-full bg-transparent text-sm text-stone-100 placeholder:text-stone-500 focus:outline-none"
            maxLength={500}
          />
          {loading ? (
            <Loader2 size={16} className="shrink-0 animate-spin text-stone-400" />
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="reqly-search-dialog-close rounded-md p-1 text-stone-400 hover:bg-[#1E1916] hover:text-stone-200 cursor-pointer"
              aria-label="Close search"
            >
              <X size={16} />
            </button>
          )}
        </div>

        <div className="reqly-search-dialog-divider flex flex-wrap items-center gap-1.5 border-b border-[#26211D] px-4 py-2">
          {FILTER_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setFilter(opt.value)}
              className={`rounded-full px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                filter === opt.value
                  ? "reqly-search-chip-active bg-orange-500/20 text-orange-300 border border-orange-500/40"
                  : "reqly-search-chip bg-[#1A1614] text-stone-400 border border-transparent hover:text-stone-200"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-2">
          {error && (
            <div className="px-3 py-6 text-center text-sm text-red-400">{error}</div>
          )}

          {!error && query.trim().length < 2 && (
            <div className="reqly-search-dialog-muted px-3 py-8 text-center text-xs text-stone-500">
              Type at least 2 characters to search by meaning across your authorized projects.
            </div>
          )}

          {!error && query.trim().length >= 2 && !loading && results.length === 0 && (
            <div className="reqly-search-dialog-muted px-3 py-8 text-center text-sm text-stone-400">
              No matching results found.
            </div>
          )}

          {!error && results.length > 0 && (
            <ul className="space-y-1">
              {results.map((hit) => {
                const pct = Math.round(Math.max(0, Math.min(1, hit.similarity)) * 100);
                return (
                  <li key={`${hit.entityType}-${hit.entityId}-${hit.chunkIndex}`}>
                    <button
                      type="button"
                      onClick={() => handleSelect(hit)}
                      className="reqly-search-result flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-[#1E1916] cursor-pointer"
                    >
                      <span className="mt-0.5 shrink-0">{getEntityIcon(hit.entityType)}</span>
                      <span className="min-w-0 flex-1">
                        <span className="mb-0.5 flex flex-wrap items-center gap-2">
                          <span className="reqly-search-badge rounded bg-[#241E1A] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-stone-300">
                            {hit.entityType.replace("_", " ")}
                          </span>
                          {hit.projectName && (
                            <span className="reqly-search-badge inline-flex items-center gap-1 rounded bg-[#1E1916] px-1.5 py-0.5 text-[10px] font-medium text-stone-300 truncate max-w-[180px]">
                              <FolderKanban size={10} className="shrink-0 text-orange-400" />
                              <span className="truncate">{hit.projectName}</span>
                            </span>
                          )}
                          <span className="text-[11px] font-medium text-orange-400">
                            {pct}% match
                          </span>
                        </span>
                        <span className="reqly-search-snippet block text-xs leading-relaxed text-stone-300">
                          {formatSnippet(hit.content)}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
