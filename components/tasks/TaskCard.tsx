"use client";

import React, { useState, useRef, useEffect } from "react";
import {
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  FileText,
  MessageSquare,
  Paperclip,
  User,
  AlertCircle,
  MoreVertical,
  BookOpen,
  Play,
  Square,
} from "lucide-react";
import {
  formatDurationHms,
  useTimeTracker,
} from "@/components/time-tracker/TimeTrackerProvider";
import type { Task, TaskPriority, TaskStatus } from "@/lib/types/task";
import {
  getTaskPriorityLabel,
  getTaskStatusLabel,
  getTaskCategoryBadge,
} from "@/lib/types/task";
import { Tooltip } from "@/components/ui/Tooltip";

interface AssignableMember {
  id: string;
  name: string;
  username: string;
}

interface TaskCardProps {
  task: Task;
  showProject?: boolean;
  onClick?: () => void;
  onStatusChange?: (newStatus: TaskStatus) => void;
  onAssigneeChange?: (member: AssignableMember | null) => Promise<void> | void;
  assignableMembers?: AssignableMember[];
  onEdit?: () => void;
  onDelete?: () => void;
  draggable?: boolean;
  isDragging?: boolean;
  onPointerDown?: (e: React.PointerEvent<HTMLDivElement>) => void;
  className?: string;
}

