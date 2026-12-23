"use client";

import { useEffect, useState } from "react";
import { AdminMeetingsWorkspace } from "@/components/meetings/AdminMeetingsWorkspace";

export default function MeetingsPage() {
  const [loading, setLoading] = useState(true);
  const [projects, setProjects] = useState<Array<{ id: string; name: string; description?: string | null }>>([]);
  const [meetings, setMeetings] = useState<any[]>([]);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      try {
        const [projRes, meetRes] = await Promise.all([
          fetch("/api/projects"),
          fetch("/api/meetings"),
        ]);
        if (!active) return;

        if (projRes.ok) {
          const pJson = await projRes.json();
          const list = Array.isArray(pJson) ? pJson : Array.isArray(pJson?.projects) ? pJson.projects : [];
          setProjects(
            list.map((p: any) => ({
              id: String(p.id),
              name: String(p.name ?? ""),
              description: p.description ?? null,
            }))
          );
        }
        if (meetRes.ok) {
          const mJson = await meetRes.json();
          const list = Array.isArray(mJson) ? mJson : Array.isArray(mJson?.meetings) ? mJson.meetings : [];
          setMeetings(
            list.map((m: any) => ({
              ...m,
              project_id: m.project_id ?? m.projectId,
              start_at: m.start_at ?? m.startAt,
              end_at: m.end_at ?? m.endAt,
              meeting_url: m.meeting_url ?? m.meetingUrl,
              projectName: m.projectName ?? m.project?.name ?? m.projects?.name ?? "Project Meeting",
            }))
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <main className="mx-auto max-w-[1720px] px-4 py-6 sm:px-6 lg:px-8 space-y-5 animate-pulse">
        <div className="h-14 w-full rounded-xl bg-[#12100E] border border-[#26211D]" />
        <div className="h-72 w-full rounded-2xl bg-[#12100E] border border-[#26211D]" />
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#F8F9FB]">
      <AdminMeetingsWorkspace
        initialProjects={projects}
        initialMeetings={meetings}
      />
    </main>
  );
}
