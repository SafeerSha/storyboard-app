"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import {
  Bug,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Layers,
} from "lucide-react";
import { DashboardHeader } from "@/components/layout/DashboardHeader";
import { StoryEditor } from "@/components/StoryEditor";
import { TaskDetailDrawer } from "@/components/tasks/TaskDetailDrawer";
import { Badge } from "@/components/ui/Badge";
import { toast } from "@/lib/toast";
import { normalizeStory } from "@/lib/normalize";
import {
  extractStoryType,
  normalizeStoryStatus,
  type Epic,
  type FeedbackAuthorType,
  type Story,
  type StoryStatus,
} from "@/lib/types";
import type { Task } from "@/lib/types/task";

interface StoryDetailPageClientProps {
  projectId: string;
  projectName: string;
  initialStory: Story;
  initialEpics: Epic[];
  moduleStories?: Story[];
  viewerId?: string;
  viewerType?: FeedbackAuthorType;
  isReviewer?: boolean;
}

export function StoryDetailPageClient({
  projectId,
  projectName,
  initialStory,
  initialEpics,
  moduleStories = [],
  viewerId,
  viewerType = "freelancer",
  isReviewer = false,
}: StoryDetailPageClientProps) {
  const router = useRouter();
  const [story, setStory] = useState<Story>(initialStory);
  const [epics, setEpics] = useState<Epic[]>(initialEpics);
  const [storiesList, setStoriesList] = useState<Story[]>(moduleStories);
  const [projectTasks, setProjectTasks] = useState<Task[]>([]);
  const [expandedTaskStoryIds, setExpandedTaskStoryIds] = useState<Record<string, boolean>>({});
  const [expandedBugStoryIds, setExpandedBugStoryIds] = useState<Record<string, boolean>>({});
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);

  useEffect(() => {
    setStory(initialStory);
  }, [initialStory]);

  useEffect(() => {
    setStoriesList(moduleStories);
  }, [moduleStories]);

  // Fetch project tasks so sidebar shows Story -> Task -> Bug tree
  useEffect(() => {
    let active = true;
    fetch(`/api/tasks?projectId=${encodeURIComponent(projectId)}`, {
      headers: { "x-skip-loader": "1" },
    })
      .then((r) => (r.ok ? r.json() : { tasks: [] }))
      .then((d) => {
        if (active && Array.isArray(d.tasks)) {
          setProjectTasks(d.tasks);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [projectId]);

  const { tasksByStory, bugsByStory, taskLinkedBugIds, bugTaskIdMap } = useMemo(() => {
    const tByStory: Record<string, Task[]> = {};
    const taskStoryMap = new Map<string, string>();
    const taskCodeMap = new Map<string, { id: string; storyId: string }>();

    for (const t of projectTasks) {
      const sid = String(t.story_id || (t as any).storyId || "");
      if (!sid) continue;
      if (!tByStory[sid]) tByStory[sid] = [];
      tByStory[sid].push(t);
      if (t.id) {
        taskStoryMap.set(t.id, sid);
        if (t.tracking_code) {
          taskCodeMap.set(String(t.tracking_code), { id: t.id, storyId: sid });
        }
      }
    }

    const bByStory: Record<string, Story[]> = {};
    const linkedIds = new Set<string>();
    const bugToTask: Record<string, string> = {};
    const uuidRe = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

    for (const s of storiesList) {
      if (extractStoryType(s) !== "bug") continue;
      const meta = `${s.raw_requirement || ""}\n${s.description || ""}`;
      const taskParamMatch = meta.match(/taskId=([0-9a-f-]{36})/i);
      const raisedMatch = meta.match(/Raised from task:[^(]*\(([0-9a-f-]{36})\)/i);
      const taskCodeMatch = meta.match(/TaskCode:\s*#(\d{6})/i);
      const codeTarget = taskCodeMatch?.[1] ? taskCodeMap.get(taskCodeMatch[1]) : undefined;
      const refTaskId =
        taskParamMatch?.[1] ||
        raisedMatch?.[1] ||
        codeTarget?.id ||
        (meta.toLowerCase().includes("raised from task") ? meta.match(uuidRe)?.[0] : undefined);

      let parentStoryId = refTaskId ? taskStoryMap.get(refTaskId) : undefined;
      if (!parentStoryId && codeTarget) parentStoryId = codeTarget.storyId;
      if (!parentStoryId) {
        const storyTitleMatch = meta.match(/\|\s*Story:\s*"([^"]+)"/i);
        if (storyTitleMatch?.[1]) {
          const needle = storyTitleMatch[1].toLowerCase().trim();
          const found = storiesList.find(
            (cand) =>
              cand.id !== s.id &&
              cand.epic_id === s.epic_id &&
              cand.title.toLowerCase().trim() === needle
          );
          parentStoryId = found?.id;
        }
      }
      if (!parentStoryId || parentStoryId === s.id) continue;
      linkedIds.add(s.id);
      if (refTaskId && taskStoryMap.has(refTaskId)) {
        bugToTask[s.id] = refTaskId;
      }
      if (!bByStory[parentStoryId]) bByStory[parentStoryId] = [];
      bByStory[parentStoryId].push(s);
    }

    return {
      tasksByStory: tByStory,
      bugsByStory: bByStory,
      taskLinkedBugIds: linkedIds,
      bugTaskIdMap: bugToTask,
    };
  }, [projectTasks, storiesList]);

  const topLevelStories = useMemo(
    () => storiesList.filter((s) => !taskLinkedBugIds.has(s.id)),
    [storiesList, taskLinkedBugIds]
  );

  // Auto-expand parent story's tree if the currently viewed story is a nested bug
  useEffect(() => {
    for (const [parentId, bugs] of Object.entries(bugsByStory)) {
      if (bugs.some((b) => b.id === story.id)) {
        setExpandedBugStoryIds((prev) => ({ ...prev, [parentId]: true }));
        if (bugTaskIdMap[story.id]) {
          setExpandedTaskStoryIds((prev) => ({ ...prev, [parentId]: true }));
        }
      }
    }
  }, [story.id, bugsByStory, bugTaskIdMap]);

  const handleToggleTaskDone = async (task: Task) => {
    const nextStatus = task.status === "done" ? "todo" : "done";
    try {
      const res = await fetch(`/api/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (!res.ok) throw new Error("Failed to update task status");
      const data = await res.json();
      const updated = data.task ?? { ...task, status: nextStatus };
      setProjectTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, ...updated } : t)));
      toast.success(nextStatus === "done" ? "Task marked done" : "Task reopened");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update task status");
    }
  };

  const handleSelectStory = useCallback(
    async (target: Story) => {
      setSelectedTaskId(null);
      if (target.id === story.id) return;
      // Instant client-side switch — keeps sidebar & header mounted with zero full-page loader
      setStory(target);
      if (typeof window !== "undefined") {
        window.history.replaceState(
          null,
          "",
          `/project/${projectId}/stories/${target.id}`
        );
      }
      try {
        const res = await fetch(`/api/stories/${target.id}`, {
          headers: { "x-skip-loader": "1" },
        });
        if (!res.ok) return;
        const json = await res.json();
        const raw = json?.story ?? json;
        if (raw?.id === target.id) {
          const fresh = normalizeStory(raw);
          setStory(fresh);
          setStoriesList((prev) =>
            prev.map((s) => (s.id === fresh.id ? { ...s, ...fresh } : s))
          );
        }
      } catch {
        // Keep cached story rendered if background refresh fails
      }
    },
    [projectId, story.id]
  );

  const handleSave = async (updated: Partial<Story> & { title: string }) => {
    const payload: Record<string, unknown> = {
      title: updated.title,
    };
    if (updated.description !== undefined) payload.description = updated.description;
    if (updated.epic_id !== undefined) payload.epic_id = updated.epic_id || null;
    if (Array.isArray(updated.acceptance_criteria)) {
      payload.acceptance_criteria = updated.acceptance_criteria;
    }
    if (Array.isArray(updated.assumptions)) payload.assumptions = updated.assumptions;
    if (Array.isArray(updated.clarifications)) {
      payload.clarifications = updated.clarifications;
    }
    if (updated.status !== undefined) payload.status = updated.status;
    if (
      updated.story_type === "feature" ||
      updated.story_type === "bug" ||
      updated.story_type === "test"
    ) {
      payload.story_type = updated.story_type;
    }
    if (typeof updated.feature_branch === "string") {
      payload.feature_branch = updated.feature_branch;
    }
    if (typeof updated.pull_request_url === "string") {
      payload.pull_request_url = updated.pull_request_url;
    }

    try {
      const res = await fetch(`/api/stories/${story.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        const msg = Array.isArray(data.message)
          ? data.message[0]
          : data.error || data.message || "Failed to save story";
        toast.error(msg);
        return;
      }
      const data = await res.json();
      const raw = data?.story ?? data;
      if (raw?.id) {
        const next = normalizeStory(raw);
        setStory((prev) => ({ ...prev, ...next }));
        setStoriesList((prev) =>
          prev.map((s) => (s.id === next.id ? { ...s, ...next } : s))
        );
      }
      toast.success("Story saved");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save story");
    }
  };

  const handleStatusChange = async (newStatus: StoryStatus) => {
    const res = await fetch(`/api/stories/${story.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: newStatus }),
    });
    if (!res.ok) {
      toast.error("Failed to update status");
      return;
    }
    const data = await res.json();
    if (data.story) {
      const next = normalizeStory(data.story);
      setStory((prev) => ({ ...prev, ...next }));
      setStoriesList((prev) =>
        prev.map((s) => (s.id === next.id ? { ...s, ...next } : s))
      );
    }
    toast.success("Status updated");
  };

  const handleCreateEpic = async (name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const res = await fetch("/api/epics", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ project_id: projectId, name: trimmed }),
    });
    if (res.ok) {
      const created = await res.json();
      if (created?.id) {
        setEpics((prev) => [created, ...prev]);
        toast.success(`Module "${trimmed}" created`);
      }
    }
  };

  const handleDelete = async () => {
    const res = await fetch(`/api/stories/${story.id}`, { method: "DELETE" });
    if (!res.ok) {
      toast.error("Failed to delete story");
      return;
    }
    toast.success("Story deleted");
    router.push(`/project/${projectId}`);
    router.refresh();
  };

  const currentEpic = epics.find((e) => e.id === story.epic_id);

  return (
    <div className="lg:h-screen lg:overflow-hidden lg:flex lg:flex-col">
      <div className="shrink-0">
        <DashboardHeader
          backHref={`/project/${projectId}`}
          backLabel={projectName}
          title={story.title}
          badge={
            <div className="flex items-center gap-2">
              <Badge variant={normalizeStoryStatus(story.status)} size="sm" />
              {currentEpic && (
                <span className="hidden sm:inline-flex items-center rounded-full border border-[#26211D] bg-[#1A1614] px-2.5 py-0.5 text-[11px] font-medium text-zinc-300">
                  {currentEpic.name}
                </span>
              )}
            </div>
          }
        />
      </div>

      <main className="mx-auto w-full max-w-[1720px] px-4 py-4 sm:px-6 lg:px-8 pb-28 lg:pb-4 lg:flex-1 lg:min-h-0">
        <div className="flex flex-col lg:flex-row lg:items-stretch gap-5 lg:h-full lg:overflow-hidden">
          {/* Left Pinned Module Stories Switcher Sidebar */}
          {topLevelStories.length > 0 && (
            <aside className="hidden lg:flex lg:flex-col w-80 shrink-0 rounded-2xl border border-[#26211D] bg-[#12100E] p-3.5 lg:h-full lg:overflow-y-auto overscroll-contain lg:pb-24">
              <div className="flex items-center justify-between gap-2 px-2 pb-2.5 mb-2 border-b border-[#221E1A]">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Layers size={13} className="text-[#F97316] shrink-0" />
                  <span className="truncate text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    {currentEpic ? currentEpic.name : "Uncategorized"}
                  </span>
                </div>
                <span className="rounded-full bg-[#1A1614] px-1.5 py-0.2 text-[10px] font-mono tabular-nums text-zinc-400 shrink-0">
                  {topLevelStories.length}
                </span>
              </div>

              <nav className="space-y-1.5">
                {topLevelStories.map((s) => {
                  const isActive = !selectedTaskId && s.id === story.id;
                  const norm = normalizeStoryStatus(s.status);
                  const dotClass =
                    norm === "done"
                      ? "bg-emerald-400"
                      : norm === "not_a_bug"
                      ? "bg-zinc-500"
                      : norm === "active"
                      ? "bg-amber-400"
                      : "bg-sky-400";
                  const sTasks = tasksByStory[s.id] || [];
                  const sBugs = bugsByStory[s.id] || [];
                  const doneTasks = sTasks.filter((t) => t.status === "done").length;
                  const isTasksOpen = Boolean(expandedTaskStoryIds[s.id]) && sTasks.length > 0;
                  const isBugsOpen = Boolean(expandedBugStoryIds[s.id]) && sBugs.length > 0;

                  const sTaskIdSet = new Set(sTasks.map((t) => t.id));
                  const nestedBugsByTask: Record<string, Story[]> = {};
                  const standaloneBugs: Story[] = [];
                  for (const b of sBugs) {
                    const tid = bugTaskIdMap[b.id];
                    if (isTasksOpen && isBugsOpen && tid && sTaskIdSet.has(tid)) {
                      if (!nestedBugsByTask[tid]) nestedBugsByTask[tid] = [];
                      nestedBugsByTask[tid].push(b);
                    } else {
                      standaloneBugs.push(b);
                    }
                  }

                  const renderSidebarBug = (b: Story) => {
                    const bActive = !selectedTaskId && b.id === story.id;
                    const bDone =
                      (b.status || "").toLowerCase() === "done" ||
                      (b.status || "").toLowerCase() === "completed" ||
                      (b.status || "").toLowerCase() === "not_a_bug";
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => handleSelectStory(b)}
                        className={`w-full flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-left text-[11px] transition cursor-pointer ${
                          bActive
                            ? "border-rose-400/50 bg-rose-500/18 text-white font-semibold"
                            : "border-rose-500/20 bg-[#140D0D] text-zinc-300 hover:border-rose-400/40 hover:bg-[#1B1111]"
                        }`}
                      >
                        <Bug size={11} className="text-rose-400 shrink-0" />
                        {b.tracking_code && (
                          <span className="shrink-0 font-mono text-[9px] font-semibold text-rose-300/90 bg-rose-500/10 px-1 rounded border border-rose-500/25 tabular-nums">
                            #{b.tracking_code}
                          </span>
                        )}
                        <span className={`truncate ${bDone ? "line-through text-zinc-500" : ""}`}>
                          {b.title}
                        </span>
                      </button>
                    );
                  };

                  return (
                    <div key={s.id}>
                      <div
                        className={`rounded-xl border transition ${
                          isActive
                            ? "border-[#F97316]/45 bg-[#F97316]/12"
                            : "border-transparent hover:border-[#26211D] hover:bg-[#171411]"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleSelectStory(s)}
                          className={`w-full text-left flex items-start gap-2 px-2.5 pt-2.5 pb-1.5 text-xs cursor-pointer ${
                            isActive ? "text-white font-semibold" : "text-zinc-300 hover:text-white"
                          }`}
                        >
                          <span
                            className={`mt-1.5 h-1.5 w-1.5 rounded-full shrink-0 ${
                              isActive ? "bg-[#FB923C]" : dotClass
                            }`}
                          />
                          <div className="min-w-0 flex-1">
                            <span className="line-clamp-2 leading-snug">{s.title}</span>
                          </div>
                        </button>

                        {/* Compact Tasks & Bugs collapse controls */}
                        <div className="flex items-center gap-2.5 px-2.5 pb-2 pt-0.5 pl-6">
                          <button
                            type="button"
                            disabled={sTasks.length === 0}
                            onClick={() => {
                              if (sTasks.length === 0) return;
                              setExpandedTaskStoryIds((prev) => ({
                                ...prev,
                                [s.id]: !prev[s.id],
                              }));
                            }}
                            className={`inline-flex items-center gap-1 text-[10px] font-semibold transition ${
                              sTasks.length === 0
                                ? "text-zinc-500 cursor-default"
                                : "text-zinc-300 hover:text-white cursor-pointer"
                            }`}
                          >
                            {sTasks.length > 0 &&
                              (isTasksOpen ? (
                                <ChevronDown size={11} className="text-[#FB923C]" />
                              ) : (
                                <ChevronRight size={11} className="text-zinc-500" />
                              ))}
                            <CheckSquare size={10} className="text-[#F97316]" />
                            <span>Tasks</span>
                            <span className="font-mono tabular-nums">
                              {doneTasks}/{sTasks.length}
                            </span>
                          </button>

                          {sBugs.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedBugStoryIds((prev) => ({
                                  ...prev,
                                  [s.id]: !prev[s.id],
                                }))
                              }
                              className="inline-flex items-center gap-1 text-[10px] font-semibold text-rose-300 hover:text-rose-200 transition cursor-pointer"
                            >
                              {isBugsOpen ? (
                                <ChevronDown size={11} className="text-rose-400" />
                              ) : (
                                <ChevronRight size={11} className="text-rose-400/70" />
                              )}
                              <Bug size={10} className="text-rose-400" />
                              <span>Bugs</span>
                              <span className="font-mono tabular-nums">{sBugs.length}</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Expanded Tasks Tree */}
                      {isTasksOpen && (
                        <div className="relative ml-3 pt-1 pl-4">
                          {sTasks.map((t, tIdx) => {
                            const tDone = t.status === "done";
                            const tActive = selectedTaskId === t.id;
                            const tBugs = nestedBugsByTask[t.id] || [];
                            const isLastTask = tIdx === sTasks.length - 1;
                            const hasMoreBelow =
                              !isLastTask || (isBugsOpen && standaloneBugs.length > 0);
                            return (
                              <div key={t.id} className="relative pt-1.5">
                                {/* Continuous vertical trunk down to next task / standalone bugs */}
                                {hasMoreBelow && (
                                  <span
                                    aria-hidden="true"
                                    className="pointer-events-none absolute -left-4 top-0 bottom-0 w-[2px] bg-[#3A322B]"
                                  />
                                )}
                                {/* Curved elbow into this task tile's midpoint */}
                                <span
                                  aria-hidden="true"
                                  className={`pointer-events-none absolute -left-4 w-4 rounded-bl-xl border-b-2 border-l-2 border-[#3A322B] ${
                                    tIdx === 0 ? "-top-1 h-[22px]" : "top-0 h-[18px]"
                                  }`}
                                />
                                <div
                                  className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 transition ${
                                    tActive
                                      ? "border-[#F97316]/55 bg-[#F97316]/14"
                                      : "border-[#26211D] bg-[#0D0B09] hover:border-[#F97316]/35"
                                  }`}
                                >
                                  <button
                                    type="button"
                                    onClick={() => handleToggleTaskDone(t)}
                                    aria-label={tDone ? `Reopen ${t.title}` : `Mark ${t.title} done`}
                                    className={`shrink-0 grid h-3.5 w-3.5 place-items-center rounded-full border transition cursor-pointer ${
                                      tDone
                                        ? "bg-emerald-500/20 border-emerald-400/60 text-emerald-400"
                                        : "border-zinc-600 text-transparent hover:border-[#F97316]"
                                    }`}
                                  >
                                    <Check size={8} strokeWidth={3} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setSelectedTaskId(t.id)}
                                    className="min-w-0 flex-1 flex items-center gap-1 text-left text-[11px] text-zinc-200 hover:text-white cursor-pointer"
                                  >
                                    {t.tracking_code && (
                                      <span className="shrink-0 font-mono text-[9px] text-zinc-400 bg-[#1A1614] px-1 rounded border border-[#2C2621] tabular-nums">
                                        #{t.tracking_code}
                                      </span>
                                    )}
                                    <span className={`truncate ${tDone ? "line-through text-zinc-500" : ""}`}>
                                      {t.title}
                                    </span>
                                  </button>
                                </div>

                                {tBugs.length > 0 && (
                                  <div className="relative ml-2.5 pl-4 pb-0.5">
                                    {tBugs.map((b, bIdx) => {
                                      const isLast = bIdx === tBugs.length - 1;
                                      return (
                                        <div key={b.id} className="relative pt-1">
                                          {!isLast && (
                                            <span
                                              aria-hidden="true"
                                              className="pointer-events-none absolute -left-4 top-0 bottom-0 w-[2px] bg-rose-500/45"
                                            />
                                          )}
                                          <span
                                            aria-hidden="true"
                                            className={`pointer-events-none absolute -left-4 w-4 rounded-bl-xl border-b-2 border-l-2 border-rose-500/45 ${
                                              bIdx === 0 ? "-top-1.5 h-[calc(50%+8px)]" : "top-0 h-[calc(50%+2px)]"
                                            }`}
                                          />
                                          {renderSidebarBug(b)}
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Expanded Standalone Bugs Tree */}
                      {isBugsOpen && standaloneBugs.length > 0 && (
                        <div className="relative ml-3 pt-1.5 pl-4 space-y-1">
                          <span
                            aria-hidden="true"
                            className={`pointer-events-none absolute left-0 w-4 rounded-bl-xl border-b-2 border-l-2 border-rose-500/45 ${
                              isTasksOpen ? "-top-1.5 h-7" : "top-0 h-5"
                            }`}
                          />
                          {standaloneBugs.map((b) => renderSidebarBug(b))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </nav>
            </aside>
          )}

          {/* Right Main Panel (Story/Bug Editor or Inline Task Details) */}
          <div className="flex-1 min-w-0 lg:h-full lg:overflow-y-auto lg:pr-1.5 lg:pb-36 overscroll-contain">
            {selectedTaskId ? (
              <TaskDetailDrawer
                taskId={selectedTaskId}
                isOpen={true}
                inline
                onClose={() => setSelectedTaskId(null)}
                onTaskUpdated={(updatedTask) => {
                  setProjectTasks((prev) =>
                    prev.map((t) => (t.id === updatedTask.id ? { ...t, ...updatedTask } : t))
                  );
                }}
                onTaskDeleted={(deletedId) => {
                  setProjectTasks((prev) => prev.filter((t) => t.id !== deletedId));
                  setSelectedTaskId(null);
                }}
              />
            ) : (
              <div className="rounded-2xl border border-[#26211D] bg-[#12100E] p-5 sm:p-7">
                <StoryEditor
                  key={story.id}
                  story={story}
                  epics={epics}
                  layout="standalone"
                  embedded
                  onSave={handleSave}
                  onCancel={() => router.push(`/project/${projectId}`)}
                  onCreateEpic={handleCreateEpic}
                  onDelete={handleDelete}
                  onStatusChange={handleStatusChange}
                  onFeedbackChange={(_, newStatus) => {
                    if (newStatus) {
                      setStory((prev) => ({ ...prev, status: newStatus }));
                      setStoriesList((prev) =>
                        prev.map((s) => (s.id === story.id ? { ...s, status: newStatus } : s))
                      );
                    }
                  }}
                  viewerType={viewerType}
                  currentUserId={viewerId}
                  isReviewer={isReviewer}
                />
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
