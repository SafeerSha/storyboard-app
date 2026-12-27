"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  AlertCircle,
  Archive,
  ArrowUpDown,
  Compass,
  Filter,
  Flame,
  FolderKanban,
  Lightbulb,
  Plus,
  Search,
  Sparkles,
} from "lucide-react";
import { DashboardHeader } from "@/components/layout/DashboardHeader";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { InboxCard } from "@/components/inbox/InboxCard";
import { CaptureIdeaModal } from "@/components/inbox/CaptureIdeaModal";
import { ConvertToProjectModal } from "@/components/inbox/ConvertToProjectModal";
import { toast } from "@/lib/toast";
import type { InboxItemPriority, InboxItemStatus, InboxItemType, ProjectInboxItem } from "@/lib/types";

const CATEGORY_TABS: Array<{ id: string; label: string; icon?: string }> = [
  { id: "all", label: "All Items" },
  { id: "idea", label: "Ideas", icon: "🧠" },
  { id: "upcoming_project", label: "Upcoming", icon: "📱" },
  { id: "research", label: "Research", icon: "🔬" },
  { id: "opportunity", label: "Opportunities", icon: "⚡" },
  { id: "experiment", label: "Experiments", icon: "🧪" },
  { id: "archived", label: "Archived", icon: "📦" },
];

