import { NextResponse } from "next/server";
import { nestFetchJson } from "@/lib/backend-server";

export const dynamic = "force-dynamic";

export async function GET() {
  const result = await nestFetchJson<any>("/api/clients", { method: "GET" });
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error ?? "Failed to fetch clients" },
      { status: result.status }
    );
  }
  const clients = Array.isArray(result.data)
    ? result.data
    : (result.data?.clients ?? []);
  return NextResponse.json({ clients });
}

export async function POST(req: Request) {
  const body = await req.json();
  const { name, projectId, email, password } = body ?? {};
  const result = await nestFetchJson<{
    client: any;
    temporaryPassword: string;
  }>("/api/clients", {
    method: "POST",
    body: {
      projectId,
      name,
      email: email || undefined,
      password,
    },
  });
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error ?? "Failed to create client" },
      { status: result.status }
    );
  }
  const client = result.data?.client;
  const temporaryPassword = result.data?.temporaryPassword;
  return NextResponse.json(
    {
      client,
      initialPassword: temporaryPassword,
      generatedPassword: temporaryPassword,
    },
    { status: 201 }
  );
}
