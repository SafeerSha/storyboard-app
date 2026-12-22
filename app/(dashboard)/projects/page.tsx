"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Briefcase,
  Check,
  Edit3,
  FolderKanban,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Users,
} from "lucide-react";
import { DashboardHeader } from "@/components/layout/DashboardHeader";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { DropdownMenu } from "@/components/ui/DropdownMenu";
import { ProjectCardSkeleton } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import { Textarea } from "@/components/ui/Textarea";
import { toast } from "@/lib/toast";

type Project = {
  id: string;
  name: string;
  description?: string;
  status?: string;
  total: number;
  approved: number;
  review?: number;
  epics?: number;
  created_at?: string;
  updated_at?: string;
  owner_id?: string;
  owner?: { id: string; name: string; email: string; role: string } | null;
};

type FilterKey = "all" | "active" | "needs_scope" | "archived";
type SortKey = "recent" | "stories" | "progress";
type ViewMode = "cards" | "table";

const MONOGRAM_TONES = [
  "bg-sky-500/15 text-sky-300 border-sky-400/30",
  "bg-amber-500/15 text-amber-300 border-amber-400/30",
  "bg-[#CCA038]/18 text-[#E8C97E] border-[#CCA038]/35",
  "bg-emerald-500/15 text-emerald-300 border-emerald-400/30",
  "bg-violet-500/15 text-violet-300 border-violet-400/30",
];

function formatRelativeTime(isoDate?: string): string {
  if (!isoDate) return "recently";
  const ts = Date.parse(isoDate);
  if (Number.isNaN(ts)) return "recently";
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return "just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  const diffWeeks = Math.floor(diffDays / 7);
  return `${diffWeeks}w ago`;
}

