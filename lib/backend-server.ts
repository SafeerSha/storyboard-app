import { cookies } from "next/headers";

export function isNestBackendEnabled(): boolean {
  return (
    process.env.USE_NEST_BACKEND === "true" &&
    Boolean(process.env.BACKEND_URL?.trim())
  );
}

export function getBackendBaseUrl(): string {
  return (process.env.BACKEND_URL ?? "").replace(/\/+$/, "");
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
