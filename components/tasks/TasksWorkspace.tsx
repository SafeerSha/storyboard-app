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
  const [scopeFilter, setScopeFilter] = useState<"mine" | "all">("mine");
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

  const scopeCounts = useMemo(() => {
    const mine = tasks.filter((t) => t.can_edit !== false && t.is_mine !== false).length;
    return { mine, all: tasks.length };
  }, [tasks]);

  const filteredTasks = useMemo(() => {
    return tasks.filter((task) => {
      if (scopeFilter === "mine" && task.can_edit === false) return false;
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
    scopeFilter,
    fixedProjectId,
    selectedProjectId,
    statusFilter,
    priorityFilter,
    categoryFilter,
    storyFilter,
    searchQuery,
  ]);

  const scopedTasks = useMemo(
    () => (scopeFilter === "mine" ? tasks.filter((t) => t.can_edit !== false) : tasks),
    [tasks, scopeFilter]
  );

  const stats = useMemo(() => {
    return {
      total: scopedTasks.length,
      inProgress: scopedTasks.filter((t) => t.status === "in_progress").length,
      todo: scopedTasks.filter((t) => t.status === "todo").length,
      inReview: scopedTasks.filter((t) => t.status === "in_review").length,
      done: scopedTasks.filter((t) => t.status === "done").length,
    };
  }, [scopedTasks]);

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
    <div className="w-full pb-24">
      <div className="flex flex-col lg:flex-row lg:items-start gap-5">
        {/* Left Sticky Filter Sidebar */}
        <aside className="w-full lg:w-64 shrink-0 rounded-2xl border border-[#26211D] bg-[#12100E] p-3.5 space-y-5 lg:sticky lg:top-20">
          <div>
            <div className="px-2 pb-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              Status
            </div>
            <div className="flex flex-row flex-wrap lg:flex-col gap-1">
              {(
                [
                  { key: "all", label: "All Tasks", count: stats.total, dot: null },
                  { key: "in_progress", label: "In Progress", count: stats.inProgress, dot: "bg-[#F97316]" },
                  { key: "todo", label: "To Do", count: stats.todo, dot: "bg-zinc-400" },
                  { key: "in_review", label: "In Review", count: stats.inReview, dot: "bg-violet-400" },
                  { key: "done", label: "Done", count: stats.done, dot: "bg-emerald-400" },
                ] as const
              ).map((pill) => {
                const active = statusFilter === pill.key;
                return (
                  <button
                    key={pill.key}
                    type="button"
                    onClick={() => setStatusFilter(pill.key)}
                    className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition cursor-pointer lg:w-full ${
                      active
                        ? "bg-[#F97316] text-white shadow-xs"
                        : "text-zinc-400 hover:bg-[#1A1614] hover:text-zinc-100"
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      {pill.dot && (
                        <span
                          className={`h-2 w-2 rounded-full ${active ? "bg-white/90" : pill.dot}`}
                        />
                      )}
                      <span>{pill.label}</span>
                    </span>
                    <span
                      className={`rounded-full px-1.5 py-0.2 text-[10px] font-mono tabular-nums ${
                        active ? "bg-black/20 text-white" : "bg-[#1A1614] text-zinc-400"
                      }`}
                    >
                      {pill.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="border-t border-[#26211D] pt-4 space-y-3">
            {!fixedProjectId && (
              <div>
                <div className="px-1 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  Project
                </div>
                <SearchableSelect
                  options={[
                    {
                      value: "all",
                      label: "All Projects",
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
              </div>
            )}

            <div>
              <div className="px-1 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                Domain
              </div>
              <SearchableSelect
                searchable={false}
                menuWidthClass="w-56"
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
            </div>

            <div>
              <div className="px-1 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                Priority
              </div>
              <SearchableSelect
                searchable={false}
                menuWidthClass="w-56"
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
            </div>

            <div>
              <div className="px-1 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                Story Link
              </div>
              <SearchableSelect
                searchable={false}
                menuWidthClass="w-56"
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
          </div>

          {(searchQuery.trim() ||
            statusFilter !== "all" ||
            (!fixedProjectId && selectedProjectId !== "all") ||
            categoryFilter !== "all" ||
            priorityFilter !== "all" ||
            storyFilter !== "all") && (
            <div className="border-t border-[#26211D] pt-3">
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setStatusFilter("all");
                  if (!fixedProjectId) setSelectedProjectId("all");
                  setCategoryFilter("all");
                  setPriorityFilter("all");
                  setStoryFilter("all");
                }}
                className="w-full rounded-xl border border-[#26211D] bg-[#1A1614] px-3 py-1.5 text-xs font-medium text-zinc-300 hover:border-[#3A322B] hover:text-white transition cursor-pointer"
              >
                Reset filters
              </button>
            </div>
          )}
        </aside>

        {/* Right Main Content */}
        <section className="flex-1 min-w-0 space-y-4">
          {/* Single Compact Action Bar: Search + List/Board + New Task */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="relative flex-1 max-w-md">
              <Search
                size={14}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search tasks, stories, assignees..."
                className="h-9 w-full rounded-xl border border-[#26211D] bg-[#12100E] pl-9 pr-8 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-[#F97316] focus:outline-none"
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

            <div className="flex items-center gap-2 shrink-0">
              <div className="inline-flex rounded-xl border border-[#26211D] bg-[#12100E] p-1 text-xs">
                <button
                  type="button"
                  onClick={() => setScopeFilter("mine")}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium transition cursor-pointer ${
                    scopeFilter === "mine"
                      ? "bg-[#F97316]/20 text-[#FB923C]"
                      : "text-zinc-400 hover:text-zinc-100"
                  }`}
                >
                  <span>My Tasks</span>
                  <span className="font-mono text-[10px] opacity-80">{scopeCounts.mine}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setScopeFilter("all")}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium transition cursor-pointer ${
                    scopeFilter === "all"
                      ? "bg-[#F97316]/20 text-[#FB923C]"
                      : "text-zinc-400 hover:text-zinc-100"
                  }`}
                >
                  <span>All Tasks</span>
                  <span className="font-mono text-[10px] opacity-80">{scopeCounts.all}</span>
                </button>
              </div>

              <div className="inline-flex rounded-xl border border-[#26211D] bg-[#12100E] p-1 text-xs">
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
        /* Full-Width Clean Grouped Task List (clicking a task opens TaskDetailDrawer) */
        <div className="space-y-4">
          {/* Grouped Task Sections */}
          <div className="space-y-4">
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
                              setDrawerTaskId(task.id);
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
                                disabled={task.can_edit === false}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (task.can_edit === false) return;
                                  handleStatusChange(
                                    task.id,
                                    task.status === "done" ? "in_progress" : "done"
                                  );
                                }}
                                title={
                                  task.can_edit === false
                                    ? "Read-only: only the task assignee or creator can update this task"
                                    : task.status === "done"
                                    ? "Reopen task"
                                    : "Mark completed"
                                }
                                className={`mt-0.5 h-5 w-5 rounded-full border grid place-items-center shrink-0 transition ${
                                  task.can_edit === false
                                    ? "border-zinc-800 text-transparent opacity-50 cursor-not-allowed"
                                    : task.status === "done"
                                    ? "border-emerald-400 bg-emerald-500/20 text-emerald-300 cursor-pointer"
                                    : "border-zinc-700 hover:border-[#F97316] text-transparent hover:text-[#F97316] cursor-pointer"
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

        </div>
      )}
        </section>
      </div>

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
