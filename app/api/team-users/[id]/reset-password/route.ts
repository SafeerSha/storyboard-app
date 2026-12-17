import { NextResponse } from "next/server";
import { nestFetchJson } from "@/lib/backend-server";

export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json();
  const { password } = body ?? {};
  if (!password || password.length < 6) {
    return NextResponse.json({ error: "Password must be at least 6 characters long." }, { status: 400 });
  }
  const result = await nestFetchJson<any>(`/api/team-users/${id}/reset-password`, {
    method: "POST",
    body: { password },
  });
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error ?? "Failed to reset password" },
      { status: result.status }
    );
  }
  return NextResponse.json({ success: true });
}
