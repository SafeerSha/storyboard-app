"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { DevStickerAvatar } from "@/components/ui/DevStickerAvatar";
import { SearchableSelect } from "@/components/ui/SearchableSelect";
import {
  ArrowRight,
  Bug,
  Check,
  CheckCircle2,
  ChevronsDownUp,
  ChevronsUpDown,
  Clock,
  Copy,
  Download,
  FolderKanban,
  GitBranch,
  Layers,
  Loader2,
  Minus,
  Pause,
  Pin,
  Play,
  Plus,
  Search,
  Square,
  X,
} from "lucide-react";
import type { OverviewProject } from "./OverviewWorkspace";
import { getRealtimeSocket } from "@/lib/realtime";
import {
  buildFlowMapSvg,
  downloadFlowPng,
  downloadFlowSvg,
} from "./flowMapExport";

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
  sourceTaskId?: string | null;
  assignees?: FlowAssignee[];
}

interface FlowAssignee {
  id: string;
  name: string;
  avatarSticker?: number | null;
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
  updatedAt?: string | null;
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
  avatarSticker?: number | null;
  color?: string;
  taskCount?: number;
  doneCount?: number;
  activeCount?: number;
  blockedCount?: number;
  assignees?: FlowAssignee[];
  entityId?: string;
  sourceTaskId?: string | null;
  raisedBugIds?: string[];
  isStale?: boolean;
  isLongTimer?: boolean;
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
const STALE_TASK_MS = 3 * 24 * 60 * 60 * 1000;
const LONG_TIMER_SECONDS = 6 * 60 * 60;

interface LiveActivityEvent {
  id: string;
  message: string;
  nodeId: string;
  tone: "info" | "active" | "bug" | "done";
}

function computeEdgePath(edge: FlowEdge, a: FlowNode, b: FlowNode): string {
  const isBugLink = edge.kind === "bug_link";
  const goingRight = b.x >= a.x;
  const x1 = goingRight ? a.x + a.w : a.x;
  const y1 = a.y + a.h / 2;
  const x2 = goingRight ? b.x : b.x + b.w;
  const y2 = b.y + b.h / 2;
  const dx = isBugLink
    ? Math.max(48, Math.abs(x2 - x1) * 0.45)
    : Math.max(38, Math.abs(x2 - x1) * 0.5);
  return goingRight
    ? `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`
    : `M ${x1} ${y1} C ${x1 - dx} ${y1}, ${x2 + dx} ${y2}, ${x2} ${y2}`;
}

function diffFlowActivity(prev: FlowPayload, next: FlowPayload): LiveActivityEvent | null {
  const prevTasks = new Map(prev.tasks.map((t) => [t.id, t]));
  const prevStories = new Map(prev.stories.map((s) => [s.id, s]));

  for (const t of next.tasks) {
    const old = prevTasks.get(t.id);
    const code = t.trackingCode ? `#${t.trackingCode}` : t.title.slice(0, 22);
    if (!old) {
      return {
        id: `nt-${t.id}-${Date.now()}`,
        message: `New task ${code}: ${t.title}`,
        nodeId: `t:${t.id}`,
        tone: "info",
      };
    }
    if (!old.hasActiveTimer && t.hasActiveTimer) {
      return {
        id: `ts-${t.id}-${Date.now()}`,
        message: `Timer started on ${code}`,
        nodeId: `t:${t.id}`,
        tone: "active",
      };
    }
    if (old.hasActiveTimer && !t.hasActiveTimer) {
      return {
        id: `te-${t.id}-${Date.now()}`,
        message: `Timer stopped on ${code}`,
        nodeId: `t:${t.id}`,
        tone: "info",
      };
    }
    if (normalizeFlowStatus(old.status) !== normalizeFlowStatus(t.status)) {
      const nextLabel = getStatusMeta(t.status).label;
      return {
        id: `st-${t.id}-${Date.now()}`,
        message: `${code} → ${nextLabel}`,
        nodeId: `t:${t.id}`,
        tone: normalizeFlowStatus(t.status) === "done" ? "done" : "active",
      };
    }
  }

  for (const s of next.stories) {
    const old = prevStories.get(s.id);
    const code = s.trackingCode ? `#${s.trackingCode}` : s.title.slice(0, 22);
    if (!old) {
      const isBug = s.storyType === "bug";
      return {
        id: `ns-${s.id}-${Date.now()}`,
        message: `${isBug ? "New bug" : "New story"} ${code}: ${s.title}`,
        nodeId: `s:${s.id}`,
        tone: isBug ? "bug" : "info",
      };
    }
    if (normalizeFlowStatus(old.status) !== normalizeFlowStatus(s.status)) {
      return {
        id: `ss-${s.id}-${Date.now()}`,
        message: `${code} → ${getStatusMeta(s.status, s.storyType === "bug" ? "bug" : undefined).label}`,
        nodeId: `s:${s.id}`,
        tone: normalizeFlowStatus(s.status) === "done" ? "done" : "active",
      };
    }
  }

  return null;
}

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
  if (s === "not_a_bug" || s === "not a bug") return "not_a_bug";
  if (s === "done" || s === "completed" || s === "approved") return "done";
  if (s === "qa_review" || s === "qa" || s === "review" || s === "in_review") return "qa_review";
  if (s === "blocked" || s === "changes_requested") return "blocked";
  if (s === "in_progress" || s === "in_development" || s === "active") return "in_progress";
  if (s === "todo") return "todo";
  return "backlog";
}

