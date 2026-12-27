"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { Layers } from "lucide-react";
import { DashboardHeader } from "@/components/layout/DashboardHeader";
import { StoryEditor } from "@/components/StoryEditor";
import { Badge } from "@/components/ui/Badge";
import { toast } from "@/lib/toast";
import { normalizeStory } from "@/lib/normalize";
import {
  normalizeStoryStatus,
  type Epic,
  type FeedbackAuthorType,
  type Story,
  type StoryStatus,
} from "@/lib/types";

interface StoryDetailPageClientProps {
  projectId: string;
  projectName: string;
  initialStory: Story;
  initialEpics: Epic[];
  moduleStories?: Story[];
  viewerId?: string;
  viewerType?: FeedbackAuthorType;
  isReviewer?: boolean;
}

export function StoryDetailPageClient({
  projectId,
  projectName,
  initialStory,
  initialEpics,
  moduleStories = [],
  viewerId,
  viewerType = "freelancer",
  isReviewer = false,
}: StoryDetailPageClientProps) {
  const router = useRouter();
  const [story, setStory] = useState<Story>(initialStory);
  const [epics, setEpics] = useState<Epic[]>(initialEpics);
  const [storiesList, setStoriesList] = useState<Story[]>(moduleStories);

  useEffect(() => {
    setStory(initialStory);
  }, [initialStory]);

  useEffect(() => {
    setStoriesList(moduleStories);
  }, [moduleStories]);

  const handleSelectStory = useCallback(
    async (target: Story) => {
      if (target.id === story.id) return;
      // Instant client-side switch — keeps sidebar & header mounted with zero full-page loader
      setStory(target);
      if (typeof window !== "undefined") {
        window.history.replaceState(
          null,
          "",
          `/project/${projectId}/stories/${target.id}`
        );
      }
      try {
        const res = await fetch(`/api/stories/${target.id}`, {
          headers: { "x-skip-loader": "1" },
        });
        if (!res.ok) return;
        const json = await res.json();
        const raw = json?.story ?? json;
        if (raw?.id === target.id) {
          const fresh = normalizeStory(raw);
          setStory(fresh);
          setStoriesList((prev) =>
            prev.map((s) => (s.id === fresh.id ? { ...s, ...fresh } : s))
          );
        }
      } catch {
        // Keep cached story rendered if background refresh fails
      }
    },
    [projectId, story.id]
  );

  const handleSave = async (updated: Partial<Story> & { title: string }) => {
    const payload: Record<string, unknown> = {
      title: updated.title,
    };
    if (updated.description !== undefined) payload.description = updated.description;
    if (updated.epic_id !== undefined) payload.epic_id = updated.epic_id || null;
    if (Array.isArray(updated.acceptance_criteria)) {
      payload.acceptance_criteria = updated.acceptance_criteria;
    }
    if (Array.isArray(updated.assumptions)) payload.assumptions = updated.assumptions;
    if (Array.isArray(updated.clarifications)) {
      payload.clarifications = updated.clarifications;
    }
    if (updated.status !== undefined) payload.status = updated.status;
    if (
      updated.story_type === "feature" ||
      updated.story_type === "bug" ||
      updated.story_type === "test"
    ) {
      payload.story_type = updated.story_type;
    }
    if (typeof updated.feature_branch === "string") {
      payload.feature_branch = updated.feature_branch;
    }
    if (typeof updated.pull_request_url === "string") {
      payload.pull_request_url = updated.pull_request_url;
    }

    try {
      const res = await fetch(`/api/stories/${story.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        const msg = Array.isArray(data.message)
          ? data.message[0]
          : data.error || data.message || "Failed to save story";
        toast.error(msg);
        return;
      }
      const data = await res.json();
      const raw = data?.story ?? data;
      if (raw?.id) {
        const next = normalizeStory(raw);
        setStory((prev) => ({ ...prev, ...next }));
        setStoriesList((prev) =>
          prev.map((s) => (s.id === next.id ? { ...s, ...next } : s))
        );
      }
      toast.success("Story saved");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save story");
    }
  };

  const handleStatusChange = async (newStatus: StoryStatus) => {
    const res = await fetch(`/api/stories/${story.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: newStatus }),
    });
    if (!res.ok) {
      toast.error("Failed to update status");
      return;
    }
    const data = await res.json();
    if (data.story) {
      const next = normalizeStory(data.story);
      setStory((prev) => ({ ...prev, ...next }));
      setStoriesList((prev) =>
        prev.map((s) => (s.id === next.id ? { ...s, ...next } : s))
      );
    }
    toast.success("Status updated");
  };

  const handleCreateEpic = async (name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const res = await fetch("/api/epics", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ project_id: projectId, name: trimmed }),
    });
    if (res.ok) {
      const created = await res.json();
      if (created?.id) {
        setEpics((prev) => [created, ...prev]);
        toast.success(`Module "${trimmed}" created`);
      }
    }
  };

  const handleDelete = async () => {
    const res = await fetch(`/api/stories/${story.id}`, { method: "DELETE" });
    if (!res.ok) {
      toast.error("Failed to delete story");
      return;
    }
    toast.success("Story deleted");
    router.push(`/project/${projectId}`);
    router.refresh();
  };

  const currentEpic = epics.find((e) => e.id === story.epic_id);

  return (
    <div className="lg:h-screen lg:overflow-hidden lg:flex lg:flex-col">
      <div className="shrink-0">
        <DashboardHeader
          backHref={`/project/${projectId}`}
          backLabel={projectName}
          title={story.title}
          badge={
            <div className="flex items-center gap-2">
              <Badge variant={normalizeStoryStatus(story.status)} size="sm" />
              {currentEpic && (
                <span className="hidden sm:inline-flex items-center rounded-full border border-[#26211D] bg-[#1A1614] px-2.5 py-0.5 text-[11px] font-medium text-zinc-300">
                  {currentEpic.name}
                </span>
              )}
            </div>
          }
        />
      </div>

      <main className="mx-auto w-full max-w-[1720px] px-4 py-4 sm:px-6 lg:px-8 pb-28 lg:pb-4 lg:flex-1 lg:min-h-0">
        <div className="flex flex-col lg:flex-row lg:items-stretch gap-5 lg:h-full lg:overflow-hidden">
          {/* Left Pinned Module Stories Switcher Sidebar */}
          {storiesList.length > 0 && (
            <aside className="hidden lg:flex lg:flex-col w-72 shrink-0 rounded-2xl border border-[#26211D] bg-[#12100E] p-3.5 lg:h-full lg:overflow-y-auto overscroll-contain lg:pb-24">
              <div className="flex items-center justify-between gap-2 px-2 pb-2.5 mb-2 border-b border-[#221E1A]">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Layers size={13} className="text-[#F97316] shrink-0" />
                  <span className="truncate text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    {currentEpic ? currentEpic.name : "Uncategorized"}
                  </span>
                </div>
                <span className="rounded-full bg-[#1A1614] px-1.5 py-0.2 text-[10px] font-mono tabular-nums text-zinc-400 shrink-0">
                  {storiesList.length}
                </span>
              </div>

              <nav className="space-y-1">
                {storiesList.map((s) => {
                  const isActive = s.id === story.id;
                  const norm = normalizeStoryStatus(s.status);
                  const dotClass =
                    norm === "done"
                      ? "bg-emerald-400"
                      : norm === "active"
                      ? "bg-amber-400"
                      : "bg-sky-400";

                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => handleSelectStory(s)}
                      className={`w-full text-left flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-xs transition cursor-pointer ${
                        isActive
                          ? "border-[#F97316]/45 bg-[#F97316]/14 text-white font-semibold"
                          : "border-transparent text-zinc-400 hover:border-[#26211D] hover:bg-[#1A1614] hover:text-zinc-100"
                      }`}
                    >
                      <span
                        className={`mt-1.5 h-1.5 w-1.5 rounded-full shrink-0 ${
                          isActive ? "bg-[#FB923C]" : dotClass
                        }`}
                      />
                      <span className="line-clamp-2 leading-snug">{s.title}</span>
                    </button>
                  );
                })}
              </nav>
            </aside>
          )}

          {/* Right Main Story Editor (Independent Scroll Region on Desktop) */}
          <div className="flex-1 min-w-0 lg:h-full lg:overflow-y-auto lg:pr-1.5 lg:pb-28 overscroll-contain">
            <div className="rounded-2xl border border-[#26211D] bg-[#12100E] p-5 sm:p-7">
              <StoryEditor
                key={story.id}
                story={story}
                epics={epics}
                layout="standalone"
                embedded
                onSave={handleSave}
                onCancel={() => router.push(`/project/${projectId}`)}
                onCreateEpic={handleCreateEpic}
                onDelete={handleDelete}
                onStatusChange={handleStatusChange}
                onFeedbackChange={(_, newStatus) => {
                  if (newStatus) {
                    setStory((prev) => ({ ...prev, status: newStatus }));
                    setStoriesList((prev) =>
                      prev.map((s) => (s.id === story.id ? { ...s, status: newStatus } : s))
                    );
                  }
                }}
                viewerType={viewerType}
                currentUserId={viewerId}
                isReviewer={isReviewer}
              />
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
