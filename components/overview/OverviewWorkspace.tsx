"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Clock,
  FolderKanban,
  Layers,
  Plus,
  Search,
  Sparkles,
} from "lucide-react";
import { DashboardHeader } from "@/components/layout/DashboardHeader";
import { Badge, type BadgeVariant } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Modal } from "@/components/ui/Modal";
import { Textarea } from "@/components/ui/Textarea";
import { toast } from "@/lib/toast";

export interface OverviewEpicSummary {
  id: string;
  name: string;
}

export interface OverviewProject {
  id: string;
  name: string;
  description: string;
  status: string;
  created_at: string;
  updated_at: string;
  total: number;
  approved: number;
  review: number;
  changesRequested: number;
  epics: number;
  epicList: OverviewEpicSummary[];
}

export interface OverviewTotals {
  projects: number;
  activeProjects: number;
  epics: number;
  stories: number;
  approved: number;
  review: number;
  changesRequested: number;
  draft: number;
  addedThisWeek: number;
}

export interface OverviewAttentionItem {
  id: string;
  kind: "review" | "meeting" | "task";
  title: string;
  subtitle: string;
  ctaLabel: string;
  href: string;
}

export interface OverviewActivityItem {
  id: string;
  title: string;
  status: string;
  projectId: string;
  projectName: string;
  updatedAt: string;
}

interface OverviewWorkspaceProps {
  projects: OverviewProject[];
  totals: OverviewTotals;
  attentionItems: OverviewAttentionItem[];
  recentActivity: OverviewActivityItem[];
  serverNowMs: number;
  errorMessage?: string;
}

type ProjectFilter = "all" | "review" | "draft";

const AVATAR_TONES = [
  "bg-[#F97316]/18 text-[#FB923C] border border-[#F97316]/35",
  "bg-sky-500/15 text-sky-300 border border-sky-400/30",
  "bg-emerald-500/15 text-emerald-300 border border-emerald-400/30",
  "bg-amber-500/15 text-amber-300 border border-amber-400/30",
  "bg-violet-500/15 text-violet-300 border border-violet-400/30",
];

