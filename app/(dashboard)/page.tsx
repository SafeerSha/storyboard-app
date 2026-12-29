"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  OverviewWorkspace,
  type OverviewActivityItem,
  type OverviewAttentionItem,
  type OverviewProject,
  type OverviewTotals,
} from "@/components/overview/OverviewWorkspace";

type StoryRow = {
  id: string;
  project_id: string;
  title: string;
  status: string;
  client_review_status: string | null;
  team_review_status: string | null;
  created_at: string;
  updated_at: string | null;
};

type EpicRow = {
  id: string;
  project_id: string;
  name: string;
};

type TaskRow = {
  id: string;
  project_id: string;
  title: string;
  status: string;
  priority: string;
  due_date: string | null;
  updated_at: string | null;
};

type MeetingRow = {
  id: string;
  project_id: string;
  title: string;
  start_at: string;
  status: string;
};

function formatShortMeetingTime(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return "Upcoming";
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function Home() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | undefined>(undefined);
  const [rawProjects, setRawProjects] = useState<
    Array<{
      id: string;
      name: string;
      description: string | null;
      status: string;
      created_at: string;
      updated_at: string | null;
    }>
  >([]);
  const [stories, setStories] = useState<StoryRow[]>([]);
  const [epics, setEpics] = useState<EpicRow[]>([]);
  const [openTasks, setOpenTasks] = useState<TaskRow[]>([]);
  const [upcomingMeetings, setUpcomingMeetings] = useState<MeetingRow[]>([]);
  const [nowMs] = useState(() => Date.now());

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      try {
        const res = await fetch("/api/overview");
        if (!active) return;

        if (res.status === 401 || res.status === 403) {
          router.replace("/login");
          return;
        }
        if (!res.ok) {
          setErrorMessage("Unable to load workspace overview from backend");
          return;
        }
        const overview = await res.json();
        const nowIso = new Date().toISOString();

        setRawProjects(
          (overview?.projects ?? []).map((p: any) => ({
            id: String(p.id),
            name: String(p.name ?? ""),
            description: p.description ?? null,
            status: String(p.status ?? "active"),
            created_at: String(p.createdAt ?? p.created_at ?? nowIso),
            updated_at: (p.updatedAt ?? p.updated_at ?? null) as string | null,
          }))
        );
        setStories(
          (overview?.stories ?? []).map((s: any) => ({
            id: String(s.id),
            project_id: String(s.projectId ?? s.project_id ?? ""),
            title: String(s.title ?? ""),
            status: String(s.status ?? "new"),
            client_review_status: (s.clientReviewStatus ?? s.client_review_status ?? null) as string | null,
            team_review_status: (s.teamReviewStatus ?? s.team_review_status ?? null) as string | null,
            created_at: String(s.createdAt ?? s.created_at ?? nowIso),
            updated_at: (s.updatedAt ?? s.updated_at ?? null) as string | null,
          }))
        );
        setEpics(
          (overview?.epics ?? []).map((e: any) => ({
            id: String(e.id),
            project_id: String(e.projectId ?? e.project_id ?? ""),
            name: String(e.name ?? ""),
          }))
        );
        setOpenTasks(
          (overview?.openTasks ?? []).map((t: any) => ({
            id: String(t.id),
            project_id: String(t.projectId ?? t.project_id ?? ""),
            title: String(t.title ?? ""),
            status: String(t.status ?? "todo"),
            priority: String(t.priority ?? "medium"),
            due_date: (t.dueDate ?? t.due_date ?? null) as string | null,
            updated_at: (t.updatedAt ?? t.updated_at ?? null) as string | null,
          }))
        );
        setUpcomingMeetings(
          (overview?.upcomingMeetings ?? []).map((m: any) => ({
            id: String(m.id),
            project_id: String(m.projectId ?? m.project_id ?? ""),
            title: String(m.title ?? ""),
            start_at: String(m.startAt ?? m.start_at ?? nowIso),
            status: String(m.status ?? "scheduled"),
          }))
        );
      } catch {
        if (active) setErrorMessage("Unable to load workspace overview from backend");
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [router]);

  const { projects, totals, attentionItems, recentActivity } = useMemo(() => {
    const oneWeekAgoMs = nowMs - 7 * 24 * 60 * 60 * 1000;
    const statsMap: Record<
      string,
      {
        total: number;
        approved: number;
        review: number;
        changesRequested: number;
        epics: number;
        lastStoryMs: number;
      }
    > = {};

    const ensure = (pid: string) => {
      if (!statsMap[pid]) {
        statsMap[pid] = { total: 0, approved: 0, review: 0, changesRequested: 0, epics: 0, lastStoryMs: 0 };
      }
      return statsMap[pid];
    };

    let approvedThisWeek = 0;

    for (const s of stories) {
      const bucket = ensure(s.project_id);
      bucket.total += 1;
      const st = (s.status || "").toLowerCase();
      const updatedMs = Date.parse(s.updated_at || s.created_at) || 0;
      if (updatedMs > bucket.lastStoryMs) bucket.lastStoryMs = updatedMs;

      const isApproved =
        st === "approved" || st === "done" || st === "completed" || s.client_review_status === "approved";
      const isChanges = st === "changes_requested" || s.client_review_status === "changes_requested";
      const isInReview =
        !isApproved &&
        (st === "review" || st === "active" || st === "in_development" || isChanges || s.team_review_status === "approved");

      if (isApproved) {
        bucket.approved += 1;
        if (updatedMs >= oneWeekAgoMs) approvedThisWeek += 1;
      } else if (isInReview) {
        bucket.review += 1;
      }
      if (isChanges) bucket.changesRequested += 1;
    }

    const epicsByProject = new Map<string, Array<{ id: string; name: string }>>();
    for (const e of epics) {
      ensure(e.project_id).epics += 1;
      const list = epicsByProject.get(e.project_id);
      if (list) list.push({ id: e.id, name: e.name });
      else epicsByProject.set(e.project_id, [{ id: e.id, name: e.name }]);
    }

    const mappedProjects: OverviewProject[] = rawProjects.map((p) => {
      const st = statsMap[p.id] ?? { total: 0, approved: 0, review: 0, changesRequested: 0, epics: 0, lastStoryMs: 0 };
      const projectUpdatedMs = Date.parse(p.updated_at || p.created_at) || 0;
      const lastActivityMs = Math.max(projectUpdatedMs, st.lastStoryMs);
      return {
        id: p.id,
        name: p.name,
        description: p.description ?? "",
        status: p.status,
        total: st.total,
        approved: st.approved,
        review: st.review,
        changesRequested: st.changesRequested,
        epics: st.epics,
        epicList: epicsByProject.get(p.id) ?? [],
        created_at: p.created_at,
        updated_at: p.updated_at || p.created_at,
      };
    });

    const totalStories = mappedProjects.reduce((acc, p) => acc + p.total, 0);
    const totalApproved = mappedProjects.reduce((acc, p) => acc + p.approved, 0);
    const totalReview = mappedProjects.reduce((acc, p) => acc + p.review, 0);
    const totalChanges = mappedProjects.reduce((acc, p) => acc + p.changesRequested, 0);
    const activeProjects = mappedProjects.filter((p) => p.status !== "archived").length;

    const computedTotals: OverviewTotals = {
      projects: mappedProjects.length,
      activeProjects,
      epics: epics.length,
      stories: totalStories,
      approved: totalApproved,
      review: totalReview,
      changesRequested: totalChanges,
      draft: Math.max(0, totalStories - totalApproved - totalReview),
      addedThisWeek: approvedThisWeek,
    };

    const projectNameById = new Map(mappedProjects.map((p) => [p.id, p.name]));
    const attention: OverviewAttentionItem[] = [];

    for (const m of upcomingMeetings.slice(0, 2)) {
      attention.push({
        id: `meeting-${m.id}`,
        kind: "meeting",
        title: m.title,
        subtitle: `${projectNameById.get(m.project_id) ?? "Project"} · ${formatShortMeetingTime(m.start_at)}`,
        ctaLabel: "Meetings →",
        href: "/meetings",
      });
    }

    const projectsNeedingReview = [...mappedProjects]
      .filter((p) => p.review > 0 || p.changesRequested > 0)
      .sort((a, b) => b.review + b.changesRequested - (a.review + a.changesRequested));

    for (const p of projectsNeedingReview.slice(0, 2)) {
      const pendingCount = p.review + p.changesRequested;
      attention.push({
        id: `review-${p.id}`,
        kind: "review",
        title: `${pendingCount} ${pendingCount === 1 ? "story" : "stories"} awaiting review`,
        subtitle: `${p.name} · ${p.changesRequested > 0 ? `${p.changesRequested} changes requested` : "Ready for sign-off"}`,
        ctaLabel: "Review →",
        href: `/project/${p.id}`,
      });
    }

    const priorityRank: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3 };
    for (const t of [...openTasks].sort((a, b) => (priorityRank[a.priority] ?? 4) - (priorityRank[b.priority] ?? 4)).slice(0, 2)) {
      attention.push({
        id: `task-${t.id}`,
        kind: "task",
        title: t.title,
        subtitle: `${projectNameById.get(t.project_id) ?? "Workspace"} · ${t.priority} priority`,
        ctaLabel: "Tasks →",
        href: "/tasks",
      });
    }

    const activity: OverviewActivityItem[] = [...stories]
      .sort((a, b) => Date.parse(b.updated_at || b.created_at) - Date.parse(a.updated_at || a.created_at))
      .slice(0, 4)
      .map((s) => ({
        id: s.id,
        title: s.title,
        status: s.status,
        projectId: s.project_id,
        projectName: projectNameById.get(s.project_id) ?? "Project",
        updatedAt: s.updated_at || s.created_at,
      }));

    return {
      projects: mappedProjects,
      totals: computedTotals,
      attentionItems: attention.slice(0, 4),
      recentActivity: activity,
    };
  }, [rawProjects, stories, epics, openTasks, upcomingMeetings, nowMs]);

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-[1720px] px-4 py-6 sm:px-6 lg:px-8 space-y-5 animate-pulse">
        <div className="h-12 w-64 rounded-xl bg-[#12100E] border border-white/[0.06]" />
        <div className="h-28 rounded-2xl bg-[#12100E] border border-white/[0.06]" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 space-y-5">
            <div className="h-80 rounded-2xl bg-[#12100E] border border-white/[0.06]" />
            <div className="h-40 rounded-2xl bg-[#12100E] border border-white/[0.06]" />
          </div>
          <div className="lg:col-span-5 space-y-5">
            <div className="h-56 rounded-2xl bg-[#12100E] border border-white/[0.06]" />
            <div className="h-64 rounded-2xl bg-[#12100E] border border-white/[0.06]" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <OverviewWorkspace
      projects={projects}
      totals={totals}
      attentionItems={attentionItems}
      recentActivity={recentActivity}
      serverNowMs={nowMs}
      errorMessage={errorMessage}
    />
  );
}
