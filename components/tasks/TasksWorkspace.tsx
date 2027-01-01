"use client";

import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Bug,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  ExternalLink,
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
  User,
  UserPlus,
  X,
} from "lucide-react";
import {
  formatDurationHms,
  useTimeTracker,
} from "@/components/time-tracker/TimeTrackerProvider";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { SearchableSelect } from "@/components/ui/SearchableSelect";
import { Tooltip } from "@/components/ui/Tooltip";
import {
  INFINITE_PAGE_SIZE,
  InfiniteScrollSentinel,
} from "@/components/ui/InfiniteScrollSentinel";
import { TaskKanbanBoard } from "./TaskKanbanBoard";
import { TaskModal } from "./TaskModal";
import { TaskDetailDrawer } from "./TaskDetailDrawer";
import { toast } from "@/lib/toast";
import { extractStoryType, getStoryStatusLabel, normalizeStoryStatus, STORY_TYPE_CONFIG, type Story } from "@/lib/types";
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
  sidebarPortalTarget?: HTMLElement | null;
}

const STATUS_META: Record<
  TaskStatus,
  { label: string; dot: string; pill: string; leftBorder: string }
> = {
  in_progress: {
    label: "In Progress",
    dot: "bg-[#F97316]",
    pill: "bg-[#F97316]/15 text-[#FB923C] border-[#F97316]/35",
    leftBorder: "border-l-[#F97316]",
  },
  blocked: {
    label: "Blocked",
    dot: "bg-rose-500",
    pill: "bg-rose-500/15 text-rose-300 border-rose-400/35",
    leftBorder: "border-l-rose-500",
  },
  todo: {
    label: "To Do",
    dot: "bg-zinc-400",
    pill: "bg-zinc-800 text-zinc-200 border-zinc-700",
    leftBorder: "border-l-zinc-400",
  },
  in_review: {
    label: "In Review",
    dot: "bg-violet-400",
    pill: "bg-violet-500/15 text-violet-300 border-violet-400/30",
    leftBorder: "border-l-violet-400",
  },
  done: {
    label: "Done",
    dot: "bg-emerald-400",
    pill: "bg-emerald-500/15 text-emerald-300 border-emerald-400/30",
    leftBorder: "border-l-emerald-400",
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
  sidebarPortalTarget,
}: TasksWorkspaceProps) {
  const router = useRouter();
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
  const [storyTypeFilter, setStoryTypeFilter] = useState<"all" | "feature" | "bug" | "test">("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [viewMode, setViewMode] = useState<"list" | "board">("list");
  const [entityTab, setEntityTab] = useState<"tasks" | "stories">(
    searchParams.get("tab") === "stories" ? "stories" : "tasks"
  );
  const [currentUser, setCurrentUser] = useState<{
    id: string;
    reqlyId?: string | null;
    name?: string | null;
  } | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me", { headers: { "x-skip-loader": "1" } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!active || !d) return;
        const u = d.user ?? d;
        if (u?.id) {
          setCurrentUser({
            id: String(u.id),
            reqlyId: u.reqlyId ?? u.reqly_id ?? null,
            name: u.name ?? null,
          });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Selection & Modals
  const [peekTaskId, setPeekTaskId] = useState<string | null>(initialTasks[0]?.id ?? null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [createDefaultStatus, setCreateDefaultStatus] = useState<TaskStatus>("todo");
  const [createDefaultStoryId, setCreateDefaultStoryId] = useState<string | undefined>(defaultStoryId);
  const [drawerTaskId, setDrawerTaskId] = useState<string | null>(
    searchParams.get("taskId") || null
  );
  const [bugTask, setBugTask] = useState<Task | null>(null);
  const [bugTitle, setBugTitle] = useState("");
  const [bugSeverity, setBugSeverity] = useState<"low" | "medium" | "high">("medium");
  const [bugSteps, setBugSteps] = useState("");
  const [bugExpected, setBugExpected] = useState("");
  const [bugActual, setBugActual] = useState("");
  const [submittingBug, setSubmittingBug] = useState(false);
  const [createStoryOpen, setCreateStoryOpen] = useState(false);
  const [newStoryProjectId, setNewStoryProjectId] = useState("");
  const [newStoryTitle, setNewStoryTitle] = useState("");
  const [newStoryDescription, setNewStoryDescription] = useState("");
  const [newStoryType, setNewStoryType] = useState<"feature" | "bug" | "test">("feature");
  const [creatingStory, setCreatingStory] = useState(false);
  const [projectStories, setProjectStories] = useState<Story[]>([]);
  const [projectMembersMap, setProjectMembersMap] = useState<
    Record<string, Array<{ id: string; name: string; username: string }>>
  >({});
  const [openBugAssignId, setOpenBugAssignId] = useState<string | null>(null);
  const [assigningBugId, setAssigningBugId] = useState<string | null>(null);
  const [openTaskAssignId, setOpenTaskAssignId] = useState<string | null>(null);
  const [assigningTaskId, setAssigningTaskId] = useState<string | null>(null);
  const [expandedBugTaskIds, setExpandedBugTaskIds] = useState<Record<string, boolean>>({});
  const [visibleStoriesCount, setVisibleStoriesCount] = useState(INFINITE_PAGE_SIZE);
  const [visibleStoryColCounts, setVisibleStoryColCounts] = useState<
    Record<"new" | "active" | "done", number>
  >({
    new: INFINITE_PAGE_SIZE,
    active: INFINITE_PAGE_SIZE,
    done: INFINITE_PAGE_SIZE,
  });
  const [visibleTaskGroupCounts, setVisibleTaskGroupCounts] = useState<
    Partial<Record<TaskStatus, number>>
  >({});
  const [collapsedTaskGroups, setCollapsedTaskGroups] = useState<
    Partial<Record<TaskStatus, boolean>>
  >({});
  const [collapsedStoryGroups, setCollapsedStoryGroups] = useState<
    Partial<Record<"new" | "active" | "done", boolean>>
  >({});
  const [storyDragState, setStoryDragState] = useState<{
    story: Story;
    x: number;
    y: number;
    offsetX: number;
    offsetY: number;
    width: number;
  } | null>(null);
  const [storyDragOverCol, setStoryDragOverCol] = useState<"new" | "active" | "done" | null>(null);
  const storyColRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const storyPendingDragRef = useRef<{
    story: Story;
    startX: number;
    startY: number;
    offsetX: number;
    offsetY: number;
    width: number;
  } | null>(null);
  const storyJustDraggedRef = useRef(false);

  const handleStoryStatusMove = useCallback(async (storyId: string, nextStatus: "new" | "active" | "done") => {
    let prevStatus: Story["status"] | null = null;
    setProjectStories((prev) =>
      prev.map((s) => {
        if (s.id === storyId) {
          prevStatus = s.status;
          return { ...s, status: nextStatus };
        }
        return s;
      })
    );
    try {
      const res = await fetch(`/api/stories/${encodeURIComponent(storyId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = Array.isArray(data.message)
          ? data.message.join(", ")
          : data.error || data.message || "Failed to update story status";
        throw new Error(msg);
      }
      toast.success(`Story moved to ${getStoryStatusLabel(nextStatus)}`);
    } catch (err) {
      if (prevStatus) {
        setProjectStories((prev) =>
          prev.map((s) => (s.id === storyId ? { ...s, status: prevStatus! } : s))
        );
      }
      toast.error(err instanceof Error ? err.message : "Failed to update story status");
    }
  }, []);

  const findStoryColumnAtPoint = useCallback((clientX: number, clientY: number): "new" | "active" | "done" | null => {
    for (const key of ["new", "active", "done"] as const) {
      const el = storyColRefs.current[key];
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      if (clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom) {
        return key;
      }
    }
    return null;
  }, []);

  const handleStoryStatusMoveRef = useRef(handleStoryStatusMove);
  handleStoryStatusMoveRef.current = handleStoryStatusMove;

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (storyPendingDragRef.current) {
        const p = storyPendingDragRef.current;
        if (Math.hypot(e.clientX - p.startX, e.clientY - p.startY) > 6) {
          storyPendingDragRef.current = null;
          storyJustDraggedRef.current = true;
          setStoryDragState({
            story: p.story,
            x: e.clientX,
            y: e.clientY,
            offsetX: p.offsetX,
            offsetY: p.offsetY,
            width: p.width,
          });
          setStoryDragOverCol(findStoryColumnAtPoint(e.clientX, e.clientY));
        }
        return;
      }
      setStoryDragState((prev) => (prev ? { ...prev, x: e.clientX, y: e.clientY } : null));
      setStoryDragOverCol((prev) => {
        const next = findStoryColumnAtPoint(e.clientX, e.clientY);
        return next !== prev ? next : prev;
      });
    };
    const onUp = (e: PointerEvent) => {
      storyPendingDragRef.current = null;
      setStoryDragState((current) => {
        if (!current) return null;
        const targetCol = findStoryColumnAtPoint(e.clientX, e.clientY);
        if (targetCol && targetCol !== normalizeStoryStatus(current.story.status)) {
          handleStoryStatusMoveRef.current(current.story.id, targetCol);
        }
        return null;
      });
      setStoryDragOverCol(null);
      if (storyJustDraggedRef.current) {
        setTimeout(() => {
          storyJustDraggedRef.current = false;
        }, 60);
      }
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [findStoryColumnAtPoint]);

  // Load stories & assignable members for visible projects (including projects with 0 tasks)
  const taskProjectIdsKey = useMemo(() => {
    const idSet = new Set<string>();
    if (fixedProjectId) {
      idSet.add(fixedProjectId);
    } else {
      for (const p of projects) if (p.id) idSet.add(p.id);
      for (const t of tasks) if (t.project_id) idSet.add(t.project_id);
    }
    return Array.from(idSet).sort().join(",");
  }, [fixedProjectId, projects, tasks]);

  useEffect(() => {
    if (!taskProjectIdsKey) {
      setProjectStories([]);
      setProjectMembersMap({});
      return;
    }
    const ids = taskProjectIdsKey.split(",");
    let active = true;
    Promise.all(
      ids.map((pid) =>
        fetch(`/api/stories?projectId=${encodeURIComponent(pid)}`, {
          headers: { "x-skip-loader": "1" },
        })
          .then((r) => (r.ok ? r.json() : { stories: [] }))
          .then((d) => (Array.isArray(d?.stories) ? (d.stories as Story[]) : []))
          .catch(() => [] as Story[])
      )
    ).then((groups) => {
      if (!active) return;
      setProjectStories(groups.flat());
    });

    Promise.all(
      ids.map((pid) =>
        fetch(`/api/projects/${encodeURIComponent(pid)}/team-members?forReviewers=false`, {
          headers: { "x-skip-loader": "1" },
        })
          .then((r) => (r.ok ? r.json() : { members: [], teamMembers: [] }))
          .then((d) => {
            const seenIds = new Set<string>();
            const seenUsernames = new Set<string>();
            const merged: Array<{ id: string; name: string; username: string }> = [];
            for (const m of [
              ...(Array.isArray(d?.members) ? d.members : []),
              ...(Array.isArray(d?.teamMembers) ? d.teamMembers : []),
            ]) {
              const id = String(m.id || "");
              const username = String(m.reqlyId || m.username || m.name || "").toLowerCase().trim();
              if (!id || seenIds.has(id) || (username && seenUsernames.has(username))) continue;
              seenIds.add(id);
              if (username) seenUsernames.add(username);
              merged.push({
                id,
                name: String(m.name || m.reqlyId || m.username || "Member"),
                username: String(m.reqlyId || m.username || ""),
              });
            }
            return [pid, merged] as const;
          })
          .catch(() => [pid, []] as const)
      )
    ).then((entries) => {
      if (!active) return;
      setProjectMembersMap(Object.fromEntries(entries));
    });

    return () => {
      active = false;
    };
  }, [taskProjectIdsKey]);

  const handleToggleBugAssignee = async (
    bug: Story,
    member: { id: string; name: string; username: string },
    assign: boolean
  ) => {
    setAssigningBugId(bug.id);
    try {
      const res = assign
        ? await fetch(`/api/stories/${encodeURIComponent(bug.id)}/reviewers`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ teamUserId: member.id }),
          })
        : await fetch(
            `/api/stories/${encodeURIComponent(bug.id)}/reviewers?teamUserId=${encodeURIComponent(
              bug.reviewers?.[0]?.team_user_id || bug.reviewers?.[0]?.id || member.id
            )}`,
            { method: "DELETE" }
          );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = Array.isArray(data.message)
          ? data.message.join(", ")
          : data.error || data.message || "Failed to update bug assignee";
        throw new Error(msg);
      }
      setProjectStories((prev) =>
        prev.map((s) =>
          s.id === bug.id
            ? {
                ...s,
                reviewers: assign
                  ? [
                      {
                        id: data?.teamUser?.id || member.id,
                        team_user_id: data?.teamUser?.id || member.id,
                        name: data?.teamUser?.name || member.name,
                        username: data?.teamUser?.username || member.username,
                      } as any,
                    ]
                  : [],
                reviewer_ids: assign ? [data?.teamUser?.id || member.id] : [],
              }
            : s
        )
      );
      toast.success(assign ? `Assigned bug to ${member.name}` : "Bug unassigned");
      setOpenBugAssignId(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update bug assignee");
    } finally {
      setAssigningBugId(null);
    }
  };

  const bugsByTaskId = useMemo(() => {
    const map: Record<string, Story[]> = {};
    const taskCodeMap = new Map<string, string>();
    const taskIdSet = new Set<string>();
    for (const t of tasks) {
      taskIdSet.add(t.id);
      if (t.tracking_code) taskCodeMap.set(String(t.tracking_code), t.id);
    }
    const uuidRe = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

    for (const s of projectStories) {
      if (extractStoryType(s) !== "bug") continue;
      const meta = `${s.raw_requirement || ""}\n${s.description || ""}`;
      const taskParamMatch = meta.match(/taskId=([0-9a-f-]{36})/i);
      const raisedMatch = meta.match(/Raised from task:[^(]*\(([0-9a-f-]{36})\)/i);
      const taskCodeMatch = meta.match(/TaskCode:\s*#(\d{6})/i);
      const refTaskId =
        taskParamMatch?.[1] ||
        raisedMatch?.[1] ||
        (taskCodeMatch?.[1] ? taskCodeMap.get(taskCodeMatch[1]) : undefined) ||
        (meta.toLowerCase().includes("raised from task") ? meta.match(uuidRe)?.[0] : undefined);
      if (!refTaskId || !taskIdSet.has(refTaskId)) continue;
      if (!map[refTaskId]) map[refTaskId] = [];
      map[refTaskId].push(s);
    }
    return map;
  }, [tasks, projectStories]);

  const handleToggleBugDone = async (bug: Story) => {
    const isDone =
      (bug.status || "").toLowerCase() === "done" ||
      (bug.status || "").toLowerCase() === "completed";
    const nextStatus = isDone ? "new" : "done";
    try {
      const res = await fetch(`/api/stories/${encodeURIComponent(bug.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (!res.ok) throw new Error("Failed to update bug status");
      setProjectStories((prev) =>
        prev.map((s) => (s.id === bug.id ? { ...s, status: nextStatus } : s))
      );
      toast.success(nextStatus === "done" ? "Bug marked done" : "Bug reopened");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update bug status");
    }
  };

  const openRaiseBug = (task: Task) => {
    setBugTask(task);
    setBugTitle("");
    setBugSeverity("medium");
    setBugSteps("");
    setBugExpected("");
    setBugActual("");
  };

  const handleSubmitBug = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bugTask || !bugTitle.trim() || !bugActual.trim()) return;
    setSubmittingBug(true);
    try {
      let epicId: string | null = null;
      if (bugTask.story_id) {
        const sRes = await fetch(`/api/stories/${encodeURIComponent(bugTask.story_id)}`, {
          headers: { "x-skip-loader": "1" },
        });
        if (sRes.ok) {
          const sData = await sRes.json();
          epicId = sData?.epic_id ?? sData?.epicId ?? sData?.story?.epic_id ?? null;
        }
      }

      const severityLabel =
        bugSeverity === "high" ? "High" : bugSeverity === "low" ? "Low" : "Medium";
      const descParts = [`Severity: ${severityLabel}`];
      if (bugSteps.trim()) descParts.push(`Steps to Reproduce:\n${bugSteps.trim()}`);
      if (bugExpected.trim()) descParts.push(`Expected:\n${bugExpected.trim()}`);
      descParts.push(`Actual behavior:\n${bugActual.trim()}`);

      const rawReq = `Raised from task: ${bugTask.title} (${bugTask.id})${
        bugTask.tracking_code ? ` | TaskCode: #${bugTask.tracking_code}` : ""
      }${bugTask.story?.title ? ` | Story: "${bugTask.story.title}"` : ""} | /project/${bugTask.project_id}?taskId=${bugTask.id}`;

      const res = await fetch("/api/stories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          project_id: bugTask.project_id,
          epic_id: epicId,
          title: bugTitle.trim(),
          description: descParts.join("\n\n"),
          story_type: "bug",
          status: "new",
          raw_requirement: rawReq,
          acceptance_criteria: [],
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = Array.isArray(data.message)
          ? data.message.join(", ")
          : data.error || data.message || "Failed to raise bug";
        throw new Error(msg);
      }
      const createdBug = data?.story ?? data;
      if (createdBug?.id) {
        setProjectStories((prev) => [createdBug as Story, ...prev]);
        setExpandedBugTaskIds((prev) => ({ ...prev, [bugTask.id]: true }));
      }
      toast.success("Bug raised and linked to task");
      setBugTask(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to raise bug");
    } finally {
      setSubmittingBug(false);
    }
  };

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
    const base = tasks.filter((t) => {
      if (fixedProjectId && t.project_id !== fixedProjectId) return false;
      if (!fixedProjectId && selectedProjectId !== "all" && t.project_id !== selectedProjectId) {
        return false;
      }
      return true;
    });
    const mine = base.filter((t) => t.can_edit !== false && t.is_mine !== false).length;
    return { mine, all: base.length };
  }, [tasks, fixedProjectId, selectedProjectId]);

  const isStoryAssignedToMe = (s: Story): boolean => {
    if (!currentUser?.id) return false;
    const reviewers = Array.isArray(s.reviewers) ? s.reviewers : [];
    if (reviewers.length > 0) {
      const myReqly = (currentUser.reqlyId || "").toLowerCase().trim();
      return reviewers.some(
        (r) =>
          r.team_user_id === currentUser.id ||
          r.id === currentUser.id ||
          Boolean(myReqly && r.username && r.username.toLowerCase().trim() === myReqly)
      );
    }
    return Boolean(s.created_by_id && s.created_by_id === currentUser.id);
  };

  const storyScopeCounts = useMemo(() => {
    const base = projectStories.filter((s) => {
      if (fixedProjectId && s.project_id !== fixedProjectId) return false;
      if (!fixedProjectId && selectedProjectId !== "all" && s.project_id !== selectedProjectId) {
        return false;
      }
      return true;
    });
    const mine = base.filter(isStoryAssignedToMe).length;
    return { mine, all: base.length };
  }, [projectStories, currentUser, fixedProjectId, selectedProjectId]);

  const storyTypeCounts = useMemo(() => {
    const base = projectStories.filter((s) => {
      if (scopeFilter === "mine" && !isStoryAssignedToMe(s)) return false;
      if (fixedProjectId && s.project_id !== fixedProjectId) return false;
      if (!fixedProjectId && selectedProjectId !== "all" && s.project_id !== selectedProjectId) {
        return false;
      }
      return true;
    });
    return {
      all: base.length,
      feature: base.filter((s) => extractStoryType(s) === "feature").length,
      bug: base.filter((s) => extractStoryType(s) === "bug").length,
      test: base.filter((s) => extractStoryType(s) === "test").length,
    };
  }, [projectStories, scopeFilter, fixedProjectId, selectedProjectId, currentUser]);

  const projectNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of projects) map.set(p.id, p.name);
    return map;
  }, [projects]);

  const taskCountByStoryId = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of tasks) {
      if (!t.story_id) continue;
      map.set(t.story_id, (map.get(t.story_id) ?? 0) + 1);
    }
    return map;
  }, [tasks]);

  const filteredStories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return projectStories.filter((s) => {
      if (scopeFilter === "mine" && !isStoryAssignedToMe(s)) return false;
      if (storyTypeFilter !== "all" && extractStoryType(s) !== storyTypeFilter) return false;
      if (fixedProjectId && s.project_id !== fixedProjectId) return false;
      if (!fixedProjectId && selectedProjectId !== "all" && s.project_id !== selectedProjectId) {
        return false;
      }
      if (q) {
        const matchTitle = s.title.toLowerCase().includes(q);
        const matchCode = (s.tracking_code || "").toLowerCase().includes(q);
        const matchProj = (projectNameById.get(s.project_id) || "").toLowerCase().includes(q);
        const matchAssignee = (s.reviewers || []).some((r) =>
          (r.name || r.username || "").toLowerCase().includes(q)
        );
        if (!matchTitle && !matchCode && !matchProj && !matchAssignee) return false;
      }
      return true;
    });
  }, [projectStories, scopeFilter, storyTypeFilter, fixedProjectId, selectedProjectId, searchQuery, projectNameById, currentUser]);

  const storiesByStatus = useMemo(() => {
    const buckets: Record<"new" | "active" | "done", Story[]> = {
      new: [],
      active: [],
      done: [],
    };
    for (const s of filteredStories) {
      const key = normalizeStoryStatus(s.status);
      if (key === "done" || key === "not_a_bug") buckets.done.push(s);
      else if (key === "active") buckets.active.push(s);
      else buckets.new.push(s);
    }
    return buckets;
  }, [filteredStories]);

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
      todo: scopedTasks.filter((t) => t.status === "todo").length,
      inProgress: scopedTasks.filter((t) => t.status === "in_progress").length,
      blocked: scopedTasks.filter((t) => t.status === "blocked").length,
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

  const handleTaskAssigneeChange = async (
    taskId: string,
    member: { id: string; name: string; username: string } | null
  ) => {
    try {
      const payload = member
        ? {
            assignee_id: member.id,
            assignee_type: "freelancer",
            assignee_name: member.name,
            assignees: [
              {
                id: member.id,
                name: member.name,
                type: "freelancer",
              },
            ],
          }
        : {
            assignee_id: null,
            assignee_type: null,
            assignee_name: null,
            assignee_email: null,
            assignees: [],
          };

      const res = await fetch(`/api/tasks/${encodeURIComponent(taskId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = Array.isArray(data.message)
          ? data.message.join(", ")
          : data.error || data.message || "Failed to update assignee";
        throw new Error(msg);
      }
      const updated = data.task ?? data;
      setTasks((prev) =>
        prev.map((t) => (t.id === taskId ? { ...t, ...updated } : t))
      );
      toast.success(member ? `Assigned to ${member.name}` : "Task unassigned");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update assignee");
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

  const groupedStatuses: TaskStatus[] = ["todo", "in_progress", "blocked", "done"];

  const renderActionBar = (insideCard: boolean) => {
    const surfaceBg = insideCard ? "bg-[#0B0907]" : "bg-[#12100E]";
    return (
      <div
        className={
          insideCard
            ? "flex flex-col gap-2 w-full"
            : "flex flex-col sm:flex-row sm:flex-wrap lg:flex-nowrap sm:items-center justify-between gap-2 shrink-0 w-full"
        }
      >
        <div
          className={
            insideCard
              ? "relative w-full"
              : "relative flex-1 min-w-[200px] lg:max-w-md"
          }
        >
          <Search
            size={14}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search tasks, stories, assignees..."
            className={`h-8 lg:h-9 w-full rounded-xl border border-[#26211D] ${surfaceBg} pl-9 pr-8 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-[#F97316] focus:outline-none`}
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

        <div
          className={
            insideCard
              ? "flex flex-wrap items-center gap-1.5"
              : "flex flex-wrap items-center gap-2 shrink-0"
          }
        >
          <div className={`inline-flex rounded-xl border border-[#26211D] ${surfaceBg} p-1 text-xs`}>
            <button
              type="button"
              onClick={() => setEntityTab("tasks")}
              className={`flex items-center gap-1 px-2 py-1 rounded-lg font-medium transition cursor-pointer ${
                entityTab === "tasks"
                  ? "bg-[#F97316] text-white"
                  : "text-zinc-400 hover:text-zinc-100"
              }`}
            >
              <CheckSquare size={12} />
              <span>Tasks</span>
              <span className="font-mono text-[10px] opacity-85">
                {scopeFilter === "mine" ? scopeCounts.mine : scopeCounts.all}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setEntityTab("stories")}
              className={`flex items-center gap-1 px-2 py-1 rounded-lg font-medium transition cursor-pointer ${
                entityTab === "stories"
                  ? "bg-[#F97316] text-white"
                  : "text-zinc-400 hover:text-zinc-100"
              }`}
            >
              <BookOpen size={12} />
              <span>Stories</span>
              <span className="font-mono text-[10px] opacity-85">
                {scopeFilter === "mine" ? storyScopeCounts.mine : storyScopeCounts.all}
              </span>
            </button>
          </div>

          <div className={`inline-flex rounded-xl border border-[#26211D] ${surfaceBg} p-1 text-xs`}>
            <button
              type="button"
              onClick={() => setScopeFilter("mine")}
              className={`flex items-center gap-1 px-2 py-1 rounded-lg font-medium transition cursor-pointer ${
                scopeFilter === "mine"
                  ? "bg-[#F97316]/20 text-[#FB923C]"
                  : "text-zinc-400 hover:text-zinc-100"
              }`}
            >
              <span>{entityTab === "stories" ? "My Stories" : "My Tasks"}</span>
              <span className="font-mono text-[10px] opacity-80">
                {entityTab === "stories" ? storyScopeCounts.mine : scopeCounts.mine}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setScopeFilter("all")}
              className={`flex items-center gap-1 px-2 py-1 rounded-lg font-medium transition cursor-pointer ${
                scopeFilter === "all"
                  ? "bg-[#F97316]/20 text-[#FB923C]"
                  : "text-zinc-400 hover:text-zinc-100"
              }`}
            >
              <span>{entityTab === "stories" ? "All Stories" : "All Tasks"}</span>
              <span className="font-mono text-[10px] opacity-80">
                {entityTab === "stories" ? storyScopeCounts.all : scopeCounts.all}
              </span>
            </button>
          </div>

          <div className={`inline-flex rounded-xl border border-[#26211D] ${surfaceBg} p-1 text-xs`}>
            <button
              type="button"
              onClick={() => setViewMode("list")}
              className={`flex items-center gap-1 px-2 py-1 rounded-lg font-medium transition cursor-pointer ${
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
              className={`flex items-center gap-1 px-2 py-1 rounded-lg font-medium transition cursor-pointer ${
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
              if (entityTab === "stories") {
                const defaultPid =
                  fixedProjectId ||
                  (selectedProjectId !== "all" ? selectedProjectId : projects[0]?.id || "");
                setNewStoryProjectId(defaultPid);
                setNewStoryTitle("");
                setNewStoryDescription("");
                setNewStoryType(storyTypeFilter !== "all" ? storyTypeFilter : "feature");
                setCreateStoryOpen(true);
              } else {
                setEditingTask(null);
                setCreateDefaultStatus("todo");
                setCreateDefaultStoryId(defaultStoryId);
                setIsModalOpen(true);
              }
            }}
            leftIcon={<Plus size={14} />}
            className={insideCard ? "h-8 flex-1 justify-center" : "h-9"}
          >
            {entityTab === "stories" ? "New Story" : "New Task"}
          </Button>
        </div>
      </div>
    );
  };

  const tasksByStatus = useMemo(() => {
    const buckets: Record<TaskStatus, Task[]> = {
      todo: [],
      in_progress: [],
      in_review: [],
      blocked: [],
      done: [],
    };
    for (const t of filteredTasks) {
      if (buckets[t.status]) buckets[t.status].push(t);
    }
    return buckets;
  }, [filteredTasks]);

  useEffect(() => {
    setVisibleStoriesCount(INFINITE_PAGE_SIZE);
    setVisibleStoryColCounts({
      new: INFINITE_PAGE_SIZE,
      active: INFINITE_PAGE_SIZE,
      done: INFINITE_PAGE_SIZE,
    });
    setVisibleTaskGroupCounts({});
  }, [
    scopeFilter,
    storyTypeFilter,
    fixedProjectId,
    selectedProjectId,
    statusFilter,
    priorityFilter,
    categoryFilter,
    storyFilter,
    searchQuery,
    entityTab,
    viewMode,
  ]);

  const filterSidebarContent = (
        <aside
          className={
            sidebarPortalTarget
              ? "tasks-page w-full shrink-0 rounded-2xl border border-[#F97316]/30 bg-[#12100E] p-3.5 flex flex-col gap-3.5 shadow-[0_6px_20px_rgba(249,115,22,0.06)]"
              : "w-full lg:w-64 shrink-0 rounded-2xl border border-[#26211D] bg-[#12100E] p-3.5 flex flex-col gap-3.5 lg:gap-5 lg:h-full lg:overflow-y-auto overscroll-contain lg:pb-24"
          }
        >
          {sidebarPortalTarget && (
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#26211D]">
              <div className="flex items-center gap-2 min-w-0">
                <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#F97316]/15 border border-[#F97316]/35 text-[#F97316]">
                  <CheckSquare size={12} />
                </span>
                <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-200 truncate">
                  To-Do Tasks
                </span>
              </div>
              <span className="rounded-md border border-[#F97316]/30 bg-[#F97316]/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-[#FB923C] shrink-0">
                Filters
              </span>
            </div>
          )}
          <div className="flex flex-col sm:flex-row lg:flex-col gap-3 lg:gap-4">
            <div className="sm:w-36 md:w-40 lg:w-full shrink-0">
            <div className="px-2 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              Status
            </div>
            <div className="flex flex-row flex-wrap sm:flex-col gap-1">
              {(
                [
                  { key: "all", label: "All Tasks", count: stats.total, dot: null },
                  { key: "todo", label: "To Do", count: stats.todo, dot: "bg-zinc-400" },
                  { key: "in_progress", label: "In Progress", count: stats.inProgress, dot: "bg-[#F97316]" },
                  { key: "blocked", label: "Blocked", count: stats.blocked, dot: "bg-rose-500" },
                  { key: "done", label: "Done", count: stats.done, dot: "bg-emerald-400" },
                ] as const
              ).map((pill) => {
                const active = statusFilter === pill.key;
                return (
                  <button
                    key={pill.key}
                    type="button"
                    onClick={() => setStatusFilter(pill.key)}
                    className={`flex items-center justify-between gap-2 rounded-xl px-3 py-1.5 lg:py-2 text-xs font-semibold transition cursor-pointer sm:w-full ${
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

          <div className="flex-1 min-w-0 border-t sm:border-t-0 sm:border-l lg:border-l-0 lg:border-t border-[#26211D] pt-3 sm:pt-0 sm:pl-3 lg:pl-0 lg:pt-3.5 grid grid-cols-2 lg:grid-cols-1 gap-2 lg:gap-3 content-center">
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

          {/* 3rd Section: Action bar aligned right inside filter card on < lg widths */}
          <div className="lg:hidden border-t sm:border-t-0 sm:border-l border-[#26211D] pt-3 sm:pt-0 sm:pl-3 flex flex-col justify-center sm:w-[235px] md:w-[265px] shrink-0">
            {renderActionBar(true)}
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
  );

  return (
    <div className="tasks-page w-full pb-24 lg:pb-0 lg:h-full lg:min-h-0">
      <div className="flex flex-col lg:flex-row lg:items-stretch gap-5 lg:h-full lg:overflow-hidden">
        {/* Left Sticky Filter Sidebar (portaled under Workspace card when inside Project → To-Do Tasks) */}
        {sidebarPortalTarget ? (
          createPortal(filterSidebarContent, sidebarPortalTarget)
        ) : (
          filterSidebarContent
        )}

        {/* Right Main Content */}
        <section className="flex-1 min-w-0 flex flex-col gap-4 lg:h-full lg:min-h-0">
          {/* Single Compact Action Bar: Search + List/Board + New Task (Desktop) */}
          <div className="hidden lg:block shrink-0">
            {renderActionBar(false)}
          </div>

      {/* Main Content Area (Fixed Viewport Scroll Region on Desktop) */}
      <div
        className={
          viewMode === "board"
            ? "lg:flex-1 lg:min-h-0 lg:overflow-hidden flex flex-col"
            : "lg:flex-1 lg:min-h-0 lg:overflow-y-auto lg:pr-1.5 lg:pb-24 overscroll-contain"
        }
      >
      {entityTab === "stories" ? (
        <div className={viewMode === "board" ? "flex flex-col gap-3 lg:h-full lg:min-h-0" : "space-y-3"}>
          {/* Quick Story Type Filter Pills (All | Feature | Bug | Test) */}
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {(
              [
                { key: "all", label: "All", count: storyTypeCounts.all, activeClass: "bg-[#F97316]/20 text-[#FB923C] border-[#F97316]/45" },
                { key: "feature", label: "Feature", count: storyTypeCounts.feature, activeClass: "bg-sky-500/15 text-sky-300 border-sky-400/35" },
                { key: "bug", label: "Bugs", count: storyTypeCounts.bug, activeClass: "bg-rose-500/18 text-rose-300 border-rose-400/40" },
                { key: "test", label: "Test", count: storyTypeCounts.test, activeClass: "bg-violet-500/15 text-violet-300 border-violet-400/35" },
              ] as const
            ).map((pill) => {
              const active = storyTypeFilter === pill.key;
              return (
                <button
                  key={pill.key}
                  type="button"
                  onClick={() => setStoryTypeFilter(pill.key)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                    active
                      ? pill.activeClass
                      : "border-[#26211D] bg-[#12100E] text-zinc-400 hover:border-[#3A322B] hover:text-zinc-200"
                  }`}
                >
                  {pill.key === "bug" && <Bug size={11} className={active ? "text-rose-400" : "text-rose-400/70"} />}
                  <span>{pill.label}</span>
                  <span className="font-mono text-[10px] opacity-80">{pill.count}</span>
                </button>
              );
            })}
          </div>

          {loading ? (
          <div className="py-20 flex flex-col items-center justify-center text-zinc-400">
            <div className="h-7 w-7 rounded-full border-2 border-[#F97316] border-t-transparent animate-spin mb-3" />
            <p className="text-xs font-semibold">Loading stories...</p>
          </div>
        ) : filteredStories.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-zinc-800 bg-[#12100E] p-12 text-center">
            <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-[#F97316]/15 border border-[#F97316]/30 text-[#FB923C]">
              <BookOpen size={22} />
            </div>
            <h3 className="text-base font-bold text-zinc-100">No stories found</h3>
            <p className="mt-1 text-xs text-zinc-400 max-w-sm mx-auto">
              {scopeFilter === "mine"
                ? "No stories are assigned to you right now. Switch to All Stories to browse accessible projects."
                : "Try adjusting your project filter or search query."}
            </p>
          </div>
        ) : viewMode === "board" ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 items-stretch lg:flex-1 lg:min-h-0">
            {(
              [
                {
                  key: "new",
                  label: "New",
                  dot: "bg-sky-400",
                  badge: "bg-sky-500/15 text-sky-300 border-sky-400/30",
                },
                {
                  key: "active",
                  label: "Active",
                  dot: "bg-[#F97316]",
                  badge: "bg-[#F97316]/15 text-[#FB923C] border-[#F97316]/35",
                },
                {
                  key: "done",
                  label: "Done",
                  dot: "bg-emerald-400",
                  badge: "bg-emerald-500/15 text-emerald-300 border-emerald-400/30",
                },
              ] as const
            ).map((col) => {
              const colStories = storiesByStatus[col.key];
              const colLimit = visibleStoryColCounts[col.key] ?? INFINITE_PAGE_SIZE;
              const visibleColStories = colStories.slice(0, colLimit);
              const hasMoreCol = visibleColStories.length < colStories.length;

              return (
                <div
                  key={col.key}
                  ref={(el) => {
                    storyColRefs.current[col.key] = el;
                  }}
                  className={`rounded-2xl border p-2.5 flex flex-col gap-2.5 min-h-[260px] lg:h-full lg:min-h-0 transition-colors ${
                    storyDragOverCol === col.key && storyDragState
                      ? "border-[#F97316] bg-[#F97316]/[0.06] ring-1 ring-[#F97316]/30"
                      : "border-[#26211D] bg-[#0E0C0A]/90"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 px-1 shrink-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className={`h-2 w-2 rounded-full shrink-0 ${col.dot}`} />
                      <h3 className="text-xs font-semibold text-zinc-200 truncate">
                        {col.label}
                      </h3>
                    </div>
                    <span
                      className={`inline-flex h-5 min-w-[20px] items-center justify-center rounded-md border px-1.5 text-[10px] font-bold tabular-nums ${col.badge}`}
                    >
                      {colStories.length}
                    </span>
                  </div>

                  {colStories.length === 0 ? (
                    <div className="flex-1 rounded-xl border border-dashed border-zinc-800/80 px-3 py-8 text-center text-[11px] text-zinc-500">
                      No stories in {col.label}
                    </div>
                  ) : (
                    <div
                      style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
                      className="space-y-1.5 flex-1 min-h-0 overflow-y-auto pb-24 overscroll-contain [&::-webkit-scrollbar]:hidden"
                    >
                      {visibleColStories.map((s) => {
                        const sType = extractStoryType(s);
                        const typeMeta = STORY_TYPE_CONFIG[sType];
                        const statusLabel = getStoryStatusLabel(s.status);
                        const projName = projectNameById.get(s.project_id) || "Project";
                        const assignee = s.reviewers?.[0] || null;
                        const assigneeLabel =
                          assignee?.name || assignee?.username || "Unassigned";
                        const linkedTaskCount = taskCountByStoryId.get(s.id) ?? 0;

                        const isStoryDragging = storyDragState?.story.id === s.id;
                        return (
                          <div
                            key={s.id}
                            role="button"
                            tabIndex={0}
                            onPointerDown={(e) => {
                              if (e.button !== 0) return;
                              const target = e.target as HTMLElement;
                              if (target.closest("button, a, input, select")) return;
                              const rect = e.currentTarget.getBoundingClientRect();
                              storyPendingDragRef.current = {
                                story: s,
                                startX: e.clientX,
                                startY: e.clientY,
                                offsetX: e.clientX - rect.left,
                                offsetY: e.clientY - rect.top,
                                width: rect.width,
                              };
                            }}
                            onClick={() => {
                              if (storyJustDraggedRef.current) return;
                              router.push(`/project/${s.project_id}/stories/${s.id}`);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                router.push(`/project/${s.project_id}/stories/${s.id}`);
                              }
                            }}
                            className={`group block select-none rounded-xl border p-3.5 transition space-y-2.5 ${
                              isStoryDragging
                                ? "opacity-40 border-[#F97316]/60 bg-[#161311] cursor-grabbing"
                                : "border-[#26211D] bg-[#12100E] hover:border-[#F97316]/45 hover:bg-[#161311] cursor-grab active:cursor-grabbing"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span
                                  className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide shrink-0 ${typeMeta.badgeClass}`}
                                >
                                  {typeMeta.label}
                                </span>
                                {s.tracking_code && (
                                  <span className="font-mono text-[10px] font-semibold text-zinc-400 bg-[#1A1614] px-1.5 py-0.5 rounded border border-[#2C2621] tabular-nums shrink-0">
                                    #{s.tracking_code}
                                  </span>
                                )}
                              </div>
                              <ExternalLink
                                size={12}
                                className="text-zinc-600 group-hover:text-[#FB923C] transition shrink-0"
                              />
                            </div>

                            <p className="text-xs font-semibold text-zinc-100 group-hover:text-white leading-snug line-clamp-2">
                              {s.title}
                            </p>

                            <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/[0.05] text-[11px]">
                              <div className="min-w-0 flex items-center gap-1.5 text-zinc-400">
                                <span className="truncate font-medium text-[#FB923C]">{projName}</span>
                                {linkedTaskCount > 0 && (
                                  <span className="shrink-0 text-zinc-400">
                                    · {linkedTaskCount}t
                                  </span>
                                )}
                              </div>

                              <div
                                className="relative flex items-center gap-1.5 shrink-0"
                                onClick={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                }}
                              >
                                <span className="text-[10px] text-zinc-500">{statusLabel}</span>
                                {(() => {
                                  const isOpen = openBugAssignId === s.id;
                                  const members = projectMembersMap[s.project_id] || [];
                                  const getInit = (n?: string | null) => {
                                    const clean = (n || "?").trim();
                                    const parts = clean.split(/\s+/);
                                    return parts.length >= 2
                                      ? `${parts[0][0]}${parts[1][0]}`.toUpperCase()
                                      : clean.slice(0, 2).toUpperCase();
                                  };
                                  return (
                                    <>
                                      <Tooltip
                                        content={
                                          assignee
                                            ? `Assigned: ${assigneeLabel}`
                                            : "Assign story"
                                        }
                                        align="right"
                                        disabled={isOpen}
                                      >
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.preventDefault();
                                            e.stopPropagation();
                                            setOpenBugAssignId(isOpen ? null : s.id);
                                          }}
                                          aria-label={`Assign ${s.title}`}
                                          className={`inline-flex h-6 w-6 items-center justify-center rounded-full border text-[10px] font-bold transition cursor-pointer ${
                                            assignee
                                              ? "bg-[#F97316]/20 border-[#F97316]/40 text-[#FB923C] hover:bg-[#F97316]/30"
                                              : "bg-zinc-900 border-zinc-700 text-zinc-400 hover:border-[#F97316]/50 hover:text-zinc-200"
                                          }`}
                                        >
                                          {assignee ? (
                                            getInit(assigneeLabel)
                                          ) : (
                                            <User size={12} />
                                          )}
                                        </button>
                                      </Tooltip>

                                      {isOpen && (
                                        <>
                                          <div
                                            className="fixed inset-0 z-30"
                                            onClick={(e) => {
                                              e.preventDefault();
                                              e.stopPropagation();
                                              setOpenBugAssignId(null);
                                            }}
                                          />
                                          <div
                                            className="absolute right-0 top-full mt-1.5 z-40 w-52 rounded-xl border border-[#2C2621] bg-[#12100E] p-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.7)]"
                                            onClick={(e) => {
                                              e.preventDefault();
                                              e.stopPropagation();
                                            }}
                                          >
                                            <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                                              Assign Story
                                            </div>
                                            {members.length === 0 ? (
                                              <div className="px-2 py-2 text-[11px] text-zinc-500">
                                                No team members in this project yet.
                                              </div>
                                            ) : (
                                              <div className="max-h-44 overflow-y-auto space-y-0.5">
                                                {members.map((member) => {
                                                  const isAssigned = Boolean(
                                                    assignee &&
                                                      (assignee.team_user_id === member.id ||
                                                        assignee.id === member.id ||
                                                        (member.username &&
                                                          assignee.username?.toLowerCase() ===
                                                            member.username.toLowerCase()) ||
                                                        (member.name &&
                                                          assignee.name?.toLowerCase() ===
                                                            member.name.toLowerCase()))
                                                  );
                                                  return (
                                                    <button
                                                      key={member.id}
                                                      type="button"
                                                      disabled={assigningBugId === s.id}
                                                      onClick={(e) => {
                                                        e.preventDefault();
                                                        e.stopPropagation();
                                                        handleToggleBugAssignee(
                                                          s,
                                                          member,
                                                          !isAssigned
                                                        );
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
                                                        <span className="truncate font-medium">
                                                          {member.name}
                                                        </span>
                                                      </div>
                                                      <span
                                                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                                                          isAssigned
                                                            ? "border-[#F97316] bg-[#F97316] text-white"
                                                            : "border-[#3A322B] bg-[#0B0A09]"
                                                        }`}
                                                      >
                                                        {isAssigned && (
                                                          <Check size={10} strokeWidth={3} />
                                                        )}
                                                      </span>
                                                    </button>
                                                  );
                                                })}
                                              </div>
                                            )}
                                          </div>
                                        </>
                                      )}
                                    </>
                                  );
                                })()}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                      {hasMoreCol && (
                        <InfiniteScrollSentinel
                          label={`Loading more (${visibleColStories.length}/${colStories.length})...`}
                          onIntersect={() =>
                            setVisibleStoryColCounts((prev) => ({
                              ...prev,
                              [col.key]: (prev[col.key] ?? INFINITE_PAGE_SIZE) + INFINITE_PAGE_SIZE,
                            }))
                          }
                        />
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="space-y-4">
            {(
              [
                { key: "new", label: "New", dot: "bg-sky-400" },
                { key: "active", label: "Active", dot: "bg-[#F97316]" },
                { key: "done", label: "Done", dot: "bg-emerald-400" },
              ] as const
            )
              .filter((grp) => storiesByStatus[grp.key].length > 0)
              .map((grp) => {
                const grpStories = storiesByStatus[grp.key];
                const grpLimit = visibleStoryColCounts[grp.key] ?? INFINITE_PAGE_SIZE;
                const visibleGrpStories = grpStories.slice(0, grpLimit);
                const hasMoreGrp = visibleGrpStories.length < grpStories.length;
                const isCollapsed = Boolean(collapsedStoryGroups[grp.key]);

                return (
                  <div key={grp.key} className="space-y-1.5">
                    <div
                      role="button"
                      tabIndex={0}
                      aria-expanded={!isCollapsed}
                      onClick={() =>
                        setCollapsedStoryGroups((prev) => ({
                          ...prev,
                          [grp.key]: !prev[grp.key],
                        }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setCollapsedStoryGroups((prev) => ({
                            ...prev,
                            [grp.key]: !prev[grp.key],
                          }));
                        }
                      }}
                      className="px-3.5 py-2 rounded-xl border border-zinc-800/80 bg-[#0F0F12] hover:border-zinc-700/90 hover:bg-[#141418] transition flex items-center justify-between text-xs cursor-pointer select-none"
                    >
                      <div className="flex items-center gap-2 font-semibold text-zinc-200">
                        {isCollapsed ? (
                          <ChevronRight size={14} className="text-zinc-500 shrink-0" />
                        ) : (
                          <ChevronDown size={14} className="text-zinc-500 shrink-0" />
                        )}
                        <span className={`h-2 w-2 rounded-full ${grp.dot}`} />
                        <span>{grp.label}</span>
                        <span className="text-zinc-500 font-normal">({grpStories.length})</span>
                      </div>
                    </div>

                    {!isCollapsed && (
                      <div className="space-y-1.5">
                        {visibleGrpStories.map((s) => {
                          const sType = extractStoryType(s);
                          const typeMeta = STORY_TYPE_CONFIG[sType];
                          const sNorm = normalizeStoryStatus(s.status);
                          const statusLabel = getStoryStatusLabel(s.status);
                          const projName = projectNameById.get(s.project_id) || "Project";
                          const assignee = s.reviewers?.[0] || null;
                          const assigneeLabel =
                            assignee?.name || assignee?.username || "Unassigned";
                          const linkedTaskCount = taskCountByStoryId.get(s.id) ?? 0;

                          return (
                            <Link
                              key={s.id}
                              href={`/project/${s.project_id}/stories/${s.id}`}
                              className="px-4 py-3 rounded-xl border border-[#26211D] bg-[#12100E] flex flex-wrap items-center justify-between gap-3 hover:border-[#3A322B] hover:bg-[#171411] transition shadow-[0_4px_12px_rgba(0,0,0,0.28)]"
                            >
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span
                                    className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${typeMeta.badgeClass}`}
                                  >
                                    {typeMeta.label}
                                  </span>
                                  {s.tracking_code && (
                                    <span className="font-mono text-[10px] font-semibold text-zinc-400 bg-[#1A1614] px-1.5 py-0.5 rounded border border-[#2C2621] tabular-nums">
                                      #{s.tracking_code}
                                    </span>
                                  )}
                                  <span className="text-sm font-semibold text-zinc-100 truncate">
                                    {s.title}
                                  </span>
                                </div>
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-400">
                                  <span className="font-medium text-[#FB923C]">{projName}</span>
                                  {linkedTaskCount > 0 && (
                                    <>
                                      <span>·</span>
                                      <span className="text-zinc-400">
                                        {linkedTaskCount}{" "}
                                        {linkedTaskCount === 1 ? "task" : "tasks"}
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0 text-[11px]">
                                <span
                                  className={`inline-flex h-6 items-center px-2 rounded-md border font-medium ${
                                    sNorm === "done"
                                      ? "bg-emerald-500/15 text-emerald-300 border-emerald-400/30"
                                      : sNorm === "active"
                                      ? "bg-[#F97316]/15 text-[#FB923C] border-[#F97316]/35"
                                      : "bg-sky-500/15 text-sky-300 border-sky-400/30"
                                  }`}
                                >
                                  {statusLabel}
                                </span>
                                <Tooltip content={assigneeLabel} align="right">
                                  <span
                                    aria-label={`Assigned to ${assigneeLabel}`}
                                    className={`inline-flex h-6 w-6 items-center justify-center rounded-full border text-[11px] font-bold ${
                                      assignee
                                        ? "bg-[#F97316]/20 border-[#F97316]/40 text-[#FB923C]"
                                        : "bg-zinc-900 border-zinc-700 text-zinc-500"
                                    }`}
                                  >
                                    {assignee ? (
                                      assigneeLabel.slice(0, 1).toUpperCase()
                                    ) : (
                                      <User size={12} />
                                    )}
                                  </span>
                                </Tooltip>
                                <span className="inline-flex h-6 items-center gap-1 rounded-md border border-[#26211D] bg-[#14110E] px-2 text-[10px] font-semibold text-zinc-300">
                                  <ExternalLink size={10} />
                                  <span>Open</span>
                                </span>
                              </div>
                            </Link>
                          );
                        })}
                        {hasMoreGrp && (
                          <InfiniteScrollSentinel
                            label={`Loading more stories (${visibleGrpStories.length}/${grpStories.length})...`}
                            onIntersect={() =>
                              setVisibleStoryColCounts((prev) => ({
                                ...prev,
                                [grp.key]:
                                  (prev[grp.key] ?? INFINITE_PAGE_SIZE) + INFINITE_PAGE_SIZE,
                              }))
                            }
                          />
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
          </div>
        )}
        </div>
      ) : loading ? (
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
          assignableMembersByProject={projectMembersMap}
          onAssigneeChange={handleTaskAssigneeChange}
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
              .filter((st) => tasksByStatus[st].length > 0)
              .map((st) => {
                const groupTasks = tasksByStatus[st];
                const groupLimit = visibleTaskGroupCounts[st] ?? INFINITE_PAGE_SIZE;
                const visibleGroupTasks = groupTasks.slice(0, groupLimit);
                const hasMoreGroup = visibleGroupTasks.length < groupTasks.length;
                const isCollapsed = Boolean(collapsedTaskGroups[st]);
                const meta = STATUS_META[st];

                return (
                  <div key={st} className="space-y-1.5">
                    <div
                      role="button"
                      tabIndex={0}
                      aria-expanded={!isCollapsed}
                      onClick={() =>
                        setCollapsedTaskGroups((prev) => ({ ...prev, [st]: !prev[st] }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setCollapsedTaskGroups((prev) => ({ ...prev, [st]: !prev[st] }));
                        }
                      }}
                      className="px-3.5 py-2 rounded-xl border border-zinc-800/80 bg-[#0F0F12] hover:border-zinc-700/90 hover:bg-[#141418] transition flex items-center justify-between text-xs cursor-pointer select-none"
                    >
                      <div className="flex items-center gap-2 font-semibold text-zinc-200">
                        {isCollapsed ? (
                          <ChevronRight size={14} className="text-zinc-500 shrink-0" />
                        ) : (
                          <ChevronDown size={14} className="text-zinc-500 shrink-0" />
                        )}
                        <span className={`h-2 w-2 rounded-full ${meta.dot}`} />
                        <span>{meta.label}</span>
                        <span className="text-zinc-500 font-normal">({groupTasks.length})</span>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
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

                    {!isCollapsed && (
                    <div className="space-y-1.5">
                      {visibleGroupTasks.map((task) => {
                        const isSelected = activePeekTask?.id === task.id;
                        const assigneeName =
                          task.assignees?.[0]?.name || task.assignee_name || "Unassigned";
                        const domainLabel = task.category
                          ? CATEGORY_LABEL[task.category] || task.category
                          : null;
                        const priorityClass =
                          PRIORITY_TONE[task.priority] || PRIORITY_TONE.medium;
                        const taskBugs = bugsByTaskId[task.id] || [];
                        const isBugsOpen = Boolean(expandedBugTaskIds[task.id]) && taskBugs.length > 0;

                        return (
                          <div
                            key={task.id}
                            className={`rounded-xl border border-l-[3px] transition shadow-[0_4px_12px_rgba(0,0,0,0.28)] ${meta.leftBorder} ${
                              isSelected
                                ? "bg-[#F97316]/[0.06] border-t-[#F97316]/50 border-r-[#F97316]/50 border-b-[#F97316]/50"
                                : "border-t-[#26211D] border-r-[#26211D] border-b-[#26211D] bg-[#12100E] hover:border-t-[#3A322B] hover:border-r-[#3A322B] hover:border-b-[#3A322B]"
                            }`}
                          >
                          <div
                            onClick={() => {
                              setPeekTaskId(task.id);
                              setDrawerTaskId(task.id);
                            }}
                            className={`px-3.5 py-2 transition flex flex-wrap items-center justify-between gap-2.5 cursor-pointer ${
                              isSelected ? "" : "hover:bg-zinc-900/70"
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              {(() => {
                                const markDoneLabel =
                                  task.can_edit === false
                                    ? "Read-only: only assignee or creator can update"
                                    : task.status === "done"
                                    ? "Reopen as In Progress"
                                    : "Mark as Done";

                                return (
                                  <Tooltip content={markDoneLabel} side="top" align="left">
                                    <button
                                      type="button"
                                      aria-label={markDoneLabel}
                                      disabled={task.can_edit === false}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if (task.can_edit === false) return;
                                        handleStatusChange(
                                          task.id,
                                          task.status === "done" ? "in_progress" : "done"
                                        );
                                      }}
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
                                  </Tooltip>
                                );
                              })()}

                              <div className="min-w-0 flex-1">
                                <p
                                  className={`text-[13px] font-semibold truncate leading-tight ${
                                    task.status === "done"
                                      ? "line-through text-zinc-500"
                                      : "text-zinc-100"
                                  }`}
                                >
                                  {task.title}
                                </p>
                                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-zinc-400 mt-0.5 leading-tight">
                                  {task.project?.name && (
                                    <span className="font-medium text-[#FB923C]">{task.project.name}</span>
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
                                      <span className="text-zinc-300 truncate">
                                        Story: {task.story.title}
                                      </span>
                                    </>
                                  )}
                                  {taskBugs.length > 0 && (
                                    <>
                                      <span>·</span>
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setExpandedBugTaskIds((prev) => ({
                                            ...prev,
                                            [task.id]: !prev[task.id],
                                          }));
                                        }}
                                        className="inline-flex items-center gap-1 rounded-full border border-rose-500/35 bg-rose-500/12 px-2 py-0.5 text-[10px] font-semibold text-rose-300 hover:bg-rose-500/20 transition cursor-pointer"
                                      >
                                        {isBugsOpen ? (
                                          <ChevronDown size={10} className="text-rose-400" />
                                        ) : (
                                          <ChevronRight size={10} className="text-rose-400/80" />
                                        )}
                                        <Bug size={10} className="text-rose-400" />
                                        <span>
                                          {taskBugs.length} {taskBugs.length === 1 ? "bug" : "bugs"}
                                        </span>
                                      </button>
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
                              {assigneeName !== "Unassigned" && (
                                <Tooltip content="Raise bug for this task" align="right">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      openRaiseBug(task);
                                    }}
                                    aria-label={`Raise bug for ${task.title}`}
                                    className="relative grid h-6 w-6 shrink-0 place-items-center rounded-md border border-[#26211D] bg-[#14110E] text-zinc-400 hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-400 transition cursor-pointer"
                                  >
                                    <Bug size={12} />
                                    <Plus
                                      size={7}
                                      strokeWidth={3.5}
                                      className="absolute top-0.5 right-0.5 text-rose-400"
                                    />
                                  </button>
                                </Tooltip>
                              )}
                              <span
                                className={`inline-flex h-6 items-center px-2 rounded-md border font-medium capitalize text-[11px] leading-none ${priorityClass}`}
                              >
                                {task.priority}
                              </span>
                              <div
                                className="relative"
                                onClick={(e) => e.stopPropagation()}
                              >
                                {(() => {
                                  const canEditTask = task.can_edit !== false;
                                  const isOpen = openTaskAssignId === task.id;
                                  const members = projectMembersMap[task.project_id] || [];
                                  const activeAssigneeId =
                                    task.assignees?.[0]?.id || task.assignee_id || null;
                                  const getInit = (n?: string | null) => {
                                    const clean = (n || "?").trim();
                                    const parts = clean.split(/\s+/);
                                    return parts.length >= 2
                                      ? `${parts[0][0]}${parts[1][0]}`.toUpperCase()
                                      : clean.slice(0, 1).toUpperCase();
                                  };

                                  if (!canEditTask) {
                                    return (
                                      <Tooltip content={assigneeName} align="right">
                                        <span
                                          aria-label={`Assigned to ${assigneeName}`}
                                          className={`inline-flex h-6 w-6 items-center justify-center rounded-full border text-[11px] font-bold leading-none ${
                                            assigneeName !== "Unassigned"
                                              ? "bg-[#F97316]/20 border-[#F97316]/40 text-[#FB923C]"
                                              : "bg-zinc-900 border-zinc-700 text-zinc-500"
                                          }`}
                                        >
                                          {assigneeName !== "Unassigned" ? (
                                            assigneeName.slice(0, 1).toUpperCase()
                                          ) : (
                                            <User size={12} />
                                          )}
                                        </span>
                                      </Tooltip>
                                    );
                                  }

                                  return (
                                    <>
                                      <Tooltip
                                        content={
                                          assigneeName !== "Unassigned"
                                            ? `${assigneeName} · Click to reassign`
                                            : "Assign task"
                                        }
                                        align="right"
                                        disabled={isOpen}
                                      >
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setOpenTaskAssignId(isOpen ? null : task.id)
                                          }
                                          aria-label={`Assign ${task.title}`}
                                          className={`inline-flex h-6 w-6 items-center justify-center rounded-full border text-[11px] font-bold leading-none transition cursor-pointer ${
                                            assigneeName !== "Unassigned"
                                              ? "bg-[#F97316]/20 border-[#F97316]/40 text-[#FB923C] hover:bg-[#F97316]/30"
                                              : "bg-zinc-900 border-zinc-700 text-zinc-400 hover:border-[#F97316]/50 hover:text-zinc-100"
                                          }`}
                                        >
                                          {assigneeName !== "Unassigned" ? (
                                            assigneeName.slice(0, 1).toUpperCase()
                                          ) : (
                                            <User size={12} />
                                          )}
                                        </button>
                                      </Tooltip>

                                      {isOpen && (
                                        <>
                                          <div
                                            className="fixed inset-0 z-30"
                                            onClick={() => setOpenTaskAssignId(null)}
                                          />
                                          <div className="absolute right-0 top-full mt-1.5 z-40 w-56 rounded-xl border border-[#2C2621] bg-[#12100E] p-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.65)]">
                                            <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                                              Assign Task
                                            </div>
                                            <div className="max-h-48 overflow-y-auto space-y-0.5">
                                              <button
                                                type="button"
                                                disabled={assigningTaskId === task.id}
                                                onClick={async () => {
                                                  setAssigningTaskId(task.id);
                                                  await handleTaskAssigneeChange(task.id, null);
                                                  setAssigningTaskId(null);
                                                  setOpenTaskAssignId(null);
                                                }}
                                                className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition cursor-pointer disabled:opacity-60 ${
                                                  !activeAssigneeId && assigneeName === "Unassigned"
                                                    ? "bg-[#F97316]/12 text-zinc-100"
                                                    : "text-zinc-300 hover:bg-[#1C1815] hover:text-white"
                                                }`}
                                              >
                                                <div className="flex items-center gap-2 min-w-0">
                                                  <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#1E1A16] border border-[#2E2924] text-zinc-400">
                                                    <User size={11} />
                                                  </span>
                                                  <span className="truncate font-medium">
                                                    Unassigned
                                                  </span>
                                                </div>
                                                {!activeAssigneeId && assigneeName === "Unassigned" && (
                                                  <Check
                                                    size={12}
                                                    strokeWidth={3}
                                                    className="text-[#F97316] shrink-0"
                                                  />
                                                )}
                                              </button>

                                              {members.length === 0 ? (
                                                <div className="px-2 py-2 text-[11px] text-zinc-500">
                                                  No team members in this project yet.
                                                </div>
                                              ) : (
                                                members.map((member) => {
                                                  const isAssigned = Boolean(
                                                    activeAssigneeId === member.id ||
                                                      (assigneeName !== "Unassigned" &&
                                                        member.name?.toLowerCase() ===
                                                          assigneeName.toLowerCase())
                                                  );
                                                  return (
                                                    <button
                                                      key={member.id}
                                                      type="button"
                                                      disabled={assigningTaskId === task.id}
                                                      onClick={async () => {
                                                        setAssigningTaskId(task.id);
                                                        await handleTaskAssigneeChange(
                                                          task.id,
                                                          member
                                                        );
                                                        setAssigningTaskId(null);
                                                        setOpenTaskAssignId(null);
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
                                                        <span className="truncate font-medium">
                                                          {member.name}
                                                        </span>
                                                      </div>
                                                      {isAssigned && (
                                                        <Check
                                                          size={12}
                                                          strokeWidth={3}
                                                          className="text-[#F97316] shrink-0"
                                                        />
                                                      )}
                                                    </button>
                                                  );
                                                })
                                              )}
                                            </div>
                                          </div>
                                        </>
                                      )}
                                    </>
                                  );
                                })()}
                              </div>
                              <span className="text-zinc-400 w-14 text-right tabular-nums">
                                {task.due_date ? formatDueDate(task.due_date) : "—"}
                              </span>
                            </div>
                          </div>

                          {isBugsOpen && (
                            <div className="relative ml-9 mr-4 pb-3 pl-5">
                              {taskBugs.map((bug, bugIdx) => {
                                const isLastBug = bugIdx === taskBugs.length - 1;
                                const isBugDone =
                                  (bug.status || "").toLowerCase() === "done" ||
                                  (bug.status || "").toLowerCase() === "completed";
                                return (
                                  <div key={bug.id} className="relative pt-1.5">
                                    {!isLastBug && (
                                      <span
                                        aria-hidden="true"
                                        className="pointer-events-none absolute -left-5 top-0 bottom-0 w-[2px] bg-rose-500/45"
                                      />
                                    )}
                                    <span
                                      aria-hidden="true"
                                      className={`pointer-events-none absolute -left-5 w-5 rounded-bl-xl border-b-2 border-l-2 border-rose-500/45 ${
                                        bugIdx === 0 ? "-top-2 h-[calc(50%+11px)]" : "top-0 h-[calc(50%+3px)]"
                                      }`}
                                    />
                                    <div className="flex items-center justify-between gap-2.5 rounded-xl border border-rose-500/25 bg-[#140D0D] px-3 py-1.5 hover:border-rose-400/40 transition">
                                      <div className="flex items-center gap-2 min-w-0 flex-1">
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            handleToggleBugDone(bug);
                                          }}
                                          aria-label={isBugDone ? `Reopen ${bug.title}` : `Mark ${bug.title} done`}
                                          className={`shrink-0 grid h-4 w-4 place-items-center rounded-full border transition cursor-pointer ${
                                            isBugDone
                                              ? "bg-emerald-500/20 border-emerald-400/60 text-emerald-400"
                                              : "border-rose-500/45 text-transparent hover:border-emerald-400"
                                          }`}
                                        >
                                          <Check size={9} strokeWidth={3} />
                                        </button>
                                        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-rose-500/15 border border-rose-500/30 text-rose-400">
                                          <Bug size={11} />
                                        </span>
                                        {bug.tracking_code && (
                                          <span className="shrink-0 font-mono text-[10px] font-semibold text-rose-300/90 bg-rose-500/10 px-1.5 py-0.2 rounded border border-rose-500/25 tabular-nums">
                                            #{bug.tracking_code}
                                          </span>
                                        )}
                                        <span
                                          className={`truncate text-xs font-medium ${
                                            isBugDone ? "line-through text-zinc-500" : "text-zinc-200"
                                          }`}
                                        >
                                          {bug.title}
                                        </span>
                                      </div>
                                      <div className="flex items-center gap-1.5 shrink-0">
                                        {/* Assign Bug Popover */}
                                        <div className="relative" onClick={(e) => e.stopPropagation()}>
                                          {(() => {
                                            const bugAssignee = bug.reviewers?.[0] || null;
                                            const isOpen = openBugAssignId === bug.id;
                                            const members = projectMembersMap[task.project_id] || [];
                                            const getInit = (n?: string | null) => {
                                              const clean = (n || "?").trim();
                                              const parts = clean.split(/\s+/);
                                              return parts.length >= 2
                                                ? `${parts[0][0]}${parts[1][0]}`.toUpperCase()
                                                : clean.slice(0, 2).toUpperCase();
                                            };
                                            return (
                                              <>
                                                <Tooltip
                                                  content={
                                                    bugAssignee?.name
                                                      ? `Assigned: ${bugAssignee.name}`
                                                      : "Assign bug"
                                                  }
                                                  align="right"
                                                  disabled={isOpen}
                                                >
                                                  <button
                                                    type="button"
                                                    onClick={() => setOpenBugAssignId(isOpen ? null : bug.id)}
                                                    aria-label={`Assign ${bug.title}`}
                                                    className={`grid h-7 w-7 place-items-center rounded-lg border text-[11px] font-semibold transition cursor-pointer ${
                                                      bugAssignee
                                                        ? "border-[#F97316]/35 bg-[#F97316]/10 text-[#FDBA74] hover:bg-[#F97316]/20"
                                                        : "border-[#26211D] bg-[#14110E] text-zinc-400 hover:border-[#3A322B] hover:text-zinc-200"
                                                    }`}
                                                  >
                                                    {bugAssignee ? (
                                                      <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#F97316]/25 text-[9px] font-bold text-[#FDBA74]">
                                                        {getInit(bugAssignee.name || bugAssignee.username)}
                                                      </span>
                                                    ) : (
                                                      <UserPlus size={13} />
                                                    )}
                                                  </button>
                                                </Tooltip>

                                                {isOpen && (
                                                  <>
                                                    <div
                                                      className="fixed inset-0 z-30"
                                                      onClick={() => setOpenBugAssignId(null)}
                                                    />
                                                    <div className="absolute right-0 top-full mt-1.5 z-40 w-56 rounded-xl border border-[#2C2621] bg-[#12100E] p-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.65)]">
                                                      <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                                                        Assign Bug
                                                      </div>
                                                      {members.length === 0 ? (
                                                        <div className="px-2 py-2.5 text-[11px] text-zinc-500">
                                                          No team members in this project yet.
                                                        </div>
                                                      ) : (
                                                        <div className="max-h-48 overflow-y-auto space-y-0.5">
                                                          {members.map((member) => {
                                                            const isAssigned = Boolean(
                                                              bugAssignee &&
                                                                (bugAssignee.team_user_id === member.id ||
                                                                  bugAssignee.id === member.id ||
                                                                  (member.username &&
                                                                    bugAssignee.username?.toLowerCase() ===
                                                                      member.username.toLowerCase()) ||
                                                                  (member.name &&
                                                                    bugAssignee.name?.toLowerCase() ===
                                                                      member.name.toLowerCase()))
                                                            );
                                                            return (
                                                              <button
                                                                key={member.id}
                                                                type="button"
                                                                disabled={assigningBugId === bug.id}
                                                                onClick={() =>
                                                                  handleToggleBugAssignee(bug, member, !isAssigned)
                                                                }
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
                                                                  <span className="truncate font-medium">
                                                                    {member.name}
                                                                  </span>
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
                                                  </>
                                                )}
                                              </>
                                            );
                                          })()}
                                        </div>

                                        <Link
                                          href={`/project/${task.project_id}/stories/${bug.id}`}
                                          onClick={(e) => e.stopPropagation()}
                                          className="shrink-0 inline-flex h-7 items-center gap-1 rounded-lg border border-[#26211D] bg-[#14110E] px-2.5 text-[10px] font-semibold text-zinc-300 hover:border-rose-400/50 hover:text-rose-300 transition"
                                        >
                                          <ExternalLink size={11} />
                                          <span className="hidden sm:inline">Details</span>
                                        </Link>
                                      </div>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                          </div>
                        );
                      })}
                      {hasMoreGroup && (
                        <InfiniteScrollSentinel
                          label={`Loading more tasks (${visibleGroupTasks.length}/${groupTasks.length})...`}
                          onIntersect={() =>
                            setVisibleTaskGroupCounts((prev) => ({
                              ...prev,
                              [st]: (prev[st] ?? INFINITE_PAGE_SIZE) + INFINITE_PAGE_SIZE,
                            }))
                          }
                        />
                      )}
                    </div>
                    )}
                  </div>
                );
              })}
          </div>

        </div>
      )}
      </div>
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

      {/* Create Story Modal */}
      <Modal
        isOpen={createStoryOpen}
        onClose={() => {
          if (!creatingStory) setCreateStoryOpen(false);
        }}
        title="New Story"
        description="Create a story directly in any project without leaving this page."
        footer={
          <>
            <Button
              variant="outline"
              type="button"
              onClick={() => setCreateStoryOpen(false)}
              disabled={creatingStory}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              type="submit"
              form="tasks-create-story-form"
              isLoading={creatingStory}
              disabled={!newStoryProjectId || !newStoryTitle.trim()}
            >
              Create Story
            </Button>
          </>
        }
      >
        <form
          id="tasks-create-story-form"
          className="space-y-3.5"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!newStoryProjectId || !newStoryTitle.trim()) return;
            setCreatingStory(true);
            try {
              const res = await fetch("/api/stories", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  projectId: newStoryProjectId,
                  title: newStoryTitle.trim(),
                  description: newStoryDescription.trim() || undefined,
                  storyType: newStoryType,
                  status: "new",
                }),
              });
              const data = await res.json().catch(() => ({}));
              if (!res.ok) {
                const msg = Array.isArray(data?.message)
                  ? data.message.join(", ")
                  : data?.error || data?.message || "Failed to create story";
                throw new Error(msg);
              }
              const created = data?.story ?? data;
              if (created?.id) {
                setProjectStories((prev) => [created as Story, ...prev]);
              }
              toast.success("Story created");
              setCreateStoryOpen(false);
            } catch (err) {
              toast.error(err instanceof Error ? err.message : "Failed to create story");
            } finally {
              setCreatingStory(false);
            }
          }}
        >
          <div>
            <label
              htmlFor="new-story-project"
              className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1"
            >
              Project
            </label>
            <select
              id="new-story-project"
              required
              disabled={Boolean(fixedProjectId)}
              value={newStoryProjectId}
              onChange={(e) => setNewStoryProjectId(e.target.value)}
              className="h-9 w-full rounded-xl border border-[#26211D] bg-[#0B0A09] px-3 text-xs text-zinc-100 focus:border-[#F97316] focus:outline-none disabled:opacity-70"
            >
              <option value="" disabled>
                Select project...
              </option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
              Type
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(["feature", "bug", "test"] as const).map((t) => {
                const active = newStoryType === t;
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setNewStoryType(t)}
                    className={`h-8 rounded-xl border text-xs font-semibold capitalize transition cursor-pointer ${
                      active
                        ? "border-[#F97316] bg-[#F97316]/15 text-[#FB923C]"
                        : "border-[#26211D] bg-[#0B0A09] text-zinc-400 hover:border-[#3A322B] hover:text-zinc-200"
                    }`}
                  >
                    {t}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label
              htmlFor="new-story-title"
              className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1"
            >
              Title
            </label>
            <input
              id="new-story-title"
              type="text"
              required
              maxLength={240}
              value={newStoryTitle}
              onChange={(e) => setNewStoryTitle(e.target.value)}
              placeholder="e.g. Export filtered stories to CSV"
              className="h-9 w-full rounded-xl border border-[#26211D] bg-[#0B0A09] px-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-[#F97316] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="new-story-description"
              className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1"
            >
              Description <span className="font-normal normal-case text-zinc-500">(optional)</span>
            </label>
            <textarea
              id="new-story-description"
              rows={3}
              maxLength={5000}
              value={newStoryDescription}
              onChange={(e) => setNewStoryDescription(e.target.value)}
              placeholder="Brief context or acceptance notes..."
              className="w-full rounded-xl border border-[#26211D] bg-[#0B0A09] px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-[#F97316] focus:outline-none resize-none"
            />
          </div>
        </form>
      </Modal>

      {/* Raise Bug Modal */}
      <Modal
        isOpen={Boolean(bugTask)}
        onClose={() => setBugTask(null)}
        title="Raise Bug"
        description="Log a bug linked directly to this task."
        footer={
          <>
            <Button
              variant="outline"
              size="sm"
              type="button"
              onClick={() => setBugTask(null)}
              disabled={submittingBug}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              type="submit"
              form="tasks-raise-bug-form"
              isLoading={submittingBug}
              disabled={!bugTitle.trim() || !bugActual.trim()}
            >
              Add Bug
            </Button>
          </>
        }
      >
        {bugTask && (
          <form id="tasks-raise-bug-form" onSubmit={handleSubmitBug} className="space-y-3.5">
            <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              <Bug size={13} className="text-rose-400 shrink-0" />
              <span className="truncate">
                Task ref: {bugTask.tracking_code ? `#${bugTask.tracking_code}` : bugTask.title}
                {bugTask.story?.title ? ` · Story: ${bugTask.story.title}` : ""}
              </span>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
                Severity
              </label>
              <div className="inline-flex rounded-xl border border-[#26211D] bg-[#0B0A09] p-1 gap-1">
                {(["low", "medium", "high"] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setBugSeverity(lvl)}
                    className={`rounded-lg px-3 py-1 text-xs font-semibold capitalize transition cursor-pointer ${
                      bugSeverity === lvl
                        ? lvl === "high"
                          ? "bg-rose-500/20 text-rose-300 border border-rose-500/40"
                          : lvl === "medium"
                          ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                          : "bg-zinc-700/40 text-zinc-200 border border-zinc-600/40"
                        : "text-zinc-400 hover:text-zinc-200 border border-transparent"
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
                Bug Title <span className="text-rose-400">*</span>
              </label>
              <input
                type="text"
                value={bugTitle}
                onChange={(e) => setBugTitle(e.target.value)}
                placeholder="Short summary of the bug..."
                className="h-9 w-full rounded-xl border border-[#26211D] bg-[#080706] px-3 text-xs text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-[#F97316]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
                Steps to Reproduce <span className="text-zinc-500 font-normal normal-case">(optional)</span>
              </label>
              <textarea
                value={bugSteps}
                onChange={(e) => setBugSteps(e.target.value)}
                rows={2}
                placeholder="1. Open page, 2. Click button, 3. Error occurs..."
                className="w-full rounded-xl border border-[#26211D] bg-[#080706] p-2.5 text-xs text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-[#F97316]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
                  Expected <span className="text-zinc-500 font-normal normal-case">(optional)</span>
                </label>
                <textarea
                  value={bugExpected}
                  onChange={(e) => setBugExpected(e.target.value)}
                  rows={2}
                  placeholder="What should happen?"
                  className="w-full rounded-xl border border-[#26211D] bg-[#080706] p-2.5 text-xs text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-[#F97316]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
                  Actual Behavior <span className="text-rose-400">*</span>
                </label>
                <textarea
                  value={bugActual}
                  onChange={(e) => setBugActual(e.target.value)}
                  rows={2}
                  placeholder="What actually happens?"
                  className="w-full rounded-xl border border-[#26211D] bg-[#080706] p-2.5 text-xs text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-[#F97316]"
                />
              </div>
            </div>
          </form>
        )}
      </Modal>

      {/* Story Kanban Drag Ghost */}
      {storyDragState && (
        <div
          style={{
            position: "fixed",
            left: storyDragState.x - storyDragState.offsetX,
            top: storyDragState.y - storyDragState.offsetY,
            width: storyDragState.width,
            zIndex: 9999,
            pointerEvents: "none",
          }}
          className="rounded-xl border border-[#F97316] bg-[#161311] p-3.5 shadow-[0_20px_50px_rgba(0,0,0,0.65)] rotate-[1.5deg] opacity-95 space-y-2"
        >
          <div className="flex items-center gap-1.5">
            <span
              className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                STORY_TYPE_CONFIG[extractStoryType(storyDragState.story)].badgeClass
              }`}
            >
              {STORY_TYPE_CONFIG[extractStoryType(storyDragState.story)].label}
            </span>
            {storyDragState.story.tracking_code && (
              <span className="font-mono text-[10px] font-semibold text-zinc-400 bg-[#1A1614] px-1.5 py-0.5 rounded border border-[#2C2621]">
                #{storyDragState.story.tracking_code}
              </span>
            )}
          </div>
          <p className="text-xs font-semibold text-white line-clamp-2">
            {storyDragState.story.title}
          </p>
        </div>
      )}
    </div>
  );
}
