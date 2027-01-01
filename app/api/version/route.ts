import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const version = process.env.NEXT_PUBLIC_APP_VERSION || "dev";
  const semver = process.env.NEXT_PUBLIC_APP_SEMVER || "0.2.0";
  return NextResponse.json(
    { version, semver },
    {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
        "X-App-Version": version,
        "X-App-Semver": semver,
      },
    }
  );
}
