export type ReleaseChangeType = "added" | "fixed" | "improved" | "security";
export type ReleaseAudience = "all" | "internal" | "client" | "team";
export type ReleaseStatus = "draft" | "published";

export interface ReleaseChangeItem {
  type: ReleaseChangeType;
  text: string;
}

export interface AppRelease {
  id: string;
  version: string;
  title: string;
  summary: string | null;
  changes: ReleaseChangeItem[];
  audience: ReleaseAudience;
  status: ReleaseStatus;
  releasedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export const LAST_SEEN_VERSION_KEY = "reqly_last_seen_version";

export function getAppSemver(): string {
  return process.env.NEXT_PUBLIC_APP_SEMVER || "0.2.0";
}

export function getAppBuildId(): string {
  const raw = process.env.NEXT_PUBLIC_APP_VERSION || "";
  return raw ? raw.slice(0, 7) : "dev";
}

export function formatReleaseDate(dateStr: string | null | undefined): string {
  if (!dateStr) return "Draft";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export const CHANGE_TYPE_META: Record<
  ReleaseChangeType,
  { label: string; badgeClass: string; dotClass: string }
> = {
  added: {
    label: "New",
    badgeClass: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
    dotClass: "bg-emerald-400",
  },
  fixed: {
    label: "Fixed",
    badgeClass: "bg-sky-500/15 text-sky-300 border-sky-500/30",
    dotClass: "bg-sky-400",
  },
  improved: {
    label: "Improved",
    badgeClass: "bg-[#F97316]/15 text-[#FB923C] border-[#F97316]/30",
    dotClass: "bg-[#F97316]",
  },
  security: {
    label: "Security",
    badgeClass: "bg-rose-500/15 text-rose-300 border-rose-500/30",
    dotClass: "bg-rose-400",
  },
};

export function openReleaseNotes() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("reqly:open-release-notes"));
  }
}
