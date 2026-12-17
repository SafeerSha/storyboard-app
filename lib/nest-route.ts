import { NextResponse } from "next/server";
import { getBackendBaseUrl, getForwardedCookieHeader } from "./backend-server";

const BODY_METHODS = new Set(["POST", "PATCH", "PUT", "DELETE"]);

export async function nestProxy(req: Request): Promise<NextResponse> {
  const baseUrl = getBackendBaseUrl();
  const cookie = await getForwardedCookieHeader();
  const url = new URL(req.url);
  const method = req.method;

  const headers: Record<string, string> = {};
  if (cookie) headers["cookie"] = cookie;

  let body: BodyInit | null = null;
  if (BODY_METHODS.has(method)) {
    const contentType = req.headers.get("content-type") ?? "application/json";
    headers["content-type"] = contentType;
    const arrayBuffer = await req.arrayBuffer();
    if (arrayBuffer.byteLength > 0) {
      body = arrayBuffer;
    }
  }

  const res = await fetch(`${baseUrl}${url.pathname}${url.search}`, {
    method,
    headers,
    body,
  });

  const forwardHeaders: Record<string, string> = {};
  const contentType = res.headers.get("content-type");
  if (contentType) forwardHeaders["content-type"] = contentType;

  const bodyBuffer = await res.arrayBuffer();
  return new NextResponse(bodyBuffer, {
    status: res.status,
    statusText: res.statusText,
    headers: forwardHeaders,
  });
}