function getStatusMeta(status: string, kind?: string) {
  const s = normalizeFlowStatus(status);
  if (s === "not_a_bug") {
    return {
      stroke: "#71717A",
      edgeClass: "",
      badgeClass: "bg-zinc-500/15 text-zinc-300 border-zinc-500/35",
      dotClass: "bg-zinc-400",
      label: "Not a Bug",
    };
  }
  if (kind === "bug" || s === "blocked") {
    return {
      stroke: "#F43F5E",
      edgeClass: "",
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
  if (filter === "attention") {
    return s !== "not_a_bug" && s !== "done" && (s === "blocked" || kind === "bug");
  }
  if (filter === "done") return s === "done" || s === "not_a_bug";
  if (filter === "qa") return s === "qa_review";
  return true;
}

const FLOW_PROJECT_ORDER_KEY = "reqly:flow-map-project-order";

function readSavedProjectOrder(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(FLOW_PROJECT_ORDER_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return Array.from(
      new Set(parsed.filter((id): id is string => typeof id === "string" && id.length > 0)),
    );
  } catch {
    return [];
  }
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
  const [projectOrder, setProjectOrder] = useState<string[]>(() => readSavedProjectOrder());
  const orderedProjects = useMemo(() => {
    if (projectOrder.length === 0) return projects;
    const rank = new Map(projectOrder.map((id, idx) => [id, idx]));
    return [...projects].sort((a, b) => {
      const ra = rank.get(a.id);
      const rb = rank.get(b.id);
      if (ra !== undefined && rb !== undefined) return ra - rb;
      if (ra !== undefined) return -1;
      if (rb !== undefined) return 1;
      return 0;
    });
  }, [projects, projectOrder]);

  const handleReorderProjects = React.useCallback((orderedIds: string[]) => {
    const deduped = Array.from(new Set(orderedIds.filter(Boolean)));
    setProjectOrder(deduped);
    try {
      window.localStorage.setItem(FLOW_PROJECT_ORDER_KEY, JSON.stringify(deduped));
    } catch {
      // Ignore storage quota or private-mode errors
    }
  }, []);

  const [selectedProjectId, setSelectedProjectId] = useState<string>(
    fixedProjectId ?? orderedProjects[0]?.id ?? "",
  );
  const [flowData, setFlowData] = useState<FlowPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<FlowFilter>("all");
  const [isLive, setIsLive] = useState(true);
  const wasLiveRef = useRef(true);
  const [zoom, setZoom] = useState(1);
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [pinnedId, setPinnedId] = useState<string | null>(null);
  const [selectedNode, setSelectedNode] = useState<FlowNode | null>(null);
  const [flashIds, setFlashIds] = useState<Set<string>>(() => new Set());
  const [isPanning, setIsPanning] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const [activityEvent, setActivityEvent] = useState<LiveActivityEvent | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const prevFlowRef = useRef<FlowPayload | null>(null);
  const activityTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const panStateRef = useRef<{
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
  } | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [beatSeq, setBeatSeq] = useState(0);
  const [isBeating, setIsBeating] = useState(false);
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

  const showActivityToast = React.useCallback(
    (evt: LiveActivityEvent) => {
      setActivityEvent(evt);
      triggerNodeFlash(evt.nodeId);
      if (activityTimerRef.current) clearTimeout(activityTimerRef.current);
      activityTimerRef.current = setTimeout(() => {
        setActivityEvent((cur) => (cur?.id === evt.id ? null : cur));
      }, 6000);
    },
    [triggerNodeFlash],
  );

  useEffect(() => {
    if (fixedProjectId) {
      setSelectedProjectId(fixedProjectId);
      return;
    }
    if (!selectedProjectId && orderedProjects[0]?.id) {
      setSelectedProjectId(orderedProjects[0].id);
    }
  }, [fixedProjectId, orderedProjects, selectedProjectId]);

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
        if (options?.signal?.aborted) return;
        const prev = prevFlowRef.current;
        if (options?.silent && prev && prev.project.id === data.project.id) {
          const evt = diffFlowActivity(prev, data);
          if (evt) showActivityToast(evt);
        }
        prevFlowRef.current = data;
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
    [showActivityToast],
  );

  useEffect(() => {
    if (!selectedProjectId) return;
    const controller = new AbortController();
    prevFlowRef.current = null;
    setSelectedNode(null);
    setHoveredId(null);
    setPinnedId(null);
    setSearchQuery("");
    setSearchOpen(false);
    setActivityEvent(null);
    setActionError(null);
    setCollapsed(new Set());
    void fetchFlowData(selectedProjectId, { signal: controller.signal });
    return () => controller.abort();
  }, [selectedProjectId, fetchFlowData]);

  // Real-time Socket.IO subscription with automatic fallback poll when WS is unreachable
  useEffect(() => {
    if (!selectedProjectId) return;
    if (!isLive) {
      wasLiveRef.current = false;
      setActivityEvent(null);
      return;
    }

    const resumingFromPause = !wasLiveRef.current;
    wasLiveRef.current = true;
    const controller = new AbortController();
    const socket = getRealtimeSocket();
    let timer: ReturnType<typeof setTimeout> | null = null;

    if (resumingFromPause) {
      setNowMs(Date.now());
      void fetchFlowData(selectedProjectId, { silent: true, signal: controller.signal });
    }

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
        void fetchFlowData(selectedProjectId, { silent: true, signal: controller.signal });
      }, 300);
    };

    if (socket.connected) joinRoom();
    socket.on("connect", joinRoom);
    socket.on("story:created", scheduleRefresh);
    socket.on("story:updated", scheduleRefresh);
    socket.on("story:deleted", scheduleRefresh);
    socket.on("story:assigned", scheduleRefresh);
    socket.on("task:updated", scheduleRefresh);
    socket.on("epic:updated", scheduleRefresh);

    // Fallback poll only while the tab is visible and WebSocket isn't connected
    // (e.g. if /socket.io isn't proxied in production yet).
    const pollId = setInterval(() => {
      if (document.visibilityState === "visible" && !socket.connected) {
        void fetchFlowData(selectedProjectId, { silent: true, signal: controller.signal });
      }
    }, 4000);

    return () => {
      controller.abort();
      clearInterval(pollId);
      if (timer) clearTimeout(timer);
      socket.off("connect", joinRoom);
      socket.off("story:created", scheduleRefresh);
      socket.off("story:updated", scheduleRefresh);
      socket.off("story:deleted", scheduleRefresh);
      socket.off("story:assigned", scheduleRefresh);
      socket.off("task:updated", scheduleRefresh);
      socket.off("epic:updated", scheduleRefresh);
      socket.emit("project:leave", { projectId: selectedProjectId });
    };
  }, [selectedProjectId, isLive, fetchFlowData, triggerNodeFlash]);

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

  // Keyboard shortcuts: "/" focuses search, "Escape" clears pin/inspector/menus
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        target?.isContentEditable;
      if (e.key === "/" && !inInput && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        searchInputRef.current?.focus();
        setSearchOpen(true);
      } else if (e.key === "Escape") {
        if (searchOpen) {
          setSearchOpen(false);
          searchInputRef.current?.blur();
        }
        setExportOpen(false);
        setPinnedId(null);
        setSelectedNode(null);
        setActionError(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [searchOpen]);

  // Close export menu when clicking outside
  useEffect(() => {
    if (!exportOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [exportOpen]);

  // Cleanup activity toast timer on unmount
  useEffect(() => {
    return () => {
      if (activityTimerRef.current) clearTimeout(activityTimerRef.current);
    };
  }, []);

  const handlePanStart = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (
      target.closest(".reqly-flow-node") ||
      target.closest("button") ||
      target.closest("select") ||
      target.closest("input")
    ) {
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

  // Tick every second only when Live is on and there is at least one active timer
  const hasAnyLiveTimer = useMemo(
    () => Boolean(flowData?.tasks.some((t) => t.hasActiveTimer)),
    [flowData],
  );
  useEffect(() => {
    if (!isLive || !hasAnyLiveTimer) return;
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [isLive, hasAnyLiveTimer]);

  // Periodic 1-minute heartbeat pulse from the center Project Hub outward to all epic/module nodes
  const epicIdsRef = useRef<string[]>([]);
  useEffect(() => {
    epicIdsRef.current =
      flowData?.epics.map((e) => `e:${e.id}`) ?? [];
  }, [flowData]);

  useEffect(() => {
    if (!isLive || !selectedProjectId) {
      setIsBeating(false);
      return;
    }
    let endTimer: ReturnType<typeof setTimeout> | null = null;
    let arriveTimer: ReturnType<typeof setTimeout> | null = null;

    const fireBeat = () => {
      if (document.visibilityState !== "visible") return;
      if (epicIdsRef.current.length === 0) return;
      setBeatSeq((n) => n + 1);
      setIsBeating(true);
      if (arriveTimer) clearTimeout(arriveTimer);
      arriveTimer = setTimeout(() => {
        for (const eid of epicIdsRef.current) triggerNodeFlash(eid);
      }, 1150);
      if (endTimer) clearTimeout(endTimer);
      endTimer = setTimeout(() => {
        setIsBeating(false);
      }, 1900);
    };

    const initialTimer = setTimeout(fireBeat, 1400);
    const intervalId = setInterval(fireBeat, 60_000);

    return () => {
      clearTimeout(initialTimer);
      clearInterval(intervalId);
      if (arriveTimer) clearTimeout(arriveTimer);
      if (endTimer) clearTimeout(endTimer);
    };
  }, [isLive, selectedProjectId, triggerNodeFlash]);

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

    // Build reverse map: source task UUID -> bug story IDs raised against it
    const bugIdsByTaskId = new Map<string, string[]>();
    for (const st of stories) {
      if (st.storyType === "bug" && st.sourceTaskId) {
        const list = bugIdsByTaskId.get(st.sourceTaskId) ?? [];
        list.push(st.id);
        bugIdsByTaskId.set(st.sourceTaskId, list);
      }
    }

    // Aggregate people separately per wing (left / right) so users working across both
    // sides appear cleanly next to their tasks instead of in a shared bottom center node.
    type SidePersonStats = {
      assignee: FlowAssignee;
      yList: number[];
      taskCount: number;
      bugCount: number;
      doneCount: number;
      activeCount: number;
      blockedCount: number;
    };
    const peopleStatsBySide: Record<"left" | "right", Map<string, SidePersonStats>> = {
      left: new Map(),
      right: new Map(),
    };

    const addPersonEdge = (
      side: "left" | "right",
      fromId: string,
      centerY: number,
      status: string,
      a: FlowAssignee,
      edgeKind: "task" | "bug" | "story",
    ) => {
      uniquePeople.add(a.id);
      const pid = `p:${side}:${a.id}`;
      const sideStats = peopleStatsBySide[side];
      const existing = sideStats.get(pid) ?? {
        assignee: a,
        yList: [],
        taskCount: 0,
        bugCount: 0,
        doneCount: 0,
        activeCount: 0,
        blockedCount: 0,
      };
      if (
        typeof a.avatarSticker === "number" &&
        typeof existing.assignee.avatarSticker !== "number"
      ) {
        existing.assignee = { ...existing.assignee, avatarSticker: a.avatarSticker };
      }
      existing.yList.push(centerY);
      if (edgeKind === "bug") existing.bugCount++;
      else existing.taskCount++;
      const stNorm = normalizeFlowStatus(status);
      if (stNorm === "done") existing.doneCount++;
      if (stNorm === "in_progress") existing.activeCount++;
      if (stNorm === "blocked") existing.blockedCount++;
      sideStats.set(pid, existing);
      edges.push({
        from: fromId,
        to: pid,
        status,
        kind: "assign",
      });
    };

    const layoutWing = (wingGroups: GroupItem[], side: "left" | "right") => {
      const xs =
        side === "left"
          ? { epic: leftEpicX, story: leftStoryX, task: leftTaskX, person: leftPersonX }
          : { epic: rightEpicX, story: rightStoryX, task: rightTaskX, person: rightPersonX };

      let cursorY = 12;

      const placeTask = (task: FlowTask, parentId: string, kind: string) => {
        const y = cursorY;
        cursorY += NODE_H.task + V_GAP;
        const centerY = y + NODE_H.task / 2;
        const raisedBugIds = bugIdsByTaskId.get(task.id) ?? [];
        const updatedMs = task.updatedAt ? Date.parse(task.updatedAt) : NaN;
        const isStale =
          normalizeFlowStatus(task.status) === "in_progress" &&
          !task.hasActiveTimer &&
          Number.isFinite(updatedMs) &&
          Date.now() - updatedMs > STALE_TASK_MS;
        const activeStartMs = task.activeTimerStartedAt
          ? Date.parse(task.activeTimerStartedAt)
          : NaN;
        const isLongTimer =
          task.hasActiveTimer &&
          Number.isFinite(activeStartMs) &&
          Math.floor((Date.now() - activeStartMs) / 1000) >= LONG_TIMER_SECONDS;

        nodes.push({
          id: `t:${task.id}`,
          type: "task",
          entityId: task.id,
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
          raisedBugIds: raisedBugIds.length > 0 ? raisedBugIds : undefined,
          isStale,
          isLongTimer,
        });
        edges.push({ from: parentId, to: `t:${task.id}`, status: task.status, kind });

        for (const a of task.assignees) {
          addPersonEdge(side, `t:${task.id}`, centerY, task.status, a, "task");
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
              entityId: story.id,
              sourceTaskId: story.sourceTaskId ?? null,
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
              assignees: story.assignees,
            });
            edges.push({ from: gid, to: sid, status: story.status, kind });
            for (const a of story.assignees ?? []) {
              addPersonEdge(side, sid, cy, story.status, a, isBug ? "bug" : "story");
            }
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
            entityId: story.id,
            sourceTaskId: story.sourceTaskId ?? null,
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

      return cursorY;
    };

    const rightHeight = layoutWing(rightGroups, "right");
    const leftHeight = hasLeft ? layoutWing(leftGroups, "left") : 0;

    // Place each user's node inside the wing containing those tasks for clean, straight routing.
    const placePeopleForSide = (side: "left" | "right"): number => {
      const personX = side === "left" ? leftPersonX : rightPersonX;
      const entries = [...peopleStatsBySide[side].entries()]
        .map(([pid, info]) => ({
          pid,
          info,
          avgY:
            info.yList.length > 0
              ? info.yList.reduce((a, b) => a + b, 0) / info.yList.length
              : 60,
        }))
        .sort((a, b) => a.avgY - b.avgY);

      let pCursor = 16;
      for (const { pid, info, avgY } of entries) {
        const y = Math.max(pCursor, avgY - NODE_H.person / 2);
        const status =
          info.blockedCount > 0 ? "blocked" : info.activeCount > 0 ? "in_progress" : "done";
        const countParts: string[] = [];
        if (info.taskCount > 0) {
          countParts.push(`${info.taskCount} task${info.taskCount === 1 ? "" : "s"}`);
        }
        if (info.bugCount > 0) {
          countParts.push(`${info.bugCount} bug${info.bugCount === 1 ? "" : "s"}`);
        }
        if (info.activeCount > 0) {
          countParts.push(`${info.activeCount} active`);
        }
        nodes.push({
          id: pid,
          type: "person",
          x: personX,
          y,
          w: WING_W.person,
          h: NODE_H.person,
          status,
          label: info.assignee.name,
          sub: countParts.join(" · ") || "0 tasks",
          initials: getInitials(info.assignee.name),
          avatarSticker: info.assignee.avatarSticker ?? null,
          color: getPersonColor(info.assignee.id),
          taskCount: info.taskCount + info.bugCount,
          doneCount: info.doneCount,
          activeCount: info.activeCount,
          blockedCount: info.blockedCount,
        });
        pCursor = y + NODE_H.person + 20;
      }
      return pCursor;
    };

    const finalRightH = Math.max(rightHeight, placePeopleForSide("right"));
    const finalLeftH = hasLeft ? Math.max(leftHeight, placePeopleForSide("left")) : 0;

    // Vertically center the shorter wing against the taller wing for crisp symmetry
    const maxHeight = Math.max(finalRightH, finalLeftH, 260);
    const shiftWing = (side: "left" | "right", delta: number) => {
      if (delta <= 0) return;
      for (const n of nodes) {
        const isLeft = n.x < projectX;
        if ((side === "left" && isLeft) || (side === "right" && !isLeft)) {
          n.y += delta;
        }
      }
    };
    shiftWing("right", (maxHeight - finalRightH) / 2);
    if (hasLeft) shiftWing("left", (maxHeight - finalLeftH) / 2);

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
      stories.filter((s) => {
        const st = normalizeFlowStatus(s.status);
        return st !== "not_a_bug" && st !== "done" && (s.storyType === "bug" || st === "blocked");
      }).length +
      tasks.filter((t) => normalizeFlowStatus(t.status) === "blocked").length;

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

    // Connect any bug story raised from a specific task directly to that task node.
    // When that task->bug link is placed, drop the redundant module->bug edge so
    // only bugs created directly under a module connect from the module.
    const placedNodeIds = new Set(nodes.map((n) => n.id));
    const taskLinkedBugNodeIds = new Set<string>();
    for (const story of stories) {
      if (
        story.storyType === "bug" &&
        story.sourceTaskId &&
        placedNodeIds.has(`t:${story.sourceTaskId}`) &&
        placedNodeIds.has(`s:${story.id}`)
      ) {
        taskLinkedBugNodeIds.add(`s:${story.id}`);
        edges.push({
          from: `t:${story.sourceTaskId}`,
          to: `s:${story.id}`,
          status: story.status,
          kind: "bug_link",
        });
      }
    }
    if (taskLinkedBugNodeIds.size > 0) {
      for (let i = edges.length - 1; i >= 0; i--) {
        const e = edges[i]!;
        if (e.from.startsWith("e:") && taskLinkedBugNodeIds.has(e.to)) {
          edges.splice(i, 1);
        }
      }
    }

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
      allEpicIds: groups.map((g) => `e:${g.id}`),
      projectX,
      leftPersonX,
      rightPersonX,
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
    if (pinnedId) return getConnectedSet(pinnedId);
    if (hoveredId) return getConnectedSet(hoveredId);
    if (filter === "all") return null;
    const set = new Set<string>();
    for (const n of layout.nodes) {
      if (matchesFilter(filter, n.status, n.kind)) {
        for (const cid of getConnectedSet(n.id)) set.add(cid);
      }
    }
    return set;
  }, [layout, hoveredId, pinnedId, filter]);

  const activeSelectedNode = useMemo(() => {
    if (!selectedNode) return null;
    return layout?.nodeMap.get(selectedNode.id) ?? selectedNode;
  }, [layout, selectedNode]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q || !layout) return [];
    return layout.nodes
      .filter(
        (n) =>
          n.label.toLowerCase().includes(q) ||
          (n.code?.toLowerCase().includes(q) ?? false) ||
          n.sub.toLowerCase().includes(q) ||
          (n.assignees?.some((a) => a.name.toLowerCase().includes(q)) ?? false),
      )
      .slice(0, 8);
  }, [layout, searchQuery]);

  const allEpicsCollapsed = useMemo(() => {
    if (!layout || layout.allEpicIds.length === 0) return false;
    return layout.allEpicIds.every((id) => collapsed.has(id));
  }, [layout, collapsed]);

  const handleToggleCollapseAll = () => {
    if (!layout) return;
    if (allEpicsCollapsed) {
      setCollapsed(new Set());
    } else {
      setCollapsed(new Set(layout.allEpicIds));
    }
  };

  const jumpToNode = React.useCallback(
    (nodeId: string) => {
      if (!layout || !viewportRef.current) return;
      const node = layout.nodeMap.get(nodeId);
      if (!node) return;
      const vp = viewportRef.current;
      const cx = (node.x + node.w / 2) * zoom;
      const cy = (node.y + node.h / 2) * zoom;
      vp.scrollTo({
        left: Math.max(0, cx - vp.clientWidth / 2),
        top: Math.max(0, cy - vp.clientHeight / 2),
        behavior: "smooth",
      });
      setPinnedId(node.id);
      setSelectedNode(node);
      setActionError(null);
      triggerNodeFlash(node.id);
    },
    [layout, zoom, triggerNodeFlash],
  );

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedId(code);
      setTimeout(() => setCopiedId((cur) => (cur === code ? null : cur)), 1600);
    } catch {
      setActionError("Could not copy to clipboard.");
    }
  };

  const handleQuickTimer = async (taskId: string, isRunning: boolean) => {
    setActionBusy(isRunning ? "stop" : "start");
    setActionError(null);
    try {
      const endpoint = isRunning
        ? `/api/tasks/${encodeURIComponent(taskId)}/timer/stop`
        : `/api/tasks/${encodeURIComponent(taskId)}/timer/start`;
      const res = await fetch(endpoint, {
        method: "POST",
        headers: isRunning
          ? { "x-skip-loader": "1" }
          : { "Content-Type": "application/json", "x-skip-loader": "1" },
        body: isRunning ? undefined : JSON.stringify({}),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { message?: string } | null;
        throw new Error(body?.message || `Action failed (${res.status})`);
      }
      await fetchFlowData(selectedProjectId, { silent: true });
      triggerNodeFlash(`t:${taskId}`);
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : "Could not update timer.");
    } finally {
      setActionBusy(null);
    }
  };

  const handleQuickStatus = async (taskId: string, nextStatus: "done" | "in_progress") => {
    setActionBusy("status");
    setActionError(null);
    try {
      const res = await fetch(`/api/tasks/${encodeURIComponent(taskId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "x-skip-loader": "1" },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { message?: string } | null;
        throw new Error(body?.message || `Update failed (${res.status})`);
      }
      await fetchFlowData(selectedProjectId, { silent: true });
      triggerNodeFlash(`t:${taskId}`);
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : "Could not update task status.");
    } finally {
      setActionBusy(null);
    }
  };

  const handleExport = async (format: "svg" | "png") => {
    if (!layout || !flowData) return;
    setExportBusy(true);
    setExportOpen(false);
    try {
      const isLight =
        typeof document !== "undefined" &&
        document.documentElement.classList.contains("light");
      const exportEdges = layout.edges
        .map((edge) => {
          const a = layout.nodeMap.get(edge.from);
          const b = layout.nodeMap.get(edge.to);
          if (!a || !b) return null;
          const meta = getStatusMeta(edge.status, edge.kind);
          return {
            from: edge.from,
            to: edge.to,
            status: edge.status,
            kind: edge.kind,
            path: computeEdgePath(edge, a, b),
            stroke: meta.stroke,
            dashed: false,
          };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null);
      const svg = buildFlowMapSvg({
        title: flowData.project.name,
        width: layout.width,
        height: layout.height,
        nodes: layout.nodes,
        edges: exportEdges,
        isLight,
      });
      if (format === "svg") {
        downloadFlowSvg(svg, flowData.project.name);
      } else {
        await downloadFlowPng(svg, flowData.project.name, layout.width + 64, layout.height + 92);
      }
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : "Export failed.");
    } finally {
      setExportBusy(false);
    }
  };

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
        fixedProjectId ? "h-[calc(100vh-140px)] min-h-[520px]" : "h-screen"
      }`}
    >
      {/* Control Toolbar (full-bleed edge-to-edge) */}
      <div className="relative z-30 flex flex-wrap items-center justify-between gap-3 border-b border-[#26211D] bg-[#0F0C0A]/90 px-4 sm:px-8 py-2.5 backdrop-blur-md">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <div className="inline-flex items-center gap-2">
            <FolderKanban size={15} className="text-orange-400 shrink-0" />
            {fixedProjectId ? (
              <span className="text-xs font-semibold text-stone-100 truncate max-w-[220px]">
                {fixedProjectName ?? flowData?.project.name ?? "Project Flow"}
              </span>
            ) : (
              <SearchableSelect
                value={selectedProjectId}
                onChange={(val) => setSelectedProjectId(val)}
                options={orderedProjects.map((p) => ({ value: p.id, label: p.name }))}
                onReorder={handleReorderProjects}
                placeholder="Select project"
                searchPlaceholder="Search projects..."
                ariaLabel="Select project for flow map"
                size="sm"
                searchable={orderedProjects.length > 5}
                menuWidthClass="min-w-[240px]"
              />
            )}
          </div>

          <button
            type="button"
            onClick={() => setIsLive((prev) => !prev)}
            aria-pressed={isLive}
            title={
              isLive
                ? "Live updates, timers & animations active — click to pause"
                : "Paused — live updates, timers & animations frozen. Click to resume & sync"
            }
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#2E2722] bg-[#0B0907] px-2.5 text-xs font-medium text-stone-200 hover:border-[#F97316]/60 transition cursor-pointer"
          >
            {isLive ? (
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

        {/* Search, Actions & Zoom Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Quick Node Search ("/") */}
          <div className="relative">
            <Search
              size={13}
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-stone-400"
            />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onFocus={() => setSearchOpen(true)}
              onBlur={() => setTimeout(() => setSearchOpen(false), 160)}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchOpen(true);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && searchResults[0]) {
                  e.preventDefault();
                  jumpToNode(searchResults[0].id);
                  setSearchOpen(false);
                }
              }}
              placeholder="Jump to node... (/)"
              aria-label="Search nodes on flow map"
              className="h-8 w-44 sm:w-52 rounded-lg border border-[#2E2722] bg-[#0B0907] pl-8 pr-7 text-xs text-stone-100 placeholder:text-stone-500 focus:border-[#F97316] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  searchInputRef.current?.focus();
                }}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-100 cursor-pointer"
              >
                <X size={12} />
              </button>
            )}
            {searchOpen && searchQuery.trim().length > 0 && (
              <div className="reqly-flow-popover absolute right-0 top-9 z-40 w-72 overflow-hidden rounded-xl border border-[#2E2722] bg-[#14110F] shadow-2xl">
                {searchResults.length === 0 ? (
                  <div className="px-3 py-2.5 text-xs text-stone-400">
                    No matching nodes visible.
                  </div>
                ) : (
                  <div className="max-h-64 overflow-y-auto py-1">
                    {searchResults.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          jumpToNode(item.id);
                          setSearchOpen(false);
                        }}
                        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-[#F97316]/10 cursor-pointer"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-semibold text-stone-100">
                            {item.label}
                          </div>
                          <div className="truncate text-[10px] text-stone-400">
                            {item.type === "epic"
                              ? "Module"
                              : item.kind === "bug"
                                ? "Bug"
                                : item.type}{" "}
                            {item.code ? `· ${item.code}` : ""}
                          </div>
                        </div>
                        <span
                          className={`h-2 w-2 shrink-0 rounded-full ${
                            getStatusMeta(item.status, item.kind).dotClass
                          }`}
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Collapse / Expand All */}
          {layout && layout.allEpicIds.length > 0 && (
            <button
              type="button"
              onClick={handleToggleCollapseAll}
              title={allEpicsCollapsed ? "Expand all modules" : "Collapse all modules"}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#2E2722] bg-[#0B0907] px-2.5 text-xs font-medium text-stone-300 hover:border-[#F97316]/60 hover:text-stone-100 transition cursor-pointer"
            >
              {allEpicsCollapsed ? <ChevronsUpDown size={13} /> : <ChevronsDownUp size={13} />}
              <span className="hidden md:inline">
                {allEpicsCollapsed ? "Expand All" : "Collapse All"}
              </span>
            </button>
          )}

          {/* Export Snapshot (SVG / PNG) */}
          <div ref={exportMenuRef} className="relative">
            <button
              type="button"
              disabled={!layout || exportBusy}
              onClick={() => setExportOpen((prev) => !prev)}
              title="Export flow map snapshot"
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#2E2722] bg-[#0B0907] px-2.5 text-xs font-medium text-stone-300 hover:border-[#F97316]/60 hover:text-stone-100 disabled:opacity-50 transition cursor-pointer"
            >
              {exportBusy ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
              <span className="hidden sm:inline">Export</span>
            </button>
            {exportOpen && (
              <div className="reqly-flow-popover absolute right-0 top-9 z-40 w-40 overflow-hidden rounded-xl border border-[#2E2722] bg-[#14110F] py-1 shadow-2xl text-xs">
                <button
                  type="button"
                  onClick={() => void handleExport("svg")}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-stone-200 hover:bg-[#F97316]/10 cursor-pointer"
                >
                  Download SVG
                </button>
                <button
                  type="button"
                  onClick={() => void handleExport("png")}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-stone-200 hover:bg-[#F97316]/10 cursor-pointer"
                >
                  Download PNG
                </button>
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
      </div>

      {/* Filter & Legend Strip */}
      <div className="relative z-20 flex flex-wrap items-center justify-between gap-2 border-b border-[#26211D] bg-[#0F0C0A]/75 px-4 sm:px-8 py-2 text-xs">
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
          {pinnedId && (
            <button
              type="button"
              onClick={() => {
                setPinnedId(null);
                setSelectedNode(null);
              }}
              className="inline-flex items-center gap-1 rounded-full border border-[#F97316]/50 bg-[#F97316]/15 px-2 py-0.5 text-[10px] font-semibold text-orange-400 hover:bg-[#F97316]/25 cursor-pointer"
            >
              <Pin size={10} />
              <span>Thread pinned · Esc</span>
              <X size={10} />
            </button>
          )}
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

      {/* Live activity toast pill */}
      {activityEvent && (
        <div className="pointer-events-none fixed left-1/2 top-[118px] z-30 -translate-x-1/2 px-3">
          <div className="reqly-flow-toast pointer-events-auto flex items-center gap-2 rounded-full border border-[#322A24] bg-[#14110F]/95 px-3.5 py-1.5 text-xs shadow-xl backdrop-blur-md">
            <span
              className={`h-2 w-2 shrink-0 rounded-full reqly-flow-beacon ${
                activityEvent.tone === "bug"
                  ? "bg-rose-500"
                  : activityEvent.tone === "done"
                    ? "bg-emerald-500"
                    : activityEvent.tone === "active"
                      ? "bg-[#F97316]"
                      : "bg-sky-400"
              }`}
            />
            <button
              type="button"
              onClick={() => {
                jumpToNode(activityEvent.nodeId);
                setActivityEvent(null);
              }}
              className="max-w-[280px] truncate font-medium text-stone-100 hover:text-orange-400 cursor-pointer"
            >
              {activityEvent.message}
            </button>
            <span className="hidden sm:inline text-[10px] text-stone-400">· Jump</span>
            <button
              type="button"
              onClick={() => setActivityEvent(null)}
              aria-label="Dismiss notification"
              className="text-stone-400 hover:text-stone-100 cursor-pointer"
            >
              <X size={12} />
            </button>
          </div>
        </div>
      )}

      {/* Canvas Viewport — full-bleed edge-to-edge with 2D drag-to-pan & Ctrl/Cmd+wheel zoom */}
      <div
        ref={viewportRef}
        onMouseDown={handlePanStart}
        onMouseMove={handlePanMove}
        onMouseUp={handlePanEnd}
        onMouseLeave={handlePanEnd}
        onClick={(e) => {
          const target = e.target as HTMLElement;
          if (!target.closest(".reqly-flow-node") && !target.closest("button")) {
            setPinnedId(null);
            setSelectedNode(null);
            setActionError(null);
          }
        }}
        className={`reqly-flow-canvas-bg relative flex-1 min-h-0 w-full overflow-auto px-4 sm:px-8 pt-5 pb-32 select-none ${
          isPanning ? "cursor-grabbing" : "cursor-grab"
        } ${isLive ? "" : "reqly-flow-paused"}`}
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
          <div style={{ zoom, width: layout.width }}>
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
                {(() => {
                  const activeTimerStories = new Set<string>();
                  for (const edge of layout.edges) {
                    const a = layout.nodeMap.get(edge.from);
                    const b = layout.nodeMap.get(edge.to);
                    if (a?.type === "story" && b?.type === "task" && b.timerOn) {
                      activeTimerStories.add(a.id);
                    }
                  }

                  return layout.edges.map((edge, idx) => {
                  const a = layout.nodeMap.get(edge.from);
                  const b = layout.nodeMap.get(edge.to);
                  if (!a || !b) return null;
                  const d = computeEdgePath(edge, a, b);
                  const meta = getStatusMeta(edge.status, edge.kind);
                  const pathId = `reqly-flow-edge-${idx}`;
                  const dimmed =
                    activeHighlightSet !== null &&
                    !(activeHighlightSet.has(edge.from) && activeHighlightSet.has(edge.to));
                  const norm = normalizeFlowStatus(edge.status);
                  const isBugLink = edge.kind === "bug_link";
                  // Running timer flows upward: person -> task -> story -> module (epic)
                  const timerStage =
                    a.type === "task" && a.timerOn && b.type === "person"
                      ? 0
                      : a.type === "story" && b.type === "task" && b.timerOn
                        ? 1
                        : a.type === "epic" && b.type === "story" && activeTimerStories.has(b.id)
                          ? 2
                          : -1;
                  const isTimerFlow = !isBugLink && timerStage >= 0;
                  const strokeColor =
                    isBugLink && norm !== "done" && norm !== "not_a_bug"
                      ? "#F43F5E"
                      : isTimerFlow
                        ? "#F97316"
                        : meta.stroke;
                  const edgeClass = isBugLink
                    ? ""
                    : isTimerFlow
                      ? "reqly-flow-edge-active-reverse"
                      : norm === "in_progress"
                        ? ""
                        : meta.edgeClass;
                  const showParticle = isBugLink
                    ? false
                    : isTimerFlow || norm === "qa_review";
                  const dur =
                    norm === "blocked"
                      ? "1.8s"
                      : norm === "qa_review"
                        ? "3.2s"
                        : isTimerFlow
                          ? "2.0s"
                          : "2.4s";
                  const particleBegin = isTimerFlow
                    ? `${timerStage * 0.55}s`
                    : `${(idx % 5) * 0.35}s`;

                  return (
                    <g
                      key={pathId}
                      className={`reqly-flow-edge ${dimmed ? "reqly-flow-dimmed" : ""}`}
                    >
                      <path
                        id={pathId}
                        d={d}
                        fill="none"
                        stroke={strokeColor}
                        strokeOpacity={0.24}
                        strokeWidth={2.5}
                        strokeLinecap="round"
                      />
                      <path
                        d={d}
                        fill="none"
                        stroke={strokeColor}
                        strokeOpacity={0.88}
                        strokeWidth={2}
                        strokeLinecap="round"
                        className={edgeClass}
                      />
                      {showParticle && (
                        <circle r={3.5} fill={strokeColor} className="reqly-flow-particle">
                          <animateMotion
                            dur={dur}
                            repeatCount="indefinite"
                            begin={particleBegin}
                            {...(isTimerFlow
                              ? { keyPoints: "1;0", keyTimes: "0;1", calcMode: "linear" }
                              : {})}
                          >
                            <mpath href={`#${pathId}`} />
                          </animateMotion>
                        </circle>
                      )}
                      {isBeating && edge.kind === "epic" && (
                        <g key={`beat-${beatSeq}-${pathId}`} className="reqly-flow-particle">
                          <circle r={8.5} fill="#F97316" fillOpacity={0.28}>
                            <animateMotion dur="1.15s" repeatCount="1" fill="freeze">
                              <mpath href={`#${pathId}`} />
                            </animateMotion>
                            <animate
                              attributeName="opacity"
                              values="0;1;1;0"
                              keyTimes="0;0.12;0.85;1"
                              dur="1.15s"
                              fill="freeze"
                            />
                          </circle>
                          <circle r={4} fill="#FDBA74">
                            <animateMotion dur="1.15s" repeatCount="1" fill="freeze">
                              <mpath href={`#${pathId}`} />
                            </animateMotion>
                            <animate
                              attributeName="opacity"
                              values="0;1;1;0"
                              keyTimes="0;0.1;0.88;1"
                              dur="1.15s"
                              fill="freeze"
                            />
                          </circle>
                        </g>
                      )}
                    </g>
                  );
                });
                })()}
              </svg>

              {/* Node Cards */}
              {layout.nodes.map((node, idx) => {
                const dimmed = activeHighlightSet !== null && !activeHighlightSet.has(node.id);
                const isPinned = pinnedId === node.id;
                const highlighted = hoveredId === node.id || isPinned;
                const isFlashing = flashIds.has(node.id);
                const meta = getStatusMeta(node.status, node.kind);
                const flashClass = `${isFlashing ? "reqly-flow-flash" : ""} ${
                  isPinned ? "reqly-flow-node-pinned" : ""
                }`;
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
                  onClick: (e: React.MouseEvent) => {
                    e.stopPropagation();
                    setSelectedNode(node);
                    setPinnedId((cur) => (cur === node.id ? null : node.id));
                    setActionError(null);
                  },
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
                      className={`reqly-flow-node reqly-flow-node-flip reqly-flow-node-project absolute flex cursor-pointer flex-col items-center justify-center rounded-full bg-[#161311] p-5 text-center shadow-[0_12px_36px_rgba(249,115,22,0.22)] ${
                        dimmed ? "reqly-flow-dimmed" : ""
                      } ${highlighted ? "reqly-flow-highlighted" : ""} ${
                        isBeating ? "reqly-flow-hub-beat" : ""
                      } ${flashClass}`}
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
                      className={`reqly-flow-node reqly-flow-node-flip absolute flex cursor-pointer flex-col justify-between overflow-hidden rounded-xl border border-[#2C2520] bg-[#161311] p-3 shadow-sm ${
                        dimmed ? "reqly-flow-dimmed" : ""
                      } ${highlighted ? "reqly-flow-highlighted" : ""} ${flashClass}`}
                    >
                      {priorityStripe && (
                        <span
                          aria-hidden="true"
                          className={`absolute inset-y-2 left-0 w-[3px] rounded-r-full ${priorityStripe}`}
                        />
                      )}
                      <div className="flex items-center justify-between gap-1.5 pl-1">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className="reqly-flow-type-module font-mono text-[10px] font-bold tracking-wider text-amber-400">
                            MODULE
                          </span>
                          <span
                            className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9px] font-semibold ${meta.badgeClass}`}
                          >
                            <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
                            {meta.label}
                          </span>
                        </div>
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
                  const isNotABug = normalizeFlowStatus(node.status) === "not_a_bug";
                  return (
                    <div
                      key={node.id}
                      style={posStyle}
                      {...commonEvents}
                      className={`reqly-flow-node reqly-flow-node-flip absolute flex cursor-pointer flex-col justify-between overflow-hidden rounded-xl border px-3 py-2.5 shadow-sm ${
                        isNotABug
                          ? "border-zinc-600/45 bg-[#151516] opacity-80"
                          : isBug
                            ? "reqly-flow-node-bug border-rose-500/45 bg-[#1B1212]"
                            : "border-[#2C2520] bg-[#161311]"
                      } ${dimmed ? "reqly-flow-dimmed" : ""} ${
                        highlighted ? "reqly-flow-highlighted" : ""
                      } ${flashClass}`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span
                          className={`inline-flex items-center gap-1 font-mono text-[10px] font-semibold ${
                            isNotABug
                              ? "text-zinc-400"
                              : isBug
                                ? "text-rose-400"
                                : "reqly-flow-type-story text-sky-400"
                          }`}
                        >
                          {isBug ? <Bug size={11} /> : <Layers size={11} />}
                          <span className={isBug ? undefined : "font-bold tracking-wider"}>
                            {isNotABug ? "NOT A BUG" : isBug ? "BUG" : "STORY"}
                          </span>
                          {node.code ? (
                            <span className={isBug ? undefined : "font-semibold"}>
                              {node.code}
                            </span>
                          ) : null}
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
                      className={`reqly-flow-node reqly-flow-node-flip absolute flex cursor-pointer flex-col justify-between rounded-xl border bg-[#161311] px-3 py-2 shadow-sm ${
                        node.isLongTimer
                          ? "border-rose-500/75 shadow-[0_0_0_1px_rgba(244,63,94,0.28)]"
                          : node.timerOn
                            ? "reqly-flow-task-running border-[#F97316]/75"
                            : node.isStale
                              ? "border-amber-500/55"
                              : "border-[#2C2520]"
                      } ${dimmed ? "reqly-flow-dimmed" : ""} ${
                        highlighted ? "reqly-flow-highlighted" : ""
                      } ${flashClass}`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1 min-w-0">
                          <span className="reqly-flow-type-task inline-flex items-center gap-1 font-mono text-[10px] text-teal-400">
                            <span className="font-bold tracking-wider">TASK</span>
                            {node.code && <span className="font-semibold">{node.code}</span>}
                          </span>
                          {node.raisedBugIds && node.raisedBugIds.length > 0 && (
                            <span
                              title={`${node.raisedBugIds.length} bug(s) raised from this task`}
                              className="inline-flex items-center gap-0.5 rounded-full border border-rose-500/40 bg-rose-500/15 px-1.5 py-px font-mono text-[9px] font-bold text-rose-400"
                            >
                              <Bug size={9} />
                              {node.raisedBugIds.length}
                            </span>
                          )}
                        </div>
                        {node.timerOn ? (
                          <span
                            title={
                              node.isLongTimer
                                ? "Timer running for over 6 hours — check if forgotten"
                                : "Active timer"
                            }
                            className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                              node.isLongTimer
                                ? "bg-rose-500/15 text-rose-400"
                                : "bg-[#F97316]/15 text-orange-400"
                            }`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full reqly-flow-beacon ${
                                node.isLongTimer ? "bg-rose-500" : "bg-orange-400"
                              }`}
                            />
                            {formatHms(elapsed)}
                          </span>
                        ) : elapsed > 0 ? (
                          <span className="inline-flex items-center gap-1 font-mono text-[10px] tabular-nums text-stone-400">
                            <Clock size={10} />
                            {formatHms(elapsed)}
                          </span>
                        ) : node.isStale ? (
                          <span
                            title="In progress with no updates for 3+ days"
                            className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-1.5 py-px text-[9px] font-semibold text-amber-400"
                          >
                            Stale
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
                      {typeof node.avatarSticker === "number" ? (
                        <div className="relative h-8 w-8 overflow-hidden rounded-full shadow-sm">
                          <DevStickerAvatar
                            stickerIndex={node.avatarSticker}
                            seed={node.label}
                            size={32}
                            className="h-full w-full scale-[1.12]"
                          />
                        </div>
                      ) : (
                        <div
                          className="relative grid h-8 w-8 place-items-center rounded-full text-[11px] font-bold text-white shadow-sm"
                          style={{ backgroundColor: node.color ?? "#F97316" }}
                        >
                          {node.initials}
                        </div>
                      )}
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
      {activeSelectedNode && (() => {
        const sn = activeSelectedNode;
        const sourceTaskNode =
          sn.kind === "bug" && sn.sourceTaskId
            ? layout?.nodeMap.get(`t:${sn.sourceTaskId}`) ?? null
            : null;
        const raisedBugNodes =
          sn.type === "task" && sn.raisedBugIds
            ? sn.raisedBugIds
                .map((bid) => layout?.nodeMap.get(`s:${bid}`) ?? null)
                .filter((n): n is FlowNode => n !== null)
            : [];
        const isTaskDone = normalizeFlowStatus(sn.status) === "done";
        const liveExtra =
          sn.type === "task" && sn.timerOn && sn.activeTimerStartedAt
            ? Math.max(0, Math.floor((nowMs - Date.parse(sn.activeTimerStartedAt)) / 1000))
            : 0;
        const totalSeconds = (sn.loggedSeconds ?? 0) + liveExtra;

        return (
          <aside className="reqly-flow-inspector absolute inset-y-0 right-0 z-20 flex w-full max-w-xs flex-col border-l border-[#2C2520] bg-[#12100E] shadow-2xl">
            <div className="flex items-center justify-between gap-2 border-b border-[#26211D] px-4 py-3">
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase tracking-wider text-orange-400">
                  {sn.type === "epic"
                    ? "Module / Epic"
                    : sn.kind === "bug"
                      ? "Bug Story"
                      : sn.type}
                </div>
                <h3 className="truncate text-sm font-semibold text-stone-100">{sn.label}</h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedNode(null);
                  setPinnedId(null);
                  setActionError(null);
                }}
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
                    getStatusMeta(sn.status, sn.kind).badgeClass
                  }`}
                >
                  <CheckCircle2 size={11} />
                  {getStatusMeta(sn.status, sn.kind).label}
                </span>
              </div>

              {sn.code && (
                <div className="flex items-center justify-between rounded-xl border border-[#26211D] px-3 py-2.5">
                  <span className="text-stone-400">Tracking Code</span>
                  <button
                    type="button"
                    onClick={() => void handleCopyCode(sn.code!)}
                    title="Click to copy tracking code"
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#2E2722] px-2 py-0.5 font-mono font-semibold text-stone-100 hover:border-[#F97316]/60 cursor-pointer"
                  >
                    <span>{sn.code}</span>
                    {copiedId === sn.code ? (
                      <Check size={11} className="text-emerald-500" />
                    ) : (
                      <Copy size={11} className="text-stone-400" />
                    )}
                  </button>
                </div>
              )}

              <div className="flex items-center justify-between rounded-xl border border-[#26211D] px-3 py-2.5">
                <span className="text-stone-400">Summary</span>
                <span className="font-medium text-stone-100">{sn.sub}</span>
              </div>

              {sn.type === "task" && (
                <>
                  <div className="flex items-center justify-between rounded-xl border border-[#26211D] px-3 py-2.5">
                    <span className="text-stone-400">Logged Time</span>
                    <span
                      className={`font-mono font-semibold tabular-nums ${
                        sn.timerOn ? "text-orange-400" : "text-stone-100"
                      }`}
                    >
                      {formatHms(totalSeconds)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between rounded-xl border border-[#26211D] px-3 py-2.5">
                    <span className="text-stone-400">Assigned To</span>
                    <span className="truncate font-medium text-stone-100">
                      {sn.assignees?.map((a) => a.name).join(", ") || "Unassigned"}
                    </span>
                  </div>

                  {sn.isLongTimer && (
                    <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-400">
                      Timer has been running over 6 hours. Stop it if forgotten.
                    </div>
                  )}

                  {sn.isStale && (
                    <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-400">
                      Marked in progress with no updates in 3+ days.
                    </div>
                  )}

                  {sn.entityId && (
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button
                        type="button"
                        disabled={actionBusy !== null}
                        onClick={() => void handleQuickTimer(sn.entityId!, Boolean(sn.timerOn))}
                        className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold transition disabled:opacity-50 cursor-pointer ${
                          sn.timerOn
                            ? "border-rose-500/50 bg-rose-500/15 text-rose-400 hover:bg-rose-500/25"
                            : "border-[#F97316]/50 bg-[#F97316]/15 text-orange-400 hover:bg-[#F97316]/25"
                        }`}
                      >
                        {actionBusy === "start" || actionBusy === "stop" ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : sn.timerOn ? (
                          <Square size={12} />
                        ) : (
                          <Play size={12} />
                        )}
                        <span>{sn.timerOn ? "Stop Timer" : "Start Timer"}</span>
                      </button>

                      <button
                        type="button"
                        disabled={actionBusy !== null}
                        onClick={() =>
                          void handleQuickStatus(
                            sn.entityId!,
                            isTaskDone ? "in_progress" : "done",
                          )
                        }
                        className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold transition disabled:opacity-50 cursor-pointer ${
                          isTaskDone
                            ? "border-[#2E2722] text-stone-300 hover:border-orange-500/50"
                            : "border-emerald-500/50 bg-emerald-500/15 text-emerald-500 hover:bg-emerald-500/25"
                        }`}
                      >
                        {actionBusy === "status" ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : (
                          <CheckCircle2 size={13} />
                        )}
                        <span>{isTaskDone ? "Reopen" : "Mark Done"}</span>
                      </button>
                    </div>
                  )}
                </>
              )}

              {sourceTaskNode && (
                <div className="space-y-1.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-rose-400">
                    Raised From Task
                  </div>
                  <button
                    type="button"
                    onClick={() => jumpToNode(sourceTaskNode.id)}
                    className="flex w-full items-center justify-between gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-left hover:bg-rose-500/15 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-stone-100">
                        {sourceTaskNode.label}
                      </div>
                      <div className="font-mono text-[10px] text-rose-400">
                        {sourceTaskNode.code ?? "Source task"}
                      </div>
                    </div>
                    <ArrowRight size={13} className="shrink-0 text-rose-400" />
                  </button>
                </div>
              )}

              {raisedBugNodes.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-rose-400">
                    Raised Bugs ({raisedBugNodes.length})
                  </div>
                  <div className="space-y-1.5">
                    {raisedBugNodes.map((bug) => (
                      <button
                        key={bug.id}
                        type="button"
                        onClick={() => jumpToNode(bug.id)}
                        className="flex w-full items-center justify-between gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-left hover:bg-rose-500/15 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-stone-100">{bug.label}</div>
                          <div className="font-mono text-[10px] text-rose-400">
                            {bug.code ?? "BUG"}
                          </div>
                        </div>
                        <Bug size={13} className="shrink-0 text-rose-400" />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {actionError && (
                <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-400">
                  {actionError}
                </div>
              )}
            </div>

            {sn.href && (
              <div className="border-t border-[#26211D] p-3">
                <Link
                  href={sn.href}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#F97316] px-3 py-2 text-xs font-semibold text-white hover:bg-[#EA580C] transition"
                >
                  <span>Open in Workspace</span>
                  <ArrowRight size={13} />
                </Link>
              </div>
            )}
          </aside>
        );
      })()}
    </div>
  );
}
