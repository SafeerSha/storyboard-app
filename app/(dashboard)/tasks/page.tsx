"use client";

import { useEffect, useState } from "react";
import { DashboardHeader } from "@/components/layout/DashboardHeader";
import { TasksWorkspace } from "@/components/tasks/TasksWorkspace";
import type { Task } from "@/lib/types/task";

function normalizeTask(raw: Record<string, any>): Task {
  return {
    id: String(raw.id),
    project_id: String(raw.project_id ?? raw.projectId ?? ""),
    story_id: (raw.story_id ?? raw.storyId ?? null) as string | null,
    title: String(raw.title ?? ""),
    description: String(raw.description ?? ""),
    status: (raw.status ?? "todo") as Task["status"],
    priority: (raw.priority ?? "medium") as Task["priority"],
    category: (raw.category ?? "general") as Task["category"],
    assignees: Array.isArray(raw.assignees) ? raw.assignees : [],
    due_date: (raw.due_date ?? raw.dueDate ?? null) as string | null,
    assignee_id: (raw.assignee_id ?? raw.assigneeId ?? null) as string | null,
    assignee_type: (raw.assignee_type ?? raw.assigneeType ?? null) as Task["assignee_type"],
    assignee_name: (raw.assignee_name ?? raw.assigneeName ?? null) as string | null,
    assignee_email: (raw.assignee_email ?? raw.assigneeEmail ?? null) as string | null,
    created_by_id: (raw.created_by_id ?? raw.createdById ?? null) as string | null,
    created_by_type: (raw.created_by_type ?? raw.createdByType ?? "freelancer") as Task["created_by_type"],
    created_by_name: (raw.created_by_name ?? raw.createdByName ?? null) as string | null,
    created_at: String(raw.created_at ?? raw.createdAt ?? ""),
    updated_at: String(raw.updated_at ?? raw.updatedAt ?? ""),
    project: raw.project ?? raw.projects ?? null,
    story: raw.story ?? raw.stories ?? null,
    notes_count: Number(raw.notes_count ?? raw.notesCount ?? raw._count?.notes ?? 0),
    attachments_count: Number(raw.attachments_count ?? raw.attachmentsCount ?? raw._count?.attachments ?? 0),
    total_logged_seconds: Number(raw.total_logged_seconds ?? raw.totalLoggedSeconds ?? 0),
  };
}

export default function TasksPage() {
  const [loading, setLoading] = useState(true);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [projects, setProjects] = useState<Array<{ id: string; name: string }>>([]);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      try {
        const [projRes, tasksRes] = await Promise.all([
          fetch("/api/projects"),
          fetch("/api/tasks"),
        ]);
        if (!active) return;

        if (projRes.ok) {
          const pJson = await projRes.json();
          const list = Array.isArray(pJson) ? pJson : Array.isArray(pJson?.projects) ? pJson.projects : [];
          setProjects(list.map((p: any) => ({ id: String(p.id), name: String(p.name ?? "") })));
        }
        if (tasksRes.ok) {
          const tJson = await tasksRes.json();
          const list = Array.isArray(tJson) ? tJson : Array.isArray(tJson?.tasks) ? tJson.tasks : [];
          setTasks(list.map(normalizeTask));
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

  return (
    <div className="w-full min-h-screen lg:h-screen lg:overflow-hidden lg:flex lg:flex-col">
      <div className="shrink-0">
        <DashboardHeader
          eyebrow="WORKSPACE"
          title="To-Do Tasks"
          description="Manage and assign project tasks across teams, clients, and user stories."
        />
      </div>

      <main className="w-full max-w-[1720px] mx-auto px-4 sm:px-6 lg:px-8 py-5 pb-28 lg:pb-4 lg:flex-1 lg:min-h-0 lg:overflow-hidden">
        {loading ? (
          <div className="space-y-4 animate-pulse">
            <div className="h-12 w-full rounded-xl bg-[#12100E] border border-[#26211D]" />
            <div className="h-64 w-full rounded-2xl bg-[#12100E] border border-[#26211D]" />
          </div>
        ) : (
          <TasksWorkspace initialTasks={tasks} initialProjects={projects} />
        )}
      </main>
    </div>
  );
}
