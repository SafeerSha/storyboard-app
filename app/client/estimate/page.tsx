import React from "react";
import { redirect } from "next/navigation";
import { backendFetchJson } from "@/lib/backend-server";
import { ClientEstimateView } from "./ClientEstimateView";

export const dynamic = "force-dynamic";

export default async function ClientEstimatePage() {
  const me = await backendFetchJson<{
    actorType?: string;
    user?: { id?: string; name?: string | null; isPasswordChanged?: boolean } | null;
  }>("/api/auth/me");
  if (!me?.user?.id || me.actorType !== "client") redirect("/login");
  if (me.user.isPasswordChanged === false) redirect("/client/set-password");

  return <ClientEstimateView clientName={me.user.name || "Client"} />;
}
