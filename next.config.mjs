import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

function resolveAppVersion() {
  const fromEnv =
    process.env.NEXT_PUBLIC_APP_VERSION ||
    process.env.COOLIFY_GIT_COMMIT_SHA ||
    process.env.VERCEL_GIT_COMMIT_SHA ||
    process.env.SOURCE_COMMIT ||
    process.env.CI_COMMIT_SHORT_SHA;
  if (fromEnv && fromEnv.trim()) {
    return fromEnv.trim().slice(0, 16);
  }
  try {
    return execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] })
      .toString()
      .trim();
  } catch {
    return process.env.npm_package_version || "1.0.0";
  }
}

function resolveAppSemver() {
  if (process.env.NEXT_PUBLIC_APP_SEMVER && process.env.NEXT_PUBLIC_APP_SEMVER.trim()) {
    return process.env.NEXT_PUBLIC_APP_SEMVER.trim();
  }
  try {
    const pkg = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), "package.json"), "utf8")
    );
    if (typeof pkg?.version === "string" && pkg.version.trim()) {
      return pkg.version.trim();
    }
  } catch {
    // Fallback below
  }
  return process.env.npm_package_version || "0.2.0";
}

const APP_VERSION = resolveAppVersion();
const APP_SEMVER = resolveAppSemver();

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  env: {
    NEXT_PUBLIC_APP_VERSION: APP_VERSION,
    NEXT_PUBLIC_APP_SEMVER: APP_SEMVER,
  },

  async rewrites() {
    let backendUrl = (process.env.BACKEND_URL ?? "")
      .trim()
      .replace(/^["']|["']$/g, "")
      .replace(/\/+$/, "");
    if (backendUrl && !/^https?:\/\//i.test(backendUrl)) {
      const isLocal = /^(localhost|127\.0\.0\.1|\d+\.\d+\.\d+\.\d+)(:\d+)?$/i.test(backendUrl);
      backendUrl = `${isLocal ? "http" : "https"}://${backendUrl}`;
    }
    if (process.env.USE_NEST_BACKEND !== "true" || !backendUrl) {
      return [];
    }

    const prefixes = [
      "/api/health",
      "/api/auth/:path*",
      "/api/clients/:path*",
      "/api/epics/:path*",
      "/api/inbox/:path*",
      "/api/client/:path*",
      "/api/team/:path*",
      "/api/projects/:path*",
      "/api/organizations/:path*",
      "/api/remuneration/:path*",
      "/api/remunerations/:path*",
      "/api/stories/:path*",
      "/api/feedback/:path*",
      "/api/tasks/:path*",
      "/api/meetings/:path*",
      "/api/users/:path*",
      "/api/team-users/:path*",
      "/api/notifications/:path*",
      "/api/push/:path*",
      "/api/settings/:path*",
      "/api/mcp",
      "/api/bot/:path*",
      "/api/generate-stories",
      "/api/ai/:path*",
      "/api/media/:path*",
      "/api/overview",
      "/api/releases",
      "/api/releases/:path*",
      "/api/admin/releases",
      "/api/admin/releases/:path*",
    ];

    return {
      beforeFiles: prefixes.map((source) => ({
        source,
        destination: `${backendUrl}${source}`,
      })),
    };
  },

  webpack: (config, { isServer }) => {
    // Resolve `.js` import specifiers to TypeScript sources so packages
    // written with ESM-style `.js` extensions (packages/mcp) build correctly.
    config.resolve.extensionAlias = {
      ...(config.resolve.extensionAlias || {}),
      ".js": [".ts", ".tsx", ".js"],
    };

    config.ignoreWarnings = [
      ...(config.ignoreWarnings || []),
      { message: /\[webpack\.cache\.PackFileCacheStrategy\]/ },
    ];

    if (isServer) {
      try {
        const pagesDir = path.join(process.cwd(), ".next", "server", "pages");
        if (!fs.existsSync(pagesDir)) {
          fs.mkdirSync(pagesDir, { recursive: true });
        }
      } catch {}
    }

    return config;
  },

  async headers() {
    // Content-Security-Policy:
    //  - default-src 'self' — block everything not explicitly allowed
    //  - script-src allows Next.js inline scripts and eval (needed for hot reload)
    //  - connect-src allows Supabase REST/Realtime and Google AI
    //  - img-src allows data URIs (avatars) and blob (PDF preview)
    const isDev = process.env.NODE_ENV === "development";

    const csp = [
      "default-src 'self'",
      // Next.js needs 'unsafe-inline' and 'unsafe-eval' in dev; tighten in prod
      isDev
        ? "script-src 'self' 'unsafe-inline' 'unsafe-eval'"
        : "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com",
      (() => {
        const origins = [
          "connect-src 'self'",
          "https://*.supabase.co",
          "wss://*.supabase.co",
          isDev ? "ws://localhost:* http://localhost:4000 ws://127.0.0.1:* http://127.0.0.1:4000" : "",
        ];
        if (process.env.NEXT_PUBLIC_SOCKET_URL) {
          try {
            const parsed = new URL(process.env.NEXT_PUBLIC_SOCKET_URL);
            origins.push(parsed.origin);
            origins.push(
              `${parsed.protocol === "https:" ? "wss:" : "ws:"}//${parsed.host}`
            );
          } catch {
            // ignore invalid url
          }
        }
        return origins.filter(Boolean).join(" ");
      })(),
      "img-src 'self' data: blob: https://*.supabase.co https://*.r2.dev https://*.r2.cloudflarestorage.com",
      "media-src 'self' blob:",
      "frame-ancestors 'none'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      process.env.FORCE_HTTPS_CSP === "true" ? "upgrade-insecure-requests" : "",
    ]
      .filter(Boolean)
      .join("; ");

    const securityHeaders = [
      { key: "Content-Security-Policy", value: csp },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      {
        key: "Permissions-Policy",
        value: "camera=(), microphone=(self), geolocation=()",
      },
      // Only sent over HTTPS; browsers ignore it on HTTP.
      // 1 year max-age + includeSubDomains is the recommended production value.
      {
        key: "Strict-Transport-Security",
        value: "max-age=31536000; includeSubDomains",
      },
      { key: "X-DNS-Prefetch-Control", value: "on" },
      { key: "X-App-Version", value: APP_VERSION },
    ];

    return [
      {
        // Apply to all routes
        source: "/(.*)",
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;

