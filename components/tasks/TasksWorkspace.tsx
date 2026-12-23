"use client";

import React, { useState, useEffect, useMemo } from "react";
import { useSearchParams } from "next/navigation";
import {
  Check,
  CheckSquare,
  Plus,
  Search,
  LayoutGrid,
  List,
  FolderKanban,
  Layers,
  Flag,
  BookOpen,
  Clock,
  Play,
  Square,
  X,
} from "lucide-react";
import {
  formatDurationHms,
  useTimeTracker,
} from "@/components/time-tracker/TimeTrackerProvider";
import { Button } from "@/components/ui/Button";
import { SearchableSelect } from "@/components/ui/SearchableSelect";
import { TaskKanbanBoard } from "./TaskKanbanBoard";
import { TaskModal } from "./TaskModal";
import { TaskDetailDrawer } from "./TaskDetailDrawer";
import { toast } from "@/lib/toast";
import type { Task, TaskStatus } from "@/lib/types/task";

interface ProjectOption {
  id: string;
  name: string;
}

interface TasksWorkspaceProps {
  initialTasks?: Task[];
  initialProjects?: ProjectOption[];
  fixedProjectId?: string;
  fixedProjectName?: string;
  defaultStoryId?: string;
}

const STATUS_META: Record<
  TaskStatus,
  { label: string; dot: string; pill: string }
> = {
  in_progress: {
    label: "In Progress",
    dot: "bg-[#F97316]",
    pill: "bg-[#F97316]/15 text-[#FB923C] border-[#F97316]/35",
  },
  blocked: {
    label: "Blocked",
    dot: "bg-rose-500",
    pill: "bg-rose-500/15 text-rose-300 border-rose-400/35",
  },
  todo: {
    label: "To Do",
    dot: "bg-zinc-400",
    pill: "bg-zinc-800 text-zinc-200 border-zinc-700",
  },
  in_review: {
    label: "In Review",
    dot: "bg-violet-400",
    pill: "bg-violet-500/15 text-violet-300 border-violet-400/30",
  },
  done: {
    label: "Completed",
    dot: "bg-emerald-400",
    pill: "bg-emerald-500/15 text-emerald-300 border-emerald-400/30",
  },
};

const PRIORITY_TONE: Record<string, string> = {
  urgent: "bg-rose-500/15 text-rose-300 border-rose-400/30",
  high: "bg-amber-500/15 text-amber-300 border-amber-400/30",
  medium: "bg-sky-500/15 text-sky-300 border-sky-400/30",
  low: "bg-zinc-800 text-zinc-300 border-zinc-700",
};

const CATEGORY_LABEL: Record<string, string> = {
  frontend: "Frontend",
  backend: "Backend",
  fullstack: "Full Stack",
  test: "Test / QA",
};

