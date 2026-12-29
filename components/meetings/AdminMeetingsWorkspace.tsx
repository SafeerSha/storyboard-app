"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import { DashboardHeader } from "@/components/layout/DashboardHeader";
import {
  Calendar,
  Clock,
  ExternalLink,
  FolderKanban,
  Layers,
  Link2,
  Loader2,
  Mail,
  MoreHorizontal,
  PhoneCall,
  Plus,
  RefreshCw,
  Search,
  Share2,
  Video,
  XCircle,
  CheckCircle2,
  Copy,
  Edit2,
  FileText,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { SearchableSelect, SearchableSelectOption } from "@/components/ui/SearchableSelect";
import {
  INFINITE_PAGE_SIZE,
  InfiniteScrollSentinel,
} from "@/components/ui/InfiniteScrollSentinel";
import { toast } from "@/lib/toast";
import {
  MEETING_PLATFORM_CONFIG,
  MEETING_STATUS_CONFIG,
  MEETING_TYPE_CONFIG,
  MeetingPlatform,
  MeetingStatus,
  MeetingType,
  ProjectMeeting,
} from "@/lib/types/meeting";
import {
  copyTextToClipboard,
  formatMeetingDate,
  formatMeetingInvitationPlainText,
  formatMeetingTimeRange,
  getMeetingDurationText,
} from "./meeting-utils";
import { MeetingScheduleModal } from "./MeetingScheduleModal";
import { MeetingDetailsModal } from "./MeetingDetailsModal";
import { ShareMeetingModal } from "./ShareMeetingModal";
import { CancelMeetingModal } from "./CancelMeetingModal";
import { Modal } from "@/components/ui/Modal";

export interface ProjectOption {
  id: string;
  name: string;
  description?: string | null;
}

export interface AdminMeetingItem extends ProjectMeeting {
  projectName?: string;
}

interface AdminMeetingsWorkspaceProps {
  initialProjects: ProjectOption[];
  initialMeetings?: AdminMeetingItem[];
}

export function AdminMeetingsWorkspace({
  initialProjects,
  initialMeetings = [],
}: AdminMeetingsWorkspaceProps) {
  const [projects] = useState<ProjectOption[]>(initialProjects);
  const [selectedProjectId, setSelectedProjectId] = useState<string>("all");
  const [meetings, setMeetings] = useState<AdminMeetingItem[]>(initialMeetings);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Sub-tabs & Filters
  const [activeSubTab, setActiveSubTab] = useState<"upcoming" | "past" | "cancelled" | "all">("upcoming");
  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<string>("all");

  // Modals state
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [projectPickerModalOpen, setProjectPickerModalOpen] = useState(false);
  const [activeProjectForSchedule, setActiveProjectForSchedule] = useState<ProjectOption | null>(
    projects.length > 0 ? projects[0] : null
  );

  const [detailsModalOpen, setDetailsModalOpen] = useState(false);
  const [selectedMeeting, setSelectedMeeting] = useState<AdminMeetingItem | null>(null);

  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [meetingToShare, setMeetingToShare] = useState<AdminMeetingItem | null>(null);

  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [meetingToCancel, setMeetingToCancel] = useState<AdminMeetingItem | null>(null);

  const [meetingToEdit, setMeetingToEdit] = useState<AdminMeetingItem | null>(null);
  const [activeActionMenuId, setActiveActionMenuId] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(INFINITE_PAGE_SIZE);

  // Team members cache per project for sharing modal
  const [projectTeamMembersMap, setProjectTeamMembersMap] = useState<Record<string, any[]>>({});

  // Options for modern searchable project select
  const projectSelectOptions: SearchableSelectOption[] = useMemo(
    () => [
      {
        value: "all",
        label: `All Projects (${projects.length})`,
        count: projects.length,
        icon: <FolderKanban size={13} className="text-[#64748B]" />,
      },
      ...projects.map((p) => ({
        value: p.id,
        label: p.name,
        description: p.description || undefined,
        icon: <FolderKanban size={13} className="text-[#F97316]" />,
      })),
    ],
    [projects]
  );

  // Options for meeting type filter
  const meetingTypeOptions: SearchableSelectOption[] = useMemo(
    () => [
      {
        value: "all",
        label: "All Types",
        icon: <Layers size={13} className="text-[#64748B]" />,
      },
      {
        value: "demo",
        label: "Demo",
        icon: <span className="h-2 w-2 rounded-full bg-purple-500 shrink-0" />,
      },
      {
        value: "planning",
        label: "Planning",
        icon: <span className="h-2 w-2 rounded-full bg-blue-500 shrink-0" />,
      },
      {
        value: "discussion",
        label: "Discussion",
        icon: <span className="h-2 w-2 rounded-full bg-amber-500 shrink-0" />,
      },
    ],
    []
  );

  // Fetch meetings from API
  const loadMeetings = useCallback(async (showIndicator = false) => {
    if (showIndicator) setRefreshing(true);
    else setLoading(true);

    try {
      const url = new URL("/api/meetings", window.location.origin);
      if (selectedProjectId !== "all") {
        url.searchParams.set("projectId", selectedProjectId);
      }
      if (typeFilter !== "all") {
        url.searchParams.set("type", typeFilter);
      }

      const res = await fetch(url.toString());
      if (res.ok) {
        const data = await res.json();
        setMeetings(data.meetings || []);
      } else {
        toast.error("Failed to load meetings list");
      }
    } catch {
      toast.error("Error communicating with meetings service");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [selectedProjectId, typeFilter]);

  useEffect(() => {
    loadMeetings();
  }, [loadMeetings]);

  // Load team members for sharing
  const loadProjectTeamMembers = useCallback(async (projectId: string) => {
    if (projectTeamMembersMap[projectId]) return;
    try {
      const res = await fetch(`/api/projects/${projectId}/team-members`);
      if (res.ok) {
        const data = await res.json();
        setProjectTeamMembersMap((prev) => ({
          ...prev,
          [projectId]: data.teamMembers || [],
        }));
      }
    } catch {
      // Silently catch
    }
  }, [projectTeamMembersMap]);

  // Handle Mark Completed directly from list
  const handleMarkCompleted = async (m: AdminMeetingItem) => {
    try {
      const res = await fetch(`/api/projects/${m.project_id}/meetings/${m.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "completed" }),
      });
      if (res.ok) {
        const data = await res.json();
        toast.success("Meeting marked as completed");
        setMeetings((prev) =>
          prev.map((item) => (item.id === m.id ? { ...item, ...data.meeting } : item))
        );
      } else {
        toast.error("Failed to update status");
      }
    } catch {
      toast.error("Failed to update status");
    } finally {
      setActiveActionMenuId(null);
    }
  };

  // Filter meetings by sub-tab and search query
  const now = new Date().toISOString();
  const filteredMeetings = useMemo(() => {
    return meetings.filter((m) => {
      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchTitle = m.title.toLowerCase().includes(q);
        const matchAgenda = m.agenda?.toLowerCase().includes(q);
        const matchProject = m.projectName?.toLowerCase().includes(q);
        const matchPlatform = m.platform.toLowerCase().includes(q);
        if (!matchTitle && !matchAgenda && !matchProject && !matchPlatform) {
          return false;
        }
      }

      // Sub-tab filtering
      if (activeSubTab === "upcoming") {
        return m.status === "scheduled" && m.end_at >= now;
      }
      if (activeSubTab === "past") {
        return m.status === "completed" || (m.status === "scheduled" && m.end_at < now);
      }
      if (activeSubTab === "cancelled") {
        return m.status === "cancelled";
      }
      return true;
    });
  }, [meetings, searchQuery, activeSubTab, now]);

  // Statistics
  const upcomingCount = useMemo(
    () => meetings.filter((m) => m.status === "scheduled" && m.end_at >= now).length,
    [meetings, now]
  );
  const completedCount = useMemo(
    () => meetings.filter((m) => m.status === "completed").length,
    [meetings]
  );
  const cancelledCount = useMemo(
    () => meetings.filter((m) => m.status === "cancelled").length,
    [meetings]
  );
  const uniqueProjectsCount = useMemo(
    () => new Set(meetings.map((m) => m.project_id)).size,
    [meetings]
  );

  // Click on "Schedule Meeting"
  const handleInitiateSchedule = () => {
    if (selectedProjectId !== "all") {
      const found = projects.find((p) => p.id === selectedProjectId);
      if (found) {
        setActiveProjectForSchedule(found);
        setMeetingToEdit(null);
        setScheduleModalOpen(true);
        return;
      }
    }

    if (projects.length === 1) {
      setActiveProjectForSchedule(projects[0]);
      setMeetingToEdit(null);
      setScheduleModalOpen(true);
      return;
    }

    // Prompt user to pick a project
    setProjectPickerModalOpen(true);
  };

  const getPlatformBadgeStyle = (platform: MeetingPlatform) => {
    switch (platform) {
      case "google_meet":
        return "bg-emerald-50 text-emerald-700 border border-emerald-200";
      case "zoom":
        return "bg-blue-50 text-blue-700 border border-blue-200";
      case "teams":
        return "bg-indigo-50 text-indigo-700 border border-indigo-200";
      case "whatsapp_call":
      default:
        return "bg-green-50 text-green-700 border border-green-200";
    }
  };

  return (
    <div className="min-h-screen pb-28">
      <DashboardHeader
        category="Workspace"
        title="Meetings & Schedule Center"
        description="Schedule, track, and coordinate review sessions, demos, and calls across all projects."
        actions={
          <div className="flex items-center gap-2.5 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-64">
              <Search
                size={14}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500"
              />
              <input
                type="text"
                placeholder="Search title, agenda, project..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search meetings"
                className="h-9 w-full rounded-xl border border-[#26211D] bg-[#080706]/90 pl-9 pr-3.5 text-xs text-zinc-100 placeholder:text-zinc-500 transition focus:border-[#F97316] focus:ring-2 focus:ring-[#F97316]/20 focus:outline-none"
              />
            </div>

            <Button
              variant="secondary"
              size="md"
              onClick={() => loadMeetings(true)}
              disabled={refreshing}
              className="text-xs font-semibold shrink-0"
              leftIcon={<RefreshCw size={13} className={refreshing ? "animate-spin" : ""} />}
            >
              <span className="hidden sm:inline">Refresh</span>
            </Button>

            <Button
              variant="primary"
              size="md"
              onClick={handleInitiateSchedule}
              className="text-xs font-semibold shrink-0"
              leftIcon={<Plus size={15} />}
            >
              Schedule Meeting
            </Button>
          </div>
        }
      />

      <main className="mx-auto max-w-[1720px] px-4 py-5 pb-28 sm:px-6 lg:px-8">
        <div className="flex flex-col lg:flex-row lg:items-start gap-5">
          {/* Left Sticky Filter Sidebar */}
          <aside className="w-full lg:w-64 shrink-0 rounded-2xl border border-[#26211D] bg-[#12100E] p-3.5 space-y-5 lg:sticky lg:top-20">
            <div>
              <div className="px-2 pb-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                Schedule View
              </div>
              <div className="flex flex-row flex-wrap lg:flex-col gap-1">
                <button
                  type="button"
                  onClick={() => setActiveSubTab("upcoming")}
                  className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition cursor-pointer lg:w-full ${
                    activeSubTab === "upcoming"
                      ? "bg-[#F97316] text-white shadow-xs"
                      : "text-zinc-400 hover:bg-[#1A1614] hover:text-zinc-100"
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-emerald-400" />
                    Upcoming
                  </span>
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[10px] font-mono tabular-nums ${
                      activeSubTab === "upcoming" ? "bg-black/20 text-white" : "bg-[#1A1614] text-zinc-400"
                    }`}
                  >
                    {upcomingCount}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveSubTab("past")}
                  className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition cursor-pointer lg:w-full ${
                    activeSubTab === "past"
                      ? "bg-[#F97316] text-white shadow-xs"
                      : "text-zinc-400 hover:bg-[#1A1614] hover:text-zinc-100"
                  }`}
                >
                  <span>Past / Completed</span>
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[10px] font-mono tabular-nums ${
                      activeSubTab === "past" ? "bg-black/20 text-white" : "bg-[#1A1614] text-zinc-400"
                    }`}
                  >
                    {completedCount}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveSubTab("cancelled")}
                  className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition cursor-pointer lg:w-full ${
                    activeSubTab === "cancelled"
                      ? "bg-rose-500/20 text-rose-200 border border-rose-400/35"
                      : "text-zinc-400 hover:bg-[#1A1614] hover:text-zinc-100 border border-transparent"
                  }`}
                >
                  <span>Cancelled</span>
                  <span className="rounded-full bg-[#1A1614] px-1.5 py-0.2 text-[10px] font-mono tabular-nums text-zinc-400">
                    {cancelledCount}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveSubTab("all")}
                  className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition cursor-pointer lg:w-full ${
                    activeSubTab === "all"
                      ? "bg-[#F97316] text-white shadow-xs"
                      : "text-zinc-400 hover:bg-[#1A1614] hover:text-zinc-100"
                  }`}
                >
                  <span>All Meetings</span>
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[10px] font-mono tabular-nums ${
                      activeSubTab === "all" ? "bg-black/20 text-white" : "bg-[#1A1614] text-zinc-400"
                    }`}
                  >
                    {meetings.length}
                  </span>
                </button>
              </div>
            </div>

            <div className="border-t border-[#26211D] pt-4 space-y-3">
              <div>
                <div className="px-1 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  Project
                </div>
                <SearchableSelect
                  options={projectSelectOptions}
                  value={selectedProjectId}
                  onChange={setSelectedProjectId}
                  icon={<FolderKanban size={13} className="text-zinc-400" />}
                  placeholder="Select a project..."
                  searchPlaceholder="Search projects..."
                  ariaLabel="Filter meetings by project"
                />
              </div>

              <div>
                <div className="px-1 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  Type
                </div>
                <SearchableSelect
                  options={meetingTypeOptions}
                  value={typeFilter}
                  onChange={setTypeFilter}
                  searchable={false}
                  menuWidthClass="w-56"
                  align="left"
                  ariaLabel="Filter meetings by type"
                />
              </div>
            </div>

            {(searchQuery.trim() || selectedProjectId !== "all" || typeFilter !== "all" || activeSubTab !== "upcoming") && (
              <div className="border-t border-[#26211D] pt-3">
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setSelectedProjectId("all");
                    setTypeFilter("all");
                    setActiveSubTab("upcoming");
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
            {/* Balanced Dark Metrics Strip */}
            <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
              <div className="flex items-center justify-between rounded-xl border border-emerald-500/20 bg-emerald-500/6 px-4 py-3.5">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                  <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                  Upcoming
                </span>
                <span className="text-xl font-bold text-emerald-200 tabular-nums">{upcomingCount}</span>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-[#26211D] bg-[#12100E] px-4 py-3.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Completed
                </span>
                <span className="text-xl font-bold text-white tabular-nums">{completedCount}</span>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-rose-500/20 bg-rose-500/6 px-4 py-3.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-rose-300">
                  Cancelled
                </span>
                <span className="text-xl font-bold text-rose-200 tabular-nums">{cancelledCount}</span>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-[#F97316]/25 bg-[#F97316]/8 px-4 py-3.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#FDBA74]">
                  Projects
                </span>
                <span className="text-xl font-bold text-[#FB923C] tabular-nums">{uniqueProjectsCount}</span>
              </div>
            </div>

      {/* 4. Meetings Cards Grid */}
      {loading ? (
        <div className="rounded-2xl border border-[#26211D] bg-[#12100E] p-12 text-center space-y-3">
          <Loader2 size={24} className="animate-spin text-[#F97316] mx-auto" />
          <p className="text-xs text-zinc-400">Loading meetings across projects...</p>
        </div>
      ) : filteredMeetings.length === 0 ? (
        <EmptyState
          title={
            activeSubTab === "upcoming"
              ? "No Upcoming Meetings Scheduled"
              : activeSubTab === "past"
              ? "No Past Meetings Logged"
              : activeSubTab === "cancelled"
              ? "No Cancelled Meetings"
              : "No Meetings Found"
          }
          description={
            searchQuery
              ? "No meetings match your search query or filter."
              : "Schedule a client demo, sprint review, or team planning call to get started."
          }
          icon={Calendar}
          action={
            <Button
              variant="primary"
              size="md"
              onClick={handleInitiateSchedule}
              leftIcon={<Plus size={14} />}
            >
              Schedule Meeting
            </Button>
          }
        />
      ) : (
        <>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {filteredMeetings.slice(0, visibleCount).map((m) => {
            const platformConfig = MEETING_PLATFORM_CONFIG[m.platform];
            const typeConfig = MEETING_TYPE_CONFIG[m.meeting_type];
            const statusConfig = MEETING_STATUS_CONFIG[m.status];
            const dateStr = formatMeetingDate(m.start_at);
            const timeRangeStr = formatMeetingTimeRange(m.start_at, m.end_at);
            const durationStr = getMeetingDurationText(m.start_at, m.end_at);
            const platformBadgeClass = getPlatformBadgeStyle(m.platform);

            return (
              <div
                key={m.id}
                className="group relative rounded-2xl border border-[#26211D] bg-[#12100E] p-4 hover:border-[#3A322B] hover:bg-[#171411] transition-all flex flex-col justify-between"
              >
                {/* Header: Project Badge + Status & Menu */}
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <Link
                      href={`/project/${m.project_id}?tab=meetings`}
                      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-[rgba(249,115,22,0.08)] text-[11px] font-bold text-[#C2410C] hover:bg-[rgba(249,115,22,0.16)] transition truncate max-w-[200px]"
                      title={`Go to ${m.projectName || "Project"}`}
                    >
                      <FolderKanban size={11} className="shrink-0" />
                      <span className="truncate">{m.projectName || "Project"}</span>
                    </Link>

                    <div className="flex items-center gap-1.5">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${statusConfig.badgeClass}`}>
                        {statusConfig.label}
                      </span>

                      {/* Action Menu Popover */}
                      <div className="relative">
                        <button
                          type="button"
                          onClick={() =>
                            setActiveActionMenuId((prev) => (prev === m.id ? null : m.id))
                          }
                          aria-label="Meeting actions"
                          className="grid h-7 w-7 place-items-center rounded-lg text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 transition cursor-pointer"
                        >
                          <MoreHorizontal size={14} />
                        </button>

                        {activeActionMenuId === m.id && (
                          <div
                            className="absolute right-0 top-8 z-30 w-44 rounded-xl border border-zinc-200 bg-white p-1.5 shadow-xl text-xs space-y-0.5"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedMeeting(m);
                                setDetailsModalOpen(true);
                                setActiveActionMenuId(null);
                              }}
                              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-zinc-100 text-zinc-700 font-medium text-left cursor-pointer"
                            >
                              <FileText size={13} className="text-zinc-400" />
                              View Details
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setMeetingToShare(m);
                                loadProjectTeamMembers(m.project_id);
                                setShareModalOpen(true);
                                setActiveActionMenuId(null);
                              }}
                              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-zinc-100 text-zinc-700 font-medium text-left cursor-pointer"
                            >
                              <Share2 size={13} className="text-[#C2410C]" />
                              Share Invitation
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                copyTextToClipboard(
                                  formatMeetingInvitationPlainText(m, m.projectName || "Project")
                                );
                                setActiveActionMenuId(null);
                              }}
                              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-zinc-100 text-zinc-700 font-medium text-left cursor-pointer"
                            >
                              <Copy size={13} className="text-zinc-400" />
                              Copy Plain Text
                            </button>

                            {m.status !== "completed" && m.status !== "cancelled" && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const proj = projects.find((p) => p.id === m.project_id);
                                    if (proj) setActiveProjectForSchedule(proj);
                                    setMeetingToEdit(m);
                                    setScheduleModalOpen(true);
                                    setActiveActionMenuId(null);
                                  }}
                                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-zinc-100 text-zinc-700 font-medium text-left cursor-pointer"
                                >
                                  <Edit2 size={13} className="text-zinc-400" />
                                  Edit / Reschedule
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleMarkCompleted(m)}
                                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-emerald-50 text-emerald-700 font-medium text-left cursor-pointer"
                                >
                                  <CheckCircle2 size={13} className="text-emerald-500" />
                                  Mark Completed
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setMeetingToCancel(m);
                                    setCancelModalOpen(true);
                                    setActiveActionMenuId(null);
                                  }}
                                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-rose-50 text-rose-600 font-medium text-left cursor-pointer"
                                >
                                  <XCircle size={13} className="text-rose-500" />
                                  Cancel Meeting
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Title & Platform Pill */}
                  <div className="space-y-1 mb-3">
                    <div className="flex items-center gap-2">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold ${platformBadgeClass}`}>
                        {platformConfig?.label || m.platform}
                      </span>
                      <span className="text-[10px] text-zinc-400 uppercase font-semibold">
                        {typeConfig?.label || m.meeting_type}
                      </span>
                    </div>

                    <h3
                      onClick={() => {
                        setSelectedMeeting(m);
                        setDetailsModalOpen(true);
                      }}
                      className="text-sm font-bold text-[#0F172A] group-hover:text-[#C2410C] transition-colors cursor-pointer line-clamp-1"
                      title={m.title}
                    >
                      {m.title}
                    </h3>
                  </div>

                  {/* Date, Time & Duration */}
                  <div className="rounded-xl bg-[#F8F9FB] p-2.5 border border-[rgba(15,23,42,0.06)] space-y-1 text-xs mb-3">
                    <div className="flex items-center justify-between text-zinc-700 font-semibold">
                      <span>{dateStr}</span>
                      <span className="text-[11px] font-mono text-[#C2410C]">{durationStr}</span>
                    </div>
                    <div className="text-[11px] text-zinc-500 font-mono">
                      {timeRangeStr}
                    </div>
                  </div>

                  {/* Agenda Snippet */}
                  {m.agenda && (
                    <p className="text-xs text-zinc-500 line-clamp-2 mb-3">
                      {m.agenda}
                    </p>
                  )}
                </div>

                {/* Footer Buttons */}
                <div className="pt-3 border-t border-[rgba(15,23,42,0.06)] flex items-center justify-between gap-2 mt-auto">
                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setMeetingToShare(m);
                        loadProjectTeamMembers(m.project_id);
                        setShareModalOpen(true);
                      }}
                      className="text-xs px-2.5 py-1 text-zinc-700"
                      leftIcon={<Share2 size={12} />}
                    >
                      Share
                    </Button>

                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setSelectedMeeting(m);
                        setDetailsModalOpen(true);
                      }}
                      className="text-xs px-2 py-1 text-zinc-500 hover:text-zinc-800"
                    >
                      Details
                    </Button>
                  </div>

                  {m.meeting_url && m.status !== "cancelled" ? (
                    <a
                      href={m.meeting_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F97316] hover:bg-[#A3803C] text-white text-xs font-bold shadow-2xs transition"
                    >
                      <span>Join</span>
                      <ExternalLink size={11} />
                    </a>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
        {visibleCount < filteredMeetings.length && (
          <InfiniteScrollSentinel
            label={`Loading more meetings (${visibleCount}/${filteredMeetings.length})...`}
            onIntersect={() => setVisibleCount((prev) => prev + INFINITE_PAGE_SIZE)}
          />
        )}
        </>
      )}
          </section>
        </div>
      </main>

      {/* 5. Project Picker Modal (when scheduling from All Projects) */}
      <Modal
        isOpen={projectPickerModalOpen}
        onClose={() => setProjectPickerModalOpen(false)}
        title="Select Project for Meeting"
        maxWidth="md"
      >
        <div className="space-y-4">
          <p className="text-xs text-[#334155]">
            Choose which project this call or review session belongs to:
          </p>

          <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
            {projects.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setActiveProjectForSchedule(p);
                  setProjectPickerModalOpen(false);
                  setMeetingToEdit(null);
                  setScheduleModalOpen(true);
                }}
                className="w-full flex items-center justify-between p-3 rounded-xl border border-zinc-200 hover:border-[#F97316] hover:bg-[rgba(249,115,22,0.04)] text-left transition group cursor-pointer"
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold text-zinc-900 group-hover:text-[#C2410C] truncate">
                    {p.name}
                  </p>
                  {p.description && (
                    <p className="text-[11px] text-zinc-500 truncate mt-0.5">
                      {p.description}
                    </p>
                  )}
                </div>
                <span className="text-xs font-semibold text-[#C2410C] opacity-0 group-hover:opacity-100 transition shrink-0 ml-2">
                  Select →
                </span>
              </button>
            ))}
          </div>

          <div className="flex justify-end pt-2 border-t border-zinc-100">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setProjectPickerModalOpen(false)}
            >
              Cancel
            </Button>
          </div>
        </div>
      </Modal>

      {/* 6. Schedule Meeting Modal */}
      {activeProjectForSchedule && (
        <MeetingScheduleModal
          isOpen={scheduleModalOpen}
          onClose={() => {
            setScheduleModalOpen(false);
            setMeetingToEdit(null);
          }}
          projectId={activeProjectForSchedule.id}
          projectName={activeProjectForSchedule.name}
          meetingToEdit={meetingToEdit}
          onSuccess={() => {
            setScheduleModalOpen(false);
            setMeetingToEdit(null);
            loadMeetings();
          }}
        />
      )}

      {/* 7. Meeting Details Modal */}
      {selectedMeeting && (
        <MeetingDetailsModal
          isOpen={detailsModalOpen}
          onClose={() => {
            setDetailsModalOpen(false);
            setSelectedMeeting(null);
          }}
          meeting={selectedMeeting}
          projectName={selectedMeeting?.projectName || "Project"}
          onEdit={(m) => {
            const proj = projects.find((p) => p.id === m.project_id);
            if (proj) setActiveProjectForSchedule(proj);
            setMeetingToEdit(m);
            setDetailsModalOpen(false);
            setScheduleModalOpen(true);
          }}
          onShare={(m) => {
            setMeetingToShare(m);
            loadProjectTeamMembers(m.project_id);
            setDetailsModalOpen(false);
            setShareModalOpen(true);
          }}
          onCancelMeeting={(m) => {
            setMeetingToCancel(m);
            setDetailsModalOpen(false);
            setCancelModalOpen(true);
          }}
          onStatusChange={(updated) => {
            setMeetings((prev) =>
              prev.map((item) => (item.id === updated.id ? { ...item, ...updated } : item))
            );
          }}
        />
      )}

      {/* 8. Share Meeting Modal */}
      {meetingToShare && (
        <ShareMeetingModal
          isOpen={shareModalOpen}
          onClose={() => {
            setShareModalOpen(false);
            setMeetingToShare(null);
          }}
          meeting={meetingToShare}
          projectName={meetingToShare.projectName || "Project"}
          projectTeamMembers={projectTeamMembersMap[meetingToShare.project_id] || []}
          onSuccess={() => {
            loadMeetings();
          }}
        />
      )}

      {/* 9. Cancel Meeting Modal */}
      {meetingToCancel && (
        <CancelMeetingModal
          isOpen={cancelModalOpen}
          onClose={() => {
            setCancelModalOpen(false);
            setMeetingToCancel(null);
          }}
          meeting={meetingToCancel}
          onSuccess={(cancelled) => {
            setCancelModalOpen(false);
            setMeetingToCancel(null);
            setMeetings((prev) =>
              prev.map((item) => (item.id === cancelled.id ? { ...item, ...cancelled } : item))
            );
          }}
        />
      )}
    </div>
  );
}
