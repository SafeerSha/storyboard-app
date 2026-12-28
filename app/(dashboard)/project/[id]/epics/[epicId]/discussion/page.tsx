import { redirect } from "next/navigation";
import Link from "next/link";
import { headers } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { backendFetchJson, isNestBackendEnabled } from "@/lib/backend-server";
import { EpicFeedbackThread } from "@/components/epics/EpicFeedbackThread";
import { ArrowLeft } from "lucide-react";

export default async function AdminEpicDiscussionPage({
  params,
}: {
  params: Promise<{ id: string; epicId: string }>;
}) {
  const { id: projectId, epicId } = await params;
  
  // Try to get user from middleware headers first
  const headerList = await headers();
  let viewerId = headerList.get("x-user-id");
  let viewerType = headerList.get("x-user-role") as any;

  if (!viewerId && isNestBackendEnabled()) {
    const me = await backendFetchJson<{
      actorType?: string;
      user?: { id: string; role?: string } | null;
    }>("/api/auth/me");
    if (me?.user?.id) {
      viewerId = me.user.id;
      viewerType = me.user.role || me.actorType || "freelancer";
    }
  } else if (!viewerId) {
    // Fallback to supabase auth
    const cookieStore = await cookies();
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_PUBLISHABLE_KEY!,
      {
        cookies: {
          getAll() {
            return cookieStore.getAll();
          },
          setAll(cookiesToSet) {
            // Read-only on pages
          },
        },
      }
    );
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      viewerId = user.id;
      viewerType = "freelancer";
    }
  }

  if (!viewerId) {
    redirect("/login");
  }

  let epic: { id: string; project_id: string; name: string; description?: string | null } | null = null;
  let project: { name?: string | null; owner_id?: string | null } | null = null;

  if (isNestBackendEnabled()) {
    const [projRes, epicsRes] = await Promise.all([
      backendFetchJson<any>(`/api/projects/${projectId}`),
      backendFetchJson<any>(`/api/epics?projectId=${projectId}`),
    ]);
    const p = projRes?.project ?? projRes;
    if (p?.id) {
      project = { name: p.name, owner_id: p.ownerId ?? p.owner_id ?? null };
    }
    const list = Array.isArray(epicsRes) ? epicsRes : (epicsRes?.epics ?? []);
    const found = list.find((e: any) => e.id === epicId);
    if (found) {
      epic = {
        id: found.id,
        project_id: found.projectId ?? found.project_id ?? projectId,
        name: found.name,
        description: found.description ?? null,
      };
    }
  } else {
    const admin = createAdminClient();
    const { data: epicData } = await admin
      .from("epics")
      .select("id, project_id, name, description")
      .eq("id", epicId)
      .maybeSingle();
    epic = epicData;
    if (epicData) {
      const { data: projectData } = await admin
        .from("projects")
        .select("name, owner_id")
        .eq("id", epicData.project_id)
        .maybeSingle();
      project = projectData;
    }
  }

  if (!epic || epic.project_id !== projectId) {
    return (
      <main className="mx-auto max-w-4xl p-6 sm:p-12 text-center">
        <div className="rounded-2xl border border-zinc-200 bg-white p-8 shadow-sm">
          <h2 className="text-xl font-bold text-slate-900">Epic Not Found</h2>
          <p className="mt-2 text-sm text-slate-500">
            The epic you are looking for could not be found or has been removed.
          </p>
          <div className="mt-6">
            <Link
              href={`/project/${projectId}`}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 transition"
            >
              <ArrowLeft size={16} />
              <span>Back to Project</span>
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const isSuperAdmin = viewerType === "super_admin";
  const isOwner = project?.owner_id === viewerId;

  if (!project || (!isOwner && !isSuperAdmin)) {
    redirect("/login");
  }

  return (
    <main className="mx-auto max-w-4xl p-4 sm:p-8">
      {/* Navigation */}
      <div className="mb-6">
        <Link
          href={`/project/${epic.project_id}`}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-900 transition"
        >
          <ArrowLeft size={16} />
          <span>Back to Project</span>
        </Link>
      </div>

      {/* Header */}
      <div className="mb-8 rounded-2xl border border-[rgba(249,115,22,0.2)] bg-gradient-to-br from-[#FCFBFC] to-white p-6 shadow-sm">
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#C2410C]">
            <span>{project?.name || "Project"}</span>
            <span className="text-[rgba(249,115,22,0.3)]">/</span>
            <span>Epic Discussion</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900">{epic.name}</h1>
          {epic.description && (
            <p className="text-sm text-slate-600 mt-1">{epic.description}</p>
          )}
        </div>
      </div>

      {/* Discussion Thread */}
      <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-bold text-slate-900 mb-6">Discussion</h2>
        <EpicFeedbackThread
          epicId={epic.id}
          sectionType="general"
          viewerId={viewerId}
          viewerType={viewerType || "freelancer"}
        />
      </div>
    </main>
  );
}
