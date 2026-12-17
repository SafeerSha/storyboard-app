import { cookies } from "next/headers";

export function isNestBackendEnabled(): boolean {
  return (
    process.env.USE_NEST_BACKEND === "true" &&
    Boolean(process.env.BACKEND_URL?.trim())
  );
}

export function getBackendBaseUrl(): string {
  let url = (process.env.BACKEND_URL ?? "")
    .trim()
    .replace(/^["']|["']$/g, "")
    .replace(/\/+$/, "");
  if (url && !/^https?:\/\//i.test(url)) {
    const isLocal = /^(localhost|127\.0\.0\.1|\d+\.\d+\.\d+\.\d+)(:\d+)?$/i.test(url);
    url = `${isLocal ? "http" : "https"}://${url}`;
  }
  return url;
}

export async function getForwardedCookieHeader(): Promise<string> {
  const cookieStore = await cookies();
  return cookieStore
    .getAll()
    .map((c) => `${c.name}=${c.value}`)
    .join("; ");
}

export async function backendFetchJson<T>(
  path: string,
  cookieHeader?: string,
): Promise<T | null> {
  const baseUrl = getBackendBaseUrl();
  if (!baseUrl) return null;

  const cookie = cookieHeader ?? (await getForwardedCookieHeader());
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;

  try {
    const res = await fetch(`${baseUrl}${normalizedPath}`, {
      headers: cookie ? { cookie } : undefined,
      cache: "no-store",
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export type NestFetchInit = {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  cookieHeader?: string;
  headers?: Record<string, string>;
};

export type NestFetchResult<T = unknown> = {
  ok: boolean;
  status: number;
  data: T | null;
  error: string | null;
};

export async function backendFetch(path: string, init: NestFetchInit = {}): Promise<Response> {
  const baseUrl = getBackendBaseUrl();
  const cookie = init.cookieHeader ?? (await getForwardedCookieHeader());
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const method = init.method ?? "GET";

  const headers: Record<string, string> = { ...(init.headers ?? {}) };
  if (cookie) headers["cookie"] = cookie;
  if (init.body && method !== "GET") {
    headers["content-type"] = "application/json";
  }

  return fetch(`${baseUrl}${normalizedPath}`, {
    method,
    headers,
    body: init.body ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  });
}

export async function nestFetchJson<T = unknown>(
  path: string,
  init: NestFetchInit = {},
): Promise<NestFetchResult<T>> {
  const res = await backendFetch(path, init);
  let data: T | null = null;
  let error: string | null = null;
  try {
    const body = await res.json();
    data = (body as T) ?? null;
    if (!res.ok && typeof body === "object" && body !== null) {
      error = (body as { message?: string }).message ?? res.statusText;
    }
  } catch {
    error = res.statusText;
  }
  return { ok: res.ok, status: res.status, data, error };
}

export async function nestRequest<T = unknown>(
  path: string,
  init: NestFetchInit = {},
): Promise<T | null> {
  const result = await nestFetchJson<T>(path, init);
  return result.data;
}
