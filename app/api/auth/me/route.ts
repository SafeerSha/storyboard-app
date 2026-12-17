import { NextResponse } from "next/server";
import { nestFetchJson } from "@/lib/backend-server";

export const dynamic = "force-dynamic";

export async function GET() {
  const result = await nestFetchJson<any>("/api/auth/me", { method: "GET" });
  if (!result.ok || !result.data) {
    return NextResponse.json(
      { authenticated: false, user: null, role: null, profile: null },
      { status: result.status || 401 }
    );
  }
  return NextResponse.json(result.data);
}
