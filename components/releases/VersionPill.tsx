"use client";

import { useCallback, useEffect, useState } from "react";
import { Rocket } from "lucide-react";
import { ReleaseNotesModal } from "./ReleaseNotesModal";
import {
  LAST_SEEN_VERSION_KEY,
  getAppSemver,
  type AppRelease,
} from "@/lib/releases";

interface VersionPillProps {
  autoShowOnNewRelease?: boolean;
  className?: string;
}

export function VersionPill({
  autoShowOnNewRelease = true,
  className = "",
}: VersionPillProps) {
  const [open, setOpen] = useState(false);
  const [releases, setReleases] = useState<AppRelease[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasUnseen, setHasUnseen] = useState(false);
  const [displayVersion, setDisplayVersion] = useState<string>(getAppSemver());

  const fetchReleases = useCallback(
    async (checkAutoOpen = false) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch("/api/releases?limit=20", { cache: "no-store" });
        if (!res.ok) {
          throw new Error("Could not load release notes.");
        }
        const data = (await res.json()) as { releases?: AppRelease[] };
        const list = Array.isArray(data?.releases) ? data.releases : [];
        setReleases(list);

        const latest = list[0];
        if (latest?.version) {
          setDisplayVersion(latest.version);
          let seen: string | null = null;
          try {
            seen = window.localStorage.getItem(LAST_SEEN_VERSION_KEY);
          } catch {
            seen = null;
          }
          const isNew = seen !== latest.version;
          setHasUnseen(isNew);
          if (checkAutoOpen && autoShowOnNewRelease && isNew) {
            setOpen(true);
          }
        }
      } catch (err) {
        if (!checkAutoOpen) {
          setError(
            err instanceof Error ? err.message : "Could not load release notes."
          );
        }
      } finally {
        setLoading(false);
      }
    },
    [autoShowOnNewRelease]
  );

  // Silent check on mount for unseen badge + optional post-update popup
  useEffect(() => {
    void fetchReleases(true);
  }, [fetchReleases]);

  // Allow any button (Settings, Dock, etc.) to trigger the modal
  useEffect(() => {
    const onOpen = () => {
      setOpen(true);
      void fetchReleases(false);
    };
    window.addEventListener("reqly:open-release-notes", onOpen);
    return () => window.removeEventListener("reqly:open-release-notes", onOpen);
  }, [fetchReleases]);

  const handleOpenClick = () => {
    setOpen(true);
    void fetchReleases(false);
  };

  const handleMarkSeen = useCallback(() => {
    setHasUnseen(false);
  }, []);

  return (
    <>
      <button
        type="button"
        onClick={handleOpenClick}
        className={`flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-[11px] font-medium text-zinc-400 hover:bg-zinc-500/10 hover:text-zinc-200 transition cursor-pointer w-full ${className}`}
        title="View release notes & version details"
      >
        <span className="flex items-center gap-1.5 min-w-0">
          <Rocket size={12} className="shrink-0 text-[#F97316]" />
          <span className="truncate">v{displayVersion}</span>
        </span>
        {hasUnseen ? (
          <span className="flex items-center gap-1 shrink-0 rounded-full bg-[#F97316]/20 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-[#FB923C]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#F97316]" />
            New
          </span>
        ) : (
          <span className="shrink-0 text-[10px] text-zinc-500">What&apos;s new</span>
        )}
      </button>

      <ReleaseNotesModal
        isOpen={open}
        onClose={() => setOpen(false)}
        releases={releases}
        loading={loading}
        error={error}
        onMarkSeen={handleMarkSeen}
      />
    </>
  );
}
