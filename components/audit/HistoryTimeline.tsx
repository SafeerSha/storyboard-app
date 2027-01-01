"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Clock,
  Edit2,
  History,
  Loader2,
  MessageSquare,
  Paperclip,
  Plus,
  RefreshCw,
  Trash2,
  UserPlus,
} from "lucide-react";

interface AuditFieldChange {
  field: string;
  label: string;
  from: unknown;
  to: unknown;
}

interface AuditEntry {
  id: string;
  action: string;
  actor_name?: string | null;
  actorName?: string | null;
  actor_type?: string | null;
  actorType?: string | null;
  details?: {
    title?: string;
    fileName?: string;
    assigneeName?: string;
    preview?: string;
    changes?: AuditFieldChange[];
    [key: string]: unknown;
  };
  created_at?: string;
  createdAt?: string;
}

interface StoryRevisionSummary {
  id: string;
  revision_number?: number;
  revisionNumber?: number;
  title: string;
  status: string;
  created_at?: string;
  createdAt?: string;
}

interface HistoryTimelineProps {
  entityType: "task" | "story";
  entityId: string;
  refreshKey?: number | string;
  collapsible?: boolean;
  defaultOpen?: boolean;
}

type HistoryFilter = "all" | "updates" | "notes" | "files";

function getEntryDate(raw?: string): Date | null {
  if (!raw) return null;
  const dt = new Date(raw);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

function formatFullTimestamp(raw?: string): string {
  const dt = getEntryDate(raw);
  if (!dt) return "";
  return dt.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatRelativeTime(raw?: string): string {
  const dt = getEntryDate(raw);
  if (!dt) return "";
  const diffSec = Math.floor((Date.now() - dt.getTime()) / 1000);
  if (diffSec < 45) return "just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return dt.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

function formatDayGroupLabel(raw?: string): string {
  const dt = getEntryDate(raw);
  if (!dt) return "Earlier";
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfEntry = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate()).getTime();
  const diffDays = Math.round((startOfToday - startOfEntry) / 86_400_000);
  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  return dt.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: dt.getFullYear() === now.getFullYear() ? undefined : "numeric",
  });
}

function formatAuditValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "None";
  if (Array.isArray(value)) {
    if (value.length === 0) return "Empty";
    const summary = value
      .slice(0, 3)
      .map((item) => String(item))
      .join(", ");
    return value.length > 3 ? `${summary} (+${value.length - 3} more)` : summary;
  }
  if (typeof value === "object") {
    try {
      return JSON.stringify(value).slice(0, 120);
    } catch {
      return "[Object]";
    }
  }
  const str = String(value);
  if (/^\d{4}-\d{2}-\d{2}T/.test(str)) {
    const dt = new Date(str);
    if (!Number.isNaN(dt.getTime())) {
      return dt.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
    }
  }
  return str.replace(/_/g, " ");
}

function getActionCategory(action: string): Exclude<HistoryFilter, "all"> {
  if (action.includes("note")) return "notes";
  if (action.includes("attachment")) return "files";
  return "updates";
}

