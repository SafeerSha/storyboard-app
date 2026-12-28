"use client";

import React, { useState, useRef, useEffect } from "react";
import {
  CheckCircle2,
  Copy,
  MessageSquare,
  CheckSquare,
  Plus,
  GitBranch,
  GitPullRequest,
  Trash2,
  UserPlus,
  Check,
} from "lucide-react";
import { DeleteConfirmPopover } from "@/components/ui/DeleteConfirmPopover";
import { Badge, type BadgeVariant } from "@/components/ui/Badge";
import { Select } from "@/components/ui/Select";
import { Tooltip } from "@/components/ui/Tooltip";
import {
  STORY_QUICK_STATUSES,
  BUG_QUICK_STATUSES,
  STORY_TYPE_CONFIG,
  extractStoryType,
  normalizeStoryStatus,
  type Story,
  type StoryStatus,
} from "@/lib/types";
import type { StoryGitLinkField } from "@/components/stories/StoryGitLinksModal";

interface StoryCardProps {
  story: Story;
  isSelected?: boolean;
  openFeedbackCount?: number;
  creatorName?: string;
  tasksCount?: number;
  completedTasksCount?: number;
  onCreateTask?: (story: Story) => void;
  onEditGitLinks?: (story: Story, field: StoryGitLinkField) => void;
  onCopyMcpPrompt?: (story: Story) => void;
  onStatusChange?: (story: Story, newStatus: StoryStatus) => void;
  onDelete?: (story: Story) => void;
  assignableMembers?: Array<{
    id: string;
    name: string;
    username?: string | null;
    role?: string | null;
  }>;
  onToggleAssignee?: (story: Story, memberId: string, assign: boolean) => Promise<void> | void;
  onClick?: () => void;
  bottomSection?: React.ReactNode;
}

