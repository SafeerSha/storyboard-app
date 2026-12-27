"use client";

import React, { useState, useEffect } from "react";
import {
  ChevronDown,
  ChevronRight,
  Layers,
  AlertCircle,
  Clock,
  CircleDot,
  PlayCircle,
  Eye,
  CheckCircle2,
  ArrowUp,
  ArrowDown,
  Minus,
  Paperclip,
} from "lucide-react";
import {
  type EpicKanbanStatus,
  type EpicPriority,
  EPIC_KANBAN_COLUMNS,
  EPIC_PRIORITIES,
  normalizeEpicStatus,
  getEpicStatusLabel,
  getNextEpicStatus,
  normalizeEpicPriority,
  cleanEpicDescription,
} from "@/lib/types/epic";
import { toast } from "@/lib/toast";
import { Select } from "@/components/ui/Select";
import { EpicMediaModal } from "./EpicMediaModal";

export interface EpicFolderProps {
  id: string;
  name: string;
  description?: string | null;
  status?: string | null;
  priority?: EpicPriority | string | null;
  creatorName?: string;
  storyCount: number;
  isExpanded: boolean;
  onToggle: () => void;
  onStatusCycle?: (newStatus: EpicKanbanStatus) => void;
  onPriorityChange?: (newPriority: EpicPriority) => void;
  hideInlineMediaButton?: boolean;
  autoStatus?: boolean;
  actions?: React.ReactNode;
  headerExtra?: React.ReactNode;
  emptyMessage?: string;
  emptyAction?: React.ReactNode;
  children?: React.ReactNode;
  isUncategorized?: boolean;
  discussion?: React.ReactNode;
  readOnly?: boolean;
}