function getActionMeta(action: string): {
  verb: string;
  icon: React.ReactNode;
  nodeClass: string;
} {
  switch (action) {
    case "task.created":
      return {
        verb: "created this task",
        icon: <Plus size={11} />,
        nodeClass: "bg-emerald-500/15 text-emerald-400 border-emerald-500/35",
      };
    case "story.created":
      return {
        verb: "created this story",
        icon: <Plus size={11} />,
        nodeClass: "bg-emerald-500/15 text-emerald-400 border-emerald-500/35",
      };
    case "task.updated":
    case "story.updated":
      return {
        verb: "updated",
        icon: <Edit2 size={10} />,
        nodeClass: "bg-[#F97316]/15 text-[#FB923C] border-[#F97316]/35",
      };
    case "task.deleted":
    case "story.deleted":
      return {
        verb: "deleted this item",
        icon: <Trash2 size={10} />,
        nodeClass: "bg-rose-500/15 text-rose-400 border-rose-500/35",
      };
    case "task.note_added":
      return {
        verb: "added a note",
        icon: <MessageSquare size={10} />,
        nodeClass: "bg-sky-500/15 text-sky-400 border-sky-500/35",
      };
    case "task.note_updated":
      return {
        verb: "edited a note",
        icon: <Edit2 size={10} />,
        nodeClass: "bg-sky-500/15 text-sky-400 border-sky-500/35",
      };
    case "story.note_added":
      return {
        verb: "added a discussion note",
        icon: <MessageSquare size={10} />,
        nodeClass: "bg-sky-500/15 text-sky-400 border-sky-500/35",
      };
    case "story.note_deleted":
      return {
        verb: "deleted a discussion note",
        icon: <Trash2 size={10} />,
        nodeClass: "bg-rose-500/15 text-rose-400 border-rose-500/35",
      };
    case "story.feedback_resolved":
      return {
        verb: "resolved feedback",
        icon: <Clock size={10} />,
        nodeClass: "bg-emerald-500/15 text-emerald-400 border-emerald-500/35",
      };
    case "story.feedback_reopened":
      return {
        verb: "reopened feedback",
        icon: <Clock size={10} />,
        nodeClass: "bg-amber-500/15 text-amber-300 border-amber-500/35",
      };
    case "task.attachment_added":
    case "story.attachment_added":
      return {
        verb: "attached a file",
        icon: <Paperclip size={10} />,
        nodeClass: "bg-indigo-500/15 text-indigo-300 border-indigo-500/35",
      };
    case "task.attachment_removed":
    case "story.attachment_removed":
      return {
        verb: "removed an attachment",
        icon: <Trash2 size={10} />,
        nodeClass: "bg-rose-500/15 text-rose-400 border-rose-500/35",
      };
    case "story.reviewer_assigned":
      return {
        verb: "assigned a member",
        icon: <UserPlus size={10} />,
        nodeClass: "bg-amber-500/15 text-amber-300 border-amber-500/35",
      };
    case "story.reviewer_removed":
      return {
        verb: "removed an assignee",
        icon: <Trash2 size={10} />,
        nodeClass: "bg-zinc-500/15 text-zinc-300 border-zinc-500/35",
      };
    default:
      return {
        verb: action.replace(/[._]/g, " "),
        icon: <Clock size={10} />,
        nodeClass: "bg-zinc-500/15 text-zinc-300 border-zinc-500/35",
      };
  }
}

