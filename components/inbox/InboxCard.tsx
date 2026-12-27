"use client";

import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Archive,
  ArrowRight,
  CheckCircle2,
  Clock,
  Compass,
  ExternalLink,
  FlaskConical,
  FolderKanban,
  Lightbulb,
  MoreHorizontal,
  Pencil,
  Sparkles,
  Trash2,
} from "lucide-react";
import { DropdownMenu, type DropdownItem } from "@/components/ui/DropdownMenu";
import type { InboxItemPriority, InboxItemStatus, InboxItemType, ProjectInboxItem } from "@/lib/types";

interface InboxCardProps {
  item: ProjectInboxItem;
  onEdit?: (item: ProjectInboxItem) => void;
  onConvert?: (item: ProjectInboxItem) => void;
  onStatusChange?: (item: ProjectInboxItem, newStatus: InboxItemStatus) => void;
  onPriorityChange?: (item: ProjectInboxItem, newPriority: InboxItemPriority) => void;
  onArchiveToggle?: (item: ProjectInboxItem) => void;
  onDelete?: (item: ProjectInboxItem) => void;
}

function formatRelativeTime(dateString: string) {
  const date = new Date(dateString);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMinutes = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMinutes / 60);
  const diffDays = Math.floor(diffHours / 24);

  if (diffMinutes < 1) return "Just now";
  if (diffMinutes < 60) return `${diffMinutes}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function getTypeMeta(type: InboxItemType) {
  switch (type) {
    case "upcoming_project":
      return { label: "Upcoming Project", icon: "📱", color: "text-sky-300 bg-sky-500/12 border-sky-400/25" };
    case "research":
      return { label: "Research", icon: "🔬", color: "text-purple-300 bg-purple-500/12 border-purple-400/25" };
    case "opportunity":
      return { label: "Opportunity", icon: "⚡", color: "text-emerald-300 bg-emerald-500/12 border-emerald-400/25" };
    case "experiment":
      return { label: "Experiment", icon: "🧪", color: "text-cyan-300 bg-cyan-500/12 border-cyan-400/25" };
    case "feature":
      return { label: "Feature", icon: "🧩", color: "text-indigo-300 bg-indigo-500/12 border-indigo-400/25" };
    default:
      return { label: "Product Idea", icon: "🧠", color: "text-amber-300 bg-amber-500/12 border-amber-400/25" };
  }
}

function getStatusBadge(status: InboxItemStatus) {
  switch (status) {
    case "exploring":
      return { label: "Exploring", className: "bg-sky-500/10 text-sky-300 border-sky-400/20" };
    case "researching":
      return { label: "Researching", className: "bg-purple-500/10 text-purple-300 border-purple-400/20" };
    case "planned":
      return { label: "Planned", className: "bg-indigo-500/10 text-indigo-300 border-indigo-400/20" };
    case "ready":
      return { label: "Ready", className: "bg-emerald-500/10 text-emerald-300 border-emerald-400/20" };
    case "archived":
      return { label: "Archived", className: "bg-zinc-500/10 text-zinc-400 border-zinc-500/20" };
    default:
      return { label: "Inbox", className: "bg-[#1A1614] text-zinc-300 border-[#26211D]" };
  }
}

function getPriorityIndicator(priority: InboxItemPriority) {
  switch (priority) {
    case "high":
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-300 bg-amber-500/10 px-2 py-0.5 rounded-full border border-amber-400/25">
          <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
          High
        </span>
      );
    case "low":
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-400 bg-zinc-500/10 px-2 py-0.5 rounded-full border border-zinc-500/20">
          <span className="h-1.5 w-1.5 rounded-full bg-zinc-500" />
          Low
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-300 bg-indigo-500/10 px-2 py-0.5 rounded-full border border-indigo-400/25">
          <span className="h-1.5 w-1.5 rounded-full bg-indigo-400" />
          Medium
        </span>
      );
  }
}

export function InboxCard({
  item,
  onEdit,
  onConvert,
  onStatusChange,
  onPriorityChange,
  onArchiveToggle,
  onDelete,
}: InboxCardProps) {
  const typeMeta = getTypeMeta(item.type);
  const statusMeta = getStatusBadge(item.status);
  const router = useRouter();

  const menuItems: DropdownItem[] = [
    {
      label: "Open Workspace",
      icon: <Compass size={14} className="text-slate-400" />,
      onClick: () => router.push(`/inbox/${item.id}`),
    },
    ...(onEdit
      ? [
          {
            label: "Edit Details",
            icon: <Pencil size={14} className="text-slate-400" />,
            onClick: () => onEdit(item),
          },
        ]
      : []),
    ...(onConvert && !item.converted_project_id
      ? [
          {
            label: "Convert to Project",
            icon: <FolderKanban size={14} className="text-[#F97316]" />,
            onClick: () => onConvert(item),
          },
        ]
      : []),
    ...(onArchiveToggle
      ? [
          {
            label: item.status === "archived" ? "Restore to Inbox" : "Archive Idea",
            icon: <Archive size={14} className="text-slate-400" />,
            onClick: () => onArchiveToggle(item),
          },
        ]
      : []),
    ...(onDelete
      ? [
          {
            label: "Delete Idea",
            icon: <Trash2 size={14} />,
            variant: "danger" as const,
            onClick: () => onDelete(item),
          },
        ]
      : []),
  ];

  return (
    <div className="group relative rounded-2xl border border-[#26211D] bg-[#12100E] p-5 transition-all duration-150 hover:border-[#3A322B] hover:bg-[#171411] flex flex-col justify-between">
      <div>
        {/* Top Header Row */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium border ${typeMeta.color}`}
            >
              <span>{typeMeta.icon}</span>
              <span>{typeMeta.label}</span>
            </span>

            <span
              className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-medium border ${statusMeta.className}`}
            >
              {statusMeta.label}
            </span>

            {getPriorityIndicator(item.priority)}
          </div>

          {/* Action Menu */}
          <div className="shrink-0 -mr-1.5 -mt-1" onClick={(e) => e.stopPropagation()}>
            <DropdownMenu
              items={menuItems}
              align="right"
              ariaLabel="Idea options"
              trigger={
                <button
                  type="button"
                  className="grid h-8 w-8 place-items-center rounded-lg text-zinc-500 hover:bg-[#1A1614] hover:text-zinc-200 transition cursor-pointer"
                  aria-label="Idea options"
                >
                  <MoreHorizontal size={16} />
                </button>
              }
            />
          </div>
        </div>

        {/* Title */}
        <Link href={`/inbox/${item.id}`} className="block mt-3.5 transition">
          <h3 className="text-[15px] font-semibold tracking-tight text-white group-hover:text-[#FB923C] transition line-clamp-2 leading-snug">
            {item.title}
          </h3>
        </Link>

        {/* Description / Content */}
        {item.description ? (
          <p className="mt-2 text-xs text-zinc-400 line-clamp-2 leading-relaxed">
            {item.description}
          </p>
        ) : (
          <p className="mt-2 text-xs text-zinc-600 italic">No description recorded yet.</p>
        )}
      </div>

      {/* Footer / Converted Banner / Relative time */}
      <div className="mt-4 pt-3 border-t border-[#221E1A] flex items-center justify-between gap-3 text-xs">
        {item.converted_project_id ? (
          <Link
            href={`/project/${item.converted_project_id}`}
            className="inline-flex items-center gap-1.5 font-medium text-emerald-300 bg-emerald-500/10 border border-emerald-400/20 px-2 py-0.5 rounded-md hover:underline"
            onClick={(e) => e.stopPropagation()}
          >
            <CheckCircle2 size={12} className="text-emerald-400" />
            <span>Converted</span>
            <ArrowRight size={11} />
          </Link>
        ) : (
          <span className="text-[11px] text-zinc-500 tabular-nums">
            Updated {formatRelativeTime(item.updated_at)}
          </span>
        )}

        <Link
          href={`/inbox/${item.id}`}
          className="inline-flex items-center gap-1 text-xs font-semibold text-[#FB923C] hover:text-[#FDBA74] transition ml-auto"
        >
          <span>Explore</span>
          <ArrowRight size={13} />
        </Link>
      </div>
    </div>
  );
}