export default function ProjectInboxPage() {
  const [items, setItems] = useState<ProjectInboxItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [activeTab, setActiveTab] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [sortBy, setSortBy] = useState("updated_at");

  const [captureOpen, setCaptureOpen] = useState(false);
  const [convertingItem, setConvertingItem] = useState<ProjectInboxItem | null>(null);
  const [itemToDelete, setItemToDelete] = useState<ProjectInboxItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadItems = async () => {
    setLoading(true);
    setError("");
    try {
      // If archived tab is selected, request archived; otherwise get all
      const statusParam = activeTab === "archived" ? "archived" : "all";
      const res = await fetch(`/api/inbox?status=${statusParam}&sort=${sortBy}`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to load Project Inbox.");
      }
      setItems(data.items || []);
    } catch (err: any) {
      setError(err.message || "Unable to load your inbox.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadItems();
  }, [activeTab, sortBy]);

  // Metric counts
  const metrics = useMemo(() => {
    const active = items.filter((i) => i.status !== "archived");
    const highPriority = active.filter((i) => i.priority === "high").length;
    const researchNeeded = active.filter(
      (i) => i.status === "researching" || i.type === "research"
    ).length;
    const upcomingCount = active.filter((i) => i.type === "upcoming_project").length;

    return {
      totalActive: active.length,
      highPriority,
      researchNeeded,
      upcomingCount,
    };
  }, [items]);

  // Filtered items
  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      // Tab filter
      if (activeTab === "archived") {
        if (item.status !== "archived") return false;
      } else {
        if (item.status === "archived") return false;
        if (activeTab !== "all" && item.type !== activeTab) return false;
      }

      // Priority filter
      if (priorityFilter !== "all" && item.priority !== priorityFilter) {
        return false;
      }

      // Search query
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase();
        const inTitle = item.title?.toLowerCase().includes(query);
        const inDesc = item.description?.toLowerCase().includes(query);
        const inNotes = item.notes?.toLowerCase().includes(query);
        if (!inTitle && !inDesc && !inNotes) return false;
      }

      return true;
    });
  }, [items, activeTab, priorityFilter, searchQuery]);

  // Quick actions on cards
  const handleArchiveToggle = async (item: ProjectInboxItem) => {
    const newStatus: InboxItemStatus = item.status === "archived" ? "inbox" : "archived";
    try {
      const res = await fetch(`/api/inbox/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
      const data = await res.json();
      if (res.ok && data.item) {
        setItems((prev) => prev.map((i) => (i.id === item.id ? data.item : i)));
        toast.success(newStatus === "archived" ? "Idea archived" : "Idea restored");
      } else {
        toast.error("Unable to update idea", { description: data?.error || "Failed to update item status." });
      }
    } catch {
      toast.error("Unable to update idea", { description: "An unexpected error occurred." });
    }
  };

  const handleConfirmDelete = async () => {
    if (!itemToDelete) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/inbox/${itemToDelete.id}`, { method: "DELETE" });
      if (res.ok) {
        setItems((prev) => prev.filter((i) => i.id !== itemToDelete.id));
        toast.success("Idea deleted");
        setItemToDelete(null);
      } else {
        const data = await res.json().catch(() => ({}));
        toast.error("Unable to delete idea", { description: data?.error || "Failed to delete idea." });
      }
    } catch {
      toast.error("Unable to delete idea", { description: "An unexpected network error occurred." });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div>
      <DashboardHeader
        eyebrow="PERSONAL WORKSPACE"
        title="Project Inbox"
        description="Ideas, opportunities, and things worth exploring before they become formal projects."
        badge={
          <div className="hidden lg:flex items-center gap-1.5 ml-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#26211D] bg-[#1A1614]/80 px-2.5 py-1 text-[11px] font-medium text-zinc-300 tabular-nums">
              <span className="font-bold text-white">{metrics.totalActive}</span>
              <span className="text-zinc-400">Active</span>
            </span>
            {metrics.researchNeeded > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-purple-500/25 bg-purple-500/10 px-2.5 py-1 text-[11px] font-medium text-purple-300 tabular-nums">
                <span className="font-bold">{metrics.researchNeeded}</span>
                <span className="text-purple-300/80">Research</span>
              </span>
            )}
          </div>
        }
        actions={
          <div className="flex items-center gap-2.5 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-64">
              <Search
                size={14}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search ideas, notes, concepts..."
                aria-label="Search inbox ideas"
                className="h-9 w-full rounded-xl border border-[#26211D] bg-[#080706]/90 pl-9 pr-3.5 text-xs text-zinc-100 placeholder:text-zinc-500 transition focus:border-[#F97316] focus:ring-2 focus:ring-[#F97316]/20 focus:outline-none"
              />
            </div>
            <Button
              variant="primary"
              size="md"
              leftIcon={<Plus size={15} />}
              onClick={() => setCaptureOpen(true)}
            >
              Capture idea
            </Button>
          </div>
        }
      />

      <main className="mx-auto max-w-[1720px] px-4 py-5 pb-28 sm:px-6 lg:px-8">
        <div className="flex flex-col lg:flex-row lg:items-start gap-5">
          {/* Left Sticky Filter Sidebar */}
          <aside className="w-full lg:w-64 shrink-0 rounded-2xl border border-[#26211D] bg-[#12100E] p-3.5 space-y-5 lg:sticky lg:top-20">
            <div>
              <div className="px-2 pb-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                Categories
              </div>
              <div className="flex flex-row flex-wrap lg:flex-col gap-1">
                {CATEGORY_TABS.map((tab) => {
                  const active = activeTab === tab.id;
                  const count =
                    tab.id === "all"
                      ? items.filter((i) => i.status !== "archived").length
                      : tab.id === "archived"
                      ? items.filter((i) => i.status === "archived").length
                      : items.filter((i) => i.status !== "archived" && i.type === tab.id).length;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition cursor-pointer lg:w-full ${
                        active
                          ? "bg-[#F97316] text-white shadow-xs"
                          : "text-zinc-400 hover:bg-[#1A1614] hover:text-zinc-100"
                      }`}
                    >
                      <span className="inline-flex items-center gap-2 truncate">
                        {tab.icon && <span className="text-xs leading-none">{tab.icon}</span>}
                        <span className="truncate">{tab.label}</span>
                      </span>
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

            <div className="border-t border-[#26211D] pt-4 space-y-3">
              <div>
                <label
                  htmlFor="inbox-priority-filter"
                  className="block px-1 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500"
                >
                  Priority
                </label>
                <select
                  id="inbox-priority-filter"
                  value={priorityFilter}
                  onChange={(e) => setPriorityFilter(e.target.value)}
                  className="h-9 w-full rounded-xl border border-[#26211D] bg-[#080706] px-3 text-xs font-medium text-zinc-200 outline-none transition focus:border-[#F97316] cursor-pointer"
                >
                  <option value="all">All Priorities</option>
                  <option value="high">High Priority</option>
                  <option value="medium">Medium Priority</option>
                  <option value="low">Low Priority</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="inbox-sort-filter"
                  className="block px-1 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500"
                >
                  Sort By
                </label>
                <select
                  id="inbox-sort-filter"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  className="h-9 w-full rounded-xl border border-[#26211D] bg-[#080706] px-3 text-xs font-medium text-zinc-200 outline-none transition focus:border-[#F97316] cursor-pointer"
                >
                  <option value="updated_at">Recently Updated</option>
                  <option value="created_at">Recently Captured</option>
                  <option value="priority">Priority Order</option>
                  <option value="status">Status</option>
                </select>
              </div>
            </div>

            {(searchQuery.trim() || priorityFilter !== "all" || activeTab !== "all" || sortBy !== "updated_at") && (
              <div className="border-t border-[#26211D] pt-3">
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setPriorityFilter("all");
                    setActiveTab("all");
                    setSortBy("updated_at");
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
            {/* Balanced Dark Metrics Strip */}
            <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
              <div className="flex items-center justify-between rounded-xl border border-[#26211D] bg-[#12100E] px-4 py-3.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">Active Concepts</span>
                <span className="text-xl font-bold text-white tabular-nums">{metrics.totalActive}</span>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-amber-500/25 bg-amber-500/8 px-4 py-3.5">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                  <Flame size={13} className="text-amber-400" />
                  High Priority
                </span>
                <span className="text-xl font-bold text-amber-200 tabular-nums">{metrics.highPriority}</span>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-purple-500/25 bg-purple-500/8 px-4 py-3.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-purple-300">Research Needed</span>
                <span className="text-xl font-bold text-purple-200 tabular-nums">{metrics.researchNeeded}</span>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-sky-500/25 bg-sky-500/8 px-4 py-3.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-sky-300">Upcoming</span>
                <span className="text-xl font-bold text-sky-200 tabular-nums">{metrics.upcomingCount}</span>
              </div>
            </div>

            {/* Content Grid */}
            {loading ? (
              <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
                {[1, 2, 3, 4, 5, 6].map((i) => (
                  <div
                    key={i}
                    className="h-44 rounded-2xl border border-[#26211D] bg-[#12100E] p-5 animate-pulse space-y-3"
                  >
                    <div className="h-4 bg-[#1A1614] rounded w-1/3" />
                    <div className="h-5 bg-[#1A1614] rounded w-3/4" />
                    <div className="h-12 bg-[#1A1614]/70 rounded w-full" />
                  </div>
                ))}
              </div>
            ) : error ? (
              <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-center">
                <AlertCircle size={24} className="mx-auto text-rose-400 mb-2" />
                <h3 className="text-sm font-semibold text-rose-200">Unable to load your inbox</h3>
                <p className="text-xs text-rose-300/80 mt-1 max-w-sm mx-auto">{error}</p>
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-4"
                  onClick={loadItems}
                >
                  Try again
                </Button>
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#26211D] bg-[#12100E]/60 p-12 text-center">
                <div className="grid h-12 w-12 place-items-center rounded-2xl bg-[#F97316]/15 text-[#FB923C] border border-[#F97316]/25 mx-auto mb-3">
                  <Lightbulb size={24} />
                </div>
                <h3 className="text-base font-semibold text-white">
                  {searchQuery || priorityFilter !== "all" || activeTab !== "all"
                    ? "No matching ideas found"
                    : "A place for ideas before they become projects"}
                </h3>
                <p className="mt-1 text-xs sm:text-sm text-zinc-400 max-w-md mx-auto leading-relaxed">
                  {searchQuery || priorityFilter !== "all" || activeTab !== "all"
                    ? "Try adjusting your filters or search query to find what you're looking for."
                    : "Capture anything worth exploring, researching, or building without needing to create a formal project."}
                </p>
                <Button
                  variant="primary"
                  size="md"
                  leftIcon={<Plus size={15} />}
                  className="mt-5"
                  onClick={() => setCaptureOpen(true)}
                >
                  Capture your first idea
                </Button>
              </div>
            ) : (
              <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
                {filteredItems.map((item) => (
                  <InboxCard
                    key={item.id}
                    item={item}
                    onConvert={(it) => setConvertingItem(it)}
                    onArchiveToggle={handleArchiveToggle}
                    onDelete={(it) => setItemToDelete(it)}
                  />
                ))}
              </div>
            )}
          </section>
        </div>
      </main>

      {/* Modals */}
      <CaptureIdeaModal
        open={captureOpen}
        onClose={() => setCaptureOpen(false)}
        onCaptured={(newItem) => {
          setItems((prev) => [newItem, ...prev]);
        }}
      />

      <ConvertToProjectModal
        open={Boolean(convertingItem)}
        item={convertingItem}
        onClose={() => setConvertingItem(null)}
        onConverted={() => {
          loadItems();
        }}
      />

      <ConfirmDialog
        isOpen={Boolean(itemToDelete)}
        title="Delete Idea"
        description={`Permanently delete idea "${itemToDelete?.title}"? This action cannot be undone.`}
        confirmLabel="Delete"
        variant="danger"
        isLoading={deleting}
        onConfirm={handleConfirmDelete}
        onClose={() => setItemToDelete(null)}
      />
    </div>
  );
}
