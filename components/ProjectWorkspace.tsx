"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  Bug,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  Paperclip,
  Edit2,
  ExternalLink,
  Layers,
  Plus,
  Sparkles,
  Trash2,
  MessageSquare,
  Play,
  FileText,
  Filter,
  CheckSquare,
  LayoutGrid,
  Receipt,
  Calendar,
  Square,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { DashboardHeader } from "@/components/layout/DashboardHeader";
import { AiEpicAgentPromptModal } from "@/components/epics/AiEpicAgentPromptModal";
import { GenerateStoriesModal } from "@/components/GenerateStoriesModal";
import { StoryEditor } from "@/components/StoryEditor";
import { StoryCard } from "@/components/StoryCard";
import {
  StoryGitLinksModal,
  type StoryGitLinkField,
} from "@/components/stories/StoryGitLinksModal";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { DeleteConfirmPopover } from "@/components/ui/DeleteConfirmPopover";
import { Select } from "@/components/ui/Select";
import { SearchableSelect } from "@/components/ui/SearchableSelect";
import { DropdownMenu } from "@/components/ui/DropdownMenu";
import { EmptyState } from "@/components/ui/EmptyState";
import { toast } from "@/lib/toast";
import { getRealtimeSocket } from "@/lib/realtime";
import {
  formatDurationHms,
  useTimeTracker,
} from "@/components/time-tracker/TimeTrackerProvider";
import type { Story, Epic, StoryStatus, ProjectNote, StoryLifecycleStatus, StoryType } from "@/lib/types";
import {
  STORY_QUICK_STATUSES,
  BUG_QUICK_STATUSES,
  STORY_TYPE_CONFIG,
  extractStoryType,
  normalizeStoryStatus,
  getStoryStatusLabel,
} from "@/lib/types";
import { EpicFolder } from "@/components/epics/EpicFolder";
import { EpicMediaModal } from "@/components/epics/EpicMediaModal";
import { EpicFeedbackThread } from "@/components/epics/EpicFeedbackThread";
import { EpicKanbanBoard } from "@/components/epics/EpicKanbanBoard";
import { useRequirementsViewPreference } from "@/hooks/useRequirementsViewPreference";
import type { EpicKanbanStatus, EpicStatus, EpicPriority } from "@/lib/types/epic";
import { getEpicStatusLabel, extractEpicPriority, cleanEpicDescription, normalizeEpicStatus } from "@/lib/types/epic";
import { Textarea } from "@/components/ui/Textarea";
import { Tooltip } from "@/components/ui/Tooltip";
import { sortEpics, sortStories } from "@/lib/epic-story-utils";
import { ProjectNotesWorkspace } from "@/components/notes/ProjectNotesWorkspace";
import { EpicNotesModal } from "@/components/notes/EpicNotesModal";
import { TasksWorkspace } from "@/components/tasks/TasksWorkspace";
import { TaskModal } from "@/components/tasks/TaskModal";
import { TaskDetailDrawer } from "@/components/tasks/TaskDetailDrawer";
import type { Task } from "@/lib/types/task";
import { ProjectRemunerationTab } from "@/components/remuneration/ProjectRemunerationTab";
import { ProjectMeetingsTab } from "@/components/meetings/ProjectMeetingsTab";
import { ProjectFlowMap } from "@/components/overview/ProjectFlowMap";
import { GitBranch } from "lucide-react";

type ProjectWorkspaceProps = {
  projectId: string;
  projectName: string;
  projectDescription?: string;
  projectStatus?: string;
  projectOwnerId?: string | null;
  initialOrganization?: { id: string; name: string; slug: string } | null;
  initialStories: Story[];
  initialEpics: Epic[];
  initialNotes?: ProjectNote[];
  viewerId?: string;
  viewerType?: "freelancer" | "client" | "team_user";
};