export default function ProjectsPage() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Search, Filter, Sort, & View state
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<FilterKey>("all");
  const [sortBy, setSortBy] = useState<SortKey>("recent");
  const [viewMode, setViewMode] = useState<ViewMode>("cards");

  // Create Modal state
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [createOwnerId, setCreateOwnerId] = useState("");
  const [selectedTeamUserIds, setSelectedTeamUserIds] = useState<string[]>([]);
  const [initialRequirement, setInitialRequirement] = useState("");
  const [availableTeamUsers, setAvailableTeamUsers] = useState<
    Array<{ id: string; name: string; username?: string | null; role?: string }>
  >([]);
  const [teamUsersLoaded, setTeamUsersLoaded] = useState(false);
  const [loadingTeamUsers, setLoadingTeamUsers] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");

  // Edit Modal state
  const [editing, setEditing] = useState<Project | null>(null);
  const [editName, setEditName] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editStatus, setEditStatus] = useState("active");
  const [editOwnerId, setEditOwnerId] = useState("");
  const [updating, setUpdating] = useState(false);
  const [editError, setEditError] = useState("");

  // Super Admin state & Freelancers
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [freelancers, setFreelancers] = useState<
    Array<{ id: string; name: string; email: string; role: string }>
  >([]);

  // Delete Project Confirmation Dialog State
  const [deletingProject, setDeletingProject] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/projects");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load projects");
      setProjects(data.projects ?? []);
      setIsSuperAdmin(Boolean(data.isSuperAdmin));
      setFreelancers(data.freelancers ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load projects");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function loadTeamUsersIfNeeded() {
    if (teamUsersLoaded || loadingTeamUsers) return;
    setLoadingTeamUsers(true);
    try {
      const res = await fetch("/api/users");
      if (!res.ok) return;
      const data = await res.json();
      const users = Array.isArray(data.users) ? data.users : [];
      const activeTeam = users
        .filter((u: any) => u.userType === "team_user" && u.status === "active")
        .map((u: any) => ({
          id: u.id,
          name: u.name,
          username: u.username,
          role: u.roleDisplay || u.role || "Member",
        }));
      setAvailableTeamUsers(activeTeam);
      setTeamUsersLoaded(true);
    } catch {
      // Non-blocking: team assignment can still be done inside the project
    } finally {
      setLoadingTeamUsers(false);
    }
  }

  function toggleTeamUserSelection(userId: string) {
    setSelectedTeamUserIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setCreating(true);
    setCreateError("");
    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim(),
          owner_id: createOwnerId || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create project");

      const newProjectId: string | undefined = data.project?.id;

      // 1. Assign selected team members in parallel (best-effort, non-blocking)
      if (newProjectId && selectedTeamUserIds.length > 0) {
        const memberResults = await Promise.allSettled(
          selectedTeamUserIds.map((teamUserId) =>
            fetch(`/api/projects/${newProjectId}/team-members`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ teamUserId }),
            })
          )
        );
        const anyMemberFailed = memberResults.some(
          (r) => r.status === "rejected" || (r.status === "fulfilled" && !r.value.ok)
        );
        if (anyMemberFailed) {
          toast.error("Project created, but some team members could not be assigned.");
        }
      }

      // 2. Optionally seed initial Epic + AI-generated Stories from raw brief
      const trimmedReq = initialRequirement.trim();
      if (newProjectId && trimmedReq) {
        try {
          const epicRes = await fetch("/api/epics", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              projectId: newProjectId,
              name: "Initial Scope",
              description: "Auto-created from project brief",
            }),
          });
          const epicData = await epicRes.json();
          if (epicRes.ok && epicData?.id) {
            const aiRes = await fetch("/api/generate-stories", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                projectId: newProjectId,
                epicId: epicData.id,
                requirement: trimmedReq,
              }),
            });
            if (!aiRes.ok) {
              toast.error("Project created, but AI story generation failed. You can generate inside the workspace.");
            }
          }
        } catch {
          toast.error("Project created, but AI story generation failed.");
        }
      }

      await load();
      setName("");
      setDescription("");
      setCreateOwnerId("");
      setSelectedTeamUserIds([]);
      setInitialRequirement("");
      setCreateModalOpen(false);
      toast.success("Project created successfully");
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Failed to create project";
      setCreateError(msg);
      toast.error("Unable to create project");
    } finally {
      setCreating(false);
    }
  }

  async function handleUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (!editing || !editName.trim()) return;
    setUpdating(true);
    setEditError("");
    try {
      const res = await fetch(`/api/projects/${editing.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editName.trim(),
          description: editDesc.trim(),
          status: editStatus,
          owner_id: isSuperAdmin ? editOwnerId || undefined : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update project");
      await load();
      setEditing(null);
      toast.success("Project updated successfully");
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Failed to update project";
      setEditError(msg);
      toast.error("Unable to update project");
    } finally {
      setUpdating(false);
    }
  }

  function handleRemove(id: string, projectName: string) {
    setDeletingProject({ id, name: projectName });
  }

  async function confirmDeleteProject() {
    if (!deletingProject) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/projects/${deletingProject.id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to delete project");
      setProjects((v) => v.filter((p) => p.id !== deletingProject.id));
      toast.success("Project deleted");
      setDeletingProject(null);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Failed to delete project";
      toast.error(msg);
      setDeletingProject(null);
    } finally {
      setDeleting(false);
    }
  }

  const portfolioStats = useMemo(() => {
    const totalProjects = projects.length;
    const totalEpics = projects.reduce((sum, p) => sum + (p.epics || 0), 0);
    const totalStories = projects.reduce((sum, p) => sum + (p.total || 0), 0);
    const totalApproved = projects.reduce((sum, p) => sum + (p.approved || 0), 0);
    const signedOffPct = totalStories ? Math.round((totalApproved / totalStories) * 100) : 0;

    const activeCount = projects.filter(
      (p) => (p.status || "active").toLowerCase() === "active"
    ).length;
    const needsScopeCount = projects.filter((p) => (p.approved || 0) === 0).length;
    const archivedCount = projects.filter(
      (p) => (p.status || "active").toLowerCase() === "archived"
    ).length;

    return {
      totalProjects,
      totalEpics,
      totalStories,
      signedOffPct,
      activeCount,
      needsScopeCount,
      archivedCount,
    };
  }, [projects]);

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = projects.filter((p) => {
      const matchesSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        (p.description && p.description.toLowerCase().includes(q));
      const statusRaw = (p.status || "active").toLowerCase();
      const matchesFilter =
        statusFilter === "all" ||
        (statusFilter === "active" && statusRaw === "active") ||
        (statusFilter === "archived" && statusRaw === "archived") ||
        (statusFilter === "needs_scope" && (p.approved || 0) === 0);
      return matchesSearch && matchesFilter;
    });

    if (sortBy === "stories") {
      return [...list].sort((a, b) => (b.total || 0) - (a.total || 0));
    }
    if (sortBy === "progress") {
      return [...list].sort(
        (a, b) =>
          (b.total ? (b.approved || 0) / b.total : 0) -
          (a.total ? (a.approved || 0) / a.total : 0)
      );
    }
    return [...list].sort(
      (a, b) =>
        Date.parse(b.updated_at || b.created_at || "") -
        Date.parse(a.updated_at || a.created_at || "")
    );
  }, [projects, searchQuery, statusFilter, sortBy]);

  function openEditModal(project: Project) {
    setEditing(project);
    setEditName(project.name);
    setEditDesc(project.description || "");
    setEditStatus(project.status || "active");
    setEditOwnerId(project.owner_id || "");
    setEditError("");
  }

  return (
    <div>
      <DashboardHeader
        eyebrow="WORKSPACE"
        title="Projects"
        badge={
          <div className="hidden lg:flex items-center gap-1.5 ml-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#292142] bg-[#1F1835]/80 px-2.5 py-1 text-[11px] font-medium text-zinc-300 tabular-nums">
              <span className="font-bold text-white">{portfolioStats.totalProjects}</span>
              <span className="text-zinc-400">Projects</span>
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#292142] bg-[#1F1835]/80 px-2.5 py-1 text-[11px] font-medium text-zinc-300 tabular-nums">
              <span className="font-bold text-white">{portfolioStats.totalEpics}</span>
              <span className="text-zinc-400">Epics</span>
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#292142] bg-[#1F1835]/80 px-2.5 py-1 text-[11px] font-medium text-zinc-300 tabular-nums">
              <span className="font-bold text-white">{portfolioStats.totalStories}</span>
              <span className="text-zinc-400">Stories</span>
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#CCA038]/35 bg-[#CCA038]/12 px-2.5 py-1 text-[11px] font-semibold text-[#FDE68A] tabular-nums">
              <span>{portfolioStats.signedOffPct}%</span>
              <span className="text-[#E8C97E]/90">Signed Off</span>
            </span>
          </div>
        }
        actions={
          <div className="flex items-center gap-2.5 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-64">
              <Search
                size={14}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search projects..."
                aria-label="Search projects"
                className="h-9 w-full rounded-xl border border-[#292142] bg-[#0C0914]/90 pl-9 pr-8 text-xs text-zinc-100 placeholder:text-zinc-500 transition focus:border-[#F59E0B] focus:ring-2 focus:ring-[#F59E0B]/20 focus:outline-none"
              />
              <kbd className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 hidden sm:inline-flex items-center rounded border border-[#292142] bg-[#151024] px-1.5 py-0.5 text-[10px] font-mono text-zinc-400">
                /
              </kbd>
            </div>
            <Button
              variant="primary"
              size="md"
              leftIcon={<Plus size={15} />}
              onClick={() => {
                setName("");
                setDescription("");
                setSelectedTeamUserIds([]);
                setInitialRequirement("");
                setCreateError("");
                setCreateModalOpen(true);
                loadTeamUsersIfNeeded();
              }}
            >
              New project
            </Button>
          </div>
        }
      />

      <main className="mx-auto max-w-6xl px-4 py-5 pb-28 sm:px-6 lg:px-8 space-y-5">

        {/* Filter + View Bar */}
        <section className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 overflow-x-auto whitespace-nowrap">
            {(
              [
                { key: "all", label: `All (${portfolioStats.totalProjects})` },
                { key: "active", label: `Active (${portfolioStats.activeCount})` },
                { key: "needs_scope", label: `Needs Scope (${portfolioStats.needsScopeCount})` },
                { key: "archived", label: `Archived (${portfolioStats.archivedCount})` },
              ] as const
            ).map((chip) => {
              const active = statusFilter === chip.key;
              return (
                <button
                  key={chip.key}
                  type="button"
                  onClick={() => setStatusFilter(chip.key)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition cursor-pointer ${
                    active
                      ? "bg-[#CCA038]/18 text-[#E8C97E] border-[#CCA038]/40"
                      : "bg-[#141417] text-zinc-400 border-zinc-800 hover:text-zinc-100"
                  }`}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <select
              aria-label="Sort projects"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              className="rounded-xl border border-zinc-800 bg-[#141417] px-3 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-[#CCA038] cursor-pointer"
            >
              <option value="recent">Recently Updated</option>
              <option value="stories">Most Stories</option>
              <option value="progress">Highest Approval</option>
            </select>

            <div className="inline-flex rounded-xl border border-zinc-800 bg-[#141417] p-1 text-xs">
              <button
                type="button"
                onClick={() => setViewMode("cards")}
                className={`px-2.5 py-1 rounded-lg font-medium transition cursor-pointer ${
                  viewMode === "cards"
                    ? "bg-[#CCA038] text-white"
                    : "text-zinc-400 hover:text-zinc-100"
                }`}
              >
                Cards
              </button>
              <button
                type="button"
                onClick={() => setViewMode("table")}
                className={`px-2.5 py-1 rounded-lg font-medium transition cursor-pointer ${
                  viewMode === "table"
                    ? "bg-[#CCA038] text-white"
                    : "text-zinc-400 hover:text-zinc-100"
                }`}
              >
                Table
              </button>
            </div>
          </div>
        </section>

        {error && (
          <div className="rounded-xl border border-rose-400/35 bg-rose-500/15 p-4 text-xs sm:text-sm text-rose-300">
            {error}
          </div>
        )}

        {/* Content Area: Wide 2-Column Editorial Cards or Compact Table */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <ProjectCardSkeleton />
            <ProjectCardSkeleton />
            <ProjectCardSkeleton />
            <ProjectCardSkeleton />
          </div>
        ) : filteredProjects.length === 0 ? (
          projects.length === 0 ? (
            <EmptyState
              icon={FolderKanban}
              title="No projects yet"
              description="Create your first project to start organizing client requirements into feature stories and acceptance criteria."
              action={
                <Button
                  variant="primary"
                  leftIcon={<Plus size={15} />}
                  onClick={() => setCreateModalOpen(true)}
                >
                  Create project
                </Button>
              }
            />
          ) : (
            <div className="rounded-2xl border border-dashed border-zinc-800 bg-[#141417] p-10 text-center">
              <p className="text-sm font-medium text-zinc-100">No projects found</p>
              <p className="mt-1 text-xs text-zinc-400">
                Try searching with a different term or reset the filter.
              </p>
              <Button
                variant="outline"
                size="sm"
                className="mt-3"
                onClick={() => {
                  setSearchQuery("");
                  setStatusFilter("all");
                }}
              >
                Reset filters
              </Button>
            </div>
          )
        ) : viewMode === "table" ? (
          <div className="rounded-2xl border border-zinc-800 bg-[#141417] overflow-hidden shadow-[0_12px_32px_rgba(0,0,0,0.45)]">
            <div className="divide-y divide-zinc-800/80">
              {filteredProjects.map((project, idx) => {
                const total = project.total || 0;
                const approved = project.approved || 0;
                const review = project.review || 0;
                const epics = project.epics || 0;
                const appPct = total ? Math.round((approved / total) * 100) : 0;
                const revPct = total ? Math.round((review / total) * 100) : 0;
                const statusRaw = (project.status || "active").toLowerCase();
                const toneClass = MONOGRAM_TONES[idx % MONOGRAM_TONES.length];

                return (
                  <div
                    key={project.id}
                    className="px-5 py-4 hover:bg-zinc-900/70 transition flex flex-wrap items-center justify-between gap-4"
                  >
                    <Link
                      href={`/project/${project.id}`}
                      className="flex items-center gap-3.5 min-w-0 flex-1"
                    >
                      <span
                        className={`h-9 w-9 rounded-xl border ${toneClass} font-bold text-xs grid place-items-center shrink-0`}
                      >
                        {project.name.slice(0, 1).toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-semibold text-zinc-100 hover:text-[#E8C97E] transition truncate">
                            {project.name}
                          </span>
                          <span className="text-xs text-zinc-400 capitalize">· {statusRaw}</span>
                        </div>
                        <div className="text-xs text-zinc-400 truncate mt-0.5">
                          {epics} {epics === 1 ? "Epic" : "Epics"} · {total}{" "}
                          {total === 1 ? "Story" : "Stories"} · Updated{" "}
                          {formatRelativeTime(project.updated_at || project.created_at)}
                        </div>
                      </div>
                    </Link>

                    <div className="flex items-center gap-4 shrink-0">
                      <div className="w-32 space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="text-zinc-300 tabular-nums">
                            {approved}/{total}
                          </span>
                          <span className="text-[#E8C97E] tabular-nums">{appPct}%</span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-[#09090B] border border-zinc-800 overflow-hidden flex">
                          <div className="h-full bg-[#CCA038]" style={{ width: `${appPct}%` }} />
                          <div className="h-full bg-sky-400" style={{ width: `${revPct}%` }} />
                        </div>
                      </div>

                      <DropdownMenu
                        ariaLabel={`Options for ${project.name}`}
                        items={[
                          {
                            label: "Edit details",
                            icon: <Edit3 size={14} />,
                            onClick: () => openEditModal(project),
                          },
                          {
                            label: "Delete project",
                            icon: <Trash2 size={14} />,
                            variant: "danger",
                            onClick: () => handleRemove(project.id, project.name),
                          },
                        ]}
                      />

                      <Link
                        href={`/project/${project.id}`}
                        className="text-xs font-semibold text-[#CCA038] hover:text-[#E8C97E] transition"
                      >
                        Open →
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredProjects.map((project, idx) => {
              const total = project.total || 0;
              const approved = project.approved || 0;
              const review = project.review || 0;
              const draft = Math.max(0, total - approved - review);
              const epics = project.epics || 0;
              const appPct = total ? Math.round((approved / total) * 100) : 0;
              const revPct = total ? Math.round((review / total) * 100) : 0;
              const statusRaw = (project.status || "active").toLowerCase();
              const dotClass =
                statusRaw === "archived"
                  ? "bg-zinc-500"
                  : statusRaw === "completed"
                  ? "bg-sky-400"
                  : "bg-emerald-400";
              const toneClass = MONOGRAM_TONES[idx % MONOGRAM_TONES.length];

              return (
                <div
                  key={project.id}
                  className="group rounded-2xl border border-zinc-800 bg-[#141417] p-5 hover:border-[#CCA038]/55 transition flex flex-col justify-between gap-4 shadow-[0_12px_32px_rgba(0,0,0,0.45)]"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <Link
                        href={`/project/${project.id}`}
                        className="flex items-center gap-3.5 min-w-0 flex-1"
                      >
                        <div
                          className={`h-11 w-11 rounded-xl border ${toneClass} font-bold text-sm grid place-items-center shrink-0`}
                        >
                          {project.name.slice(0, 1).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2.5 flex-wrap">
                            <h3 className="text-base font-semibold text-zinc-50 group-hover:text-[#E8C97E] transition truncate">
                              {project.name}
                            </h3>
                            <span className="inline-flex items-center gap-1.5 text-xs text-zinc-400 capitalize">
                              <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} />
                              {statusRaw}
                            </span>
                          </div>
                          <p className="text-xs text-zinc-400 mt-0.5 truncate">
                            Updated {formatRelativeTime(project.updated_at || project.created_at)}
                            {isSuperAdmin && project.owner ? ` · Lead: ${project.owner.name}` : ""}
                          </p>
                        </div>
                      </Link>

                      <DropdownMenu
                        ariaLabel={`Options for ${project.name}`}
                        items={[
                          {
                            label: "Edit details",
                            icon: <Edit3 size={14} />,
                            onClick: () => openEditModal(project),
                          },
                          {
                            label: "Delete project",
                            icon: <Trash2 size={14} />,
                            variant: "danger",
                            onClick: () => handleRemove(project.id, project.name),
                          },
                        ]}
                      />
                    </div>

                    <p
                      className={`text-xs leading-relaxed line-clamp-2 min-h-[2.25rem] ${
                        project.description ? "text-zinc-300" : "text-zinc-500 italic"
                      }`}
                    >
                      {project.description ||
                        "No brief added yet — open workspace to add scope or generate stories."}
                    </p>
                  </div>

                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-zinc-400">
                          <strong className="text-[#E8C97E]">{approved}</strong> approved ·{" "}
                          <strong className="text-sky-300">{review}</strong> review ·{" "}
                          <strong className="text-zinc-300">{draft}</strong> draft
                        </span>
                        <span className="font-semibold text-zinc-200 tabular-nums">{appPct}%</span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-[#09090B] border border-zinc-800 overflow-hidden flex">
                        <div
                          className="h-full bg-[#CCA038] transition-all duration-300"
                          style={{ width: `${appPct}%` }}
                        />
                        <div
                          className="h-full bg-sky-400 transition-all duration-300"
                          style={{ width: `${revPct}%` }}
                        />
                      </div>
                    </div>

                    <div className="pt-3 border-t border-zinc-800/80 flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2.5 py-1 rounded-lg bg-[#09090B] border border-zinc-800 text-zinc-300">
                          {epics} {epics === 1 ? "Epic" : "Epics"}
                        </span>
                        <span className="px-2.5 py-1 rounded-lg bg-[#09090B] border border-zinc-800 text-zinc-300">
                          {total} {total === 1 ? "Story" : "Stories"}
                        </span>
                      </div>
                      <Link
                        href={`/project/${project.id}`}
                        className="font-semibold text-[#CCA038] group-hover:text-[#E8C97E] group-hover:translate-x-0.5 transition shrink-0"
                      >
                        Open Workspace →
                      </Link>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Create Project Modal */}
      <Modal
        isOpen={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        title="Create new project"
        description="Add a workspace to turn requirements into structured, approved stories."
        footer={
          <>
            <Button
              variant="outline"
              type="button"
              onClick={() => setCreateModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              type="submit"
              form="create-project-form"
              isLoading={creating}
              disabled={!name.trim()}
            >
              Create project
            </Button>
          </>
        }
      >
        <form id="create-project-form" onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-1.5">
              Project Name <span className="text-rose-400">*</span>
            </label>
            <input
              type="text"
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. OfferNearU, Customer Portal"
              className="h-10 w-full rounded-xl border border-zinc-800 bg-[#09090B] px-3.5 text-sm text-zinc-100 outline-none transition focus:border-[#CCA038]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-1.5">
              Short Description
            </label>
            <Textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief description of the product or initiative..."
              className="w-full rounded-xl border border-zinc-800 bg-[#09090B] p-3 text-sm text-zinc-100 outline-none transition focus:border-[#CCA038] resize-none"
            />
          </div>

          {isSuperAdmin && (
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-1.5">
                Assign to Freelancer (Lead)
              </label>
              <select
                value={createOwnerId}
                onChange={(e) => setCreateOwnerId(e.target.value)}
                className="h-10 w-full rounded-xl border border-zinc-800 bg-[#09090B] px-3 text-sm text-zinc-100 outline-none transition focus:border-[#CCA038] cursor-pointer"
              >
                <option value="">Default (Super Admin)</option>
                {freelancers.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} ({f.email})
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[11px] text-zinc-400">
                The mapped freelancer will see this project on their dashboard with project lead
                access.
              </p>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                <Users size={12} />
                Assign Team Members (Optional)
              </label>
              {selectedTeamUserIds.length > 0 && (
                <span className="text-[11px] font-medium text-[#E8C97E]">
                  {selectedTeamUserIds.length} selected
                </span>
              )}
            </div>
            {loadingTeamUsers ? (
              <div className="text-xs text-zinc-500 py-2">Loading team members...</div>
            ) : availableTeamUsers.length === 0 ? (
              <div className="text-xs text-zinc-500 rounded-xl border border-zinc-800 bg-[#09090B] px-3 py-2.5">
                No active team members found. You can add them anytime inside the project.
              </div>
            ) : (
              <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto rounded-xl border border-zinc-800 bg-[#09090B] p-2.5">
                {availableTeamUsers.map((tu) => {
                  const selected = selectedTeamUserIds.includes(tu.id);
                  return (
                    <button
                      key={tu.id}
                      type="button"
                      onClick={() => toggleTeamUserSelection(tu.id)}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium border transition cursor-pointer ${
                        selected
                          ? "bg-[#CCA038]/20 border-[#CCA038]/60 text-[#E8C97E]"
                          : "bg-[#141417] border-zinc-800 text-zinc-300 hover:border-zinc-700"
                      }`}
                    >
                      {selected && <Check size={12} className="shrink-0" />}
                      <span>{tu.name}</span>
                      {tu.role && (
                        <span className="text-[10px] text-zinc-500">({tu.role})</span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div>
            <label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-1.5">
              <Sparkles size={12} className="text-[#CCA038]" />
              Kickstart Scope with AI (Optional)
            </label>
            <Textarea
              rows={3}
              maxLength={5000}
              value={initialRequirement}
              onChange={(e) => setInitialRequirement(e.target.value)}
              placeholder="Paste rough requirements or meeting notes here to auto-generate initial stories..."
              className="w-full rounded-xl border border-zinc-800 bg-[#09090B] p-3 text-sm text-zinc-100 outline-none transition focus:border-[#CCA038] resize-none"
            />
            <p className="mt-1 text-[11px] text-zinc-400">
              If provided, AI will create an &ldquo;Initial Scope&rdquo; epic and generate stories automatically.
            </p>
          </div>

          {createError && (
            <p className="text-xs text-rose-300 bg-rose-500/15 border border-rose-400/30 p-2.5 rounded-lg">
              {createError}
            </p>
          )}
        </form>
      </Modal>

      {/* Edit Project Modal */}
      <Modal
        isOpen={Boolean(editing)}
        onClose={() => setEditing(null)}
        title="Edit project"
        description="Update project details or manage status."
        footer={
          <>
            <Button variant="outline" type="button" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              type="submit"
              form="edit-project-form"
              isLoading={updating}
              disabled={!editName.trim()}
            >
              Save changes
            </Button>
          </>
        }
      >
        <form id="edit-project-form" onSubmit={handleUpdate} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-1.5">
              Project Name <span className="text-rose-400">*</span>
            </label>
            <input
              type="text"
              required
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="h-10 w-full rounded-xl border border-zinc-800 bg-[#09090B] px-3.5 text-sm text-zinc-100 outline-none transition focus:border-[#CCA038]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-1.5">
              Description
            </label>
            <Textarea
              rows={3}
              value={editDesc}
              onChange={(e) => setEditDesc(e.target.value)}
              className="w-full rounded-xl border border-zinc-800 bg-[#09090B] p-3 text-sm text-zinc-100 outline-none transition focus:border-[#CCA038] resize-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-1.5">
              Status
            </label>
            <select
              value={editStatus}
              onChange={(e) => setEditStatus(e.target.value)}
              className="h-10 w-full rounded-xl border border-zinc-800 bg-[#09090B] px-3 text-sm text-zinc-100 outline-none transition focus:border-[#CCA038] cursor-pointer"
            >
              <option value="active">Active</option>
              <option value="completed">Completed</option>
              <option value="archived">Archived</option>
            </select>
          </div>

          {isSuperAdmin && (
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-1.5">
                Assigned Freelancer / Project Lead
              </label>
              <select
                value={editOwnerId}
                onChange={(e) => setEditOwnerId(e.target.value)}
                className="h-10 w-full rounded-xl border border-zinc-800 bg-[#09090B] px-3 text-sm text-zinc-100 outline-none transition focus:border-[#CCA038] cursor-pointer"
              >
                <option value="">Unassigned (Super Admin)</option>
                {freelancers.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} ({f.email})
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[11px] text-zinc-400">
                Reassigning this project will map it directly to the selected freelancer as Project
                Lead.
              </p>
            </div>
          )}

          {editError && (
            <p className="text-xs text-rose-300 bg-rose-500/15 border border-rose-400/30 p-2.5 rounded-lg">
              {editError}
            </p>
          )}
        </form>
      </Modal>

      {/* Delete Project Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(deletingProject)}
        onClose={() => setDeletingProject(null)}
        onConfirm={confirmDeleteProject}
        title="Delete project"
        description={`Are you sure you want to delete "${deletingProject?.name}"? This action cannot be undone and will permanently remove associated epics, stories, and client access.`}
        confirmLabel="Delete project"
        variant="danger"
        isLoading={deleting}
      />
    </div>
  );
}
