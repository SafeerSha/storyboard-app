import React from "react";
import { redirect } from "next/navigation";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  Bookmark,
  CheckCircle2,
  Clock,
  Coins,
  FileText,
  FolderKanban,
  Layers,
  ListTodo,
} from "lucide-react";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthenticatedClient } from "@/lib/client-session";
import { backendFetchJson, isNestBackendEnabled } from "@/lib/backend-server";
import { Button } from "@/components/ui/Button";
import { ClientStoryCard, type EnrichedClientStory } from "@/components/clients/ClientStoryCard";
import type { Story, Epic } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function ClientOverviewPage() {
  let project: { name?: string | null; description?: string | null } | null = null;
  let total = 0;
  let approved = 0;
  let changes = 0;
  let needsAction = 0;
  let sharedNotesCount = 0;
  let epics: Epic[] = [];
  const epicStats: Record<string, { total: number; approved: number }> = {};
  let clientQuotation: any = null;

  if (isNestBackendEnabled()) {
    const me = await backendFetchJson<{
      actorType?: string;
      user?: { id?: string; name?: string | null; isPasswordChanged?: boolean } | null;
    }>("/api/auth/me");
    if (!me?.user?.id || me.actorType !== "client") redirect("/login");
    if (me.user.isPasswordChanged === false) redirect("/client/set-password");

    const [projRes, storiesRes, notesRes, estRes] = await Promise.all([
      backendFetchJson<any>("/api/client/project"),
      backendFetchJson<any[]>("/api/client/stories"),
      backendFetchJson<any[]>("/api/client/notes"),
      backendFetchJson<{ estimates?: any[] }>("/api/client/estimates"),
    ]);

    project = projRes ? { name: projRes.name, description: projRes.description } : null;
    epics = Array.isArray(projRes?.epics) ? (projRes.epics as Epic[]) : [];
    const allStories = Array.isArray(storiesRes) ? storiesRes : [];
    const notesList = Array.isArray(notesRes) ? notesRes : [];
    sharedNotesCount = notesList.filter((n) => n?.status !== "archived").length;
    clientQuotation = Array.isArray(estRes?.estimates) ? (estRes.estimates[0] ?? null) : null;

    total = allStories.length;
    for (const s of allStories) {
      const isApproved =
        s.clientReviewStatus === "approved" ||
        s.client_review_status === "approved" ||
        s.status === "approved";
      const isChanges =
        s.clientReviewStatus === "changes_requested" ||
        s.client_review_status === "changes_requested" ||
        s.status === "changes_requested";
      if (isApproved) approved += 1;
      else needsAction += 1;
      if (isChanges) changes += 1;

      const k = s.epicId || s.epic_id || "uncategorized";
      if (!epicStats[k]) epicStats[k] = { total: 0, approved: 0 };
      epicStats[k].total += 1;
      if (isApproved) epicStats[k].approved += 1;
    }
  } else {
    const client = await getAuthenticatedClient({ allowPendingPasswordChange: true });
    if (!client) redirect("/login");
    if (!client.is_password_changed) redirect("/client/set-password");

    const db = createAdminClient();

    // Parallel server queries for Overview
    const [
      { data: projectData },
      { count: totalStoriesCount },
      { count: approvedStoriesCount },
      { count: changesRequestedCount },
      { count: needsActionCount },
      { data: epicsData },
      { data: storyEpicMap },
      { data: quotationData },
      sharedNotesRes,
    ] = await Promise.all([
      db
        .from("projects")
        .select("name, description")
        .eq("id", client.project_id)
        .single(),
      db
        .from("stories")
        .select("id", { count: "exact", head: true })
        .eq("project_id", client.project_id),
      db
        .from("stories")
        .select("id", { count: "exact", head: true })
        .eq("project_id", client.project_id)
        .or("client_review_status.eq.approved,status.eq.approved"),
      db
        .from("stories")
        .select("id", { count: "exact", head: true })
        .eq("project_id", client.project_id)
        .or("client_review_status.eq.changes_requested,status.eq.changes_requested"),
      db
        .from("stories")
        .select("id", { count: "exact", head: true })
        .eq("project_id", client.project_id)
        .neq("client_review_status", "approved")
        .neq("status", "approved"),
      db
        .from("epics")
        .select("id, name, description, created_at")
        .eq("project_id", client.project_id)
        .order("created_at", { ascending: false }),
      db
        .from("stories")
        .select("id, epic_id, status, client_review_status")
        .eq("project_id", client.project_id),
      db
        .from("remuneration_estimates")
        .select("id, currency, final_amount, final_total_hours, project_summary, updated_at, created_at")
        .eq("project_id", client.project_id)
        .order("created_at", { ascending: false }),
      db
        .from("project_notes")
        .select("id", { count: "exact", head: true })
        .eq("project_id", client.project_id)
        .eq("is_client_visible", true)
        .neq("status", "archived"),
    ]);

    project = projectData;
    sharedNotesCount = sharedNotesRes?.count ?? 0;
    total = totalStoriesCount ?? 0;
    approved = approvedStoriesCount ?? 0;
    changes = changesRequestedCount ?? 0;
    needsAction = needsActionCount ?? 0;
    epics = (epicsData || []) as Epic[];

    (storyEpicMap || []).forEach((s) => {
      const k = s.epic_id || "uncategorized";
      if (!epicStats[k]) epicStats[k] = { total: 0, approved: 0 };
      epicStats[k].total += 1;
      if (s.client_review_status === "approved" || s.status === "approved") {
        epicStats[k].approved += 1;
      }
    });

    clientQuotation = (quotationData || []).find((est: any) => {
      const pub = est.project_summary?.publishing;
      if (!pub || pub.status === "draft") return false;
      return Array.isArray(pub.published_to_client_ids) && pub.published_to_client_ids.includes(client.id);
    });
  }

  const progressPercent = total ? Math.round((approved / total) * 100) : 0;
  const projectName = project?.name || "Project Requirements";
  const quotationStatus = clientQuotation?.project_summary?.publishing?.status || "published";

  return (
    <div className="min-h-screen pb-16">
      {/* Top Banner / Project Summary Card */}
      <div className="border-b border-[rgba(15,23,42,0.08)] bg-white/60 backdrop-blur-[20px] px-4 py-6 sm:px-8 sm:py-8">
        <div className="mx-auto max-w-[1720px] space-y-6">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-[rgba(249,115,22,0.10)] px-2.5 py-0.5 text-[11px] font-semibold text-[#C2410C] border border-[rgba(249,115,22,0.18)] mb-2 uppercase tracking-wider">
                <FolderKanban size={12} className="text-[#F97316]" />
                <span>Client Review Portal</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0F172A]">
                {projectName}
              </h1>
              {project?.description && (
                <p className="mt-1 text-sm text-[#334155] max-w-2xl leading-relaxed">
                  {project.description}
                </p>
              )}
            </div>

            {/* Overall Progress Indicator */}
            <div className="flex items-center gap-3">
              <div className="rounded-2xl border border-[rgba(249,115,22,0.22)] bg-gradient-to-br from-white/90 to-[#FDFBF7] p-4 shadow-[0_4px_20px_rgba(249,115,22,0.08)] min-w-[200px]">
                <div className="flex items-center justify-between text-xs font-semibold text-[#C2410C] mb-1.5">
                  <span>Sign-Off Progress</span>
                  <span className="text-sm font-bold text-[#0F172A]">{progressPercent}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[rgba(15,23,42,0.08)]">
                  <div
                    className="h-full rounded-full bg-[#F97316] transition-all duration-500"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
                <div className="mt-2 flex items-center justify-between text-[11px] text-[#334155] font-medium">
                  <span>{approved} of {total} stories signed off</span>
                  {changes > 0 && (
                    <span className="text-rose-600 font-semibold">{changes} changes</span>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Main Container */}
      <div className="mx-auto max-w-[1720px] px-4 py-6 sm:px-8 space-y-8">
        {/* Project Quotation Hero Card (if published) */}
        {clientQuotation && (
          <div className="rounded-2xl border border-[rgba(249,115,22,0.3)] bg-gradient-to-r from-amber-50/70 via-white to-amber-50/40 p-5 sm:p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-[#F97316]/15 text-[#C2410C] flex items-center justify-center shrink-0 mt-0.5">
                <Coins className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#C2410C] bg-[#F97316]/15 px-2 py-0.5 rounded-full">
                    Official Quotation Available
                  </span>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      quotationStatus === "approved"
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        : quotationStatus === "negotiating"
                        ? "bg-amber-50 text-amber-700 border border-amber-200"
                        : "bg-blue-50 text-blue-700 border border-blue-200"
                    }`}
                  >
                    {quotationStatus === "approved"
                      ? "✓ Approved"
                      : quotationStatus === "negotiating"
                      ? "Discussion in Progress"
                      : "Pending Review"}
                  </span>
                </div>
                <h3 className="text-base font-bold text-zinc-900">
                  {clientQuotation.final_amount
                    ? `${clientQuotation.currency} ${Number(clientQuotation.final_amount).toLocaleString()}`
                    : "Fee Proposal"}{" "}
                  • {clientQuotation.final_total_hours} Billable Hours
                </h3>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Review the deliverables scope, discuss individual items, or approve the commercial proposal.
                </p>
              </div>
            </div>
            <Link
              href="/client/estimate"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold text-white bg-[#F97316] hover:bg-[#9f7d3a] transition shrink-0 shadow-sm"
            >
              <span>Review Quotation</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        )}

        {/* Shared Meeting & Discussion Notes Banner */}
        {sharedNotesCount > 0 && (
          <div className="rounded-2xl border border-[rgba(249,115,22,0.22)] bg-gradient-to-r from-amber-50/40 via-white to-amber-50/20 p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-[rgba(249,115,22,0.12)] text-[#C2410C] flex items-center justify-center shrink-0 mt-0.5 border border-[rgba(249,115,22,0.2)]">
                <FileText className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#C2410C] bg-[#F97316]/15 px-2 py-0.5 rounded-full">
                    {sharedNotesCount} Shared {sharedNotesCount === 1 ? "Note" : "Notes"}
                  </span>
                  <span className="text-[11px] font-medium text-[#334155]">
                    From discussions &amp; calls
                  </span>
                </div>
                <h3 className="text-sm sm:text-base font-bold text-[#0F172A]">
                  Meeting &amp; Discussion Notes
                </h3>
                <p className="text-xs text-[#334155] mt-0.5 max-w-xl">
                  Your project team has published discussion notes, call summaries, and requirement decisions for your review.
                </p>
              </div>
            </div>
            <Link
              href="/client/notes"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold text-[#C2410C] bg-white border border-[rgba(249,115,22,0.3)] hover:bg-[#F8F9FB] transition shrink-0 shadow-2xs"
            >
              <span>View Meeting Notes</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        )}

        {/* Quick Review Navigation Cards */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Needs Your Action Card */}
          <Link
            href="/client/reviews"
            className="group rounded-2xl border border-[rgba(15,23,42,0.08)] bg-white/80 p-5 shadow-xs hover:border-[#F97316]/30 hover:shadow-md transition backdrop-blur-sm"
          >
            <div className="flex items-center justify-between mb-3">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-[rgba(249,115,22,0.14)] text-[#C2410C]">
                <ListTodo size={20} />
              </div>
              <span className="text-xl font-bold text-[#0F172A] group-hover:text-[#C2410C] transition-colors">
                {needsAction}
              </span>
            </div>
            <h3 className="text-sm font-bold text-[#0F172A] group-hover:text-[#C2410C] transition-colors">
              Needs Your Action
            </h3>
            <p className="mt-1 text-xs text-[#334155] line-clamp-2">
              Stories awaiting your review, feedback, or sign-off.
            </p>
          </Link>
          {/* Changes Requested Card */}
          <Link
            href="/client/changes"
            className="group rounded-2xl border border-[rgba(15,23,42,0.08)] bg-white/80 p-5 shadow-xs hover:border-[#F97316]/30 hover:shadow-md transition backdrop-blur-sm"
          >
            <div className="flex items-center justify-between mb-3">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-rose-50 text-rose-600 border border-rose-100">
                <AlertCircle size={20} />
              </div>
              <span className="text-xl font-bold text-[#0F172A] group-hover:text-[#C2410C] transition-colors">
                {changes}
              </span>
            </div>
            <h3 className="text-sm font-bold text-[#0F172A] group-hover:text-[#C2410C] transition-colors">
              Changes Requested
            </h3>
            <p className="mt-1 text-xs text-[#334155] line-clamp-2">
              Stories where revisions were requested and team updates need sign-off.
            </p>
          </Link>

          {/* Approved Stories Card */}
          <Link
            href="/client/approved"
            className="group rounded-2xl border border-[rgba(15,23,42,0.08)] bg-white/80 p-5 shadow-xs hover:border-[#F97316]/30 hover:shadow-md transition backdrop-blur-sm"
          >
            <div className="flex items-center justify-between mb-3">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-100">
                <CheckCircle2 size={20} />
              </div>
              <span className="text-xl font-bold text-[#0F172A] group-hover:text-[#C2410C] transition-colors">
                {approved}
              </span>
            </div>
            <h3 className="text-sm font-bold text-[#0F172A] group-hover:text-[#C2410C] transition-colors">
              Approved Stories
            </h3>
            <p className="mt-1 text-xs text-[#334155] line-clamp-2">
              Complete catalog of signed-off features and acceptance criteria.
            </p>
          </Link>

          {/* All Stories Card */}
          <Link
            href="/client/stories"
            className="group rounded-2xl border border-[rgba(15,23,42,0.08)] bg-white/80 p-5 shadow-xs hover:border-[#F97316]/30 hover:shadow-md transition backdrop-blur-sm"
          >
            <div className="flex items-center justify-between mb-3">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-[rgba(249,115,22,0.12)] text-[#C2410C] border border-[rgba(249,115,22,0.18)]">
                <Layers size={20} />
              </div>
              <span className="text-xl font-bold text-[#0F172A] group-hover:text-[#C2410C] transition-colors">
                {total}
              </span>
            </div>
            <h3 className="text-sm font-bold text-[#0F172A] group-hover:text-[#C2410C] transition-colors">
              All Stories Directory
            </h3>
            <p className="mt-1 text-xs text-[#334155] line-clamp-2">
              Full requirements catalog grouped by Epics with search and filters.
            </p>
          </Link>
        </section>

        {/* Project Epics Overview Grid */}
        {epics.length > 0 && (
          <section className="space-y-4">
            <div className="flex items-center justify-between border-b border-[rgba(15,23,42,0.08)] pb-3">
              <div>
                <h2 className="text-lg font-bold text-[#0F172A] tracking-tight">
                  Project Epics
                </h2>
                <p className="text-xs text-[#334155]">
                  High-level functional modules and their sign-off progress.
                </p>
              </div>
              <Link href="/client/stories">
                <Button
                  variant="secondary"
                  size="sm"
                  className="text-xs font-semibold text-[#C2410C]"
                >
                  View by Epic
                </Button>
              </Link>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {epics.map((epic) => {
                const stats = epicStats[epic.id] || { total: 0, approved: 0 };
                const pct = stats.total ? Math.round((stats.approved / stats.total) * 100) : 0;

                return (
                  <Link
                    key={epic.id}
                    href={`/client/stories?epicId=${epic.id}`}
                    className="group rounded-2xl border border-[rgba(15,23,42,0.08)] bg-white/80 p-5 shadow-xs hover:border-[#F97316]/30 hover:shadow-md transition backdrop-blur-sm flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-[#C2410C] mb-1.5">
                        <Bookmark size={13} className="text-[#F97316]" />
                        <span className="uppercase tracking-wider text-[10px]">Epic</span>
                      </div>
                      <h3 className="text-sm font-bold text-[#0F172A] group-hover:text-[#C2410C] transition-colors truncate">
                        {epic.name}
                      </h3>
                      {epic.description && (
                        <p className="mt-1 text-xs text-[#334155] line-clamp-2">
                          {epic.description}
                        </p>
                      )}
                    </div>

                    <div className="mt-4 pt-3 border-t border-[rgba(15,23,42,0.06)]">
                      <div className="flex items-center justify-between text-xs font-medium text-[#334155] mb-1">
                        <span>{stats.approved} of {stats.total} approved</span>
                        <span className="font-semibold text-[#0F172A]">{pct}%</span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-100">
                        <div
                          className="h-full rounded-full bg-[#F97316] transition-all duration-300"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
