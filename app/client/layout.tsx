import React from "react";
import { backendFetchJson } from "@/lib/backend-server";
import { ClientLayoutClient } from "@/components/layout/ClientLayoutClient";

export default async function ClientRootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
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