export function StoryCard({
  story,
  isSelected = false,
  openFeedbackCount,
  creatorName,
  tasksCount,
  completedTasksCount,
  onCreateTask,
  onEditGitLinks,
  onCopyMcpPrompt,
  onStatusChange,
  onDelete,
  assignableMembers,
  onToggleAssignee,
  onClick,
  bottomSection,
}: StoryCardProps) {
  const [assignOpen, setAssignOpen] = useState(false);
  const [assignBusyId, setAssignBusyId] = useState<string | null>(null);
  const assignRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!assignOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (assignRef.current && !assignRef.current.contains(e.target as Node)) {
        setAssignOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [assignOpen]);

  const assignedIds = new Set(
    (story.reviewers?.map((r) => r.team_user_id || r.id) || story.reviewer_ids || []).map(String)
  );
  const assignedUsernames = new Set(
    (story.reviewers || [])
      .map((r) => r.username?.toLowerCase().trim())
      .filter(Boolean) as string[]
  );
  const assignedList = story.reviewers || [];

  const getInitials = (name?: string | null) => {
    const clean = (name || "?").trim();
    const parts = clean.split(/\s+/);
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return clean.slice(0, 2).toUpperCase();
  };
  const statusVariant = normalizeStoryStatus(story.status);
  const storyType = extractStoryType(story);
  const typeConfig = STORY_TYPE_CONFIG[storyType];
  const criteriaCount = story.acceptance_criteria?.length ?? 0;
  const assumptionsCount = story.assumptions?.length ?? 0;
  const clarificationsCount = story.clarifications?.length ?? 0;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => {
        if ((e.key === "Enter" || e.key === " ") && e.target === e.currentTarget) {
          e.preventDefault();
          onClick?.();
        }
      }}
      className={`group w-full min-w-0 text-left rounded-xl border p-3.5 sm:p-4 transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F97316] cursor-pointer select-none ${
        isSelected
          ? "border-[#F97316] bg-gradient-to-b from-white via-white to-[#FDFBF7] shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_4px_16px_rgba(15,23,42,0.07),0_1.5px_3px_rgba(180,130,30,0.18)] ring-1 ring-[#F97316]/40"
          : "border-slate-200/90 bg-white hover:border-[#F97316]/40 hover:shadow-[0_4px_16px_rgba(15,23,42,0.05)]"
      }`}
    >
      <div className="flex items-start justify-between gap-2.5 sm:gap-3 min-w-0 w-full">
        <div className="min-w-0 flex-1">
          {/* Metadata Row */}
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 mb-1">
            <span
              className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${typeConfig.badgeClass}`}
            >
              {typeConfig.label}
            </span>
            {story.tracking_code && (
              <span
                className="font-mono text-[10px] font-semibold text-zinc-400 bg-[#1A1614] px-1.5 py-0.5 rounded border border-[#2C2621] tabular-nums"
                title={`Tracking ID: #${story.tracking_code}`}
              >
                #{story.tracking_code}
              </span>
            )}
            <span className="text-[rgba(15,23,42,0.2)] text-xs">•</span>
            <span className="text-[11px] font-medium text-[#334155]">
              {criteriaCount} {criteriaCount === 1 ? "criterion" : "criteria"}
            </span>

            {assumptionsCount > 0 && (
              <>
                <span className="text-zinc-600 text-xs">•</span>
                <span className="text-[11px] font-medium text-zinc-400">
                  {assumptionsCount} {assumptionsCount === 1 ? "assumption" : "assumptions"}
                </span>
              </>
            )}

            {clarificationsCount > 0 && (
              <>
                <span className="text-zinc-600 text-xs">•</span>
                <span className="text-[11px] font-medium text-zinc-400">
                  {clarificationsCount} {clarificationsCount === 1 ? "clarification" : "clarifications"}
                </span>
              </>
            )}

            {story.team_review_status === "approved" && (
              <>
                <span className="text-[rgba(15,23,42,0.2)] text-xs">•</span>
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#059669] bg-[rgba(5,150,105,0.08)] px-1.5 py-0.2 rounded border border-[rgba(5,150,105,0.16)]">
                  <CheckCircle2 size={11} className="stroke-[2.5]" />
                  Team Approved
                </span>
              </>
            )}

            {story.reviewers && story.reviewers.length > 0 && (
              <>
                <span className="text-[rgba(15,23,42,0.2)] text-xs">•</span>
                <span
                  className="text-[11px] font-medium text-[#334155] bg-zinc-100 px-1.5 py-0.2 rounded border border-zinc-200"
                  title={`Assigned: ${story.reviewers.map((r) => `${r.name || r.username}${r.role && r.role !== "member" ? ` (${r.role})` : ""}`).join(", ")}`}
                >
                  {story.reviewers.length} assigned
                </span>
              </>
            )}

            {openFeedbackCount !== undefined && openFeedbackCount > 0 && (
              <>
                <span className="text-[rgba(15,23,42,0.2)] text-xs">•</span>
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#D97706] bg-[rgba(217,119,6,0.08)] px-1.5 py-0.2 rounded border border-[rgba(217,119,6,0.16)]">
                  <MessageSquare size={11} />
                  {openFeedbackCount} open feedback
                </span>
              </>
            )}

            {tasksCount !== undefined && tasksCount > 0 && (
              <>
                <span className="text-[rgba(15,23,42,0.2)] text-xs">•</span>
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#C2410C] bg-gradient-to-b from-[#FEF9EE] to-[#F5EAD4] px-1.5 py-0.2 rounded border border-[#F97316]/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.8),0_1px_2px_rgba(120,80,15,0.06)]">
                  <CheckSquare size={11} />
                  {completedTasksCount !== undefined ? `${completedTasksCount}/${tasksCount}` : tasksCount} {tasksCount === 1 ? "task" : "tasks"}
                </span>
              </>
            )}

            {story.feature_branch && (
              <>
                <span className="text-[rgba(15,23,42,0.2)] text-xs">•</span>
                <span
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#334155] bg-zinc-100 px-1.5 py-0.2 rounded border border-zinc-200 max-w-[200px]"
                  title={`Feature branch: ${story.feature_branch}`}
                >
                  <GitBranch size={11} className="shrink-0" />
                  <span className="font-mono truncate">{story.feature_branch}</span>
                </span>
              </>
            )}

            {story.pull_request_url && (
              <>
                <span className="text-[rgba(15,23,42,0.2)] text-xs">•</span>
                <a
                  href={story.pull_request_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#6E5494] bg-[rgba(110,84,148,0.08)] px-1.5 py-0.2 rounded border border-[rgba(110,84,148,0.16)] hover:bg-[rgba(110,84,148,0.15)] transition"
                  title={`Pull request: ${story.pull_request_url}`}
                >
                  <GitPullRequest size={11} className="stroke-[2.5]" />
                  Pull Request
                </a>
              </>
            )}

            {creatorName && (
              <>
                <span className="text-[rgba(15,23,42,0.2)] text-xs">•</span>
                <span className="text-[11px] font-medium text-[#334155] truncate max-w-[140px]">
                  By {creatorName}
                </span>
              </>
            )}
          </div>

          {/* Title - line-clamp-2 ensures full titles display and wrap gracefully */}
          <div className="text-xs sm:text-sm font-semibold text-[#0F172A] tracking-tight group-hover:text-[#C2410C] transition line-clamp-2 leading-snug">
            {story.title}
          </div>

          {/* Description hidden in listing; shown on story detail page */}
        </div>

        {/* Actions & Status Badge - hover buttons hidden on mobile to free up entire card width */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          {onCreateTask && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onCreateTask(story);
              }}
              title="Create new task against this story"
              className="hidden sm:inline-flex opacity-0 group-hover:opacity-100 transition-opacity items-center gap-1 text-[11px] font-semibold text-[#C2410C] hover:bg-[rgba(249,115,22,0.15)] bg-[rgba(249,115,22,0.08)] px-2 py-0.5 rounded-lg border border-[rgba(249,115,22,0.2)] cursor-pointer"
            >
              <Plus size={11} className="stroke-[2.5]" />
              <span>Task</span>
            </button>
          )}
          {onEditGitLinks && !story.feature_branch && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onEditGitLinks(story, "feature_branch");
              }}
              title="Add feature branch for this story"
              className="hidden sm:inline-flex opacity-0 group-hover:opacity-100 transition-opacity items-center gap-1 text-[11px] font-semibold text-[#4A5B8C] hover:bg-[rgba(74,91,140,0.15)] bg-[rgba(74,91,140,0.07)] px-2 py-0.5 rounded-lg border border-[rgba(74,91,140,0.2)] cursor-pointer"
            >
              <GitBranch size={11} className="stroke-[2.5]" />
              <span>Branch</span>
            </button>
          )}
          {onEditGitLinks && !story.pull_request_url && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onEditGitLinks(story, "pull_request_url");
              }}
              title="Add pull request link for this story"
              className="hidden sm:inline-flex opacity-0 group-hover:opacity-100 transition-opacity items-center gap-1 text-[11px] font-semibold text-[#6E5494] hover:bg-[rgba(110,84,148,0.15)] bg-[rgba(110,84,148,0.07)] px-2 py-0.5 rounded-lg border border-[rgba(110,84,148,0.2)] cursor-pointer"
            >
              <GitPullRequest size={11} className="stroke-[2.5]" />
              <span>PR</span>
            </button>
          )}
          {assignableMembers && onToggleAssignee && (
            <div ref={assignRef} className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
              <Tooltip
                content={
                  assignedList.length > 0
                    ? `Assigned: ${assignedList.map((r) => r.name || r.username).join(", ")}`
                    : "Assign to team member"
                }
                disabled={assignOpen}
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setAssignOpen((prev) => !prev);
                  }}
                  aria-label={`Assign members to ${story.title}`}
                  className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold transition cursor-pointer ${
                    assignedList.length > 0
                      ? "border-[#F97316]/35 bg-[#F97316]/12 text-[#FB923C] hover:bg-[#F97316]/20"
                      : "border-transparent text-zinc-400 hover:border-[#2E2924] hover:bg-[#1A1614] hover:text-zinc-200"
                  }`}
                >
                  {assignedList.length > 0 ? (
                    <>
                      <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#F97316]/25 text-[9px] font-bold text-[#FDBA74]">
                        {getInitials(assignedList[0].name || assignedList[0].username)}
                      </span>
                      {assignedList.length > 1 && (
                        <span className="text-[10px] font-mono">+{assignedList.length - 1}</span>
                      )}
                    </>
                  ) : (
                    <UserPlus size={13} />
                  )}
                </button>
              </Tooltip>

              {assignOpen && (
                <div
                  className="absolute right-0 top-full mt-1.5 z-40 w-56 rounded-xl border border-[#2C2621] bg-[#12100E] p-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.65)]"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    Assign Story
                  </div>
                  {assignableMembers.length === 0 ? (
                    <div className="px-2 py-2.5 text-[11px] text-zinc-500">
                      No team members in this project yet.
                    </div>
                  ) : (
                    <div className="max-h-48 overflow-y-auto space-y-0.5">
                      {assignableMembers.map((member) => {
                        const isAssigned =
                          assignedIds.has(String(member.id)) ||
                          Boolean(
                            member.username &&
                              assignedUsernames.has(member.username.toLowerCase().trim())
                          );
                        const busy = assignBusyId === member.id;
                        return (
                          <button
                            key={member.id}
                            type="button"
                            disabled={busy}
                            onClick={async (e) => {
                              e.stopPropagation();
                              setAssignBusyId(member.id);
                              try {
                                await onToggleAssignee(story, member.id, !isAssigned);
                              } finally {
                                setAssignBusyId(null);
                              }
                            }}
                            className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition cursor-pointer disabled:opacity-60 ${
                              isAssigned
                                ? "bg-[#F97316]/12 text-zinc-100"
                                : "text-zinc-300 hover:bg-[#1C1815] hover:text-white"
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#1E1A16] border border-[#2E2924] text-[9px] font-bold text-zinc-300">
                                {getInitials(member.name)}
                              </span>
                              <div className="min-w-0">
                                <div className="truncate font-medium leading-tight">
                                  {member.name}
                                </div>
                                {member.username && (
                                  <div className="truncate text-[10px] text-zinc-500">
                                    @{member.username}
                                  </div>
                                )}
                              </div>
                            </div>
                            <span
                              className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                                isAssigned
                                  ? "border-[#F97316] bg-[#F97316] text-white"
                                  : "border-[#3A322B] bg-[#0B0A09]"
                              }`}
                            >
                              {isAssigned && <Check size={10} strokeWidth={3} />}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
          {onStatusChange ? (
            <div
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => e.stopPropagation()}
              className="shrink-0"
            >
              <Tooltip content="Change status">
                <Select
                  value={
                    (storyType === "bug" ? BUG_QUICK_STATUSES : STORY_QUICK_STATUSES).some(
                      (s) => s.value === story.status
                    )
                      ? story.status
                      : statusVariant
                  }
                  onChange={(val) => onStatusChange(story, val as StoryStatus)}
                  ariaLabel={`Change status for ${story.title}`}
                  size="sm"
                  align="right"
                  menuWidthClass="w-36"
                  triggerClassName="group inline-flex h-7 items-center gap-1.5 rounded-lg border border-[#26211D] bg-[#080706] px-2 text-[11px] font-semibold text-zinc-100 outline-none transition hover:border-[#F97316]/50 focus:outline-none focus-visible:border-[#F97316] focus-visible:ring-2 focus-visible:ring-[#F97316]/25 cursor-pointer"
                  options={(storyType === "bug" ? BUG_QUICK_STATUSES : STORY_QUICK_STATUSES).map(
                    (opt) => ({
                      value: opt.value,
                      label: opt.label,
                    })
                  )}
                />
              </Tooltip>
            </div>
          ) : (
            <Badge variant={statusVariant} size="sm" className="shrink-0" />
          )}
          {onCopyMcpPrompt && (
            <Tooltip content="Copy MCP prompt" align="right">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onCopyMcpPrompt(story);
                }}
                aria-label={`Copy MCP prompt for ${story.title}`}
                className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-transparent text-zinc-400 hover:border-[#F97316]/35 hover:bg-[#F97316]/10 hover:text-[#FB923C] transition cursor-pointer"
              >
                <Copy size={13} />
              </button>
            </Tooltip>
          )}
          {onDelete && (
            <DeleteConfirmPopover
              label={storyType === "bug" ? "Delete bug?" : "Delete story?"}
              title={storyType === "bug" ? "Delete bug" : "Delete story"}
              ariaLabel={`Delete ${story.title}`}
              onConfirm={() => onDelete(story)}
              className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-transparent text-zinc-400 hover:border-rose-500/30 hover:bg-rose-500/10 hover:text-rose-500 transition cursor-pointer"
            />
          )}
        </div>
      </div>

      {bottomSection && (
        <div
          className="mt-2.5 pt-2 border-t border-[#221E1A]"
          onClick={(e) => e.stopPropagation()}
        >
          {bottomSection}
        </div>
      )}
    </div>
  );
}
