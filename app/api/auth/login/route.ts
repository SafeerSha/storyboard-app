import { NextResponse } from "next/server";
import { nestProxy } from "@/lib/nest-route";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return nestProxy(req);
}
