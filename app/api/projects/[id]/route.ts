import { NextResponse } from "next/server";
import { nestFetchJson } from "@/lib/backend-server";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const result = await nestFetchJson<any>(`/api/projects/${id}`, { method: "GET" });
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error ?? "Project not found" },
      { status: result.status || 404 }
    );
  }
  const p = result.data;
  return NextResponse.json({
    project: {
      ...p,
      total: p.total ?? 0,
      approved: p.approved ?? 0,
      created_at: p.createdAt,
      updated_at: p.updatedAt,
      owner_id: p.ownerId,
    },
  });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json();
  const { name, description, status } = body ?? {};
  const result = await nestFetchJson<any>(`/api/projects/${id}`, {
    method: "PATCH",
    body: { name: name || undefined, description: description || undefined, status: status || undefined },
  });
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error ?? "Failed to update project" },
      { status: result.status }
    );
  }
  const p = result.data;
  return NextResponse.json({
    project: { ...p, created_at: p.createdAt, updated_at: p.updatedAt, owner_id: p.ownerId },
  });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const result = await nestFetchJson<any>(`/api/projects/${id}`, { method: "DELETE" });
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error ?? "Failed to delete project" },
      { status: result.status }
    );
  }
  return NextResponse.json({ ok: true });
}
