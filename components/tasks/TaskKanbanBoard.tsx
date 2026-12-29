"use client";

import React from "react";
import { Plus, CheckCircle2, Clock, CircleDot, CheckSquare } from "lucide-react";
import { TaskCard } from "./TaskCard";
import {
  INFINITE_PAGE_SIZE,
  InfiniteScrollSentinel,
} from "@/components/ui/InfiniteScrollSentinel";
import type { Task, TaskStatus } from "@/lib/types/task";
import { getTaskStatusLabel } from "@/lib/types/task";

interface TaskKanbanBoardProps {
  tasks: Task[];
  showProject?: boolean;
  onTaskClick: (task: Task) => void;
  onStatusChange: (taskId: string, newStatus: TaskStatus) => void;
  onAssigneeChange?: (
    taskId: string,
    member: { id: string; name: string; username: string } | null
  ) => Promise<void> | void;
  assignableMembersByProject?: Record<
    string,
    Array<{ id: string; name: string; username: string }>
  >;
  onCreateInStatus?: (status: TaskStatus) => void;
}

interface ColumnConfig {
  id: TaskStatus;
  label: string;
  dotColor: string;
  badgeBg: string;
  badgeText: string;
}

export function TaskKanbanBoard({
  tasks,
  showProject = false,
  onTaskClick,
  onStatusChange,
  onAssigneeChange,
  assignableMembersByProject,
  onCreateInStatus,
}: TaskKanbanBoardProps) {
  const [mobileActiveColumn, setMobileActiveColumn] = React.useState<TaskStatus>("todo");
  const [visibleColCounts, setVisibleColCounts] = React.useState<Partial<Record<TaskStatus, number>>>({});
  const [dragState, setDragState] = React.useState<{
    task: Task;
    x: number;
    y: number;
    offsetX: number;
    offsetY: number;
    width: number;
  } | null>(null);
  const [dragOverColumn, setDragOverColumn] = React.useState<TaskStatus | null>(null);
  const columnRefs = React.useRef<Record<string, HTMLDivElement | null>>({});
  const pendingDragRef = React.useRef<{
    task: Task;
    startX: number;
    startY: number;
    offsetX: number;
    offsetY: number;
    width: number;
  } | null>(null);
  const justDraggedRef = React.useRef(false);
  const onStatusChangeRef = React.useRef(onStatusChange);
  onStatusChangeRef.current = onStatusChange;

  const findColumnAtPoint = React.useCallback((clientX: number, clientY: number): TaskStatus | null => {
    for (const key of ["todo", "in_progress", "blocked", "done"] as TaskStatus[]) {
      const el = columnRefs.current[key];
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      if (
        clientX >= rect.left &&
        clientX <= rect.right &&
        clientY >= rect.top &&
        clientY <= rect.bottom
      ) {
        return key;
      }
    }
    return null;
  }, []);

  React.useEffect(() => {
    function handlePointerMove(e: PointerEvent) {
      if (pendingDragRef.current) {
        const pending = pendingDragRef.current;
        const dist = Math.hypot(e.clientX - pending.startX, e.clientY - pending.startY);
        if (dist > 6) {
          pendingDragRef.current = null;
          justDraggedRef.current = true;
          setDragState({
            task: pending.task,
            x: e.clientX,
            y: e.clientY,
            offsetX: pending.offsetX,
            offsetY: pending.offsetY,
            width: pending.width,
          });
          setDragOverColumn(findColumnAtPoint(e.clientX, e.clientY));
        }
        return;
      }

      setDragState((prev) => {
        if (!prev) return null;
        return { ...prev, x: e.clientX, y: e.clientY };
      });
      setDragOverColumn((prevCol) => {
        const nextCol = findColumnAtPoint(e.clientX, e.clientY);
        return nextCol !== prevCol ? nextCol : prevCol;
      });
    }

    function handlePointerUp(e: PointerEvent) {
      pendingDragRef.current = null;
      setDragState((current) => {
        if (!current) return null;
        const targetCol = findColumnAtPoint(e.clientX, e.clientY);
        if (targetCol && targetCol !== current.task.status) {
          onStatusChangeRef.current(current.task.id, targetCol);
        }
        return null;
      });
      setDragOverColumn(null);
      if (justDraggedRef.current) {
        setTimeout(() => {
          justDraggedRef.current = false;
        }, 50);
      }
    }

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
    };
  }, [findColumnAtPoint]);

  const scrollToColumn = (colId: TaskStatus) => {
    setMobileActiveColumn(colId);
    columnRefs.current[colId]?.scrollIntoView({
      behavior: "smooth",
      inline: "center",
      block: "nearest",
    });
  };

  const columns: ColumnConfig[] = [
    {
      id: "todo",
      label: "To Do",
      dotColor: "bg-zinc-400",
      badgeBg: "bg-zinc-800 border border-zinc-700",
      badgeText: "text-zinc-200",
    },
    {
      id: "in_progress",
      label: "In Progress",
      dotColor: "bg-[#F97316]",
      badgeBg: "bg-[#F97316]/18 border border-[#F97316]/35",
      badgeText: "text-[#FB923C]",
    },
    {
      id: "blocked",
      label: "Blocked",
      dotColor: "bg-rose-500",
      badgeBg: "bg-rose-500/15 border border-rose-400/35",
      badgeText: "text-rose-300",
    },
    {
      id: "done",
      label: "Done",
      dotColor: "bg-emerald-400",
      badgeBg: "bg-emerald-500/15 border border-emerald-400/30",
      badgeText: "text-emerald-300",
    },
  ];

  const tasksByStatus = React.useMemo(() => {
    const map: Record<TaskStatus, Task[]> = {
      todo: [],
      in_progress: [],
      blocked: [],
      in_review: [],
      done: [],
    };

    for (const task of tasks) {
      if (task.status === "in_review") {
        map.in_progress.push(task);
      } else if (map[task.status]) {
        map[task.status].push(task);
      } else {
        map.todo.push(task);
      }
    }

    return map;
  }, [tasks]);

  return (
    <div className="w-full lg:h-full lg:flex lg:flex-col lg:min-h-0">
      {/* Mobile Column Tabs for 1-Tap Navigation */}
      <div className="flex md:hidden items-center gap-1.5 overflow-x-auto pb-2 mb-3 px-0.5">
        {columns.map((col) => {
          const isActive = mobileActiveColumn === col.id;
          const count = (tasksByStatus[col.id] || []).length;
          return (
            <button
              key={col.id}
              type="button"
              onClick={() => scrollToColumn(col.id)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 transition-all cursor-pointer ${
                isActive
                  ? "bg-[#F97316] text-white shadow-xs"
                  : "bg-[#12100E] text-zinc-300 border border-zinc-800 hover:border-[#F97316]/40"
              }`}
            >
              <span className={`h-2 w-2 rounded-full ${col.dotColor}`} />
              <span>{col.label}</span>
              <span
                className={`rounded-full px-1.5 py-0.2 text-[10px] font-semibold ${
                  isActive ? "bg-white/20 text-white" : `${col.badgeBg} ${col.badgeText}`
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Kanban Board Grid / Swipeable Carousel on Mobile */}
      <div className="flex md:grid md:grid-cols-2 xl:grid-cols-4 gap-3.5 overflow-x-auto pb-4 md:pb-0 snap-x snap-mandatory md:snap-none -mx-4 px-4 sm:mx-0 sm:px-0 lg:flex-1 lg:min-h-0 items-stretch">
        {columns.map((col) => {
          const colTasks = tasksByStatus[col.id] || [];
          const colLimit = visibleColCounts[col.id] ?? INFINITE_PAGE_SIZE;
          const visibleColTasks = colTasks.slice(0, colLimit);
          const hasMoreCol = visibleColTasks.length < colTasks.length;

          return (
            <div
              key={col.id}
              ref={(el) => {
                columnRefs.current[col.id] = el;
              }}
              className={`w-[85vw] max-w-[340px] md:w-auto shrink-0 md:shrink flex flex-col rounded-2xl border p-2.5 sm:p-3 min-h-[380px] lg:min-h-0 lg:h-full snap-center transition-colors ${
                dragOverColumn === col.id && dragState
                  ? "border-[#F97316] bg-[#F97316]/[0.06] ring-1 ring-[#F97316]/30"
                  : "border-zinc-800 bg-[#111114]"
              }`}
            >
            {/* Column Header */}
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-zinc-800 shrink-0">
              <div className="flex items-center gap-2">
                <span className={`h-2.5 w-2.5 rounded-full ${col.dotColor}`} />
                <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-100">
                  {col.label}
                </h3>
                <span
                  className={`rounded-full px-2 py-0.2 text-[11px] font-semibold ${col.badgeBg} ${col.badgeText}`}
                >
                  {colTasks.length}
                </span>
              </div>

              {onCreateInStatus && (
                <button
                  type="button"
                  onClick={() => onCreateInStatus(col.id)}
                  title={`Add task to ${col.label}`}
                  className="rounded-lg p-1 text-zinc-400 hover:text-[#FB923C] hover:bg-[#F97316]/12 transition-colors cursor-pointer"
                >
                  <Plus size={15} />
                </button>
              )}
            </div>

            {/* Task Cards Column */}
            <div
              style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
              className="space-y-1.5 flex-1 min-h-0 overflow-y-auto pb-24 overscroll-contain [&::-webkit-scrollbar]:hidden"
            >
              {colTasks.length > 0 ? (
                <>
                  {visibleColTasks.map((task) => (
                    <TaskCard
                      key={task.id}
                      task={task}
                      showProject={showProject}
                      draggable
                      isDragging={dragState?.task.id === task.id}
                      onPointerDown={(e) => {
                        if (e.button !== 0) return;
                        const target = e.target as HTMLElement;
                        if (target.closest("button, a, input, select")) return;
                        const rect = e.currentTarget.getBoundingClientRect();
                        pendingDragRef.current = {
                          task,
                          startX: e.clientX,
                          startY: e.clientY,
                          offsetX: e.clientX - rect.left,
                          offsetY: e.clientY - rect.top,
                          width: rect.width,
                        };
                      }}
                      onClick={() => {
                        if (justDraggedRef.current) return;
                        onTaskClick(task);
                      }}
                      onStatusChange={(newStatus) => onStatusChange(task.id, newStatus)}
                      assignableMembers={assignableMembersByProject?.[task.project_id] ?? []}
                      onAssigneeChange={
                        onAssigneeChange
                          ? (member) => onAssigneeChange(task.id, member)
                          : undefined
                      }
                    />
                  ))}
                  {hasMoreCol && (
                    <InfiniteScrollSentinel
                      label={`Loading more (${visibleColTasks.length}/${colTasks.length})...`}
                      onIntersect={() =>
                        setVisibleColCounts((prev) => ({
                          ...prev,
                          [col.id]: (prev[col.id] ?? INFINITE_PAGE_SIZE) + INFINITE_PAGE_SIZE,
                        }))
                      }
                    />
                  )}
                </>
              ) : (
                <div className="py-12 flex flex-col items-center justify-center text-center px-4 rounded-xl border border-dashed border-zinc-800 bg-[#080706]/60">
                  <p className="text-xs text-zinc-400 font-medium">No tasks in {col.label}</p>
                  {onCreateInStatus && (
                    <button
                      type="button"
                      onClick={() => onCreateInStatus(col.id)}
                      className="mt-2 text-xs font-semibold text-[#F97316] hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <Plus size={12} /> Add task
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        );
      })}
      </div>

      {/* 100% Solid Floating Dragged Card Overlay */}
      {dragState && (
        <div
          className="fixed z-[9999] pointer-events-none select-none"
          style={{
            left: dragState.x - dragState.offsetX,
            top: dragState.y - dragState.offsetY,
            width: dragState.width,
          }}
        >
          <TaskCard
            task={dragState.task}
            showProject={showProject}
            className="!bg-[#1A1614] !border-[#F97316] shadow-[0_24px_60px_rgba(0,0,0,0.85)] rotate-[1.2deg] scale-[1.02] !opacity-100"
          />
        </div>
      )}
    </div>
  );
}