function formatRelativeTime(isoDate: string, nowMs: number): string {
  const ts = Date.parse(isoDate);
  if (Number.isNaN(ts)) return "recently";
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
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

function getProjectBadge(project: OverviewProject): { variant: BadgeVariant; label: string } {
  if (project.changesRequested > 0) {
    return { variant: "changes_requested", label: "Changes" };
  }
  if (project.review > 0) {
    return { variant: "review", label: "In Review" };
  }
  if (project.total === 0) {
    return { variant: "draft", label: "Needs Scope" };
  }
  if (project.approved === project.total && project.total > 0) {
    return { variant: "approved", label: "Approved" };
  }
  if (project.status === "completed") {
    return { variant: "completed", label: "Completed" };
  }
  return { variant: "active", label: "Active" };
}

function getActivityDotClass(status: string): string {
  if (status === "approved" || status === "done" || status === "completed") {
    return "bg-emerald-400";
  }
  if (status === "review" || status === "active" || status === "in_development") {
    return "bg-[#F97316]";
  }
  if (status === "changes_requested") {
    return "bg-rose-400";
  }
  return "bg-sky-400";
}

function getActivityVerb(status: string): string {
  switch (status) {
    case "approved":
      return "Approved story";
    case "review":
      return "Ready for review";
    case "changes_requested":
      return "Changes requested";
    case "in_development":
      return "In development";
    case "active":
      return "Active story";
    case "completed":
    case "done":
      return "Completed story";
    default:
      return "Updated story";
  }
}

export function OverviewWorkspace({
  projects,
  totals,
  attentionItems,
  recentActivity,
  serverNowMs,
  errorMessage,
}: OverviewWorkspaceProps) {
  const router = useRouter();
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [filter, setFilter] = useState<ProjectFilter>("all");

  // Create Project Modal state
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [newProjectName, setNewProjectName] = useState("");
  const [newProjectDesc, setNewProjectDesc] = useState("");
  const [creatingProject, setCreatingProject] = useState(false);

  // Quick AI Scope state
  const [selectedProjectId, setSelectedProjectId] = useState<string>(projects[0]?.id ?? "");
  const [selectedEpicId, setSelectedEpicId] = useState<string>(
    projects[0]?.epicList[0]?.id ?? ""
  );
  const [requirementText, setRequirementText] = useState("");
  const [generatingAi, setGeneratingAi] = useState(false);
  const [generatedPreview, setGeneratedPreview] = useState<{
    projectId: string;
    projectName: string;
    titles: string[];
  } | null>(null);

  useEffect(() => {
    if (projects.length === 0) {
      setSelectedProjectId("");
      setSelectedEpicId("");
      return;
    }
    const current = projects.find((p) => p.id === selectedProjectId) ?? projects[0];
    if (current.id !== selectedProjectId) {
      setSelectedProjectId(current.id);
    }
    const hasEpic = current.epicList.some((e) => e.id === selectedEpicId);
    if (!hasEpic) {
      setSelectedEpicId(current.epicList[0]?.id ?? "");
    }
  }, [projects, selectedProjectId, selectedEpicId]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const selectedProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) ?? null,
    [projects, selectedProjectId]
  );

  const filterCounts = useMemo(() => {
    const reviewCount = projects.filter((p) => p.review > 0 || p.changesRequested > 0).length;
    const draftCount = projects.filter(
      (p) => p.total === 0 || (p.approved === 0 && p.review === 0 && p.changesRequested === 0)
    ).length;
    return { all: projects.length, review: reviewCount, draft: draftCount };
  }, [projects]);

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return projects.filter((project) => {
      const matchesFilter =
        filter === "all" ||
        (filter === "review" && (project.review > 0 || project.changesRequested > 0)) ||
        (filter === "draft" &&
          (project.total === 0 ||
            (project.approved === 0 && project.review === 0 && project.changesRequested === 0)));

      const matchesQuery =
        !q ||
        project.name.toLowerCase().includes(q) ||
        project.description.toLowerCase().includes(q);

      return matchesFilter && matchesQuery;
    });
  }, [projects, filter, searchQuery]);

  const totalStories = totals.stories;
  const approvedPct = totalStories ? Math.round((totals.approved / totalStories) * 100) : 0;
  const reviewPct = totalStories ? Math.round((totals.review / totalStories) * 100) : 0;
  const changesPct = totalStories
    ? Math.round((totals.changesRequested / totalStories) * 100)
    : 0;
  const draftPct = Math.max(0, 100 - approvedPct - reviewPct - changesPct);
  const avgEpics = totals.projects ? (totals.epics / totals.projects).toFixed(1) : "0";

  async function handleCreateProject(e: React.FormEvent) {
    e.preventDefault();
    if (!newProjectName.trim()) return;
    setCreatingProject(true);
    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newProjectName.trim(),
          description: newProjectDesc.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create project");

      toast.success("Project created");
      setNewProjectName("");
      setNewProjectDesc("");
      setCreateModalOpen(false);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unable to create project");
    } finally {
      setCreatingProject(false);
    }
  }

  async function handleQuickAiGenerate(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedProject || !requirementText.trim()) return;

    setGeneratingAi(true);
    setGeneratedPreview(null);

    try {
      let targetEpicId = selectedEpicId;

      if (!targetEpicId) {
        const epicRes = await fetch("/api/epics", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            projectId: selectedProject.id,
            name: "Core Requirements",
            description: "Created from Overview Quick AI Scope",
          }),
        });
        const epicData = await epicRes.json();
        if (!epicRes.ok || !epicData?.epic?.id) {
          throw new Error(epicData.error || "Could not create an epic for this project.");
        }
        targetEpicId = epicData.epic.id;
        setSelectedEpicId(targetEpicId);
      }

      const res = await fetch("/api/generate-stories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requirement: requirementText.trim(),
          projectId: selectedProject.id,
          epicId: targetEpicId,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to generate stories");

      const created = Array.isArray(data.stories) ? data.stories : [];
      setGeneratedPreview({
        projectId: selectedProject.id,
        projectName: selectedProject.name,
        titles: created.slice(0, 3).map((s: { title?: string }) => s.title || "New story"),
      });
      setRequirementText("");
      toast.success(
        created.length === 1 ? "1 story drafted" : `${created.length} stories drafted`
      );
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unable to generate stories");
    } finally {
      setGeneratingAi(false);
    }
  }

  return (
    <div className="overview-page">
      <DashboardHeader
        eyebrow="WORKSPACE"
        title="Overview"
        description="Requirements, client sign-offs, and next actions at a glance"
        actions={
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-56">
              <Search
                size={14}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search projects..."
                aria-label="Search projects"
                className="h-10 w-full rounded-xl border border-zinc-800 bg-[#080706] pl-8 pr-11 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-[#F97316] focus:outline-none"
              />
              <span className="pointer-events-none hidden sm:inline-flex absolute right-2.5 top-1/2 -translate-y-1/2 rounded border border-zinc-800 bg-[#12100E] px-1.5 py-0.5 text-[10px] font-medium text-zinc-400">
                ⌘K
              </span>
            </div>
            <Button
              variant="primary"
              size="md"
              leftIcon={<Plus size={14} />}
              onClick={() => setCreateModalOpen(true)}
            >
              New project
            </Button>
          </div>
        }
      />

      <main className="mx-auto max-w-[1720px] px-4 py-5 pb-28 sm:px-6 sm:py-6 sm:pb-28 lg:px-8 space-y-5">
        {errorMessage && (
          <div className="rounded-xl border border-rose-400/35 bg-rose-500/15 p-4 text-xs sm:text-sm text-rose-300">
            {errorMessage}
          </div>
        )}

        {/* Unified Hero Strip: Sign-off Pipeline + 3 Inline KPI Stats */}
        <section className="rounded-2xl border border-white/[0.07] bg-gradient-to-br from-[#161311] via-[#12100E] to-[#100E0C] p-5 shadow-[0_16px_40px_rgba(0,0,0,0.5)]">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-0 items-center">
            {/* Pipeline Progress */}
            <div className="lg:col-span-7 lg:pr-7 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                    Story Sign-off Pipeline
                  </span>
                  <div className="flex items-baseline gap-2.5 mt-1 flex-wrap">
                    <span className="text-2xl sm:text-[26px] font-bold tracking-tight text-white tabular-nums">
                      {approvedPct}% Approved
                    </span>
                    <span className="text-xs text-stone-400">
                      {totals.approved} of {totals.stories} stories completed or signed off
                    </span>
                  </div>
                </div>

                <Link
                  href="/projects"
                  className="text-xs font-medium text-stone-300 hover:text-[#FB923C] transition"
                >
                  All workspaces →
                </Link>
              </div>

              <div className="h-2.5 w-full rounded-full bg-black/50 ring-1 ring-inset ring-white/[0.06] overflow-hidden flex">
                {totalStories > 0 ? (
                  <>
                    {approvedPct > 0 && (
                      <div
                        className="h-full bg-gradient-to-r from-[#F97316] to-[#FB923C] transition-all duration-500"
                        style={{ width: `${approvedPct}%` }}
                        title={`Approved / Done: ${totals.approved}`}
                      />
                    )}
                    {reviewPct > 0 && (
                      <div
                        className="h-full bg-sky-400 transition-all duration-500"
                        style={{ width: `${reviewPct}%` }}
                        title={`In review / Active: ${totals.review}`}
                      />
                    )}
                    {changesPct > 0 && (
                      <div
                        className="h-full bg-rose-400 transition-all duration-500"
                        style={{ width: `${changesPct}%` }}
                        title={`Changes requested: ${totals.changesRequested}`}
                      />
                    )}
                    {draftPct > 0 && (
                      <div
                        className="h-full bg-white/[0.09] transition-all duration-500"
                        style={{ width: `${draftPct}%` }}
                        title={`Drafting: ${totals.draft}`}
                      />
                    )}
                  </>
                ) : (
                  <div className="h-full w-full bg-white/[0.06]" />
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-[#F97316]" />
                  <span className="text-stone-400">Approved / Done</span>
                  <span className="font-semibold tabular-nums text-white">{totals.approved}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-sky-400" />
                  <span className="text-stone-400">In Review / Active</span>
                  <span className="font-semibold tabular-nums text-white">{totals.review}</span>
                </div>
                {totals.changesRequested > 0 && (
                  <div className="flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-rose-400" />
                    <span className="text-stone-400">Changes Requested</span>
                    <span className="font-semibold tabular-nums text-white">
                      {totals.changesRequested}
                    </span>
                  </div>
                )}
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-white/25" />
                  <span className="text-stone-400">Drafting</span>
                  <span className="font-semibold tabular-nums text-white">{totals.draft}</span>
                </div>
              </div>
            </div>

            {/* 3 Inline Compact KPIs */}
            <div className="lg:col-span-5 grid grid-cols-3 gap-3 border-t border-white/[0.06] pt-4 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-7">
              {[
                {
                  label: "Projects",
                  value: totals.projects,
                  note: `${totals.activeProjects} active`,
                  icon: FolderKanban,
                  href: "/projects",
                },
                {
                  label: "Epics",
                  value: totals.epics,
                  note: `~${avgEpics}/proj`,
                  icon: Layers,
                  href: "/projects",
                },
                {
                  label: "Stories",
                  value: totals.stories,
                  note: `${totals.addedThisWeek} this wk`,
                  icon: Sparkles,
                  href: "/projects",
                },
              ].map((stat) => {
                const Icon = stat.icon;
                return (
                  <Link
                    key={stat.label}
                    href={stat.href}
                    className="group rounded-xl bg-white/[0.025] hover:bg-white/[0.05] border border-white/[0.05] hover:border-white/[0.1] px-3.5 py-3 transition flex flex-col justify-between"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-stone-400 truncate">
                        {stat.label}
                      </span>
                      <Icon
                        size={14}
                        className="shrink-0 text-stone-500 group-hover:text-[#FB923C] transition"
                      />
                    </div>
                    <div className="mt-2">
                      <p className="text-2xl font-bold tracking-tight text-white tabular-nums leading-none">
                        {stat.value}
                      </p>
                      <p className="text-[11px] text-stone-500 truncate mt-1.5">{stat.note}</p>
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        </section>

        {/* Main Balanced Bento Grid */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Column (~60%): Active Workspaces + Recent Activity */}
          <div className="lg:col-span-7 space-y-5 min-w-0">
            {/* Active Workspaces */}
            <div className="rounded-2xl border border-white/[0.07] bg-[#12100E] shadow-[0_12px_32px_rgba(0,0,0,0.45)] overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] px-5 py-4">
                <div>
                  <h2 className="text-sm sm:text-base font-semibold text-white tracking-tight">
                    Active Workspaces
                  </h2>
                  <p className="text-xs text-stone-400">
                    Sorted by recent activity · click any project to open
                  </p>
                </div>

                <div className="flex items-center gap-1 rounded-xl bg-black/40 p-1 border border-white/[0.06] overflow-x-auto whitespace-nowrap">
                  {(
                    [
                      { key: "all", label: `All (${filterCounts.all})` },
                      { key: "review", label: `In Review (${filterCounts.review})` },
                      { key: "draft", label: `Needs Scope (${filterCounts.draft})` },
                    ] as const
                  ).map((tab) => {
                    const active = filter === tab.key;
                    return (
                      <button
                        key={tab.key}
                        type="button"
                        onClick={() => setFilter(tab.key)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${
                          active
                            ? "bg-[#F97316]/18 text-[#FDBA74] shadow-xs"
                            : "text-stone-400 hover:text-stone-100"
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {projects.length === 0 ? (
                <EmptyState
                  icon={FolderKanban}
                  title="Your workspace is empty"
                  description="Create your first project to start turning client requirements into feature stories."
                  action={
                    <Button
                      variant="primary"
                      size="sm"
                      leftIcon={<Plus size={14} />}
                      onClick={() => setCreateModalOpen(true)}
                    >
                      Create project
                    </Button>
                  }
                  className="border-none rounded-none py-10"
                />
              ) : filteredProjects.length === 0 ? (
                <div className="px-5 py-10 text-center space-y-2">
                  <p className="text-sm font-medium text-stone-100">No matching projects</p>
                  <p className="text-xs text-stone-400">
                    Try clearing your search query or switching filter tabs.
                  </p>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setSearchQuery("");
                      setFilter("all");
                    }}
                  >
                    Reset filters
                  </Button>
                </div>
              ) : (
                <div className="divide-y divide-white/[0.05]">
                  {filteredProjects.slice(0, 7).map((project, idx) => {
                    const progress = project.total
                      ? Math.round((project.approved / project.total) * 100)
                      : 0;
                    const inReviewPct = project.total
                      ? Math.round((project.review / project.total) * 100)
                      : 0;
                    const badge = getProjectBadge(project);
                    const toneClass = AVATAR_TONES[idx % AVATAR_TONES.length];

                    const ringSize = 36;
                    const strokeWidth = 3;
                    const radius = (ringSize - strokeWidth) / 2;
                    const circumference = 2 * Math.PI * radius;
                    const approvedDash = (progress / 100) * circumference;
                    const reviewDash = (inReviewPct / 100) * circumference;

                    return (
                      <Link
                        href={`/project/${project.id}`}
                        key={project.id}
                        className="group flex items-center justify-between gap-4 px-5 py-3.5 transition hover:bg-white/[0.03]"
                      >
                        <div className="flex items-center gap-3.5 min-w-0 flex-1">
                          <div
                            className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl text-xs font-bold ${toneClass}`}
                          >
                            {project.name.slice(0, 1).toUpperCase()}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="text-sm font-semibold text-stone-100 group-hover:text-[#FB923C] transition truncate">
                                {project.name}
                              </h3>
                              <Badge variant={badge.variant} size="sm">
                                {badge.label}
                              </Badge>
                            </div>
                            <p className="text-xs text-stone-500 truncate mt-0.5">
                              {project.epics} epics · {project.total} stories · Updated{" "}
                              {formatRelativeTime(project.updated_at || project.created_at, serverNowMs)}
                            </p>
                          </div>
                        </div>

                        <div className="hidden sm:flex items-center gap-3 shrink-0">
                          <div className="text-right">
                            <div className="text-xs font-semibold text-stone-200 tabular-nums">
                              {progress}%
                            </div>
                            <div className="text-[11px] text-stone-500 tabular-nums">
                              {project.approved}/{project.total} done
                            </div>
                          </div>

                          <svg
                            width={ringSize}
                            height={ringSize}
                            viewBox={`0 0 ${ringSize} ${ringSize}`}
                            className="-rotate-90 shrink-0"
                            aria-hidden="true"
                          >
                            <circle
                              cx={ringSize / 2}
                              cy={ringSize / 2}
                              r={radius}
                              fill="none"
                              stroke="rgba(255,255,255,0.08)"
                              strokeWidth={strokeWidth}
                            />
                            {reviewDash > 0 && (
                              <circle
                                cx={ringSize / 2}
                                cy={ringSize / 2}
                                r={radius}
                                fill="none"
                                stroke="#38bdf8"
                                strokeWidth={strokeWidth}
                                strokeDasharray={`${reviewDash} ${circumference}`}
                                strokeDashoffset={-approvedDash}
                                strokeLinecap="round"
                              />
                            )}
                            {approvedDash > 0 && (
                              <circle
                                cx={ringSize / 2}
                                cy={ringSize / 2}
                                r={radius}
                                fill="none"
                                stroke="#F97316"
                                strokeWidth={strokeWidth}
                                strokeDasharray={`${approvedDash} ${circumference}`}
                                strokeLinecap="round"
                              />
                            )}
                          </svg>

                          <ArrowRight
                            size={15}
                            className="text-stone-600 transition group-hover:text-[#FB923C] group-hover:translate-x-0.5"
                          />
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}

              {projects.length > 0 && (
                <div className="flex items-center justify-between border-t border-white/[0.06] bg-white/[0.015] px-5 py-3 text-xs">
                  <span className="text-stone-500">
                    Showing {Math.min(filteredProjects.length, 7)} of {projects.length} projects
                  </span>
                  <Link
                    href="/projects"
                    className="font-medium text-stone-300 hover:text-[#FB923C] transition"
                  >
                    Manage all projects →
                  </Link>
                </div>
              )}
            </div>

            {/* Recent Activity (moved under Active Workspaces for balanced Bento height) */}
            <div className="rounded-2xl border border-white/[0.07] bg-[#12100E] p-4 sm:p-5 shadow-[0_12px_32px_rgba(0,0,0,0.45)] space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white">Recent Activity</h3>
                <span className="text-xs text-stone-500">Latest story updates</span>
              </div>

              {recentActivity.length === 0 ? (
                <p className="text-xs text-stone-400">
                  Story updates across your workspaces will appear here.
                </p>
              ) : (
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  {recentActivity.map((item) => (
                    <li key={item.id}>
                      <Link
                        href={`/project/${item.projectId}`}
                        className="flex items-start gap-2.5 rounded-xl border border-white/[0.04] bg-white/[0.02] p-3 transition hover:bg-white/[0.05] hover:border-white/[0.09] h-full"
                      >
                        <span
                          className={`mt-1.5 h-2 w-2 rounded-full shrink-0 ${getActivityDotClass(
                            item.status
                          )}`}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-stone-100 truncate">
                            <span className="font-medium text-stone-300">
                              {getActivityVerb(item.status)}:
                            </span>{" "}
                            {item.title}
                          </p>
                          <p className="text-stone-500 truncate mt-1">
                            {item.projectName} · {formatRelativeTime(item.updatedAt, serverNowMs)}
                          </p>
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* Right Column (~40%): Featured AI Scope + Needs Attention */}
          <div className="lg:col-span-5 space-y-5 min-w-0">
            {/* 1. Quick AI Scope Launchpad (primary accent hero card) */}
            <div className="rounded-2xl border border-[#F97316]/35 bg-gradient-to-br from-[#1C140F] via-[#14100E] to-[#110F0E] p-4 sm:p-5 shadow-[0_16px_40px_rgba(0,0,0,0.5),0_0_0_1px_rgba(249,115,22,0.06)] space-y-3 relative overflow-hidden">
              <div className="pointer-events-none absolute -top-16 -right-16 h-40 w-40 rounded-full bg-[#F97316]/12 blur-3xl" />
              <div className="relative space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="grid h-7 w-7 place-items-center rounded-lg bg-[#F97316] text-white shadow-[0_4px_12px_rgba(249,115,22,0.35)]">
                      <Sparkles size={14} />
                    </div>
                    <span className="text-xs font-semibold uppercase tracking-wider text-[#FDBA74]">
                      Quick AI Scope
                    </span>
                  </div>
                  <span className="rounded-full bg-white/[0.06] px-2.5 py-0.5 text-[11px] font-medium text-stone-300 border border-white/[0.06]">
                    Gemini GenAI
                  </span>
                </div>

                {projects.length === 0 ? (
                  <p className="text-xs text-stone-300 leading-relaxed">
                    Create a project first, then paste client scope here to turn rough notes into
                    atomic user stories and acceptance criteria.
                  </p>
                ) : (
                  <form onSubmit={handleQuickAiGenerate} className="space-y-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <select
                        aria-label="Target project"
                        value={selectedProjectId}
                        onChange={(e) => {
                          const nextId = e.target.value;
                          setSelectedProjectId(nextId);
                          const nextProj = projects.find((p) => p.id === nextId);
                          setSelectedEpicId(nextProj?.epicList[0]?.id ?? "");
                        }}
                        className="h-9 w-full rounded-xl border border-white/[0.08] bg-black/50 px-3 text-xs text-stone-100 focus:border-[#F97316] focus:outline-none"
                      >
                        {projects.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>

                      <select
                        aria-label="Target epic"
                        value={selectedEpicId}
                        onChange={(e) => setSelectedEpicId(e.target.value)}
                        disabled={!selectedProject || selectedProject.epicList.length === 0}
                        className="h-9 w-full rounded-xl border border-white/[0.08] bg-black/50 px-3 text-xs text-stone-100 focus:border-[#F97316] focus:outline-none disabled:opacity-70"
                      >
                        {selectedProject && selectedProject.epicList.length > 0 ? (
                          selectedProject.epicList.map((epic) => (
                            <option key={epic.id} value={epic.id}>
                              {epic.name}
                            </option>
                          ))
                        ) : (
                          <option value="">Auto-create Core Requirements epic</option>
                        )}
                      </select>
                    </div>

                    <Textarea
                      rows={3}
                      value={requirementText}
                      onChange={(e) => setRequirementText(e.target.value)}
                      placeholder="Paste rough client notes or a meeting snippet to draft stories..."
                      className="min-h-[82px] rounded-xl border border-white/[0.08] bg-black/50 px-3 py-2.5 text-xs text-stone-100 placeholder:text-stone-500"
                    />

                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <span className="text-[11px] text-stone-400">
                        Creates atomic stories + AC
                      </span>
                      <Button
                        type="submit"
                        variant="primary"
                        size="sm"
                        isLoading={generatingAi}
                        disabled={!requirementText.trim()}
                        leftIcon={<Sparkles size={13} />}
                      >
                        Generate Stories
                      </Button>
                    </div>
                  </form>
                )}

                {generatedPreview && (
                  <div className="rounded-xl border border-[#F97316]/35 bg-black/50 p-3 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#FDBA74]">
                        Drafted for {generatedPreview.projectName}:
                      </span>
                      <Link
                        href={`/project/${generatedPreview.projectId}`}
                        className="font-medium text-[#FB923C] hover:underline"
                      >
                        Open →
                      </Link>
                    </div>
                    <ul className="space-y-1 text-stone-300">
                      {generatedPreview.titles.map((title, i) => (
                        <li key={i} className="truncate">
                          • {title}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>

            {/* 2. Needs Attention */}
            <div className="rounded-2xl border border-white/[0.07] bg-[#12100E] shadow-[0_12px_32px_rgba(0,0,0,0.45)] overflow-hidden">
              <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-3.5">
                <h3 className="text-sm font-semibold text-white">Needs Attention</h3>
                <Badge variant={attentionItems.length > 0 ? "warning" : "success"} size="sm">
                  {attentionItems.length > 0 ? `${attentionItems.length} open` : "All clear"}
                </Badge>
              </div>

              {attentionItems.length === 0 ? (
                <div className="px-5 py-6 text-xs text-stone-400 flex items-center gap-2.5">
                  <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
                  <span>No pending client reviews, urgent tasks, or upcoming calls.</span>
                </div>
              ) : (
                <div className="divide-y divide-white/[0.05]">
                  {attentionItems.map((item) => {
                    const Icon =
                      item.kind === "meeting"
                        ? CalendarClock
                        : item.kind === "task"
                        ? ClipboardList
                        : Clock;
                    const iconTone =
                      item.kind === "meeting"
                        ? "bg-sky-500/12 border-sky-400/25 text-sky-300"
                        : item.kind === "task"
                        ? "bg-amber-500/12 border-amber-400/25 text-amber-300"
                        : "bg-[#F97316]/12 border-[#F97316]/25 text-[#FB923C]";

                    return (
                      <Link
                        key={item.id}
                        href={item.href}
                        className="group flex items-center justify-between gap-3 px-5 py-3.5 text-xs transition hover:bg-white/[0.03]"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <div
                            className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg border ${iconTone}`}
                          >
                            <Icon size={13} />
                          </div>
                          <div className="min-w-0">
                            <p className="font-medium text-stone-100 truncate">{item.title}</p>
                            <p className="text-stone-500 truncate mt-0.5">{item.subtitle}</p>
                          </div>
                        </div>
                        <span className="font-medium text-stone-400 group-hover:text-[#FB923C] transition shrink-0">
                          {item.ctaLabel}
                        </span>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </section>
      </main>

      {/* Inline Create Project Modal */}
      <Modal
        isOpen={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        title="Create new project"
        description="Set up a workspace for client epics, user stories, and sign-offs."
      >
        <form onSubmit={handleCreateProject} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="overview-project-name" className="text-xs font-medium text-zinc-200">
              Project name
            </label>
            <input
              id="overview-project-name"
              type="text"
              required
              maxLength={200}
              value={newProjectName}
              onChange={(e) => setNewProjectName(e.target.value)}
              placeholder="e.g. Client Portal v2"
              className="h-10 w-full rounded-xl border border-zinc-800 bg-[#080706] px-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#F97316] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="overview-project-desc" className="text-xs font-medium text-zinc-200">
              Scope summary <span className="text-zinc-400 font-normal">(optional)</span>
            </label>
            <Textarea
              id="overview-project-desc"
              rows={3}
              maxLength={5000}
              value={newProjectDesc}
              onChange={(e) => setNewProjectDesc(e.target.value)}
              placeholder="Brief overview of deliverables or client goals..."
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="ghost"
              size="md"
              onClick={() => setCreateModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="md"
              isLoading={creatingProject}
              disabled={!newProjectName.trim()}
            >
              Create project
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
