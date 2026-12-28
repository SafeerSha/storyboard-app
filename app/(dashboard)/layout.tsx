import { FreelancerLayout } from "@/components/layout/FreelancerLayout";
import { backendFetchJson } from "@/lib/backend-server";
import { headers } from "next/headers";

export const dynamic = "force-dynamic";

export default async function DashboardRootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  let initialUser: { id: string; name: string; email: string; role: string } | null = null;

  // 1. Fast path: check if identity headers were attached by middleware
  const headerList = await headers();
  const headerUserId = headerList.get("x-user-id");

  if (headerUserId) {
    const rawName = headerList.get("x-user-name");
    const name = rawName ? decodeURIComponent(rawName) : "Freelancer";
    const email = headerList.get("x-user-email") || "";
    const role = headerList.get("x-user-role") || "freelancer";

    initialUser = {
      id: headerUserId,
      name,
      email,
      role,
    };
  } else {
    const me = await backendFetchJson<{
      actorType?: string;
      user?: {
        id?: string;
        name?: string | null;
        email?: string | null;
        username?: string | null;
        role?: string | null;
      } | null;
    }>("/api/auth/me");

    if (me?.user?.id) {
      initialUser = {
        id: me.user.id,
        name: me.user.name || me.user.email?.split("@")[0] || "Freelancer",
        email: me.user.email || me.user.username || "",
        role:
          me.actorType === "team_user"
            ? "collaborator"
            : me.user.role || me.actorType || "freelancer",
      };
    }
  }

  return <FreelancerLayout initialUser={initialUser}>{children}</FreelancerLayout>;
}

