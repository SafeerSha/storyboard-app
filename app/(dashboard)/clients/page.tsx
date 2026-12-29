"use client";

import { useEffect, useState, useMemo } from "react";
import {
  Check,
  Copy,
  Edit3,
  ExternalLink,
  FolderKanban,
  KeyRound,
  Lock,
  Mail,
  Plus,
  Search,
  Trash2,
  Users,
} from "lucide-react";
import { DashboardHeader } from "@/components/layout/DashboardHeader";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { DropdownMenu } from "@/components/ui/DropdownMenu";
import { TableRowSkeleton } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import {
  INFINITE_PAGE_SIZE,
  InfiniteScrollSentinel,
} from "@/components/ui/InfiniteScrollSentinel";

import { ClientPortalShareModal } from "@/components/clients/ClientPortalShareModal";
import { generateTemporaryPassword } from "@/lib/client-credentials";
import { toast } from "@/lib/toast";

type Client = {
  id: string;
  name: string;
  email?: string | null;
  login_id: string;
  status: string;
  project_id: string;
  is_password_changed?: boolean;
  projects?: { name: string } | null;
};

type ProjectOption = {
  id: string;
  name: string;
};

const CLIENT_AVATAR_TONES = [
  "bg-emerald-500/15 text-emerald-300 border-emerald-400/30",
  "bg-[#F97316]/18 text-[#FB923C] border-[#F97316]/35",
  "bg-sky-500/15 text-sky-300 border-sky-400/30",
  "bg-violet-500/15 text-violet-300 border-violet-400/30",
  "bg-amber-500/15 text-amber-300 border-amber-400/30",
  "bg-rose-500/15 text-rose-300 border-rose-400/30",
  "bg-cyan-500/15 text-cyan-300 border-cyan-400/30",
];

function getClientAvatarTone(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return CLIENT_AVATAR_TONES[hash % CLIENT_AVATAR_TONES.length];
}

function getClientInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return name.trim().slice(0, 2).toUpperCase() || "CL";
}

