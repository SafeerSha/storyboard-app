import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  backendFetchJson,
  getForwardedCookieHeader,
  isNestBackendEnabled,
} from "@/lib/backend-server";
import {
  OverviewWorkspace,
  type OverviewActivityItem,
  type OverviewAttentionItem,
  type OverviewProject,
  type OverviewTotals,
} from "@/components/overview/OverviewWorkspace";

export const dynamic = "force-dynamic";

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

export default async function Home() {
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const oneWeekAgoMs = nowMs - 7 * 24 * 60 * 60 * 1000;

  let rawProjects: Array<{
    id: string;
    name: string;
    description: string | null;
    status: string;
    created_at: string;
    updated_at: string | null;
  }> = [];
  let stories: StoryRow[] = [];
  let epics: EpicRow[] = [];
  let openTasks: TaskRow[] = [];
  let upcomingMeetings: MeetingRow[] = [];
  let projectsError: string | undefined;

  if (isNestBackendEnabled()) {
    const cookieHeader = await getForwardedCookieHeader();
    const me = await backendFetchJson<{ user?: { id?: string } }>(
      "/api/auth/me",
      cookieHeader,
    );
    if (!me?.user?.id) {
      redirect("/login");
    }

    const nestProjectsRes = await backendFetchJson<
      Array<Record<string, any>> | { projects?: Array<Record<string, any>> }
    >("/api/projects", cookieHeader);
    if (!nestProjectsRes) {
      projectsError = "Unable to load projects from backend";
    }
    const nestProjects = Array.isArray(nestProjectsRes)
      ? nestProjectsRes
      : (nestProjectsRes?.projects ?? []);

    rawProjects = nestProjects.map((p) => ({
      id: String(p.id),
      name: String(p.name ?? ""),
      description: p.description ?? null,
      status: String(p.status ?? "active"),
      created_at: String(p.createdAt ?? p.created_at ?? nowIso),
      updated_at: (p.updatedAt ?? p.updated_at ?? null) as string | null,
    }));

    const nestProjectIds = rawProjects.map((p) => p.id);
    if (nestProjectIds.length > 0) {
      const [storiesPerProj, epicsPerProj, tasksRes, meetingsRes] =
        await Promise.all([
          Promise.all(
            nestProjectIds.map((pid) =>
              backendFetchJson<
                Array<Record<string, any>> | { stories?: Array<Record<string, any>> }
              >(
                `/api/stories?projectId=${encodeURIComponent(pid)}`,
                cookieHeader,
              ),
            ),
          ),
          Promise.all(
            nestProjectIds.map((pid) =>
              backendFetchJson<
                Array<Record<string, any>> | { epics?: Array<Record<string, any>> }
              >(
                `/api/epics?projectId=${encodeURIComponent(pid)}`,
                cookieHeader,
              ),
            ),
          ),
          backendFetchJson<
            Array<Record<string, any>> | { tasks?: Array<Record<string, any>> }
          >("/api/tasks", cookieHeader),
          backendFetchJson<
            Array<Record<string, any>> | { meetings?: Array<Record<string, any>> }
          >("/api/meetings", cookieHeader),
        ]);

      stories = storiesPerProj
        .flatMap((res) => (Array.isArray(res) ? res : (res?.stories ?? [])))
        .map((s) => ({
          id: String(s.id),
          project_id: String(s.projectId ?? s.project_id ?? ""),
          title: String(s.title ?? ""),
          status: String(s.status ?? "draft"),
          client_review_status: (s.clientReviewStatus ??
            s.client_review_status ??
            null) as string | null,
          team_review_status: (s.teamReviewStatus ??
            s.team_review_status ??
            null) as string | null,
          created_at: String(s.createdAt ?? s.created_at ?? nowIso),
          updated_at: (s.updatedAt ?? s.updated_at ?? null) as string | null,
        }));

      epics = epicsPerProj
        .flatMap((res) => (Array.isArray(res) ? res : (res?.epics ?? [])))
        .map((e) => ({
          id: String(e.id),
          project_id: String(e.projectId ?? e.project_id ?? ""),
          name: String(e.name ?? ""),
        }));

      const nestTasks = Array.isArray(tasksRes)
        ? tasksRes
        : (tasksRes?.tasks ?? []);
      const nestMeetings = Array.isArray(meetingsRes)
        ? meetingsRes
        : (meetingsRes?.meetings ?? []);

      const projectIdSet = new Set(nestProjectIds);
      openTasks = nestTasks
        .filter(
          (t) =>
            projectIdSet.has(String(t.projectId ?? t.project_id ?? "")) &&
            t.status !== "done",
        )
        .slice(0, 10)
        .map((t) => ({
          id: String(t.id),
          project_id: String(t.projectId ?? t.project_id ?? ""),
          title: String(t.title ?? ""),
          status: String(t.status ?? "todo"),
          priority: String(t.priority ?? "medium"),
          due_date: (t.dueDate ?? t.due_date ?? null) as string | null,
          updated_at: (t.updatedAt ?? t.updated_at ?? null) as string | null,
        }));

      upcomingMeetings = nestMeetings
        .filter((m) => {
          const pid = String(m.projectId ?? m.project_id ?? "");
          const startAt = String(m.startAt ?? m.start_at ?? "");
          return (
            projectIdSet.has(pid) &&
            m.status === "scheduled" &&
            startAt >= nowIso
          );
        })
        .slice(0, 5)
        .map((m) => ({
          id: String(m.id),
          project_id: String(m.projectId ?? m.project_id ?? ""),
          title: String(m.title ?? ""),
          start_at: String(m.startAt ?? m.start_at ?? nowIso),
          status: String(m.status ?? "scheduled"),
        }));
    }
  } else {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      redirect("/login");
    }

    // 1. Fetch authenticated owner's projects
    const { data: projectsData, error } = await supabase
      .from("projects")
      .select("id,name,description,status,created_at,updated_at")
      .eq("owner_id", user.id)
      .order("updated_at", { ascending: false })
      .order("created_at", { ascending: false });

    projectsError = error?.message;
    rawProjects = projectsData ?? [];
    const sbProjectIds = rawProjects.map((p) => p.id);

    // 2. Fetch project-scoped stories, epics, open tasks, and upcoming meetings in parallel.
    // Admin client is used for tasks/meetings only after projectIds are verified as owned by user.id.
    const adminDb = sbProjectIds.length > 0 ? createAdminClient() : null;

    const [storiesRes, epicsRes, tasksRes, meetingsRes] = await Promise.all([
      sbProjectIds.length > 0
        ? supabase
            .from("stories")
            .select(
              "id,project_id,title,status,client_review_status,team_review_status,created_at,updated_at",
            )
            .in("project_id", sbProjectIds)
        : Promise.resolve({ data: [] as StoryRow[] }),
      sbProjectIds.length > 0
        ? supabase
            .from("epics")
            .select("id,project_id,name")
            .in("project_id", sbProjectIds)
            .order("created_at", { ascending: true })
        : Promise.resolve({ data: [] as EpicRow[] }),
      adminDb
        ? adminDb
            .from("tasks")
            .select("id,project_id,title,status,priority,due_date,updated_at")
            .in("project_id", sbProjectIds)
            .neq("status", "done")
            .order("updated_at", { ascending: false })
            .limit(10)
        : Promise.resolve({ data: [] as TaskRow[] }),
      adminDb
        ? adminDb
            .from("project_meetings")
            .select("id,project_id,title,start_at,status")
            .in("project_id", sbProjectIds)
            .eq("status", "scheduled")
            .gte("start_at", nowIso)
            .order("start_at", { ascending: true })
            .limit(5)
        : Promise.resolve({ data: [] as MeetingRow[] }),
    ]);

    stories = (storiesRes.data ?? []) as StoryRow[];
    epics = (epicsRes.data ?? []) as EpicRow[];
    openTasks = (tasksRes.data ?? []) as TaskRow[];
    upcomingMeetings = (meetingsRes.data ?? []) as MeetingRow[];
  }

  const projectIds = rawProjects.map((p) => p.id);
  const projectNameById = new Map(rawProjects.map((p) => [p.id, p.name]));

  // 3. Aggregate per-project counts & epic lists
  const counts: Record<
    string,
    {
      total: number;
      approved: number;
      review: number;
      changesRequested: number;
      epics: number;
      epicList: { id: string; name: string }[];
    }
  > = {};

  let addedThisWeek = 0;
  for (const s of stories) {
    const c = counts[s.project_id] ?? {
      total: 0,
      approved: 0,
      review: 0,
      changesRequested: 0,
      epics: 0,
      epicList: [],
    };
    const normalizedStatus = (s.status || "").toLowerCase();
    const isApproved =
      normalizedStatus === "approved" ||
      normalizedStatus === "done" ||
      normalizedStatus === "completed" ||
      s.client_review_status === "approved";
    const isChangesRequested = !isApproved && normalizedStatus === "changes_requested";
    const isInReviewOrActive =
      !isApproved &&
      !isChangesRequested &&
      (normalizedStatus === "review" ||
        normalizedStatus === "active" ||
        normalizedStatus === "in_development" ||
        s.team_review_status === "approved");

    c.total += 1;
    if (isApproved) c.approved += 1;
    else if (isChangesRequested) c.changesRequested += 1;
    else if (isInReviewOrActive) c.review += 1;
    counts[s.project_id] = c;

    const createdMs = Date.parse(s.created_at);
    if (!Number.isNaN(createdMs) && createdMs >= oneWeekAgoMs) {
      addedThisWeek += 1;
    }
  }

  for (const e of epics) {
    const c = counts[e.project_id] ?? {
      total: 0,
      approved: 0,
      review: 0,
      changesRequested: 0,
      epics: 0,
      epicList: [],
    };
    c.epics += 1;
    c.epicList.push({ id: e.id, name: e.name });
    counts[e.project_id] = c;
  }

  const projects: OverviewProject[] = rawProjects
    .map((p) => {
      const stats = counts[p.id] ?? {
        total: 0,
        approved: 0,
        review: 0,
        changesRequested: 0,
        epics: 0,
        epicList: [],
      };
      return {
        id: p.id,
        name: p.name,
        description: p.description ?? "",
        status: p.status ?? "active",
        created_at: p.created_at,
        updated_at: p.updated_at ?? p.created_at,
        ...stats,
      };
    })
    .sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));

  const totalStories = projects.reduce((sum, p) => sum + p.total, 0);
  const totalApproved = projects.reduce((sum, p) => sum + p.approved, 0);
  const totalReview = projects.reduce((sum, p) => sum + p.review, 0);
  const totalChangesRequested = projects.reduce((sum, p) => sum + p.changesRequested, 0);

  const totals: OverviewTotals = {
    projects: projects.length,
    activeProjects: projects.filter(
      (p) => p.status !== "completed" && p.status !== "archived"
    ).length,
    epics: projects.reduce((sum, p) => sum + p.epics, 0),
    stories: totalStories,
    approved: totalApproved,
    review: totalReview,
    changesRequested: totalChangesRequested,
    draft: Math.max(0, totalStories - totalApproved - totalReview - totalChangesRequested),
    addedThisWeek,
  };

  // 4. Build "Needs Attention" items
  const attentionItems: OverviewAttentionItem[] = [];

  for (const m of upcomingMeetings.slice(0, 2)) {
    const projectName = projectNameById.get(m.project_id) ?? "Project";
    attentionItems.push({
      id: `meeting-${m.id}`,
      kind: "meeting",
      title: m.title,
      subtitle: `${projectName} · ${formatShortMeetingTime(m.start_at)}`,
      ctaLabel: "Meetings →",
      href: "/meetings",
    });
  }

  const projectsNeedingReview = [...projects]
    .filter((p) => p.review > 0 || p.changesRequested > 0)
    .sort((a, b) => b.review + b.changesRequested - (a.review + a.changesRequested));

  for (const p of projectsNeedingReview.slice(0, 2)) {
    const pendingCount = p.review + p.changesRequested;
    attentionItems.push({
      id: `review-${p.id}`,
      kind: "review",
      title: `${pendingCount} ${pendingCount === 1 ? "story" : "stories"} awaiting review`,
      subtitle: `${p.name} · ${p.changesRequested > 0 ? `${p.changesRequested} changes requested` : "Ready for sign-off"}`,
      ctaLabel: "Review →",
      href: `/project/${p.id}`,
    });
  }

  const priorityRank: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3 };
  const sortedTasks = [...openTasks].sort(
    (a, b) => (priorityRank[a.priority] ?? 4) - (priorityRank[b.priority] ?? 4)
  );

  for (const t of sortedTasks.slice(0, 2)) {
    const projectName = projectNameById.get(t.project_id) ?? "Workspace";
    attentionItems.push({
      id: `task-${t.id}`,
      kind: "task",
      title: t.title,
      subtitle: `${projectName} · ${t.priority} priority`,
      ctaLabel: "Tasks →",
      href: "/tasks",
    });
  }

  // 5. Build Recent Activity (latest 4 updated stories)
  const recentActivity: OverviewActivityItem[] = [...stories]
    .sort(
      (a, b) =>
        Date.parse(b.updated_at || b.created_at) - Date.parse(a.updated_at || a.created_at)
    )
    .slice(0, 4)
    .map((s) => ({
      id: s.id,
      title: s.title,
      status: s.status,
      projectId: s.project_id,
      projectName: projectNameById.get(s.project_id) ?? "Project",
      updatedAt: s.updated_at || s.created_at,
    }));

  return (
    <OverviewWorkspace
      projects={projects}
      totals={totals}
      attentionItems={attentionItems.slice(0, 4)}
      recentActivity={recentActivity}
      serverNowMs={nowMs}
      errorMessage={projectsError}
    />
  );
}