export function HistoryTimeline({
  entityType,
  entityId,
  refreshKey,
  collapsible = false,
  defaultOpen = true,
}: HistoryTimelineProps) {
  const [open, setOpen] = useState(defaultOpen);
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [revisions, setRevisions] = useState<StoryRevisionSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [filter, setFilter] = useState<HistoryFilter>("all");

  const endpoint =
    entityType === "task"
      ? `/api/tasks/${encodeURIComponent(entityId)}/history`
      : `/api/stories/${encodeURIComponent(entityId)}/history`;

  const loadHistory = useCallback(async () => {
    if (!entityId) return;
    setLoading(true);
    try {
      const res = await fetch(endpoint, { headers: { "x-skip-loader": "1" } });
      if (!res.ok) return;
      const data = await res.json();
      setEntries(Array.isArray(data?.history) ? data.history : []);
      setRevisions(Array.isArray(data?.revisions) ? data.revisions : []);
      setHasLoaded(true);
    } catch {
      // Non-blocking
    } finally {
      setLoading(false);
    }
  }, [endpoint, entityId]);

  useEffect(() => {
    if (collapsible && !open) return;
    void loadHistory();
  }, [collapsible, open, loadHistory, refreshKey]);

  const filteredEntries = useMemo(() => {
    if (filter === "all") return entries;
    return entries.filter((e) => getActionCategory(e.action) === filter);
  }, [entries, filter]);

  const groupedEntries = useMemo(() => {
    const groups: Array<{ label: string; items: AuditEntry[] }> = [];
    for (const entry of filteredEntries) {
      const label = formatDayGroupLabel(entry.created_at || entry.createdAt);
      const last = groups[groups.length - 1];
      if (last && last.label === label) {
        last.items.push(entry);
      } else {
        groups.push({ label, items: [entry] });
      }
    }
    return groups;
  }, [filteredEntries]);

  const totalCount = entries.length > 0 ? entries.length : revisions.length;
  const showFilters = entries.length >= 3;

  const filterOptions: Array<{ id: HistoryFilter; label: string }> = [
    { id: "all", label: "All" },
    { id: "updates", label: "Updates" },
    { id: "notes", label: "Notes" },
    { id: "files", label: "Files" },
  ];

  const content = (
    <div className="space-y-3">
      {showFilters && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1">
            {filterOptions.map((opt) => {
              const active = filter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFilter(opt.id)}
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition cursor-pointer border ${
                    active
                      ? "border-[#F97316]/50 bg-[#F97316]/15 text-[#FB923C]"
                      : "border-transparent bg-[#1A1614] text-zinc-400 hover:text-zinc-200 hover:border-[#2C2621]"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {!collapsible && (
            <button
              type="button"
              onClick={() => void loadHistory()}
              disabled={loading}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-400 hover:text-zinc-100 transition cursor-pointer disabled:opacity-50"
            >
              <RefreshCw size={11} className={loading ? "animate-spin" : ""} />
              Refresh
            </button>
          )}
        </div>
      )}

      {loading && !hasLoaded ? (
        <div className="flex items-center justify-center gap-2 py-6 text-xs text-zinc-400">
          <Loader2 size={14} className="animate-spin text-[#F97316]" />
          Loading activity...
        </div>
      ) : groupedEntries.length > 0 ? (
        <div className="space-y-4">
          {groupedEntries.map((group) => (
            <div key={group.label} className="space-y-1.5">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  {group.label}
                </span>
                <span className="h-px flex-1 bg-[#26211D]" />
              </div>

              <ol className="relative pl-6 space-y-3">
                {/* Vertical timeline rail */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-[10px] top-2 bottom-2 w-px bg-[#2C2621]"
                />

                {group.items.map((entry) => {
                  const meta = getActionMeta(entry.action);
                  const actor = entry.actor_name || entry.actorName || "System";
                  const rawTs = entry.created_at || entry.createdAt;
                  const relTs = formatRelativeTime(rawTs);
                  const fullTs = formatFullTimestamp(rawTs);
                  const changes = Array.isArray(entry.details?.changes)
                    ? entry.details!.changes!
                    : [];

                  const summaryText =
                    entry.action.endsWith(".updated") && changes.length === 1
                      ? `updated ${changes[0].label.toLowerCase()}`
                      : entry.action.endsWith(".updated") && changes.length > 1
                        ? `updated ${changes.length} fields`
                        : meta.verb;

                  return (
                    <li key={entry.id} className="relative">
                      {/* Timeline icon node */}
                      <span
                        className={`absolute -left-6 top-0.5 grid h-[21px] w-[21px] place-items-center rounded-full border ${meta.nodeClass}`}
                      >
                        {meta.icon}
                      </span>

                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                          <p className="text-xs text-zinc-300 leading-snug">
                            <span className="font-semibold text-zinc-100">
                              {actor}
                            </span>{" "}
                            <span className="text-zinc-400">{summaryText}</span>
                          </p>
                          {relTs && (
                            <span
                              title={fullTs}
                              className="text-[10px] text-zinc-500 whitespace-nowrap shrink-0"
                            >
                              {relTs}
                            </span>
                          )}
                        </div>

                        {changes.length > 0 && (
                          <div className="space-y-1.5">
                            {changes.map((ch, idx) => {
                              const fromText = formatAuditValue(ch.from);
                              const toText = formatAuditValue(ch.to);
                              const isLong =
                                fromText.length > 36 ||
                                toText.length > 36 ||
                                fromText.includes("\n") ||
                                toText.includes("\n");

                              if (isLong) {
                                return (
                                  <div
                                    key={`${ch.field}-${idx}`}
                                    className="rounded-lg border border-[#26211D] bg-[#0F0D0B] overflow-hidden text-[11px]"
                                  >
                                    {changes.length > 1 && (
                                      <div className="px-2.5 py-1 border-b border-[#221E1A] text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                                        {ch.label}
                                      </div>
                                    )}
                                    <div className="border-l-2 border-rose-500/60 bg-rose-500/5 px-2.5 py-1 text-rose-300/90 break-words whitespace-pre-wrap">
                                      <span className="mr-1.5 font-mono text-rose-400/80 select-none">−</span>
                                      {fromText}
                                    </div>
                                    <div className="border-l-2 border-emerald-500/60 bg-emerald-500/5 px-2.5 py-1 text-emerald-300 break-words whitespace-pre-wrap">
                                      <span className="mr-1.5 font-mono text-emerald-400/80 select-none">+</span>
                                      {toText}
                                    </div>
                                  </div>
                                );
                              }

                              return (
                                <div
                                  key={`${ch.field}-${idx}`}
                                  className="flex flex-wrap items-center gap-1.5 text-[11px]"
                                >
                                  {changes.length > 1 && (
                                    <span className="text-zinc-500 font-medium">
                                      {ch.label}:
                                    </span>
                                  )}
                                  <span className="rounded bg-rose-500/10 border border-rose-500/20 px-1.5 py-0.5 text-rose-300 line-through">
                                    {fromText}
                                  </span>
                                  <span className="text-zinc-500">→</span>
                                  <span className="rounded bg-emerald-500/10 border border-emerald-500/20 px-1.5 py-0.5 text-emerald-300 font-medium">
                                    {toText}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {entry.details?.fileName && (
                          <div className="inline-flex items-center gap-1.5 rounded-md border border-[#26211D] bg-[#14110F] px-2 py-0.5 text-[11px] text-zinc-300 max-w-full">
                            <Paperclip size={10} className="text-indigo-400 shrink-0" />
                            <span className="truncate">{String(entry.details.fileName)}</span>
                          </div>
                        )}

                        {entry.details?.assigneeName && (
                          <p className="text-[11px] text-zinc-400">
                            Assignee:{" "}
                            <span className="font-medium text-zinc-200">
                              {String(entry.details.assigneeName)}
                            </span>
                          </p>
                        )}

                        {entry.details?.preview && (
                          <p className="border-l-2 border-sky-500/40 pl-2.5 text-[11px] text-zinc-400 italic break-words">
                            {String(entry.details.preview)}
                          </p>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>
          ))}
        </div>
      ) : entries.length > 0 ? (
        <p className="text-xs text-zinc-500 text-center py-5 border border-dashed border-[#26211D] rounded-xl">
          No {filter} activity yet.
        </p>
      ) : revisions.length > 0 ? (
        <ol className="relative pl-6 space-y-2.5">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-[10px] top-2 bottom-2 w-px bg-[#2C2621]"
          />
          {revisions.map((rev) => {
            const num = rev.revision_number ?? rev.revisionNumber;
            const rawTs = rev.created_at || rev.createdAt;
            return (
              <li key={rev.id} className="relative flex items-baseline justify-between gap-2 text-xs">
                <span className="absolute -left-6 top-0.5 grid h-[21px] w-[21px] place-items-center rounded-full border border-[#F97316]/35 bg-[#F97316]/15 text-[#FB923C]">
                  <History size={10} />
                </span>
                <div className="min-w-0 truncate">
                  <span className="font-semibold text-[#FB923C]">Rev #{num}</span>{" "}
                  <span className="text-zinc-200">{rev.title}</span>
                  <span className="ml-1.5 rounded bg-[#1A1614] border border-[#2C2621] px-1.5 py-0.5 text-[10px] text-zinc-400">
                    {rev.status.replace(/_/g, " ")}
                  </span>
                </div>
                {rawTs && (
                  <span
                    title={formatFullTimestamp(rawTs)}
                    className="text-[10px] text-zinc-500 shrink-0"
                  >
                    {formatRelativeTime(rawTs)}
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="text-xs text-zinc-500 text-center py-6 border border-dashed border-[#26211D] rounded-xl">
          No modification history recorded yet.
        </p>
      )}
    </div>
  );

  if (!collapsible) {
    return (
      <div className="space-y-3">
        {!showFilters && (
          <div className="flex items-center justify-end">
            <button
              type="button"
              onClick={() => void loadHistory()}
              disabled={loading}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-400 hover:text-zinc-100 transition cursor-pointer disabled:opacity-50"
            >
              <RefreshCw size={11} className={loading ? "animate-spin" : ""} />
              Refresh
            </button>
          </div>
        )}
        {content}
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-[#26211D] bg-[#12100E] p-3.5 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          className="flex items-center gap-2 text-left cursor-pointer"
        >
          {open ? (
            <ChevronDown size={14} className="text-[#FB923C]" />
          ) : (
            <ChevronRight size={14} className="text-zinc-500" />
          )}
          <History size={14} className="text-[#FB923C]" />
          <span className="text-xs font-bold uppercase tracking-wider text-zinc-100">
            History & Audit
          </span>
          {hasLoaded && (
            <span className="rounded-full bg-[#F97316]/15 px-2 py-0.2 text-[10px] font-bold text-[#FB923C]">
              {totalCount}
            </span>
          )}
        </button>

        {open && (
          <button
            type="button"
            onClick={() => void loadHistory()}
            disabled={loading}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#FB923C] hover:underline cursor-pointer disabled:opacity-50"
          >
            <RefreshCw size={11} className={loading ? "animate-spin" : ""} />
            Refresh
          </button>
        )}
      </div>

      {open && content}
    </div>
  );
}
