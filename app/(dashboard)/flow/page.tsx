"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { ProjectFlowMap } from "@/components/overview/ProjectFlowMap";
import type { OverviewProject } from "@/components/overview/OverviewWorkspace";

export default function FlowMapPage() {
  const router = useRouter();
  const [projects, setProjects] = useState<OverviewProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/overview", { cache: "no-store", headers: { "x-skip-loader": "1" } })
      .then(async (res) => {
        if (res.status === 401) {
          router.replace("/login");
          return null;
        }
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || "Failed to load projects");
        return Array.isArray(data?.projects) ? data.projects : [];
      })
      .then((rows) => {
        if (!active || !rows) return;
        setProjects(
          rows.map((p: Record<string, unknown>) => ({
            id: String(p.id),
            name: String(p.name ?? "Untitled Project"),
            description: String(p.description ?? ""),
            status: String(p.status ?? "active"),
            created_at: String(p.created_at ?? p.createdAt ?? ""),
            updated_at: String(p.updated_at ?? p.updatedAt ?? ""),
            total: 0,
            approved: 0,
            review: 0,
            changesRequested: 0,
            epics: 0,
            epicList: [],
          })),
        );
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Could not load projects.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [router]);

  if (loading) {
    return (
      <div className="flex min-h-screen w-full items-center justify-center bg-[#0B0907] text-xs text-stone-400 gap-2">
        <Loader2 size={18} className="animate-spin text-orange-400" />
        <span>Loading Live Flow Map...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex min-h-screen w-full items-center justify-center bg-[#0B0907] p-6">
        <div className="rounded-xl border border-rose-500/35 bg-rose-500/15 px-4 py-3 text-sm text-rose-300">
          {error}
        </div>
      </div>
    );
  }

  return (
    <div className="w-full h-screen overflow-hidden">
      <ProjectFlowMap projects={projects} />
    </div>
  );
}
