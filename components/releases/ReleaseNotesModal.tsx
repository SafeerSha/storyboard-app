"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Rocket,
  ShieldCheck,
  Sparkles,
  Wrench,
  Zap,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import {
  CHANGE_TYPE_META,
  LAST_SEEN_VERSION_KEY,
  formatReleaseDate,
  getAppBuildId,
  getAppSemver,
  type AppRelease,
  type ReleaseChangeType,
} from "@/lib/releases";

interface ReleaseNotesModalProps {
  isOpen: boolean;
  onClose: () => void;
  releases?: AppRelease[];
  loading?: boolean;
  error?: string | null;
  onMarkSeen?: (version: string) => void;
}

const GROUP_ORDER: ReleaseChangeType[] = ["added", "improved", "fixed", "security"];

function GroupIcon({ type }: { type: ReleaseChangeType }) {
  switch (type) {
    case "added":
      return <Sparkles size={13} className="text-emerald-400" />;
    case "improved":
      return <Zap size={13} className="text-[#FB923C]" />;
    case "fixed":
      return <Wrench size={13} className="text-sky-400" />;
    case "security":
      return <ShieldCheck size={13} className="text-rose-400" />;
  }
}

function ReleaseChangesList({ release }: { release: AppRelease }) {
  const grouped = useMemo(() => {
    const map: Record<ReleaseChangeType, string[]> = {
      added: [],
      improved: [],
      fixed: [],
      security: [],
    };
    for (const item of release.changes ?? []) {
      if (item && map[item.type]) {
        map[item.type].push(item.text);
      }
    }
    return map;
  }, [release.changes]);

  const hasItems = GROUP_ORDER.some((type) => grouped[type].length > 0);
  if (!hasItems) {
    return (
      <p className="text-xs text-zinc-500">
        No detailed notes were added for this version.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {GROUP_ORDER.map((type) => {
        const items = grouped[type];
        if (items.length === 0) return null;
        const meta = CHANGE_TYPE_META[type];
        return (
          <div key={type} className="space-y-1.5">
            <div className="flex items-center gap-1.5">
              <GroupIcon type={type} />
              <span
                className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${meta.badgeClass}`}
              >
                {meta.label}
              </span>
            </div>
            <ul className="space-y-1 pl-1">
              {items.map((text, idx) => (
                <li
                  key={`${type}-${idx}`}
                  className="flex items-start gap-2 text-xs leading-relaxed text-zinc-300"
                >
                  <span
                    className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${meta.dotClass}`}
                  />
                  <span>{text}</span>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

export function ReleaseNotesModal({
  isOpen,
  onClose,
  releases = [],
  loading = false,
  error = null,
  onMarkSeen,
}: ReleaseNotesModalProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const currentSemver = getAppSemver();
  const buildId = getAppBuildId();

  const latest = releases[0] ?? null;
  const older = releases.slice(1);

  useEffect(() => {
    if (isOpen && latest?.version) {
      try {
        window.localStorage.setItem(LAST_SEEN_VERSION_KEY, latest.version);
      } catch {
        // Ignore storage errors
      }
      onMarkSeen?.(latest.version);
    }
  }, [isOpen, latest?.version, onMarkSeen]);

  const handleClose = () => {
    if (latest?.version) {
      try {
        window.localStorage.setItem(LAST_SEEN_VERSION_KEY, latest.version);
      } catch {
        // Ignore storage errors
      }
      onMarkSeen?.(latest.version);
    }
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={`What's New in REQly v${latest?.version || currentSemver}`}
      description={`Current app version v${currentSemver} · Build #${buildId}`}
      maxWidth="lg"
      footer={
        <div className="flex items-center justify-between gap-3">
          <span className="text-[11px] text-zinc-500">
            Version v{currentSemver} ({buildId})
          </span>
          <Button size="sm" onClick={handleClose}>
            Got it
          </Button>
        </div>
      }
    >
      {loading ? (
        <div className="space-y-3 py-6 text-center">
          <div className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-[#F97316]/30 border-t-[#F97316]" />
          <p className="text-xs text-zinc-400">Loading release notes...</p>
        </div>
      ) : error ? (
        <div className="rounded-xl border border-rose-500/20 bg-rose-500/10 p-4 text-xs text-rose-300">
          {error}
        </div>
      ) : !latest ? (
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-6 text-center">
          <Rocket className="mx-auto mb-2 text-[#F97316]" size={22} />
          <p className="text-sm font-medium text-zinc-200">
            You&apos;re on REQly v{currentSemver}
          </p>
          <p className="mt-1 text-xs text-zinc-400">
            No release notes have been published yet. Check back after the next update!
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Latest Release Card (Play Store style) */}
          <div className="rounded-xl border border-[#F97316]/25 bg-gradient-to-br from-[#F97316]/10 via-[#181411] to-[#12100E] p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-zinc-800/80">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center rounded-full bg-[#F97316] px-2.5 py-0.5 text-[11px] font-bold text-black">
                  v{latest.version}
                </span>
                <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-300">
                  Latest
                </span>
              </div>
              <span className="text-[11px] font-medium text-zinc-400">
                Released {formatReleaseDate(latest.releasedAt)}
              </span>
            </div>

            <div className="mt-3 mb-4">
              <h3 className="text-sm sm:text-base font-semibold text-zinc-100">
                {latest.title}
              </h3>
              {latest.summary && (
                <p className="mt-1 text-xs text-zinc-400 leading-relaxed">
                  {latest.summary}
                </p>
              )}
            </div>

            <ReleaseChangesList release={latest} />
          </div>

          {/* Earlier Versions History */}
          {older.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 px-1">
                Previous Versions
              </h4>
              <div className="divide-y divide-zinc-800/80 rounded-xl border border-zinc-800 bg-[#161310]/60">
                {older.map((rel) => {
                  const isExpanded = expandedId === rel.id;
                  return (
                    <div key={rel.id} className="transition">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedId((prev) => (prev === rel.id ? null : rel.id))
                        }
                        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-white/[0.03] transition cursor-pointer"
                      >
                        <div className="min-w-0 flex items-center gap-2.5">
                          <span className="shrink-0 rounded-md border border-zinc-700 bg-zinc-800/70 px-2 py-0.5 text-[11px] font-semibold text-zinc-200">
                            v{rel.version}
                          </span>
                          <span className="truncate text-xs font-medium text-zinc-300">
                            {rel.title}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="hidden sm:inline text-[11px] text-zinc-500">
                            {formatReleaseDate(rel.releasedAt)}
                          </span>
                          {isExpanded ? (
                            <ChevronDown size={14} className="text-zinc-400" />
                          ) : (
                            <ChevronRight size={14} className="text-zinc-500" />
                          )}
                        </div>
                      </button>
                      {isExpanded && (
                        <div className="px-4 pb-4 pt-1 border-t border-zinc-800/50">
                          {rel.summary && (
                            <p className="mb-3 text-xs text-zinc-400 leading-relaxed">
                              {rel.summary}
                            </p>
                          )}
                          <ReleaseChangesList release={rel} />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
