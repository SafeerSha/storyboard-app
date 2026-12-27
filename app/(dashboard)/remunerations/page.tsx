"use client";

import { useEffect, useState, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowUpRight,
  BadgeDollarSign,
  Calendar,
  CheckCircle2,
  Clock,
  Plus,
  Receipt,
  Search,
  Trash2,
  TrendingDown,
} from "lucide-react";
import { DashboardHeader } from "@/components/layout/DashboardHeader";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { TableRowSkeleton } from "@/components/ui/Skeleton";
import { toast } from "@/lib/toast";
import {
  RemunerationRecord,
  RemunerationStats,
  formatCurrency,
  getStatusBadgeConfig,
} from "@/lib/types/remuneration";

export default function RemunerationsPage() {
  const router = useRouter();
  const [remunerations, setRemunerations] = useState<RemunerationRecord[]>([]);
  const [stats, setStats] = useState<RemunerationStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "new" | "requested" | "completed">("all");
  const [needsMigration, setNeedsMigration] = useState(false);
  const [deletingRem, setDeletingRem] = useState<RemunerationRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function handleDelete() {
    if (!deletingRem) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/remunerations/${deletingRem.id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to delete remuneration");
      setRemunerations((prev) => prev.filter((r) => r.id !== deletingRem.id));
      setDeletingRem(null);
      toast.success("Remuneration agreement deleted");
    } catch (e: any) {
      toast.error(e.message || "Failed to delete remuneration");
    } finally {
      setDeleting(false);
    }
  }

  useEffect(() => {
    async function fetchData() {
      try {
        const res = await fetch("/api/remunerations");
        if (!res.ok) throw new Error((await res.json()).error || "Failed to load remunerations");
        const data = await res.json();
        setRemunerations(data.remunerations || []);
        setStats(data.stats || null);
        if (data.needsMigration) setNeedsMigration(true);
      } catch (e: any) {
        setError(e.message || "Failed to load data");
      } finally {
        setLoading(false);
      }
    }
    fetchData();
  }, []);

  const filtered = useMemo(() => {
    return remunerations.filter((r) => {
      const matchesStatus = statusFilter === "all" || r.status === statusFilter;
      const q = searchQuery.toLowerCase();
      const matchesSearch =
        !q ||
        r.project?.name?.toLowerCase().includes(q) ||
        r.client?.name?.toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });
  }, [remunerations, searchQuery, statusFilter]);

  const formatDate = (d?: string | null) => {
    if (!d) return "—";
    return new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  };

  const getOverdueLabel = (r: RemunerationRecord) => {
    if (r.status === "completed") return null;
    if (!r.next_due_date) return null;
    const today = new Date().toISOString().split("T")[0];
    if (r.next_due_date < today) return "Overdue";
    const diff = Math.ceil((new Date(r.next_due_date).getTime() - Date.now()) / (1000 * 60 * 60 * 24));
    if (diff <= 3) return `Due in ${diff}d`;
    return null;
  };

  const statCards = [
    {
      label: "Total Remuneration",
      value: formatCurrency(stats?.totalRemuneration || 0),
      icon: BadgeDollarSign,
      color: "text-violet-400",
      bg: "bg-[#12100E] border-violet-500/25",
    },
    {
      label: "Total Received",
      value: formatCurrency(stats?.totalReceived || 0),
      icon: CheckCircle2,
      color: "text-emerald-400",
      bg: "bg-[#12100E] border-emerald-500/25",
    },
    {
      label: "Pending",
      value: formatCurrency(stats?.totalPending || 0),
      icon: Clock,
      color: "text-[#FB923C]",
      bg: "bg-[#12100E] border-[#F97316]/30",
    },
    {
      label: "Overdue",
      value: formatCurrency(stats?.totalOverdue || 0),
      icon: TrendingDown,
      color: "text-rose-400",
      bg: "bg-[#12100E] border-rose-500/25",
    },
  ];

  const statusFilters = [
    { value: "all", label: "All" },
    { value: "new", label: "New" },
    { value: "requested", label: "Requested" },
    { value: "completed", label: "Completed" },
  ] as const;

  return (
    <div className="min-h-screen bg-[#080706]">
      <DashboardHeader
        category="Finance"
        title="Remunerations"
        description="Track client payment schedules, received installments, and proof of payment."
        actions={
          <div className="flex items-center gap-2.5 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-64">
              <Search
                size={14}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500"
              />
              <input
                type="text"
                placeholder="Search project or client..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search remunerations"
                className="h-9 w-full rounded-xl border border-[#26211D] bg-[#080706]/90 pl-9 pr-3.5 text-xs text-zinc-100 placeholder:text-zinc-500 transition focus:border-[#F97316] focus:ring-2 focus:ring-[#F97316]/20 focus:outline-none"
              />
            </div>
            <Button
              variant="primary"
              size="md"
              leftIcon={<Plus size={15} />}
              onClick={() => router.push("/remunerations/new")}
              id="create-remuneration-btn"
            >
              New Remuneration
            </Button>
          </div>
        }
      />

      <main className="mx-auto max-w-[1720px] px-4 py-5 pb-28 sm:px-6 lg:px-8">
        <div className="flex flex-col lg:flex-row lg:items-start gap-5">
          {/* Left Sticky Filter Sidebar */}
          <aside className="w-full lg:w-64 shrink-0 rounded-2xl border border-[#26211D] bg-[#12100E] p-3.5 space-y-4 lg:sticky lg:top-20">
            <div>
              <div className="px-2 pb-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                Status
              </div>
              <div className="flex flex-row flex-wrap lg:flex-col gap-1">
                {statusFilters.map((f) => {
                  const active = statusFilter === f.value;
                  const count =
                    f.value === "all"
                      ? remunerations.length
                      : remunerations.filter((r) => r.status === f.value).length;
                  return (
                    <button
                      key={f.value}
                      type="button"
                      onClick={() => setStatusFilter(f.value)}
                      className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition cursor-pointer lg:w-full ${
                        active
                          ? "bg-[#F97316] text-white shadow-xs"
                          : "text-zinc-400 hover:bg-[#1A1614] hover:text-zinc-100"
                      }`}
                    >
                      <span>{f.label}</span>
                      <span
                        className={`rounded-full px-1.5 py-0.2 text-[10px] font-mono tabular-nums ${
                          active ? "bg-black/20 text-white" : "bg-[#1A1614] text-zinc-400"
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {(searchQuery.trim() || statusFilter !== "all") && (
              <div className="border-t border-[#26211D] pt-3">
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setStatusFilter("all");
                  }}
                  className="w-full rounded-xl border border-[#26211D] bg-[#1A1614] px-3 py-1.5 text-xs font-medium text-zinc-300 hover:border-[#3A322B] hover:text-white transition cursor-pointer"
                >
                  Reset filters
                </button>
              </div>
            )}
          </aside>

          {/* Right Main Content */}
          <section className="flex-1 min-w-0 space-y-4">
            {needsMigration && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 flex gap-3 text-amber-200">
                <AlertCircle size={18} className="shrink-0 mt-0.5 text-amber-400" />
                <div>
                  <p className="text-sm font-semibold">Database setup required</p>
                  <p className="text-xs mt-0.5">
                    Please run <code className="bg-amber-500/20 px-1 rounded">supabase/remuneration_tracking.sql</code> in the Supabase SQL Editor to enable Remuneration Tracking.
                  </p>
                </div>
              </div>
            )}

            {/* Statistics Cards */}
            <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
              {statCards.map((card) => (
                <div key={card.label} className={`rounded-2xl border p-4 ${card.bg}`}>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">{card.label}</span>
                    <card.icon size={16} className={card.color} />
                  </div>
                  <p className={`text-xl sm:text-2xl font-bold ${card.color} tracking-tight tabular-nums`}>{loading ? "—" : card.value}</p>
                </div>
              ))}
            </div>

            {/* Remunerations Tiles */}
            {loading ? (
              <div className="rounded-2xl border border-[#26211D] bg-[#12100E] p-4 space-y-3">
                {Array.from({ length: 4 }).map((_, i) => (
                  <TableRowSkeleton key={i} />
                ))}
              </div>
            ) : error ? (
              <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-8 text-center text-sm text-rose-300">
                {error}
              </div>
            ) : filtered.length === 0 ? (
              <EmptyState
                icon={Receipt}
                title="No remunerations found"
                description={
                  remunerations.length === 0
                    ? "Create your first remuneration to start tracking client payments."
                    : "Try adjusting your search or filter."
                }
                action={
                  remunerations.length === 0 ? (
                    <Button
                      variant="primary"
                      onClick={() => router.push("/remunerations/new")}
                      id="empty-create-rem-btn"
                    >
                      <Plus size={14} className="mr-1.5" />
                      Create First Remuneration
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <div className="space-y-2.5">
                {/* Desktop Column Header */}
                <div className="hidden xl:grid xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1.1fr)_minmax(0,0.9fr)_minmax(0,0.9fr)_minmax(0,0.9fr)_minmax(0,0.9fr)_minmax(0,0.9fr)_minmax(0,0.9fr)_84px] items-center gap-3 px-5 py-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  <span>Project</span>
                  <span>Client</span>
                  <span>Total</span>
                  <span>Received</span>
                  <span>Remaining</span>
                  <span>Type</span>
                  <span>Next Due</span>
                  <span>Status</span>
                  <span className="text-right">Actions</span>
                </div>

                <div className="space-y-2.5">
                  {filtered.map((r) => {
                    const cfg = getStatusBadgeConfig(r.status);
                    const overdueLabel = getOverdueLabel(r);
                    return (
                      <div
                        key={r.id}
                        onClick={() => router.push(`/remunerations/${r.id}`)}
                        className="flex flex-col xl:grid xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1.1fr)_minmax(0,0.9fr)_minmax(0,0.9fr)_minmax(0,0.9fr)_minmax(0,0.9fr)_minmax(0,0.9fr)_minmax(0,0.9fr)_84px] xl:items-center gap-3 rounded-2xl border border-[#26211D] bg-[#12100E] px-4 py-3.5 xl:px-5 hover:border-[#3A322B] hover:bg-[#171411] transition cursor-pointer"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-sm text-white truncate">
                            {r.project?.name || "—"}
                          </p>
                          <p className="xl:hidden text-xs text-zinc-400 mt-0.5">
                            {r.client?.name || "No client"}
                          </p>
                        </div>
                        <p className="hidden xl:block text-sm text-zinc-300 truncate">
                          {r.client?.name || <span className="text-zinc-500 italic">No client</span>}
                        </p>
                        <p className="font-semibold text-sm text-zinc-100 tabular-nums whitespace-nowrap">
                          {formatCurrency(r.total_amount || 0, r.currency)}
                        </p>
                        <p className="text-sm text-emerald-400 font-medium tabular-nums whitespace-nowrap">
                          {formatCurrency(r.received_amount || 0, r.currency)}
                        </p>
                        <p className="text-sm text-zinc-300 tabular-nums whitespace-nowrap">
                          {formatCurrency(r.remaining_amount || 0, r.currency)}
                        </p>
                        <div className="whitespace-nowrap">
                          <span className="rounded-full border border-[#26211D] bg-[#1A1614] px-2.5 py-0.5 text-[11px] font-medium text-zinc-300 capitalize">
                            {r.payment_method === "single" ? "Single" : "Installments"}
                          </span>
                        </div>
                        <div className="whitespace-nowrap">
                          {overdueLabel ? (
                            <div className="flex items-center gap-1">
                              <Calendar size={12} className="text-rose-400" />
                              <span className="text-xs font-medium text-rose-400">{overdueLabel}</span>
                            </div>
                          ) : (
                            <span className="text-zinc-400 text-xs">{formatDate(r.next_due_date)}</span>
                          )}
                        </div>
                        <div className="whitespace-nowrap">
                          <span className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${cfg.bg}`}>
                            <span className={`h-1.5 w-1.5 rounded-full ${cfg.indicator}`} />
                            {cfg.label}
                          </span>
                        </div>
                        <div className="flex items-center justify-end gap-2 whitespace-nowrap">
                          <Link
                            href={`/remunerations/${r.id}`}
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1 text-xs font-medium text-[#FB923C] hover:underline"
                          >
                            View <ArrowUpRight size={12} />
                          </Link>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDeletingRem(r);
                            }}
                            className="p-1 rounded text-zinc-400 hover:text-rose-400 hover:bg-rose-500/15 transition-colors cursor-pointer"
                            title="Delete remuneration"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>
        </div>
      </main>

      {/* Delete Confirmation Modal */}
      {deletingRem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-in fade-in duration-150">
          <div className="rounded-2xl border border-zinc-800 bg-[#12100E] shadow-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-500/15 text-rose-400 shrink-0">
                <Trash2 size={20} />
              </div>
              <div>
                <h2 className="font-semibold text-zinc-100 text-base">Delete Remuneration?</h2>
                <p className="text-xs text-zinc-400">This action cannot be undone</p>
              </div>
            </div>

            <p className="text-xs text-zinc-300 leading-relaxed">
              Are you sure you want to permanently delete the remuneration agreement for{" "}
              <strong className="text-zinc-100">{deletingRem.project?.name || "this project"}</strong>? All associated payment requests, logs, and splits will be deleted.
            </p>

            <div className="flex justify-end gap-2.5 pt-2">
              <Button variant="secondary" onClick={() => setDeletingRem(null)} disabled={deleting}>
                Cancel
              </Button>
              <Button
                variant="danger-solid"
                onClick={handleDelete}
                disabled={deleting}
                isLoading={deleting}
              >
                Delete Agreement
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
