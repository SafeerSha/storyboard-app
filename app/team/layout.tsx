import React from "react";
import { backendFetchJson } from "@/lib/backend-server";
import { TeamLayoutClient } from "@/components/layout/TeamLayoutClient";

export default async function TeamRootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const me = await backendFetchJson<{
    actorType?: string;
    user?: { id?: string; name?: string | null } | null;
  }>("/api/auth/me");

  // If no team session (e.g. /login), render children directly without sidebar
  if (!me?.user?.id || me.actorType !== "team_user") {
    return <>{children}</>;
  }

  const assignedRaw = await backendFetchJson<any>("/api/team/projects");
  const assignedProjects = (
    Array.isArray(assignedRaw) ? assignedRaw : (assignedRaw?.projects ?? [])
  ).map((p: any) => ({
    id: p.id,
    name: p.name,
    description: p.description ?? null,
  }));
  const defaultProjectName = assignedProjects[0]?.name || "Assigned Project";

  return (
    <TeamLayoutClient
      userName={me.user.name || "Team Member"}
      projectName={defaultProjectName}
      assignedProjects={assignedProjects}
    >
      {children}
    </TeamLayoutClient>
  );
}
