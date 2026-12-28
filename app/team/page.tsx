import { redirect } from "next/navigation";
import { backendFetchJson } from "@/lib/backend-server";
import { TeamWorkspace } from "@/components/TeamWorkspace";
import type { Story, Epic, ProjectNote } from "@/lib/types";

export default async function TeamDashboardPage({
  searchParams,
}: {
  searchParams?: Promise<{ projectId?: string; storyId?: string; tab?: string }>;
}) {
  const resolvedParams = searchParams ? await searchParams : {};
  const requestedProjectId = typeof resolvedParams.projectId === "string" ? resolvedParams.projectId : undefined;
  const initialTargetStoryId = typeof resolvedParams.storyId === "string" ? resolvedParams.storyId : undefined;
  const rawTab = typeof resolvedParams.tab === "string" ? resolvedParams.tab : undefined;
  const initialTab =
    rawTab && ["hierarchy", "notes", "meetings", "remuneration"].includes(rawTab)
      ? (rawTab as "hierarchy" | "notes" | "meetings" | "remuneration")
      : undefined;

  // Always use NestJS backend
  if (true) {
    const me = await backendFetchJson<{
      actorType?: string;
      user?: {
        id: string;
        name: string;
        username?: string;
        role?: string;
        projectId?: string | null;
        status?: string;
      } | null;
    }>("/api/auth/me");
    if (!me?.user?.id || me.actorType !== "team_user") redirect("/login");

    const nestTeamUser = {
      id: me.user.id,
      name: me.user.name,
      username: me.user.username || "",
      role: (me.user.role || "member") as any,
      project_id: me.user.projectId || "",
      status: (me.user.status || "active") as any,
    };

    const assignedRaw = await backendFetchJson<any>("/api/team/projects");
    const assignedProjects = (
      Array.isArray(assignedRaw) ? assignedRaw : (assignedRaw?.projects ?? [])
    ).map((p: any) => ({
      id: p.id,
      name: p.name,
      description: p.description ?? null,
    }));

    if (assignedProjects.length === 0) {
      return (
        <main className="mx-auto max-w-4xl p-6 sm:p-12 text-center">
          <div className="rounded-2xl border border-line bg-white p-8 shadow-soft">
            <h2 className="text-xl font-bold text-neutral-900">No Projects Assigned</h2>
            <p className="mt-2 text-sm text-neutral-500">
              You do not currently have any projects mapped to your account.
              Please contact your workspace administrator to assign you to a project.
            </p>
          </div>
        </main>
      );
    }

    let activeProjectId = assignedProjects[0].id;
    if (requestedProjectId && assignedProjects.some((p: any) => p.id === requestedProjectId)) {
      activeProjectId = requestedProjectId;
    } else if (nestTeamUser.project_id && assignedProjects.some((p: any) => p.id === nestTeamUser.project_id)) {
      activeProjectId = nestTeamUser.project_id;
    }

    const [projRes, epicsRes, storiesRes, notesRes] = await Promise.all([
      backendFetchJson<any>(`/api/projects/${activeProjectId}`),
      backendFetchJson<any>(`/api/epics?projectId=${activeProjectId}`),
      backendFetchJson<any>(`/api/stories?projectId=${activeProjectId}`),
      backendFetchJson<any>(`/api/projects/${activeProjectId}/notes`),
    ]);

    const activeProject = projRes?.project ?? projRes;
    if (!activeProject?.id) {
      return (
        <main className="mx-auto max-w-4xl p-6 sm:p-12 text-center">
          <div className="rounded-2xl border border-line bg-white p-8 shadow-soft">
            <h2 className="text-xl font-bold text-neutral-900">Project Not Found</h2>
            <p className="mt-2 text-sm text-neutral-500">
              The project assigned to your account could not be found or has been removed.
            </p>
          </div>
        </main>
      );
    }

    const epicsRaw = Array.isArray(epicsRes) ? epicsRes : (epicsRes?.epics ?? []);
    const storiesRaw = Array.isArray(storiesRes) ? storiesRes : (storiesRes?.stories ?? []);
    const notesRaw = Array.isArray(notesRes) ? notesRes : (notesRes?.notes ?? []);

    const initialEpics = epicsRaw.map((e: any) => ({
      ...e,
      project_id: e.projectId ?? e.project_id,
      sort_order: e.sortOrder ?? e.sort_order ?? 0,
      created_at: e.createdAt ?? e.created_at,
      updated_at: e.updatedAt ?? e.updated_at,
    })) as Epic[];

    const initialStories = storiesRaw.map((s: any) => ({
      ...s,
      project_id: s.projectId ?? s.project_id,
      epic_id: s.epicId ?? s.epic_id ?? null,
      story_type: s.storyType ?? s.story_type ?? "feature",
      acceptance_criteria: Array.isArray(s.acceptanceCriteria ?? s.acceptance_criteria)
        ? (s.acceptanceCriteria ?? s.acceptance_criteria)
        : [],
      assumptions: Array.isArray(s.assumptions) ? s.assumptions : [],
      clarifications: Array.isArray(s.clarifications) ? s.clarifications : [],
      team_review_status: s.teamReviewStatus ?? s.team_review_status,
      client_review_status: s.clientReviewStatus ?? s.client_review_status,
      created_at: s.createdAt ?? s.created_at,
      updated_at: s.updatedAt ?? s.updated_at,
      reviewer_ids: Array.isArray(s.reviewer_ids) ? s.reviewer_ids : [],
      reviewers: Array.isArray(s.reviewers) ? s.reviewers : [],
    })) as Story[];

    const initialNotes = notesRaw.map((n: any) => ({
      ...n,
      project_id: n.projectId ?? n.project_id,
      epic_id: n.epicId ?? n.epic_id ?? null,
      created_by_name: n.createdByName ?? n.created_by_name ?? null,
      created_at: n.createdAt ?? n.created_at,
      updated_at: n.updatedAt ?? n.updated_at,
    })) as ProjectNote[];

    return (
      <TeamWorkspace
        teamUser={nestTeamUser}
        project={{ id: activeProject.id, name: activeProject.name, description: activeProject.description ?? null }}
        assignedProjects={assignedProjects}
        initialStories={initialStories}
        initialEpics={initialEpics}
        initialNotes={initialNotes}
        initialTargetStoryId={initialTargetStoryId}
        initialTab={initialTab}
      />
    );
  }
}