function formatDueDate(iso?: string | null): string {
  if (!iso) return "No due date";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function parseChecklistItems(description?: string | null): Array<{ text: string; done: boolean }> {
  if (!description) return [];
  const lines = description
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"));

  const items: Array<{ text: string; done: boolean }> = [];
  for (const line of lines) {
    const checkMatch = line.match(/^[-*]\s*\[(x|X| )\]\s*(.+)$/);
    if (checkMatch) {
      items.push({
        done: checkMatch[1].toLowerCase() === "x",
        text: checkMatch[2].trim(),
      });
    } else if (line.startsWith("- ") || line.startsWith("* ")) {
      items.push({ done: false, text: line.slice(2).trim() });
    } else if (items.length < 4) {
      items.push({ done: false, text: line });
    }
    if (items.length >= 5) break;
  }
  return items;
}

export function TasksWorkspace({
  initialTasks = [],
  initialProjects = [],
  fixedProjectId,
  defaultStoryId,
}: TasksWorkspaceProps) {
  const searchParams = useSearchParams();
  const {
    activeTimer,
    elapsedSeconds,
    busy: timerBusy,
    startTimer,
    stopTimer,
  } = useTimeTracker();

  const [tasks, setTasks] = useState<Task[]>(initialTasks);
  const [projects, setProjects] = useState<ProjectOption[]>(initialProjects);
  const [loading, setLoading] = useState(initialTasks.length === 0);

  // Filters & View
  const [selectedProjectId, setSelectedProjectId] = useState<string>(
    fixedProjectId || searchParams.get("projectId") || "all"
  );
  const [statusFilter, setStatusFilter] = useState<string>(
    searchParams.get("status") || "all"
  );
  const [priorityFilter, setPriorityFilter] = useState<string>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [storyFilter, setStoryFilter] = useState<"all" | "linked" | "standalone">("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [viewMode, setViewMode] = useState<"list" | "board">("list");

  // Selection & Modals
  const [peekTaskId, setPeekTaskId] = useState<string | null>(initialTasks[0]?.id ?? null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [createDefaultStatus, setCreateDefaultStatus] = useState<TaskStatus>("todo");
  const [createDefaultStoryId, setCreateDefaultStoryId] = useState<string | undefined>(defaultStoryId);
  const [drawerTaskId, setDrawerTaskId] = useState<string | null>(
    searchParams.get("taskId") || null
  );

  // Load projects if not passed
  useEffect(() => {
    if (projects.length === 0 && !fixedProjectId) {
      fetch("/api/projects")
        .then((r) => r.json())
        .then((data) => {
          if (Array.isArray(data?.projects)) {
            setProjects(data.projects.map((p: any) => ({ id: p.id, name: p.name })));
          }
        })
        .catch(() => {});
    }
  }, [projects.length, fixedProjectId]);

  const fetchTasks = async () => {
    setLoading(true);
    try {
      const pId = fixedProjectId || (selectedProjectId !== "all" ? selectedProjectId : "");
      const params = new URLSearchParams();
      if (pId) params.set("projectId", pId);
      if (defaultStoryId) params.set("storyId", defaultStoryId);

      const res = await fetch(`/api/tasks?${params.toString()}`);
      const data = await res.json();
      if (data.tasks) {
        setTasks(data.tasks);
      }
    } catch (err) {
      console.error("Failed to load tasks:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTasks();
  }, [selectedProjectId, fixedProjectId, defaultStoryId]);

  useEffect(() => {
    const onTimeLogUpdated = (event: Event) => {
      const detail = (event as CustomEvent<{ taskId?: string; durationSeconds?: number }>).detail;
      if (!detail?.taskId || !detail.durationSeconds) return;
      setTasks((prev) =>
        prev.map((t) =>
          t.id === detail.taskId
            ? {
                ...t,
                total_logged_seconds:
                  Number(t.total_logged_seconds ?? 0) + Number(detail.durationSeconds),
              }
            : t
        )
      );
    };
    window.addEventListener("storyboard:time-log-updated", onTimeLogUpdated);
    return () => window.removeEventListener("storyboard:time-log-updated", onTimeLogUpdated);
  }, []);

  useEffect(() => {
    const urlTaskId = searchParams.get("taskId");
    if (urlTaskId) {
      setDrawerTaskId(urlTaskId);
      setPeekTaskId(urlTaskId);
    }
    const create = searchParams.get("create");
    if (create === "true") {
      setIsModalOpen(true);
      const urlStoryId = searchParams.get("storyId");
      if (urlStoryId) {
        setCreateDefaultStoryId(urlStoryId);
      }
    }
  }, [searchParams]);

  const filteredTasks = useMemo(() => {
    return tasks.filter((task) => {
      if (fixedProjectId && task.project_id !== fixedProjectId) return false;
      if (!fixedProjectId && selectedProjectId !== "all" && task.project_id !== selectedProjectId) {
        return false;
      }
      if (statusFilter !== "all" && task.status !== statusFilter) return false;
      if (priorityFilter !== "all" && task.priority !== priorityFilter) return false;
      if (categoryFilter !== "all" && task.category !== categoryFilter) return false;
      if (storyFilter === "linked" && !task.story_id) return false;
      if (storyFilter === "standalone" && task.story_id) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesTitle = task.title.toLowerCase().includes(q);
        const matchesDesc = task.description?.toLowerCase().includes(q);
        const matchesAssignee = task.assignee_name?.toLowerCase().includes(q);
        const matchesAssignees = task.assignees?.some((a) => a.name.toLowerCase().includes(q));
        const matchesStory = task.story?.title?.toLowerCase().includes(q);
        const matchesProject = task.project?.name?.toLowerCase().includes(q);
        if (
          !matchesTitle &&
          !matchesDesc &&
          !matchesAssignee &&
          !matchesAssignees &&
          !matchesStory &&
          !matchesProject
        ) {
          return false;
        }
      }
      return true;
    });
  }, [
    tasks,
    fixedProjectId,
    selectedProjectId,
    statusFilter,
    priorityFilter,
    categoryFilter,
    storyFilter,
    searchQuery,
  ]);

  const stats = useMemo(() => {
    return {
      total: tasks.length,
      inProgress: tasks.filter((t) => t.status === "in_progress").length,
      todo: tasks.filter((t) => t.status === "todo").length,
      inReview: tasks.filter((t) => t.status === "in_review").length,
      done: tasks.filter((t) => t.status === "done").length,
    };
  }, [tasks]);

  const activePeekTask = useMemo(
    () => filteredTasks.find((t) => t.id === peekTaskId) ?? filteredTasks[0] ?? null,
    [filteredTasks, peekTaskId]
  );

  const handleStatusChange = async (taskId: string, newStatus: TaskStatus) => {
    let previousStatus: TaskStatus | null = null;
    setTasks((prev) =>
      prev.map((t) => {
        if (t.id === taskId) {
          previousStatus = t.status;
          return { ...t, status: newStatus };
        }
        return t;
      })
    );

    try {
      const res = await fetch(`/api/tasks/${taskId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update status");

      toast.success(`Task moved to ${STATUS_META[newStatus].label}`);
    } catch (err: any) {
      if (previousStatus) {
        setTasks((prev) =>
          prev.map((t) => (t.id === taskId ? { ...t, status: previousStatus! } : t))
        );
      }
      toast.error(err.message || "Failed to update status");
    }
  };

  const handleTaskSaved = (savedTask: Task) => {
    setTasks((prev) => {
      const exists = prev.some((t) => t.id === savedTask.id);
      if (exists) {
        return prev.map((t) => (t.id === savedTask.id ? savedTask : t));
      }
      return [savedTask, ...prev];
    });
    setPeekTaskId(savedTask.id);
  };

  const handleBatchTasksSaved = (newTasks: Task[]) => {
    setTasks((prev) => [...newTasks, ...prev]);
    if (newTasks[0]) setPeekTaskId(newTasks[0].id);
  };

  const handleTaskDeleted = (deletedTaskId: string) => {
    setTasks((prev) => prev.filter((t) => t.id !== deletedTaskId));
    if (peekTaskId === deletedTaskId) {
      setPeekTaskId(null);
    }
  };

  const groupedStatuses: TaskStatus[] = ["in_progress", "blocked", "todo", "in_review", "done"];

  return (
    <div className="w-full space-y-5 pb-24">
      {/* Single-Row Status Pills + Search + Modern Dropdowns + View Toggle */}
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Clickable Status Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto whitespace-nowrap pb-0.5">
            {(
              [
                { key: "all", label: `All (${stats.total})`, dot: null },
                { key: "in_progress", label: `In Progress (${stats.inProgress})`, dot: "bg-[#F97316]" },
                { key: "todo", label: `To Do (${stats.todo})`, dot: "bg-zinc-400" },
                { key: "in_review", label: `In Review (${stats.inReview})`, dot: "bg-violet-400" },
                { key: "done", label: `Done (${stats.done})`, dot: "bg-emerald-400" },
              ] as const
            ).map((pill) => {
              const active = statusFilter === pill.key;
              return (
                <button
                  key={pill.key}
                  type="button"
                  onClick={() => setStatusFilter(pill.key)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition flex items-center gap-1.5 cursor-pointer ${
                    active
                      ? "bg-[#F97316]/18 text-[#FB923C] border-[#F97316]/40"
                      : "bg-[#12100E] text-zinc-300 border-zinc-800 hover:border-zinc-700"
                  }`}
                >
                  {pill.dot && <span className={`h-2 w-2 rounded-full ${pill.dot}`} />}
                  <span>{pill.label}</span>
                </button>
              );
            })}
          </div>

          {/* View Switcher + New Task CTA */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="inline-flex rounded-xl border border-zinc-800 bg-[#12100E] p-1 text-xs">
              <button
                type="button"
                onClick={() => setViewMode("list")}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium transition cursor-pointer ${
                  viewMode === "list"
                    ? "bg-[#F97316] text-white"
                    : "text-zinc-400 hover:text-zinc-100"
                }`}
              >
                <List size={13} />
                <span>List</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode("board")}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium transition cursor-pointer ${
                  viewMode === "board"
                    ? "bg-[#F97316] text-white"
                    : "text-zinc-400 hover:text-zinc-100"
                }`}
              >
                <LayoutGrid size={13} />
                <span>Board</span>
              </button>
            </div>

            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setEditingTask(null);
                setCreateDefaultStatus("todo");
                setCreateDefaultStoryId(defaultStoryId);
                setIsModalOpen(true);
              }}
              leftIcon={<Plus size={14} />}
              className="h-9"
            >
              New Task
            </Button>
          </div>
        </div>

        {/* Search + Modern Custom Dropdowns */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[220px]">
            <Search
              size={14}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search tasks, stories, assignees..."
              className="h-9 w-full rounded-xl border border-zinc-800 bg-[#12100E] pl-9 pr-8 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-[#F97316] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-100 cursor-pointer"
              >
                <X size={13} />
              </button>
            )}
          </div>

          {!fixedProjectId && (
            <SearchableSelect
              options={[
                {
                  value: "all",
                  label: `All Projects (${projects.length})`,
                  count: projects.length,
                  icon: <FolderKanban size={13} className="text-zinc-400" />,
                },
                ...projects.map((p) => ({
                  value: p.id,
                  label: p.name,
                  icon: <FolderKanban size={13} className="text-[#F97316]" />,
                })),
              ]}
              value={selectedProjectId}
              onChange={setSelectedProjectId}
              icon={<FolderKanban size={13} />}
              placeholder="All Projects"
              searchPlaceholder="Search projects..."
              ariaLabel="Filter tasks by project"
            />
          )}

          <SearchableSelect
            searchable={false}
            menuWidthClass="w-44"
            options={[
              { value: "all", label: "All Domains" },
              { value: "frontend", label: "Frontend" },
              { value: "backend", label: "Backend" },
              { value: "fullstack", label: "Full Stack" },
              { value: "test", label: "Test / QA" },
            ]}
            value={categoryFilter}
            onChange={setCategoryFilter}
            icon={<Layers size={13} />}
            placeholder="All Domains"
            ariaLabel="Filter tasks by domain"
          />

          <SearchableSelect
            searchable={false}
            menuWidthClass="w-44"
            options={[
              { value: "all", label: "All Priorities" },
              { value: "urgent", label: "Urgent" },
              { value: "high", label: "High" },
              { value: "medium", label: "Medium" },
              { value: "low", label: "Low" },
            ]}
            value={priorityFilter}
            onChange={setPriorityFilter}
            icon={<Flag size={13} />}
            placeholder="All Priorities"
            ariaLabel="Filter tasks by priority"
          />

          <SearchableSelect
            searchable={false}
            menuWidthClass="w-48"
            options={[
              { value: "all", label: "All Tasks" },
              { value: "linked", label: "Linked to Story" },
              { value: "standalone", label: "Standalone Tasks" },
            ]}
            value={storyFilter}
            onChange={(val) => setStoryFilter(val as "all" | "linked" | "standalone")}
            icon={<BookOpen size={13} />}
            placeholder="All Tasks"
            ariaLabel="Filter tasks by story link"
          />
        </div>
      </section>

      {/* Main Content Area */}
      {loading ? (
        <div className="py-20 flex flex-col items-center justify-center text-zinc-400">
          <div className="h-7 w-7 rounded-full border-2 border-[#F97316] border-t-transparent animate-spin mb-3" />
          <p className="text-xs font-semibold">Loading tasks...</p>
        </div>
      ) : filteredTasks.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-800 bg-[#12100E] p-12 text-center">
          <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-[#F97316]/15 border border-[#F97316]/30 text-[#FB923C]">
            <CheckSquare size={22} />
          </div>
          <h3 className="text-base font-bold text-zinc-100">No tasks found</h3>
          <p className="mt-1 text-xs text-zinc-400 max-w-sm mx-auto">
            {searchQuery ||
            statusFilter !== "all" ||
            priorityFilter !== "all" ||
            categoryFilter !== "all" ||
            storyFilter !== "all"
              ? "Try adjusting your filters or search terms."
              : "Create your first to-do task, assign team members or clients, and link stories."}
          </p>
          <div className="mt-4 flex items-center justify-center gap-2">
            {(searchQuery ||
              statusFilter !== "all" ||
              priorityFilter !== "all" ||
              categoryFilter !== "all" ||
              storyFilter !== "all") && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setSearchQuery("");
                  setStatusFilter("all");
                  setPriorityFilter("all");
                  setCategoryFilter("all");
                  setStoryFilter("all");
                }}
              >
                Reset filters
              </Button>
            )}
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setEditingTask(null);
                setCreateDefaultStatus("todo");
                setCreateDefaultStoryId(defaultStoryId);
                setIsModalOpen(true);
              }}
              leftIcon={<Plus size={14} />}
            >
              Create Task
            </Button>
          </div>
        </div>
      ) : viewMode === "board" ? (
        <TaskKanbanBoard
          tasks={filteredTasks}
          showProject={!fixedProjectId && selectedProjectId === "all"}
          onTaskClick={(t) => setDrawerTaskId(t.id)}
          onStatusChange={handleStatusChange}
          onCreateInStatus={(st) => {
            setEditingTask(null);
            setCreateDefaultStatus(st);
            setCreateDefaultStoryId(defaultStoryId);
            setIsModalOpen(true);
          }}
        />
      ) : (
        /* V1 Grouped List + Quick Task Inspector (Independent scroll panes on xl+) */
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch xl:h-[calc(100vh-220px)] xl:min-h-[440px] xl:overflow-hidden">
          {/* Left 8 Cols: Grouped Task Sections */}
          <div className="xl:col-span-8 space-y-4 xl:h-full xl:overflow-y-auto xl:pr-1.5 xl:pb-16 overscroll-contain">
            {groupedStatuses
              .filter((st) => filteredTasks.some((t) => t.status === st))
              .map((st) => {
                const groupTasks = filteredTasks.filter((t) => t.status === st);
                const meta = STATUS_META[st];

                return (
                  <div
                    key={st}
                    className="rounded-2xl border border-zinc-800 bg-[#12100E] overflow-hidden shadow-[0_12px_32px_rgba(0,0,0,0.45)]"
                  >
                    <div className="px-4 py-2.5 border-b border-zinc-800 bg-[#0F0F12] flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2 font-semibold text-zinc-200">
                        <span className={`h-2 w-2 rounded-full ${meta.dot}`} />
                        <span>{meta.label}</span>
                        <span className="text-zinc-500 font-normal">({groupTasks.length})</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingTask(null);
                          setCreateDefaultStatus(st);
                          setCreateDefaultStoryId(defaultStoryId);
                          setIsModalOpen(true);
                        }}
                        className="text-[#F97316] hover:text-[#FB923C] font-medium cursor-pointer"
                      >
                        + Add
                      </button>
                    </div>

                    <div className="divide-y divide-zinc-800/80">
                      {groupTasks.map((task) => {
                        const isSelected = activePeekTask?.id === task.id;
                        const assigneeName =
                          task.assignees?.[0]?.name || task.assignee_name || "Unassigned";
                        const domainLabel = task.category
                          ? CATEGORY_LABEL[task.category] || task.category
                          : null;
                        const priorityClass =
                          PRIORITY_TONE[task.priority] || PRIORITY_TONE.medium;

                        return (
                          <div
                            key={task.id}
                            onClick={() => {
                              setPeekTaskId(task.id);
                              if (typeof window !== "undefined" && window.innerWidth < 1280) {
                                setDrawerTaskId(task.id);
                              }
                            }}
                            className={`px-4 py-3.5 transition flex flex-wrap items-center justify-between gap-3 cursor-pointer ${
                              isSelected
                                ? "bg-[#F97316]/[0.06] border-l-2 border-l-[#F97316]"
                                : "hover:bg-zinc-900/70"
                            }`}
                          >
                            <div className="flex items-start gap-3 min-w-0 flex-1">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleStatusChange(
                                    task.id,
                                    task.status === "done" ? "in_progress" : "done"
                                  );
                                }}
                                title={task.status === "done" ? "Reopen task" : "Mark completed"}
                                className={`mt-0.5 h-5 w-5 rounded-full border grid place-items-center shrink-0 transition cursor-pointer ${
                                  task.status === "done"
                                    ? "border-emerald-400 bg-emerald-500/20 text-emerald-300"
                                    : "border-zinc-700 hover:border-[#F97316] text-transparent hover:text-[#F97316]"
                                }`}
                              >
                                <Check size={11} strokeWidth={2.8} />
                              </button>

                              <div className="min-w-0 flex-1">
                                <p
                                  className={`text-sm font-semibold truncate ${
                                    task.status === "done"
                                      ? "line-through text-zinc-500"
                                      : "text-zinc-100"
                                  }`}
                                >
                                  {task.title}
                                </p>
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-400 mt-1">
                                  {task.project?.name && (
                                    <span className="text-zinc-300">{task.project.name}</span>
                                  )}
                                  {domainLabel && (
                                    <>
                                      <span>·</span>
                                      <span>{domainLabel}</span>
                                    </>
                                  )}
                                  {task.story?.title && (
                                    <>
                                      <span>·</span>
                                      <span className="text-[#FB923C] truncate">
                                        Story: {task.story.title}
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0 text-[11px] leading-none">
                              {activeTimer?.taskId !== task.id &&
                                Number(task.total_logged_seconds ?? 0) > 0 && (
                                  <span
                                    title={`Total logged time: ${formatDurationHms(
                                      Number(task.total_logged_seconds ?? 0)
                                    )}`}
                                    className="inline-flex h-6 items-center gap-1 rounded-md border border-[#26211D] bg-[#080706] px-2 text-[11px] font-medium text-stone-300 tabular-nums leading-none"
                                  >
                                    <Clock size={10} className="text-[#FB923C] shrink-0" />
                                    {formatDurationHms(Number(task.total_logged_seconds ?? 0))}
                                  </span>
                                )}
                              {(task.status === "todo" ||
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
                                      if (wasTodo) {
                                        setTasks((prev) =>
                                          prev.map((t) =>
                                            t.id === task.id ? { ...t, status: "in_progress" } : t
                                          )
                                        );
                                      }
                                    }
                                  }}
                                  className={`inline-flex h-6 items-center gap-1.5 rounded-md px-2 text-[11px] font-semibold border transition cursor-pointer disabled:opacity-50 leading-none ${
                                    activeTimer?.taskId === task.id
                                      ? "bg-rose-500/20 border-rose-400/40 text-rose-200 hover:bg-rose-500/30"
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
                                      <Play size={9} className="fill-current shrink-0" />
                                      <span>Start</span>
                                    </>
                                  )}
                                </button>
                              )}
                              <span
                                className={`inline-flex h-6 items-center px-2 rounded-md border font-medium capitalize text-[11px] leading-none ${priorityClass}`}
                              >
                                {task.priority}
                              </span>
                              <span
                                title={assigneeName}
                                className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#F97316]/20 border border-[#F97316]/40 text-[#FB923C] text-[11px] font-bold leading-none"
                              >
                                {assigneeName.slice(0, 1).toUpperCase()}
                              </span>
                              <span className="text-zinc-400 w-14 text-right tabular-nums">
                                {task.due_date ? formatDueDate(task.due_date) : "—"}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
          </div>

          {/* Right 4 Cols: Quick Task Inspector (Independent scroll section for the whole preview card) */}
          {activePeekTask && (
            <div className="hidden xl:block xl:col-span-4 xl:h-full xl:overflow-y-auto xl:pr-1.5 xl:pb-16 overscroll-contain">
              <aside className="rounded-2xl border border-[#26211D] bg-[#12100E] p-4 space-y-3.5 shadow-[0_12px_32px_rgba(0,0,0,0.45)]">
              {(() => {
                const meta = STATUS_META[activePeekTask.status] || STATUS_META.todo;
                const priorityClass =
                  PRIORITY_TONE[activePeekTask.priority] || PRIORITY_TONE.medium;
                const assigneesList = Array.isArray(activePeekTask.assignees)
                  ? activePeekTask.assignees
                  : [];
                const assigneeName =
                  assigneesList[0]?.name ||
                  activePeekTask.assignee_name ||
                  "Unassigned";
                const extraAssignees = assigneesList.length > 1 ? assigneesList.length - 1 : 0;
                const domainLabel = activePeekTask.category
                  ? CATEGORY_LABEL[activePeekTask.category] || activePeekTask.category
                  : "General";
                const checklist = parseChecklistItems(activePeekTask.description);
                const isRunningHere = activeTimer?.taskId === activePeekTask.id;
                const baseLogged = Number(activePeekTask.total_logged_seconds ?? 0);
                const liveTotal = baseLogged + (isRunningHere ? elapsedSeconds : 0);
                const notesCount = Number(activePeekTask.notes_count ?? 0);
                const attachmentsCount = Number(activePeekTask.attachments_count ?? 0);

                return (
                  <>
                    {/* Header */}
                    <div className="pb-3 border-b border-[#26211D] space-y-2">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-1.5">
                          <label className="relative inline-flex items-center">
                            <span
                              className={`pointer-events-none absolute left-2 h-1.5 w-1.5 rounded-full ${meta.dot}`}
                            />
                            <select
                              aria-label="Change task status"
                              value={activePeekTask.status}
                              onChange={(e) =>
                                handleStatusChange(
                                  activePeekTask.id,
                                  e.target.value as TaskStatus
                                )
                              }
                              className={`h-6 appearance-none rounded-md border pl-5 pr-5 text-[11px] font-medium leading-none outline-none transition cursor-pointer focus:border-[#F97316] ${meta.pill}`}
                            >
                              {(Object.keys(STATUS_META) as TaskStatus[]).map((st) => (
                                <option
                                  key={st}
                                  value={st}
                                  className="bg-[#12100E] text-white"
                                >
                                  {STATUS_META[st].label}
                                </option>
                              ))}
                            </select>
                            <span className="pointer-events-none absolute right-1.5 text-[9px] opacity-70">
                              ▾
                            </span>
                          </label>
                          <span
                            className={`inline-flex h-6 items-center px-2 rounded-md border text-[11px] font-medium capitalize leading-none ${priorityClass}`}
                          >
                            {activePeekTask.priority}
                          </span>
                        </div>
                        <span className="text-[11px] text-stone-500">
                          {activePeekTask.created_by_name
                            ? `By ${activePeekTask.created_by_name}`
                            : ""}
                        </span>
                      </div>
                      <h2 className="text-base font-bold text-white leading-snug">
                        {activePeekTask.title}
                      </h2>
                    </div>

                    {/* Compact Timer Bar */}
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-[#26211D] bg-[#080706] px-3 py-2">
                      <div className="min-w-0">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                          Time Logged
                        </div>
                        <div className="flex items-baseline gap-2 mt-0.5">
                          <span className="text-sm font-bold text-white tabular-nums">
                            {formatDurationHms(liveTotal)}
                          </span>
                          {isRunningHere && (
                            <span className="text-[11px] font-medium text-[#FB923C] tabular-nums">
                              +{formatDurationHms(elapsedSeconds)}
                            </span>
                          )}
                        </div>
                      </div>

                      {(activePeekTask.status === "todo" ||
                        activePeekTask.status === "in_progress" ||
                        isRunningHere) && (
                        <button
                          type="button"
                          disabled={timerBusy}
                          onClick={async () => {
                            if (isRunningHere) {
                              await stopTimer();
                            } else {
                              const wasTodo = activePeekTask.status === "todo";
                              await startTimer(activePeekTask.id);
                              if (wasTodo) {
                                setTasks((prev) =>
                                  prev.map((t) =>
                                    t.id === activePeekTask.id
                                      ? { ...t, status: "in_progress" }
                                      : t
                                  )
                                );
                              }
                            }
                          }}
                          className={`inline-flex h-6 items-center gap-1.5 rounded-md px-2.5 text-[11px] font-semibold border transition cursor-pointer disabled:opacity-50 leading-none shrink-0 ${
                            isRunningHere
                              ? "bg-rose-500/20 border-rose-400/40 text-rose-200 hover:bg-rose-500/30"
                              : "bg-[#F97316]/18 border-[#F97316]/45 text-[#FDBA74] hover:bg-[#F97316]/30"
                          }`}
                        >
                          {isRunningHere ? (
                            <>
                              <Square size={9} className="fill-current shrink-0" />
                              <span>Stop</span>
                            </>
                          ) : (
                            <>
                              <Play size={9} className="fill-current shrink-0" />
                              <span>Start</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>

                    {/* Compact Key-Value Metadata */}
                    <div className="divide-y divide-[#26211D]/80 rounded-xl border border-[#26211D] bg-[#080706]/60 px-3 text-xs">
                      <div className="flex items-center justify-between gap-2 py-2">
                        <span className="text-stone-500">Project</span>
                        <span className="font-medium text-stone-200 truncate">
                          {activePeekTask.project?.name || "Workspace"}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 py-2">
                        <span className="text-stone-500">Assignee</span>
                        <span className="font-medium text-stone-200 truncate">
                          {assigneeName}
                          {extraAssignees > 0 ? ` +${extraAssignees}` : ""}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 py-2">
                        <span className="text-stone-500">Domain</span>
                        <span className="font-medium text-stone-200">{domainLabel}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2 py-2">
                        <span className="text-stone-500">Due Date</span>
                        <span
                          className={`font-medium ${
                            activePeekTask.due_date ? "text-[#FB923C]" : "text-stone-400"
                          }`}
                        >
                          {formatDueDate(activePeekTask.due_date)}
                        </span>
                      </div>
                      {activePeekTask.story?.title && (
                        <div className="flex items-center justify-between gap-2 py-2">
                          <span className="text-stone-500 shrink-0">Story</span>
                          <span className="font-medium text-[#FB923C] truncate max-w-[190px]">
                            {activePeekTask.story.title}
                          </span>
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-2 py-2">
                        <span className="text-stone-500">Activity</span>
                        <span className="font-medium text-stone-300">
                          {notesCount} {notesCount === 1 ? "note" : "notes"} ·{" "}
                          {attachmentsCount}{" "}
                          {attachmentsCount === 1 ? "file" : "files"}
                        </span>
                      </div>
                    </div>

                    {/* Scope & Checklist */}
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                        Scope & Checklist
                      </div>
                      {checklist.length > 0 ? (
                        <div className="space-y-1.5 text-xs">
                          {checklist.map((item, idx) => (
                            <div
                              key={idx}
                              className="flex items-start gap-2 rounded-lg bg-[#080706] border border-[#26211D] px-2.5 py-1.5"
                            >
                              <span
                                className={
                                  item.done ? "text-emerald-400" : "text-stone-500"
                                }
                              >
                                {item.done ? "✓" : "○"}
                              </span>
                              <span
                                className={
                                  item.done ? "line-through text-stone-500" : "text-stone-200"
                                }
                              >
                                {item.text}
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-stone-500 italic">
                          No description or checklist added yet.
                        </p>
                      )}
                    </div>

                    {/* Actions */}
                    <div className="pt-3 border-t border-[#26211D] flex items-center gap-2 text-xs">
                      <Button
                        variant="primary"
                        size="sm"
                        className="flex-1"
                        onClick={() => setDrawerTaskId(activePeekTask.id)}
                      >
                        Open Full Details
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() =>
                          handleStatusChange(
                            activePeekTask.id,
                            activePeekTask.status === "done" ? "in_progress" : "done"
                          )
                        }
                      >
                        {activePeekTask.status === "done" ? "Reopen" : "Complete"}
                      </Button>
                    </div>
                  </>
                );
              })()}
              </aside>
            </div>
          )}
        </div>
      )}

      {/* Task Creation & Edit Modal */}
      <TaskModal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setEditingTask(null);
        }}
        onSaved={handleTaskSaved}
        onBatchSaved={handleBatchTasksSaved}
        task={editingTask}
        defaultProjectId={
          fixedProjectId || (selectedProjectId !== "all" ? selectedProjectId : undefined)
        }
        defaultStoryId={createDefaultStoryId}
        defaultStatus={createDefaultStatus}
        projects={projects}
      />

      {/* Task Detail Drawer */}
      <TaskDetailDrawer
        taskId={drawerTaskId}
        isOpen={Boolean(drawerTaskId)}
        onClose={() => setDrawerTaskId(null)}
        onTaskUpdated={handleTaskSaved}
        onTaskDeleted={handleTaskDeleted}
        onEditRequest={(t) => {
          setDrawerTaskId(null);
          setEditingTask(t);
          setIsModalOpen(true);
        }}
      />
    </div>
  );
}
