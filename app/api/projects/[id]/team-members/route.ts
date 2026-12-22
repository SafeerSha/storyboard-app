import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthenticatedTeamUser } from "@/lib/team-session";
import { isTeamUserProjectMember, syncFreelancerToTeam } from "@/lib/story-reviewer-auth";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();
const addMemberSchema = z.object({
  teamUserId: z.string().uuid(),
});

async function authorizeProjectAdmin(projectId: string) {
  if (!uuidSchema.safeParse(projectId).success) {
    return { ok: false as const, status: 400, error: "Invalid project ID." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false as const, status: 401, error: "Unauthorized." };
  }

  const admin = createAdminClient();
  const { data: profile } = await admin
    .from("freelancer_profiles")
    .select("role, status")
    .eq("id", user.id)
    .maybeSingle();

  if (profile?.status === "disabled") {
    return { ok: false as const, status: 403, error: "Account disabled." };
  }

  const isSuperAdmin = profile?.role === "super_admin";
  if (isSuperAdmin) {
    const { data: project } = await admin
      .from("projects")
      .select("id")
      .eq("id", projectId)
      .maybeSingle();
    if (!project) {
      return { ok: false as const, status: 404, error: "Project not found." };
    }
    return { ok: true as const, admin, userId: user.id, isSuperAdmin: true };
  }

  const { data: project } = await admin
    .from("projects")
    .select("id")
    .eq("id", projectId)
    .eq("owner_id", user.id)
    .maybeSingle();

  if (!project) {
    return { ok: false as const, status: 403, error: "Unauthorized or project access denied." };
  }

  return { ok: true as const, admin, userId: user.id, isSuperAdmin: false };
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: projectId } = await params;
  if (!projectId) {
    return NextResponse.json({ error: "Project ID is required." }, { status: 400 });
  }

  const url = new URL(req.url);
  const forReviewers = url.searchParams.get("forReviewers") === "true";

  const admin = createAdminClient();
  let isAuthorized = false;

  // 1. Team User authorization
  const teamUser = await getAuthenticatedTeamUser();
  if (teamUser) {
    const isMember = await isTeamUserProjectMember(teamUser.id, projectId);
    if (isMember || teamUser.project_id === projectId) {
      isAuthorized = true;
    }
  }

  // 2. Freelancer / Super Admin authorization
  if (!isAuthorized) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      const { data: profile } = await admin
        .from("freelancer_profiles")
        .select("role")
        .eq("id", user.id)
        .maybeSingle();

      if (profile?.role === "super_admin") {
        isAuthorized = true;
      } else {
        const { data: project } = await admin
          .from("projects")
          .select("id")
          .eq("id", projectId)
          .eq("owner_id", user.id)
          .maybeSingle();

        if (project) isAuthorized = true;
      }
    }
  }

  if (!isAuthorized) {
    return NextResponse.json({ error: "Unauthorized or access denied." }, { status: 403 });
  }

  const memberMap = new Map<string, { id: string; name: string; username: string; email?: string | null; role: string; is_admin_or_owner?: boolean }>();

  // 3. Include Project Creator / Owner and Super Admins from freelancer_profiles
  try {
    const profileIds = new Set<string>();
    const { data: project } = await admin
      .from("projects")
      .select("id, owner_id")
      .eq("id", projectId)
      .maybeSingle();

    if (project?.owner_id) {
      profileIds.add(project.owner_id);
    }

    const { data: superAdmins } = await admin
      .from("freelancer_profiles")
      .select("id, name, email, role, status")
      .eq("role", "super_admin")
      .eq("status", "active");

    (superAdmins || []).forEach((sa) => profileIds.add(sa.id));

    if (profileIds.size > 0) {
      const { data: profiles } = await admin
        .from("freelancer_profiles")
        .select("id, name, email, role, status")
        .in("id", Array.from(profileIds))
        .eq("status", "active");

      for (const p of profiles || []) {
        const roleTitle = p.role === "super_admin" ? "Super Admin" : "Project Creator";
        try {
          const synced = await syncFreelancerToTeam(admin, p, projectId);
          memberMap.set(p.id, {
            id: p.id,
            name: synced.name,
            username: synced.username,
            email: p.email || null,
            role: roleTitle,
            is_admin_or_owner: true,
          });
        } catch (syncErr) {
          console.error("Failed to sync freelancer to team_users:", syncErr);
          memberMap.set(p.id, {
            id: p.id,
            name: p.name || roleTitle,
            username: p.email ? p.email.split("@")[0] : "admin",
            email: p.email || null,
            role: roleTitle,
            is_admin_or_owner: true,
          });
        }
      }
    }
  } catch (err) {
    console.error("Failed to fetch project creator or super admin profiles:", err);
  }

  // 4. Query project_team_members joined with team_users
  let records: any = null;
  const ptmQuery = await admin
    .from("project_team_members")
    .select(`
      team_user_id,
      team_user:team_users!inner (
        id,
        name,
        username,
        email,
        role,
        status
      )
    `)
    .eq("project_id", projectId)
    .eq("team_users.status", "active");

  records = ptmQuery.data;
  if (ptmQuery.error && (ptmQuery.error.code === "42703" || ptmQuery.error.message?.includes("email"))) {
    const fallbackRes = await admin
      .from("project_team_members")
      .select(`
        team_user_id,
        team_user:team_users!inner (
          id,
          name,
          username,
          role,
          status
        )
      `)
      .eq("project_id", projectId)
      .eq("team_users.status", "active");
    records = fallbackRes.data || [];
  }

  if (records) {
    for (const r of records) {
      const u = (r as any).team_user;
      if (u && u.id && u.status === "active") {
        if (!memberMap.has(u.id)) {
          memberMap.set(u.id, {
            id: u.id,
            name: u.name,
            username: u.username,
            email: u.email || (u.username?.includes("@") ? u.username : null),
            role: u.role || "member",
          });
        }
      }
    }
  }

  // Seamless fallback for legacy unmigrated rows
  let legacyUsers: any = null;
  const legacyQuery = await admin
    .from("team_users")
    .select("id, name, username, email, role, status")
    .eq("project_id", projectId)
    .eq("status", "active");

  legacyUsers = legacyQuery.data;
  if (legacyQuery.error && (legacyQuery.error.code === "42703" || legacyQuery.error.message?.includes("email"))) {
    const fallbackLegacy = await admin
      .from("team_users")
      .select("id, name, username, role, status")
      .eq("project_id", projectId)
      .eq("status", "active");
    legacyUsers = fallbackLegacy.data || [];
  }

  if (legacyUsers) {
    for (const u of legacyUsers) {
      if (!memberMap.has(u.id)) {
        memberMap.set(u.id, {
          id: u.id,
          name: u.name,
          username: u.username,
          email: u.email || (u.username?.includes("@") ? u.username : null),
          role: (u as any).role || "member",
        });
      }
    }
  }

  // Ensure all team members, project creators, and super admins are included
  const allMembers = Array.from(memberMap.values());

  // Sort: Super Admin & Project Creator first (if present), then alphabetically
  const teamMembers = allMembers.sort((a, b) => {
    const aIsAdminOrOwner = a.role === "Super Admin" || a.role === "Project Creator";
    const bIsAdminOrOwner = b.role === "Super Admin" || b.role === "Project Creator";
    if (aIsAdminOrOwner && !bIsAdminOrOwner) return -1;
    if (!aIsAdminOrOwner && bIsAdminOrOwner) return 1;
    return a.name.localeCompare(b.name);
  });

  return NextResponse.json({
    teamMembers,
    members: teamMembers,
  });
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: projectId } = await params;
  const auth = await authorizeProjectAdmin(projectId);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  let parsedBody: z.infer<typeof addMemberSchema>;
  try {
    const json = await req.json();
    const parsed = addMemberSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json({ error: "Valid teamUserId is required." }, { status: 400 });
    }
    parsedBody = parsed.data;
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const { teamUserId } = parsedBody;
  const { admin, userId, isSuperAdmin } = auth;

  const { data: teamUser } = await admin
    .from("team_users")
    .select("id, name, username, role, status, owner_id")
    .eq("id", teamUserId)
    .eq("status", "active")
    .maybeSingle();

  if (!teamUser) {
    return NextResponse.json({ error: "Active team member not found." }, { status: 404 });
  }

  if (!isSuperAdmin && teamUser.owner_id && teamUser.owner_id !== userId) {
    return NextResponse.json({ error: "You cannot assign another workspace's team member." }, { status: 403 });
  }

  const { error: upsertError } = await admin
    .from("project_team_members")
    .upsert(
      { project_id: projectId, team_user_id: teamUserId },
      { onConflict: "project_id,team_user_id" }
    );

  if (upsertError) {
    return NextResponse.json({ error: "Failed to assign team member." }, { status: 500 });
  }

  return NextResponse.json({
    success: true,
    member: {
      id: teamUser.id,
      name: teamUser.name,
      username: teamUser.username,
      role: teamUser.role || "member",
    },
  });
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: projectId } = await params;
  const auth = await authorizeProjectAdmin(projectId);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const url = new URL(req.url);
  const teamUserId = url.searchParams.get("teamUserId") || "";
  if (!uuidSchema.safeParse(teamUserId).success) {
    return NextResponse.json({ error: "Valid teamUserId query parameter is required." }, { status: 400 });
  }

  const { admin } = auth;

  const { error: deleteError } = await admin
    .from("project_team_members")
    .delete()
    .eq("project_id", projectId)
    .eq("team_user_id", teamUserId);

  if (deleteError) {
    return NextResponse.json({ error: "Failed to remove team member." }, { status: 500 });
  }

  // Clear legacy single-project column if it points to this project so GET doesn't re-include them
  await admin
    .from("team_users")
    .update({ project_id: null })
    .eq("id", teamUserId)
    .eq("project_id", projectId);

  return NextResponse.json({ success: true });
}
