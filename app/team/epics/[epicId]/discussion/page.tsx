import { redirect } from "next/navigation";
import Link from "next/link";
import { getAuthenticatedTeamUser } from "@/lib/team-session";
import { backendFetchJson, isNestBackendEnabled } from "@/lib/backend-server";
import { createAdminClient } from "@/lib/supabase/admin";
import { EpicFeedbackThread } from "@/components/epics/EpicFeedbackThread";
import { ArrowLeft } from "lucide-react";

export default async function TeamEpicDiscussionPage({
  params,
}: {
  params: Promise<{ epicId: string }>;
}) {
  const { epicId } = await params;
  let viewerId = "";
  let epic: { id: string; project_id: string; name: string; description?: string | null } | null = null;
  let project: { name?: string | null } | null = null;

  if (isNestBackendEnabled()) {
    const me = await backendFetchJson<{
      actorType?: string;
      user?: { id: string } | null;
    }>("/api/auth/me");
    if (!me?.user?.id || me.actorType !== "team_user") {
      redirect("/login");
    }
    viewerId = me.user.id;

    const assignedRaw = await backendFetchJson<any>("/api/team/projects");
    const projects = Array.isArray(assignedRaw) ? assignedRaw : (assignedRaw?.projects ?? []);
    for (const p of projects) {
      const epicsRes = await backendFetchJson<any>(`/api/epics?projectId=${p.id}`);
      const list = Array.isArray(epicsRes) ? epicsRes : (epicsRes?.epics ?? []);
      const found = list.find((e: any) => e.id === epicId);
      if (found) {
        epic = {
          id: found.id,
          project_id: found.projectId ?? found.project_id ?? p.id,
          name: found.name,
          description: found.description ?? null,
        };
        project = { name: p.name };
        break;
      }
    }
  } else {
    const teamUser = await getAuthenticatedTeamUser();
    if (!teamUser) {
      redirect("/login");
    }
    viewerId = teamUser.id;

    const admin = createAdminClient();
    const { data: epicData } = await admin
      .from("epics")
      .select("id, project_id, name, description")
      .eq("id", epicId)
      .maybeSingle();

    if (epicData) {
      epic = epicData;
      const { data: projectData } = await admin
        .from("projects")
        .select("name")
        .eq("id", epicData.project_id)
        .maybeSingle();
      project = projectData;
    }
  }

  if (!epic) {
    return (
      <main className="mx-auto max-w-4xl p-6 sm:p-12 text-center">
        <div className="rounded-2xl border border-zinc-200 bg-white p-8 shadow-sm">
          <h2 className="text-xl font-bold text-slate-900">Epic Not Found</h2>
          <p className="mt-2 text-sm text-slate-500">
            The epic you are looking for could not be found or has been removed.
          </p>
          <div className="mt-6">
            <Link
              href="/team"
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 transition"
            >
              <ArrowLeft size={16} />
              <span>Back to Workspace</span>
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-4xl p-4 sm:p-8">
      {/* Navigation */}
      <div className="mb-6">
        <Link
          href={`/team?projectId=${epic.project_id}`}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-900 transition"
        >
          <ArrowLeft size={16} />
          <span>Back to Project</span>
        </Link>
      </div>

      {/* Header */}
      <div className="mb-8 rounded-2xl border border-[#F97316]/25 bg-[#12100E] p-6 shadow-sm">
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#FB923C]">
            <span>{project?.name || "Project"}</span>
            <span className="text-[#F97316]/40">/</span>
            <span>Epic Discussion</span>
          </div>
          <h1 className="text-2xl font-bold text-[#F4F4F5]">{epic.name}</h1>
          {epic.description && (
            <p className="text-sm text-[#A1A1AA] mt-1">{epic.description}</p>
          )}
        </div>
      </div>

      {/* Discussion Thread */}
      <div className="rounded-2xl border border-zinc-800 bg-[#12100E] p-6 shadow-sm">
        <h2 className="text-lg font-bold text-[#F4F4F5] mb-6">Discussion</h2>
        <EpicFeedbackThread
          epicId={epic.id}
          sectionType="general"
          viewerId={viewerId}
          viewerType="team_user"
        />
      </div>
    </main>
  );
}
