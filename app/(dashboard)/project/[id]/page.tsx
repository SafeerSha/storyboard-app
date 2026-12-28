"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, FolderKanban } from "lucide-react";
import { ProjectWorkspace } from "@/components/ProjectWorkspace";
import { EmptyState } from "@/components/ui/EmptyState";
import { Button } from "@/components/ui/Button";
import { normalizeEpic, normalizeNote, normalizeStory } from "@/lib/normalize";
import type { Epic, ProjectNote, Story } from "@/lib/types";

export default function ProjectPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id;

  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [project, setProject] = useState<{
    id: string;
    name: string;
    description?: string | null;
    status?: string | null;
    ownerId?: string | null;
    organizationId?: string | null;
    organization?: { id: string; name: string; slug: string } | null;
  } | null>(null);
  const [epics, setEpics] = useState<Epic[]>([]);
  const [stories, setStories] = useState<Story[]>([]);
  const [notes, setNotes] = useState<ProjectNote[]>([]);
  const [viewerId, setViewerId] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (!id) return;
    let active = true;

    async function load() {
      setLoading(true);
      setNotFound(false);
      try {
        const [projRes, storiesRes, notesRes, meRes] = await Promise.all([
          fetch(`/api/projects/${id}`),
          fetch(`/api/stories?projectId=${encodeURIComponent(id)}`),
          fetch(`/api/projects/${id}/notes`),
          fetch(`/api/auth/me`, { headers: { "x-skip-loader": "1" } }).catch(() => null),
        ]);

        if (!active) return;

        if (!projRes.ok) {
          setNotFound(true);
          return;
        }

        const projJson = await projRes.json();
        const projData = projJson?.project ?? projJson;
        if (!projData?.id) {
          setNotFound(true);
          return;
        }

        setProject({
          id: String(projData.id),
          name: String(projData.name ?? ""),
          description: projData.description ?? null,
          status: projData.status ?? "active",
          ownerId: projData.ownerId ?? projData.owner_id ?? null,
          organizationId: projData.organizationId ?? projData.organization_id ?? null,
          organization: projData.organization ?? null,
        });

        const rawEpics = Array.isArray(projData.epics) ? projData.epics : [];
        setEpics(rawEpics.map(normalizeEpic));

        if (meRes && meRes.ok) {
          const meJson = await meRes.json().catch(() => null);
          const uid = meJson?.user?.id ?? meJson?.actor?.id ?? meJson?.id;
          if (uid) setViewerId(String(uid));
        }

        if (storiesRes.ok) {
          const storiesJson = await storiesRes.json();
          const rawStories = Array.isArray(storiesJson)
            ? storiesJson
            : Array.isArray(storiesJson?.stories)
            ? storiesJson.stories
            : [];
          setStories(rawStories.map(normalizeStory));
        }

        if (notesRes.ok) {
          const notesJson = await notesRes.json();
          const rawNotes = Array.isArray(notesJson)
            ? notesJson
            : Array.isArray(notesJson?.notes)
            ? notesJson.notes
            : [];
          setNotes(rawNotes.map(normalizeNote));
        }
      } catch {
        if (active) setNotFound(true);
      } finally {
        if (active) setLoading(false);
      }
    }

    load();
    return () => {
      active = false;
    };
  }, [id]);

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-[1720px] px-4 py-5 sm:px-6 lg:px-8 space-y-5 animate-pulse">
        <div className="h-12 w-full rounded-xl bg-[#12100E] border border-[#26211D]" />
        <div className="h-11 w-full rounded-xl bg-[#12100E] border border-[#26211D]" />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="h-40 rounded-2xl bg-[#12100E] border border-[#26211D]" />
          <div className="h-40 rounded-2xl bg-[#12100E] border border-[#26211D]" />
          <div className="h-40 rounded-2xl bg-[#12100E] border border-[#26211D]" />
          <div className="h-40 rounded-2xl bg-[#12100E] border border-[#26211D]" />
        </div>
      </div>
    );
  }

  if (notFound || !project) {
    return (
      <div className="min-h-[80vh] flex items-center justify-center p-6">
        <EmptyState
          icon={FolderKanban}
          title="Project not found"
          description="This project may have been removed, archived, or you may not have access."
          action={
            <Link href="/projects">
              <Button variant="secondary" size="md" leftIcon={<ArrowLeft size={14} />}>
                Back to projects
              </Button>
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <ProjectWorkspace
      projectId={project.id}
      projectName={project.name}
      projectDescription={project.description || undefined}
      projectStatus={project.status || "active"}
      projectOwnerId={project.ownerId ?? null}
      initialOrganization={project.organization ?? null}
      initialEpics={epics}
      initialStories={stories}
      initialNotes={notes}
      viewerId={viewerId}
    />
  );
}
