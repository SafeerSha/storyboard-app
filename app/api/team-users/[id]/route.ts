import { NextResponse } from "next/server";
import { nestFetchJson } from "@/lib/backend-server";

export const dynamic = "force-dynamic";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json();
  const { name, email, role, status } = body ?? {};
  const result = await nestFetchJson<any>(`/api/team-users/${id}`, {
    method: "PATCH",
    body: {
      name: name || undefined,
      email: email || undefined,
      role: role || undefined,
      status: status || undefined,
    },
  });
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error ?? "Failed to update team user" },
      { status: result.status }
    );
  }
  const user = result.data;
  return NextResponse.json({
    success: true,
    user: {
      ...user,
      project_ids: user.projectId ? [user.projectId] : [],
      assigned_projects: user.projectId ? [{ id: user.projectId }] : [],
    },
  });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const result = await nestFetchJson<any>(`/api/team-users/${id}`, { method: "DELETE" });
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error ?? "Failed to delete team user" },
      { status: result.status }
    );
  }
  return NextResponse.json({ success: true });
}
