import { NextResponse } from "next/server";
import { nestFetchJson } from "@/lib/backend-server";

export const dynamic = "force-dynamic";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json();
  const { name, email, status } = body ?? {};
  const result = await nestFetchJson<any>(`/api/clients/${id}`, {
    method: "PATCH",
    body: { name: name || undefined, email: email || undefined, status: status || undefined },
  });
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error ?? "Failed to update client" },
      { status: result.status }
    );
  }
  return NextResponse.json({ client: result.data });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const result = await nestFetchJson<any>(`/api/clients/${id}`, { method: "DELETE" });
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error ?? "Failed to remove client" },
      { status: result.status }
    );
  }
  return NextResponse.json({ success: true });
}
