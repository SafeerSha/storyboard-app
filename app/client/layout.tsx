import React from "react";
import { getAuthenticatedClient } from "@/lib/client-session";
import { backendFetchJson, isNestBackendEnabled } from "@/lib/backend-server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ClientLayoutClient } from "@/components/layout/ClientLayoutClient";

export default async function ClientRootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (isNestBackendEnabled()) {
    const me = await backendFetchJson<{
      actorType?: string;
      user?: {
        id?: string;
        name?: string | null;
        isPasswordChanged?: boolean;
        projectId?: string | null;
      } | null;
    }>("/api/auth/me");

    if (!me?.user?.id || me.actorType !== "client" || me.user.isPasswordChanged === false) {
      return <>{children}</>;
    }

    const project = await backendFetchJson<{ name?: string | null }>("/api/client/project");
    return (
      <ClientLayoutClient
        clientName={me.user.name || "Client"}
        projectName={project?.name || "Assigned Project"}
      >
        {children}
      </ClientLayoutClient>
    );
  }

  const client = await getAuthenticatedClient({ allowPendingPasswordChange: true });

  // If unauthenticated or password setup pending (e.g. /login or /client/set-password),
  // render children directly without sidebar
  if (!client || !client.is_password_changed) {
    return <>{children}</>;
  }

  // Fetch assigned project name
  const admin = createAdminClient();
  const { data: project } = await admin
    .from("projects")
    .select("name, description")
    .eq("id", client.project_id)
    .maybeSingle();

  const projectName = project?.name || "Assigned Project";

  return (
    <ClientLayoutClient clientName={client.name} projectName={projectName}>
      {children}
    </ClientLayoutClient>
  );
}
