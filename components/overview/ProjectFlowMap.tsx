"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Bug,
  CheckCircle2,
  Clock,
  FolderKanban,
  GitBranch,
  Layers,
  Loader2,
  Minus,
  Pause,
  Play,
  Plus,
  X,
} from "lucide-react";
import type { OverviewProject } from "./OverviewWorkspace";
import { getRealtimeSocket } from "@/lib/realtime";

interface FlowEpic {
  id: string;
  name: string;
  status: string;
  priority: string;
  sortOrder: number;
}

interface FlowStory {
  id: string;
  epicId: string | null;
  trackingCode: string | null;
  title: string;
  storyType: string;
  status: string;
  clientReviewStatus: string;
  teamReviewStatus: string;
}

interface FlowAssignee {
  id: string;
  name: string;
}

interface FlowTask {
  id: string;
  storyId: string | null;
  trackingCode: string | null;
  title: string;
  status: string;
  priority: string;
  assignees: FlowAssignee[];
  totalLoggedSeconds: number;
  hasActiveTimer: boolean;
  activeTimerStartedAt: string | null;
}

interface FlowPayload {
  project: {
    id: string;
    name: string;
    status: string;
    description: string;
  };
  epics: FlowEpic[];
  stories: FlowStory[];
  tasks: FlowTask[];
}

type FlowFilter = "all" | "active" | "attention" | "done" | "qa";

type FlowNodeType = "project" | "epic" | "story" | "task" | "person";

interface FlowNode {
  id: string;
  type: FlowNodeType;
  x: number;
  y: number;
  w: number;
  h: number;
  status: string;
  kind?: string;
  label: string;
  sub: string;
  code?: string | null;
  href?: string;
  childCount?: number;
  collapsed?: boolean;
  progress?: number;
  priority?: string;
  timerOn?: boolean;
  loggedSeconds?: number;
  activeTimerStartedAt?: string | null;
  initials?: string;
  color?: string;
  taskCount?: number;
  doneCount?: number;
  activeCount?: number;
  blockedCount?: number;
  assignees?: FlowAssignee[];
}

interface FlowEdge {
  from: string;
  to: string;
  status: string;
  kind: string;
}

const PROJECT_SIZE = 168;
const WING_W = { epic: 188, story: 198, task: 198, person: 170 };
const WING_GAP = 42;
const CENTER_GAP = 54;
const NODE_H: Record<FlowNodeType, number> = {
  project: PROJECT_SIZE,
  epic: 86,
  story: 82,
  task: 76,
  person: 60,
};
const V_GAP = 16;