export function ProjectWorkspace({
  projectId,
  projectName,
  projectDescription,
  projectStatus = "active",
  projectOwnerId = null,
  initialOrganization = null,
  initialStories,
  initialEpics,
  initialNotes,
  viewerId,
  viewerType = "freelancer",
}: ProjectWorkspaceProps) {
  const [stories, setStories] = useState<Story[]>(initialStories);
  const router = useRouter();
  const [epics, setEpics] = useState<Epic[]>(initialEpics);
  const [notes, setNotes] = useState<ProjectNote[]>(initialNotes || []);
  const [activeTab, setActiveTab] = useState<"hierarchy" | "tasks" | "notes" | "meetings" | "remuneration" | "flow">("hierarchy");
  const [taskFiltersPortal, setTaskFiltersPortal] = useState<HTMLDivElement | null>(null);
  const [feedbackCounts, setFeedbackCounts] = useState<Record<string, number>>({});
  const [projectTeamMembers, setProjectTeamMembers] = useState<
    Array<{ id: string; name: string; username: string; role?: string }>
  >([]);
  const [projectTasks, setProjectTasks] = useState<Task[]>([]);
  const [storyTaskModalOpen, setStoryTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [bugSourceTask, setBugSourceTask] = useState<{
    id: string;
    trackingCode?: string | null;
    title: string;
    storyTitle: string;
    storyCode?: string | null;
  } | null>(null);
  const [bugSeverity, setBugSeverity] = useState<"low" | "medium" | "high">("medium");
  const [bugSteps, setBugSteps] = useState("");
  const [bugExpected, setBugExpected] = useState("");
  const [bugActual, setBugActual] = useState("");

  // Open TaskDetailDrawer automatically when linked via ?taskId=...
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const linkedTaskId = params.get("taskId");
    if (linkedTaskId) {
      setTaskDetailId(linkedTaskId);
    }
  }, []);
  const [storyForTask, setStoryForTask] = useState<Story | null>(null);
  const [expandedStoryTaskIds, setExpandedStoryTaskIds] = useState<Record<string, boolean>>({});
  const [expandedStoryBugIds, setExpandedStoryBugIds] = useState<Record<string, boolean>>({});
  const [taskDetailId, setTaskDetailId] = useState<string | null>(null);
  const [togglingTaskId, setTogglingTaskId] = useState<string | null>(null);
  const [openTaskAssignId, setOpenTaskAssignId] = useState<string | null>(null);
  const [assigningTaskId, setAssigningTaskId] = useState<string | null>(null);
  const [deletingTaskId, setDeletingTaskId] = useState<string | null>(null);
  const {
    activeTimer,
    elapsedSeconds,
    busy: timerBusy,
    startTimer,
    stopTimer,
  } = useTimeTracker();
  const [storyGitLink, setStoryGitLink] = useState<{ story: Story; field: StoryGitLinkField } | null>(null);

  const [generatingEpicId, setGeneratingEpicId] = useState<string | null>(null);
  const [addStoryMode, setAddStoryMode] = useState<"manual" | "ai">("manual");
  const [aiRequirement, setAiRequirement] = useState("");
  const [generatingAiStories, setGeneratingAiStories] = useState(false);
  const [aiStoryError, setAiStoryError] = useState("");
  const [editing, setEditing] = useState<Story | null>(null);
  const [activeEpicForNotes, setActiveEpicForNotes] = useState<Epic | null>(null);
  const [activeEpicForMedia, setActiveEpicForMedia] = useState<Epic | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [copiedLink, setCopiedLink] = useState(false);

  // Inline Team Member assignment popover state
  const [teamPopoverOpen, setTeamPopoverOpen] = useState(false);
  const teamPopoverRef = useRef<HTMLDivElement | null>(null);
  const [allCompanyTeamUsers, setAllCompanyTeamUsers] = useState<
    Array<{ id: string; name: string; username?: string | null; role?: string }>
  >([]);
  const [loadingCompanyTeam, setLoadingCompanyTeam] = useState(false);
  const [togglingMemberId, setTogglingMemberId] = useState<string | null>(null);

  // Inline Organization assignment popover state
  const [projectOrg, setProjectOrg] = useState<{ id: string; name: string; slug: string } | null>(
    initialOrganization
  );
  const [orgPopoverOpen, setOrgPopoverOpen] = useState(false);
  const [availableOrgs, setAvailableOrgs] = useState<
    Array<{ id: string; name: string; slug: string; role?: string | null }>
  >([]);
  const [loadingOrgs, setLoadingOrgs] = useState(false);
  const [updatingOrg, setUpdatingOrg] = useState(false);
  const [orgMembers, setOrgMembers] = useState<
    Array<{ id: string; name: string; reqlyId?: string | null; email?: string | null; role: string }>
  >([]);
  const [assignedOrgMemberIds, setAssignedOrgMemberIds] = useState<string[]>([]);
  const [assignedProjectMembers, setAssignedProjectMembers] = useState<
    Array<{ id: string; name: string; reqlyId?: string | null; email?: string | null; role?: string | null }>
  >([]);
  const [loadingOrgMembers, setLoadingOrgMembers] = useState(false);

  // Realtime Socket.IO subscription for this project room
  useEffect(() => {
    if (!projectId) return;
    const socket = getRealtimeSocket();

    const joinRoom = () => {
      socket.emit("project:join", { projectId });
    };
    if (socket.connected) {
      joinRoom();
    }
    socket.on("connect", joinRoom);

    const handleStoryAssigned = (payload: {
      projectId?: string;
      storyId?: string;
      reviewers?: Story["reviewers"];
      reviewer_ids?: string[];
    }) => {
      if (payload?.projectId !== projectId || !payload?.storyId) return;
      setStories((prev) =>
        prev.map((s) =>
          s.id === payload.storyId
            ? {
                ...s,
                reviewers: payload.reviewers ?? [],
                reviewer_ids: payload.reviewer_ids ?? [],
              }
            : s
        )
      );
      setEditing((prev: any) =>
        prev && prev.id === payload.storyId
          ? {
              ...prev,
              reviewers: payload.reviewers ?? [],
              reviewer_ids: payload.reviewer_ids ?? [],
            }
          : prev
      );
    };

    const handleStoryCreated = (payload: { projectId?: string; story?: Story }) => {
      if (payload?.projectId !== projectId || !payload?.story?.id) return;
      setStories((prev) => {
        if (prev.some((s) => s.id === payload.story!.id)) return prev;
        return [...prev, payload.story!];
      });
    };

    const handleStoryUpdated = (payload: { projectId?: string; story?: Story }) => {
      if (payload?.projectId !== projectId || !payload?.story?.id) return;
      setStories((prev) =>
        prev.map((s) => (s.id === payload.story!.id ? payload.story! : s))
      );
      setEditing((prev: any) =>
        prev && prev.id === payload.story!.id ? payload.story! : prev
      );
    };

    const handleStoryDeleted = (payload: { projectId?: string; storyId?: string }) => {
      if (payload?.projectId !== projectId || !payload?.storyId) return;
      setStories((prev) => prev.filter((s) => s.id !== payload.storyId));
      setEditing((prev: any) => (prev?.id === payload.storyId ? null : prev));
    };

    const handleMembersUpdated = (payload: { projectId?: string }) => {
      if (payload?.projectId !== projectId) return;
      fetch(`/api/projects/${projectId}/team-members?forReviewers=false`, {
        headers: { "x-skip-loader": "1" },
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (!data) return;
          if (data.teamMembers) setProjectTeamMembers(data.teamMembers);
          if (Array.isArray(data.members)) {
            setAssignedProjectMembers(data.members);
            setAssignedOrgMemberIds(data.members.map((m: any) => String(m.id)));
          }
        })
        .catch(() => {});
    };

    socket.on("story:assigned", handleStoryAssigned);
    socket.on("story:created", handleStoryCreated);
    socket.on("story:updated", handleStoryUpdated);
    socket.on("story:deleted", handleStoryDeleted);
    socket.on("project:members_updated", handleMembersUpdated);

    return () => {
      socket.off("connect", joinRoom);
      socket.off("story:assigned", handleStoryAssigned);
      socket.off("story:created", handleStoryCreated);
      socket.off("story:updated", handleStoryUpdated);
      socket.off("story:deleted", handleStoryDeleted);
      socket.off("project:members_updated", handleMembersUpdated);
      socket.emit("project:leave", { projectId });
    };
  }, [projectId]);

  const storyAssignableMembers = useMemo(() => {
    const out: Array<{ id: string; name: string; username?: string | null; email?: string | null; role?: string | null }> = [];
    const seenIds = new Set<string>();
    const seenEmails = new Set<string>();
    const seenUsernames = new Set<string>();

    const pushUnique = (m: { id: string; name: string; username?: string | null; email?: string | null; role?: string | null }) => {
      const id = String(m.id);
      const email = m.email?.toLowerCase().trim();
      const username = m.username?.toLowerCase().trim();
      if (seenIds.has(id) || (email && seenEmails.has(email)) || (username && seenUsernames.has(username))) {
        return;
      }
      seenIds.add(id);
      if (email) seenEmails.add(email);
      if (username) seenUsernames.add(username);
      out.push(m);
    };

    // 1. Project owner from orgMembers (always included by default)
    if (projectOwnerId) {
      const owner = orgMembers.find((m) => m.id === projectOwnerId);
      if (owner) {
        pushUnique({
          id: owner.id,
          name: owner.name,
          username: owner.reqlyId || owner.email || null,
          email: owner.email || null,
          role: "owner",
        });
      }
    }

    // 2. Members explicitly added to this project (project_members)
    for (const m of assignedProjectMembers) {
      pushUnique({
        id: m.id,
        name: m.name,
        username: m.reqlyId || m.email || null,
        email: m.email || null,
        role: m.role || "member",
      });
    }

    // 3. Any orgMembers toggled on (in case local state updated before reload)
    for (const m of orgMembers) {
      if (assignedOrgMemberIds.includes(m.id)) {
        pushUnique({
          id: m.id,
          name: m.name,
          username: m.reqlyId || m.email || null,
          email: m.email || null,
          role: m.role || "member",
        });
      }
    }

    // 4. Legacy team_users assigned via project_team_members (only when project has no org)
    if (!projectOrg) {
      for (const tu of projectTeamMembers) {
        pushUnique({
          id: tu.id,
          name: tu.name,
          username: tu.username || null,
          email: null,
          role: tu.role || "member",
        });
      }
    }

    if (projectOrg && orgMembers.length > 0) {
      const allowedOrgMemberIds = new Set(orgMembers.map((m) => m.id));
      if (projectOwnerId) allowedOrgMemberIds.add(projectOwnerId);
      return out.filter((m) => allowedOrgMemberIds.has(m.id));
    }

    return out;
  }, [projectOrg, projectOwnerId, orgMembers, assignedProjectMembers, assignedOrgMemberIds, projectTeamMembers]);

  useEffect(() => {
    setProjectOrg(initialOrganization ?? null);
  }, [initialOrganization]);

  const fetchOrgMembers = useCallback(async (orgId: string) => {
    setLoadingOrgMembers(true);
    try {
      const res = await fetch(`/api/organizations/${orgId}/members`);
      if (!res.ok) return;
      const data = await res.json();
      const rawMembers = Array.isArray(data.members) ? data.members : [];
      setOrgMembers(
        rawMembers
          .filter((m: any) => !m.status || m.status === "active")
          .map((m: any) => ({
            id: String(m.user?.id ?? m.userId ?? m.id),
            name: String(m.user?.name || m.user?.email || "Member"),
            reqlyId: m.user?.reqlyId ?? null,
            email: m.user?.email ?? null,
            role:
              m.role === "admin"
                ? "Partner"
                : m.role === "owner"
                ? "Owner"
                : m.role === "viewer"
                ? "Viewer"
                : "Member",
          }))
      );
    } catch {
      // Non-blocking
    } finally {
      setLoadingOrgMembers(false);
    }
  }, []);

  useEffect(() => {
    if (projectOrg?.id && viewerType === "freelancer") {
      fetchOrgMembers(projectOrg.id);
    } else {
      setOrgMembers([]);
    }
  }, [projectOrg?.id, viewerType, fetchOrgMembers]);

  const handleNoteConversionComplete = useCallback(
    (result: { epic: Epic; stories: Story[]; note: ProjectNote }) => {
      // 1. Insert or update the Epic
      setEpics((prev) => {
        const exists = prev.some((e) => e.id === result.epic.id);
        if (exists) {
          return prev.map((e) => (e.id === result.epic.id ? result.epic : e));
        }
        return [result.epic, ...prev];
      });

      // 2. Insert newly generated stories
      if (result.stories && result.stories.length > 0) {
        setStories((prev) => [...result.stories, ...prev]);
        if (result.stories[0]) {
          setEditing(result.stories[0]);
        }
      }

      // 3. Update notes
      setNotes((prev) =>
        prev.map((n) => (n.id === result.note.id ? result.note : n))
      );

      // 4. Ensure newly converted Epic is unfolded and selected in filter
      setCollapsedEpicIds((prev) => ({
        ...prev,
        [result.epic.id]: false,
      }));
      setEpicFilter("all");

      // 5. Navigate to hierarchy view
      setActiveTab("hierarchy");
      toast.success(`Successfully converted note into Epic "${result.epic.name}"!`);
    },
    []
  );


  // Requirements Hierarchy view toggle state (persisted per session)
  const [requirementsView, setRequirementsView] = useRequirementsViewPreference("hierarchy");

  // Read URL tab param if provided (e.g. ?tab=remuneration)
  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get("tab");
      if (tabParam === "meetings" || tabParam === "remuneration" || tabParam === "tasks" || tabParam === "notes" || tabParam === "hierarchy") {
        setActiveTab(tabParam as any);
      }
    }
  }, []);

  // Epic creation/editing state
  const [epicModalOpen, setEpicModalOpen] = useState(false);
  const [editingEpic, setEditingEpic] = useState<Epic | null>(null);
  const [epicForm, setEpicForm] = useState<{
    name: string;
    description: string;
    status: EpicStatus;
    priority: EpicPriority;
  }>({ name: "", description: "", status: "backlog", priority: "medium" });
  const [aiCorrecting, setAiCorrecting] = useState(false);
  const [aiSuggestions, setAiSuggestions] = useState<string[] | null>(null);
  const [aiError, setAiError] = useState("");
  const [pendingAutoStoriesEpic, setPendingAutoStoriesEpic] = useState<Epic | null>(null);
  const [autoGeneratingStories, setAutoGeneratingStories] = useState(false);

  const [epicFilter, setEpicFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "changes" | StoryLifecycleStatus>("all");
  const [storyTypeFilter, setStoryTypeFilter] = useState<"all" | StoryType>("all");
  const [collapsedEpicIds, setCollapsedEpicIds] = useState<Record<string, boolean>>({});
  const [drawerEpicId, setDrawerEpicId] = useState<string | null>(null);
  const [drawerStoryId, setDrawerStoryId] = useState<string | null>(null);
  const [mobileBarExpanded, setMobileBarExpanded] = useState(false);

  // Quick Manual Story Creation Modal (Feature / Bug / Test under a Module)
  const [addStoryModalOpen, setAddStoryModalOpen] = useState(false);
  const [creatingManualStory, setCreatingManualStory] = useState(false);
  const [addStoryForm, setAddStoryForm] = useState<{
    epic_id: string;
    story_type: StoryType;
    title: string;
    description: string;
    status: StoryStatus;
    acceptance_criteria_text: string;
  }>({
    epic_id: "",
    story_type: "feature",
    title: "",
    description: "",
    status: "new",
    acceptance_criteria_text: "",
  });

  const toggleEpic = useCallback((epicId: string) => {
    setCollapsedEpicIds((prev) => ({
      ...prev,
      [epicId]: !prev[epicId],
    }));
  }, []);

  const foldAllEpics = useCallback(() => {
    setCollapsedEpicIds(() => {
      const next: Record<string, boolean> = {};
      epics.forEach((e) => {
        next[e.id] = true;
      });
      next["uncategorized"] = true;
      return next;
    });
  }, [epics]);

  const expandAllEpics = useCallback(() => {
    setCollapsedEpicIds({});
  }, []);

  // ConfirmDialog states for deletions
  const [deletingStoryId, setDeletingStoryId] = useState<string | null>(null);
  const [deletingEpicItem, setDeletingEpicItem] = useState<Epic | null>(null);
  const [epicPromptTarget, setEpicPromptTarget] = useState<Epic | null>(null);

  const loadProjectTasks = useCallback(async () => {
    try {
      const res = await fetch(`/api/tasks?projectId=${projectId}`);
      const data = await res.json();
      if (data.tasks) {
        setProjectTasks(data.tasks);
      }
    } catch (err) {
      console.error("Failed to load project tasks:", err);
    }
  }, [projectId]);

  useEffect(() => {
    loadProjectTasks();
  }, [loadProjectTasks]);

  const taskCountsByStory = useMemo(() => {
    const map: Record<string, number> = {};
    for (const t of projectTasks) {
      if (t.story_id) {
        map[t.story_id] = (map[t.story_id] || 0) + 1;
      }
    }
    return map;
  }, [projectTasks]);

  const completedTaskCountsByStory = useMemo(() => {
    const map: Record<string, number> = {};
    for (const t of projectTasks) {
      if (t.story_id && t.status === "done") {
        map[t.story_id] = (map[t.story_id] || 0) + 1;
      }
    }
    return map;
  }, [projectTasks]);

  const tasksByStory = useMemo(() => {
    const map: Record<string, Task[]> = {};
    for (const t of projectTasks) {
      if (t.story_id) {
        if (!map[t.story_id]) map[t.story_id] = [];
        map[t.story_id].push(t);
      }
    }
    return map;
  }, [projectTasks]);

  const handleToggleTaskDone = useCallback(async (task: Task) => {
    const nextStatus = task.status === "done" ? "todo" : "done";
    const prevStatus = task.status;
    setTogglingTaskId(task.id);
    setProjectTasks((prev) =>
      prev.map((t) => (t.id === task.id ? { ...t, status: nextStatus } : t))
    );
    try {
      const res = await fetch(`/api/tasks/${encodeURIComponent(task.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "x-skip-loader": "1" },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to update task");
      }
      toast.success(nextStatus === "done" ? "Task marked done" : "Task reopened");
    } catch (err) {
      setProjectTasks((prev) =>
        prev.map((t) => (t.id === task.id ? { ...t, status: prevStatus } : t))
      );
      toast.error(err instanceof Error ? err.message : "Failed to update task");
    } finally {
      setTogglingTaskId(null);
    }
  }, []);

  const handleToggleTaskAssignee = useCallback(
    async (
      task: Task,
      member: { id: string; name: string; username?: string | null; email?: string | null; role?: string | null },
      assign: boolean
    ) => {
      const prevTask = task;
      const nextAssignees = assign
        ? [
            {
              id: member.id,
              name: member.name,
              type: "freelancer" as const,
              email: member.email || null,
              username: member.username || null,
            },
          ]
        : [];
      setAssigningTaskId(task.id);
      setProjectTasks((prev) =>
        prev.map((t) =>
          t.id === task.id
            ? {
                ...t,
                assignee_id: assign ? member.id : null,
                assignee_name: assign ? member.name : null,
                assignee_email: assign ? member.email || null : null,
                assignee_type: assign ? "freelancer" : null,
                assignees: nextAssignees,
              }
            : t
        )
      );
      try {
        const res = await fetch(`/api/tasks/${encodeURIComponent(task.id)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json", "x-skip-loader": "1" },
          body: JSON.stringify({
            assignee_id: assign ? member.id : null,
            assignee_name: assign ? member.name : null,
            assignee_email: assign ? member.email || null : null,
            assignee_type: assign ? "freelancer" : null,
            assignees: nextAssignees,
          }),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || data.message || "Failed to update task assignee");
        }
        toast.success(
          assign ? `Assigned ${member.name} to task` : `Unassigned ${member.name} from task`
        );
        setOpenTaskAssignId(null);
      } catch (err) {
        setProjectTasks((prev) => prev.map((t) => (t.id === task.id ? prevTask : t)));
        toast.error(err instanceof Error ? err.message : "Failed to update task assignee");
      } finally {
        setAssigningTaskId(null);
      }
    },
    []
  );

  const deleteStoryById = useCallback(async (id: string) => {
    setLoading(true);
    try {
      const res = await fetch(`/api/stories/${id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to delete story");
      }
      setStories((prev) => prev.filter((s) => s.id !== id));
      setEditing((prev: any) => (prev?.id === id ? null : prev));
      toast.success("Deleted");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete");
    } finally {
      setLoading(false);
    }
  }, []);

  const handleDeleteTask = useCallback(async (task: Task) => {
    setDeletingTaskId(task.id);
    try {
      const res = await fetch(`/api/tasks/${encodeURIComponent(task.id)}`, {
        method: "DELETE",
        headers: { "x-skip-loader": "1" },
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || data.message || "Failed to delete task");
      }
      setProjectTasks((prev) => prev.filter((t) => t.id !== task.id));
      toast.success("Task deleted");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete task");
    } finally {
      setDeletingTaskId(null);
    }
  }, []);

  const handleRaiseBugFromTask = useCallback(
    (task: Task, story: Story) => {
      setBugSourceTask({
        id: task.id,
        trackingCode: task.tracking_code || null,
        title: task.title,
        storyTitle: story.title,
        storyCode: story.tracking_code || null,
      });
      setBugSeverity("medium");
      setBugSteps("");
      setBugExpected("");
      setBugActual("");
      setAddStoryForm({
        epic_id: story.epic_id || epics[0]?.id || "",
        title: "",
        description: "",
        story_type: "bug",
        status: "new",
        acceptance_criteria_text: "",
      });
      setAddStoryMode("manual");
      setAddStoryModalOpen(true);
    },
    [epics, projectId]
  );

  const loadFeedbackCounts = useCallback(async () => {
    try {
      const res = await fetch(`/api/projects/${projectId}/feedback-counts`);
      if (res.ok) {
        const data = await res.json();
        if (data.counts) setFeedbackCounts(data.counts);
      }
    } catch {
      // Silently catch
    }
    
    try {
      const res = await fetch(`/api/projects/${projectId}/team-members?forReviewers=false`);
      if (res.ok) {
        const data = await res.json();
        if (data.teamMembers) setProjectTeamMembers(data.teamMembers);
        if (Array.isArray(data.members)) {
          setAssignedProjectMembers(data.members);
          setAssignedOrgMemberIds(data.members.map((m: any) => String(m.id)));
        }
      }
    } catch {
      // Silently catch
    }
  }, [projectId]);

  const reloadTeamMembers = useCallback(async () => {
    try {
      const res = await fetch(`/api/projects/${projectId}/team-members?forReviewers=false`);
      if (res.ok) {
        const data = await res.json();
        if (data.teamMembers) setProjectTeamMembers(data.teamMembers);
        if (Array.isArray(data.members)) {
          setAssignedProjectMembers(data.members);
          setAssignedOrgMemberIds(data.members.map((m: any) => String(m.id)));
        }
      }
    } catch {
      // Silently catch
    }
  }, [projectId]);

  const openOrgPopover = useCallback(async () => {
    const nextOpen = !orgPopoverOpen;
    setOrgPopoverOpen(nextOpen);
    if (!nextOpen || loadingOrgs) return;
    setLoadingOrgs(true);
    try {
      const res = await fetch("/api/organizations");
      if (!res.ok) return;
      const data = await res.json();
      const orgList = Array.isArray(data.organizations)
        ? data.organizations
        : Array.isArray(data)
        ? data
        : [];
      setAvailableOrgs(
        orgList.map((o: any) => ({
          id: String(o.id),
          name: String(o.name),
          slug: String(o.slug ?? ""),
          role: o.role ?? null,
        }))
      );
    } catch {
      // Non-blocking
    } finally {
      setLoadingOrgs(false);
    }
  }, [orgPopoverOpen, loadingOrgs]);

  const handleSetProjectOrganization = useCallback(
    async (nextOrg: { id: string; name: string; slug: string } | null) => {
      setUpdatingOrg(true);
      try {
        const res = await fetch(`/api/projects/${projectId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ organizationId: nextOrg ? nextOrg.id : null }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || "Failed to update organization");
        }
        setProjectOrg(nextOrg);
        setOrgPopoverOpen(false);
        toast.success(
          nextOrg
            ? `Added project to "${nextOrg.name}"`
            : "Removed project from organization"
        );
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Failed to update organization");
      } finally {
        setUpdatingOrg(false);
      }
    },
    [projectId]
  );

  const openTeamPopover = useCallback(async () => {
    const nextOpen = !teamPopoverOpen;
    setTeamPopoverOpen(nextOpen);
    if (!nextOpen) return;

    // If project belongs to an organization, always show that organization's members
    if (projectOrg?.id) {
      await fetchOrgMembers(projectOrg.id);
      return;
    }

    // Legacy fallback for standalone projects without an organization
    if (allCompanyTeamUsers.length > 0 || loadingCompanyTeam) return;
    setLoadingCompanyTeam(true);
    try {
      const res = await fetch("/api/users");
      if (!res.ok) return;
      const data = await res.json();
      const users = Array.isArray(data.users) ? data.users : [];
      setAllCompanyTeamUsers(
        users
          .filter((u: any) => u.userType === "team_user" && u.status === "active")
          .map((u: any) => ({
            id: u.id,
            name: u.name,
            username: u.username,
            role: u.roleDisplay || u.role || "Member",
          }))
      );
    } catch {
      // Non-blocking
    } finally {
      setLoadingCompanyTeam(false);
    }
  }, [teamPopoverOpen, projectOrg?.id, fetchOrgMembers, allCompanyTeamUsers.length, loadingCompanyTeam]);

  useEffect(() => {
    if (!teamPopoverOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (
        teamPopoverRef.current &&
        !teamPopoverRef.current.contains(e.target as Node)
      ) {
        setTeamPopoverOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setTeamPopoverOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [teamPopoverOpen]);

  const handleToggleOrgProjectMember = useCallback(
    async (userId: string, isAssigned: boolean) => {
      setTogglingMemberId(userId);
      try {
        const res = isAssigned
          ? await fetch(
              `/api/projects/${projectId}/members?userId=${encodeURIComponent(userId)}`,
              { method: "DELETE" }
            )
          : await fetch(`/api/projects/${projectId}/members`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ userId }),
            });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Failed to update project member");
        await reloadTeamMembers();
        toast.success(isAssigned ? "Member removed from project" : "Member added to project");
      } catch (err: any) {
        toast.error(err.message || "Failed to update project member");
      } finally {
        setTogglingMemberId(null);
      }
    },
    [projectId, reloadTeamMembers]
  );

  const handleToggleProjectMember = useCallback(
    async (teamUserId: string, isAssigned: boolean) => {
      setTogglingMemberId(teamUserId);
      try {
        const res = isAssigned
          ? await fetch(
              `/api/projects/${projectId}/team-members?teamUserId=${encodeURIComponent(teamUserId)}`,
              { method: "DELETE" }
            )
          : await fetch(`/api/projects/${projectId}/team-members`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ teamUserId }),
            });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to update team member");
        await reloadTeamMembers();
        toast.success(isAssigned ? "Member removed from project" : "Member assigned to project");
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Unable to update team member");
      } finally {
        setTogglingMemberId(null);
      }
    },
    [projectId, reloadTeamMembers]
  );

  const reloadStories = useCallback(async () => {
    try {
      const res = await fetch(`/api/stories?projectId=${projectId}`);
      if (res.ok) {
        const data = await res.json();
        if (data.stories) setStories(data.stories);
      }
    } catch {
      // Silently catch
    }
  }, [projectId]);

  const handleFeedbackChange = useCallback((updatedStoryId?: string, newStatus?: StoryStatus) => {
    loadFeedbackCounts();
    if (updatedStoryId && newStatus) {
      setStories((prev) =>
        prev.map((s) => (s.id === updatedStoryId ? { ...s, status: newStatus } : s))
      );
      setEditing((prev: any) =>
        prev && prev.id === updatedStoryId ? { ...prev, status: newStatus } : prev
      );
    }
  }, [loadFeedbackCounts]);

  useEffect(() => {
    const handleReviewUpdate = () => {
      loadFeedbackCounts();
      reloadStories();
    };
    window.addEventListener("storyboard:review-updated", handleReviewUpdate);
    return () => {
      window.removeEventListener("storyboard:review-updated", handleReviewUpdate);
    };
  }, [loadFeedbackCounts, reloadStories]);

  useEffect(() => {
    setStories(initialStories);
    setEpics(initialEpics);
    if (initialNotes) setNotes(initialNotes);
    loadFeedbackCounts();
  }, [initialStories, initialEpics, initialNotes, loadFeedbackCounts]);


  // Support direct deep-linking to a specific story via query params (?story=id or ?storyId=id)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const targetStoryId = params.get("story") || params.get("storyId");
    if (targetStoryId && stories.length > 0) {
      const found = stories.find(
        (s) => s.id === targetStoryId || s.id.startsWith(targetStoryId) || targetStoryId.startsWith(s.id)
      );
      if (found) {
        setEditing(found);
        if (found.epic_id) {
          setCollapsedEpicIds((prev) => ({ ...prev, [found.epic_id!]: false }));
        }
      }
    }
  }, [stories]);

  // Prevent background scroll bleed when full-screen story inspector is open on mobile
  useEffect(() => {
    if (!editing) return;
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      const originalOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = originalOverflow;
      };
    }
  }, [editing]);

  // Story Actions
  function openAddStoryModal(defaultEpicId = "", mode: "manual" | "ai" = "manual") {
    setAddStoryForm({
      epic_id: defaultEpicId || epics[0]?.id || "",
      story_type: "feature",
      title: "",
      description: "",
      status: "new",
      acceptance_criteria_text: "",
    });
    setAddStoryMode(mode);
    setAiRequirement("");
    setAiStoryError("");
    setAddStoryModalOpen(true);
  }

  async function handleGenerateAiStoriesInModal() {
    if (!aiRequirement.trim()) return;
    setGeneratingAiStories(true);
    setAiStoryError("");
    try {
      const targetEpicId = addStoryForm.epic_id || "";
      const selectedType = addStoryForm.story_type;
      const typeDirective =
        selectedType === "bug"
          ? `Classify generated stories as storyType "bug" and format description with Severity (Low/Medium/High), Steps to Reproduce, Expected, and Actual behavior.`
          : selectedType === "test"
          ? `Classify generated stories as storyType "test" focused on test cases, QA verification, and validation checks.`
          : `Classify generated stories as storyType "feature".`;
      const headerLines = [
        bugSourceTask
          ? `[BUG REPORT raised from Task: "${bugSourceTask.title}" (${bugSourceTask.id})${bugSourceTask.trackingCode ? ` | TaskCode: #${bugSourceTask.trackingCode}` : ""} | Story: "${bugSourceTask.storyTitle}" | /project/${projectId}?taskId=${bugSourceTask.id}]`
          : "",
        typeDirective,
      ]
        .filter(Boolean)
        .join("\n");
      const requirementText = `${headerLines}\n\n${aiRequirement.trim()}`;
      const res = await fetch("/api/generate-stories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          ...(targetEpicId ? { epicId: targetEpicId } : {}),
          requirement: requirementText,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to generate stories");

      const newStories = Array.isArray(data.stories)
        ? (data.stories as Story[]).map((s) =>
            bugSourceTask && !s.raw_requirement
              ? {
                  ...s,
                  raw_requirement: `Raised from task: ${bugSourceTask.title} (${bugSourceTask.id})${bugSourceTask.trackingCode ? ` | TaskCode: #${bugSourceTask.trackingCode}` : ""} | Story: ${bugSourceTask.storyTitle} | /project/${projectId}?taskId=${bugSourceTask.id}`,
                }
              : s
          )
        : [];
      if (newStories.length > 0) {
        setStories((prev) => [...newStories, ...prev]);
        if (targetEpicId) {
          setCollapsedEpicIds((prev) => ({ ...prev, [targetEpicId]: false }));
          setDrawerEpicId(targetEpicId);
        }
      }
      setBugSourceTask(null);
      setAiRequirement("");
      setAddStoryModalOpen(false);
      toast.success(
        newStories.length > 1
          ? `${newStories.length} stories generated successfully`
          : "Story generated successfully"
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unable to generate stories. Please try again.";
      setAiStoryError(msg);
      toast.error("Unable to generate stories", msg);
    } finally {
      setGeneratingAiStories(false);
    }
  }

  async function handleCreateManualStory(addAnother = false) {
    if (!addStoryForm.title.trim()) return;
    setCreatingManualStory(true);
    try {
      const criteria = addStoryForm.acceptance_criteria_text
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);

      if (addStoryForm.story_type === "bug" && !bugActual.trim()) {
        toast.error("Please describe the actual behavior for this bug.");
        return;
      }

      const formattedDescription =
        addStoryForm.story_type === "bug"
          ? [
              `Severity: ${bugSeverity.charAt(0).toUpperCase() + bugSeverity.slice(1)}`,
              bugSteps.trim() ? `Steps to Reproduce:\n${bugSteps.trim()}` : "",
              bugExpected.trim() ? `Expected: ${bugExpected.trim()}` : "",
              bugActual.trim() ? `Actual: ${bugActual.trim()}` : "",
              addStoryForm.description.trim()
                ? `Notes:\n${addStoryForm.description.trim()}`
                : "",
            ]
              .filter(Boolean)
              .join("\n\n")
          : addStoryForm.description.trim();

      const res = await fetch("/api/stories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          project_id: projectId,
          epic_id: addStoryForm.epic_id || null,
          story_type: addStoryForm.story_type,
          title: addStoryForm.title.trim(),
          description: formattedDescription,
          ...(bugSourceTask
            ? {
                raw_requirement: `Raised from task: ${bugSourceTask.title} (${bugSourceTask.id})${bugSourceTask.trackingCode ? ` | TaskCode: #${bugSourceTask.trackingCode}` : ""} | Story: ${bugSourceTask.storyTitle} | /project/${projectId}?taskId=${bugSourceTask.id}`,
              }
            : {}),
          acceptance_criteria: criteria,
          status: addStoryForm.status,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create story");

      const createdStory: Story = data.story;
      setStories((prev) => [createdStory, ...prev]);
      if (createdStory.epic_id) {
        setCollapsedEpicIds((prev) => ({ ...prev, [createdStory.epic_id!]: false }));
      }
      toast.success(
        `${STORY_TYPE_CONFIG[addStoryForm.story_type].label} story added`
      );

      if (addAnother) {
        setBugSeverity("medium");
        setBugSteps("");
        setBugExpected("");
        setBugActual("");
        setAddStoryForm((prev) => ({
          ...prev,
          title: "",
          description: "",
          acceptance_criteria_text: "",
        }));
      } else {
        setBugSourceTask(null);
        setBugSeverity("medium");
        setBugSteps("");
        setBugExpected("");
        setBugActual("");
        setAddStoryModalOpen(false);
        setEditing(createdStory);
      }
    } catch (e: any) {
      toast.error(e.message || "Unable to create story");
    } finally {
      setCreatingManualStory(false);
    }
  }

  async function handleStoryStatusChange(storyId: string, newStatus: StoryStatus) {
    try {
      const res = await fetch(`/api/stories/${storyId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update story status");

      setStories((v) => v.map((s) => (s.id === storyId ? data.story : s)));
      setEditing((prev: any) => (prev && prev.id === storyId ? data.story : prev));
      loadFeedbackCounts();
      const label =
        newStatus === "review"
          ? "Review"
          : newStatus === "changes_requested"
          ? "Changes Requested"
          : getStoryStatusLabel(newStatus);
      toast.success(`Story status updated to ${label}`);
    } catch (e: any) {
      toast.error(e.message || "Unable to update story status");
      throw e;
    }
  }

  async function handleToggleStoryAssignee(story: Story, memberId: string, assign: boolean) {
    const member = storyAssignableMembers.find((m) => m.id === memberId);
    const prevReviewers = story.reviewers || [];
    const prevReviewerIds =
      story.reviewer_ids || prevReviewers.map((r) => r.team_user_id || r.id);

    const matchesMember = (r: { id: string; team_user_id?: string; username?: string }) =>
      r.team_user_id === memberId ||
      r.id === memberId ||
      Boolean(member?.username && r.username && r.username.toLowerCase() === member.username.toLowerCase());

    const nextReviewers = assign
      ? [
          {
            id: memberId,
            team_user_id: memberId,
            name: member?.name || "Member",
            username: member?.username || "",
            role: member?.role || "member",
          },
        ]
      : [];
    const nextReviewerIds = assign ? [memberId] : [];

    const applyLocal = (
      reviewers: Array<{
        id: string;
        team_user_id: string;
        user_id?: string;
        name: string;
        username: string;
        role?: string;
      }>,
      reviewer_ids: string[]
    ) => {
      setStories((v) =>
        v.map((s) => (s.id === story.id ? { ...s, reviewers, reviewer_ids } : s))
      );
      setEditing((prev: any) =>
        prev && prev.id === story.id ? { ...prev, reviewers, reviewer_ids } : prev
      );
    };

    applyLocal(nextReviewers, nextReviewerIds);

    try {
      const res = assign
        ? await fetch(`/api/stories/${story.id}/reviewers`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ teamUserId: memberId }),
          })
        : await fetch(
            `/api/stories/${story.id}/reviewers?teamUserId=${encodeURIComponent(memberId)}`,
            { method: "DELETE" }
          );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || data.message || "Failed to update story assignee");
      }
      if (assign && data?.teamUser?.id) {
        const resolved = data.teamUser;
        const syncedReviewers = [
          {
            id: resolved.id,
            team_user_id: resolved.id,
            name: resolved.name || member?.name || "Member",
            username: resolved.username || member?.username || "",
            role: resolved.role || member?.role || "member",
          },
        ];
        applyLocal(syncedReviewers, [resolved.id]);
      }
      toast.success(
        assign
          ? `Assigned ${member?.name || "member"} to story`
          : `Removed ${member?.name || "member"} from story`
      );
    } catch (e: any) {
      applyLocal(prevReviewers, prevReviewerIds);
      toast.error(e.message || "Unable to update story assignee");
    }
  }

  async function updateStory(id: string, updates: Partial<Story>) {
    setLoading(true);
    setError("");
    try {
      const payload: Record<string, unknown> = {};
      if (updates.epic_id !== undefined) payload.epic_id = updates.epic_id || null;
      if (updates.title !== undefined) payload.title = updates.title;
      if (updates.description !== undefined) payload.description = updates.description;
      if (Array.isArray(updates.acceptance_criteria)) {
        payload.acceptance_criteria = updates.acceptance_criteria;
      }
      if (Array.isArray(updates.assumptions)) payload.assumptions = updates.assumptions;
      if (Array.isArray(updates.clarifications)) {
        payload.clarifications = updates.clarifications;
      }
      if (updates.status !== undefined) payload.status = updates.status;
      if (
        updates.story_type === "feature" ||
        updates.story_type === "bug" ||
        updates.story_type === "test"
      ) {
        payload.story_type = updates.story_type;
      }
      if (updates.feature_branch !== undefined) {
        payload.feature_branch = updates.feature_branch;
      }
      if (updates.pull_request_url !== undefined) {
        payload.pull_request_url = updates.pull_request_url;
      }

      const res = await fetch(`/api/stories/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const errMsg = Array.isArray(data.message)
          ? data.message.join(", ")
          : data.error || data.message || "Failed to update story";
        throw new Error(errMsg);
      }
      setStories((v) => v.map((s) => (s.id === id ? data.story : s)));
      setEditing(null);
      toast.success("Story updated successfully");
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Failed to update story";
      setError(msg);
      toast.error(msg || "Unable to update story");
    } finally {
      setLoading(false);
    }
  }

  function deleteStory(id: string) {
    setDeletingStoryId(id);
  }

  async function confirmDeleteStory() {
    if (!deletingStoryId) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/stories/${deletingStoryId}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to delete story");
      }
      setStories((v) => v.filter((s) => s.id !== deletingStoryId));
      setEditing(null);
      toast.success("Story deleted");
      setDeletingStoryId(null);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Failed to delete story";
      setError(msg);
      toast.error("Unable to delete story");
    } finally {
      setLoading(false);
    }
  }

  // Epic Actions
  async function saveEpic() {
    if (!epicForm.name.trim()) return;
    setLoading(true);
    setError("");
    try {
      if (editingEpic) {
        const res = await fetch(`/api/epics/${editingEpic.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(epicForm),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to save Epic");
        setEpics((v) => v.map((e) => (e.id === editingEpic.id ? data : e)));
        toast.success("Epic updated successfully");
      } else {
        const res = await fetch(`/api/epics`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...epicForm, projectId }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to create Epic");
        setEpics((v) => [data, ...v]);
        toast.success("Module created successfully");
        setPendingAutoStoriesEpic(data);
      }
      setEpicModalOpen(false);
      setEditingEpic(null);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Failed to save Epic";
      setError(msg);
      toast.error(editingEpic ? "Unable to update epic" : "Unable to create epic");
    } finally {
      setLoading(false);
    }
  }

  async function handleAutoGenerateStoriesForEpic() {
    if (!pendingAutoStoriesEpic) return;
    const targetEpic = pendingAutoStoriesEpic;
    setAutoGeneratingStories(true);
    try {
      const res = await fetch("/api/generate-stories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          epicId: targetEpic.id,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to generate stories");

      const newStories = Array.isArray(data.stories)
        ? (data.stories as Story[]).map((s) =>
            bugSourceTask && !s.raw_requirement
              ? {
                  ...s,
                  raw_requirement: `Raised from task: ${bugSourceTask.title} (${bugSourceTask.id})${bugSourceTask.trackingCode ? ` | TaskCode: #${bugSourceTask.trackingCode}` : ""} | Story: ${bugSourceTask.storyTitle} | /project/${projectId}?taskId=${bugSourceTask.id}`,
                }
              : s
          )
        : [];
      if (newStories.length > 0) {
        setStories((prev) => [...newStories, ...prev]);
        setCollapsedEpicIds((prev) => ({ ...prev, [targetEpic.id]: false }));
        setDrawerEpicId(targetEpic.id);
      }
      setPendingAutoStoriesEpic(null);
      toast.success(
        newStories.length > 1
          ? `${newStories.length} stories auto-generated for "${targetEpic.name}"`
          : `Story auto-generated for "${targetEpic.name}"`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unable to generate stories";
      toast.error("Unable to auto-generate stories", msg);
    } finally {
      setAutoGeneratingStories(false);
    }
  }

  function deleteEpic(id: string) {
    if (stories.some((s) => s.epic_id === id)) {
      toast.warning("Cannot delete an Epic that contains stories. Please delete or reassign its stories first.");
      return;
    }
    const targetEpic = epics.find((e) => e.id === id);
    if (targetEpic) {
      setDeletingEpicItem(targetEpic);
    }
  }

  async function confirmDeleteEpic() {
    if (!deletingEpicItem) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/epics/${deletingEpicItem.id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to delete Epic");
      }
      setEpics((v) => v.filter((e) => e.id !== deletingEpicItem.id));
      if (epicFilter === deletingEpicItem.id) setEpicFilter("all");
      toast.success("Epic deleted");
      setDeletingEpicItem(null);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Failed to delete Epic";
      setError(msg);
      toast.error("Unable to delete epic");
    } finally {
      setLoading(false);
    }
  }

  function openCreateEpic(name = "", defaultStatus: EpicStatus = "backlog") {
    setEpicForm({ name, description: "", status: defaultStatus, priority: "medium" });
    setEditingEpic(null);
    setAiSuggestions(null);
    setAiError("");
    setEpicModalOpen(true);
  }

  function openEditEpic(epic: Epic) {
    setEditingEpic(epic);
    setEpicForm({
      name: epic.name,
      description: cleanEpicDescription(epic.description),
      status: epic.status || "backlog",
      priority: extractEpicPriority(epic),
    });
    setAiSuggestions(null);
    setAiError("");
    setEpicModalOpen(true);
  }

  async function handleEpicStatusChange(epicId: string, newStatus: EpicKanbanStatus) {
    const previousEpics = epics;
    // Optimistic UI update
    setEpics((prev) =>
      prev.map((e) => (e.id === epicId ? { ...e, status: newStatus } : e))
    );
    try {
      const res = await fetch(`/api/epics/${epicId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update Epic status");
      setEpics((prev) =>
        prev.map((e) => (e.id === epicId ? { ...e, ...data } : e))
      );
      toast.success(`Epic moved to ${getEpicStatusLabel(newStatus)}`);
    } catch (err) {
      setEpics(previousEpics);
      const msg = err instanceof Error ? err.message : "Failed to update status";
      setError(msg);
      toast.error("Unable to update epic status");
    }
  }

  async function handleEpicPriorityChange(epicId: string, newPriority: EpicPriority) {
    const previousEpics = epics;
    // Optimistic UI update
    setEpics((prev) =>
      prev.map((e) => (e.id === epicId ? { ...e, priority: newPriority } : e))
    );
    try {
      const res = await fetch(`/api/epics/${epicId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ priority: newPriority }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update Epic priority");
      setEpics((prev) =>
        prev.map((e) => (e.id === epicId ? { ...e, ...data, priority: newPriority } : e))
      );
      toast.success(`Priority updated to ${newPriority.toUpperCase()}`);
    } catch (err) {
      setEpics(previousEpics);
      const msg = err instanceof Error ? err.message : "Failed to update priority";
      setError(msg);
      toast.error("Unable to update epic priority");
    }
  }

  async function handleAiCorrectEpicName() {
    if (!epicForm.name.trim()) return;
    setAiCorrecting(true);
    setAiError("");
    try {
      const res = await fetch("/api/epics/correct-name", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: epicForm.name,
          description: epicForm.description,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to correct epic name.");

      const correctedName = String(data.correctedName ?? data.name ?? "").trim();
      const suggestions = Array.from(
        new Set([correctedName, ...(data.alternatives || [])])
      ).filter(Boolean);
      setAiSuggestions(suggestions);

      setEpicForm((prev) => ({
        ...prev,
        name: correctedName || prev.name || "",
        description: prev.description
          ? prev.description
          : data.suggestedDescription || prev.description,
      }));
    } catch (e) {
      setAiError(e instanceof Error ? e.message : "Failed to correct epic name.");
    } finally {
      setAiCorrecting(false);
    }
  }

  async function copyEpicMcpPrompt(epicId: string, epicName?: string) {
    const prompt = [
      `Fetch module/epic ${epicId} with get_epic_spec and follow the module -> story -> task workflow:`,
      `1. Move the module to in_progress via update_epic(epicId, { status: 'in_progress' }) if not already.`,
      `2. For each story in the module:`,
      `   - Check existing tasks with list_tasks(projectId, storyId) so you don't create duplicates.`,
      `   - Move the story to in_development via update_story(storyId, { status: 'in_development' }).`,
      `   - If needed, create one or multiple tasks under the story via create_task(projectId, storyId, ...).`,
      `   - For each task: call start_task_timer(taskId) and update_task(taskId, { status: 'in_progress' }) while making the code changes.`,
      `   - Once the task's code changes are done and verified: call stop_task_timer(taskId) and update_task(taskId, { status: 'done' }).`,
      `   - Once all tasks in the story are done: call update_story(storyId, { status: 'completed' }).`,
      `3. Once all stories in the module are completed: call update_epic(epicId, { status: 'qa_review' }).`,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(prompt);
      toast.success(
        epicName ? `MCP prompt copied for "${epicName}"` : "MCP prompt copied to clipboard"
      );
    } catch {
      toast.error("Unable to copy prompt", "Please copy the epic ID manually.");
    }
  }

  async function copyStoryMcpPrompt(story: Story) {
    const prompt = [
      `Fetch story ${story.id} with get_story_details and follow the module -> story -> task workflow:`,
      `1. Check existing tasks with list_tasks(projectId, storyId) so you don't create duplicates.`,
      `2. Move the story to in_development via update_story(storyId, { status: 'in_development' }) (and move its parent module to in_progress via update_epic if not already).`,
      `3. If needed, create one or multiple tasks under the story via create_task(projectId, storyId, ...).`,
      `4. For each task: call start_task_timer(taskId) and update_task(taskId, { status: 'in_progress' }) while making the code changes.`,
      `5. Once the task's code changes are done and verified: call stop_task_timer(taskId) and update_task(taskId, { status: 'done' }).`,
      `6. Once all tasks in the story are done: call update_story(storyId, { status: 'completed' }).`,
      `7. Check the parent module's stories with list_stories(projectId, epicId); if all stories in the module are completed, call update_epic(epicId, { status: 'qa_review' }).`,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(prompt);
      toast.success(`MCP prompt copied for "${story.title}"`);
    } catch {
      toast.error("Unable to copy prompt", "Please copy the story ID manually.");
    }
  }

  function handleCopyClientLink() {
    if (typeof window === "undefined") return;
    const url = `${window.location.origin}/login`;
    navigator.clipboard.writeText(url);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
    toast.success("Portal link copied");
  }

  // Progress metrics
  const totalStoriesCount = stories.length;
  const newStoriesCount = stories.filter((s) => normalizeStoryStatus(s.status) === "new").length;
  const activeStoriesCount = stories.filter((s) => normalizeStoryStatus(s.status) === "active").length;
  const doneStoriesCount = stories.filter((s) => normalizeStoryStatus(s.status) === "done").length;
  const approvedStoriesCount = stories.filter((s) => s.status === "approved" || s.client_review_status === "approved").length;
  const changesRequestedCount = stories.filter((s) => s.status === "changes_requested").length;

  const progressPercent = totalStoriesCount
    ? Math.round((doneStoriesCount / totalStoriesCount) * 100)
    : 0;

  const statusFilterLabel = statusFilter === "all" ? "All" : statusFilter === "changes" ? "Changes Requested" : getStoryStatusLabel(statusFilter);

  const sortedEpics = useMemo(() => sortEpics(epics), [epics]);
  const filteredEpics = useMemo(
    () => (epicFilter === "all" ? sortedEpics : sortedEpics.filter((e) => e.id === epicFilter)),
    [sortedEpics, epicFilter]
  );
  const filteredStories = useMemo(() => {
    return stories.filter((s) => {
      const matchesStatus =
        statusFilter === "all"
          ? true
          : statusFilter === "changes"
          ? s.status === "changes_requested"
          : normalizeStoryStatus(s.status) === statusFilter;
      const matchesType =
        storyTypeFilter === "all" || extractStoryType(s) === storyTypeFilter;
      return matchesStatus && matchesType;
    });
  }, [stories, statusFilter, storyTypeFilter]);

  const uncategorizedStories = useMemo(
    () => sortStories(filteredStories.filter((s) => !s.epic_id)),
    [filteredStories]
  );

  const visibleEpics = useMemo(() => {
    if (statusFilter === "all" || epicFilter !== "all") {
      return filteredEpics;
    }
    const withStories = filteredEpics.filter((epic) =>
      filteredStories.some((s) => s.epic_id === epic.id)
    );
    return withStories.length > 0 ? withStories : filteredEpics;
  }, [filteredEpics, filteredStories, statusFilter, epicFilter]);

  return (
    <div className="w-full min-w-0 max-w-full overflow-x-hidden">
      <DashboardHeader
        eyebrow="PROJECT"
        title={projectName}
        description={projectDescription}
        badge={
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 border border-emerald-200">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            {projectStatus ? projectStatus.charAt(0).toUpperCase() + projectStatus.slice(1) : "Active"}
          </span>
        }
        backHref="/projects"
        backLabel="Projects"
        actions={
          <div className="flex items-center gap-2 w-full sm:w-auto min-w-0">
            {viewerType === "freelancer" && (
              <div className="relative">
                <Button
                  variant="secondary"
                  className="h-9 sm:h-10 px-3 text-xs sm:text-sm justify-center whitespace-nowrap shadow-2xs"
                  leftIcon={<Building2 size={13} className="shrink-0" />}
                  onClick={openOrgPopover}
                  title={
                    projectOrg
                      ? `Organization: ${projectOrg.name} (click to change or remove)`
                      : "Add project to an organization"
                  }
                >
                  <span className="max-w-[120px] truncate">
                    {projectOrg ? projectOrg.name : "Organization"}
                  </span>
                </Button>

                {orgPopoverOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-30"
                      onClick={() => setOrgPopoverOpen(false)}
                    />
                    <div className="absolute right-0 mt-2 w-72 rounded-2xl border border-[#26211D] bg-[#141210] p-3 shadow-2xl z-40">
                      <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#26211D]">
                        <div>
                          <div className="text-xs font-bold text-white">Organization</div>
                          <div className="text-[11px] text-[#A8A29E]">
                            Add this project to an organization or remove it
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setOrgPopoverOpen(false)}
                          className="p-1 rounded-lg text-[#A8A29E] hover:text-white hover:bg-[#1F1B18] cursor-pointer"
                          aria-label="Close organization popover"
                        >
                          <X size={14} />
                        </button>
                      </div>

                      <div className="max-h-60 overflow-y-auto space-y-1">
                        {loadingOrgs ? (
                          <div className="py-4 text-center text-xs text-[#A8A29E]">
                            Loading organizations...
                          </div>
                        ) : availableOrgs.length === 0 ? (
                          <div className="py-3 text-center text-xs text-[#A8A29E]">
                            No organizations found.{" "}
                            <Link
                              href="/organizations"
                              className="text-[#FB923C] underline hover:text-[#F97316]"
                            >
                              Create one
                            </Link>
                          </div>
                        ) : (
                          availableOrgs.map((org) => {
                            const isCurrent = projectOrg?.id === org.id;
                            return (
                              <button
                                key={org.id}
                                type="button"
                                disabled={updatingOrg || isCurrent}
                                onClick={() => handleSetProjectOrganization(org)}
                                className={`w-full flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition cursor-pointer disabled:opacity-70 ${
                                  isCurrent
                                    ? "bg-[rgba(249,115,22,0.16)] text-white font-semibold"
                                    : "hover:bg-[#1F1B18] text-[#E7E5E4]"
                                }`}
                              >
                                <div className="min-w-0">
                                  <div className="truncate">{org.name}</div>
                                  {org.slug && (
                                    <div className="text-[10px] text-[#A8A29E] truncate">
                                      /{org.slug}
                                    </div>
                                  )}
                                </div>
                                {isCurrent && (
                                  <Check size={14} className="text-[#FB923C] shrink-0" />
                                )}
                              </button>
                            );
                          })
                        )}
                      </div>

                      {projectOrg && (
                        <div className="pt-2 mt-2 border-t border-[#26211D]">
                          <button
                            type="button"
                            disabled={updatingOrg}
                            onClick={() => handleSetProjectOrganization(null)}
                            className="w-full rounded-xl px-2.5 py-2 text-left text-xs font-medium text-rose-400 hover:bg-rose-500/10 transition cursor-pointer disabled:opacity-60"
                          >
                            Remove from organization
                          </button>
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}
            {viewerType === "freelancer" && (
              <div ref={teamPopoverRef} className="relative">
                <Button
                  variant="secondary"
                  className="h-9 sm:h-10 px-3 text-xs sm:text-sm justify-center whitespace-nowrap shadow-2xs"
                  leftIcon={<Users size={13} className="shrink-0" />}
                  onClick={openTeamPopover}
                  title={
                    projectOrg
                      ? `Members in ${projectOrg.name}`
                      : "Assign or remove team members"
                  }
                >
                  <span>Team</span>
                  <span className="ml-1 rounded-full bg-[rgba(249,115,22,0.16)] px-1.5 py-0.5 text-[10px] font-bold text-[#FB923C] tabular-nums">
                    {projectOrg
                      ? orgMembers.length > 0
                        ? new Set([
                            ...assignedOrgMemberIds.filter((id) =>
                              orgMembers.some((m) => m.id === id)
                            ),
                            ...(orgMembers
                              .filter((m) =>
                                projectOwnerId ? m.id === projectOwnerId : m.role === "Owner"
                              )
                              .map((m) => m.id)),
                          ]).size
                        : assignedOrgMemberIds.length
                      : projectTeamMembers.length}
                  </span>
                </Button>

                {teamPopoverOpen && (
                  <div className="absolute right-0 mt-2 w-72 rounded-2xl border border-[#26211D] bg-[#141210] p-3 shadow-2xl z-50">
                      <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#26211D]">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">
                            {projectOrg ? projectOrg.name : "Project Team"}
                          </div>
                          <div className="text-[11px] text-[#A8A29E]">
                            Toggle members to add/remove from project
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setTeamPopoverOpen(false)}
                          className="p-1 rounded-lg text-[#A8A29E] hover:text-white hover:bg-[#1F1B18] cursor-pointer"
                          aria-label="Close team popover"
                        >
                          <X size={14} />
                        </button>
                      </div>

                      {projectOrg ? (
                        <>
                          <div className="max-h-64 overflow-y-auto space-y-1">
                            {loadingOrgMembers ? (
                              <div className="py-4 text-center text-xs text-[#A8A29E]">
                                Loading organization members...
                              </div>
                            ) : orgMembers.length === 0 ? (
                              <div className="py-3 text-center text-xs text-[#A8A29E]">
                                No members in this organization yet.
                              </div>
                            ) : (
                              orgMembers.map((member) => {
                                const isOwner = projectOwnerId
                                  ? member.id === projectOwnerId
                                  : member.role === "Owner";
                                const isAssigned =
                                  isOwner || assignedOrgMemberIds.includes(member.id);
                                const isBusy = togglingMemberId === member.id;
                                return (
                                  <button
                                    key={member.id}
                                    type="button"
                                    disabled={isBusy || isOwner}
                                    onClick={() => {
                                      if (isOwner) return;
                                      handleToggleOrgProjectMember(member.id, isAssigned);
                                    }}
                                    title={
                                      isOwner
                                        ? "Project owner is always included"
                                        : isAssigned
                                        ? "Click to remove from project"
                                        : "Click to add to project"
                                    }
                                    className={`w-full flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition ${
                                      isOwner
                                        ? "bg-[rgba(249,115,22,0.12)] text-white font-semibold cursor-default"
                                        : isAssigned
                                        ? "bg-[rgba(249,115,22,0.16)] text-white font-semibold cursor-pointer disabled:opacity-60"
                                        : "hover:bg-[#1F1B18] text-zinc-200 cursor-pointer disabled:opacity-60"
                                    }`}
                                  >
                                    <div className="min-w-0">
                                      <div className="truncate flex items-center gap-1.5">
                                        <span className="truncate">{member.name}</span>
                                        {isOwner && (
                                          <span className="shrink-0 rounded bg-[#F97316]/20 px-1.5 py-0.2 text-[9px] font-semibold uppercase text-[#FB923C]">
                                            Owner
                                          </span>
                                        )}
                                      </div>
                                      <div className="text-[10px] text-zinc-400 truncate">
                                        {member.reqlyId
                                          ? `@${member.reqlyId}`
                                          : member.email || "member"}{" "}
                                        &bull; {member.role}
                                      </div>
                                    </div>
                                    <span
                                      className={`h-5 w-5 rounded-md flex items-center justify-center shrink-0 border ${
                                        isAssigned
                                          ? isOwner
                                            ? "bg-[#F97316]/75 border-[#F97316]/75 text-white"
                                            : "bg-[#F97316] border-[#F97316] text-white"
                                          : "border-[#3A322B] bg-[#0E0C0A]"
                                      }`}
                                    >
                                      {isAssigned && <Check size={12} />}
                                    </span>
                                  </button>
                                );
                              })
                            )}
                          </div>
                          <div className="pt-2 mt-2 border-t border-[#26211D]">
                            <Link
                              href="/organizations"
                              onClick={() => setTeamPopoverOpen(false)}
                              className="block w-full rounded-xl bg-[#1A1614] border border-[#26211D] px-2.5 py-1.5 text-center text-xs font-medium text-[#FB923C] hover:border-[#F97316]/40 hover:text-[#FDBA74] transition"
                            >
                              Manage organization members
                            </Link>
                          </div>
                        </>
                      ) : (
                        <div className="max-h-64 overflow-y-auto space-y-1">
                          {loadingCompanyTeam ? (
                            <div className="py-4 text-center text-xs text-[#A8A29E]">
                              Loading team members...
                            </div>
                          ) : allCompanyTeamUsers.length === 0 ? (
                            <div className="py-3 text-center text-xs text-[#A8A29E]">
                              No active team members found. Add them in Users first.
                            </div>
                          ) : (
                            allCompanyTeamUsers.map((tu) => {
                              const isAssigned = projectTeamMembers.some((m) => m.id === tu.id);
                              const isBusy = togglingMemberId === tu.id;
                              return (
                                <button
                                  key={tu.id}
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleToggleProjectMember(tu.id, isAssigned)}
                                  className={`w-full flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition cursor-pointer disabled:opacity-60 ${
                                    isAssigned
                                      ? "bg-[rgba(249,115,22,0.16)] text-white font-semibold"
                                      : "hover:bg-[#1F1B18] text-zinc-200"
                                  }`}
                                >
                                  <div className="min-w-0">
                                    <div className="truncate">{tu.name}</div>
                                    <div className="text-[10px] text-zinc-400 truncate">
                                      @{tu.username || "member"} &bull; {tu.role || "Member"}
                                    </div>
                                  </div>
                                  <span
                                    className={`h-5 w-5 rounded-md flex items-center justify-center shrink-0 border ${
                                      isAssigned
                                        ? "bg-[#F97316] border-[#F97316] text-white"
                                        : "border-[#3A322B] bg-[#0E0C0A]"
                                    }`}
                                  >
                                    {isAssigned && <Check size={12} />}
                                  </span>
                                </button>
                              );
                            })
                          )}
                        </div>
                      )}
                    </div>
                )}
              </div>
            )}
            <Button
              variant="secondary"
              className="flex-1 sm:flex-initial h-9 sm:h-10 px-3 sm:px-4 text-xs sm:text-sm justify-center whitespace-nowrap shadow-2xs"
              leftIcon={copiedLink ? <Check size={13} className="text-emerald-600 shrink-0" /> : <Copy size={13} className="shrink-0" />}
              onClick={handleCopyClientLink}
              title="Share client portal link"
            >
              <span className="hidden sm:inline">{copiedLink ? "Link copied" : "Share client portal"}</span>
              <span className="sm:hidden">{copiedLink ? "Copied" : "Share"}</span>
            </Button>
            <Button
              variant="primary"
              className="flex-1 sm:flex-initial h-9 sm:h-10 px-3.5 sm:px-4 text-xs sm:text-sm justify-center whitespace-nowrap font-semibold shadow-2xs"
              leftIcon={<Plus size={13} className="shrink-0" />}
              onClick={() => openCreateEpic()}
            >
              Add Module
            </Button>
          </div>
        }
      />

      <main className="w-full min-w-0 mx-auto max-w-[1720px] px-4 py-5 sm:px-6 lg:px-8 pb-32 lg:pb-4">
        <div className="flex flex-col lg:flex-row lg:items-start gap-5 lg:h-[calc(100vh-112px)] lg:overflow-hidden">
          {/* Mobile Single-Line Bar: Tab Select + Floating Filters Dropdown */}
          <div className="flex lg:hidden items-center justify-between gap-2 w-full">
            <Select
              value={activeTab}
              onChange={(val) => setActiveTab(val as any)}
              ariaLabel="Select workspace section"
              size="sm"
              className="flex-1 min-w-0"
              fullWidth
              options={[
                { value: "hierarchy", label: `Modules (${epics.length}M • ${totalStoriesCount}S)` },
                { value: "tasks", label: `To-Do Tasks (${projectTasks.length})` },
                { value: "notes", label: `Discussion Notes (${notes.filter((n) => n.status !== "archived").length})` },
                { value: "meetings", label: "Meetings" },
                { value: "remuneration", label: "Remuneration" },
              ]}
            />

            {activeTab === "hierarchy" && (
              <div className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => setMobileBarExpanded((prev) => !prev)}
                  aria-expanded={mobileBarExpanded}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#26211D] bg-[#12100E] px-3 text-xs font-semibold text-zinc-200 cursor-pointer"
                >
                  <span>Filters</span>
                  {mobileBarExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                </button>

                {mobileBarExpanded && (
                  <div className="absolute right-0 top-full mt-2 z-30 w-64 rounded-2xl border border-[#26211D] bg-[#12100E] p-3 shadow-2xl space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-zinc-400">View</span>
                      <div className="inline-flex items-center rounded-lg border border-[#26211D] bg-[#080706] p-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            setRequirementsView("hierarchy");
                            setMobileBarExpanded(false);
                          }}
                          className={`rounded-md px-2 py-1 text-[11px] font-semibold cursor-pointer ${
                            requirementsView === "hierarchy" ? "bg-[#1A1614] text-[#FDBA74]" : "text-zinc-400"
                          }`}
                        >
                          Hierarchy
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRequirementsView("kanban");
                            setMobileBarExpanded(false);
                          }}
                          className={`rounded-md px-2 py-1 text-[11px] font-semibold cursor-pointer ${
                            requirementsView === "kanban" ? "bg-[#1A1614] text-[#FDBA74]" : "text-zinc-400"
                          }`}
                        >
                          Kanban
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-zinc-400">Client Sign-off</span>
                      <span className="font-bold text-[#F97316] tabular-nums">
                        {totalStoriesCount > 0 ? Math.round((approvedStoriesCount / totalStoriesCount) * 100) : 0}%
                      </span>
                    </div>

                    <Select
                      value={storyTypeFilter}
                      onChange={(val) => {
                        setStoryTypeFilter(val as "all" | StoryType);
                        setMobileBarExpanded(false);
                      }}
                      ariaLabel="Filter by story type"
                      size="sm"
                      fullWidth
                      options={[
                        { value: "all", label: "All Types" },
                        { value: "feature", label: "Feature" },
                        { value: "bug", label: "Bug" },
                        { value: "test", label: "Test" },
                      ]}
                    />

                    <Select
                      value={statusFilter}
                      onChange={(val) => {
                        setStatusFilter(val as "all" | "changes" | StoryLifecycleStatus);
                        setMobileBarExpanded(false);
                      }}
                      ariaLabel="Filter by story status"
                      size="sm"
                      fullWidth
                      options={[
                        { value: "all", label: `All (${totalStoriesCount})` },
                        { value: "new", label: `New (${newStoriesCount})` },
                        { value: "active", label: `Active (${activeStoriesCount})` },
                        { value: "done", label: `Done (${doneStoriesCount})` },
                        ...(changesRequestedCount > 0
                          ? [{ value: "changes", label: `Changes (${changesRequestedCount})` }]
                          : []),
                      ]}
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Desktop Left Sticky Navigation & Filter Column */}
          <div className="hidden lg:flex lg:flex-col w-64 shrink-0 gap-3.5 lg:max-h-full lg:overflow-y-auto overscroll-contain">
          <aside className="flex flex-col w-full shrink-0 rounded-2xl border border-[#26211D] bg-[#12100E] p-3.5 space-y-5">
            <div>
              <div className="px-2 pb-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                Workspace
              </div>
              <nav className="space-y-1">
                <button
                  type="button"
                  onClick={() => setActiveTab("hierarchy")}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                    activeTab === "hierarchy"
                      ? "bg-[#F97316] text-white shadow-xs"
                      : "text-zinc-400 hover:bg-[#1A1614] hover:text-zinc-100"
                  }`}
                >
                  <span className="inline-flex items-center gap-2 truncate">
                    <Layers size={14} className="shrink-0" />
                    <span className="truncate">Modules & Stories</span>
                  </span>
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[10px] font-mono tabular-nums shrink-0 ${
                      activeTab === "hierarchy" ? "bg-black/20 text-white" : "bg-[#1A1614] text-zinc-400"
                    }`}
                  >
                    {epics.length}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab("tasks")}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                    activeTab === "tasks"
                      ? "bg-[#F97316] text-white shadow-xs"
                      : "text-zinc-400 hover:bg-[#1A1614] hover:text-zinc-100"
                  }`}
                >
                  <span className="inline-flex items-center gap-2 truncate">
                    <CheckSquare size={14} className="shrink-0" />
                    <span className="truncate">To-Do Tasks</span>
                  </span>
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[10px] font-mono tabular-nums shrink-0 ${
                      activeTab === "tasks" ? "bg-black/20 text-white" : "bg-[#1A1614] text-zinc-400"
                    }`}
                  >
                    {projectTasks.length}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab("notes")}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                    activeTab === "notes"
                      ? "bg-[#F97316] text-white shadow-xs"
                      : "text-zinc-400 hover:bg-[#1A1614] hover:text-zinc-100"
                  }`}
                >
                  <span className="inline-flex items-center gap-2 truncate">
                    <FileText size={14} className="shrink-0" />
                    <span className="truncate">Discussion Notes</span>
                  </span>
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[10px] font-mono tabular-nums shrink-0 ${
                      activeTab === "notes" ? "bg-black/20 text-white" : "bg-[#1A1614] text-zinc-400"
                    }`}
                  >
                    {notes.length}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab("meetings")}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                    activeTab === "meetings"
                      ? "bg-[#F97316] text-white shadow-xs"
                      : "text-zinc-400 hover:bg-[#1A1614] hover:text-zinc-100"
                  }`}
                >
                  <span className="inline-flex items-center gap-2 truncate">
                    <Calendar size={14} className="shrink-0" />
                    <span className="truncate">Meetings</span>
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab("remuneration")}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                    activeTab === "remuneration"
                      ? "bg-[#F97316] text-white shadow-xs"
                      : "text-zinc-400 hover:bg-[#1A1614] hover:text-zinc-100"
                  }`}
                >
                  <span className="inline-flex items-center gap-2 truncate">
                    <Receipt size={14} className="shrink-0" />
                    <span className="truncate">Remuneration</span>
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab("flow")}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                    activeTab === "flow"
                      ? "bg-[#F97316] text-white shadow-xs"
                      : "text-zinc-400 hover:bg-[#1A1614] hover:text-zinc-100"
                  }`}
                >
                  <span className="inline-flex items-center gap-2 truncate">
                    <GitBranch size={14} className="shrink-0" />
                    <span className="truncate">Flow Map</span>
                  </span>
                </button>
              </nav>
            </div>

            {/* Client Sign-off Progress */}
            <div className="border-t border-[#26211D] pt-4 px-1 space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold uppercase tracking-wider text-zinc-500">
                  Client Sign-off
                </span>
                <span className="font-bold text-[#FB923C] tabular-nums">
                  {totalStoriesCount > 0 ? Math.round((approvedStoriesCount / totalStoriesCount) * 100) : 0}%
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-[#1A1614] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#F97316] transition-all"
                  style={{
                    width: `${totalStoriesCount > 0 ? Math.round((approvedStoriesCount / totalStoriesCount) * 100) : 0}%`,
                  }}
                />
              </div>
              <p className="text-[11px] text-zinc-500 tabular-nums">
                {approvedStoriesCount} of {totalStoriesCount} stories approved
              </p>
            </div>

            {activeTab === "hierarchy" && (
              <div className="border-t border-[#26211D] pt-4 space-y-3">
                <div>
                  <div className="px-1 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    View
                  </div>
                  <div
                    id="requirements-view-toggle"
                    className="grid grid-cols-2 rounded-xl border border-[#26211D] bg-[#080706] p-1 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => setRequirementsView("hierarchy")}
                      className={`flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-semibold transition cursor-pointer ${
                        requirementsView === "hierarchy"
                          ? "bg-[#F97316] text-white"
                          : "text-zinc-400 hover:text-zinc-100"
                      }`}
                    >
                      <Layers size={12} />
                      <span>Hierarchy</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setRequirementsView("kanban")}
                      className={`flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-semibold transition cursor-pointer ${
                        requirementsView === "kanban"
                          ? "bg-[#F97316] text-white"
                          : "text-zinc-400 hover:text-zinc-100"
                      }`}
                    >
                      <LayoutGrid size={12} />
                      <span>Kanban</span>
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="project-story-type-filter"
                    className="block px-1 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500"
                  >
                    Type
                  </label>
                  <Select
                    id="project-story-type-filter"
                    value={storyTypeFilter}
                    onChange={(val) => setStoryTypeFilter(val as "all" | StoryType)}
                    ariaLabel="Filter by story type"
                    size="sm"
                    fullWidth
                    options={[
                      { value: "all", label: "All Types" },
                      { value: "feature", label: "Feature" },
                      { value: "bug", label: "Bug" },
                      { value: "test", label: "Test" },
                    ]}
                  />
                </div>

                <div>
                  <label
                    htmlFor="project-story-status-filter"
                    className="block px-1 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500"
                  >
                    Status
                  </label>
                  <Select
                    id="project-story-status-filter"
                    value={statusFilter}
                    onChange={(val) =>
                      setStatusFilter(val as "all" | "changes" | StoryLifecycleStatus)
                    }
                    ariaLabel="Filter by story status"
                    size="sm"
                    fullWidth
                    options={[
                      { value: "all", label: `All (${totalStoriesCount})` },
                      { value: "new", label: `New (${newStoriesCount})` },
                      { value: "active", label: `Active (${activeStoriesCount})` },
                      { value: "done", label: `Done (${doneStoriesCount})` },
                      ...(changesRequestedCount > 0
                        ? [{ value: "changes", label: `Changes (${changesRequestedCount})` }]
                        : []),
                    ]}
                  />
                </div>

                {(storyTypeFilter !== "all" || statusFilter !== "all") && (
                  <button
                    type="button"
                    onClick={() => {
                      setStoryTypeFilter("all");
                      setStatusFilter("all");
                    }}
                    className="w-full rounded-xl border border-[#26211D] bg-[#1A1614] px-3 py-1.5 text-xs font-medium text-zinc-300 hover:border-[#3A322B] hover:text-white transition cursor-pointer"
                  >
                    Reset filters
                  </button>
                )}
              </div>
            )}
          </aside>

          {/* Portal target for To-Do Tasks filter card (distinct card stacked under Workspace) */}
          <div
            ref={setTaskFiltersPortal}
            className={activeTab === "tasks" ? "w-full shrink-0" : "hidden"}
          />
          </div>

          {/* Right Main Tab Content (Independent Scroll Region on Desktop) */}
          <section className="flex-1 min-w-0 space-y-4 sm:space-y-6 lg:h-full lg:overflow-y-auto lg:pr-1.5 lg:pb-28 overscroll-contain">

        {activeTab === "meetings" ? (
          <ProjectMeetingsTab
            projectId={projectId}
            projectName={projectName}
            projectTeamMembers={projectTeamMembers}
          />
        ) : activeTab === "remuneration" ? (
          <ProjectRemunerationTab
            projectId={projectId}
            projectName={projectName}
            projectTeamMembers={projectTeamMembers}
          />
        ) : activeTab === "flow" ? (
          <ProjectFlowMap
            fixedProjectId={projectId}
            fixedProjectName={projectName}
          />
        ) : activeTab === "tasks" ? (
          <TasksWorkspace
            fixedProjectId={projectId}
            fixedProjectName={projectName}
            initialTasks={projectTasks}
            sidebarPortalTarget={taskFiltersPortal}
          />
        ) : activeTab === "notes" ? (
          <ProjectNotesWorkspace
            projectId={projectId}
            epics={epics}
            initialNotes={notes}
            onConversionComplete={handleNoteConversionComplete}
            onNavigateToEpic={(epicId) => {
              setActiveTab("hierarchy");
              setCollapsedEpicIds((prev) => ({ ...prev, [epicId]: false }));
              setEpicFilter("all");
            }}
          />
        ) : (
          <>

        {error && (
          <div className="rounded-xl border border-rose-200/80 bg-rose-50/80 p-4 text-xs sm:text-sm text-[#E11D48]">
            {error}
          </div>
        )}

        {/* Requirements Hierarchy Layout: Kanban Board View vs Standard Split Hierarchy View */}
        {requirementsView === "kanban" ? (
          <div className="w-full min-w-0 transition-opacity duration-200 animate-in fade-in">
            <EpicKanbanBoard
              epics={epics}
              stories={stories}
              onEditEpic={openEditEpic}
              onDeleteEpic={deleteEpic}
              onAddStory={(epicId) => {
                openAddStoryModal(epicId, "ai");
              }}
              onStatusChange={handleEpicStatusChange}
              onPriorityChange={handleEpicPriorityChange}
              onCreateEpicInStatus={(status) => openCreateEpic("", status)}
              onNavigateToEpic={(epicId) => {
                setRequirementsView("hierarchy");
                setCollapsedEpicIds((prev) => ({ ...prev, [epicId]: false }));
                setEpicFilter(epicId);
              }}
            />
          </div>
        ) : (
        /* Split View when story selected; Full Width when browsing modules */
        <div
          className={`grid gap-6 items-start w-full min-w-0 transition-opacity duration-200 animate-in fade-in ${
            editing ? "xl:grid-cols-[1.1fr_0.9fr]" : "grid-cols-1"
          }`}
        >
          {/* Left Column: Epics and Stories List (2-column grid when no story is selected) */}
          <div
            className={
              editing
                ? "space-y-3 sm:space-y-4 w-full min-w-0"
                : "grid grid-cols-1 xl:grid-cols-2 gap-4 w-full min-w-0 items-stretch"
            }
          >
            {epics.length === 0 && stories.length === 0 ? (
              <EmptyState
                icon={Layers}
                title="No Modules yet"
                description="Create your first Module to organize feature and bug stories under this project."
                action={
                  <Button
                    variant="primary"
                    size="md"
                    leftIcon={<Plus size={14} />}
                    onClick={() => openCreateEpic()}
                  >
                    Create Module
                  </Button>
                }
              />
            ) : filteredStories.length === 0 && statusFilter !== "all" ? (
              <div className="rounded-[18px] border border-dashed border-[rgba(15,23,42,0.12)] bg-white/80 backdrop-blur-[16px] p-8 sm:p-12 text-center shadow-[0_8px_30px_rgba(15,23,42,0.04)]">
                <div className="mx-auto grid h-10 w-10 place-items-center rounded-xl bg-[rgba(249,115,22,0.10)] text-[#F97316] mb-3 shadow-sm border border-[rgba(249,115,22,0.15)]">
                  <Filter size={18} />
                </div>
                <h4 className="text-sm font-semibold text-[#0F172A]">
                  No {statusFilterLabel} stories found
                </h4>
                <p className="mt-1 text-xs text-[#334155] max-w-xs mx-auto leading-relaxed">
                  There are currently no stories matching the &ldquo;{statusFilterLabel}&rdquo; status in this project.
                </p>
                <div className="mt-4">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setStatusFilter("all")}
                  >
                    Show all stories ({totalStoriesCount})
                  </Button>
                </div>
              </div>
            ) : (
              <>
                {visibleEpics.map((epic) => {
                  const allEpicStories = stories.filter((s) => s.epic_id === epic.id);
                  const epicStories = sortStories(filteredStories.filter((s) => s.epic_id === epic.id));
                  const approvedCount = epicStories.filter((s) => s.status === "approved").length;
                  const changesCount = epicStories.filter((s) => s.status === "changes_requested").length;
                  const epicNotes = notes.filter((n) => n.epic_id === epic.id && n.status !== "archived");

                  // Derive module status automatically from its stories (no To Do state; all done -> QA Review)
                  const derivedStatus: EpicKanbanStatus = (() => {
                    if (allEpicStories.length === 0) return "backlog";
                    const normalized = allEpicStories.map((s) => (s.status || "").toLowerCase());
                    if (normalized.every((st) => st === "done" || st === "completed")) {
                      return normalizeEpicStatus(epic.status) === "done" ? "done" : "qa_review";
                    }
                    if (
                      normalized.some(
                        (st) =>
                          st === "active" ||
                          st === "in_development" ||
                          st === "review" ||
                          st === "changes_requested" ||
                          st === "done" ||
                          st === "completed"
                      )
                    ) {
                      return "in_progress";
                    }
                    return "backlog";
                  })();

                  return (
                    <EpicFolder
                      key={epic.id}
                      id={epic.id}
                      name={epic.name}
                      description={epic.description}
                      status={derivedStatus}
                      priority={epic.priority}
                      creatorName={projectTeamMembers.find(tm => tm.id === epic.created_by_id)?.name || undefined}
                      storyCount={epicStories.length}
                      isExpanded={false}
                      hideInlineMediaButton
                      autoStatus
                      onToggle={() => setDrawerEpicId(epic.id)}
                      onStatusCycle={(newStatus) => handleEpicStatusChange(epic.id, newStatus)}
                      onPriorityChange={(newPriority) => handleEpicPriorityChange(epic.id, newPriority)}
                      headerExtra={
                        <span className="flex items-center gap-1.5 text-[10px] sm:text-[11px] font-medium flex-wrap">
                          <span className="text-[rgba(15,23,42,0.2)]">&bull;</span>
                          <span className="text-[#059669]">{approvedCount} approved</span>
                          {changesCount > 0 && (
                            <>
                              <span className="text-[rgba(15,23,42,0.2)]">&bull;</span>
                              <span className="text-[#E11D48]">{changesCount} changes</span>
                            </>
                          )}
                          {epicNotes.length > 0 && (
                            <>
                              <span className="text-[rgba(15,23,42,0.2)]">&bull;</span>
                              <span className="text-[#C2410C] font-semibold">
                                {epicNotes.length} {epicNotes.length === 1 ? "note" : "notes"}
                              </span>
                            </>
                          )}
                        </span>
                      }
                      actions={
                        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                          <Button
                            variant="secondary"
                            size="sm"
                            leftIcon={<Copy size={12} className="text-[#C2410C] sm:w-3.5 sm:h-3.5" />}
                            onClick={() => copyEpicMcpPrompt(epic.id, epic.name)}
                            className="text-xs w-6 sm:w-auto p-0 sm:px-2.5 h-6 sm:h-7 !rounded-lg border border-[rgba(15,23,42,0.12)] shadow-2xs"
                            title={`Copy MCP prompt for ${epic.name}`}
                          >
                            <span className="hidden sm:inline">MCP Prompt</span>
                          </Button>

                          <Button
                            variant="secondary"
                            size="sm"
                            leftIcon={<Plus size={12} className="text-[#F97316] sm:w-3.5 sm:h-3.5" />}
                            onClick={() => openAddStoryModal(epic.id, "manual")}
                            className="text-xs w-6 sm:w-auto p-0 sm:px-2.5 h-6 sm:h-7 !rounded-lg border border-[rgba(15,23,42,0.12)] shadow-2xs"
                            title={`Add story manually or with AI to ${epic.name}`}
                          >
                            <span className="hidden sm:inline">Story</span>
                          </Button>

                          <DropdownMenu
                            ariaLabel={`Actions for ${epic.name}`}
                            triggerClassName="grid h-6 w-6 sm:h-7 sm:w-7 place-items-center !rounded-lg border border-[rgba(15,23,42,0.12)] bg-white text-[#334155] hover:text-[#0F172A] hover:border-[rgba(249,115,22,0.3)] shadow-2xs transition-all cursor-pointer"
                            items={[
                              ...(viewerId ? [{
                                label: "Module Discussion",
                                icon: <MessageSquare size={14} />,
                                onClick: () => { window.location.href = `/project/${projectId}/epics/${epic.id}/discussion`; },
                              }] : []),
                              {
                                label: epicNotes.length > 0 ? `Module Notes (${epicNotes.length})` : "Module Notes",
                                icon: <FileText size={14} />,
                                onClick: () => setActiveEpicForNotes(epic),
                              },
                              {
                                label: "Attachments",
                                icon: <Paperclip size={14} />,
                                onClick: () => setActiveEpicForMedia(epic),
                              },
                              {
                                label: "Generate AI Prompt",
                                icon: <Code2 size={14} />,
                                onClick: () => setEpicPromptTarget(epic),
                              },
                              {
                                label: "Edit Module",
                                icon: <Edit2 size={14} />,
                                onClick: () => openEditEpic(epic),
                              },
                              {
                                label: "Delete Module",
                                icon: <Trash2 size={14} />,
                                variant: "danger" as const,
                                onClick: () => deleteEpic(epic.id),
                              },
                            ]}
                          />

                          {viewerId && (
                            <Link
                              href={`/project/${projectId}/epics/${epic.id}/discussion`}
                              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 shadow-sm border border-slate-200 hover:bg-slate-50 transition"
                            >
                              <MessageSquare size={13} className="text-[#C2410C]" />
                              <span>Discussion</span>
                            </Link>
                          )}
                        </div>
                      }
                      emptyMessage={statusFilter !== "all" || storyTypeFilter !== "all" ? "No matching stories in this Module." : "No stories in this Module yet."}
                      emptyAction={
                        <div className="flex flex-wrap items-center justify-center gap-2">
                          <Button
                            variant="secondary"
                            size="sm"
                            leftIcon={<Plus size={13} />}
                            onClick={() => openAddStoryModal(epic.id)}
                          >
                            Add Story / Bug
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-[#C2410C]"
                            leftIcon={<Sparkles size={13} />}
                            onClick={() => openAddStoryModal(epic.id, "ai")}
                          >
                            Generate with AI
                          </Button>
                        </div>
                      }
                    >
                      {epicStories.map((story) => (
                        <StoryCard
                          key={story.id}
                          story={story}
                          isSelected={editing?.id === story.id}
                          openFeedbackCount={feedbackCounts[story.id] || 0}
                          creatorName={projectTeamMembers.find(tm => tm.id === story.created_by_id)?.name}
                          tasksCount={taskCountsByStory[story.id]}
                          completedTasksCount={completedTaskCountsByStory[story.id]}
                          onCreateTask={(s) => {
                            setStoryForTask(s);
                            setStoryTaskModalOpen(true);
                          }}
                          onEditGitLinks={(s, field) => setStoryGitLink({ story: s, field })}
                          onStatusChange={(s, nextStatus) => handleStoryStatusChange(s.id, nextStatus)}
                          assignableMembers={storyAssignableMembers}
                          onToggleAssignee={handleToggleStoryAssignee}
                          onDelete={(s) => deleteStory(s.id)}
                          onClick={() => router.push(`/project/${projectId}/stories/${story.id}`)}
                        />
                      ))}
                    </EpicFolder>
                  );
                })}

                {/* Uncategorized Stories */}
                {epicFilter === "all" && uncategorizedStories.length > 0 && (
                  <EpicFolder
                    id="uncategorized"
                    name="Uncategorized"
                    description="Requirements not assigned to an Epic"
                    storyCount={uncategorizedStories.length}
                    isExpanded={false}
                    onToggle={() => setDrawerEpicId("uncategorized")}
                    isUncategorized={true}
                  >
                    {uncategorizedStories.map((story) => (
                      <StoryCard
                        key={story.id}
                        story={story}
                        isSelected={editing?.id === story.id}
                        openFeedbackCount={feedbackCounts[story.id] || 0}
                        creatorName={projectTeamMembers.find(tm => tm.id === story.created_by_id)?.name}
                        tasksCount={taskCountsByStory[story.id]}
                        completedTasksCount={completedTaskCountsByStory[story.id]}
                        onCreateTask={(s) => {
                          setStoryForTask(s);
                          setStoryTaskModalOpen(true);
                        }}
                        onEditGitLinks={(s, field) => setStoryGitLink({ story: s, field })}
                        onStatusChange={(s, nextStatus) => handleStoryStatusChange(s.id, nextStatus)}
                        assignableMembers={storyAssignableMembers}
                        onToggleAssignee={handleToggleStoryAssignee}
                        onClick={() => router.push(`/project/${projectId}/stories/${story.id}`)}
                      />
                    ))}
                  </EpicFolder>
                )}
              </>
            )}
          </div>

          {/* Right Column: Story Document Inspector / Editor */}
          <div
            id="story-editor-section"
            className={
              editing
                ? "max-lg:fixed max-lg:inset-0 max-lg:z-40 max-lg:overflow-y-auto max-lg:bg-[#F8F9FB] max-lg:p-3.5 sm:max-lg:p-6 max-lg:pb-20 lg:sticky lg:top-[5.25rem] lg:self-start lg:max-h-[calc(100vh-6.75rem)] lg:overflow-y-auto lg:overscroll-contain pr-1 z-10 animate-in fade-in max-lg:slide-in-from-bottom-4 duration-200"
                : "hidden lg:block lg:sticky lg:top-[5.25rem] lg:self-start z-10"
            }
          >
            {editing ? (
              <div className="space-y-3 pb-16 lg:pb-24">
                {/* Mobile Back to Stories Bar */}
                <div className="lg:hidden sticky top-0 z-20 -mx-3.5 -mt-3.5 sm:-mx-6 sm:-mt-6 px-4 py-3 bg-white/95 backdrop-blur-md border-b border-[rgba(15,23,42,0.08)] flex items-center justify-between shadow-2xs">
                  <button
                    type="button"
                    onClick={() => setEditing(null)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#C2410C] bg-[rgba(249,115,22,0.08)] hover:bg-[rgba(249,115,22,0.14)] px-3 py-1.5 rounded-xl border border-[rgba(249,115,22,0.18)] transition active:scale-95 cursor-pointer"
                  >
                    <ArrowLeft size={14} />
                    <span>Back to Stories</span>
                  </button>
                  <span className="text-xs font-semibold uppercase tracking-wider text-[#334155]">
                    Story Inspector
                  </span>
                </div>

                <StoryEditor
                  story={editing}
                  epics={epics}
                  viewerType="freelancer"
                  isReviewer={true}
                  onCancel={() => setEditing(null)}
                  onFeedbackChange={handleFeedbackChange}
                  onStatusChange={(newStatus) => handleStoryStatusChange(editing.id, newStatus)}
                  onSave={async (updated) => {
                    await updateStory(editing.id, {
                      title: updated.title,
                      description: updated.description,
                      story_type: (updated as any).story_type,
                      acceptance_criteria: updated.acceptance_criteria,
                      assumptions: updated.assumptions,
                      clarifications: updated.clarifications,
                      epic_id: updated.epic_id,
                      status: updated.status,
                      feature_branch: updated.feature_branch ?? null,
                      pull_request_url: updated.pull_request_url ?? null,
                    });
                  }}
                  onCreateEpic={openCreateEpic}
                  onDelete={() => deleteStory(editing.id)}
                />
              </div>
            ) : null}
          </div>
        </div>
        )}
          </>
        )}
          </section>
        </div>
      </main>


      {/* Right-Side Module Details Slide-Over Drawer */}
      {drawerEpicId && (() => {
        const isUncat = drawerEpicId === "uncategorized";
        const activeEpic = isUncat ? null : epics.find((e) => e.id === drawerEpicId) ?? null;
        if (!isUncat && !activeEpic) return null;
        const { bugsByStory, taskLinkedBugIds, bugTaskIdMap } = (() => {
          const byStory: Record<string, Story[]> = {};
          const linkedIds = new Set<string>();
          const bugToTask: Record<string, string> = {};
          const taskStoryMap = new Map<string, string>();
          const taskCodeMap = new Map<string, { id: string; storyId: string }>();
          for (const t of projectTasks) {
            const sid = t.story_id || (t as any).storyId;
            if (t.id && sid) {
              taskStoryMap.set(t.id, String(sid));
              if (t.tracking_code) {
                taskCodeMap.set(String(t.tracking_code), { id: t.id, storyId: String(sid) });
              }
            }
          }
          const uuidRe =
            /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

          for (const s of stories) {
            if (extractStoryType(s) !== "bug") continue;
            const meta = `${s.raw_requirement || ""}\n${s.description || ""}`;
            const taskParamMatch = meta.match(/taskId=([0-9a-f-]{36})/i);
            const raisedMatch = meta.match(
              /Raised from task:[^(]*\(([0-9a-f-]{36})\)/i
            );
            const taskCodeMatch = meta.match(/TaskCode:\s*#(\d{6})/i);
            const codeTarget = taskCodeMatch?.[1]
              ? taskCodeMap.get(taskCodeMatch[1])
              : undefined;
            const refTaskId =
              taskParamMatch?.[1] ||
              raisedMatch?.[1] ||
              codeTarget?.id ||
              (meta.toLowerCase().includes("raised from task")
                ? meta.match(uuidRe)?.[0]
                : undefined);

            let parentStoryId = refTaskId ? taskStoryMap.get(refTaskId) : undefined;
            if (!parentStoryId && codeTarget) {
              parentStoryId = codeTarget.storyId;
            }
            if (!parentStoryId) {
              const storyTitleMatch = meta.match(/\|\s*Story:\s*"([^"]+)"/i);
              if (storyTitleMatch?.[1]) {
                const needle = storyTitleMatch[1].toLowerCase().trim();
                const found = stories.find(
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
            if (!byStory[parentStoryId]) byStory[parentStoryId] = [];
            byStory[parentStoryId].push(s);
          }
          return { bugsByStory: byStory, taskLinkedBugIds: linkedIds, bugTaskIdMap: bugToTask };
        })();

        const drawerStories = sortStories(
          (isUncat
            ? uncategorizedStories
            : filteredStories.filter((s) => s.epic_id === drawerEpicId)
          ).filter((s) => !taskLinkedBugIds.has(s.id))
        );
        const activeDrawerStory = drawerStoryId
          ? stories.find((s) => s.id === drawerStoryId) ?? null
          : null;
        const closeDrawer = () => {
          setDrawerStoryId(null);
          setDrawerEpicId(null);
        };
        return (
          <div className="fixed inset-0 z-50 flex justify-end">
            <div
              className="fixed inset-0 bg-black/65 backdrop-blur-sm transition-opacity"
              onClick={closeDrawer}
            />
            <aside className="relative z-10 flex h-full w-full max-w-2xl flex-col border-l border-[#26211D] bg-[#080706] shadow-2xl animate-in slide-in-from-right duration-200">
              {activeDrawerStory ? (
                <>
                  <div className="flex items-center justify-between gap-3 border-b border-[#26211D] bg-[#12100E]/90 px-5 py-3.5">
                    <button
                      type="button"
                      onClick={() => setDrawerStoryId(null)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#26211D] bg-[#1A1614] px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:border-[#F97316]/45 hover:text-white transition cursor-pointer"
                    >
                      <ArrowLeft size={13} />
                      <span>Back to stories</span>
                    </button>
                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        variant="secondary"
                        size="sm"
                        leftIcon={<Copy size={13} />}
                        onClick={() => copyStoryMcpPrompt(activeDrawerStory)}
                        title="Copy MCP coding prompt for this story"
                      >
                        Story MCP Prompt
                      </Button>
                      <Link
                        href={`/project/${projectId}/stories/${activeDrawerStory.id}`}
                        onClick={closeDrawer}
                        className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-[#F97316]/40 bg-[#F97316]/15 px-3 text-xs font-semibold text-[#FB923C] hover:bg-[#F97316]/25 hover:text-white transition"
                        title="Open full story page"
                      >
                        <ExternalLink size={13} />
                        <span>Open</span>
                      </Link>
                      <button
                        type="button"
                        onClick={closeDrawer}
                        aria-label="Close drawer"
                        className="grid h-8 w-8 place-items-center rounded-lg border border-[#26211D] bg-[#1A1614] text-zinc-300 hover:text-white cursor-pointer"
                      >
                        <X size={15} />
                      </button>
                    </div>
                  </div>
                  <div className="flex-1 overflow-y-auto px-4 sm:px-6 pt-4 sm:pt-6 pb-0">
                    <StoryEditor
                      story={activeDrawerStory}
                      epics={epics}
                      viewerType="freelancer"
                      isReviewer={true}
                      embedded={true}
                      onCancel={() => setDrawerStoryId(null)}
                      onFeedbackChange={handleFeedbackChange}
                      onStatusChange={(newStatus) =>
                        handleStoryStatusChange(activeDrawerStory.id, newStatus)
                      }
                      onSave={async (updated) => {
                        await updateStory(activeDrawerStory.id, {
                          title: updated.title,
                          description: updated.description,
                          story_type: (updated as any).story_type,
                          acceptance_criteria: updated.acceptance_criteria,
                          assumptions: updated.assumptions,
                          clarifications: updated.clarifications,
                          epic_id: updated.epic_id,
                          status: updated.status,
                          feature_branch: updated.feature_branch ?? null,
                          pull_request_url: updated.pull_request_url ?? null,
                        });
                      }}
                      onCreateEpic={openCreateEpic}
                      onDelete={async () => {
                        await deleteStory(activeDrawerStory.id);
                        setDrawerStoryId(null);
                      }}
                    />
                  </div>
                </>
              ) : (
                <>
                  <div className="flex items-start justify-between gap-3 border-b border-[#26211D] bg-[#12100E]/90 px-5 py-4">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-[#F97316]">
                          {isUncat ? "Uncategorized" : "Module"}
                        </span>
                        <span className="rounded-full border border-[#26211D] bg-[#1A1614] px-2 py-0.5 text-[11px] font-semibold text-zinc-200 tabular-nums">
                          {drawerStories.length} {drawerStories.length === 1 ? "story" : "stories"}
                        </span>
                      </div>
                      <h3 className="mt-1 text-base sm:text-lg font-semibold text-white truncate">
                        {isUncat ? "Uncategorized Stories" : activeEpic?.name}
                      </h3>
                      {!isUncat && activeEpic?.description && (
                        <p className="mt-1 text-xs text-zinc-400 line-clamp-2">
                          {activeEpic.description}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {!isUncat && activeEpic && (
                        <>
                          {normalizeEpicStatus(activeEpic.status) === "qa_review" && (
                            <Button
                              variant="secondary"
                              size="sm"
                              leftIcon={<CheckCircle2 size={13} className="text-emerald-500" />}
                              onClick={() => handleEpicStatusChange(activeEpic.id, "done")}
                              title="Mark QA as done and move module to Done"
                            >
                              QA Done
                            </Button>
                          )}
                          <Button
                            variant="secondary"
                            size="sm"
                            leftIcon={<Copy size={13} />}
                            onClick={() => copyEpicMcpPrompt(activeEpic.id, activeEpic.name)}
                            title="Copy MCP coding prompt for this module"
                          >
                            MCP Prompt
                          </Button>
                          <Button
                            variant="primary"
                            size="sm"
                            leftIcon={<Plus size={13} />}
                            onClick={() => {
                              closeDrawer();
                              openAddStoryModal(activeEpic.id, "manual");
                            }}
                          >
                            Story
                          </Button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={closeDrawer}
                        aria-label="Close module drawer"
                        className="grid h-8 w-8 place-items-center rounded-lg border border-[#26211D] bg-[#1A1614] text-zinc-300 hover:text-white cursor-pointer"
                      >
                        <X size={15} />
                      </button>
                    </div>
                  </div>

                  <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-3">
                    {drawerStories.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-[#26211D] bg-[#12100E]/50 p-8 text-center">
                        <p className="text-sm font-medium text-zinc-300">No stories in this module yet</p>
                        <p className="mt-1 text-xs text-zinc-500">
                          Add a story manually or generate scope with AI.
                        </p>
                      </div>
                    ) : (
                      drawerStories.map((story, idx) => {
                        const storyTasks = tasksByStory[story.id] || [];
                        const storyBugs = bugsByStory[story.id] || [];
                        const doneCount = completedTaskCountsByStory[story.id] || 0;
                        const isTasksOpen = Boolean(expandedStoryTaskIds[story.id]);
                        const isBugsOpen = Boolean(expandedStoryBugIds[story.id]);
                        const storyTaskIdSet = new Set(storyTasks.map((t) => t.id));
                        const nestedBugsByTask: Record<string, Story[]> = {};
                        const standaloneBugs: Story[] = [];
                        for (const bug of storyBugs) {
                          const linkedTaskId = bugTaskIdMap[bug.id];
                          if (isTasksOpen && isBugsOpen && linkedTaskId && storyTaskIdSet.has(linkedTaskId)) {
                            if (!nestedBugsByTask[linkedTaskId]) nestedBugsByTask[linkedTaskId] = [];
                            nestedBugsByTask[linkedTaskId].push(bug);
                          } else {
                            standaloneBugs.push(bug);
                          }
                        }

                        const renderBugRow = (bug: Story) => {
                          const isBugDone =
                            (bug.status || "").toLowerCase() === "done" ||
                            (bug.status || "").toLowerCase() === "completed";
                          return (
                            <div
                              key={bug.id}
                              className="flex items-center justify-between gap-2.5 py-1.5 hover:bg-[#191212] px-2.5 rounded-xl transition"
                            >
                              {/* Left end: Quick Mark Done toggle */}
                              <button
                                type="button"
                                onClick={() =>
                                  handleStoryStatusChange(bug.id, isBugDone ? "new" : "done")
                                }
                                aria-label={
                                  isBugDone
                                    ? `Reopen ${bug.title}`
                                    : `Mark ${bug.title} as done`
                                }
                                title={isBugDone ? "Reopen bug" : "Mark bug as done"}
                                className={`shrink-0 grid h-5 w-5 place-items-center rounded-full border transition cursor-pointer ${
                                  isBugDone
                                    ? "bg-emerald-500/20 border-emerald-400/60 text-emerald-400"
                                    : "border-rose-500/45 text-transparent hover:border-emerald-400"
                                }`}
                              >
                                <Check size={11} strokeWidth={3} />
                              </button>

                              <button
                                type="button"
                                onClick={() => setDrawerStoryId(bug.id)}
                                className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                              >
                                <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-rose-500/15 border border-rose-500/30 text-rose-400">
                                  <Bug size={11} />
                                </span>
                                <span className="flex items-center gap-1.5 min-w-0 text-xs font-medium">
                                  {bug.tracking_code && (
                                    <Tooltip content={`Copy #${bug.tracking_code}`} side="top" align="left" className="shrink-0">
                                      <span
                                        role="button"
                                        tabIndex={0}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          const text = `#${bug.tracking_code}`;
                                          navigator.clipboard?.writeText(text).then(
                                            () => toast.success(`Copied ${text}`),
                                            () => toast.error("Failed to copy ID")
                                          );
                                        }}
                                        onKeyDown={(e) => {
                                          if (e.key === "Enter" || e.key === " ") {
                                            e.preventDefault();
                                            e.stopPropagation();
                                            const text = `#${bug.tracking_code}`;
                                            navigator.clipboard?.writeText(text).then(
                                              () => toast.success(`Copied ${text}`),
                                              () => toast.error("Failed to copy ID")
                                            );
                                          }
                                        }}
                                        className="shrink-0 font-mono text-[10px] font-semibold text-rose-300/90 bg-rose-500/10 px-1.5 py-0.2 rounded border border-rose-500/25 tabular-nums cursor-copy hover:ring-1 hover:ring-rose-500/50 transition"
                                      >
                                        #{bug.tracking_code}
                                      </span>
                                    </Tooltip>
                                  )}
                                  <span
                                    className={`truncate ${
                                      isBugDone ? "line-through text-zinc-500" : "text-zinc-200"
                                    }`}
                                  >
                                    {bug.title}
                                  </span>
                                </span>
                              </button>

                              <div className="flex items-center gap-1.5 shrink-0">
                                {/* Assign Bug Popover */}
                                {viewerType !== "client" && (
                                  <div className="relative" onClick={(e) => e.stopPropagation()}>
                                    {(() => {
                                      const bugAssignee = bug.reviewers?.[0] || null;
                                      const bugKey = `bug:${bug.id}`;
                                      const isOpen = openTaskAssignId === bugKey;
                                      const getInit = (n?: string | null) => {
                                        const clean = (n || "?").trim();
                                        const parts = clean.split(/\s+/);
                                        return parts.length >= 2
                                          ? `${parts[0][0]}${parts[1][0]}`.toUpperCase()
                                          : clean.slice(0, 2).toUpperCase();
                                      };
                                      return (
                                        <>
                                          <button
                                            type="button"
                                            onClick={() => setOpenTaskAssignId(isOpen ? null : bugKey)}
                                            aria-label={`Assign ${bug.title}`}
                                            title={
                                              bugAssignee?.name
                                                ? `Assigned: ${bugAssignee.name}`
                                                : "Assign bug"
                                            }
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

                                          {isOpen && (
                                            <>
                                              <div
                                                className="fixed inset-0 z-30"
                                                onClick={() => setOpenTaskAssignId(null)}
                                              />
                                              <div className="absolute right-0 top-full mt-1.5 z-40 w-56 rounded-xl border border-[#2C2621] bg-[#12100E] p-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.65)]">
                                                <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                                                  Assign Bug
                                                </div>
                                                {storyAssignableMembers.length === 0 ? (
                                                  <div className="px-2 py-2.5 text-[11px] text-zinc-500">
                                                    No team members in this project yet.
                                                  </div>
                                                ) : (
                                                  <div className="max-h-48 overflow-y-auto space-y-0.5">
                                                    {storyAssignableMembers.map((member) => {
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
                                                          onClick={async () => {
                                                            await handleToggleStoryAssignee(
                                                              bug,
                                                              member.id,
                                                              !isAssigned
                                                            );
                                                            setOpenTaskAssignId(null);
                                                          }}
                                                          className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition cursor-pointer ${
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
                                )}

                                <Select
                                  value={
                                    BUG_QUICK_STATUSES.some((st) => st.value === bug.status)
                                      ? bug.status
                                      : normalizeStoryStatus(bug.status)
                                  }
                                  onChange={(val) =>
                                    handleStoryStatusChange(bug.id, val as StoryStatus)
                                  }
                                  ariaLabel={`Change status for ${bug.title}`}
                                  size="sm"
                                  align="right"
                                  menuWidthClass="w-36"
                                  triggerClassName="group inline-flex h-7 items-center gap-1.5 rounded-lg border border-[#26211D] bg-[#14110E] px-2 text-[10px] font-semibold text-zinc-200 outline-none transition hover:border-rose-400/50 focus:outline-none focus-visible:border-rose-400 focus-visible:ring-2 focus-visible:ring-rose-500/25 cursor-pointer"
                                  options={BUG_QUICK_STATUSES.map((opt) => ({
                                    value: opt.value,
                                    label: opt.label,
                                  }))}
                                />

                                {viewerType !== "client" && (
                                  <DeleteConfirmPopover
                                    label="Delete bug?"
                                    title="Delete bug"
                                    ariaLabel={`Delete ${bug.title}`}
                                    onConfirm={() => deleteStoryById(bug.id)}
                                  />
                                )}

                                <button
                                  type="button"
                                  onClick={() => setDrawerStoryId(bug.id)}
                                  aria-label={`Open details for ${bug.title}`}
                                  title="Open bug details"
                                  className="shrink-0 inline-flex h-7 items-center gap-1.5 rounded-lg border border-[#26211D] bg-[#14110E] px-2.5 text-[10px] font-semibold text-zinc-300 hover:border-rose-400/50 hover:text-rose-300 transition cursor-pointer"
                                >
                                  <ExternalLink size={11} />
                                  <span className="hidden sm:inline">Details</span>
                                </button>
                              </div>
                            </div>
                          );
                        };

                        return (
                          <div key={story.id || `story-${idx}`}>
                            <StoryCard
                              story={story}
                              isSelected={editing?.id === story.id}
                              openFeedbackCount={feedbackCounts[story.id] || 0}
                              creatorName={projectTeamMembers.find((tm) => tm.id === story.created_by_id)?.name}
                              tasksCount={taskCountsByStory[story.id]}
                              completedTasksCount={completedTaskCountsByStory[story.id]}
                              onCopyMcpPrompt={copyStoryMcpPrompt}
                              onStatusChange={(s, newStatus) => handleStoryStatusChange(s.id, newStatus)}
                              assignableMembers={storyAssignableMembers}
                              onToggleAssignee={handleToggleStoryAssignee}
                              onDelete={(s) => deleteStoryById(s.id)}
                              onClick={() => setDrawerStoryId(story.id)}
                              bottomSection={
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-3 min-w-0">
                                    <button
                                      type="button"
                                      disabled={storyTasks.length === 0}
                                      onClick={() => {
                                        if (storyTasks.length === 0) return;
                                        setExpandedStoryTaskIds((prev) => ({
                                          ...prev,
                                          [story.id]: !prev[story.id],
                                        }));
                                      }}
                                      className={`flex items-center gap-1.5 text-[11px] font-semibold transition py-0.5 ${
                                        storyTasks.length === 0
                                          ? "text-zinc-500 cursor-default"
                                          : "text-zinc-300 hover:text-white cursor-pointer"
                                      }`}
                                    >
                                      {storyTasks.length > 0 &&
                                        (isTasksOpen ? (
                                          <ChevronDown size={13} className="text-[#FB923C] shrink-0" />
                                        ) : (
                                          <ChevronUp size={13} className="rotate-90 text-zinc-500 shrink-0" />
                                        ))}
                                      <CheckSquare size={12} className="text-[#F97316] shrink-0" />
                                      <span>Tasks</span>
                                      <span className="rounded-full bg-[#1A1614] border border-[#26211D] px-1.5 py-0.2 text-[10px] font-mono tabular-nums text-zinc-400">
                                        {doneCount}/{storyTasks.length}
                                      </span>
                                    </button>

                                    {storyBugs.length > 0 && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setExpandedStoryBugIds((prev) => ({
                                            ...prev,
                                            [story.id]: !prev[story.id],
                                          }))
                                        }
                                        className="flex items-center gap-1.5 text-[11px] font-semibold text-rose-300 hover:text-rose-200 transition cursor-pointer py-0.5"
                                      >
                                        {isBugsOpen ? (
                                          <ChevronDown size={13} className="text-rose-400 shrink-0" />
                                        ) : (
                                          <ChevronUp size={13} className="rotate-90 text-rose-400/70 shrink-0" />
                                        )}
                                        <Bug size={12} className="text-rose-400 shrink-0" />
                                        <span>Bugs</span>
                                        <span className="rounded-full bg-rose-500/15 border border-rose-500/30 px-1.5 py-0.2 text-[10px] font-mono tabular-nums text-rose-300">
                                          {storyBugs.length}
                                        </span>
                                      </button>
                                    )}
                                  </div>

                                  {viewerType !== "client" && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setStoryForTask(story);
                                        setStoryTaskModalOpen(true);
                                      }}
                                      className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold text-[#FB923C] hover:bg-[#F97316]/12 transition cursor-pointer"
                                    >
                                      <Plus size={11} />
                                      Add
                                    </button>
                                  )}
                                </div>
                              }
                            />

                            {isTasksOpen && storyTasks.length > 0 && (
                              <div className="relative ml-4 sm:ml-5 pt-1 pl-5">
                                {storyTasks.map((task, taskIdx) => {
                                  const isDone = task.status === "done";
                                  const isBusy = togglingTaskId === task.id;
                                  const primaryAssignee =
                                    (Array.isArray(task.assignees) && task.assignees[0]) ||
                                    (task.assignee_id || task.assignee_name
                                      ? {
                                          id: task.assignee_id || "",
                                          name: task.assignee_name || "?",
                                          username: "",
                                        }
                                      : null);
                                  const hasAssignee = Boolean(
                                    primaryAssignee &&
                                      (primaryAssignee.id || primaryAssignee.name)
                                  );
                                  const taskNestedBugs = nestedBugsByTask[task.id] || [];
                                  const isLastTask = taskIdx === storyTasks.length - 1;
                                  const hasMoreBelow =
                                    !isLastTask || (isBugsOpen && standaloneBugs.length > 0);
                                  return (
                                    <div key={task.id} className="relative pt-1.5">
                                      {/* Continuous vertical trunk to next task / standalone bugs */}
                                      {hasMoreBelow && (
                                        <span
                                          aria-hidden="true"
                                          className="pointer-events-none absolute -left-5 top-0 bottom-0 w-[2px] bg-[#3A322B]"
                                        />
                                      )}
                                      {/* Curved elbow from story trunk into this task tile */}
                                      <span
                                        aria-hidden="true"
                                        className={`pointer-events-none absolute -left-5 w-5 rounded-bl-xl border-b-2 border-l-2 border-[#3A322B] ${
                                          taskIdx === 0 ? "-top-1 h-[28px]" : "top-0 h-[24px]"
                                        }`}
                                      />
                                      <div className="flex items-center justify-between gap-2.5 rounded-xl border border-[#26211D] bg-[#0D0B09] px-2.5 py-1.5 hover:border-[#3A322B] hover:bg-[#171411] transition shadow-[0_4px_12px_rgba(0,0,0,0.28)]">
                                          {/* Left end: Mark Done toggle */}
                                          <button
                                            type="button"
                                            disabled={isBusy}
                                            onClick={() => handleToggleTaskDone(task)}
                                            aria-label={isDone ? `Reopen ${task.title}` : `Mark ${task.title} as done`}
                                            title={isDone ? "Mark as to-do" : "Mark as done"}
                                            className={`shrink-0 grid h-5 w-5 place-items-center rounded-full border transition cursor-pointer disabled:opacity-50 ${
                                              isDone
                                                ? "bg-emerald-500/20 border-emerald-400/60 text-emerald-400"
                                                : "border-zinc-600 text-transparent hover:border-[#F97316]"
                                            }`}
                                          >
                                            <Check size={11} strokeWidth={3} />
                                          </button>

                                          {/* Task Title */}
                                          <button
                                            type="button"
                                            onClick={() => setTaskDetailId(task.id)}
                                            className="min-w-0 flex-1 text-left cursor-pointer"
                                          >
                                            <span
                                              className={`flex items-center gap-1.5 min-w-0 text-xs font-medium ${
                                                isDone ? "line-through text-zinc-500" : "text-zinc-200"
                                              }`}
                                            >
                                              {task.tracking_code && (
                                                <Tooltip content={`Copy #${task.tracking_code}`} side="top" align="left" className="shrink-0">
                                                  <span
                                                    role="button"
                                                    tabIndex={0}
                                                    onClick={(e) => {
                                                      e.stopPropagation();
                                                      const text = `#${task.tracking_code}`;
                                                      navigator.clipboard?.writeText(text).then(
                                                        () => toast.success(`Copied ${text}`),
                                                        () => toast.error("Failed to copy ID")
                                                      );
                                                    }}
                                                    onKeyDown={(e) => {
                                                      if (e.key === "Enter" || e.key === " ") {
                                                        e.preventDefault();
                                                        e.stopPropagation();
                                                        const text = `#${task.tracking_code}`;
                                                        navigator.clipboard?.writeText(text).then(
                                                          () => toast.success(`Copied ${text}`),
                                                          () => toast.error("Failed to copy ID")
                                                        );
                                                      }
                                                    }}
                                                    className="shrink-0 font-mono text-[10px] font-semibold text-zinc-400 bg-[#1A1614] px-1.5 py-0.2 rounded border border-[#2C2621] tabular-nums no-underline cursor-copy hover:border-[#F97316]/60 hover:text-orange-500 transition"
                                                  >
                                                    #{task.tracking_code}
                                                  </span>
                                                </Tooltip>
                                              )}
                                              <span className="truncate">{task.title}</span>
                                            </span>
                                          </button>

                                          {/* Right end: Timer, Assign, Raise Bug, Delete, Details */}
                                          <div className="flex items-center gap-1.5 shrink-0">
                                            {/* Start / Stop Timer (only for task assignee or creator) */}
                                            {viewerType !== "client" && task.can_edit !== false && (
                                              activeTimer?.taskId === task.id ? (
                                                <button
                                                  type="button"
                                                  disabled={timerBusy}
                                                  onClick={() => stopTimer()}
                                                  aria-label={`Stop timer for ${task.title}`}
                                                  title="Stop timer"
                                                  className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-rose-500/45 bg-rose-500/15 px-2.5 text-[10px] font-semibold text-rose-200 hover:bg-rose-500/25 hover:border-rose-400/60 transition cursor-pointer disabled:opacity-50 tabular-nums"
                                                >
                                                  <span className="h-1.5 w-1.5 rounded-full bg-rose-400 animate-pulse shrink-0" />
                                                  <span>{formatDurationHms(elapsedSeconds)}</span>
                                                  <Square size={9} className="fill-current shrink-0 opacity-85" />
                                                </button>
                                              ) : (
                                                <button
                                                  type="button"
                                                  disabled={timerBusy || !hasAssignee}
                                                  onClick={() => startTimer(task.id)}
                                                  aria-label={`Start timer for ${task.title}`}
                                                  title={
                                                    hasAssignee
                                                      ? "Start timer"
                                                      : "Assign a member first to start timer"
                                                  }
                                                  className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-[#F97316]/35 bg-[#F97316]/10 px-2.5 text-[10px] font-semibold text-[#FDBA74] hover:bg-[#F97316] hover:border-[#F97316] hover:text-[#080706] transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-[#F97316]/10 disabled:hover:border-[#F97316]/35 disabled:hover:text-[#FDBA74]"
                                                >
                                                  <Play size={10} className="fill-current shrink-0" />
                                                  <span className="hidden sm:inline">Start</span>
                                                </button>
                                              )
                                            )}

                                            {/* Assign Popover */}
                                            <div className="relative" onClick={(e) => e.stopPropagation()}>
                                              {(() => {
                                                const isOpen = openTaskAssignId === task.id;
                                                const getInit = (n?: string | null) => {
                                                  const clean = (n || "?").trim();
                                                  const parts = clean.split(/\s+/);
                                                  return parts.length >= 2
                                                    ? `${parts[0][0]}${parts[1][0]}`.toUpperCase()
                                                    : clean.slice(0, 2).toUpperCase();
                                                };
                                                return (
                                                  <>
                                                    <button
                                                      type="button"
                                                      onClick={() =>
                                                        setOpenTaskAssignId(isOpen ? null : task.id)
                                                      }
                                                      aria-label={`Assign ${task.title}`}
                                                      title={
                                                        primaryAssignee?.name
                                                          ? `Assigned: ${primaryAssignee.name}`
                                                          : "Assign task"
                                                      }
                                                      className={`grid h-7 w-7 place-items-center rounded-lg border text-[11px] font-semibold transition cursor-pointer ${
                                                        primaryAssignee
                                                          ? "border-[#F97316]/35 bg-[#F97316]/10 text-[#FDBA74] hover:bg-[#F97316]/20"
                                                          : "border-[#26211D] bg-[#14110E] text-zinc-400 hover:border-[#3A322B] hover:text-zinc-200"
                                                      }`}
                                                    >
                                                      {primaryAssignee ? (
                                                        <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#F97316]/25 text-[9px] font-bold text-[#FDBA74]">
                                                          {getInit(primaryAssignee.name)}
                                                        </span>
                                                      ) : (
                                                        <UserPlus size={13} />
                                                      )}
                                                    </button>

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
                                                          {storyAssignableMembers.length === 0 ? (
                                                            <div className="px-2 py-2.5 text-[11px] text-zinc-500">
                                                              No team members in this project yet.
                                                            </div>
                                                          ) : (
                                                            <div className="max-h-48 overflow-y-auto space-y-0.5">
                                                              {storyAssignableMembers.map((member) => {
                                                                const isAssigned = Boolean(
                                                                  primaryAssignee &&
                                                                    (primaryAssignee.id === member.id ||
                                                                      (member.name &&
                                                                        primaryAssignee.name?.toLowerCase() ===
                                                                          member.name.toLowerCase()))
                                                                );
                                                                const busyAssign = assigningTaskId === task.id;
                                                                return (
                                                                  <button
                                                                    key={member.id}
                                                                    type="button"
                                                                    disabled={busyAssign}
                                                                    onClick={() =>
                                                                      handleToggleTaskAssignee(
                                                                        task,
                                                                        member,
                                                                        !isAssigned
                                                                      )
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

                                            {/* Raise Bug Button (Bug icon + small plus badge) */}
                                            {viewerType !== "client" && (
                                              <button
                                                type="button"
                                                disabled={!hasAssignee}
                                                onClick={() => handleRaiseBugFromTask(task, story)}
                                                aria-label={`Raise bug for ${task.title}`}
                                                title={
                                                  hasAssignee
                                                    ? "Raise a bug story from this task"
                                                    : "Assign a member first to raise a bug"
                                                }
                                                className="relative grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-[#26211D] bg-[#14110E] text-zinc-400 hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-400 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:border-[#26211D] disabled:hover:bg-[#14110E] disabled:hover:text-zinc-400"
                                              >
                                                <Bug size={13} />
                                                <Plus
                                                  size={8}
                                                  strokeWidth={3.5}
                                                  className="absolute top-0.5 right-0.5 text-rose-400"
                                                />
                                              </button>
                                            )}

                                            {/* Delete Task Button (inline popover) */}
                                            {viewerType !== "client" && (
                                              <DeleteConfirmPopover
                                                label="Delete task?"
                                                title="Delete task"
                                                ariaLabel={`Delete ${task.title}`}
                                                disabled={deletingTaskId === task.id}
                                                onConfirm={() => handleDeleteTask(task)}
                                              />
                                            )}

                                            {/* Open Task Detail Side Popup */}
                                            <button
                                              type="button"
                                              onClick={() => setTaskDetailId(task.id)}
                                              aria-label={`Open details for ${task.title}`}
                                              title="Open task details"
                                              className="shrink-0 inline-flex h-7 items-center gap-1.5 rounded-lg border border-[#26211D] bg-[#14110E] px-2.5 text-[10px] font-semibold text-zinc-300 hover:border-[#F97316]/50 hover:text-[#FB923C] transition cursor-pointer"
                                            >
                                              <ExternalLink size={11} />
                                              <span className="hidden sm:inline">Details</span>
                                            </button>
                                          </div>
                                        </div>

                                        {taskNestedBugs.length > 0 && (
                                          <div className="relative ml-[20px] pl-5">
                                            {taskNestedBugs.map((bug, bugIdx) => {
                                              const isLastBug = bugIdx === taskNestedBugs.length - 1;
                                              return (
                                                <div key={bug.id} className="relative pt-1.5">
                                                  {/* Continuation trunk to sibling bugs below */}
                                                  {!isLastBug && (
                                                    <span
                                                      aria-hidden="true"
                                                      className="pointer-events-none absolute -left-5 top-0 bottom-0 w-[2px] bg-rose-500/45"
                                                    />
                                                  )}
                                                  {/* Curved branch elbow connecting task checkbox center to bug tile */}
                                                  <span
                                                    aria-hidden="true"
                                                    className={`pointer-events-none absolute -left-5 w-5 rounded-bl-xl border-b-2 border-l-2 border-rose-500/45 ${
                                                      bugIdx === 0 ? "-top-1.5 h-[calc(50%+9px)]" : "top-0 h-[calc(50%+3px)]"
                                                    }`}
                                                  />
                                                  <div className="rounded-xl border border-rose-500/25 bg-[#110C0C] shadow-[0_4px_12px_rgba(0,0,0,0.28)]">
                                                    {renderBugRow(bug)}
                                                  </div>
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

                            {isBugsOpen && standaloneBugs.length > 0 && (
                              <div className="relative ml-4 sm:ml-5 pt-1 pl-5">
                                {standaloneBugs.map((bug, bugIdx) => {
                                  const isLastBug = bugIdx === standaloneBugs.length - 1;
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
                                          bugIdx === 0 && isTasksOpen && storyTasks.length > 0
                                            ? "-top-1.5 h-[calc(50%+9px)]"
                                            : "top-0 h-[calc(50%+3px)]"
                                        }`}
                                      />
                                      <div className="rounded-xl border border-rose-500/25 bg-[#110C0C] shadow-[0_4px_12px_rgba(0,0,0,0.28)]">
                                        {renderBugRow(bug)}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </>
              )}
            </aside>
          </div>
        );
      })()}

      {/* Module Modal (Create / Edit) */}
      <Modal
        isOpen={epicModalOpen}
        onClose={() => setEpicModalOpen(false)}
        title={editingEpic ? "Edit Module" : "Create Module"}
        description="Modules organize features and bug stories inside your project."
        footer={
          <>
            <Button
              variant="outline"
              size="md"
              type="button"
              onClick={() => setEpicModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              size="md"
              type="submit"
              form="epic-modal-form"
              isLoading={loading}
              disabled={!(epicForm.name ?? "").trim()}
            >
              {editingEpic ? "Save changes" : "Create Module"}
            </Button>
          </>
        }
      >
        <form
          id="epic-modal-form"
          onSubmit={(e) => {
            e.preventDefault();
            saveEpic();
          }}
          className="space-y-3"
        >
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                Module Name <span className="text-[#E11D48]">*</span>
              </label>
              <button
                type="button"
                disabled={aiCorrecting || !(epicForm.name ?? "").trim()}
                onClick={handleAiCorrectEpicName}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#C2410C] hover:text-[#B58422] disabled:opacity-40 transition"
              >
                <Sparkles size={12} />
                <span>{aiCorrecting ? "Enhancing..." : "Auto-format name"}</span>
              </button>
            </div>
            <input
              type="text"
              required
              autoFocus
              value={epicForm.name}
              onChange={(e) =>
                setEpicForm((prev) => ({ ...prev, name: e.target.value }))
              }
              placeholder="e.g. User Authentication & Security"
              className="h-10 w-full rounded-xl border border-[#E2E8F0] px-3.5 text-sm text-[#0F172A] outline-none transition focus:border-[#F97316] focus:ring-1 focus:ring-[rgba(249,115,22,0.14)]"
            />

            {aiSuggestions && aiSuggestions.length > 1 && (
              <div className="mt-2 flex flex-wrap gap-1.5 items-center">
                <span className="text-[10px] text-[#64748B]">Suggestions:</span>
                {aiSuggestions.map((sug) => (
                  <button
                    key={sug}
                    type="button"
                    onClick={() =>
                      setEpicForm((prev) => ({ ...prev, name: sug }))
                    }
                    className="text-[11px] rounded-md bg-[rgba(249,115,22,0.08)] px-2 py-0.5 text-[#C2410C] hover:bg-[rgba(249,115,22,0.15)] transition"
                  >
                    {sug}
                  </button>
                ))}
              </div>
            )}
            {aiError && <p className="text-xs text-[#E11D48] mt-1">{aiError}</p>}
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#64748B] mb-1.5">
              Description
            </label>
            <Textarea
              rows={3}
              value={epicForm.description}
              onChange={(e) =>
                setEpicForm((prev) => ({ ...prev, description: e.target.value }))
              }
              placeholder="Describe the scope and purpose of this Epic..."
              className="w-full rounded-xl border border-[#E2E8F0] p-3 text-sm text-[#0F172A] outline-none transition focus:border-[#F97316] focus:ring-1 focus:ring-[rgba(249,115,22,0.14)] resize-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#64748B] mb-1.5">
              Priority
            </label>
            <Select
              value={epicForm.priority}
              onChange={(val) =>
                setEpicForm((prev) => ({ ...prev, priority: val as EpicPriority }))
              }
              ariaLabel="Epic priority"
              fullWidth
              options={[
                { value: "low", label: "Low Priority" },
                { value: "medium", label: "Medium Priority" },
                { value: "high", label: "High Priority" },
              ]}
            />
            <p className="mt-1.5 text-[11px] text-zinc-500">
              Module status updates automatically based on the stories inside it.
            </p>
          </div>
        </form>
      </Modal>

      {/* Unified Add Story / AI Generate Modal */}
      <Modal
        isOpen={addStoryModalOpen}
        onClose={() => {
          if (!generatingAiStories && !creatingManualStory) {
            setBugSourceTask(null);
            setAddStoryModalOpen(false);
          }
        }}
        title={addStoryMode === "ai" ? "Generate Stories with AI" : "Add Story to Module"}
        description={
          addStoryMode === "ai"
            ? "Turn a client requirement into one or more focused stories."
            : "Create a feature, bug, or test story directly under a module."
        }
        footer={
          addStoryMode === "ai" ? (
            <>
              <Button
                variant="outline"
                size="md"
                type="button"
                disabled={generatingAiStories}
                onClick={() => setAddStoryModalOpen(false)}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="md"
                type="button"
                isLoading={generatingAiStories}
                disabled={!aiRequirement.trim() || !addStoryForm.epic_id}
                leftIcon={!generatingAiStories ? <Sparkles size={14} /> : undefined}
                onClick={handleGenerateAiStoriesInModal}
              >
                {generatingAiStories ? "Generating..." : "Generate stories"}
              </Button>
            </>
          ) : (
            <>
              <Button
                variant="outline"
                size="md"
                type="button"
                onClick={() => {
                  setBugSourceTask(null);
                  setAddStoryModalOpen(false);
                }}
              >
                Cancel
              </Button>
              <Button
                variant="secondary"
                size="md"
                type="button"
                isLoading={creatingManualStory}
                disabled={
                  !addStoryForm.title.trim() ||
                  (addStoryForm.story_type === "bug" && !bugActual.trim())
                }
                onClick={() => handleCreateManualStory(true)}
              >
                Save & Add Another
              </Button>
              <Button
                variant="primary"
                size="md"
                type="submit"
                form="add-story-modal-form"
                isLoading={creatingManualStory}
                disabled={
                  !addStoryForm.title.trim() ||
                  (addStoryForm.story_type === "bug" && !bugActual.trim())
                }
              >
                {addStoryForm.story_type === "bug" ? "Add Bug" : "Add Story"}
              </Button>
            </>
          )
        }
      >
        <div className="space-y-3.5">
          {/* Mode Switcher — sleek underline tabs */}
          <div className="flex items-center gap-5 border-b border-[#26211D]">
            <button
              type="button"
              onClick={() => setAddStoryMode("manual")}
              disabled={generatingAiStories || creatingManualStory}
              className={`inline-flex items-center gap-1.5 border-b-2 -mb-px pb-2.5 text-xs font-semibold transition cursor-pointer ${
                addStoryMode === "manual"
                  ? "border-[#F97316] text-white"
                  : "border-transparent text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Plus size={13} className={addStoryMode === "manual" ? "text-[#FB923C]" : ""} />
              <span>Manual</span>
            </button>
            <button
              type="button"
              onClick={() => setAddStoryMode("ai")}
              disabled={generatingAiStories || creatingManualStory}
              className={`inline-flex items-center gap-1.5 border-b-2 -mb-px pb-2.5 text-xs font-semibold transition cursor-pointer ${
                addStoryMode === "ai"
                  ? "border-[#F97316] text-white"
                  : "border-transparent text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Sparkles size={13} className={addStoryMode === "ai" ? "text-[#FB923C]" : ""} />
              <span>AI Generate</span>
            </button>
          </div>

          {addStoryMode === "ai" ? (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#64748B] mb-1.5">
                    Module
                  </label>
                  <SearchableSelect
                    value={addStoryForm.epic_id}
                    onChange={(val) =>
                      setAddStoryForm((prev) => ({ ...prev, epic_id: val }))
                    }
                    placeholder="Select a module..."
                    searchPlaceholder="Search modules..."
                    ariaLabel="Select module"
                    size="md"
                    fullWidth
                    options={epics.map((ep) => ({
                      value: ep.id,
                      label: ep.name,
                    }))}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#64748B] mb-1.5">
                    Type
                  </label>
                  <div className="inline-flex h-10 items-center gap-1.5">
                    {(["feature", "bug", "test"] as StoryType[]).map((t) => {
                      const active = addStoryForm.story_type === t;
                      return (
                        <button
                          key={t}
                          type="button"
                          onClick={() =>
                            setAddStoryForm((prev) => ({ ...prev, story_type: t }))
                          }
                          className={`rounded-lg px-3 py-1.5 text-xs font-semibold border transition cursor-pointer ${
                            active
                              ? STORY_TYPE_CONFIG[t].badgeClass
                              : "border-[#26211D] bg-[#12100E] text-slate-300 hover:text-white"
                          }`}
                        >
                          {STORY_TYPE_CONFIG[t].label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#64748B] mb-1.5">
                  {addStoryForm.story_type === "bug"
                    ? "Describe the Bug"
                    : addStoryForm.story_type === "test"
                    ? "Describe the Test Scope"
                    : "Requirement"}
                </label>
                <Textarea
                  rows={4}
                  autoFocus
                  maxLength={5000}
                  value={aiRequirement}
                  onChange={(e) => setAiRequirement(e.target.value)}
                  placeholder={
                    addStoryForm.story_type === "bug"
                      ? "e.g. When clicking Save on the profile page with an empty name, the page crashes instead of showing a validation error."
                      : addStoryForm.story_type === "test"
                      ? "e.g. Verify login with valid credentials, wrong password, expired token, and locked account."
                      : "e.g. Users should be able to manage their profile, update email and password, and upload an avatar."
                  }
                  className="w-full rounded-xl border border-[#E2E8F0] p-3 text-sm text-[#0F172A] outline-none transition focus:border-[#F97316] resize-y leading-relaxed"
                />
                <p className="mt-1.5 text-xs text-zinc-400">
                  The AI will determine whether the requirement should be one story or multiple stories.
                </p>
              </div>

              {aiStoryError && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2.5 text-xs text-rose-300">
                  {aiStoryError}
                </div>
              )}
            </div>
          ) : (
        <form
          id="add-story-modal-form"
          onSubmit={(e) => {
            e.preventDefault();
            handleCreateManualStory(false);
          }}
          className="space-y-3"
        >
          {bugSourceTask && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              <div className="flex items-center gap-2 min-w-0">
                <Bug size={13} className="text-rose-400 shrink-0" />
                <span className="truncate">
                  Task ref:{" "}
                  <strong className="font-mono text-white">
                    {bugSourceTask.trackingCode ? `#${bugSourceTask.trackingCode}` : bugSourceTask.title}
                  </strong>
                  {bugSourceTask.storyCode && (
                    <span className="text-rose-300/80 font-mono"> · Story #{bugSourceTask.storyCode}</span>
                  )}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setBugSourceTask(null)}
                className="text-[11px] font-semibold text-rose-300 hover:text-white shrink-0 cursor-pointer"
              >
                Clear
              </button>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#64748B] mb-1.5">
                Module
              </label>
              <SearchableSelect
                value={addStoryForm.epic_id}
                onChange={(val) =>
                  setAddStoryForm((prev) => ({ ...prev, epic_id: val }))
                }
                placeholder="Uncategorized"
                searchPlaceholder="Search modules..."
                ariaLabel="Select module"
                size="md"
                fullWidth
                options={[
                  { value: "", label: "Uncategorized" },
                  ...epics.map((ep) => ({
                    value: ep.id,
                    label: ep.name,
                  })),
                ]}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#64748B] mb-1.5">
                Status
              </label>
              <Select
                value={addStoryForm.status}
                onChange={(val) =>
                  setAddStoryForm((prev) => ({ ...prev, status: val as StoryStatus }))
                }
                ariaLabel="Story status"
                fullWidth
                options={STORY_QUICK_STATUSES.map((opt) => ({
                  value: opt.value,
                  label: opt.label,
                }))}
              />
            </div>
          </div>

          <div className={`grid grid-cols-1 ${addStoryForm.story_type === "bug" ? "sm:grid-cols-2" : ""} gap-3`}>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#64748B] mb-1.5">
                Type
              </label>
              <div className="inline-flex flex-wrap gap-1.5">
                {(["feature", "bug", "test"] as StoryType[]).map((t) => {
                  const active = addStoryForm.story_type === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() =>
                        setAddStoryForm((prev) => ({ ...prev, story_type: t }))
                      }
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold border transition cursor-pointer ${
                        active
                          ? STORY_TYPE_CONFIG[t].badgeClass
                          : "border-[#26211D] bg-[#12100E] text-slate-300 hover:text-white"
                      }`}
                    >
                      {STORY_TYPE_CONFIG[t].label}
                    </button>
                  );
                })}
              </div>
            </div>

            {addStoryForm.story_type === "bug" && (
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#64748B] mb-1.5">
                  Severity
                </label>
                <div className="inline-flex flex-wrap gap-1.5">
                  {(
                    [
                      {
                        value: "low",
                        label: "Low",
                        activeClass: "border-zinc-400/40 bg-zinc-500/15 text-zinc-200",
                      },
                      {
                        value: "medium",
                        label: "Medium",
                        activeClass: "border-amber-400/40 bg-amber-500/15 text-amber-300",
                      },
                      {
                        value: "high",
                        label: "High",
                        activeClass: "border-rose-400/45 bg-rose-500/15 text-rose-300",
                      },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setBugSeverity(opt.value)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold border transition cursor-pointer ${
                        bugSeverity === opt.value
                          ? opt.activeClass
                          : "border-[#26211D] bg-[#12100E] text-slate-300 hover:text-white"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#64748B] mb-1.5">
              {addStoryForm.story_type === "bug" ? "Bug Title" : "Story Title"}{" "}
              <span className="text-[#E11D48]">*</span>
            </label>
            <input
              type="text"
              required
              autoFocus
              value={addStoryForm.title}
              onChange={(e) =>
                setAddStoryForm((prev) => ({ ...prev, title: e.target.value }))
              }
              placeholder={
                addStoryForm.story_type === "bug"
                  ? "e.g. Fix login redirect loop on expired token"
                  : "e.g. Add passwordless login with magic link"
              }
              className="h-10 w-full rounded-xl border border-[#E2E8F0] px-3.5 text-sm text-[#0F172A] outline-none transition focus:border-[#F97316]"
            />
          </div>

          {addStoryForm.story_type === "bug" ? (
            <>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#64748B] mb-1.5">
                  Steps to Reproduce <span className="font-normal normal-case text-zinc-500">(optional)</span>
                </label>
                <Textarea
                  rows={2}
                  value={bugSteps}
                  onChange={(e) => setBugSteps(e.target.value)}
                  placeholder="1. Open page, 2. Click button, 3. Error occurs..."
                  className="w-full rounded-xl border border-[#E2E8F0] px-3 py-2 text-sm text-[#0F172A] outline-none transition focus:border-[#F97316] resize-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#64748B] mb-1.5">
                    Expected Behavior <span className="font-normal normal-case text-zinc-500">(optional)</span>
                  </label>
                  <Textarea
                    rows={2}
                    value={bugExpected}
                    onChange={(e) => setBugExpected(e.target.value)}
                    placeholder="What should happen?"
                    className="w-full rounded-xl border border-[#E2E8F0] p-3 text-sm text-[#0F172A] outline-none transition focus:border-[#F97316] resize-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#64748B] mb-1.5">
                    Actual Behavior <span className="text-[#E11D48]">*</span>
                  </label>
                  <Textarea
                    rows={2}
                    required
                    value={bugActual}
                    onChange={(e) => setBugActual(e.target.value)}
                    placeholder="What actually happens?"
                    className="w-full rounded-xl border border-[#E2E8F0] p-3 text-sm text-[#0F172A] outline-none transition focus:border-[#F97316] resize-none"
                  />
                </div>
              </div>
            </>
          ) : (
            <>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#64748B] mb-1.5">
                  Description <span className="font-normal normal-case text-zinc-500">(optional)</span>
                </label>
                <Textarea
                  rows={3}
                  value={addStoryForm.description}
                  onChange={(e) =>
                    setAddStoryForm((prev) => ({ ...prev, description: e.target.value }))
                  }
                  placeholder="Describe the behavior or details..."
                  className="w-full rounded-xl border border-[#E2E8F0] p-3 text-sm text-[#0F172A] outline-none transition focus:border-[#F97316] resize-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#64748B] mb-1.5">
                  Acceptance Criteria (one per line, optional)
                </label>
                <Textarea
                  rows={2}
                  value={addStoryForm.acceptance_criteria_text}
                  onChange={(e) =>
                    setAddStoryForm((prev) => ({
                      ...prev,
                      acceptance_criteria_text: e.target.value,
                    }))
                  }
                  placeholder="User receives confirmation email&#10;Invalid token shows clear error"
                  className="w-full rounded-xl border border-[#E2E8F0] p-3 text-sm text-[#0F172A] outline-none transition focus:border-[#F97316] resize-none"
                />
              </div>
            </>
          )}
        </form>
          )}
        </div>
      </Modal>

      {/* Auto-Generate Stories Prompt Modal (after creating a new module/epic) */}
      <Modal
        isOpen={Boolean(pendingAutoStoriesEpic)}
        onClose={() => {
          if (!autoGeneratingStories) setPendingAutoStoriesEpic(null);
        }}
        title="Auto-generate stories for this module?"
        description="Let AI analyze the module title and description to create focused user stories and acceptance criteria automatically."
        footer={
          <>
            <Button
              variant="outline"
              size="md"
              type="button"
              disabled={autoGeneratingStories}
              onClick={() => setPendingAutoStoriesEpic(null)}
            >
              Not now
            </Button>
            <Button
              variant="primary"
              size="md"
              type="button"
              isLoading={autoGeneratingStories}
              leftIcon={!autoGeneratingStories ? <Sparkles size={14} /> : undefined}
              onClick={handleAutoGenerateStoriesForEpic}
            >
              {autoGeneratingStories ? "Generating stories..." : "Yes, auto-generate"}
            </Button>
          </>
        }
      >
        {pendingAutoStoriesEpic && (
          <div className="space-y-3">
            <div className="rounded-xl border border-[#26211D] bg-[#080706] p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                Module
              </p>
              <p className="mt-1 text-sm font-semibold text-zinc-100">
                {pendingAutoStoriesEpic.name}
              </p>
              {cleanEpicDescription(pendingAutoStoriesEpic.description) && (
                <p className="mt-1 text-xs text-zinc-400">
                  {cleanEpicDescription(pendingAutoStoriesEpic.description)}
                </p>
              )}
            </div>
            <p className="text-xs text-zinc-400">
              {autoGeneratingStories
                ? "AI is reading the module details and creating stories with acceptance criteria..."
                : "If you skip, you can always add stories manually or click AI Generate on the module card later."}
            </p>
          </div>
        )}
      </Modal>

      {/* AI Generate Stories Modal */}
      {generatingEpicId && (
        <GenerateStoriesModal
          projectId={projectId}
          epicId={generatingEpicId}
          onClose={() => setGeneratingEpicId(null)}
          onStoriesGenerated={(newStories) => {
            setStories((prev) => [...newStories, ...prev]);
            setGeneratingEpicId(null);
            if (newStories[0]) {
              setEditing(newStories[0]);
            }
            toast.success(
              newStories.length > 1
                ? `${newStories.length} stories created successfully`
                : "Story created successfully"
            );
          }}
        />
      )}

      {activeEpicForMedia && (
        <EpicMediaModal
          epicId={activeEpicForMedia.id}
          epicName={activeEpicForMedia.name}
          onClose={() => setActiveEpicForMedia(null)}
        />
      )}

      {/* Delete Story / Bug Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(deletingStoryId)}
        onClose={() => setDeletingStoryId(null)}
        onConfirm={confirmDeleteStory}
        title={
          deletingStoryId &&
          extractStoryType(stories.find((s) => s.id === deletingStoryId) || {}) === "bug"
            ? "Delete bug"
            : "Delete story"
        }
        description={
          deletingStoryId &&
          extractStoryType(stories.find((s) => s.id === deletingStoryId) || {}) === "bug"
            ? "Are you sure you want to delete this bug? This action cannot be undone."
            : "Are you sure you want to delete this story? This action cannot be undone."
        }
        confirmLabel={
          deletingStoryId &&
          extractStoryType(stories.find((s) => s.id === deletingStoryId) || {}) === "bug"
            ? "Delete bug"
            : "Delete story"
        }
        variant="danger"
        isLoading={loading}
      />

      {/* Delete Story / Bug Confirmation Dialog (used by header/inline actions) */}

      <ConfirmDialog
        isOpen={Boolean(deletingEpicItem)}
        onClose={() => setDeletingEpicItem(null)}
        onConfirm={confirmDeleteEpic}
        title="Delete epic"
        description={`Are you sure you want to delete "${deletingEpicItem?.name}"? This action cannot be undone.`}
        confirmLabel="Delete epic"
        variant="danger"
        isLoading={loading}
      />

      {/* Ai Epic Agent Prompt Modal */}
      {epicPromptTarget && (
        <AiEpicAgentPromptModal
          isOpen={true}
          onClose={() => setEpicPromptTarget(null)}
          epic={epicPromptTarget}
          stories={sortStories(stories.filter(s => s.epic_id === epicPromptTarget.id))}
        />
      )}

      {/* Epic Notes Modal */}
      {activeEpicForNotes && (
        <EpicNotesModal
          isOpen={Boolean(activeEpicForNotes)}
          onClose={() => setActiveEpicForNotes(null)}
          epic={activeEpicForNotes}
          projectId={projectId}
          notes={notes}
          onNotesChange={(updatedNotes) => setNotes(updatedNotes)}
        />
      )}

      {/* Story Git Links Modal (Feature Branch / Pull Request) */}
      {storyGitLink && (
        <StoryGitLinksModal
          isOpen={true}
          onClose={() => setStoryGitLink(null)}
          story={storyGitLink.story}
          field={storyGitLink.field}
          onSaved={(updatedStory) => {
            setStories((v) => v.map((s) => (s.id === updatedStory.id ? updatedStory : s)));
            setEditing((prev) => (prev && prev.id === updatedStory.id ? updatedStory : prev));
            setStoryGitLink(null);
          }}
        />
      )}

      {/* Story Task Creation Modal */}
      {storyTaskModalOpen && (
        <TaskModal
          isOpen={storyTaskModalOpen}
          task={editingTask}
          onClose={() => {
            setStoryTaskModalOpen(false);
            setStoryForTask(null);
            setEditingTask(null);
          }}
          onSaved={(savedTask) => {
            if (editingTask) {
              setProjectTasks((prev) =>
                prev.map((t) => (t.id === savedTask.id ? { ...t, ...savedTask } : t))
              );
            } else {
              setProjectTasks((prev) => [savedTask, ...prev]);
            }
          }}
          onBatchSaved={(newTasks) => {
            setProjectTasks((prev) => [...newTasks, ...prev]);
            toast.success(`${newTasks.length} tasks created and linked to story!`);
          }}
          defaultProjectId={projectId}
          defaultStoryId={storyForTask?.id}
          defaultAssignees={(() => {
            if (!storyForTask?.reviewers?.length || !viewerId) return undefined;
            const viewerProfile = storyAssignableMembers.find((m) => m.id === viewerId);
            const matchedReviewer = storyForTask.reviewers.find((r) => {
              if (r.team_user_id === viewerId || r.id === viewerId) return true;
              if (!viewerProfile) return false;
              const vUser = viewerProfile.username?.toLowerCase().trim();
              const vName = viewerProfile.name?.toLowerCase().trim();
              return Boolean(
                (vUser && r.username && r.username.toLowerCase().trim() === vUser) ||
                  (vName && r.name && r.name.toLowerCase().trim() === vName)
              );
            });
            if (!matchedReviewer) return undefined;
            return [
              {
                id: viewerProfile?.id || matchedReviewer.id,
                name: viewerProfile?.name || matchedReviewer.name,
                type: "freelancer" as const,
                email: viewerProfile?.email || null,
              },
            ];
          })()}
          projects={[{ id: projectId, name: projectName }]}
        />
      )}

      {/* Task Detail Side Popup from story collapsible tasks */}
      <TaskDetailDrawer
        isOpen={Boolean(taskDetailId)}
        taskId={taskDetailId}
        onClose={() => setTaskDetailId(null)}
        onTaskUpdated={(updated) => {
          setProjectTasks((prev) =>
            prev.map((t) => (t.id === updated.id ? { ...t, ...updated } : t))
          );
        }}
        onTaskDeleted={(deletedId) => {
          setProjectTasks((prev) => prev.filter((t) => t.id !== deletedId));
          setTaskDetailId(null);
        }}
        onEditRequest={(t) => {
          setTaskDetailId(null);
          setEditingTask(t);
          if (t.story_id) {
            const matchedStory = stories.find((s) => s.id === t.story_id) ?? null;
            setStoryForTask(matchedStory);
          } else {
            setStoryForTask(null);
          }
          setStoryTaskModalOpen(true);
        }}
      />
    </div>
  );
}
