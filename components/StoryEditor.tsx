"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  Ban,
  CheckCircle2,
  CheckSquare,
  ExternalLink,
  HelpCircle,
  MessageSquare,
  Plus,
  Trash2,
  Users,
  X,
  Bot,
  Sparkles,
  Clock,
  Loader2,
  GitBranch,
  GitPullRequest,
} from "lucide-react";
import { toast } from "@/lib/toast";
import { Badge } from "@/components/ui/Badge";
import { ContextualFeedbackThread } from "@/components/ContextualFeedbackThread";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Textarea";
import { SearchableSelect } from "@/components/ui/SearchableSelect";
import { TaskModal } from "@/components/tasks/TaskModal";
import { TaskDetailDrawer } from "@/components/tasks/TaskDetailDrawer";
import type { Task } from "@/lib/types/task";
import { AiAgentPromptModal } from "@/components/stories/AiAgentPromptModal";
import { StoryAttachmentsSection } from "@/components/stories/StoryAttachmentsSection";
import { HistoryTimeline } from "@/components/audit/HistoryTimeline";
import {
  STORY_TYPE_CONFIG,
  cleanStoryDescription,
  extractStoryType,
  normalizeStoryStatus,
  getStoryStatusLabel,
  type StoryLifecycleStatus,
  type StoryType,
  type GeneratedStory,
  type Epic,
  type Story,
  type StoryStatus,
  type FeedbackThread,
  type FeedbackAuthorType,
  type FeedbackThreadStatus,
} from "@/lib/types";

interface StoryFormState {
  id?: string;
  title: string;
  description: string;
  story_type: StoryType;
  acceptance_criteria: string[];
  assumptions: string[];
  clarifications: string[];
  raw_requirement?: string | null;
  epic_id?: string | null;
  suggestedEpic?: string;
  reviewer_ids: string[];
  status: StoryStatus;
  [key: string]: any;
}

