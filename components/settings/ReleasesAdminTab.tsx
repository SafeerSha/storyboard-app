"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Eye,
  Pencil,
  Plus,
  Rocket,
  Send,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { toast } from "@/lib/toast";
import {
  CHANGE_TYPE_META,
  formatReleaseDate,
  getAppBuildId,
  getAppSemver,
  type AppRelease,
  type ReleaseAudience,
  type ReleaseChangeItem,
  type ReleaseChangeType,
} from "@/lib/releases";
import { ReleaseNotesModal } from "@/components/releases/ReleaseNotesModal";
import nextReleaseDraft from "@/lib/releases/next-release.json";

const VALID_CHANGE_TYPES = new Set<ReleaseChangeType>([
  "added",
  "fixed",
  "improved",
  "security",
]);
const VALID_AUDIENCES = new Set<ReleaseAudience>([
  "all",
  "internal",
  "client",
  "team",
]);

function parseSemver(v: string): [number, number, number] | null {
  const m = v.trim().match(/^(\d+)\.(\d+)\.(\d+)/);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function compareSemver(a: string, b: string): number {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa && !pb) return 0;
  if (!pa) return -1;
  if (!pb) return 1;
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return 0;
}

function bumpSemver(v: string, part: "patch" | "minor" | "major"): string {
  const parsed = parseSemver(v) ?? [0, 2, 0];
  if (part === "major") return `${parsed[0] + 1}.0.0`;
  if (part === "minor") return `${parsed[0]}.${parsed[1] + 1}.0`;
  return `${parsed[0]}.${parsed[1]}.${parsed[2] + 1}`;
}

function getNormalizedDraftSeed(): {
  version: string;
  title: string;
  summary: string;
  audience: ReleaseAudience;
  changes: ReleaseChangeItem[];
} | null {
  const raw = nextReleaseDraft as {
    version?: unknown;
    title?: unknown;
    summary?: unknown;
    audience?: unknown;
    changes?: unknown;
  };
  if (!raw || typeof raw !== "object") return null;
  const changes: ReleaseChangeItem[] = Array.isArray(raw.changes)
    ? raw.changes
        .filter(
          (c): c is { type: string; text: string } =>
            Boolean(c) &&
            typeof c === "object" &&
            typeof (c as { type?: unknown }).type === "string" &&
            typeof (c as { text?: unknown }).text === "string" &&
            VALID_CHANGE_TYPES.has((c as { type: ReleaseChangeType }).type) &&
            (c as { text: string }).text.trim().length > 0
        )
        .map((c) => ({
          type: c.type as ReleaseChangeType,
          text: c.text.trim(),
        }))
    : [];

  return {
    version: typeof raw.version === "string" ? raw.version.trim() : "",
    title: typeof raw.title === "string" ? raw.title.trim() : "",
    summary: typeof raw.summary === "string" ? raw.summary.trim() : "",
    audience:
      typeof raw.audience === "string" &&
      VALID_AUDIENCES.has(raw.audience as ReleaseAudience)
        ? (raw.audience as ReleaseAudience)
        : "all",
    changes,
  };
}

function suggestNextVersion(existing: AppRelease[], seedVersion?: string): string {
  let highest = getAppSemver();
  for (const rel of existing) {
    if (compareSemver(rel.version, highest) > 0) {
      highest = rel.version;
    }
  }
  const bumped = bumpSemver(highest, "patch");
  if (
    seedVersion &&
    parseSemver(seedVersion) &&
    compareSemver(seedVersion, highest) > 0 &&
    !existing.some((r) => r.version === seedVersion)
  ) {
    return seedVersion;
  }
  return bumped;
}

const AUDIENCE_LABELS: Record<ReleaseAudience, string> = {
  all: "All logged-in users",
  internal: "Internal (Freelancer & Admin)",
  client: "Client portal",
  team: "Team portal",
};

const EMPTY_ITEM: ReleaseChangeItem = { type: "added", text: "" };

