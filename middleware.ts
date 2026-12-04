// Validate all required env vars at startup — fails fast with a clear error message.
import "@/lib/env";
import { type NextRequest, NextResponse } from "next/server";
import { jwtVerify } from "jose";
import { createServerClient } from "@supabase/ssr";
import { createAdminClient } from "@/lib/supabase/admin";

const TEAM_COOKIE = "storyboard_team_session";
const FREELANCER_COOKIE = "storyboard_session";

async function resolveNestSession(request: NextRequest): Promise<{
  id: string;
  email: string;
  role: string;
  name: string;
} | null> {
  const token = request.cookies.get(FREELANCER_COOKIE)?.value;
  if (!token) return null;

  const secret = process.env.JWT_SECRET;
  if (secret) {
    try {
      const { payload } = await jwtVerify(token, new TextEncoder().encode(secret));
      const id = typeof payload.sub === "string" ? payload.sub : null;
      const actorType = typeof payload.actorType === "string" ? payload.actorType : "";
      if (!id || (actorType !== "freelancer" && actorType !== "super_admin")) {
        return null;
      }
      return {
        id,
        email: typeof payload.email === "string" ? payload.email : "",
        role: typeof payload.role === "string" ? payload.role : actorType,
        name: typeof payload.name === "string" ? payload.name : "Freelancer",
      };
    } catch {
      return null;
    }
  }

  const backendUrl = process.env.BACKEND_URL?.replace(/\/+$/, "");
  if (!backendUrl) return null;

  try {
    const res = await fetch(`${backendUrl}/api/auth/me`, {
      headers: { cookie: request.headers.get("cookie") ?? "" },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      actorType?: string;
      user?: { id?: string; email?: string; role?: string; name?: string };
    };
    if (
      (data.actorType !== "freelancer" && data.actorType !== "super_admin") ||
      !data.user?.id
    ) {
      return null;
    }
    return {
      id: data.user.id,
      email: data.user.email ?? "",
      role: data.user.role ?? data.actorType,
      name: data.user.name ?? "Freelancer",
    };
  } catch {
    return null;
  }
}

export async function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname;

  // 1. Team Portal route protections (Early exit: zero Supabase Auth API calls)
  const hasTeamSession = Boolean(request.cookies.get(TEAM_COOKIE)?.value);
  if (pathname === "/login") {
    // Allow access to login page. Never blindly redirect to /team based solely on
    // raw cookie presence, as an expired/invalid token causes an infinite bounce loop.
    // We do not need the early return here for /login since we are using /login.
    // The regular /login check later in the file will handle logged-in user redirection if needed.
  }

  if (pathname === "/team" || pathname.startsWith("/team/")) {
    if (!hasTeamSession) {
      return NextResponse.redirect(new URL("/login", request.url));
    }
    return NextResponse.next({ request });
  }

  // 2. Client Portal routes (Early exit: zero Supabase Auth API calls)
  if (pathname === "/client" || pathname.startsWith("/client/")) {
    return NextResponse.next({ request });
  }

  // 2b. NestJS Backend Auth path (when USE_NEST_BACKEND=true)
  if (process.env.USE_NEST_BACKEND === "true") {
    const nestUser = await resolveNestSession(request);
    const isInboxPath = pathname === "/inbox" || pathname.startsWith("/inbox/");
    const protectedFreelancerPath =
      pathname === "/" ||
      pathname.startsWith("/clients") ||
      pathname.startsWith("/projects") ||
      pathname.startsWith("/project") ||
      pathname.startsWith("/settings") ||
      pathname.startsWith("/users");

    if (isInboxPath) {
      if (!nestUser && !hasTeamSession) {
        return NextResponse.redirect(new URL("/login", request.url));
      }
    } else if (protectedFreelancerPath && !nestUser) {
      return NextResponse.redirect(new URL("/login", request.url));
    }

    if (pathname === "/login" && nestUser) {
      return NextResponse.redirect(new URL("/", request.url));
    }

    if (nestUser) {
      const requestHeaders = new Headers(request.headers);
      requestHeaders.set("x-user-id", nestUser.id);
      requestHeaders.set("x-user-email", nestUser.email);
      requestHeaders.set("x-user-role", nestUser.role);
      requestHeaders.set("x-user-name", encodeURIComponent(nestUser.name));
      return NextResponse.next({ request: { headers: requestHeaders } });
    }

    return NextResponse.next({ request });
  }

  // 3. Supabase Auth for Freelancer / Admin routes
  let response = NextResponse.next({ request });
  const supabase = createServerClient(
    process.env.SUPABASE_URL!,
    process.env.SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Protect Freelancer routes
  const isInboxPath = pathname === "/inbox" || pathname.startsWith("/inbox/");
  const protectedFreelancerPath =
    pathname === "/" ||
    pathname.startsWith("/clients") ||
    pathname.startsWith("/projects") ||
    pathname.startsWith("/project") ||
    pathname.startsWith("/settings") ||
    pathname.startsWith("/users");

  if (isInboxPath) {
    if (!user && !hasTeamSession) {
      return NextResponse.redirect(new URL("/login", request.url));
    }
  } else if (protectedFreelancerPath && !user) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  if (pathname === "/login" && user) {
    return NextResponse.redirect(new URL("/", request.url));
  }


  // Super Admin & Profile verification
  let isSuperAdmin = false;
  let profileName = "";
  let profileRole = "freelancer";

  if (user) {
    const adminClient = createAdminClient();
    let { data: profile } = await adminClient
      .from("freelancer_profiles")
      .select("name, role, status")
      .eq("id", user.id)
      .maybeSingle();

    if (!profile) {
      const defaultName =
        user.user_metadata?.name ||
        user.user_metadata?.full_name ||
        user.email?.split("@")[0] ||
        "Freelancer";

      const { data: createdProfile } = await adminClient
        .from("freelancer_profiles")
        .insert({
          id: user.id,
          email: user.email || "",
          name: defaultName,
          role: "freelancer",
          status: "active",
          updated_at: new Date().toISOString(),
        })
        .select("name, role, status")
        .maybeSingle();

      profile = createdProfile;
    }

    if (profile?.status === "disabled") {
      await supabase.auth.signOut();
      return NextResponse.redirect(new URL("/login", request.url));
    }

    if (profile?.role === "super_admin") {
      isSuperAdmin = true;
    }
    profileRole = profile?.role || "freelancer";
    profileName =
      profile?.name ||
      user.user_metadata?.name ||
      user.email?.split("@")[0] ||
      "Freelancer";

    // /users is accessible to all freelancers — each sees only their own team members
    // (data isolation is enforced at the API layer via owner_id scoping)

    // Attach verified user identity headers to forward down to Server Components
    // This avoids duplicate auth.getUser() + freelancer_profiles queries in layout.tsx
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set("x-user-id", user.id);
    requestHeaders.set("x-user-email", user.email || "");
    requestHeaders.set("x-user-role", profileRole);
    requestHeaders.set("x-user-name", encodeURIComponent(profileName));

    response = NextResponse.next({
      request: {
        headers: requestHeaders,
      },
    });
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|sw.js|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff2?)$).*)",
  ],
};