export function TaskCard({
  task,
  showProject = false,
  onClick,
  onStatusChange,
  onAssigneeChange,
  assignableMembers,
  onEdit,
  onDelete,
  draggable = false,
  isDragging = false,
  onPointerDown,
  className = "",
}: TaskCardProps) {
  const {
    activeTimer,
    elapsedSeconds,
    busy: timerBusy,
    startTimer,
    stopTimer,
  } = useTimeTracker();
  const [assignOpen, setAssignOpen] = useState(false);
  const [assignBusy, setAssignBusy] = useState(false);
  const assignRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!assignOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (assignRef.current && !assignRef.current.contains(e.target as Node)) {
        setAssignOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, [assignOpen]);
  const priorityConfig: Record<
    TaskPriority,
    { label: string; bg: string; text: string; border: string; dot: string }
  > = {
    urgent: {
      label: "Urgent",
      bg: "bg-rose-50",
      text: "text-rose-700",
      border: "border-rose-200",
      dot: "bg-rose-500",
    },
    high: {
      label: "High",
      bg: "bg-orange-50",
      text: "text-orange-700",
      border: "border-orange-200",
      dot: "bg-orange-500",
    },
    medium: {
      label: "Medium",
      bg: "bg-[rgba(249,115,22,0.08)]",
      text: "text-[#C2410C]",
      border: "border-[rgba(249,115,22,0.2)]",
      dot: "bg-[#F97316]",
    },
    low: {
      label: "Low",
      bg: "bg-slate-50",
      text: "text-slate-600",
      border: "border-slate-200",
      dot: "bg-slate-400",
    },
  };

  const priorityStyle = priorityConfig[task.priority] || priorityConfig.medium;
  const categoryBadge = getTaskCategoryBadge(task.category);

  // Due date status
  let dueDateText = "";
  let isOverdue = false;
  if (task.due_date) {
    const due = new Date(task.due_date);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    due.setHours(0, 0, 0, 0);
    dueDateText = due.toLocaleDateString("en-US", { month: "short", day: "numeric" });
    if (task.status !== "done" && due < today) {
      isOverdue = true;
    }
  }

  // Multi-assignees resolution
  const assigneesList =
    Array.isArray(task.assignees) && task.assignees.length > 0
      ? task.assignees
      : task.assignee_id
      ? [
          {
            id: task.assignee_id,
            name: task.assignee_name || "Assignee",
            type: task.assignee_type || "freelancer",
          },
        ]
      : [];

  const getRoleBadge = (type?: string | null) => {
    switch (type) {
      case "client":
        return (
          <span className="rounded bg-sky-50 px-1 py-0.2 text-[9px] font-semibold text-sky-700 border border-sky-200">
            Client
          </span>
        );
      case "team_user":
        return (
          <span className="rounded bg-emerald-50 px-1 py-0.2 text-[9px] font-semibold text-emerald-700 border border-emerald-200">
            Team
          </span>
        );
      case "freelancer":
        return (
          <span className="rounded bg-purple-50 px-1 py-0.2 text-[9px] font-semibold text-purple-700 border border-purple-200">
            Owner
          </span>
        );
      default:
        return null;
    }
  };

  return (
    <div
      onPointerDown={onPointerDown}
      onClick={onClick}
      className={`group relative rounded-xl border border-[rgba(15,23,42,0.08)] bg-white p-3.5 shadow-xs hover:border-[#F97316]/30 hover:shadow-[0_4px_20px_rgba(15,23,42,0.06)] transition-all duration-150 ${
        draggable ? "cursor-grab active:cursor-grabbing select-none touch-none" : "cursor-pointer"
      } ${isDragging ? "opacity-30 border-dashed border-[#F97316]/60" : ""} ${
        task.status === "done" ? "opacity-75 bg-[#F8F9FB]" : ""
      } ${className}`}
    >
      {/* Top Meta: Priority + Category + Project + Status action */}
      <div className="flex items-center justify-between gap-1.5 mb-2">
        <div className="flex flex-wrap items-center gap-1 min-w-0">
          <span
            className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[9.5px] sm:text-[10px] font-semibold border shrink-0 ${priorityStyle.bg} ${priorityStyle.text} ${priorityStyle.border}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${priorityStyle.dot}`} />
            {priorityStyle.label}
          </span>

          {/* Category Pill (Frontend, Backend, Full Stack, Test) */}
          {categoryBadge && (
            <span
              className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[9.5px] sm:text-[10px] font-semibold border shrink-0 ${categoryBadge.bg} ${categoryBadge.text} ${categoryBadge.border}`}
            >
              {categoryBadge.label}
            </span>
          )}

          {showProject && task.project && (
            <span className="rounded bg-[#F97316]/12 border border-[#F97316]/25 px-1.5 py-0.5 text-[9.5px] sm:text-[10px] font-medium text-[#FB923C] truncate max-w-[80px] sm:max-w-[120px]">
              {task.project.name}
            </span>
          )}
        </div>

        {/* Quick status cycle button */}
        {onStatusChange &&
          (() => {
            const nextStatusMap: Record<TaskStatus, TaskStatus> = {
              todo: "in_progress",
              in_progress: "done",
              blocked: "in_progress",
              in_review: "done",
              done: "todo",
            };
            const targetStatus = nextStatusMap[task.status];
            const tooltipLabel =
              task.status === "done"
                ? "Reopen as To Do"
                : targetStatus === "done"
                ? "Mark as Done"
                : `Move to ${getTaskStatusLabel(targetStatus)}`;

            return (
              <Tooltip content={tooltipLabel} side="bottom" align="right">
                <button
                  type="button"
                  aria-label={tooltipLabel}
                  onClick={(e) => {
                    e.stopPropagation();
                    onStatusChange(targetStatus);
                  }}
                  className={`rounded-full p-1 transition-colors cursor-pointer ${
                    task.status === "done"
                      ? "text-emerald-600 bg-emerald-50 hover:bg-emerald-100"
                      : "text-zinc-400 hover:text-[#F97316] hover:bg-[rgba(249,115,22,0.08)]"
                  }`}
                >
                  <CheckCircle2
                    size={16}
                    className={task.status === "done" ? "fill-emerald-100" : ""}
                  />
                </button>
              </Tooltip>
            );
          })()}
      </div>

      {/* Task Title */}
      <h4
        className={`text-sm font-semibold tracking-tight text-[#0F172A] group-hover:text-[#C2410C] transition-colors leading-snug line-clamp-2 ${
          task.status === "done" ? "line-through text-zinc-400" : ""
        }`}
      >
        {task.title}
      </h4>

      {/* Description excerpt */}
      {task.description && (
        <p className="mt-1 text-xs text-[#334155] line-clamp-2 leading-relaxed">
          {task.description}
        </p>
      )}

      {/* Linked Story Badge */}
      {task.story && (
        <div className="mt-2.5 flex items-center gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-md bg-[rgba(249,115,22,0.06)] px-2 py-0.5 text-[11px] font-medium text-[#C2410C] border border-[rgba(249,115,22,0.15)] truncate max-w-full">
            <BookOpen size={11} className="shrink-0 text-[#F97316]" />
            <span className="truncate">Story: {task.story.title}</span>
          </span>
        </div>
      )}

      {/* Bottom Footer: Multi-Assignees & Meta Counts */}
      <div className="mt-3 pt-2.5 border-t border-[rgba(15,23,42,0.06)] flex flex-wrap items-center justify-between gap-x-2 gap-y-2 text-[11px]">
        {/* Assignees (clickable popover when onAssigneeChange provided) */}
        <div
          ref={assignRef}
          className="relative flex flex-1 items-center gap-1 min-w-[90px]"
          onClick={(e) => {
            if (onAssigneeChange && assignableMembers && task.can_edit !== false) {
              e.stopPropagation();
            }
          }}
        >
          {(() => {
            const canAssignHere = Boolean(
              onAssigneeChange && assignableMembers && task.can_edit !== false
            );
            const current = assigneesList[0] ?? null;
            const getInit = (n?: string | null) => {
              const clean = (n || "?").trim();
              const parts = clean.split(/\s+/);
              return parts.length >= 2
                ? `${parts[0][0]}${parts[1][0]}`.toUpperCase()
                : clean.slice(0, 2).toUpperCase();
            };

            const chip =
              assigneesList.length > 0 ? (
                <div className="flex items-center gap-1.5 min-w-0">
                  <div className="flex -space-x-1.5 overflow-hidden shrink-0">
                    {assigneesList.slice(0, 3).map((a, i) => (
                      <div
                        key={a.id || i}
                        className="inline-flex h-5 w-5 rounded-full ring-2 ring-[#12100E] bg-[rgba(249,115,22,0.18)] text-[#FB923C] text-[9px] font-bold items-center justify-center"
                        title={a.name}
                      >
                        {a.name ? getInit(a.name) : "U"}
                      </div>
                    ))}
                  </div>
                  <span className="text-[#0F172A] font-medium truncate">
                    {assigneesList[0].name}
                  </span>
                </div>
              ) : (
                <span className="text-[#64748B] italic text-[11px] flex items-center gap-1 shrink-0">
                  <User size={11} /> Unassigned
                </span>
              );

            if (!canAssignHere) return chip;

            return (
              <>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setAssignOpen((prev) => !prev);
                  }}
                  title={current?.name ? `Assigned: ${current.name} (click to change)` : "Assign task"}
                  className="inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-lg px-1.5 py-0.5 -ml-1.5 overflow-hidden hover:bg-white/5 transition cursor-pointer"
                >
                  {chip}
                </button>

                {assignOpen && (
                  <div
                    className="absolute left-0 bottom-full mb-1.5 z-50 w-52 rounded-xl border border-[#2C2621] bg-[#12100E] p-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.7)]"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                      Assign Task
                    </div>
                    {assignableMembers!.length === 0 ? (
                      <div className="px-2 py-2 text-[11px] text-zinc-500">
                        No team members in this project yet.
                      </div>
                    ) : (
                      <div className="max-h-44 overflow-y-auto space-y-0.5">
                        {assignableMembers!.map((member) => {
                          const isAssigned = Boolean(
                            current &&
                              (current.id === member.id ||
                                (member.name &&
                                  current.name?.toLowerCase() === member.name.toLowerCase()))
                          );
                          return (
                            <button
                              key={member.id}
                              type="button"
                              disabled={assignBusy}
                              onClick={async (e) => {
                                e.stopPropagation();
                                setAssignBusy(true);
                                try {
                                  await onAssigneeChange!(isAssigned ? null : member);
                                  setAssignOpen(false);
                                } finally {
                                  setAssignBusy(false);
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
                                  {getInit(member.name)}
                                </span>
                                <span className="truncate font-medium">{member.name}</span>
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
              </>
            );
          })()}
        </div>

        {/* Counts & Due Date */}
        <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0 text-[#334155]">
          {activeTimer?.taskId !== task.id &&
            Number(task.total_logged_seconds ?? 0) > 0 && (
              <span
                className="inline-flex h-6 items-center gap-1 rounded-md border border-[#26211D] bg-[#080706] px-1.5 text-[10px] font-medium text-stone-300 tabular-nums"
                title={`Total logged time: ${formatDurationHms(
                  Number(task.total_logged_seconds ?? 0)
                )}`}
              >
                <Clock size={10} className="text-[#FB923C]" />
                {formatDurationHms(Number(task.total_logged_seconds ?? 0))}
              </span>
            )}
          {task.can_edit !== false &&
            (task.status === "todo" ||
              task.status === "in_progress" ||
              activeTimer?.taskId === task.id) && (
            <button
              type="button"
              disabled={timerBusy}
              onClick={async (e) => {
                e.stopPropagation();
                if (activeTimer?.taskId === task.id) {
                  await stopTimer();
                } else {
                  const wasTodo = task.status === "todo";
                  await startTimer(task.id);
                  if (wasTodo && onStatusChange) {
                    onStatusChange("in_progress");
                  }
                }
              }}
              className={`inline-flex h-6 items-center gap-1 rounded-md px-2 text-[10px] font-semibold border transition cursor-pointer disabled:opacity-50 ${
                activeTimer?.taskId === task.id
                  ? "bg-rose-500/20 border-rose-400/40 text-rose-300"
                  : "bg-[#F97316]/18 border-[#F97316]/45 text-[#FDBA74] hover:bg-[#F97316]/30"
              }`}
            >
              {activeTimer?.taskId === task.id ? (
                <>
                  <Square size={9} className="fill-current shrink-0" />
                  <span className="tabular-nums">
                    {formatDurationHms(
                      Number(task.total_logged_seconds ?? 0) + elapsedSeconds
                    )}
                  </span>
                </>
              ) : (
                <>
                  <Play size={9} className="fill-current" />
                  <span>Start</span>
                </>
              )}
            </button>
          )}
          {dueDateText && (
            <span
              className={`flex items-center gap-1 font-medium ${
                isOverdue ? "text-rose-600 font-semibold" : ""
              }`}
              title={isOverdue ? "Overdue!" : `Due: ${dueDateText}`}
            >
              <Calendar size={11} />
              {dueDateText}
            </span>
          )}

          {(task.notes_count ?? 0) > 0 && (
            <span className="flex items-center gap-1" title={`${task.notes_count} notes`}>
              <MessageSquare size={11} className="text-[#64748B]" />
              {task.notes_count}
            </span>
          )}

          {(task.attachments_count ?? 0) > 0 && (
            <span className="flex items-center gap-1" title={`${task.attachments_count} attachments`}>
              <Paperclip size={11} className="text-[#64748B]" />
              {task.attachments_count}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
