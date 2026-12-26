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
      organization_id: p.organizationId ?? p.organization_id ?? null,
      organization: p.organization ?? null,
    },
  });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json();
  const { name, description, status, organizationId, organization_id } = body ?? {};
  const orgIdInput = organizationId !== undefined ? organizationId : organization_id;
  const result = await nestFetchJson<any>(`/api/projects/${id}`, {
    method: "PATCH",
    body: {
      name: name || undefined,
      description: description || undefined,
      status: status || undefined,
      ...(orgIdInput !== undefined ? { organizationId: orgIdInput } : {}),
    },
  });
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error ?? "Failed to update project" },
      { status: result.status }
    );
  }
  const p = result.data;
  return NextResponse.json({
    project: {
      ...p,
      created_at: p.createdAt,
      updated_at: p.updatedAt,
      owner_id: p.ownerId,
      organization_id: p.organizationId ?? p.organization_id ?? null,
      organization: p.organization ?? null,
    },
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
