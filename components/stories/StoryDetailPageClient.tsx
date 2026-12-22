"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { DashboardHeader } from "@/components/layout/DashboardHeader";
import { StoryEditor } from "@/components/StoryEditor";
import { Badge } from "@/components/ui/Badge";
import { toast } from "@/lib/toast";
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
  viewerId?: string;
  viewerType?: FeedbackAuthorType;
  isReviewer?: boolean;
}

export function StoryDetailPageClient({
  projectId,
  projectName,
  initialStory,
  initialEpics,
  viewerId,
  viewerType = "freelancer",
  isReviewer = false,
}: StoryDetailPageClientProps) {
  const router = useRouter();
  const [story, setStory] = useState<Story>(initialStory);
  const [epics, setEpics] = useState<Epic[]>(initialEpics);

  const handleSave = async (updated: Partial<Story> & { title: string }) => {
    const res = await fetch(`/api/stories/${story.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updated),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || "Failed to save story");
    }
    const data = await res.json();
    if (data.story) {
      setStory((prev) => ({ ...prev, ...data.story }));
    }
    toast.success("Story saved");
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
      setStory((prev) => ({ ...prev, ...data.story }));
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
    <div>
      <DashboardHeader
        backHref={`/project/${projectId}`}
        backLabel={projectName}
        title={story.title}
        badge={
          <div className="flex items-center gap-2">
            <Badge variant={normalizeStoryStatus(story.status)} size="sm" />
            {currentEpic && (
              <span className="hidden sm:inline-flex items-center rounded-full border border-[#292142] bg-[#1F1835] px-2.5 py-0.5 text-[11px] font-medium text-zinc-300">
                {currentEpic.name}
              </span>
            )}
          </div>
        }
      />

      <main className="mx-auto w-full max-w-5xl px-4 py-6 pb-28 sm:px-6 lg:px-8">
        <div className="rounded-[20px] border border-[#292142] bg-[#151024]/95 p-4 sm:p-6 shadow-2xl">
          <StoryEditor
            story={story}
            epics={epics}
            onSave={handleSave}
            onCancel={() => router.push(`/project/${projectId}`)}
            onCreateEpic={handleCreateEpic}
            onDelete={handleDelete}
            onStatusChange={handleStatusChange}
            onFeedbackChange={(_, newStatus) => {
              if (newStatus) setStory((prev) => ({ ...prev, status: newStatus }));
            }}
            viewerType={viewerType}
            currentUserId={viewerId}
            isReviewer={isReviewer}
          />
        </div>
      </main>
    </div>
  );
}