const PERSON_COLORS = ["#F97316", "#0EA5E9", "#10B981", "#8B5CF6", "#EC4899", "#F59E0B"];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0]![0]}${parts[1]![0]}`.toUpperCase();
  return name.slice(0, 2).toUpperCase() || "?";
}

function formatHms(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return [h, m, s].map((v) => String(v).padStart(2, "0")).join(":");
}

function normalizeFlowStatus(status?: string | null): string {
  const s = (status ?? "").toLowerCase().trim();
  if (s === "done" || s === "completed" || s === "approved") return "done";
  if (s === "qa_review" || s === "qa" || s === "review" || s === "in_review") return "qa_review";
  if (s === "blocked" || s === "changes_requested") return "blocked";
  if (s === "in_progress" || s === "in_development" || s === "active") return "in_progress";
  if (s === "todo") return "todo";
  return "backlog";
}

function getStatusMeta(status: string, kind?: string) {
  const s = normalizeFlowStatus(status);
  if (kind === "bug" || s === "blocked") {
    return {
      stroke: "#F43F5E",
      edgeClass: "reqly-flow-edge-blocked",
      badgeClass: "bg-rose-500/15 text-rose-500 border-rose-500/35",
      dotClass: "bg-rose-500",
      label: s === "blocked" ? "Blocked" : "Bug",
    };
  }
  if (s === "in_progress") {
    return {
      stroke: "#F97316",
      edgeClass: "reqly-flow-edge-active",
      badgeClass: "bg-[#F97316]/15 text-[#F97316] border-[#F97316]/35",
      dotClass: "bg-[#F97316]",
      label: "In Progress",
    };
  }
  if (s === "qa_review") {
    return {
      stroke: "#A855F7",
      edgeClass: "reqly-flow-edge-qa",
      badgeClass: "bg-purple-500/15 text-purple-500 border-purple-500/35",
      dotClass: "bg-purple-500",
      label: "QA / Review",
    };
  }
  if (s === "done") {
    return {
      stroke: "#10B981",
      edgeClass: "",
      badgeClass: "bg-emerald-500/15 text-emerald-500 border-emerald-500/35",
      dotClass: "bg-emerald-500",
      label: "Done",
    };
  }
  return {
    stroke: "#71717A",
    edgeClass: "",
    badgeClass: "bg-zinc-500/10 text-zinc-400 border-zinc-500/25",
    dotClass: "bg-zinc-400",
    label: s === "todo" ? "To Do" : "Backlog",
  };
}

function matchesFilter(filter: FlowFilter, status: string, kind?: string): boolean {
  const s = normalizeFlowStatus(status);
  if (filter === "all") return true;
  if (filter === "active") return s === "in_progress";
  if (filter === "attention") return s === "blocked" || kind === "bug";
  if (filter === "done") return s === "done";
  if (filter === "qa") return s === "qa_review";
  return true;
}

export function ProjectFlowMap({
  projects = [],
  fixedProjectId,
  fixedProjectName,
}: {
  projects?: OverviewProject[];
  fixedProjectId?: string;
  fixedProjectName?: string;
}) {
  const [selectedProjectId, setSelectedProjectId] = useState<string>(
    fixedProjectId ?? projects[0]?.id ?? "",
  );
  const [flowData, setFlowData] = useState<FlowPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<FlowFilter>("all");
  const [isAnimated, setIsAnimated] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [selectedNode, setSelectedNode] = useState<FlowNode | null>(null);
  const [flashIds, setFlashIds] = useState<Set<string>>(() => new Set());
  const [isPanning, setIsPanning] = useState(false);
  const panStateRef = useRef<{
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
  } | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const viewportRef = useRef<HTMLDivElement>(null);

  const triggerNodeFlash = React.useCallback((nodeId: string) => {
    setFlashIds((prev) => {
      const next = new Set(prev);
      next.add(nodeId);
      return next;
    });
    setTimeout(() => {
      setFlashIds((prev) => {
        const next = new Set(prev);
        next.delete(nodeId);
        return next;
      });
    }, 1800);
  }, []);

  useEffect(() => {
    if (fixedProjectId) {
      setSelectedProjectId(fixedProjectId);
      return;
    }
    if (!selectedProjectId && projects[0]?.id) {
      setSelectedProjectId(projects[0].id);
    }
  }, [fixedProjectId, projects, selectedProjectId]);

  useEffect(() => {
    if (
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    ) {
      setIsAnimated(false);
    }
  }, []);

  const fetchFlowData = React.useCallback(
    async (projectId: string, options?: { silent?: boolean; signal?: AbortSignal }) => {
      if (!options?.silent) {
        setLoading(true);
        setError(null);
      }
      try {
        const res = await fetch(
          `/api/overview/flow?projectId=${encodeURIComponent(projectId)}`,
          {
            signal: options?.signal,
            headers: { "x-skip-loader": "1" },
          },
        );
        if (!res.ok) throw new Error(`Failed to load flow (${res.status})`);
        const data = (await res.json()) as FlowPayload;
        setFlowData(data);
        setNowMs(Date.now());
        setError(null);
      } catch (err: unknown) {
        if ((err as { name?: string })?.name === "AbortError") return;
        if (!options?.silent) {
          setError("Could not load project execution flow right now.");
          setFlowData(null);
        }
      } finally {
        if (!options?.silent && !options?.signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    if (!selectedProjectId) return;
    const controller = new AbortController();
    setSelectedNode(null);
    setHoveredId(null);
    setCollapsed(new Set());
    void fetchFlowData(selectedProjectId, { signal: controller.signal });
    return () => controller.abort();
  }, [selectedProjectId, fetchFlowData]);

  // Real-time Socket.IO subscription: silently refresh when stories, tasks, or timers change
  useEffect(() => {
    if (!selectedProjectId) return;
    const socket = getRealtimeSocket();
    let timer: ReturnType<typeof setTimeout> | null = null;

    const joinRoom = () => {
      socket.emit("project:join", { projectId: selectedProjectId });
    };
    const scheduleRefresh = (payload?: {
      projectId?: string;
      storyId?: string;
      taskId?: string;
      epicId?: string;
    }) => {
      if (payload?.projectId && payload.projectId !== selectedProjectId) return;
      if (payload?.taskId) triggerNodeFlash(`t:${payload.taskId}`);
      if (payload?.storyId) triggerNodeFlash(`s:${payload.storyId}`);
      if (payload?.epicId) triggerNodeFlash(`e:${payload.epicId}`);
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        void fetchFlowData(selectedProjectId, { silent: true });
      }, 300);
    };

    if (socket.connected) joinRoom();
    socket.on("connect", joinRoom);
    socket.on("story:created", scheduleRefresh);
    socket.on("story:updated", scheduleRefresh);
    socket.on("story:deleted", scheduleRefresh);
    socket.on("task:updated", scheduleRefresh);
    socket.on("epic:updated", scheduleRefresh);

    return () => {
      if (timer) clearTimeout(timer);
      socket.off("connect", joinRoom);
      socket.off("story:created", scheduleRefresh);
      socket.off("story:updated", scheduleRefresh);
      socket.off("story:deleted", scheduleRefresh);
      socket.off("task:updated", scheduleRefresh);
      socket.off("epic:updated", scheduleRefresh);
      socket.emit("project:leave", { projectId: selectedProjectId });
    };
  }, [selectedProjectId, fetchFlowData, triggerNodeFlash]);

  // Ctrl/Cmd + mouse wheel zoom on canvas
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.08 : -0.08;
      setZoom((z) => Number(Math.max(0.45, Math.min(1.5, z + delta)).toFixed(2)));
    };
    vp.addEventListener("wheel", onWheel, { passive: false });
    return () => vp.removeEventListener("wheel", onWheel);
  }, []);

  const handlePanStart = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest(".reqly-flow-node") || target.closest("button") || target.closest("select")) {
      return;
    }
    const vp = viewportRef.current;
    if (!vp) return;
    setIsPanning(true);
    panStateRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      scrollLeft: vp.scrollLeft,
      scrollTop: vp.scrollTop,
    };
  };

  const handlePanMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!panStateRef.current || !viewportRef.current) return;
    const dx = e.clientX - panStateRef.current.startX;
    const dy = e.clientY - panStateRef.current.startY;
    viewportRef.current.scrollLeft = panStateRef.current.scrollLeft - dx;
    viewportRef.current.scrollTop = panStateRef.current.scrollTop - dy;
  };

  const handlePanEnd = () => {
    if (!panStateRef.current) return;
    panStateRef.current = null;
    setIsPanning(false);
  };

  // Tick every second only when there is at least one active timer
  const hasAnyLiveTimer = useMemo(
    () => Boolean(flowData?.tasks.some((t) => t.hasActiveTimer)),
    [flowData],
  );
  useEffect(() => {
    if (!hasAnyLiveTimer) return;
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [hasAnyLiveTimer]);

  const layout = useMemo(() => {
    if (!flowData) return null;
    const { project, epics, stories, tasks } = flowData;
    const encodedPid = encodeURIComponent(project.id);

    const storiesByEpic = new Map<string, FlowStory[]>();
    const uncategorizedStories: FlowStory[] = [];
    const epicIds = new Set(epics.map((e) => e.id));

    for (const st of stories) {
      if (st.epicId && epicIds.has(st.epicId)) {
        const arr = storiesByEpic.get(st.epicId) ?? [];
        arr.push(st);
        storiesByEpic.set(st.epicId, arr);
      } else {
        uncategorizedStories.push(st);
      }
    }

    const tasksByStory = new Map<string, FlowTask[]>();
    const standaloneTasks: FlowTask[] = [];
    const storyIds = new Set(stories.map((s) => s.id));

    for (const tk of tasks) {
      if (tk.storyId && storyIds.has(tk.storyId)) {
        const arr = tasksByStory.get(tk.storyId) ?? [];
        arr.push(tk);
        tasksByStory.set(tk.storyId, arr);
      } else {
        standaloneTasks.push(tk);
      }
    }

    // Build virtual epic groups so uncategorized stories / standalone tasks stay visible
    const groups: Array<{
      id: string;
      name: string;
      status: string;
      priority?: string;
      stories: FlowStory[];
      standalone?: FlowTask[];
    }> = epics.map((e) => ({
      id: e.id,
      name: e.name,
      status: e.status,
      priority: e.priority,
      stories: storiesByEpic.get(e.id) ?? [],
    }));

    if (uncategorizedStories.length > 0 || standaloneTasks.length > 0) {
      groups.push({
        id: "__uncategorized__",
        name: "Uncategorized / Standalone",
        status: standaloneTasks.some((t) => normalizeFlowStatus(t.status) === "in_progress")
          ? "in_progress"
          : "backlog",
        stories: uncategorizedStories,
        standalone: standaloneTasks,
      });
    }

    const nodes: FlowNode[] = [];
    const edges: FlowEdge[] = [];

    // Greedy weight-balanced split so left & right wings stay visually balanced
    type GroupItem = (typeof groups)[number];
    const groupWeight = (g: GroupItem): number =>
      Math.max(
        1,
        g.stories.reduce((acc, s) => acc + Math.max(1, (tasksByStory.get(s.id) ?? []).length), 0) +
          (g.standalone?.length ?? 0),
      );

    const rightGroups: GroupItem[] = [];
    const leftGroups: GroupItem[] = [];
    let rightWeight = 0;
    let leftWeight = 0;

    if (groups.length === 1) {
      rightGroups.push(groups[0]!);
    } else {
      for (const g of groups) {
        const w = groupWeight(g);
        if (rightWeight <= leftWeight) {
          rightGroups.push(g);
          rightWeight += w;
        } else {
          leftGroups.push(g);
          leftWeight += w;
        }
      }
    }

    const hasLeft = leftGroups.length > 0;
    const wingSpan =
      WING_W.person + WING_GAP + WING_W.task + WING_GAP + WING_W.story + WING_GAP + WING_W.epic;

    const projectX = hasLeft ? wingSpan + CENTER_GAP : 16;
    const rightBase = projectX + PROJECT_SIZE + CENTER_GAP;
    const leftEpicX = projectX - CENTER_GAP - WING_W.epic;
    const leftStoryX = leftEpicX - WING_GAP - WING_W.story;
    const leftTaskX = leftStoryX - WING_GAP - WING_W.task;
    const leftPersonX = leftTaskX - WING_GAP - WING_W.person;

    const rightEpicX = rightBase;
    const rightStoryX = rightEpicX + WING_W.epic + WING_GAP;
    const rightTaskX = rightStoryX + WING_W.story + WING_GAP;
    const rightPersonX = rightTaskX + WING_W.task + WING_GAP;

    const totalWidth = rightPersonX + WING_W.person + 20;

    const epicYs: number[] = [];
    const uniquePeople = new Set<string>();
    const colorByPersonId = new Map<string, string>();
    const getPersonColor = (personId: string): string => {
      if (!colorByPersonId.has(personId)) {
        colorByPersonId.set(personId, PERSON_COLORS[colorByPersonId.size % PERSON_COLORS.length]!);
      }
      return colorByPersonId.get(personId)!;
    };

    const layoutWing = (wingGroups: GroupItem[], side: "left" | "right") => {
      const xs =
        side === "left"
          ? { epic: leftEpicX, story: leftStoryX, task: leftTaskX, person: leftPersonX }
          : { epic: rightEpicX, story: rightStoryX, task: rightTaskX, person: rightPersonX };

      const peopleStats = new Map<
        string,
        {
          assignee: FlowAssignee;
          yList: number[];
          taskCount: number;
          doneCount: number;
          activeCount: number;
          blockedCount: number;
        }
      >();

      let cursorY = 12;

      const placeTask = (task: FlowTask, parentId: string, kind: string) => {
        const y = cursorY;
        cursorY += NODE_H.task + V_GAP;
        const centerY = y + NODE_H.task / 2;
        nodes.push({
          id: `t:${task.id}`,
          type: "task",
          x: xs.task,
          y,
          w: WING_W.task,
          h: NODE_H.task,
          status: task.status,
          kind,
          label: task.title,
          sub: task.priority ? `${task.priority} priority` : "Task",
          code: task.trackingCode ? `#${task.trackingCode}` : null,
          href: `/project/${encodedPid}?taskId=${encodeURIComponent(task.id)}`,
          timerOn: task.hasActiveTimer,
          loggedSeconds: task.totalLoggedSeconds,
          activeTimerStartedAt: task.activeTimerStartedAt,
          assignees: task.assignees,
        });
        edges.push({ from: parentId, to: `t:${task.id}`, status: task.status, kind });

        for (const a of task.assignees) {
          uniquePeople.add(a.id);
          const pid = `p:${side}:${a.id}`;
          const existing = peopleStats.get(pid) ?? {
            assignee: a,
            yList: [],
            taskCount: 0,
            doneCount: 0,
            activeCount: 0,
            blockedCount: 0,
          };
          existing.yList.push(centerY);
          existing.taskCount++;
          const stNorm = normalizeFlowStatus(task.status);
          if (stNorm === "done") existing.doneCount++;
          if (stNorm === "in_progress") existing.activeCount++;
          if (stNorm === "blocked") existing.blockedCount++;
          peopleStats.set(pid, existing);
          edges.push({ from: `t:${task.id}`, to: pid, status: task.status, kind: "assign" });
        }

        return centerY;
      };

      for (const group of wingGroups) {
        const gid = `e:${group.id}`;
        const isGroupCollapsed = collapsed.has(gid);
        const childCount = group.stories.length + (group.standalone?.length ?? 0);
        const groupDoneStories = group.stories.filter(
          (st) => normalizeFlowStatus(st.status) === "done",
        ).length;
        const groupProgress =
          group.stories.length > 0
            ? Math.round((groupDoneStories / group.stories.length) * 100)
            : 0;

        if (isGroupCollapsed || childCount === 0) {
          const y = cursorY;
          cursorY += NODE_H.epic + V_GAP + 14;
          epicYs.push(y + NODE_H.epic / 2);
          nodes.push({
            id: gid,
            type: "epic",
            x: xs.epic,
            y,
            w: WING_W.epic,
            h: NODE_H.epic,
            status: group.status,
            kind: "epic",
            label: group.name,
            sub: isGroupCollapsed ? `${childCount} hidden` : `${childCount} items`,
            href: `/project/${encodedPid}`,
            childCount,
            collapsed: isGroupCollapsed,
            progress: groupProgress,
            priority: group.priority,
          });
          edges.push({ from: `proj:${project.id}`, to: gid, status: group.status, kind: "epic" });
          continue;
        }

        const storyCenters: number[] = [];

        for (const story of group.stories) {
          const sid = `s:${story.id}`;
          const isStoryCollapsed = collapsed.has(sid);
          const storyTasks = tasksByStory.get(story.id) ?? [];
          const isBug = story.storyType === "bug";
          const kind = isBug ? "bug" : "story";

          if (isStoryCollapsed || storyTasks.length === 0) {
            const y = cursorY;
            cursorY += NODE_H.story + V_GAP;
            const cy = y + NODE_H.story / 2;
            storyCenters.push(cy);
            nodes.push({
              id: sid,
              type: "story",
              x: xs.story,
              y,
              w: WING_W.story,
              h: NODE_H.story,
              status: story.status,
              kind,
              label: story.title,
              sub: isStoryCollapsed
                ? `${storyTasks.length} tasks hidden`
                : storyTasks.length === 0
                  ? "No tasks yet"
                  : `${storyTasks.length} task(s)`,
              code: story.trackingCode ? `#${story.trackingCode}` : null,
              href: `/project/${encodedPid}/stories/${encodeURIComponent(story.id)}`,
              childCount: storyTasks.length,
              collapsed: isStoryCollapsed,
            });
            edges.push({ from: gid, to: sid, status: story.status, kind });
            continue;
          }

          const taskCenters = storyTasks.map((tk) => placeTask(tk, sid, isBug ? "bug" : "task"));
          const avgY =
            (taskCenters[0]! + taskCenters[taskCenters.length - 1]!) / 2 - NODE_H.story / 2;
          storyCenters.push(avgY + NODE_H.story / 2);

          const doneInStory = storyTasks.filter(
            (tk) => normalizeFlowStatus(tk.status) === "done",
          ).length;
          nodes.push({
            id: sid,
            type: "story",
            x: xs.story,
            y: avgY,
            w: WING_W.story,
            h: NODE_H.story,
            status: story.status,
            kind,
            label: story.title,
            sub: `${doneInStory}/${storyTasks.length} tasks done`,
            code: story.trackingCode ? `#${story.trackingCode}` : null,
            href: `/project/${encodedPid}/stories/${encodeURIComponent(story.id)}`,
            childCount: storyTasks.length,
            collapsed: false,
            progress: Math.round((doneInStory / storyTasks.length) * 100),
          });
          edges.push({ from: gid, to: sid, status: story.status, kind });
        }

        if (group.standalone && group.standalone.length > 0) {
          const sid = "s:__standalone__";
          const isStoryCollapsed = collapsed.has(sid);
          if (isStoryCollapsed) {
            const y = cursorY;
            cursorY += NODE_H.story + V_GAP;
            storyCenters.push(y + NODE_H.story / 2);
            nodes.push({
              id: sid,
              type: "story",
              x: xs.story,
              y,
              w: WING_W.story,
              h: NODE_H.story,
              status: "backlog",
              kind: "story",
              label: "Standalone Tasks",
              sub: `${group.standalone.length} hidden`,
              href: `/project/${encodedPid}`,
              childCount: group.standalone.length,
              collapsed: true,
            });
            edges.push({ from: gid, to: sid, status: "backlog", kind: "story" });
          } else {
            const taskCenters = group.standalone.map((tk) => placeTask(tk, sid, "task"));
            const avgY =
              (taskCenters[0]! + taskCenters[taskCenters.length - 1]!) / 2 - NODE_H.story / 2;
            storyCenters.push(avgY + NODE_H.story / 2);
            nodes.push({
              id: sid,
              type: "story",
              x: xs.story,
              y: avgY,
              w: WING_W.story,
              h: NODE_H.story,
              status: group.status,
              kind: "story",
              label: "Standalone Tasks",
              sub: `${group.standalone.length} unlinked`,
              href: `/project/${encodedPid}`,
              childCount: group.standalone.length,
              collapsed: false,
            });
            edges.push({ from: gid, to: sid, status: group.status, kind: "story" });
          }
        }

        const avgEpicY =
          (storyCenters[0]! + storyCenters[storyCenters.length - 1]!) / 2 - NODE_H.epic / 2;
        epicYs.push(avgEpicY + NODE_H.epic / 2);
        nodes.push({
          id: gid,
          type: "epic",
          x: xs.epic,
          y: avgEpicY,
          w: WING_W.epic,
          h: NODE_H.epic,
          status: group.status,
          kind: "epic",
          label: group.name,
          sub: `${group.stories.length} ${group.stories.length === 1 ? "story" : "stories"}`,
          href: `/project/${encodedPid}`,
          childCount,
          collapsed: false,
          progress: groupProgress,
          priority: group.priority,
        });
        edges.push({ from: `proj:${project.id}`, to: gid, status: group.status, kind: "epic" });
        cursorY += 14;
      }

      const sortedPeople = [...peopleStats.entries()]
        .map(([pid, info]) => ({
          pid,
          info,
          avgY: info.yList.reduce((a, b) => a + b, 0) / info.yList.length,
        }))
        .sort((a, b) => a.avgY - b.avgY);

      let pCursor = 16;
      for (const { pid, info, avgY } of sortedPeople) {
        const y = Math.max(pCursor, avgY - NODE_H.person / 2);
        const status =
          info.blockedCount > 0 ? "blocked" : info.activeCount > 0 ? "in_progress" : "done";
        nodes.push({
          id: pid,
          type: "person",
          x: xs.person,
          y,
          w: WING_W.person,
          h: NODE_H.person,
          status,
          label: info.assignee.name,
          sub: `${info.taskCount} task${info.taskCount === 1 ? "" : "s"}${
            info.activeCount > 0 ? ` · ${info.activeCount} active` : ""
          }`,
          initials: getInitials(info.assignee.name),
          color: getPersonColor(info.assignee.id),
          taskCount: info.taskCount,
          doneCount: info.doneCount,
          activeCount: info.activeCount,
          blockedCount: info.blockedCount,
        });
        pCursor = y + NODE_H.person + 20;
      }

      return Math.max(cursorY, pCursor);
    };

    const rightHeight = layoutWing(rightGroups, "right");
    const leftHeight = hasLeft ? layoutWing(leftGroups, "left") : 0;

    // Vertically center the shorter wing against the taller wing for crisp symmetry
    const maxHeight = Math.max(rightHeight, leftHeight, 260);
    const shiftWing = (side: "left" | "right", delta: number) => {
      if (delta <= 0) return;
      const wingIds = new Set<string>();
      for (const n of nodes) {
        const isLeft = n.x < projectX;
        if ((side === "left" && isLeft) || (side === "right" && !isLeft)) {
          n.y += delta;
          wingIds.add(n.id);
        }
      }
      if (wingIds.size > 0) {
        for (let i = 0; i < epicYs.length; i++) {
          // Recomputed cleanly below from actual placed epic nodes
        }
      }
    };
    shiftWing("right", (maxHeight - rightHeight) / 2);
    if (hasLeft) shiftWing("left", (maxHeight - leftHeight) / 2);

    const placedEpicYs = nodes
      .filter((n) => n.type === "epic")
      .map((n) => n.y + n.h / 2);

    const totalTasks = tasks.length;
    const doneTasks = tasks.filter((t) => normalizeFlowStatus(t.status) === "done").length;
    const doneStories = stories.filter((s) => normalizeFlowStatus(s.status) === "done").length;
    const progress =
      totalTasks > 0
        ? Math.round((doneTasks / totalTasks) * 100)
        : stories.length > 0
          ? Math.round((doneStories / stories.length) * 100)
          : 0;

    const liveTimers = tasks.filter((t) => t.hasActiveTimer).length;
    const bugOrBlocked =
      stories.filter((s) => s.storyType === "bug" || normalizeFlowStatus(s.status) === "blocked")
        .length + tasks.filter((t) => normalizeFlowStatus(t.status) === "blocked").length;

    const minY = placedEpicYs.length ? Math.min(...placedEpicYs) : maxHeight / 2;
    const maxY = placedEpicYs.length ? Math.max(...placedEpicYs) : maxHeight / 2;
    const projY = Math.max(12, (minY + maxY) / 2 - PROJECT_SIZE / 2);

    nodes.unshift({
      id: `proj:${project.id}`,
      type: "project",
      x: projectX,
      y: projY,
      w: PROJECT_SIZE,
      h: PROJECT_SIZE,
      status: liveTimers > 0 ? "in_progress" : project.status,
      label: project.name,
      sub: `${epics.length} modules · ${totalTasks} tasks`,
      href: `/project/${encodedPid}`,
      progress,
    });

    const parentsMap = new Map<string, string[]>();
    const childrenMap = new Map<string, string[]>();
    for (const e of edges) {
      const c = childrenMap.get(e.from) ?? [];
      c.push(e.to);
      childrenMap.set(e.from, c);
      const p = parentsMap.get(e.to) ?? [];
      p.push(e.from);
      parentsMap.set(e.to, p);
    }

    const stageHeaders: Array<{ label: string; x: number; w: number }> = [
      ...(hasLeft
        ? [
            { label: "People", x: leftPersonX, w: WING_W.person },
            { label: "Tasks", x: leftTaskX, w: WING_W.task },
            { label: "Stories", x: leftStoryX, w: WING_W.story },
            { label: "Modules", x: leftEpicX, w: WING_W.epic },
          ]
        : []),
      { label: "Project Hub", x: projectX, w: PROJECT_SIZE },
      { label: "Modules", x: rightEpicX, w: WING_W.epic },
      { label: "Stories", x: rightStoryX, w: WING_W.story },
      { label: "Tasks", x: rightTaskX, w: WING_W.task },
      { label: "People", x: rightPersonX, w: WING_W.person },
    ];

    return {
      nodes,
      edges,
      nodeMap: new Map(nodes.map((n) => [n.id, n])),
      parentsMap,
      childrenMap,
      stageHeaders,
      width: totalWidth,
      height: Math.max(maxHeight, projY + PROJECT_SIZE + 16) + 20,
      stats: {
        epics: epics.length,
        stories: stories.length,
        doneTasks,
        totalTasks,
        liveTimers,
        bugOrBlocked,
        people: uniquePeople.size,
      },
    };
  }, [flowData, collapsed]);

  const getConnectedSet = (id: string): Set<string> => {
    const out = new Set<string>([id]);
    if (!layout) return out;
    const up = [id];
    while (up.length) {
      const cur = up.pop()!;
      for (const p of layout.parentsMap.get(cur) ?? []) {
        if (!out.has(p)) {
          out.add(p);
          up.push(p);
        }
      }
    }
    const down = [id];
    while (down.length) {
      const cur = down.pop()!;
      for (const c of layout.childrenMap.get(cur) ?? []) {
        if (!out.has(c)) {
          out.add(c);
          down.push(c);
        }
      }
    }
    return out;
  };

  const activeHighlightSet = useMemo(() => {
    if (!layout) return null;
    if (hoveredId) return getConnectedSet(hoveredId);
    if (filter === "all") return null;
    const set = new Set<string>();
    for (const n of layout.nodes) {
      if (matchesFilter(filter, n.status, n.kind)) {
        for (const cid of getConnectedSet(n.id)) set.add(cid);
      }
    }
    return set;
  }, [layout, hoveredId, filter]);

  const handleFit = () => {
    if (!layout || !viewportRef.current) return;
    const availW = Math.max(320, viewportRef.current.clientWidth - 48);
    // Reserve breathing room for the bottom floating dock when fitting vertically
    const availH = Math.max(320, viewportRef.current.clientHeight - 110);
    const scaleW = availW / layout.width;
    const scaleH = availH / (layout.height + 36);
    setZoom(Number(Math.max(0.45, Math.min(1, scaleW, scaleH)).toFixed(2)));
  };

  useEffect(() => {
    if (layout) handleFit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout?.width, layout?.height, selectedProjectId]);

  const toggleCollapse = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  if (!fixedProjectId && projects.length === 0) {
    return (
      <div className="reqly-flow-shell border-t border-[#26211D] bg-[#12100E] p-12 text-center">
        <GitBranch size={28} className="mx-auto mb-3 text-orange-400" />
        <p className="text-sm font-semibold text-stone-100">No projects yet</p>
        <p className="mt-1 text-xs text-stone-400">
          Create your first project to visualize its live execution flow.
        </p>
      </div>
    );
  }

  return (
    <div
      className={`reqly-flow-shell relative flex w-full flex-col overflow-hidden bg-[#0B0907] ${
        fixedProjectId ? "min-h-[calc(100vh-140px)]" : "min-h-screen"
      }`}
    >
      {/* Control Toolbar (full-bleed edge-to-edge) */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#26211D] bg-[#0F0C0A]/90 px-4 sm:px-8 py-2.5 backdrop-blur-md">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <div className="inline-flex items-center gap-2">
            <FolderKanban size={15} className="text-orange-400 shrink-0" />
            {fixedProjectId ? (
              <span className="text-xs font-semibold text-stone-100 truncate max-w-[220px]">
                {fixedProjectName ?? flowData?.project.name ?? "Project Flow"}
              </span>
            ) : (
              <select
                value={selectedProjectId}
                onChange={(e) => setSelectedProjectId(e.target.value)}
                aria-label="Select project for flow map"
                className="h-8 rounded-lg border border-[#2E2722] bg-[#0B0907] px-2.5 text-xs font-semibold text-stone-100 focus:border-[#F97316] focus:outline-none cursor-pointer"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <button
            type="button"
            onClick={() => setIsAnimated((prev) => !prev)}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#2E2722] bg-[#0B0907] px-2.5 text-xs font-medium text-stone-200 hover:border-[#F97316]/60 transition cursor-pointer"
          >
            {isAnimated ? (
              <>
                <span className="h-2 w-2 rounded-full bg-emerald-500 reqly-flow-beacon" />
                <span>Live</span>
                <Pause size={11} className="text-stone-400" />
              </>
            ) : (
              <>
                <span className="h-2 w-2 rounded-full bg-zinc-500" />
                <span>Paused</span>
                <Play size={11} className="text-stone-400" />
              </>
            )}
          </button>

          {layout && (
            <div className="hidden xl:flex items-center gap-3 text-xs text-stone-400 pl-1">
              <span>{layout.stats.epics} modules</span>
              <span>{layout.stats.stories} stories</span>
              <span>
                {layout.stats.doneTasks}/{layout.stats.totalTasks} tasks done
              </span>
              {layout.stats.liveTimers > 0 && (
                <span className="inline-flex items-center gap-1 font-semibold text-orange-400">
                  <span className="h-1.5 w-1.5 rounded-full bg-orange-400 reqly-flow-beacon" />
                  {layout.stats.liveTimers} live
                </span>
              )}
              {layout.stats.bugOrBlocked > 0 && (
                <span className="font-semibold text-rose-400">
                  {layout.stats.bugOrBlocked} bug/blocked
                </span>
              )}
            </div>
          )}
        </div>

        {/* Zoom Controls */}
        <div className="inline-flex items-center overflow-hidden rounded-lg border border-[#2E2722] bg-[#0B0907] text-xs">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.1).toFixed(2))))}
            aria-label="Zoom out"
            className="grid h-8 w-8 place-items-center text-stone-400 hover:bg-[#1A1614] hover:text-stone-100 cursor-pointer"
          >
            <Minus size={13} />
          </button>
          <span className="grid h-8 min-w-[46px] place-items-center border-x border-[#2E2722] font-mono text-[11px] tabular-nums text-stone-300">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.4, Number((z + 0.1).toFixed(2))))}
            aria-label="Zoom in"
            className="grid h-8 w-8 place-items-center text-stone-400 hover:bg-[#1A1614] hover:text-stone-100 cursor-pointer"
          >
            <Plus size={13} />
          </button>
          <button
            type="button"
            onClick={handleFit}
            className="h-8 border-l border-[#2E2722] px-2.5 text-stone-400 hover:bg-[#1A1614] hover:text-stone-100 cursor-pointer"
          >
            Fit
          </button>
        </div>
      </div>

      {/* Filter & Legend Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#26211D] bg-[#0F0C0A]/75 px-4 sm:px-8 py-2 text-xs">
        <div className="flex items-center gap-1.5 overflow-x-auto whitespace-nowrap">
          {(
            [
              { id: "all", label: "All Threads" },
              { id: "active", label: "Active Now" },
              { id: "attention", label: "Blocked & Bugs" },
              { id: "qa", label: "QA / Review" },
              { id: "done", label: "Completed" },
            ] as Array<{ id: FlowFilter; label: string }>
          ).map((pill) => {
            const active = filter === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => setFilter(pill.id)}
                className={`rounded-full border px-2.5 py-1 font-medium transition cursor-pointer ${
                  active
                    ? "border-[#F97316]/55 bg-[#F97316]/15 text-[#F97316]"
                    : "border-[#2A231E] text-stone-400 hover:text-stone-200"
                }`}
              >
                {pill.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-stone-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-3.5 rounded-full bg-[#F97316]" />
            Active
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-3.5 rounded-full bg-purple-500" />
            QA
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-3.5 rounded-full bg-rose-500" />
            Blocked / Bug
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-3.5 rounded-full bg-emerald-500" />
            Done
          </span>
        </div>
      </div>

      {/* Canvas Viewport — full-bleed edge-to-edge with drag-to-pan & Ctrl/Cmd+wheel zoom */}
      <div
        ref={viewportRef}
        onMouseDown={handlePanStart}
        onMouseMove={handlePanMove}
        onMouseUp={handlePanEnd}
        onMouseLeave={handlePanEnd}
        className={`reqly-flow-canvas-bg relative flex-1 min-h-[calc(100vh-195px)] w-full overflow-auto px-4 sm:px-8 pt-5 pb-28 select-none ${
          isPanning ? "cursor-grabbing" : "cursor-grab"
        } ${isAnimated ? "" : "reqly-flow-paused"}`}
      >
        {loading && (
          <div className="flex min-h-[380px] flex-col items-center justify-center gap-2 text-xs text-stone-400">
            <Loader2 size={20} className="animate-spin text-orange-400" />
            <span>Mapping live project execution threads...</span>
          </div>
        )}

        {!loading && error && (
          <div className="flex min-h-[320px] items-center justify-center text-sm text-rose-400">
            {error}
          </div>
        )}

        {!loading && !error && layout && (
          <div
            className="origin-top-left transition-transform duration-200"
            style={{ transform: `scale(${zoom})`, width: layout.width }}
          >
            {/* Stage Headers (mirrored around center Project Hub) */}
            <div className="relative mb-3 h-6" style={{ width: layout.width }}>
              {layout.stageHeaders.map((st, idx) => (
                <div
                  key={`${st.label}-${idx}`}
                  className="absolute top-0 flex items-center justify-center px-1"
                  style={{ left: st.x, width: st.w }}
                >
                  <span
                    className={`text-[11px] font-semibold uppercase tracking-wider ${
                      st.label === "Project Hub" ? "text-orange-400" : "text-stone-400"
                    }`}
                  >
                    {st.label}
                  </span>
                </div>
              ))}
            </div>

            {/* Tree Root */}
            <div className="relative" style={{ width: layout.width, height: layout.height }}>
              <svg
                width={layout.width}
                height={layout.height}
                viewBox={`0 0 ${layout.width} ${layout.height}`}
                className="pointer-events-none absolute inset-0 overflow-visible"
              >
                {layout.edges.map((edge, idx) => {
                  const a = layout.nodeMap.get(edge.from);
                  const b = layout.nodeMap.get(edge.to);
                  if (!a || !b) return null;
                  const goingRight = b.x >= a.x;
                  const x1 = goingRight ? a.x + a.w : a.x;
                  const y1 = a.y + a.h / 2;
                  const x2 = goingRight ? b.x : b.x + b.w;
                  const y2 = b.y + b.h / 2;
                  const dx = Math.max(36, Math.abs(x2 - x1) * 0.5);
                  const d = goingRight
                    ? `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`
                    : `M ${x1} ${y1} C ${x1 - dx} ${y1}, ${x2 + dx} ${y2}, ${x2} ${y2}`;
                  const meta = getStatusMeta(edge.status, edge.kind);
                  const pathId = `reqly-flow-edge-${idx}`;
                  const dimmed =
                    activeHighlightSet !== null &&
                    !(activeHighlightSet.has(edge.from) && activeHighlightSet.has(edge.to));
                  const norm = normalizeFlowStatus(edge.status);
                  const showParticle =
                    norm === "in_progress" || norm === "blocked" || norm === "qa_review";
                  const dur =
                    norm === "blocked" ? "1.8s" : norm === "qa_review" ? "3.2s" : "2.4s";

                  return (
                    <g
                      key={pathId}
                      className={`reqly-flow-edge ${dimmed ? "reqly-flow-dimmed" : ""}`}
                    >
                      <path
                        id={pathId}
                        d={d}
                        fill="none"
                        stroke={meta.stroke}
                        strokeOpacity={0.24}
                        strokeWidth={2.5}
                        strokeLinecap="round"
                      />
                      <path
                        d={d}
                        fill="none"
                        stroke={meta.stroke}
                        strokeOpacity={0.88}
                        strokeWidth={2}
                        strokeLinecap="round"
                        className={meta.edgeClass}
                      />
                      {showParticle && (
                        <circle r={3.5} fill={meta.stroke} className="reqly-flow-particle">
                          <animateMotion
                            dur={dur}
                            repeatCount="indefinite"
                            begin={`${(idx % 5) * 0.35}s`}
                          >
                            <mpath href={`#${pathId}`} />
                          </animateMotion>
                        </circle>
                      )}
                    </g>
                  );
                })}
              </svg>

              {/* Node Cards */}
              {layout.nodes.map((node, idx) => {
                const dimmed = activeHighlightSet !== null && !activeHighlightSet.has(node.id);
                const highlighted = hoveredId === node.id;
                const isFlashing = flashIds.has(node.id);
                const meta = getStatusMeta(node.status, node.kind);
                const flashClass = isFlashing ? "reqly-flow-flash" : "";
                const priorityStripe =
                  node.priority === "high" || node.priority === "urgent"
                    ? "bg-rose-500"
                    : node.priority === "low"
                      ? "bg-slate-400"
                      : node.priority === "medium"
                        ? "bg-amber-400"
                        : "";
                const posStyle: React.CSSProperties = {
                  left: node.x,
                  top: node.y,
                  width: node.w,
                  height: node.h,
                  animationDelay: `${Math.min(idx * 20, 260)}ms`,
                };

                const commonEvents = {
                  onMouseEnter: () => setHoveredId(node.id),
                  onMouseLeave: () => setHoveredId(null),
                  onClick: () => setSelectedNode(node),
                };

                if (node.type === "project") {
                  const pct = Math.max(0, Math.min(100, node.progress ?? 0));
                  const r = PROJECT_SIZE / 2 - 6;
                  const circ = 2 * Math.PI * r;
                  const dash = (pct / 100) * circ;
                  return (
                    <div
                      key={node.id}
                      style={posStyle}
                      {...commonEvents}
                      className={`reqly-flow-node reqly-flow-node-project absolute flex cursor-pointer flex-col items-center justify-center rounded-full bg-[#161311] p-5 text-center shadow-[0_12px_36px_rgba(249,115,22,0.22)] ${
                        dimmed ? "reqly-flow-dimmed" : ""
                      } ${highlighted ? "reqly-flow-highlighted" : ""} ${flashClass}`}
                    >
                      {/* Circular SVG Progress Ring */}
                      <svg
                        width={PROJECT_SIZE}
                        height={PROJECT_SIZE}
                        viewBox={`0 0 ${PROJECT_SIZE} ${PROJECT_SIZE}`}
                        className="pointer-events-none absolute inset-0 -rotate-90"
                      >
                        <circle
                          cx={PROJECT_SIZE / 2}
                          cy={PROJECT_SIZE / 2}
                          r={r}
                          fill="none"
                          stroke="rgba(249,115,22,0.2)"
                          strokeWidth={4}
                        />
                        {pct > 0 && (
                          <circle
                            cx={PROJECT_SIZE / 2}
                            cy={PROJECT_SIZE / 2}
                            r={r}
                            fill="none"
                            stroke="#F97316"
                            strokeWidth={4}
                            strokeDasharray={`${dash} ${circ}`}
                            strokeLinecap="round"
                          />
                        )}
                      </svg>
                      <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-orange-400">
                        <span className="h-1.5 w-1.5 rounded-full bg-orange-400 reqly-flow-beacon" />
                        Project
                      </span>
                      <div className="mt-1 line-clamp-2 text-sm font-bold leading-tight text-stone-100">
                        {node.label}
                      </div>
                      <div className="mt-1 font-mono text-base font-bold text-orange-400 tabular-nums">
                        {pct}%
                      </div>
                      <div className="mt-0.5 text-[10px] text-stone-400">{node.sub}</div>
                    </div>
                  );
                }

                if (node.type === "epic") {
                  return (
                    <div
                      key={node.id}
                      style={posStyle}
                      {...commonEvents}
                      className={`reqly-flow-node absolute flex cursor-pointer flex-col justify-between overflow-hidden rounded-xl border border-[#2C2520] bg-[#161311] p-3 shadow-sm ${
                        dimmed ? "reqly-flow-dimmed" : ""
                      } ${highlighted ? "reqly-flow-highlighted" : ""} ${flashClass}`}
                    >
                      {priorityStripe && (
                        <span
                          aria-hidden="true"
                          className={`absolute inset-y-2 left-0 w-[3px] rounded-r-full ${priorityStripe}`}
                        />
                      )}
                      <div className="flex items-center justify-between gap-2 pl-1">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${meta.badgeClass}`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
                          {meta.label}
                        </span>
                        {(node.childCount ?? 0) > 0 && (
                          <button
                            type="button"
                            onClick={(e) => toggleCollapse(e, node.id)}
                            aria-label={node.collapsed ? "Expand module" : "Collapse module"}
                            className="grid h-5 w-5 place-items-center rounded-md border border-[#322A24] bg-[#0E0C0A] text-xs text-stone-300 hover:border-orange-500/60 hover:text-orange-400 cursor-pointer"
                          >
                            {node.collapsed ? "+" : "−"}
                          </button>
                        )}
                      </div>
                      <div className="min-w-0 pl-1">
                        <div className="truncate text-xs font-semibold text-stone-100">
                          {node.label}
                        </div>
                        <div className="flex items-center justify-between gap-2 text-[11px] text-stone-400">
                          <span className="truncate">{node.sub}</span>
                          {typeof node.progress === "number" && (
                            <span className="font-mono text-[10px] text-stone-400 tabular-nums">
                              {node.progress}%
                            </span>
                          )}
                        </div>
                      </div>
                      {typeof node.progress === "number" && (
                        <span
                          aria-hidden="true"
                          className="absolute inset-x-0 bottom-0 h-[2.5px] bg-white/[0.06]"
                        >
                          <span
                            className="block h-full transition-all duration-300"
                            style={{
                              width: `${node.progress}%`,
                              backgroundColor: node.progress === 100 ? "#10B981" : "#F97316",
                            }}
                          />
                        </span>
                      )}
                    </div>
                  );
                }

                if (node.type === "story") {
                  const isBug = node.kind === "bug";
                  return (
                    <div
                      key={node.id}
                      style={posStyle}
                      {...commonEvents}
                      className={`reqly-flow-node absolute flex cursor-pointer flex-col justify-between overflow-hidden rounded-xl border px-3 py-2.5 shadow-sm ${
                        isBug
                          ? "reqly-flow-node-bug border-rose-500/45 bg-[#1B1212]"
                          : "border-[#2C2520] bg-[#161311]"
                      } ${dimmed ? "reqly-flow-dimmed" : ""} ${
                        highlighted ? "reqly-flow-highlighted" : ""
                      } ${flashClass}`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span
                          className={`inline-flex items-center gap-1 font-mono text-[10px] font-semibold ${
                            isBug ? "text-rose-400" : "text-stone-400"
                          }`}
                        >
                          {isBug ? <Bug size={11} /> : <Layers size={11} />}
                          {isBug ? "BUG" : "STORY"} {node.code ?? ""}
                        </span>
                        {(node.childCount ?? 0) > 0 && (
                          <button
                            type="button"
                            onClick={(e) => toggleCollapse(e, node.id)}
                            aria-label={node.collapsed ? "Expand story" : "Collapse story"}
                            className="grid h-5 w-5 place-items-center rounded border border-[#322A24] bg-[#0E0C0A] text-xs text-stone-300 hover:border-orange-500/60 hover:text-orange-400 cursor-pointer"
                          >
                            {node.collapsed ? "+" : "−"}
                          </button>
                        )}
                      </div>
                      <div className="truncate text-xs font-semibold text-stone-100">
                        {node.label}
                      </div>
                      <div className="truncate text-[11px] text-stone-400">{node.sub}</div>
                      {typeof node.progress === "number" && (
                        <span
                          aria-hidden="true"
                          className="absolute inset-x-0 bottom-0 h-[2px] bg-white/[0.06]"
                        >
                          <span
                            className="block h-full transition-all duration-300"
                            style={{
                              width: `${node.progress}%`,
                              backgroundColor: isBug
                                ? "#F43F5E"
                                : node.progress === 100
                                  ? "#10B981"
                                  : "#F97316",
                            }}
                          />
                        </span>
                      )}
                    </div>
                  );
                }

                if (node.type === "task") {
                  const liveExtra =
                    node.timerOn && node.activeTimerStartedAt
                      ? Math.max(
                          0,
                          Math.floor((nowMs - Date.parse(node.activeTimerStartedAt)) / 1000),
                        )
                      : 0;
                  const elapsed = (node.loggedSeconds ?? 0) + liveExtra;

                  return (
                    <div
                      key={node.id}
                      style={posStyle}
                      {...commonEvents}
                      className={`reqly-flow-node absolute flex cursor-pointer flex-col justify-between rounded-xl border bg-[#161311] px-3 py-2 shadow-sm ${
                        node.timerOn
                          ? "border-[#F97316]/70 shadow-[0_0_0_1px_rgba(249,115,22,0.2)]"
                          : "border-[#2C2520]"
                      } ${dimmed ? "reqly-flow-dimmed" : ""} ${
                        highlighted ? "reqly-flow-highlighted" : ""
                      } ${flashClass}`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="font-mono text-[10px] text-stone-400">
                          {node.code ?? "TASK"}
                        </span>
                        {node.timerOn ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#F97316]/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-orange-400">
                            <span className="h-1.5 w-1.5 rounded-full bg-orange-400 reqly-flow-beacon" />
                            {formatHms(elapsed)}
                          </span>
                        ) : elapsed > 0 ? (
                          <span className="inline-flex items-center gap-1 font-mono text-[10px] tabular-nums text-stone-400">
                            <Clock size={10} />
                            {formatHms(elapsed)}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[10px] font-medium text-stone-400">
                            <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
                            {meta.label}
                          </span>
                        )}
                      </div>
                      <div className="truncate text-xs font-semibold text-stone-100">
                        {node.label}
                      </div>
                    </div>
                  );
                }

                // Person node with SVG workload progress ring
                const totalP = Math.max(1, node.taskCount ?? 0);
                const r = 20;
                const circ = 2 * Math.PI * r;
                const doneLen = ((node.doneCount ?? 0) / totalP) * circ;
                const activeLen = ((node.activeCount ?? 0) / totalP) * circ;
                const blockedLen = ((node.blockedCount ?? 0) / totalP) * circ;

                return (
                  <div
                    key={node.id}
                    style={posStyle}
                    {...commonEvents}
                    className={`reqly-flow-node absolute flex cursor-pointer items-center gap-2.5 rounded-full border border-[#2C2520] bg-[#161311] py-1.5 pl-1.5 pr-3 shadow-sm ${
                      dimmed ? "reqly-flow-dimmed" : ""
                    } ${highlighted ? "reqly-flow-highlighted" : ""} ${flashClass}`}
                  >
                    <div className="relative grid h-11 w-11 shrink-0 place-items-center">
                      <svg width={44} height={44} viewBox="0 0 44 44" className="absolute inset-0 -rotate-90">
                        <circle
                          cx={22}
                          cy={22}
                          r={r}
                          fill="none"
                          stroke="rgba(161,161,170,0.22)"
                          strokeWidth={2.5}
                        />
                        {doneLen > 0 && (
                          <circle
                            cx={22}
                            cy={22}
                            r={r}
                            fill="none"
                            stroke="#10B981"
                            strokeWidth={2.5}
                            strokeDasharray={`${doneLen} ${circ}`}
                            strokeDashoffset={0}
                            strokeLinecap="round"
                          />
                        )}
                        {activeLen > 0 && (
                          <circle
                            cx={22}
                            cy={22}
                            r={r}
                            fill="none"
                            stroke="#F97316"
                            strokeWidth={2.5}
                            strokeDasharray={`${activeLen} ${circ}`}
                            strokeDashoffset={-doneLen}
                            strokeLinecap="round"
                          />
                        )}
                        {blockedLen > 0 && (
                          <circle
                            cx={22}
                            cy={22}
                            r={r}
                            fill="none"
                            stroke="#F43F5E"
                            strokeWidth={2.5}
                            strokeDasharray={`${blockedLen} ${circ}`}
                            strokeDashoffset={-(doneLen + activeLen)}
                            strokeLinecap="round"
                          />
                        )}
                      </svg>
                      <div
                        className="relative grid h-8 w-8 place-items-center rounded-full text-[11px] font-bold text-white shadow-sm"
                        style={{ backgroundColor: node.color ?? "#F97316" }}
                      >
                        {node.initials}
                      </div>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-semibold text-stone-100">
                        {node.label}
                      </div>
                      <div className="truncate text-[11px] text-stone-400">{node.sub}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Node Inspector Drawer */}
      {selectedNode && (
        <aside className="reqly-flow-inspector absolute inset-y-0 right-0 z-20 flex w-full max-w-xs flex-col border-l border-[#2C2520] bg-[#12100E] shadow-2xl">
          <div className="flex items-center justify-between gap-2 border-b border-[#26211D] px-4 py-3">
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-wider text-orange-400">
                {selectedNode.type === "epic"
                  ? "Module / Epic"
                  : selectedNode.kind === "bug"
                    ? "Bug Story"
                    : selectedNode.type}
              </div>
              <h3 className="truncate text-sm font-semibold text-stone-100">
                {selectedNode.label}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setSelectedNode(null)}
              aria-label="Close inspector"
              className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-[#2E2722] text-stone-400 hover:text-stone-100 cursor-pointer"
            >
              <X size={14} />
            </button>
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto p-4 text-xs">
            <div className="flex items-center justify-between rounded-xl border border-[#26211D] bg-[#0B0907] px-3 py-2.5">
              <span className="text-stone-400">Status</span>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-semibold ${
                  getStatusMeta(selectedNode.status, selectedNode.kind).badgeClass
                }`}
              >
                <CheckCircle2 size={11} />
                {getStatusMeta(selectedNode.status, selectedNode.kind).label}
              </span>
            </div>

            {selectedNode.code && (
              <div className="flex items-center justify-between rounded-xl border border-[#26211D] px-3 py-2.5">
                <span className="text-stone-400">Tracking Code</span>
                <span className="font-mono font-semibold text-stone-100">{selectedNode.code}</span>
              </div>
            )}

            <div className="flex items-center justify-between rounded-xl border border-[#26211D] px-3 py-2.5">
              <span className="text-stone-400">Summary</span>
              <span className="font-medium text-stone-100">{selectedNode.sub}</span>
            </div>

            {selectedNode.type === "task" && (
              <div className="flex items-center justify-between rounded-xl border border-[#26211D] px-3 py-2.5">
                <span className="text-stone-400">Assigned To</span>
                <span className="truncate font-medium text-stone-100">
                  {selectedNode.assignees?.map((a) => a.name).join(", ") || "Unassigned"}
                </span>
              </div>
            )}
          </div>

          {selectedNode.href && (
            <div className="border-t border-[#26211D] p-3">
              <Link
                href={selectedNode.href}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#F97316] px-3 py-2 text-xs font-semibold text-white hover:bg-[#EA580C] transition"
              >
                <span>Open in Workspace</span>
                <ArrowRight size={13} />
              </Link>
            </div>
          )}
        </aside>
      )}
    </div>
  );
}
