import { redirect } from "next/navigation";
import { backendFetchJson } from "@/lib/backend-server";
import { ProjectsClient, ProjectWithStats } from "./ProjectsClient";

export const metadata = {
  title: "My Assigned Projects | Team Portal",
  description: "Browse all projects assigned to your team account.",
};

export default async function TeamProjectsPage() {
  const me = await backendFetchJson<{
    actorType?: string;
    user?: { id?: string; name?: string } | null;
  }>("/api/auth/me");
  if (!me?.user?.id || me.actorType !== "team_user") {
    redirect("/login");
  }

  const assignedRaw = await backendFetchJson<any>("/api/team/projects");
  const projectsList = Array.isArray(assignedRaw)
    ? assignedRaw
    : (assignedRaw?.projects ?? []);

  const enrichedProjects: ProjectWithStats[] = projectsList.map((p: any) => ({
    ...p,
    totalStories: p.totalStories ?? p.total ?? 0,
    approvedStories: p.approvedStories ?? p.approved ?? 0,
    epicsCount: p.epicsCount ?? 0,
    pendingReviewCount: p.pendingReviewCount ?? 0,
  }));

  return (
    <ProjectsClient
      projects={enrichedProjects}
      userName={me.user.name || "Team Member"}
    />
  );
}
