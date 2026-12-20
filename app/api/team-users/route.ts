import { NextResponse } from "next/server";
import { nestFetchJson } from "@/lib/backend-server";

export const dynamic = "force-dynamic";

export async function GET() {
  const result = await nestFetchJson<any>("/api/team-users", { method: "GET" });
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error ?? "Failed to fetch team users" },
      { status: result.status }
    );
  }
  const users = Array.isArray(result.data)
    ? result.data
    : (result.data?.users ?? []);
  return NextResponse.json({ users });
}

export async function POST(req: Request) {
  const body = await req.json();
  const { name, username, password, role, status, projectIds } = body ?? {};
  const projectId = Array.isArray(projectIds) ? projectIds[0] : undefined;
  const result = await nestFetchJson<any>("/api/team-users", {
    method: "POST",
    body: {
      name,
      username,
      password,
      role: role || "member",
      status: status === "disabled" ? "disabled" : "active",
      projectId,
    },
  });
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error ?? "Failed to create team user" },
      { status: result.status }
    );
  }
  const user = result.data;
  return NextResponse.json(
    {
      success: true,
      user: {
        ...user,
        project_ids: user.projectId ? [user.projectId] : [],
        assigned_projects: user.projectId ? [{ id: user.projectId }] : [],
      },
    },
    { status: 201 }
  );
}
