"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, FolderKanban } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";
import { Button } from "@/components/ui/Button";
import { StoryDetailPageClient } from "@/components/stories/StoryDetailPageClient";
import { normalizeEpic, normalizeStory } from "@/lib/normalize";
import type { Epic, Story } from "@/lib/types";

export default function StoryDetailPage() {
  const params = useParams<{ id: string; storyId: string }>();
  const id = params?.id;
  const storyId = params?.storyId;

  const [loading, setLoading] = useState(true);
  const [errorTitle, setErrorTitle] = useState<string | null>(null);
  const [projectName, setProjectName] = useState("");
  const [story, setStory] = useState<Story | null>(null);
  const [epics, setEpics] = useState<Epic[]>([]);
  const [allStories, setAllStories] = useState<Story[]>([]);

  useEffect(() => {
    if (!id || !storyId) return;
    let active = true;

    async function load() {
      setLoading(true);
      setErrorTitle(null);
      try {
        const [projRes, storyRes, listRes] = await Promise.all([
          fetch(`/api/projects/${id}`),
          fetch(`/api/stories/${storyId}`),
          fetch(`/api/stories?projectId=${encodeURIComponent(id)}`),
        ]);

        if (!active) return;

        if (!projRes.ok) {
          setErrorTitle("Project not found");
          return;
        }

        const projJson = await projRes.json();
        const projData = projJson?.project ?? projJson;
        if (!projData?.id) {
          setErrorTitle("Project not found");
          return;
        }
        setProjectName(String(projData.name ?? ""));
        setEpics(
          (Array.isArray(projData.epics) ? projData.epics : []).map(normalizeEpic)
        );

        if (!storyRes.ok) {
          setErrorTitle("Story not found");
          return;
        }

        const storyJson = await storyRes.json();
        const rawStory = storyJson?.story ?? storyJson;
        if (!rawStory?.id) {
          setErrorTitle("Story not found");
          return;
        }

        setStory(normalizeStory(rawStory));

        if (listRes.ok) {
          const listJson = await listRes.json();
          const rawList = Array.isArray(listJson)
            ? listJson
            : Array.isArray(listJson?.stories)
            ? listJson.stories
            : [];
          setAllStories(rawList.map(normalizeStory));
        }
      } catch {
        if (active) setErrorTitle("Story not found");
      } finally {
        if (active) setLoading(false);
      }
    }

    load();
    return () => {
      active = false;
    };
  }, [id, storyId]);

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 lg:px-8 space-y-5 animate-pulse">
        <div className="h-12 w-72 rounded-xl bg-[#12100E] border border-[#26211D]" />
        <div className="h-[520px] w-full rounded-[20px] bg-[#12100E] border border-[#26211D]" />
      </div>
    );
  }

  if (errorTitle || !story || !id) {
    return (
      <div className="min-h-[80vh] flex items-center justify-center p-6">
        <EmptyState
          icon={FolderKanban}
          title={errorTitle || "Story not found"}
          description="This item may have been removed or you may not have access."
          action={
            <Link href={id ? `/project/${id}` : "/projects"}>
              <Button variant="secondary" size="md" leftIcon={<ArrowLeft size={14} />}>
                {id ? "Back to project" : "Back to projects"}
              </Button>
            </Link>
          }
        />
      </div>
    );
  }

  const moduleStories = allStories.filter(
    (s) => (s.epic_id ?? null) === (story.epic_id ?? null)
  );

  return (
    <StoryDetailPageClient
      projectId={id}
      projectName={projectName}
      initialStory={story}
      initialEpics={epics}
      moduleStories={moduleStories}
    />
  );
}