export default function ClientsPage() {
  const [clients, setClients] = useState<Client[]>([]);
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Search & Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [projectFilter, setProjectFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "pending" | "disabled">("all");
  const [visibleCount, setVisibleCount] = useState(INFINITE_PAGE_SIZE);

  useEffect(() => {
    setVisibleCount(INFINITE_PAGE_SIZE);
  }, [searchQuery, projectFilter, statusFilter]);

  // Create Client Modal State
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [projectId, setProjectId] = useState("");
  const [loginId, setLoginId] = useState("");
  const [password, setPassword] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");

  // Dedicated Client Portal Share Modal state
  const [sharingModalData, setSharingModalData] = useState<{
    client: Client;
    projectName: string;
    initialPassword?: string;
  } | null>(null);

  // In-memory cache of initial passwords generated/provided during this session
  const [recentInitialPasswords, setRecentInitialPasswords] = useState<Record<string, string>>({});

  // Delete Client Confirmation State
  const [deletingClient, setDeletingClient] = useState<Client | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Edit Client Modal State
  const [editing, setEditing] = useState<Client | null>(null);
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editProjectId, setEditProjectId] = useState("");
  const [editLoginId, setEditLoginId] = useState("");
  const [editStatus, setEditStatus] = useState("active");
  const [updating, setUpdating] = useState(false);
  const [editError, setEditError] = useState("");

  // Reset Password Confirmation State
  const [confirmResetClient, setConfirmResetClient] = useState<Client | null>(null);
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState("");

  // Quick copied notification
  const [copiedLoginId, setCopiedLoginId] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      setLoading(true);
      setError("");
      try {
        const [clientsRes, projectsRes] = await Promise.all([
          fetch("/api/clients"),
          fetch("/api/projects"),
        ]);
        const clientsData = await clientsRes.json();
        const projectsData = await projectsRes.json();

        if (clientsData.clients) setClients(clientsData.clients);
        if (projectsData.projects) {
          setProjects(projectsData.projects);
          if (projectsData.projects[0] && !projectId) {
            setProjectId(projectsData.projects[0].id);
          }
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to load clients");
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  function generateRandomPin() {
    return String(Math.floor(100000 + Math.random() * 900000));
  }

  function generateRandomPassword() {
    const chars = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$%^&*";
    let p = "";
    for (let i = 0; i < 10; i++) {
      p += chars[Math.floor(Math.random() * chars.length)];
    }
    return p;
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !projectId) return;
    setCreating(true);
    setCreateError("");

    const effectivePin = loginId.trim() || generateRandomPin();
    const effectivePwd = password || generateTemporaryPassword();

    try {
      const res = await fetch("/api/clients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim() || null,
          projectId,
          loginId: effectivePin,
          password: effectivePwd,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create client");

      const assignedProj = projects.find((p) => p.id === projectId);
      const projName = assignedProj?.name || "Assigned Project";
      const newClient = {
        ...data.client,
        projects: assignedProj ? { name: assignedProj.name } : null,
      };
      setClients((prev) => [newClient, ...prev]);
      setShowCreate(false);
      toast.success("Client created successfully");

      const createdPwd = data.initialPassword || data.generatedPassword || effectivePwd;

      // Cache the initial plaintext password in memory for this session
      if (createdPwd) {
        setRecentInitialPasswords((prev) => ({
          ...prev,
          [data.client.id]: createdPwd,
        }));
      }

      // Automatically open the dedicated Share Client Portal modal
      setSharingModalData({
        client: newClient,
        projectName: projName,
        initialPassword: createdPwd,
      });

      setName("");
      setEmail("");
      setLoginId("");
      setPassword("");
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Failed to create client";
      setCreateError(msg);
      toast.error("Unable to create client");
    } finally {
      setCreating(false);
    }
  }

  async function handleUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (!editing || !editName.trim()) return;
    setUpdating(true);
    setEditError("");
    try {
      const res = await fetch(`/api/clients/${editing.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editName.trim(),
          email: editEmail.trim() || null,
          project_id: editProjectId,
          login_id: editLoginId.trim(),
          status: editStatus,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update client");

      setClients((prev) =>
        prev.map((c) => (c.id === editing.id ? { ...c, ...data.client } : c))
      );
      setEditing(null);
      toast.success("Client updated successfully");
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Failed to update client";
      setEditError(msg);
      toast.error("Unable to update client");
    } finally {
      setUpdating(false);
    }
  }

  async function handleConfirmResetPassword() {
    if (!confirmResetClient) return;
    setResetting(true);
    setResetError("");

    try {
      const res = await fetch(`/api/clients/${confirmResetClient.id}/reset-password`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to reset password");

      const targetClient = confirmResetClient;
      const projName = targetClient.projects?.name || "Assigned Project";

      setClients((prev) =>
        prev.map((c) =>
          c.id === targetClient.id ? { ...c, is_password_changed: false } : c
        )
      );

      setConfirmResetClient(null);
      toast.success("Client password reset successfully");

      // Cache the newly generated initial password in memory for this session
      if (data.initialPassword) {
        setRecentInitialPasswords((prev) => ({
          ...prev,
          [targetClient.id]: data.initialPassword,
        }));
      }

      // Automatically open the dedicated Share Client Portal modal with the new initial password
      setSharingModalData({
        client: targetClient,
        projectName: projName,
        initialPassword: data.initialPassword,
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Failed to reset password";
      setResetError(msg);
      toast.error("Unable to reset password");
    } finally {
      setResetting(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deletingClient) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/clients/${deletingClient.id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to delete client");
      setClients((prev) => prev.filter((c) => c.id !== deletingClient.id));
      setDeletingClient(null);
      toast.success("Client deleted");
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Failed to delete client";
      setError(msg);
      toast.error("Unable to delete client");
    } finally {
      setDeleting(false);
    }
  }

  function handleCopyLoginId(pin: string) {
    navigator.clipboard.writeText(pin);
    setCopiedLoginId(pin);
    setTimeout(() => setCopiedLoginId(null), 1500);
    toast.success("Login PIN copied");
  }

  function handleOpenShareModal(client: Client) {
    const projName = client.projects?.name || "Assigned Project";
    const initialPwd = recentInitialPasswords[client.id];
    setSharingModalData({
      client,
      projectName: projName,
      initialPassword: initialPwd,
    });
  }

  const clientCounts = useMemo(() => {
    const active = clients.filter((c) => c.status !== "disabled" && c.is_password_changed !== false).length;
    const pending = clients.filter((c) => c.status !== "disabled" && c.is_password_changed === false).length;
    const disabled = clients.filter((c) => c.status === "disabled").length;
    return { all: clients.length, active, pending, disabled };
  }, [clients]);

  const filteredClients = useMemo(() => {
    return clients.filter((c) => {
      const q = searchQuery.toLowerCase();
      const matchesSearch =
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.login_id.includes(searchQuery) ||
        (c.email ? c.email.toLowerCase().includes(q) : false);
      const matchesProject =
        projectFilter === "all" || c.project_id === projectFilter;
      const matchesStatus =
        statusFilter === "all" ||
        (statusFilter === "disabled" && c.status === "disabled") ||
        (statusFilter === "pending" && c.status !== "disabled" && c.is_password_changed === false) ||
        (statusFilter === "active" && c.status !== "disabled" && c.is_password_changed !== false);
      return matchesSearch && matchesProject && matchesStatus;
    });
  }, [clients, searchQuery, projectFilter, statusFilter]);

  return (
    <div>
      <DashboardHeader
        eyebrow="MANAGE"
        title="Clients"
        description="Manage client access and portals for each project."
        badge={
          <div className="hidden lg:flex items-center gap-1.5 ml-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#26211D] bg-[#1A1614]/80 px-2.5 py-1 text-[11px] font-medium text-zinc-300 tabular-nums">
              <span className="font-bold text-white">{clientCounts.all}</span>
              <span className="text-zinc-400">Clients</span>
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300 tabular-nums">
              <span className="font-bold">{clientCounts.active}</span>
              <span className="text-emerald-300/80">Active</span>
            </span>
            {clientCounts.pending > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/25 bg-amber-500/10 px-2.5 py-1 text-[11px] font-medium text-amber-300 tabular-nums">
                <span className="font-bold">{clientCounts.pending}</span>
                <span className="text-amber-300/80">Pending</span>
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
                placeholder="Search name, email, or PIN..."
                aria-label="Search clients"
                className="h-9 w-full rounded-xl border border-[#26211D] bg-[#080706]/90 pl-9 pr-3.5 text-xs text-zinc-100 placeholder:text-zinc-500 transition focus:border-[#F97316] focus:ring-2 focus:ring-[#F97316]/20 focus:outline-none"
              />
            </div>
            <Button
              variant="primary"
              size="md"
              leftIcon={<Plus size={15} />}
              onClick={() => {
                setName("");
                setEmail("");
                setLoginId(generateRandomPin());
                setPassword(generateRandomPassword());
                setCreateError("");
                setShowCreate(true);
              }}
            >
              Add client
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
                Status
              </div>
              <div className="flex flex-row flex-wrap lg:flex-col gap-1">
                <button
                  type="button"
                  onClick={() => setStatusFilter("all")}
                  className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition cursor-pointer lg:w-full ${
                    statusFilter === "all"
                      ? "bg-[#F97316] text-white shadow-xs"
                      : "text-zinc-400 hover:bg-[#1A1614] hover:text-zinc-100"
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <Users size={13} />
                    All Clients
                  </span>
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[10px] font-mono tabular-nums ${
                      statusFilter === "all" ? "bg-black/20 text-white" : "bg-[#1A1614] text-zinc-400"
                    }`}
                  >
                    {clientCounts.all}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setStatusFilter("active")}
                  className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition cursor-pointer lg:w-full ${
                    statusFilter === "active"
                      ? "bg-emerald-500/20 text-emerald-200 border border-emerald-400/35"
                      : "text-zinc-400 hover:bg-[#1A1614] hover:text-zinc-100 border border-transparent"
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-emerald-400" />
                    Active
                  </span>
                  <span className="rounded-full bg-[#1A1614] px-1.5 py-0.2 text-[10px] font-mono tabular-nums text-zinc-400">
                    {clientCounts.active}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setStatusFilter("pending")}
                  className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition cursor-pointer lg:w-full ${
                    statusFilter === "pending"
                      ? "bg-amber-500/20 text-amber-200 border border-amber-400/35"
                      : "text-zinc-400 hover:bg-[#1A1614] hover:text-zinc-100 border border-transparent"
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-amber-400" />
                    Pending Setup
                  </span>
                  <span className="rounded-full bg-[#1A1614] px-1.5 py-0.2 text-[10px] font-mono tabular-nums text-zinc-400">
                    {clientCounts.pending}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setStatusFilter("disabled")}
                  className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition cursor-pointer lg:w-full ${
                    statusFilter === "disabled"
                      ? "bg-zinc-500/20 text-zinc-200 border border-zinc-400/30"
                      : "text-zinc-400 hover:bg-[#1A1614] hover:text-zinc-100 border border-transparent"
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-zinc-500" />
                    Disabled
                  </span>
                  <span className="rounded-full bg-[#1A1614] px-1.5 py-0.2 text-[10px] font-mono tabular-nums text-zinc-400">
                    {clientCounts.disabled}
                  </span>
                </button>
              </div>
            </div>

            <div className="border-t border-[#26211D] pt-4">
              <label
                htmlFor="clients-project-filter"
                className="block px-1 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500"
              >
                Project
              </label>
              <select
                id="clients-project-filter"
                value={projectFilter}
                onChange={(e) => setProjectFilter(e.target.value)}
                className="h-9 w-full rounded-xl border border-[#26211D] bg-[#080706] px-3 text-xs font-medium text-zinc-200 outline-none transition focus:border-[#F97316] cursor-pointer"
              >
                <option value="all">All Projects</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            {(searchQuery.trim() || projectFilter !== "all" || statusFilter !== "all") && (
              <div className="border-t border-[#26211D] pt-3">
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setProjectFilter("all");
                    setStatusFilter("all");
                  }}
                  className="w-full rounded-xl border border-[#26211D] bg-[#1A1614] px-3 py-1.5 text-xs font-medium text-zinc-300 hover:border-[#3A322B] hover:text-white transition cursor-pointer"
                >
                  Reset filters
                </button>
              </div>
            )}
          </aside>

          {/* Right Main Clients List */}
          <section className="flex-1 min-w-0 space-y-3">
            {error && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs sm:text-sm text-rose-300">
                {error}
              </div>
            )}

            {loading ? (
              <div className="rounded-2xl border border-[#26211D] bg-[#12100E] p-4 space-y-3">
                <TableRowSkeleton cols={4} />
                <TableRowSkeleton cols={4} />
                <TableRowSkeleton cols={4} />
              </div>
            ) : filteredClients.length === 0 ? (
              clients.length === 0 ? (
                <EmptyState
                  icon={Users}
                  title="No clients yet"
                  description="Add your first client to give them a project-scoped portal to review and approve requirements."
                  action={
                    <Button
                      variant="primary"
                      leftIcon={<Plus size={15} />}
                      onClick={() => setShowCreate(true)}
                    >
                      Add client
                    </Button>
                  }
                />
              ) : (
                <div className="rounded-2xl border border-dashed border-[#26211D] bg-[#12100E]/60 p-10 text-center">
                  <p className="text-sm font-medium text-zinc-100">No clients match your filter</p>
                  <p className="mt-1 text-xs text-zinc-400">Try searching with a different term or resetting filters.</p>
                  <Button
                    variant="secondary"
                    size="sm"
                    className="mt-4"
                    onClick={() => {
                      setSearchQuery("");
                      setProjectFilter("all");
                      setStatusFilter("all");
                    }}
                  >
                    Reset filters
                  </Button>
                </div>
              )
            ) : (
              <div className="space-y-2.5">
                {/* Desktop Column Header */}
                <div className="hidden md:grid md:grid-cols-[minmax(0,2.2fr)_minmax(0,1.4fr)_minmax(0,0.9fr)_minmax(0,1.1fr)_auto] items-center gap-4 px-5 py-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  <span>Client</span>
                  <span>Project</span>
                  <span>PIN</span>
                  <span>Status</span>
                  <span className="text-right">Actions</span>
                </div>

                <div className="space-y-2.5">
                  {filteredClients.slice(0, visibleCount).map((client) => {
                    const projectName = client.projects?.name || "Assigned Project";
                    const isCopied = copiedLoginId === client.login_id;

                    return (
                      <div
                        key={client.id}
                        className="relative flex flex-col md:grid md:grid-cols-[minmax(0,2.2fr)_minmax(0,1.4fr)_minmax(0,0.9fr)_minmax(0,1.1fr)_auto] md:items-center gap-3 md:gap-4 rounded-2xl border border-[#26211D] bg-[#12100E] px-4 py-3.5 md:px-5 hover:border-[#3A322B] hover:bg-[#171411] transition"
                      >
                        {/* Client Identity */}
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl border text-xs font-bold ${getClientAvatarTone(
                              client.id || client.name
                            )}`}
                          >
                            {getClientInitials(client.name)}
                          </div>

                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold text-white truncate">
                              {client.name}
                            </p>
                            {client.email && (
                              <a
                                href={`mailto:${client.email}`}
                                className="mt-0.5 inline-flex items-center gap-1 font-mono text-[11px] text-zinc-400 hover:text-[#FB923C] truncate max-w-full"
                              >
                                <Mail size={10} className="text-zinc-500 shrink-0" />
                                <span className="truncate">{client.email}</span>
                              </a>
                            )}
                          </div>
                        </div>

                        {/* Project */}
                        <div className="flex items-center pl-12 md:pl-0">
                          <span className="inline-flex items-center gap-1.5 rounded-md bg-[#F97316]/10 px-2.5 py-0.5 text-[11px] font-medium text-[#FDBA74] border border-[#F97316]/20 truncate max-w-full">
                            <FolderKanban size={10} className="text-[#F97316] shrink-0" />
                            <span className="truncate">{projectName}</span>
                          </span>
                        </div>

                        {/* PIN */}
                        <div className="flex items-center pl-12 md:pl-0">
                          <button
                            type="button"
                            onClick={() => handleCopyLoginId(client.login_id)}
                            className="inline-flex items-center gap-1.5 rounded-md border border-[#26211D] bg-[#080706] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#FB923C] hover:border-[#F97316]/40 transition cursor-pointer"
                            title="Click to copy login PIN"
                          >
                            <span>{client.login_id}</span>
                            {isCopied ? (
                              <Check size={11} className="text-emerald-400" />
                            ) : (
                              <Copy size={11} className="text-zinc-500" />
                            )}
                          </button>
                        </div>

                        {/* Status */}
                        <div className="flex items-center pl-12 md:pl-0">
                          {client.status === "disabled" ? (
                            <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium bg-zinc-500/10 text-zinc-400 border border-zinc-500/20">
                              <span className="h-1.5 w-1.5 rounded-full bg-zinc-500" />
                              Disabled
                            </span>
                          ) : client.is_password_changed === false ? (
                            <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium bg-amber-500/10 text-amber-300 border border-amber-400/25">
                              <span className="h-1.5 w-1.5 rounded-full bg-amber-400 animate-pulse" />
                              Setup pending
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium bg-emerald-500/10 text-emerald-300 border border-emerald-400/20">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                              Active
                            </span>
                          )}
                        </div>

                        {/* Actions */}
                        <div className="flex items-center justify-end gap-2 shrink-0 pl-12 md:pl-0">
                          <Button
                            variant="secondary"
                            size="sm"
                            leftIcon={<ExternalLink size={12} />}
                            onClick={() => handleOpenShareModal(client)}
                          >
                            Portal link
                          </Button>

                          <DropdownMenu
                            ariaLabel={`Actions for ${client.name}`}
                            items={[
                              {
                                label: "Edit details",
                                icon: <Edit3 size={14} />,
                                onClick: () => {
                                  setEditing(client);
                                  setEditName(client.name);
                                  setEditEmail(client.email || "");
                                  setEditProjectId(client.project_id);
                                  setEditLoginId(client.login_id);
                                  setEditStatus(client.status || "active");
                                  setEditError("");
                                },
                              },
                              {
                                label: "Reset password",
                                icon: <KeyRound size={14} />,
                                onClick: () => {
                                  setConfirmResetClient(client);
                                  setResetError("");
                                },
                              },
                              {
                                label: "Delete client",
                                icon: <Trash2 size={14} />,
                                variant: "danger",
                                onClick: () => setDeletingClient(client),
                              },
                            ]}
                          />
                        </div>
                      </div>
                    );
                  })}
                  {visibleCount < filteredClients.length && (
                    <InfiniteScrollSentinel
                      label={`Loading more clients (${visibleCount}/${filteredClients.length})...`}
                      onIntersect={() => setVisibleCount((prev) => prev + INFINITE_PAGE_SIZE)}
                    />
                  )}
                </div>
              </div>
            )}
          </section>
        </div>
      </main>

      {/* Create Client Modal */}
      <Modal
        isOpen={showCreate}
        onClose={() => setShowCreate(false)}
        title="Add client"
        description="Create a client profile and generate login access for project requirement review."
        footer={
          <>
            <Button
              variant="outline"
              type="button"
              onClick={() => setShowCreate(false)}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              type="submit"
              form="create-client-form"
              isLoading={creating}
              disabled={!name.trim() || !projectId}
            >
              Create client
            </Button>
          </>
        }
      >
        <form id="create-client-form" onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#334155] mb-1.5">
              Client Name <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Sarah Jenkins"
              className="h-10 w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 text-sm text-[#0F172A] outline-none transition focus:border-[#F97316] focus:ring-1 focus:ring-[rgba(249,115,22,0.14)]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#334155] mb-1.5">
              Client Email (Optional)
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="e.g. sarah@company.com"
              className="h-10 w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 text-sm text-[#0F172A] outline-none transition focus:border-[#F97316] focus:ring-1 focus:ring-[rgba(249,115,22,0.14)]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#334155] mb-1.5">
              Assigned Project <span className="text-rose-500">*</span>
            </label>
            <select
              required
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              className="h-10 w-full rounded-xl border border-[#E2E8F0] bg-white px-3 text-sm text-[#0F172A] outline-none transition focus:border-[#F97316] focus:ring-1 focus:ring-[rgba(249,115,22,0.14)] cursor-pointer"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold uppercase tracking-wider text-[#334155]">
                  6-Digit Login PIN
                </label>
                <button
                  type="button"
                  onClick={() => setLoginId(generateRandomPin())}
                  className="text-xs text-[#C2410C] hover:underline"
                >
                  Regenerate
                </button>
              </div>
              <input
                type="text"
                required
                maxLength={6}
                value={loginId}
                onChange={(e) => setLoginId(e.target.value.replace(/\D/g, ""))}
                placeholder="6-digit PIN"
                className="h-10 w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 text-sm font-mono text-[#0F172A] outline-none transition focus:border-[#F97316] focus:ring-1 focus:ring-[rgba(249,115,22,0.14)]"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold uppercase tracking-wider text-[#334155]">
                  Initial Password
                </label>
                <button
                  type="button"
                  onClick={() => setPassword(generateRandomPassword())}
                  className="text-xs text-[#C2410C] hover:underline"
                >
                  Regenerate
                </button>
              </div>
              <input
                type="text"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                className="h-10 w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 text-sm font-mono text-[#0F172A] outline-none transition focus:border-[#F97316] focus:ring-1 focus:ring-[rgba(249,115,22,0.14)]"
              />
            </div>
          </div>

          {createError && (
            <p className="text-xs text-rose-600 bg-rose-50 p-2.5 rounded-lg">
              {createError}
            </p>
          )}
        </form>
      </Modal>

      {/* Edit Client Modal */}
      <Modal
        isOpen={Boolean(editing)}
        onClose={() => setEditing(null)}
        title="Edit client"
        description="Update client name, project assignment, or access status."
        footer={
          <>
            <Button
              variant="outline"
              type="button"
              onClick={() => setEditing(null)}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              type="submit"
              form="edit-client-form"
              isLoading={updating}
              disabled={!editName.trim()}
            >
              Save changes
            </Button>
          </>
        }
      >
        <form id="edit-client-form" onSubmit={handleUpdate} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#334155] mb-1.5">
              Client Name <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="h-10 w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 text-sm text-[#0F172A] outline-none transition focus:border-[#F97316] focus:ring-1 focus:ring-[rgba(249,115,22,0.14)]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#334155] mb-1.5">
              Client Email (Optional)
            </label>
            <input
              type="email"
              value={editEmail}
              onChange={(e) => setEditEmail(e.target.value)}
              placeholder="e.g. sarah@company.com"
              className="h-10 w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 text-sm text-[#0F172A] outline-none transition focus:border-[#F97316] focus:ring-1 focus:ring-[rgba(249,115,22,0.14)]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#334155] mb-1.5">
              Assigned Project
            </label>
            <select
              value={editProjectId}
              onChange={(e) => setEditProjectId(e.target.value)}
              className="h-10 w-full rounded-xl border border-[#E2E8F0] bg-white px-3 text-sm text-[#0F172A] outline-none transition focus:border-[#F97316] focus:ring-1 focus:ring-[rgba(249,115,22,0.14)] cursor-pointer"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#334155] mb-1.5">
              Login PIN
            </label>
            <input
              type="text"
              required
              maxLength={6}
              value={editLoginId}
              onChange={(e) => setEditLoginId(e.target.value.replace(/\D/g, ""))}
              className="h-10 w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 text-sm font-mono text-[#0F172A] outline-none transition focus:border-[#F97316] focus:ring-1 focus:ring-[rgba(249,115,22,0.14)]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#334155] mb-1.5">
              Status
            </label>
            <select
              value={editStatus}
              onChange={(e) => setEditStatus(e.target.value)}
              className="h-10 w-full rounded-xl border border-[#E2E8F0] bg-white px-3 text-sm text-[#0F172A] outline-none transition focus:border-[#F97316] focus:ring-1 focus:ring-[rgba(249,115,22,0.14)] cursor-pointer"
            >
              <option value="active">Active</option>
              <option value="disabled">Disabled</option>
            </select>
          </div>

          {editError && (
            <p className="text-xs text-rose-600 bg-rose-50 p-2.5 rounded-lg">
              {editError}
            </p>
          )}
        </form>
      </Modal>

      {/* Reset Confirmation Modal */}
      <Modal
        isOpen={Boolean(confirmResetClient)}
        onClose={() => setConfirmResetClient(null)}
        title="Reset client password?"
        description="The client's current password will stop working. A new initial password will be generated."
        footer={
          <>
            <Button
              variant="outline"
              type="button"
              onClick={() => setConfirmResetClient(null)}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              type="button"
              isLoading={resetting}
              onClick={handleConfirmResetPassword}
            >
              Reset password
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-xs text-zinc-600 leading-relaxed">
            Are you sure you want to reset the portal access password for{" "}
            <strong>{confirmResetClient?.name}</strong>? A secure temporary password
            will be generated for immediate handoff, and the client will be prompted to
            configure a new password on their next sign in.
          </p>
          {resetError && (
            <p className="text-xs text-rose-600 bg-rose-50 p-2.5 rounded-lg">
              {resetError}
            </p>
          )}
        </div>
      </Modal>

      {/* Delete Client Confirmation Modal */}
      <Modal
        isOpen={Boolean(deletingClient)}
        onClose={() => setDeletingClient(null)}
        title="Remove client?"
        description="Are you sure you want to remove this client? This will revoke their portal access."
        footer={
          <>
            <Button
              variant="outline"
              type="button"
              onClick={() => setDeletingClient(null)}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              type="button"
              isLoading={deleting}
              onClick={handleConfirmDelete}
            >
              Remove client
            </Button>
          </>
        }
      >
        <p className="text-xs text-zinc-600 leading-relaxed">
          Client <strong>{deletingClient?.name}</strong> will be permanently removed
          from this project. Their login PIN and portal access will stop working
          immediately.
        </p>
      </Modal>

      {/* Dedicated Client Portal Share Modal */}
      {sharingModalData && (
        <ClientPortalShareModal
          isOpen={Boolean(sharingModalData)}
          onClose={() => setSharingModalData(null)}
          client={sharingModalData.client}
          projectName={sharingModalData.projectName}
          initialPassword={sharingModalData.initialPassword}
          onResetPassword={() => {
            const clientToReset = sharingModalData.client;
            setSharingModalData(null);
            setConfirmResetClient(clientToReset);
            setResetError("");
          }}
        />
      )}
    </div>
  );
}