export function ReleasesAdminTab() {
  const [releases, setReleases] = useState<AppRelease[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [previewOpen, setPreviewOpen] = useState(false);

  // Create / Edit modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [version, setVersion] = useState("");
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [audience, setAudience] = useState<ReleaseAudience>("all");
  const [changes, setChanges] = useState<ReleaseChangeItem[]>([{ ...EMPTY_ITEM }]);
  const [prefilledFromJson, setPrefilledFromJson] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadReleases = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/releases", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.message || data?.error || "Failed to load releases.");
      }
      setReleases(Array.isArray(data?.releases) ? data.releases : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load releases.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadReleases();
  }, [loadReleases]);

  function openCreate() {
    setEditingId(null);
    const seed = getNormalizedDraftSeed();
    const seedAlreadyExists =
      Boolean(seed?.version) && releases.some((r) => r.version === seed!.version);
    const canPrefill = Boolean(seed && !seedAlreadyExists && (seed.title || seed.changes.length > 0));

    setVersion(suggestNextVersion(releases, canPrefill ? seed?.version : undefined));
    if (canPrefill && seed) {
      setTitle(seed.title);
      setSummary(seed.summary);
      setAudience(seed.audience);
      setChanges(
        seed.changes.length > 0
          ? seed.changes.map((c) => ({ ...c }))
          : [{ ...EMPTY_ITEM }]
      );
      setPrefilledFromJson(true);
    } else {
      setTitle("");
      setSummary("");
      setAudience("all");
      setChanges([{ ...EMPTY_ITEM }]);
      setPrefilledFromJson(false);
    }
    setFormError(null);
    setEditorOpen(true);
  }

  function clearPrefill() {
    setTitle("");
    setSummary("");
    setAudience("all");
    setChanges([{ ...EMPTY_ITEM }]);
    setPrefilledFromJson(false);
  }

  function openEdit(rel: AppRelease) {
    setEditingId(rel.id);
    setVersion(rel.version);
    setTitle(rel.title);
    setSummary(rel.summary || "");
    setAudience(rel.audience);
    setChanges(
      rel.changes.length > 0 ? rel.changes.map((c) => ({ ...c })) : [{ ...EMPTY_ITEM }]
    );
    setPrefilledFromJson(false);
    setFormError(null);
    setEditorOpen(true);
  }

  function updateChange(index: number, patch: Partial<ReleaseChangeItem>) {
    setChanges((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item))
    );
  }

  function addChangeRow() {
    setChanges((prev) => [...prev, { type: "fixed", text: "" }]);
  }

  function removeChangeRow(index: number) {
    setChanges((prev) =>
      prev.length <= 1 ? [{ ...EMPTY_ITEM }] : prev.filter((_, idx) => idx !== index)
    );
  }

  async function handleSave(publishNow = false) {
    setFormError(null);
    const cleanedChanges = changes
      .map((c) => ({ type: c.type, text: c.text.trim() }))
      .filter((c) => c.text.length > 0);

    if (!version.trim() || !title.trim()) {
      setFormError("Version and title are required.");
      return;
    }
    if (publishNow && cleanedChanges.length === 0) {
      setFormError("Add at least one change item before publishing.");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        version: version.trim(),
        title: title.trim(),
        summary: summary.trim() || undefined,
        audience,
        changes: cleanedChanges,
        ...(editingId ? {} : { status: publishNow ? "published" : "draft" }),
      };

      const res = await fetch(
        editingId ? `/api/admin/releases/${editingId}` : "/api/admin/releases",
        {
          method: editingId ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        const msg = Array.isArray(data?.message)
          ? data.message.join(", ")
          : data?.message || data?.error || "Failed to save release.";
        throw new Error(msg);
      }

      if (editingId && publishNow) {
        const pubRes = await fetch(`/api/admin/releases/${editingId}/publish`, {
          method: "POST",
        });
        if (!pubRes.ok) {
          const pubData = await pubRes.json().catch(() => ({}));
          throw new Error(pubData?.message || "Saved changes, but failed to publish.");
        }
      }

      toast.success(
        publishNow
          ? `Release v${version.trim()} published`
          : `Release v${version.trim()} saved`
      );
      setEditorOpen(false);
      await loadReleases();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to save release.");
    } finally {
      setSaving(false);
    }
  }

  async function handlePublishToggle(rel: AppRelease) {
    const endpoint =
      rel.status === "published"
        ? `/api/admin/releases/${rel.id}/unpublish`
        : `/api/admin/releases/${rel.id}/publish`;
    try {
      const res = await fetch(endpoint, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.message || "Action failed.");
      }
      toast.success(
        rel.status === "published"
          ? `v${rel.version} moved back to draft`
          : `v${rel.version} is now live!`
      );
      await loadReleases();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Action failed.");
    }
  }

  async function handleDelete(rel: AppRelease) {
    if (!window.confirm(`Delete release v${rel.version}? This cannot be undone.`)) {
      return;
    }
    try {
      const res = await fetch(`/api/admin/releases/${rel.id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.message || "Failed to delete release.");
      }
      toast.success(`Release v${rel.version} deleted`);
      await loadReleases();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete release.");
    }
  }

  const publishedOnly = releases.filter((r) => r.status === "published");

  return (
    <div className="space-y-5">
      {/* Header Card */}
      <section className="rounded-2xl border border-[#26211D] bg-[#12100E] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#F97316]/15 border border-[#F97316]/30 text-[#F97316]">
            <Rocket size={18} />
          </div>
          <div>
            <h3 className="text-base font-semibold text-white tracking-tight">
              App Releases &amp; Changelog
            </h3>
            <p className="text-xs text-stone-400 mt-0.5">
              Running build: <span className="font-mono text-zinc-200">v{getAppSemver()}</span>
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button
            variant="outline"
            size="sm"
            leftIcon={<Eye size={14} />}
            onClick={() => setPreviewOpen(true)}
          >
            Preview
          </Button>
          <Button
            variant="primary"
            size="sm"
            leftIcon={<Plus size={14} />}
            onClick={openCreate}
          >
            New Release
          </Button>
        </div>
      </section>

      {/* Release List */}
      <section className="rounded-2xl border border-[#26211D] bg-[#12100E] overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-xs text-stone-400">Loading releases...</div>
        ) : error ? (
          <div className="p-6 text-xs text-rose-300">{error}</div>
        ) : releases.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-medium text-zinc-200">No releases yet</p>
            <p className="text-xs text-zinc-500">
              Create your first release note to show users what&apos;s new and fixed.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#26211D]">
            {releases.map((rel) => (
              <div
                key={rel.id}
                className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4 hover:bg-white/[0.015] transition"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-[#F97316]/15 border border-[#F97316]/30 px-2 py-0.5 text-xs font-bold text-[#FB923C] font-mono">
                      v{rel.version}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                        rel.status === "published"
                          ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                          : "bg-zinc-500/15 text-zinc-300 border border-zinc-600/40"
                      }`}
                    >
                      {rel.status === "published" && <CheckCircle2 size={10} />}
                      {rel.status}
                    </span>
                    <span className="rounded-md bg-zinc-800/80 px-2 py-0.5 text-[10px] text-zinc-400">
                      {AUDIENCE_LABELS[rel.audience] || rel.audience}
                    </span>
                    <span className="text-[11px] text-zinc-500">
                      {rel.status === "published"
                        ? formatReleaseDate(rel.releasedAt)
                        : `Updated ${formatReleaseDate(rel.updatedAt)}`}
                    </span>
                  </div>
                  <h4 className="text-sm font-semibold text-zinc-100">{rel.title}</h4>
                  {rel.summary && (
                    <p className="text-xs text-zinc-400 line-clamp-2">{rel.summary}</p>
                  )}
                  <p className="text-[11px] text-zinc-500">
                    {rel.changes.length} change item{rel.changes.length === 1 ? "" : "s"}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <Button
                    variant="outline"
                    size="sm"
                    leftIcon={
                      rel.status === "published" ? <Undo2 size={13} /> : <Send size={13} />
                    }
                    onClick={() => handlePublishToggle(rel)}
                  >
                    {rel.status === "published" ? "Unpublish" : "Publish"}
                  </Button>
                  <button
                    type="button"
                    onClick={() => openEdit(rel)}
                    aria-label="Edit release"
                    className="grid h-8 w-8 place-items-center rounded-lg border border-zinc-800 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 transition cursor-pointer"
                  >
                    <Pencil size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(rel)}
                    aria-label="Delete release"
                    className="grid h-8 w-8 place-items-center rounded-lg border border-zinc-800 text-zinc-400 hover:bg-rose-500/15 hover:border-rose-500/30 hover:text-rose-300 transition cursor-pointer"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Create / Edit Modal */}
      <Modal
        isOpen={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={editingId ? `Edit Release v${version}` : "Create App Release"}
        description="Structured release notes shown to logged-in users in What's New."
        maxWidth="lg"
        footer={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button variant="outline" onClick={() => setEditorOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button
              variant="secondary"
              onClick={() => handleSave(false)}
              isLoading={saving}
            >
              Save Draft
            </Button>
            <Button
              variant="primary"
              leftIcon={<Send size={13} />}
              onClick={() => handleSave(true)}
              isLoading={saving}
            >
              Save &amp; Publish
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          {prefilledFromJson && !editingId && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-[#F97316]/25 bg-[#F97316]/10 px-3 py-2 text-[11px] text-[#FDBA74]">
              <span>
                Pre-filled from <code className="font-mono">lib/releases/next-release.json</code>.
                Review and edit freely before publishing.
              </span>
              <button
                type="button"
                onClick={clearPrefill}
                className="shrink-0 font-semibold text-[#FB923C] hover:text-white underline underline-offset-2 cursor-pointer"
              >
                Clear
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">
                Version (SemVer) *
              </label>
              <input
                type="text"
                value={version}
                onChange={(e) => setVersion(e.target.value)}
                placeholder="0.3.0"
                className="h-9 w-full rounded-lg border border-zinc-800 bg-[#181512] px-3 text-sm font-mono text-zinc-100 outline-none focus:border-[#F97316]"
              />
              {!editingId && (
                <div className="mt-1.5 flex items-center gap-1.5">
                  <span className="text-[10px] text-zinc-500">Bump:</span>
                  {(["patch", "minor", "major"] as const).map((part) => (
                    <button
                      key={part}
                      type="button"
                      onClick={() =>
                        setVersion((prev) =>
                          bumpSemver(prev || suggestNextVersion(releases), part)
                        )
                      }
                      className="rounded-md border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 text-[10px] font-medium capitalize text-zinc-400 hover:border-[#F97316]/40 hover:text-[#FB923C] transition cursor-pointer"
                    >
                      +{part}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">
                Visible To
              </label>
              <select
                value={audience}
                onChange={(e) => setAudience(e.target.value as ReleaseAudience)}
                className="h-9 w-full rounded-lg border border-zinc-800 bg-[#181512] px-3 text-xs text-zinc-100 outline-none focus:border-[#F97316]"
              >
                <option value="all">All logged-in users</option>
                <option value="internal">Internal (Freelancer &amp; Admin)</option>
                <option value="client">Client portal</option>
                <option value="team">Team portal</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1">
              Release Title *
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Speed improvements & bug fixes"
              maxLength={120}
              className="h-9 w-full rounded-lg border border-zinc-800 bg-[#181512] px-3 text-sm text-zinc-100 outline-none focus:border-[#F97316]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1">
              Short Summary (Optional)
            </label>
            <textarea
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="A brief headline shown at the top of the What's New card."
              rows={2}
              maxLength={500}
              className="w-full rounded-lg border border-zinc-800 bg-[#181512] px-3 py-2 text-xs text-zinc-100 outline-none focus:border-[#F97316] resize-none"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-zinc-300">
                What Changed ({changes.length})
              </label>
              <button
                type="button"
                onClick={addChangeRow}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#FB923C] hover:text-[#F97316] cursor-pointer"
              >
                <Plus size={12} /> Add item
              </button>
            </div>

            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {changes.map((item, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <select
                    value={item.type}
                    onChange={(e) =>
                      updateChange(idx, { type: e.target.value as ReleaseChangeType })
                    }
                    className="h-9 w-28 shrink-0 rounded-lg border border-zinc-800 bg-[#181512] px-2 text-xs text-zinc-200 outline-none focus:border-[#F97316]"
                  >
                    {(Object.keys(CHANGE_TYPE_META) as ReleaseChangeType[]).map((t) => (
                      <option key={t} value={t}>
                        {CHANGE_TYPE_META[t].label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={item.text}
                    onChange={(e) => updateChange(idx, { text: e.target.value })}
                    placeholder="Describe what was added or fixed..."
                    maxLength={300}
                    className="h-9 flex-1 rounded-lg border border-zinc-800 bg-[#181512] px-3 text-xs text-zinc-100 outline-none focus:border-[#F97316]"
                  />
                  <button
                    type="button"
                    onClick={() => removeChangeRow(idx)}
                    aria-label="Remove item"
                    className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-zinc-500 hover:bg-zinc-800 hover:text-rose-300 transition cursor-pointer"
                  >
                    <X size={14} />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {formError && (
            <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {formError}
            </p>
          )}
        </div>
      </Modal>

      <ReleaseNotesModal
        isOpen={previewOpen}
        onClose={() => setPreviewOpen(false)}
        releases={publishedOnly}
      />
    </div>
  );
}
