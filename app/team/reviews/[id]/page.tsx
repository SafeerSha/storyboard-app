import { redirect } from "next/navigation";
import { backendFetchJson } from "@/lib/backend-server";
import { ReviewClient } from "./ReviewClient";
import type { Story, Epic } from "@/lib/types";

export default async function StoryReviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: storyId } = await params;

  const me = await backendFetchJson<{
    actorType?: string;
    user?: { id: string; name: string; username?: string; role?: string; projectId?: string | null; status?: string } | null;
  }>("/api/auth/me");
  if (!me?.user?.id || me.actorType !== "team_user") {
    redirect("/login");
  }
  const nestTeamUser = {
    id: me.user.id,
    name: me.user.name,
    username: me.user.username || "",
    role: (me.user.role || "member") as any,
    project_id: me.user.projectId || "",
    status: (me.user.status || "active") as any,
  };

  const storyRes = await backendFetchJson<any>(`/api/stories/${storyId}`);
  const s = storyRes?.story ?? storyRes;
  if (!s?.id) {
    return (
      <main className="min-h-screen bg-[#080706] p-6 sm:p-12 flex justify-center items-start">
        <div className="w-full max-w-2xl mt-20 rounded-2xl border border-zinc-800 bg-[#12100E] p-8 text-center shadow-2xl">
          <h2 className="text-xl font-bold text-[#F4F4F5]">Story Not Found</h2>
          <p className="mt-2 text-sm text-[#A1A1AA]">
            The story you are trying to review could not be found or you do not have access.
          </p>
        </div>
      </main>
    );
  }

  const projectId = s.projectId ?? s.project_id;
  const epicsRes = projectId ? await backendFetchJson<any>(`/api/epics?projectId=${projectId}`) : [];
  const epicsList = (Array.isArray(epicsRes) ? epicsRes : (epicsRes?.epics ?? [])).map((e: any) => ({
    ...e,
    project_id: e.projectId ?? e.project_id,
    sort_order: e.sortOrder ?? e.sort_order ?? 0,
    created_at: e.createdAt ?? e.created_at,
    updated_at: e.updatedAt ?? e.updated_at,
  })) as Epic[];

  const initialStory: Story = {
    ...s,
    project_id: projectId,
    epic_id: s.epicId ?? s.epic_id ?? null,
    acceptance_criteria: Array.isArray(s.acceptanceCriteria ?? s.acceptance_criteria)
      ? (s.acceptanceCriteria ?? s.acceptance_criteria)
      : [],
    assumptions: Array.isArray(s.assumptions) ? s.assumptions : [],
    clarifications: Array.isArray(s.clarifications) ? s.clarifications : [],
    team_review_status: s.teamReviewStatus ?? s.team_review_status,
    client_review_status: s.clientReviewStatus ?? s.client_review_status,
    created_by_id: s.createdById ?? s.created_by_id ?? null,
    created_at: s.createdAt ?? s.created_at,
    updated_at: s.updatedAt ?? s.updated_at,
    reviewer_ids: Array.isArray(s.reviewer_ids) ? s.reviewer_ids : [],
    reviewers: Array.isArray(s.reviewers) ? s.reviewers : [],
  };

  const isReviewer =
    Boolean(initialStory.created_by_id && initialStory.created_by_id === nestTeamUser.id) ||
    nestTeamUser.role === "Super Admin" ||
    nestTeamUser.role === "Project Creator" ||
    (initialStory.reviewer_ids || []).includes(nestTeamUser.id);

  return (
    <ReviewClient
      initialStory={initialStory}
      epics={epicsList}
      teamUser={nestTeamUser}
      isReviewer={isReviewer}
    />
  );
}