export function EpicFolder({
  id,
  name,
  description,
  status,
  priority,
  creatorName,
  storyCount,
  isExpanded,
  onToggle,
  onStatusCycle,
  onPriorityChange,
  hideInlineMediaButton = false,
  autoStatus = false,
  actions,
  headerExtra,
  emptyMessage = "No stories in this Module yet.",
  emptyAction,
  children,
  isUncategorized = false,
  discussion,
  readOnly = false,
}: EpicFolderProps) {
  const contentId = `epic-folder-content-${id}`;

  const [optimisticStatus, setOptimisticStatus] = useState<EpicKanbanStatus>(
    normalizeEpicStatus(status)
  );
  const [optimisticPriority, setOptimisticPriority] = useState<EpicPriority>(
    normalizeEpicPriority(priority)
  );
  const [showMediaModal, setShowMediaModal] = useState(false);

  useEffect(() => {
    setOptimisticStatus(normalizeEpicStatus(status));
  }, [status]);

  useEffect(() => {
    setOptimisticPriority(normalizeEpicPriority(priority));
  }, [priority]);

  const columnConfig =
    EPIC_KANBAN_COLUMNS.find((c) => c.id === optimisticStatus) || EPIC_KANBAN_COLUMNS[0];
  const priorityConfig = EPIC_PRIORITIES[optimisticPriority] || EPIC_PRIORITIES.medium;

  // Story 1 (AC-1.2, AC-1.3): Status cycle
  const handleCycleStatus = (e: React.MouseEvent) => {
    e.stopPropagation();
    const next = getNextEpicStatus(optimisticStatus);
    setOptimisticStatus(next);
    onStatusCycle?.(next);
    toast.success("Module status updated", `${name} moved to ${getEpicStatusLabel(next)}`);
  };

  // Story 3 (AC-3.1, AC-3.3): Priority change
  const handlePrioritySelect = (newPriority: EpicPriority, e?: React.ChangeEvent) => {
    e?.stopPropagation();
    setOptimisticPriority(newPriority);
    onPriorityChange?.(newPriority);
    toast.success("Priority updated", `${name} set to ${newPriority.toUpperCase()} priority`);
  };

  const renderPrioritySelect = (mobileOnly = false) => {
    if (isUncategorized) return null;
    const toneClass =
      optimisticPriority === "high"
        ? "text-rose-300 border-rose-500/25 bg-rose-500/10 hover:border-rose-400/40"
        : optimisticPriority === "low"
        ? "text-zinc-400 border-[#2E2924] bg-[#1A1614] hover:border-[#3A322B]"
        : "text-amber-300 border-amber-500/25 bg-amber-500/10 hover:border-amber-400/40";

    return (
      <div
        className={`relative items-center shrink-0 ${
          mobileOnly ? "sm:hidden inline-flex" : "hidden sm:inline-flex"
        }`}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <Select
          value={optimisticPriority}
          onChange={(val) => handlePrioritySelect(val as EpicPriority)}
          ariaLabel={`Change priority for ${name}`}
          size="sm"
          align="right"
          menuWidthClass="w-32"
          triggerClassName={`inline-flex items-center gap-1 cursor-pointer rounded-full px-2 py-0.5 text-[10px] font-semibold tracking-wide border transition-colors outline-none focus:outline-none focus-visible:ring-1 focus-visible:ring-[#F97316] ${toneClass}`}
          icon={
            optimisticPriority === "high" ? (
              <ArrowUp size={10} className="text-rose-400" />
            ) : optimisticPriority === "low" ? (
              <ArrowDown size={10} className="text-zinc-500" />
            ) : (
              <Minus size={10} className="text-amber-400" />
            )
          }
          options={[
            { value: "low", label: "Low", icon: <ArrowDown size={11} className="text-zinc-400" /> },
            { value: "medium", label: "Medium", icon: <Minus size={11} className="text-amber-400" /> },
            { value: "high", label: "High", icon: <ArrowUp size={11} className="text-rose-400" /> },
          ]}
        />
      </div>
    );
  };

  const renderStatusIcon = () => {
    switch (optimisticStatus) {
      case "backlog":
        return <Clock size={13} className="text-zinc-400" />;
      case "todo":
        return <CircleDot size={13} className="text-amber-400" />;
      case "in_progress":
        return <PlayCircle size={13} className="text-[#FB923C]" />;
      case "qa_review":
        return <Eye size={13} className="text-purple-400" />;
      case "done":
        return <CheckCircle2 size={13} className="text-emerald-400" />;
      default:
        return <CircleDot size={13} className="text-zinc-400" />;
    }
  };

  const cleanDesc = cleanEpicDescription(description);

  return (
    <div
      id={`epic-folder-${id}`}
      className={`group/card relative flex flex-col h-full rounded-2xl border transition-all duration-200 focus-within:z-20 hover:z-10 w-full min-w-0 ${
        isUncategorized
          ? "border-amber-500/30 bg-[#14120E]"
          : "border-[#26211D] bg-[#12100E] hover:border-[#3B332C] hover:bg-[#161310] shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]"
      }`}
    >
      {/* Epic Header / Accordion Card */}
      <div
        className={`flex flex-col flex-1 transition-colors ${
          isExpanded ? "border-b border-[#221E1A] rounded-t-2xl" : "rounded-2xl"
        } p-4 sm:p-5`}
      >
        <div className="flex flex-col justify-between flex-1 gap-4 min-w-0">
          {/* Top Clickable Area: Meta + Classic Title */}
          <div
            role="button"
            tabIndex={0}
            onClick={onToggle}
            onKeyDown={(e) => {
              if ((e.key === "Enter" || e.key === " ") && e.target === e.currentTarget) {
                e.preventDefault();
                onToggle();
              }
            }}
            aria-expanded={isExpanded}
            aria-controls={contentId}
            aria-label={`${isExpanded ? "Collapse" : "Expand"} ${name} folder`}
            className="flex flex-col items-start text-left min-w-0 flex-1 group focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] rounded-xl -m-1 p-1 transition cursor-pointer"
          >
            {/* Tier 1: Eyebrow + Count + Priority */}
            <div className="flex w-full items-center justify-between gap-2 mb-2.5">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                {isUncategorized ? (
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-amber-300 bg-amber-500/10 px-2 py-0.5 rounded-full border border-amber-500/25 shrink-0">
                    <AlertCircle size={10} />
                    Uncategorized
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-zinc-500 shrink-0">
                    <Layers size={11} className="text-[#F97316]" />
                    <span>Module</span>
                  </span>
                )}

                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold tabular-nums border shrink-0 ${
                    isUncategorized
                      ? "bg-amber-500/15 text-amber-200 border-amber-500/25"
                      : "bg-[#1A1614] text-zinc-300 border-[#2C2621]"
                  }`}
                  title={`${storyCount} ${storyCount === 1 ? "story" : "stories"}`}
                >
                  {storyCount} {storyCount === 1 ? "story" : "stories"}
                </span>

                {!readOnly && renderPrioritySelect(false)}
              </div>

              <span className="text-zinc-500 group-hover:text-zinc-300 transition shrink-0">
                {isExpanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
              </span>
            </div>

            {/* Tier 2: Crisp Classic Title */}
            <span
              className="block w-full text-[15px] sm:text-[16px] font-semibold text-zinc-100 tracking-[-0.015em] leading-snug group-hover:text-[#FB923C] transition-colors"
              title={name}
            >
              {name}
            </span>

            {/* Tier 3: Quiet Inline Metadata */}
            {(headerExtra || creatorName) && (
              <span className="mt-2 hidden sm:inline-flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
                {headerExtra}
                {creatorName && (
                  <>
                    <span className="text-zinc-700">&middot;</span>
                    <span className="text-zinc-500">By {creatorName}</span>
                  </>
                )}
              </span>
            )}
          </div>

          {/* Refined Bottom Action Bar */}
          <div
            className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#221E1A]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Left: Status Indicator */}
            <div className="flex items-center gap-1.5 min-w-0 max-w-full">
              {!isUncategorized && !readOnly && (
                autoStatus ? (
                  <span
                    title={`Status: ${getEpicStatusLabel(optimisticStatus)} (auto-updated from stories)`}
                    aria-label={`Status: ${getEpicStatusLabel(optimisticStatus)} (automatic)`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#26211D] bg-[#0E0C0A] px-2 py-1 text-[11px] font-medium text-zinc-300 min-w-0 max-w-full"
                  >
                    <span className="shrink-0 flex items-center">{renderStatusIcon()}</span>
                    <span className="hidden sm:inline truncate">{getEpicStatusLabel(optimisticStatus)}</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={handleCycleStatus}
                    title={`Status: ${getEpicStatusLabel(optimisticStatus)} • Click to advance status`}
                    aria-label={`Current status: ${getEpicStatusLabel(optimisticStatus)}. Click to cycle.`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#26211D] bg-[#0E0C0A] px-2 py-1 text-[11px] font-medium text-zinc-300 transition hover:border-[#F97316]/50 hover:text-white cursor-pointer min-w-0 max-w-full"
                  >
                    <span className="shrink-0 flex items-center">{renderStatusIcon()}</span>
                    <span className="hidden sm:inline truncate">{getEpicStatusLabel(optimisticStatus)}</span>
                  </button>
                )
              )}
            </div>

            {/* Right: Attach Media + Actions */}
            <div className="flex items-center gap-1.5 shrink-0 ml-auto">
              {!isUncategorized && !readOnly && !hideInlineMediaButton && (
                <button
                  type="button"
                  onClick={() => setShowMediaModal(true)}
                  title={`Attach media for ${name}`}
                  aria-label={`Attach images and videos to ${name}`}
                  className="grid h-7 w-7 place-items-center rounded-lg border border-[#26211D] bg-[#0E0C0A] text-zinc-400 transition hover:text-[#FB923C] hover:border-[#F97316]/40 cursor-pointer"
                >
                  <Paperclip size={13} />
                </button>
              )}

              {actions}
            </div>
          </div>
        </div>

        {/* Mobile Sub-Row */}
        <div className="sm:hidden mt-3 pt-2.5 border-t border-[#221E1A] space-y-1.5">
          <div className="flex items-center gap-2 text-[10px] text-zinc-400 flex-wrap">
            {!readOnly && renderPrioritySelect(true)}
            {headerExtra}
            {creatorName && (
              <>
                <span className="text-zinc-700">&middot;</span>
                <span className="truncate text-zinc-500">By {creatorName}</span>
              </>
            )}
          </div>
          {cleanDesc && (
            <p className="text-[11px] text-zinc-400 line-clamp-2 leading-relaxed">
              {cleanDesc}
            </p>
          )}
        </div>
      </div>

      {isExpanded && (
        <div id={contentId} className="p-3 sm:p-4 bg-[#0E0C0A]/45 rounded-b-2xl animate-in fade-in-50 duration-150">
          {discussion && <div className="mb-3 sm:mb-4">{discussion}</div>}
          {storyCount === 0 ? (
            <div className="rounded-xl border border-dashed border-[#26211D] bg-[#12100E]/60 py-6 px-3 text-center">
              <p className="text-xs text-zinc-400">{emptyMessage}</p>
              {emptyAction && <div className="mt-3 flex justify-center">{emptyAction}</div>}
            </div>
          ) : (
            <div className="space-y-3">{children}</div>
          )}
        </div>
      )}

      {showMediaModal && (
        <EpicMediaModal
          epicId={id}
          epicName={name}
          onClose={() => setShowMediaModal(false)}
        />
      )}
    </div>
  );
}