export function StoryEditor({
  story,
  epics,
  onSave,
  onCancel,
  onCreateEpic,
  onDelete,
  onFeedbackChange,
  onStatusChange,
  viewerType,
  currentUserId,
  isReviewer,
  onApprove,
  isTeamApproved,
  approving,
  layout = "sidebar",
  embedded = false,
}: {
  story: (GeneratedStory | Story) & {
    raw_requirement?: string | null;
    id?: string;
    suggestedEpic?: string;
    project_id?: string;
    created_by_id?: string | null;
    reviewer_ids?: string[];
  };
  epics: Epic[];
  onSave: (story: (GeneratedStory | Story) & { raw_requirement?: string | null; reviewer_ids?: string[] }) => void | Promise<void>;
  onCancel: () => void;
  onCreateEpic: (name: string) => void;
  onDelete?: () => void;
  onFeedbackChange?: (storyId?: string, newStatus?: StoryStatus) => void;
  onStatusChange?: (newStatus: StoryStatus) => Promise<void> | void;
  viewerType?: FeedbackAuthorType;
  currentUserId?: string;
  isReviewer?: boolean;
  onApprove?: (storyId: string) => void;
  isTeamApproved?: boolean;
  approving?: boolean;
  layout?: "sidebar" | "standalone";
  embedded?: boolean;
}) {
  const normalizeStory = (s: any): StoryFormState => ({
    ...s,
    title: s?.title || "",
    description: cleanStoryDescription(s?.description),
    story_type: extractStoryType(s || {}),
    acceptance_criteria: Array.isArray(s?.acceptance_criteria) ? s.acceptance_criteria : [],
    assumptions: Array.isArray(s?.assumptions) ? s.assumptions : [],
    clarifications: Array.isArray(s?.clarifications) ? s.clarifications : [],
    reviewer_ids: Array.isArray(s?.reviewer_ids) ? s.reviewer_ids : [],
    status: (s?.status as StoryStatus) || "new",
  });

  const [value, setValue] = useState<StoryFormState>(() => normalizeStory(story));
  const [agentPromptOpen, setAgentPromptOpen] = useState(false);
  const storyId = story.id;
  const [threads, setThreads] = useState<FeedbackThread[]>([]);
  const effectiveViewer = viewerType || "freelancer";

  const isCreator = Boolean(
    (story.created_by_id && currentUserId && story.created_by_id === currentUserId) ||
    effectiveViewer === "freelancer"
  );

  const isReadOnly = effectiveViewer === "team_user" && !isCreator && isReviewer === false;

  const [teamMembers, setTeamMembers] = useState<Array<{ id: string; name: string; username: string; role?: string }>>([]);
  const [selectedReviewerIds, setSelectedReviewerIds] = useState<string[]>(
    Array.isArray(story.reviewer_ids) ? story.reviewer_ids : []
  );
  const [loadingTeam, setLoadingTeam] = useState(false);

  useEffect(() => {
    setValue(normalizeStory(story));
    setSelectedReviewerIds(Array.isArray(story.reviewer_ids) ? story.reviewer_ids : []);
  }, [story]);

  const projectId = (story as any).project_id;
  const [storyTasks, setStoryTasks] = useState<Task[]>([]);
  const [loadingTasks, setLoadingTasks] = useState(false);
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);

  const loadStoryTasks = useCallback(async () => {
    if (!storyId) return;
    setLoadingTasks(true);
    try {
      const res = await fetch(`/api/tasks?storyId=${storyId}`);
      const data = await res.json();
      if (data.tasks) {
        setStoryTasks(data.tasks);
      }
    } catch (err) {
      console.error("Failed to load story tasks:", err);
    } finally {
      setLoadingTasks(false);
    }
  }, [storyId]);

  useEffect(() => {
    loadStoryTasks();
  }, [loadStoryTasks]);
  useEffect(() => {
    if (!projectId) return;
    let active = true;
    setLoadingTeam(true);
    fetch(`/api/projects/${projectId}/team-members?forReviewers=false`)
      .then((r) => (r.ok ? r.json() : { teamMembers: [], members: [] }))
      .then((d) => {
        if (!active) return;
        const merged: Array<{
          id: string;
          name: string;
          username: string;
          role?: string;
          email?: string | null;
        }> = [];
        const seenIds = new Set<string>();
        const seenEmails = new Set<string>();
        const seenUsernames = new Set<string>();

        const pushUnique = (item: {
          id: string;
          name: string;
          username: string;
          role?: string;
          email?: string | null;
        }) => {
          const id = String(item.id);
          const email = item.email?.toLowerCase().trim();
          const username = item.username?.toLowerCase().trim();
          if (
            seenIds.has(id) ||
            (email && seenEmails.has(email)) ||
            (username && seenUsernames.has(username))
          ) {
            return;
          }
          seenIds.add(id);
          if (email) seenEmails.add(email);
          if (username) seenUsernames.add(username);
          merged.push(item);
        };

        for (const m of Array.isArray(d.members) ? d.members : []) {
          pushUnique({
            id: String(m.id),
            name: String(m.name || m.reqlyId || "Member"),
            username: String(m.reqlyId || m.email || m.name || "member"),
            role: m.role === "super_admin" ? "admin" : m.role || "member",
            email: m.email || null,
          });
        }
        for (const tu of Array.isArray(d.teamMembers) ? d.teamMembers : []) {
          pushUnique({
            id: String(tu.id),
            name: String(tu.name || tu.username || "Member"),
            username: String(tu.username || tu.email || tu.name || "member"),
            role: tu.role || "member",
            email: tu.email || null,
          });
        }
        setTeamMembers(merged);
      })
      .catch(() => { })
      .finally(() => {
        if (active) setLoadingTeam(false);
      });
    return () => {
      active = false;
    };
  }, [projectId]);

  const canManageReviewers =
    effectiveViewer === "freelancer" ||
    isCreator ||
    (Boolean(story.created_by_id) && story.created_by_id === currentUserId);

  const candidateReviewers = teamMembers;

  const isCandidateAssigned = (tm: { id: string; username: string; name?: string }) => {
    if (selectedReviewerIds.includes(tm.id)) return true;
    const uname = tm.username?.toLowerCase().trim();
    const nm = tm.name?.toLowerCase().trim();
    return (story.reviewers || []).some(
      (r) =>
        r.team_user_id === tm.id ||
        r.id === tm.id ||
        Boolean(uname && r.username && r.username.toLowerCase().trim() === uname) ||
        Boolean(nm && r.name && r.name.toLowerCase().trim() === nm)
    );
  };

  const matchedCandidate = candidateReviewers.find((tm) => isCandidateAssigned(tm));
  const currentStoryAssignee = (story.reviewers || [])[0];
  const assigneeOptions = [
    { value: "", label: "Unassigned" },
    ...candidateReviewers.map((tm) => ({
      value: tm.id,
      label: tm.name,
    })),
    ...(!matchedCandidate && currentStoryAssignee
      ? [
          {
            value: currentStoryAssignee.team_user_id || currentStoryAssignee.id,
            label: currentStoryAssignee.name || currentStoryAssignee.username || "Assigned member",
          },
        ]
      : []),
  ];

  const selectedAssigneeId =
    matchedCandidate?.id ||
    (currentStoryAssignee ? currentStoryAssignee.team_user_id || currentStoryAssignee.id : "") ||
    "";

  const handleAssigneeSelectChange = async (nextId: string) => {
    const prevIds = selectedReviewerIds;
    const prevSelectedId = prevIds[0] || selectedAssigneeId;
    setSelectedReviewerIds(nextId ? [nextId] : []);

    if (!storyId) return;

    try {
      const res = nextId
        ? await fetch(`/api/stories/${storyId}/reviewers`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ teamUserId: nextId }),
          })
        : prevSelectedId
        ? await fetch(
            `/api/stories/${storyId}/reviewers?teamUserId=${encodeURIComponent(prevSelectedId)}`,
            { method: "DELETE" }
          )
        : null;

      if (res && !res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || data.message || "Failed to update story assignee");
      }

      if (nextId && res) {
        const data = await res.json().catch(() => ({}));
        if (data?.teamUser?.id) {
          setSelectedReviewerIds([data.teamUser.id]);
        }
        const memberName = candidateReviewers.find((m) => m.id === nextId)?.name || "member";
        toast.success(`Assigned ${memberName} to story`);
      } else if (!nextId && prevSelectedId) {
        toast.success("Story unassigned");
      }
    } catch (e: any) {
      setSelectedReviewerIds(prevIds);
      toast.error(e.message || "Unable to update story assignee");
    }
  };

  useEffect(() => {
    if (!storyId) return;
    let active = true;
    fetch(`/api/stories/${storyId}/feedback`)
      .then((r) => (r.ok ? r.json() : { threads: [] }))
      .then((d) => {
        if (active && d.threads) {
          setThreads(d.threads);
          const openCount = d.threads.filter((t: any) => t.status === "open").length;
          if (openCount === 0 && value.status === "changes_requested") {
            setValue((v) => ({ ...v, status: "review" }));
            onFeedbackChange?.(storyId, "review");
          }
        }
      })
      .catch(() => { });
    return () => {
      active = false;
    };
  }, [storyId]);

  const handleThreadCreated = (t: FeedbackThread) => {
    setThreads((prev) => [...prev, t]);
    setValue((v) => ({ ...v, status: "changes_requested" }));
    onFeedbackChange?.(storyId, "changes_requested");
  };

  const handleThreadStatusUpdated = (
    threadId: string,
    nextStatus: FeedbackThreadStatus,
    syncResult?: any
  ) => {
    let computedStoryStatus: StoryStatus | undefined = syncResult?.status;

    setThreads((prev) => {
      const updated = prev.map((t) => (t.id === threadId ? { ...t, status: nextStatus } : t));
      const stillOpen = updated.filter((t) => t.status === "open").length;

      if (!computedStoryStatus) {
        if (stillOpen === 0) {
          if (value.status === "changes_requested") {
            computedStoryStatus = "review";
          }
        } else {
          if (value.status !== "approved" && value.status !== "in_development" && value.status !== "completed") {
            computedStoryStatus = "changes_requested";
          }
        }
      }

      return updated;
    });

    if (computedStoryStatus && computedStoryStatus !== value.status) {
      setValue((prev) => ({ ...prev, status: computedStoryStatus! }));
    }

    const finalStatus = computedStoryStatus || (value.status === "changes_requested" ? "review" : value.status);
    onFeedbackChange?.(storyId, finalStatus);
  };

  const updateList = (
    key: "acceptance_criteria" | "assumptions" | "clarifications",
    index: number,
    text: string
  ) =>
    setValue((v: any) => {
      const arr = Array.isArray(v[key]) ? (v[key] as string[]) : [];
      return {
        ...v,
        [key]: arr.map((x: string, i: number) => (i === index ? text : x)),
      };
    });

  const add = (key: "acceptance_criteria" | "assumptions" | "clarifications") =>
    setValue((v: any) => {
      const arr = Array.isArray(v[key]) ? (v[key] as string[]) : [];
      return {
        ...v,
        [key]: [...arr, ""],
      };
    });

  const remove = (
    key: "acceptance_criteria" | "assumptions" | "clarifications",
    index: number
  ) =>
    setValue((v: any) => {
      const arr = Array.isArray(v[key]) ? (v[key] as string[]) : [];
      return {
        ...v,
        [key]: arr.filter((_: string, i: number) => i !== index),
      };
    });

  const suggestedEpicExists = epics.some((e) => e.name === story.suggestedEpic);
  const openFeedbackCount = threads.filter((t) => t.status === "open").length;

  const assignedEpic = epics.find((e) => e.id === value.epic_id);
  const normalizedStatus = normalizeStoryStatus(value.status);
  const effectiveStatus: StoryLifecycleStatus = normalizedStatus;
  const statusLabel = `${(STORY_TYPE_CONFIG[value.story_type] ?? STORY_TYPE_CONFIG.feature).label} · ${getStoryStatusLabel(value.status)}`;
  const [savingStatus, setSavingStatus] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleSaveClick = async () => {
    if (saving) return;
    setSaving(true);
    try {
      await onSave({
        ...value,
        status: (value.status || "new") as StoryStatus,
        reviewer_ids: selectedReviewerIds,
      } as any);
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (newStatus: StoryStatus) => {
    if (isReadOnly || savingStatus) return;
    if (effectiveStatus === newStatus) return;

    const prevStatus = value.status;
    setValue((prev) => ({ ...prev, status: newStatus }));

    if (onStatusChange) {
      try {
        setSavingStatus(true);
        await onStatusChange(newStatus);
      } catch (err: any) {
        setValue((prev) => ({ ...prev, status: prevStatus }));
      } finally {
        setSavingStatus(false);
      }
      return;
    }

    if (storyId) {
      try {
        setSavingStatus(true);
        const res = await fetch(`/api/stories/${storyId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: newStatus }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to update story status");

        onFeedbackChange?.(storyId, newStatus);
        toast.success(
          `Story status updated to ${getStoryStatusLabel(newStatus)}`
        );
      } catch (err: any) {
        setValue((prev) => ({ ...prev, status: prevStatus }));
        toast.error(err.message || "Failed to update story status");
      } finally {
        setSavingStatus(false);
      }
    }
  };

  const renderTypeSelector = () => (
    <div className="space-y-1.5">
      <label className="block text-xs font-semibold uppercase tracking-wider text-[#64748B]">
        Story Type
      </label>
      <div className="inline-flex flex-wrap rounded-xl p-1 bg-[#F8F9FB] border border-[rgba(15,23,42,0.10)] gap-1">
        {(["feature", "bug", "test"] as StoryType[]).map((t) => {
          const active = value.story_type === t;
          return (
            <button
              key={t}
              type="button"
              disabled={isReadOnly}
              onClick={() => setValue((prev) => ({ ...prev, story_type: t }))}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                active
                  ? `${(STORY_TYPE_CONFIG[t] ?? STORY_TYPE_CONFIG.feature).badgeClass} border shadow-xs`
                  : "text-[#334155] hover:text-[#0F172A] hover:bg-white/60"
              }`}
            >
              {(STORY_TYPE_CONFIG[t] ?? STORY_TYPE_CONFIG.feature).label}
            </button>
          );
        })}
      </div>
    </div>
  );

  const renderStatusSelector = () => (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <label className="block text-xs font-semibold uppercase tracking-wider text-[#64748B]">
          Story Status
        </label>
        {savingStatus && (
          <span className="inline-flex items-center gap-1 text-[11px] text-[#F97316] font-medium animate-pulse">
            <Loader2 size={11} className="animate-spin" />
            Saving...
          </span>
        )}
      </div>
      {isReadOnly ? (
        <div className="flex items-center gap-2">
          <Badge variant={normalizedStatus} size="sm" />
          <span className="text-xs text-[#334155]">Read-only status</span>
        </div>
      ) : (
        <div className="inline-flex flex-wrap rounded-xl p-1 bg-[#F8F9FB] border border-[rgba(15,23,42,0.10)] gap-1">
          <button
            type="button"
            disabled={savingStatus}
            onClick={() => handleStatusChange("new")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
              effectiveStatus === "new"
                ? "bg-white text-sky-700 shadow-xs border border-sky-200/80 ring-1 ring-sky-500/10"
                : "text-[#334155] hover:text-[#0F172A] hover:bg-white/60"
            }`}
          >
            <Sparkles size={12} className={effectiveStatus === "new" ? "text-sky-600" : "text-[#64748B]"} />
            <span>New</span>
          </button>

          <button
            type="button"
            disabled={savingStatus}
            onClick={() => handleStatusChange("active")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
              effectiveStatus === "active"
                ? "bg-gradient-to-b from-[#FEF9EE] to-[#F5EAD4] text-[#C2410C] shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_1.5px_3px_rgba(120,80,15,0.12)] border border-[#F97316]/60"
                : "text-[#334155] hover:text-[#0F172A] hover:bg-white/60"
            }`}
          >
            <Clock size={12} className={effectiveStatus === "active" ? "text-[#F97316]" : "text-[#64748B]"} />
            <span>Active</span>
          </button>

          <button
            type="button"
            disabled={savingStatus}
            onClick={() => handleStatusChange("done")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
              effectiveStatus === "done"
                ? "bg-white text-[#059669] shadow-xs border border-[rgba(5,150,105,0.30)] ring-1 ring-[#059669]/15"
                : "text-[#334155] hover:text-[#0F172A] hover:bg-white/60"
            }`}
          >
            <CheckCircle2 size={12} className={effectiveStatus === "done" ? "text-[#059669]" : "text-[#64748B]"} />
            <span>Done</span>
          </button>

          <button
            type="button"
            disabled={savingStatus}
            onClick={() => handleStatusChange("not_a_bug")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
              effectiveStatus === "not_a_bug"
                ? "bg-zinc-500/20 text-zinc-100 shadow-xs border border-zinc-400/50 ring-1 ring-zinc-400/15"
                : "text-[#334155] hover:text-[#0F172A] hover:bg-white/60"
            }`}
          >
            <Ban size={12} className={effectiveStatus === "not_a_bug" ? "text-zinc-200" : "text-[#64748B]"} />
            <span>Not a Bug</span>
          </button>
        </div>
      )}
    </div>
  );

  const renderGitLinks = () => (
    <div className="space-y-3">
      <div>
        <label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#64748B] mb-1.5">
          <GitBranch size={13} className="text-[#C2410C]" />
          Feature Branch
        </label>
        {isReadOnly ? (
          story.feature_branch ? (
            <span
              className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-100 px-2.5 py-1.5"
              title={story.feature_branch}
            >
              <GitBranch size={12} className="shrink-0 text-[#334155]" />
              <span className="truncate font-mono text-xs text-[#0F172A]">{story.feature_branch}</span>
            </span>
          ) : (
            <p className="text-xs text-[#64748B]">No feature branch linked.</p>
          )
        ) : (
          <input
            type="text"
            value={value.feature_branch || ""}
            onChange={(e) => setValue((v) => ({ ...v, feature_branch: e.target.value }))}
            placeholder="e.g. feature/requirements-hierarchy-toggle"
            className="h-10 w-full rounded-xl border border-[rgba(15,23,42,0.11)] bg-white px-3.5 font-mono text-xs text-[#0F172A] placeholder-[#64748B] placeholder:font-sans outline-none transition focus:border-[#F97316] focus:ring-1 focus:ring-[rgba(249,115,22,0.14)]"
          />
        )}
      </div>

      <div>
        <label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#64748B] mb-1.5">
          <GitPullRequest size={13} className="text-[#C2410C]" />
          Pull Request
        </label>
        {isReadOnly ? (
          story.pull_request_url ? (
            <a
              href={story.pull_request_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-[rgba(110,84,148,0.16)] bg-[rgba(110,84,148,0.07)] px-2.5 py-1.5 text-xs font-medium text-[#6E5494] hover:bg-[rgba(110,84,148,0.14)] transition"
              title={story.pull_request_url}
            >
              <GitPullRequest size={12} className="shrink-0" />
              <span>Open pull request</span>
              <ExternalLink size={12} className="shrink-0" />
            </a>
          ) : (
            <p className="text-xs text-[#64748B]">No pull request linked.</p>
          )
        ) : (
          <input
            type="url"
            value={value.pull_request_url || ""}
            onChange={(e) => setValue((v) => ({ ...v, pull_request_url: e.target.value }))}
            placeholder="https://github.com/org/repo/pull/123"
            className="h-10 w-full rounded-xl border border-[rgba(15,23,42,0.11)] bg-white px-3.5 text-xs text-[#0F172A] placeholder-[#64748B] outline-none transition focus:border-[#F97316] focus:ring-1 focus:ring-[rgba(249,115,22,0.14)]"
          />
        )}
      </div>
    </div>
  );

  return (
    <div
      className={
        embedded
          ? "space-y-5 sm:space-y-6"
          : "rounded-[18px] border border-[rgba(15,23,42,0.08)] bg-white p-4 sm:p-7 shadow-[0_8px_30px_rgba(15,23,42,0.055)] space-y-5 sm:space-y-6"
      }
    >
      {/* Header */}
      <div
        className={
          layout === "standalone"
            ? "sticky top-0 z-20 -mx-5 sm:-mx-7 -mt-5 sm:-mt-7 px-5 sm:px-7 pt-4 pb-3.5 rounded-t-2xl flex flex-wrap items-center justify-between gap-3 border-b border-[#221E1A] bg-[#12100E]/95 backdrop-blur-md"
            : "flex flex-wrap items-start justify-between gap-3 border-b border-[rgba(15,23,42,0.06)] pb-4"
        }
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
              {assignedEpic ? `${assignedEpic.name}` : "REQUIREMENTS"}
            </span>
            {(story as Story).tracking_code && (
              <button
                type="button"
                onClick={() => {
                  const code = `#${(story as Story).tracking_code}`;
                  navigator.clipboard?.writeText(code);
                  toast.success(`Copied ${code}`);
                }}
                title="Click to copy tracking ID"
                className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold text-zinc-300 bg-[#1A1614] px-1.5 py-0.5 rounded border border-[#2C2621] hover:border-[#F97316]/50 hover:text-[#FDBA74] transition tabular-nums cursor-pointer"
              >
                #{(story as Story).tracking_code}
              </button>
            )}
            {openFeedbackCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[rgba(217,119,6,0.08)] px-2 py-0.5 text-[11px] font-semibold text-[#D97706] border border-[rgba(217,119,6,0.16)]">
                <MessageSquare size={11} />
                {openFeedbackCount} open feedback
              </span>
            )}
          </div>
          <h3 className="text-lg font-semibold tracking-tight text-[#0F172A] truncate">
            {value.title || "Untitled Story"}
          </h3>
          <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[#334155] font-medium">
            <span>{statusLabel}</span>
            {story.created_by_id && (
              <>
                <span className="opacity-40">•</span>
                <span>
                  Created by {teamMembers.find((tm) => tm.id === story.created_by_id)?.name || "Admin"}
                </span>
              </>
            )}
          </p>
        </div>

        {layout === "standalone" ? (
          <div className="flex flex-wrap items-center gap-2">
            {!embedded && (
              <Button variant="outline" size="sm" leftIcon={<ArrowLeft size={14} />} onClick={onCancel}>
                Back
              </Button>
            )}
            {assignedEpic && story.project_id && effectiveViewer === "team_user" && (
              <Link href={`/team?projectId=${story.project_id}&epicId=${assignedEpic.id}`}>
                <Button variant="outline" size="sm" leftIcon={<ExternalLink size={14} />}>
                  Go to Epic
                </Button>
              </Link>
            )}
            <Button
              variant="outline"
              size="sm"
              leftIcon={<Bot size={14} className="text-[#C2410C]" />}
              onClick={() => setAgentPromptOpen(true)}
              title="Convert this story implementation into an AI agent prompt"
            >
              AI Agent Prompt
            </Button>
            {onApprove && !isReadOnly && (
              <Button
                variant={isTeamApproved ? "secondary" : "primary"}
                size="sm"
                leftIcon={
                  <CheckCircle2
                    size={14}
                    className={isTeamApproved ? "text-[#059669]" : "text-white"}
                  />
                }
                onClick={() => onApprove(storyId!)}
                isLoading={approving}
              >
                {isTeamApproved ? "Team Approved" : "Approve for Team"}
              </Button>
            )}
            <Button
              variant="primary"
              size="sm"
              isLoading={saving}
              disabled={saving}
              onClick={handleSaveClick}
            >
              {saving ? "Saving..." : "Save changes"}
            </Button>
            {onDelete && (
              <Button
                variant="danger"
                size="sm"
                onClick={onDelete}
                aria-label="Delete story"
              >
                <Trash2 size={14} />
              </Button>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {storyId && projectId && (
              <button
                type="button"
                onClick={() => setTaskModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#C2410C] bg-[rgba(249,115,22,0.08)] hover:bg-[rgba(249,115,22,0.16)] border border-[rgba(249,115,22,0.20)] transition cursor-pointer shadow-2xs"
                title="Create a to-do task against this story"
              >
                <CheckSquare size={13} />
                <span className="hidden sm:inline">+ Task</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setAgentPromptOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#C2410C] bg-[rgba(249,115,22,0.08)] hover:bg-[rgba(249,115,22,0.16)] border border-[rgba(249,115,22,0.20)] transition cursor-pointer shadow-2xs"
              title="Convert to AI Agent Prompt for Cursor, Claude Code, Copilot, Antigravity"
            >
              <Bot size={13} />
              <span className="hidden sm:inline">AI Agent Prompt</span>
            </button>
            {!embedded && (
              <button
                type="button"
                onClick={onCancel}
                aria-label="Close story editor"
                className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-[#64748B] hover:bg-[#F1F5F9]/30 hover:text-[#0F172A] transition"
              >
                <X size={16} />
              </button>
            )}
          </div>
        )}
      </div>

      {layout === "standalone" ? (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.75fr)_minmax(340px,1fr)] gap-6 xl:gap-8 mt-6 items-start">
          <div className="space-y-5 sm:space-y-6">
            {/* Read-Only Warning Banner */}
            {isReadOnly && (
              <div className="rounded-xl border border-amber-200/80 bg-amber-50/70 p-3.5 flex items-start gap-2.5 text-xs text-amber-900">
                <AlertCircle size={15} className="shrink-0 text-amber-600 mt-0.5" />
                <div>
                  <span className="font-semibold">Read-only access: </span>
                  You are viewing this story as a non-reviewer team member. You can inspect criteria, assumptions, clarifications, and discussions, but only assigned reviewers can participate in discussions, request changes, or approve.
                </div>
              </div>
            )}

            {/* Story Title */}
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#64748B] mb-1.5">
                Story Title
              </label>
              <input
                type="text"
                value={value.title}
                onChange={(e) => setValue({ ...value, title: e.target.value })}
                placeholder="e.g. Manage User Profile"
                className="h-10 w-full rounded-xl border border-slate-300/90 bg-white px-3.5 text-sm font-medium text-[#0F172A] placeholder-[#64748B] shadow-2xs outline-none transition focus:border-[#F97316] focus:ring-2 focus:ring-[#F97316]/20 focus:shadow-xs"
              />
            </div>

            {/* Story Description */}
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#64748B] mb-1.5">
                Description
              </label>
              <Textarea
                rows={3}
                value={value.description}
                onChange={(e) => setValue({ ...value, description: e.target.value })}
                placeholder="Describe the user capability and business value..."
                className="w-full rounded-xl border border-slate-300/90 bg-white p-3 text-sm text-[#0F172A] placeholder-[#64748B] shadow-2xs outline-none transition focus:border-[#F97316] focus:ring-2 focus:ring-[#F97316]/20 focus:shadow-xs"
              />
            </div>

            {/* 1. Acceptance Criteria */}
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <h4 className="text-sm font-semibold text-[#0F172A] tracking-tight">
                    Acceptance Criteria
                  </h4>
                  <p className="text-xs text-[#334155]">
                    Precise testable statements for client validation and sign-off.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => add("acceptance_criteria")}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[#C2410C] hover:bg-[rgba(249,115,22,0.08)] transition shrink-0 whitespace-nowrap cursor-pointer"
                >
                  <Plus size={13} />
                  <span>Add criterion</span>
                </button>
              </div>

              <div className="space-y-2.5">
                {((Array.isArray(value.acceptance_criteria) ? value.acceptance_criteria : []) as string[]).map((item: string, i: number) => {
                  const itemId = `ac-${i}`;
                  return (
                    <div
                      key={i}
                      className="rounded-xl border border-[rgba(15,23,42,0.08)] bg-[#F8F9FB] p-3 transition focus-within:border-[#F97316] focus-within:bg-white"
                    >
                      <div className="flex items-start gap-2.5">
                        <span className="font-mono text-[11px] font-bold text-[#C2410C] bg-gradient-to-b from-[#FEF9EE] to-[#F5EAD4] border border-[#F97316]/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.8),0_1px_2px_rgba(120,80,15,0.06)] rounded px-1.5 py-0.5 shrink-0 mt-0.5">
                          {String(i + 1).padStart(2, "0")}
                        </span>
                        <Textarea
                          rows={1}
                          value={item}
                          onChange={(e) => updateList("acceptance_criteria", i, e.target.value)}
                          placeholder="Describe specific validation or behavior..."
                          containerClassName="flex-1 min-w-0"
                          className="w-full text-xs sm:text-sm text-[#0F172A] placeholder-[#64748B] bg-transparent outline-none leading-relaxed"
                          actionSlot={
                            <button
                              type="button"
                              onClick={() => remove("acceptance_criteria", i)}
                              aria-label="Remove criterion"
                              className="grid h-7 w-7 place-items-center rounded-lg text-[#64748B] hover:bg-rose-50/80 hover:text-[#E11D48] transition cursor-pointer"
                            >
                              <Trash2 size={13} />
                            </button>
                          }
                        />
                      </div>

                      {storyId && (
                        <div className="mt-1.5 pl-8">
                          <ContextualFeedbackThread
                            storyId={storyId}
                            sectionType="acceptance_criteria"
                            itemId={itemId}
                            itemText={item}
                            pointNumber={i}
                            actionLabel="Discuss criterion"
                            viewerType={effectiveViewer}
                            viewerId={currentUserId}
                            isReadOnly={isReadOnly}
                            threads={threads}
                            onThreadCreated={handleThreadCreated}
                            onMessageAdded={(tid, m) => {
                              setThreads((prev) =>
                                prev.map((t) =>
                                  t.id === tid ? { ...t, messages: [...t.messages, m] } : t
                                )
                              );
                              onFeedbackChange?.();
                            }}
                            onStatusUpdated={handleThreadStatusUpdated}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* 2. Assumptions */}
            <section className="space-y-3 pt-2">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <h4 className="text-sm font-semibold text-[#0F172A] tracking-tight">
                    Assumptions
                  </h4>
                  <p className="text-xs text-[#334155]">
                    Underlying technical or product expectations.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => add("assumptions")}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[#C2410C] hover:bg-[rgba(249,115,22,0.08)] transition shrink-0 whitespace-nowrap cursor-pointer"
                >
                  <Plus size={13} />
                  <span>Add assumption</span>
                </button>
              </div>

              <div className="space-y-2">
                {((Array.isArray(value.assumptions) ? value.assumptions : []) as string[]).map((item: string, i: number) => {
                  const itemId = `assump-${i}`;
                  return (
                    <div
                      key={i}
                      className="rounded-xl border border-[rgba(15,23,42,0.08)] bg-[#F8F9FB] p-2.5 transition focus-within:border-[#F97316] focus-within:bg-white"
                    >
                      <div className="flex items-start gap-2">
                        <span className="text-[#64748B] font-bold text-sm shrink-0 mt-0.5">•</span>
                        <Textarea
                          rows={1}
                          value={item}
                          onChange={(e) => updateList("assumptions", i, e.target.value)}
                          placeholder="e.g. Users already have an account."
                          containerClassName="flex-1 min-w-0"
                          className="w-full text-xs sm:text-sm text-[#0F172A] placeholder-[#64748B] bg-transparent outline-none leading-relaxed"
                          actionSize="sm"
                          actionSlot={
                            <button
                              type="button"
                              onClick={() => remove("assumptions", i)}
                              aria-label="Remove assumption"
                              className="grid h-6 w-6 place-items-center rounded text-[#64748B] hover:bg-rose-50/80 hover:text-[#E11D48] transition cursor-pointer"
                            >
                              <Trash2 size={12} />
                            </button>
                          }
                        />
                      </div>

                      {storyId && (
                        <div className="mt-1 pl-4">
                          <ContextualFeedbackThread
                            storyId={storyId}
                            sectionType="assumption"
                            itemId={itemId}
                            itemText={item}
                            pointNumber={i}
                            actionLabel="Discuss"
                            viewerType={effectiveViewer}
                            viewerId={currentUserId}
                            threads={threads}
                            onThreadCreated={handleThreadCreated}
                            onMessageAdded={(tid, m) => {
                              setThreads((prev) =>
                                prev.map((t) =>
                                  t.id === tid ? { ...t, messages: [...t.messages, m] } : t
                                )
                              );
                              onFeedbackChange?.();
                            }}
                            onStatusUpdated={handleThreadStatusUpdated}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* 3. Clarifications */}
            <section className="space-y-3 pt-2">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <h4 className="text-sm font-semibold text-[#0F172A] tracking-tight">
                    Clarifications & Open Questions
                  </h4>
                  <p className="text-xs text-[#334155]">
                    Questions awaiting client answers or team decisions.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => add("clarifications")}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[#D97706] hover:bg-[rgba(217,119,6,0.08)] transition shrink-0 whitespace-nowrap cursor-pointer"
                >
                  <Plus size={13} />
                  <span>Add clarification</span>
                </button>
              </div>

              <div className="space-y-2">
                {((Array.isArray(value.clarifications) ? value.clarifications : []) as string[]).map((item: string, i: number) => {
                  const itemId = `clarif-${i}`;
                  return (
                    <div
                      key={i}
                      className="rounded-xl border border-[rgba(217,119,6,0.16)] bg-[rgba(217,119,6,0.04)] p-2.5 transition focus-within:border-[#D97706] focus-within:bg-white"
                    >
                      <div className="flex items-start gap-2">
                        <HelpCircle size={14} className="text-[#D97706] shrink-0 mt-1" />
                        <Textarea
                          rows={1}
                          value={item}
                          onChange={(e) => updateList("clarifications", i, e.target.value)}
                          placeholder="e.g. Should email changes require verification?"
                          containerClassName="flex-1 min-w-0"
                          className="w-full text-xs sm:text-sm text-[#0F172A] placeholder-[#64748B] bg-transparent outline-none leading-relaxed"
                          actionSize="sm"
                          actionSlot={
                            <button
                              type="button"
                              onClick={() => remove("clarifications", i)}
                              aria-label="Remove clarification"
                              className="grid h-6 w-6 place-items-center rounded text-[#64748B] hover:bg-rose-50/80 hover:text-[#E11D48] transition cursor-pointer"
                            >
                              <Trash2 size={12} />
                            </button>
                          }
                        />
                      </div>

                      {storyId && (
                        <div className="mt-1 pl-5">
                          <ContextualFeedbackThread
                            storyId={storyId}
                            sectionType="clarification"
                            itemId={itemId}
                            itemText={item}
                            pointNumber={i}
                            actionLabel="Respond"
                            viewerType={effectiveViewer}
                            viewerId={currentUserId}
                            isReadOnly={isReadOnly}
                            threads={threads}
                            onThreadCreated={handleThreadCreated}
                            onMessageAdded={(tid, m) => {
                              setThreads((prev) =>
                                prev.map((t) =>
                                  t.id === tid ? { ...t, messages: [...t.messages, m] } : t
                                )
                              );
                              onFeedbackChange?.();
                            }}
                            onStatusUpdated={handleThreadStatusUpdated}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* General Story Feedback section */}
            {storyId && (
              <div className="rounded-xl border border-[rgba(15,23,42,0.08)] bg-[#F8F9FB] p-4">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-[#0F172A] mb-1">
                  General Feedback & Story Discussion
                </h4>
                <p className="text-xs text-[#334155] mb-2">
                  Non-point specific collaboration or broad change requests.
                </p>
                <ContextualFeedbackThread
                  storyId={storyId}
                  sectionType="general"
                  itemId={null}
                  itemText={null}
                  actionLabel="Add general note"
                  viewerType={effectiveViewer}
                  viewerId={currentUserId}
                  isReadOnly={isReadOnly}
                  threads={threads}
                  onThreadCreated={handleThreadCreated}
                  onMessageAdded={(tid, m) => {
                    setThreads((prev) =>
                      prev.map((t) =>
                        t.id === tid ? { ...t, messages: [...t.messages, m] } : t
                      )
                    );
                    onFeedbackChange?.();
                  }}
                  onStatusUpdated={handleThreadStatusUpdated}
                />
              </div>
            )}

          </div>
          <div className="space-y-5 sm:space-y-6">
            {/* Story Type & Status Control */}
            {renderTypeSelector()}
            {renderStatusSelector()}

            {/* Module Assignment */}
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#64748B] mb-1.5">
                Assigned Module
              </label>
              <SearchableSelect
                value={value.epic_id || ""}
                onChange={(val) =>
                  setValue({ ...value, epic_id: val || null })
                }
                placeholder="No Module assigned (Uncategorized)"
                searchPlaceholder="Search modules..."
                ariaLabel="Assigned module"
                size="md"
                fullWidth
                options={[
                  { value: "", label: "No Module assigned (Uncategorized)" },
                  ...epics.map((epic) => ({
                    value: epic.id,
                    label: epic.name,
                  })),
                ]}
              />
              {story.suggestedEpic && !suggestedEpicExists && (
                <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-[rgba(249,115,22,0.15)] bg-[rgba(249,115,22,0.06)] p-2.5 text-xs text-[#C2410C]">
                  <span>
                    Suggested Epic: <strong>{story.suggestedEpic}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => onCreateEpic(story.suggestedEpic!)}
                    className="font-medium text-[#C2410C] hover:underline shrink-0"
                  >
                    + Create Epic
                  </button>
                </div>
              )}
            </div>

            {/* Feature Branch & Pull Request */}
            {renderGitLinks()}

            {/* Story Reviewers Section */}
            {projectId && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                    Assigned
                  </label>
                  <span className="text-xs text-[#334155]">
                    {selectedReviewerIds.length} assigned
                  </span>
                </div>
                <p className="text-xs text-[#334155]">
                  Only assigned members can discuss, request changes, and approve this story.
                </p>

                {canManageReviewers ? (
                  loadingTeam ? (
                    <p className="text-xs text-[#64748B]">Loading team members...</p>
                  ) : candidateReviewers.length === 0 ? (
                    <p className="text-xs text-[#334155]">
                      No team members found in this project yet.
                    </p>
                  ) : (
                    <SearchableSelect
                      value={selectedAssigneeId}
                      onChange={handleAssigneeSelectChange}
                      placeholder="Unassigned"
                      searchPlaceholder="Search members..."
                      ariaLabel="Assigned member"
                      size="md"
                      fullWidth
                      options={assigneeOptions}
                    />
                  )
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {selectedReviewerIds.length > 0 ? (
                      selectedReviewerIds.map((rid) => {
                        const tm =
                          teamMembers.find((m) => m.id === rid) ||
                          (story.reviewers || []).find(
                            (r: any) => r.user_id === rid || r.id === rid || r.team_user_id === rid
                          );
                        if (!tm) return null;
                        return (
                          <span
                            key={rid}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[rgba(15,23,42,0.12)] bg-white px-2.5 py-1 text-xs text-[#0F172A]"
                          >
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                            <span>{tm.name}</span>
                            {tm.username && (
                              <span className="text-[10px] text-[#334155]">(@{tm.username})</span>
                            )}

                          </span>
                        );
                      })
                    ) : (
                      <span className="text-xs text-[#64748B] italic">No reviewers assigned</span>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Linked Tasks Against This Story */}
            {storyId && projectId && (
              <div className="space-y-2.5 rounded-xl border border-[rgba(15,23,42,0.11)] bg-[#F8F9FB] p-3.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <CheckSquare size={14} className="text-[#C2410C]" />
                    <label className="text-xs font-bold uppercase tracking-wider text-[#0F172A]">
                      Story Tasks
                    </label>
                    <span className="rounded-full bg-[rgba(249,115,22,0.12)] px-2 py-0.2 text-[10px] font-bold text-[#C2410C]">
                      {storyTasks.length}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTaskModalOpen(true)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#C2410C] hover:underline"
                  >
                    <Plus size={12} /> Add Task
                  </button>
                </div>

                {loadingTasks ? (
                  <p className="text-xs text-[#64748B]">Loading tasks...</p>
                ) : storyTasks.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-[rgba(15,23,42,0.1)] p-3 text-center">
                    <p className="text-xs text-[#334155]">No tasks created against this story yet.</p>
                    <button
                      type="button"
                      onClick={() => setTaskModalOpen(true)}
                      className="mt-1 text-xs font-semibold text-[#C2410C] hover:underline inline-flex items-center gap-1"
                    >
                      <Plus size={11} /> Create first task
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {storyTasks.map((t) => (
                      <div
                        key={t.id}
                        onClick={() => setSelectedTaskId(t.id)}
                        className="rounded-lg border border-[rgba(15,23,42,0.08)] bg-white p-2.5 hover:border-[#F97316]/40 transition cursor-pointer flex items-center justify-between gap-2"
                      >
                        <div className="flex flex-col min-w-0">
                          <span className={`text-xs font-semibold text-[#0F172A] truncate ${t.status === "done" ? "line-through text-zinc-400" : ""}`}>
                            {t.title}
                          </span>
                          <span className="text-[10px] text-[#334155] flex items-center gap-1.5 mt-0.5">
                            {t.assignee_name ? (
                              <span className="font-medium text-[#0F172A]">
                                {t.assignee_name}
                              </span>
                            ) : (
                              <span className="text-[#64748B] italic">Unassigned</span>
                            )}
                            {t.due_date && <span>• Due {new Date(t.due_date).toLocaleDateString([], { month: "short", day: "numeric" })}</span>}
                          </span>
                        </div>
                        <span className="rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider bg-zinc-100 text-zinc-700 shrink-0">
                          {t.status.replace("_", " ")}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Story Attachments */}
            {storyId && (
              <StoryAttachmentsSection
                storyId={storyId}
                readOnly={isReadOnly}
              />
            )}

            {/* Story History & Audit */}
            {storyId && (
              <HistoryTimeline
                entityType="story"
                entityId={storyId}
                refreshKey={`${(story as { updated_at?: string }).updated_at || story.status}-${threads.reduce((sum, t) => sum + 1 + (t.messages?.length || 0), 0)}`}
                collapsible
                defaultOpen={false}
              />
            )}

          </div>
        </div>
      ) : (
        <div className="space-y-4 mt-4">
          {/* Read-Only Warning Banner */}
          {isReadOnly && (
            <div className="rounded-xl border border-amber-200/80 bg-amber-50/70 p-3.5 flex items-start gap-2.5 text-xs text-amber-900">
              <AlertCircle size={15} className="shrink-0 text-amber-600 mt-0.5" />
              <div>
                <span className="font-semibold">Read-only access: </span>
                You are viewing this story as a non-reviewer team member. You can inspect criteria, assumptions, clarifications, and discussions, but only assigned reviewers can participate in discussions, request changes, or approve.
              </div>
            </div>
          )}

          {/* Task Reference chip (when bug was raised from a task) */}
          {(() => {
            const meta = `${story.raw_requirement || ""}\n${story.description || ""}`;
            const taskIdMatch = meta.match(/taskId=([0-9a-f-]{36})/i);
            const quotedMatch = meta.match(
              /raised from Task:\s*"([^"]+)"\s*\(([0-9a-f-]{36})\)/i
            );
            const plainMatch = meta.match(
              /Raised from task:\s*([^(|\n]+?)\s*\(([0-9a-f-]{36})\)/i
            );
            const codeMatch = meta.match(/TaskCode:\s*#?(\d{6})/i);
            const refTaskCode = codeMatch?.[1] || "";
            const refTaskId =
              quotedMatch?.[2] || plainMatch?.[2] || taskIdMatch?.[1] || "";
            const refTaskTitle = (
              quotedMatch?.[1] ||
              plainMatch?.[1] ||
              ""
            ).trim();
            if (!refTaskId && !refTaskTitle && !refTaskCode) return null;
            const href =
              projectId && refTaskId
                ? `/project/${projectId}?taskId=${encodeURIComponent(refTaskId)}`
                : null;
            const inner = (
              <>
                <CheckSquare size={10} className="text-rose-400 shrink-0" />
                <span className={refTaskCode ? "font-mono tabular-nums" : "truncate"}>
                  {refTaskCode ? `#${refTaskCode}` : refTaskTitle || "Linked task"}
                </span>
                {href && <ExternalLink size={10} className="text-rose-300/80 shrink-0" />}
              </>
            );
            return (
              <div className="flex justify-end -mt-1">
                {href ? (
                  <Link
                    href={href}
                    className="inline-flex max-w-[220px] items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[10px] font-medium text-rose-200 hover:bg-rose-500/18 hover:border-rose-400/50 transition"
                    title={refTaskTitle ? `Task: ${refTaskTitle}` : "Open referenced task"}
                  >
                    {inner}
                  </Link>
                ) : (
                  <div
                    className="inline-flex max-w-[220px] items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[10px] font-medium text-rose-200"
                    title={refTaskTitle ? `Task: ${refTaskTitle}` : undefined}
                  >
                    {inner}
                  </div>
                )}
              </div>
            );
          })()}

          {/* Story Type & Status Control (compact single row) */}
          <div className="flex flex-wrap items-end justify-between gap-3">
            {renderTypeSelector()}
            {renderStatusSelector()}
          </div>

          {/* Module Assignment */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#64748B] mb-1.5">
              Assigned Module
            </label>
            <SearchableSelect
              value={value.epic_id || ""}
              onChange={(val) =>
                setValue({ ...value, epic_id: val || null })
              }
              placeholder="No Module assigned (Uncategorized)"
              searchPlaceholder="Search modules..."
              ariaLabel="Assigned module"
              size="md"
              fullWidth
              options={[
                { value: "", label: "No Module assigned (Uncategorized)" },
                ...epics.map((epic) => ({
                  value: epic.id,
                  label: epic.name,
                })),
              ]}
            />
            {story.suggestedEpic && !suggestedEpicExists && (
              <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-[rgba(249,115,22,0.15)] bg-[rgba(249,115,22,0.06)] p-2.5 text-xs text-[#C2410C]">
                <span>
                  Suggested Epic: <strong>{story.suggestedEpic}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => onCreateEpic(story.suggestedEpic!)}
                  className="font-medium text-[#C2410C] hover:underline shrink-0"
                >
                  + Create Epic
                </button>
              </div>
            )}
          </div>

          {/* Story Title */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#64748B] mb-1.5">
              Story Title
            </label>
            <input
              type="text"
              value={value.title}
              onChange={(e) => setValue({ ...value, title: e.target.value })}
              placeholder="e.g. Manage User Profile"
              className="h-10 w-full rounded-xl border border-slate-300/90 bg-white px-3.5 text-sm font-medium text-[#0F172A] placeholder-[#64748B] shadow-2xs outline-none transition focus:border-[#F97316] focus:ring-2 focus:ring-[#F97316]/20 focus:shadow-xs"
            />
          </div>

          {/* Story Description */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#64748B] mb-1.5">
              Description
            </label>
            <Textarea
              rows={3}
              value={value.description}
              onChange={(e) => setValue({ ...value, description: e.target.value })}
              placeholder="Describe the user capability and business value..."
              className="w-full rounded-xl border border-slate-300/90 bg-white p-3 text-sm text-[#0F172A] placeholder-[#64748B] shadow-2xs outline-none transition focus:border-[#F97316] focus:ring-2 focus:ring-[#F97316]/20 focus:shadow-xs"
            />
          </div>

          {/* Story Reviewers Section */}
          {projectId && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                  Assigned
                </label>
                <span className="text-xs text-[#334155]">
                  {selectedReviewerIds.length} assigned
                </span>
              </div>
              <p className="text-xs text-[#334155]">
                Only assigned members can discuss, request changes, and approve this story.
              </p>

              {canManageReviewers ? (
                loadingTeam ? (
                  <p className="text-xs text-[#64748B]">Loading team members...</p>
                ) : candidateReviewers.length === 0 ? (
                  <p className="text-xs text-[#334155]">
                    No team members found in this project yet.
                  </p>
                ) : (
                  <SearchableSelect
                    value={selectedAssigneeId}
                    onChange={handleAssigneeSelectChange}
                    placeholder="Unassigned"
                    searchPlaceholder="Search members..."
                    ariaLabel="Assigned member"
                    size="md"
                    fullWidth
                    options={assigneeOptions}
                  />
                )
              ) : (
                <div className="flex flex-wrap gap-2">
                  {selectedReviewerIds.length > 0 ? (
                    selectedReviewerIds.map((rid) => {
                      const tm =
                        teamMembers.find((m) => m.id === rid) ||
                        (story.reviewers || []).find(
                          (r: any) => r.user_id === rid || r.id === rid || r.team_user_id === rid
                        );
                      if (!tm) return null;
                      return (
                        <span
                          key={rid}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[rgba(15,23,42,0.12)] bg-white px-2.5 py-1 text-xs text-[#0F172A]"
                        >
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                          <span>{tm.name}</span>
                          {tm.username && (
                            <span className="text-[10px] text-[#334155]">(@{tm.username})</span>
                          )}
                          {tm.role && tm.role !== "member" && (
                            <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[9px] uppercase tracking-wider font-semibold text-zinc-600 border border-zinc-200">
                              {tm.role}
                            </span>
                          )}
                        </span>
                      );
                    })
                  ) : (
                    <span className="text-xs text-[#64748B] italic">No reviewers assigned</span>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="border-t border-[rgba(15,23,42,0.06)] my-4" />
          {/* 1. Acceptance Criteria */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h4 className="text-sm font-semibold text-[#0F172A] tracking-tight">
                  Acceptance Criteria
                </h4>
                <p className="text-xs text-[#334155]">
                  Precise testable statements for client validation and sign-off.
                </p>
              </div>
              <button
                type="button"
                onClick={() => add("acceptance_criteria")}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[#C2410C] hover:bg-[rgba(249,115,22,0.08)] transition shrink-0 whitespace-nowrap cursor-pointer"
              >
                <Plus size={13} />
                <span>Add criterion</span>
              </button>
            </div>

            <div className="space-y-2.5">
              {((Array.isArray(value.acceptance_criteria) ? value.acceptance_criteria : []) as string[]).map((item: string, i: number) => {
                const itemId = `ac-${i}`;
                return (
                  <div
                    key={i}
                    className="rounded-xl border border-[rgba(15,23,42,0.08)] bg-[#F8F9FB] p-3 transition focus-within:border-[#F97316] focus-within:bg-white"
                  >
                    <div className="flex items-start gap-2.5">
                      <span className="font-mono text-[11px] font-bold text-[#C2410C] bg-gradient-to-b from-[#FEF9EE] to-[#F5EAD4] border border-[#F97316]/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.8),0_1px_2px_rgba(120,80,15,0.06)] rounded px-1.5 py-0.5 shrink-0 mt-0.5">
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      <Textarea
                        rows={1}
                        value={item}
                        onChange={(e) => updateList("acceptance_criteria", i, e.target.value)}
                        placeholder="Describe specific validation or behavior..."
                        containerClassName="flex-1 min-w-0"
                        className="w-full text-xs sm:text-sm text-[#0F172A] placeholder-[#64748B] bg-transparent outline-none leading-relaxed"
                        actionSlot={
                          <button
                            type="button"
                            onClick={() => remove("acceptance_criteria", i)}
                            aria-label="Remove criterion"
                            className="grid h-7 w-7 place-items-center rounded-lg text-[#64748B] hover:bg-rose-50/80 hover:text-[#E11D48] transition cursor-pointer"
                          >
                            <Trash2 size={13} />
                          </button>
                        }
                      />
                    </div>

                    {storyId && (
                      <div className="mt-1.5 pl-8">
                        <ContextualFeedbackThread
                          storyId={storyId}
                          sectionType="acceptance_criteria"
                          itemId={itemId}
                          itemText={item}
                          pointNumber={i}
                          actionLabel="Discuss criterion"
                          viewerType={effectiveViewer}
                          viewerId={currentUserId}
                          isReadOnly={isReadOnly}
                          threads={threads}
                          onThreadCreated={handleThreadCreated}
                          onMessageAdded={(tid, m) => {
                            setThreads((prev) =>
                              prev.map((t) =>
                                t.id === tid ? { ...t, messages: [...t.messages, m] } : t
                              )
                            );
                            onFeedbackChange?.();
                          }}
                          onStatusUpdated={handleThreadStatusUpdated}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* 2. Assumptions */}
          <section className="space-y-3 pt-2">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h4 className="text-sm font-semibold text-[#0F172A] tracking-tight">
                  Assumptions
                </h4>
                <p className="text-xs text-[#334155]">
                  Underlying technical or product expectations.
                </p>
              </div>
              <button
                type="button"
                onClick={() => add("assumptions")}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[#C2410C] hover:bg-[rgba(249,115,22,0.08)] transition shrink-0 whitespace-nowrap cursor-pointer"
              >
                <Plus size={13} />
                <span>Add assumption</span>
              </button>
            </div>

            <div className="space-y-2">
              {((Array.isArray(value.assumptions) ? value.assumptions : []) as string[]).map((item: string, i: number) => {
                const itemId = `assump-${i}`;
                return (
                  <div
                    key={i}
                    className="rounded-xl border border-[rgba(15,23,42,0.08)] bg-[#F8F9FB] p-2.5 transition focus-within:border-[#F97316] focus-within:bg-white"
                  >
                    <div className="flex items-start gap-2">
                      <span className="text-[#64748B] font-bold text-sm shrink-0 mt-0.5">•</span>
                      <Textarea
                        rows={1}
                        value={item}
                        onChange={(e) => updateList("assumptions", i, e.target.value)}
                        placeholder="e.g. Users already have an account."
                        containerClassName="flex-1 min-w-0"
                        className="w-full text-xs sm:text-sm text-[#0F172A] placeholder-[#64748B] bg-transparent outline-none leading-relaxed"
                        actionSize="sm"
                        actionSlot={
                          <button
                            type="button"
                            onClick={() => remove("assumptions", i)}
                            aria-label="Remove assumption"
                            className="grid h-6 w-6 place-items-center rounded text-[#64748B] hover:bg-rose-50/80 hover:text-[#E11D48] transition cursor-pointer"
                          >
                            <Trash2 size={12} />
                          </button>
                        }
                      />
                    </div>

                    {storyId && (
                      <div className="mt-1 pl-4">
                        <ContextualFeedbackThread
                          storyId={storyId}
                          sectionType="assumption"
                          itemId={itemId}
                          itemText={item}
                          pointNumber={i}
                          actionLabel="Discuss"
                          viewerType={effectiveViewer}
                          viewerId={currentUserId}
                          threads={threads}
                          onThreadCreated={handleThreadCreated}
                          onMessageAdded={(tid, m) => {
                            setThreads((prev) =>
                              prev.map((t) =>
                                t.id === tid ? { ...t, messages: [...t.messages, m] } : t
                              )
                            );
                            onFeedbackChange?.();
                          }}
                          onStatusUpdated={handleThreadStatusUpdated}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* 3. Clarifications */}
          <section className="space-y-3 pt-2">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h4 className="text-sm font-semibold text-[#0F172A] tracking-tight">
                  Clarifications & Open Questions
                </h4>
                <p className="text-xs text-[#334155]">
                  Questions awaiting client answers or team decisions.
                </p>
              </div>
              <button
                type="button"
                onClick={() => add("clarifications")}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[#D97706] hover:bg-[rgba(217,119,6,0.08)] transition shrink-0 whitespace-nowrap cursor-pointer"
              >
                <Plus size={13} />
                <span>Add clarification</span>
              </button>
            </div>

            <div className="space-y-2">
              {((Array.isArray(value.clarifications) ? value.clarifications : []) as string[]).map((item: string, i: number) => {
                const itemId = `clarif-${i}`;
                return (
                  <div
                    key={i}
                    className="rounded-xl border border-[rgba(217,119,6,0.16)] bg-[rgba(217,119,6,0.04)] p-2.5 transition focus-within:border-[#D97706] focus-within:bg-white"
                  >
                    <div className="flex items-start gap-2">
                      <HelpCircle size={14} className="text-[#D97706] shrink-0 mt-1" />
                      <Textarea
                        rows={1}
                        value={item}
                        onChange={(e) => updateList("clarifications", i, e.target.value)}
                        placeholder="e.g. Should email changes require verification?"
                        containerClassName="flex-1 min-w-0"
                        className="w-full text-xs sm:text-sm text-[#0F172A] placeholder-[#64748B] bg-transparent outline-none leading-relaxed"
                        actionSize="sm"
                        actionSlot={
                          <button
                            type="button"
                            onClick={() => remove("clarifications", i)}
                            aria-label="Remove clarification"
                            className="grid h-6 w-6 place-items-center rounded text-[#64748B] hover:bg-rose-50/80 hover:text-[#E11D48] transition cursor-pointer"
                          >
                            <Trash2 size={12} />
                          </button>
                        }
                      />
                    </div>

                    {storyId && (
                      <div className="mt-1 pl-5">
                        <ContextualFeedbackThread
                          storyId={storyId}
                          sectionType="clarification"
                          itemId={itemId}
                          itemText={item}
                          pointNumber={i}
                          actionLabel="Respond"
                          viewerType={effectiveViewer}
                          viewerId={currentUserId}
                          isReadOnly={isReadOnly}
                          threads={threads}
                          onThreadCreated={handleThreadCreated}
                          onMessageAdded={(tid, m) => {
                            setThreads((prev) =>
                              prev.map((t) =>
                                t.id === tid ? { ...t, messages: [...t.messages, m] } : t
                              )
                            );
                            onFeedbackChange?.();
                          }}
                          onStatusUpdated={handleThreadStatusUpdated}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* General Story Feedback section */}
          {storyId && (
            <div className="rounded-xl border border-[rgba(15,23,42,0.08)] bg-[#F8F9FB] p-4">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-[#0F172A] mb-1">
                General Feedback & Story Discussion
              </h4>
              <p className="text-xs text-[#334155] mb-2">
                Non-point specific collaboration or broad change requests.
              </p>
              <ContextualFeedbackThread
                storyId={storyId}
                sectionType="general"
                itemId={null}
                itemText={null}
                actionLabel="Add general note"
                viewerType={effectiveViewer}
                viewerId={currentUserId}
                isReadOnly={isReadOnly}
                threads={threads}
                onThreadCreated={handleThreadCreated}
                onMessageAdded={(tid, m) => {
                  setThreads((prev) =>
                    prev.map((t) =>
                      t.id === tid ? { ...t, messages: [...t.messages, m] } : t
                    )
                  );
                  onFeedbackChange?.();
                }}
                onStatusUpdated={handleThreadStatusUpdated}
              />
            </div>
          )}

          {/* Story Attachments */}
          {storyId && (
            <StoryAttachmentsSection
              storyId={storyId}
              readOnly={isReadOnly}
            />
          )}

          {/* Story History & Audit */}
          {storyId && (
            <HistoryTimeline
              entityType="story"
              entityId={storyId}
              refreshKey={`${(story as { updated_at?: string }).updated_at || story.status}-${threads.reduce((sum, t) => sum + 1 + (t.messages?.length || 0), 0)}`}
              collapsible
              defaultOpen={false}
            />
          )}

        </div>
      )}

      {/* Action Footer */}
      {layout === "sidebar" && (
        <div
          className={
            embedded
              ? "reqly-story-footer sticky bottom-0 z-20 -mx-4 sm:-mx-6 px-4 sm:px-6 py-3.5 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-3 border-t border-[#221E1A] bg-[#0B0A09]/95 backdrop-blur-md"
              : "flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-3 border-t border-[rgba(15,23,42,0.06)] pt-5"
          }
        >
          <div className="flex items-center gap-2">
            {onDelete && (
              <Button
                variant="danger"
                size="sm"
                leftIcon={<Trash2 size={14} />}
                onClick={onDelete}
              >
                Delete story
              </Button>
            )}
            {onApprove && !isReadOnly && (
              <Button
                variant={isTeamApproved ? "secondary" : "primary"}
                size="sm"
                leftIcon={
                  <CheckCircle2
                    size={14}
                    className={isTeamApproved ? "text-[#059669]" : "text-white"}
                  />
                }
                onClick={() => onApprove(storyId!)}
                isLoading={approving}
              >
                {isTeamApproved ? "Team Approved" : "Approve for Team"}
              </Button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={onCancel} disabled={saving}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              isLoading={saving}
              disabled={saving}
              onClick={handleSaveClick}
            >
              {saving ? "Saving..." : "Save changes"}
            </Button>
          </div>
        </div>
      )}

      {agentPromptOpen && (
        <AiAgentPromptModal
          isOpen={agentPromptOpen}
          onClose={() => setAgentPromptOpen(false)}
          story={value}
          epicName={assignedEpic?.name}
          epicDescription={assignedEpic?.description || undefined}
        />
      )}

      {/* Task Creation Modal */}
      {taskModalOpen && projectId && (
        <TaskModal
          isOpen={taskModalOpen}
          onClose={() => setTaskModalOpen(false)}
          onSaved={(newTask) => {
            setStoryTasks((prev) => [newTask, ...prev]);
            toast.success("Task created and linked to this story!");
          }}
          onBatchSaved={(newTasks) => {
            setStoryTasks((prev) => [...newTasks, ...prev]);
            toast.success(`${newTasks.length} tasks created and linked to this story!`);
          }}
          defaultProjectId={projectId}
          defaultStoryId={storyId}
          projects={[{ id: projectId, name: "Current Project" }]}
        />
      )}

      {/* Task Detail Drawer */}
      {selectedTaskId && (
        <TaskDetailDrawer
          taskId={selectedTaskId}
          isOpen={Boolean(selectedTaskId)}
          onClose={() => setSelectedTaskId(null)}
          onTaskUpdated={(updatedTask) => {
            setStoryTasks((prev) =>
              prev.map((t) => (t.id === updatedTask.id ? updatedTask : t))
            );
          }}
          onTaskDeleted={(deletedId) => {
            setStoryTasks((prev) => prev.filter((t) => t.id !== deletedId));
          }}
          onEditRequest={() => {
            setTaskModalOpen(true);
          }}
        />
      )}
    </div>
  );
}
