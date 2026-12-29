"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  AtSign,
  Briefcase,
  Building2,
  Check,
  Copy,
  Crown,
  Edit3,
  ExternalLink,
  FolderKanban,
  KeyRound,
  Mail,
  Plus,
  Search,
  Shield,
  ShieldAlert,
  Trash2,
  User,
  UserCheck,
  UserX,
  Users,
} from "lucide-react";
import { DashboardHeader } from "@/components/layout/DashboardHeader";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import {
  INFINITE_PAGE_SIZE,
  InfiniteScrollSentinel,
} from "@/components/ui/InfiniteScrollSentinel";
import { DropdownMenu } from "@/components/ui/DropdownMenu";
import { TableRowSkeleton } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import { toast } from "@/lib/toast";
import type { UnifiedUser, UserType } from "@/lib/types";

interface ProjectOption {
  id: string;
  name: string;
}

export default function UsersPage() {
  const [users, setUsers] = useState<UnifiedUser[]>([]);
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Filters
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState<"all" | UserType>("all");
  const [projectFilter, setProjectFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "disabled">("all");
  const [visibleCount, setVisibleCount] = useState(INFINITE_PAGE_SIZE);

  useEffect(() => {
    setVisibleCount(INFINITE_PAGE_SIZE);
  }, [search, activeTab, projectFilter, statusFilter]);

  // Create user modal state
  const [showCreate, setShowCreate] = useState(false);
  const [createType, setCreateType] = useState<UserType>("team_user");
  const [createName, setCreateName] = useState("");
  const [createEmail, setCreateEmail] = useState("");
  const [createUsername, setCreateUsername] = useState("");
  const [createPassword, setCreatePassword] = useState("");
  const [createRole, setCreateRole] = useState<"freelancer" | "super_admin">("freelancer");
  const [createProjectIds, setCreateProjectIds] = useState<string[]>([]);
  const [createClientId, setCreateClientId] = useState("");
  const [createStatus, setCreateStatus] = useState<"active" | "disabled">("active");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");

  // One-time creation confirmation modal state
  const [createdSuccess, setCreatedSuccess] = useState<{
    name: string;
    identifier: string;
    userType: string;
    projectNames: string[];
    passwordEntered: string;
  } | null>(null);
  const [copiedCreds, setCopiedCreds] = useState(false);

  // Edit user modal state
  const [editingUser, setEditingUser] = useState<UnifiedUser | null>(null);
  const [editName, setEditName] = useState("");
  const [editRole, setEditRole] = useState<string>("");
  const [editUsername, setEditUsername] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editPassword, setEditPassword] = useState("");
  const [editProjectIds, setEditProjectIds] = useState<string[]>([]);
  const [editStatus, setEditStatus] = useState<"active" | "disabled">("active");
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState("");

  // Reset password modal state
  const [resettingUser, setResettingUser] = useState<UnifiedUser | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState("");
  const [resetSuccessMessage, setResetSuccessMessage] = useState("");

  // Delete user confirmation dialog state
  const [deletingUser, setDeletingUser] = useState<UnifiedUser | null>(null);
  const [deletingLoading, setDeletingLoading] = useState(false);

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    setLoading(true);
    setError("");
    try {
      const [usersRes, projectsRes] = await Promise.all([
        fetch("/api/users"),
        fetch("/api/projects"),
      ]);

      if (!usersRes.ok) {
        if (usersRes.status === 401 || usersRes.status === 403) {
          throw new Error("Unauthorized. Please log in to manage users.");
        }
        throw new Error("Failed to load users list");
      }

      const usersData = await usersRes.json();
      setUsers(usersData.users || []);
      setIsSuperAdmin(Boolean(usersData.isSuperAdmin));

      if (projectsRes.ok) {
        const projData = await projectsRes.json();
        const projs = (projData.projects || []).map((p: any) => ({
          id: p.id,
          name: p.name,
        }));
        setProjects(projs);
        if (projs.length > 0) {
          setCreateProjectIds((prev) => (prev.length === 0 ? [projs[0].id] : prev));
        }
      }
    } catch (e: any) {
      setError(e.message || "Failed to load data.");
    } finally {
      setLoading(false);
    }
  }

  function generateRandomPassword() {
    const chars = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$%^&*";
    let p = "";
    for (let i = 0; i < 10; i++) {
      p += chars[Math.floor(Math.random() * chars.length)];
    }
    return p;
  }

  function openCreateModal(type: UserType = "team_user") {
    const finalType = !isSuperAdmin && (type === "freelancer" || type === "super_admin") ? "team_user" : type;
    setCreateType(finalType);
    setCreateName("");
    setCreateEmail("");
    setCreateUsername("");
    setCreatePassword(generateRandomPassword());
    setCreateRole("freelancer");
    setCreateStatus("active");
    setCreateError("");
    if (projects.length > 0) {
      setCreateProjectIds(finalType === "freelancer" || finalType === "super_admin" ? [] : [projects[0].id]);
      setCreateClientId(projects[0].id);
    }
    setShowCreate(true);
  }

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setCreateError("");

    if (!isSuperAdmin && (createType === "freelancer" || createType === "super_admin")) {
      setCreateError("Only Super Admins can create Freelancer or Super Admin accounts.");
      return;
    }

    if (!createName.trim()) {
      setCreateError("Name is required.");
      return;
    }

    if (createType === "team_user") {
      if (!createUsername.trim()) {
        setCreateError("Username is required.");
        return;
      }
      if (createProjectIds.length === 0) {
        setCreateError("Please select at least one project for the team member.");
        return;
      }
    } else if (createType === "freelancer" || createType === "super_admin") {
      if (!createEmail.trim()) {
        setCreateError("Email is required.");
        return;
      }
    } else if (createType === "client") {
      if (!createClientId) {
        setCreateError("Please select a project for this client.");
        return;
      }
    }

    if (!createPassword.trim() || createPassword.length < 6) {
      setCreateError("Password must be at least 6 characters.");
      return;
    }

    setCreating(true);

    try {
      let res: Response;
      let selectedProjNames: string[] = [];

      if (createType === "freelancer" || createType === "super_admin") {
        selectedProjNames = projects
          .filter((p) => createProjectIds.includes(p.id))
          .map((p) => p.name);

        res = await fetch("/api/users", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userType: createType,
            name: createName.trim(),
            email: createEmail.trim().toLowerCase(),
            password: createPassword,
            role: createRole,
            projectIds: createProjectIds,
          }),
        });
      } else if (createType === "team_user") {
        selectedProjNames = projects
          .filter((p) => createProjectIds.includes(p.id))
          .map((p) => p.name);

        res = await fetch("/api/users", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userType: "team_user",
            name: createName.trim(),
            email: createEmail.trim().toLowerCase() || null,
            username: createUsername.trim().toLowerCase(),
            password: createPassword,
            projectIds: createProjectIds,
            status: createStatus,
          }),
        });
      } else {
        // Client account creation
        const selectedProj = projects.find((p) => p.id === createClientId);
        if (selectedProj) selectedProjNames = [selectedProj.name];

        res = await fetch("/api/clients", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: createName.trim(),
            project_id: createClientId,
            password: createPassword,
          }),
        });
      }

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create user.");

      // Reload list to ensure all joins & roles are refreshed
      await loadData();

      setShowCreate(false);
      toast.success(
        createType === "freelancer" || createType === "super_admin"
          ? "Freelancer account created successfully"
          : createType === "team_user"
            ? "Team member created successfully"
            : "Client account created successfully"
      );

      setCreatedSuccess({
        name: createName,
        identifier:
          createType === "freelancer" || createType === "super_admin"
            ? createEmail
            : createType === "team_user"
              ? `@${createUsername}`
              : data.client?.login_id || "Client ID",
        userType:
          createType === "super_admin"
            ? "Super Admin"
            : createType === "freelancer"
              ? "Freelancer"
              : createType === "team_user"
                ? "Team Member"
                : "Client",
        projectNames: selectedProjNames.length > 0 ? selectedProjNames : ["Workspace"],
        passwordEntered: createPassword,
      });
    } catch (err: any) {
      setCreateError(err.message || "Failed to create user.");
      toast.error("Unable to create user");
    } finally {
      setCreating(false);
    }
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingUser) return;
    setSavingEdit(true);
    setEditError("");

    try {
      const isSwitchingType =
        (editingUser.userType === "team_user" && editRole !== "team_user") ||
        ((editingUser.userType === "freelancer" || editingUser.userType === "super_admin") && editRole === "team_user");

      if (isSwitchingType) {
        const res = await fetch("/api/users/switch-role", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userId: editingUser.id,
            currentType: editingUser.userType,
            targetType: editRole,
            name: editName.trim(),
            email: editEmail.trim().toLowerCase(),
            username: editUsername.trim().toLowerCase(),
            password: editPassword,
            projectIds: editProjectIds,
            status: editStatus,
          }),
        });

        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to switch user role.");

        await loadData();
        setEditingUser(null);
        toast.success(data.message || "User role updated successfully");

        if (data.credentials) {
          const selectedProjNames = projects
            .filter((p) => editProjectIds.includes(p.id))
            .map((p) => p.name);

          setCreatedSuccess({
            name: data.credentials.name,
            identifier: data.credentials.identifier,
            userType: data.credentials.userType,
            projectNames: selectedProjNames.length > 0 ? selectedProjNames : ["Workspace"],
            passwordEntered: data.credentials.password,
          });
        }
        return;
      }

      if (editingUser.userType === "freelancer" || editingUser.userType === "super_admin") {
        const res = await fetch(`/api/users/${editingUser.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: editName.trim(),
            role: editRole,
            status: editStatus,
            projectIds: editProjectIds,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to update account.");
      } else if (editingUser.userType === "team_user") {
        if (editProjectIds.length === 0) {
          throw new Error("Please select at least one project for this team member.");
        }
        const res = await fetch(`/api/team-users/${editingUser.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: editName.trim(),
            email: editEmail.trim().toLowerCase() || null,
            projectIds: editProjectIds,
            status: editStatus,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to update team member.");
      } else if (editingUser.userType === "client") {
        const res = await fetch(`/api/clients/${editingUser.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: editName.trim(),
            project_id: editProjectIds[0] || undefined,
            status: editStatus,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to update client.");
      }

      await loadData();
      setEditingUser(null);
      toast.success("User details updated successfully");
    } catch (err: any) {
      setEditError(err.message || "Failed to update user.");
      toast.error(err.message || "Unable to update user");
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!resettingUser) return;
    setResetting(true);
    setResetError("");
    setResetSuccessMessage("");

    const pwd = newPassword.trim() || generateRandomPassword();

    try {
      let res: Response;
      if (resettingUser.userType === "freelancer" || resettingUser.userType === "super_admin") {
        res = await fetch(`/api/users/${resettingUser.id}/reset-password`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ newPassword: pwd }),
        });
      } else if (resettingUser.userType === "team_user") {
        res = await fetch(`/api/team-users/${resettingUser.id}/reset-password`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ newPassword: pwd }),
        });
      } else {
        res = await fetch(`/api/clients/${resettingUser.id}/reset-password`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
        });
      }

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to reset password.");

      const finalPassword = data.new_password || pwd;
      setResetSuccessMessage(finalPassword);
      toast.success("Password reset successfully");
    } catch (err: any) {
      setResetError(err.message || "Failed to reset password.");
      toast.error("Unable to reset password");
    } finally {
      setResetting(false);
    }
  }

  async function handleToggleStatus(u: UnifiedUser) {
    const nextStatus = u.status === "active" ? "disabled" : "active";
    setLoading(true);

    try {
      let res: Response;
      if (u.userType === "freelancer" || u.userType === "super_admin") {
        res = await fetch(`/api/users/${u.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: nextStatus }),
        });
      } else if (u.userType === "team_user") {
        res = await fetch(`/api/team-users/${u.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: nextStatus }),
        });
      } else {
        res = await fetch(`/api/clients/${u.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: nextStatus }),
        });
      }

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update status.");

      setUsers((prev) =>
        prev.map((item) => (item.id === u.id ? { ...item, status: nextStatus } : item))
      );
      toast.success(nextStatus === "active" ? "User enabled" : "User disabled");
    } catch (err: any) {
      toast.error(err.message || "Unable to update status");
    } finally {
      setLoading(false);
    }
  }

  async function confirmDeleteUser() {
    if (!deletingUser) return;
    setDeletingLoading(true);

    try {
      let res: Response;
      if (deletingUser.userType === "freelancer" || deletingUser.userType === "super_admin") {
        res = await fetch(`/api/users/${deletingUser.id}`, {
          method: "DELETE",
        });
      } else if (deletingUser.userType === "team_user") {
        res = await fetch(`/api/team-users/${deletingUser.id}`, {
          method: "DELETE",
        });
      } else {
        res = await fetch(`/api/clients/${deletingUser.id}`, {
          method: "DELETE",
        });
      }

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to delete user.");

      setUsers((prev) => prev.filter((u) => u.id !== deletingUser.id));
      toast.success("User account removed");
      setDeletingUser(null);
    } catch (err: any) {
      toast.error(err.message || "Unable to remove user");
    } finally {
      setDeletingLoading(false);
    }
  }

  // Filtered and searched list
  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      // 1. Tab filter
      if (activeTab !== "all" && u.userType !== activeTab) {
        return false;
      }

      // 2. Status filter
      if (statusFilter !== "all" && u.status !== statusFilter) {
        return false;
      }

      // 3. Project filter
      if (projectFilter !== "all") {
        const userProjectIds = u.projects.map((p) => p.id);
        if (!userProjectIds.includes(projectFilter)) {
          return false;
        }
      }

      // 4. Search text
      if (search.trim()) {
        const q = search.toLowerCase();
        const matchesName = u.name?.toLowerCase().includes(q);
        const matchesEmail = u.email?.toLowerCase().includes(q);
        const matchesUsername = u.username?.toLowerCase().includes(q);
        const matchesLoginId = u.loginId?.toLowerCase().includes(q);
        const matchesRole = u.roleDisplay?.toLowerCase().includes(q);
        const matchesProjects = u.projects.some((p) => p.name.toLowerCase().includes(q));

        if (
          !matchesName &&
          !matchesEmail &&
          !matchesUsername &&
          !matchesLoginId &&
          !matchesRole &&
          !matchesProjects
        ) {
          return false;
        }
      }

      return true;
    });
  }, [users, activeTab, statusFilter, projectFilter, search]);

  // Aggregated tab counts
  const counts = useMemo(() => {
    return {
      all: users.length,
      freelancer: users.filter((u) => u.userType === "freelancer").length,
      team_user: users.filter((u) => u.userType === "team_user").length,
      client: users.filter((u) => u.userType === "client").length,
      super_admin: users.filter((u) => u.userType === "super_admin").length,
    };
  }, [users]);

  // Renders the role-specific icon & avatar (dark obsidian theme)
  const renderUserAvatar = (u: UnifiedUser) => {
    const initials = u.name ? u.name.slice(0, 2).toUpperCase() : "U";

    if (u.userType === "super_admin") {
      return (
        <div className="relative grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-amber-500/15 border border-amber-400/30 text-xs font-bold text-amber-300">
          <span>{initials}</span>
          <span className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-amber-500 text-[#080706] ring-2 ring-[#12100E]">
            <Crown size={9} />
          </span>
        </div>
      );
    }

    if (u.userType === "freelancer") {
      return (
        <div className="relative grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-rose-500/15 border border-rose-400/30 text-xs font-bold text-rose-300">
          <span>{initials}</span>
          <span className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-rose-500 text-white ring-2 ring-[#12100E]">
            <Briefcase size={8} />
          </span>
        </div>
      );
    }

    if (u.userType === "client") {
      return (
        <div className="relative grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-xs font-bold text-emerald-300">
          <span>{initials}</span>
          <span className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-emerald-500 text-[#080706] ring-2 ring-[#12100E]">
            <Building2 size={8} />
          </span>
        </div>
      );
    }

    // Default: Team User
    return (
      <div className="relative grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#F97316]/15 border border-[#F97316]/30 text-xs font-bold text-[#FB923C]">
        <span>{initials}</span>
        <span className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#F97316] text-white ring-2 ring-[#12100E]">
          <Users size={8} />
        </span>
      </div>
    );
  };

  // Render role badge pill (dark obsidian theme)
  const renderRoleBadge = (u: UnifiedUser) => {
    switch (u.userType) {
      case "super_admin":
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300 border border-amber-400/25 whitespace-nowrap">
            <Crown size={11} className="text-amber-400" />
            Super Admin
          </span>
        );
      case "freelancer":
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-rose-300 border border-rose-400/25 whitespace-nowrap">
            <Briefcase size={11} className="text-rose-400" />
            Freelancer
          </span>
        );
      case "client":
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300 border border-emerald-400/25 whitespace-nowrap">
            <Building2 size={11} className="text-emerald-400" />
            Client
          </span>
        );
      case "team_user":
      default:
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-[#F97316]/12 px-2.5 py-0.5 text-[11px] font-semibold text-[#FB923C] border border-[#F97316]/25 whitespace-nowrap">
            <Users size={11} className="text-[#F97316]" />
            Team Member
          </span>
        );
    }
  };

  if (error && error.includes("Unauthorized")) {
    return (
      <div>
        <DashboardHeader eyebrow="ADMINISTRATION" title="Users Directory" maxWidth="max-w-4xl" />
        <main className="mx-auto max-w-4xl px-4 py-12">
          <EmptyState
            icon={ShieldAlert}
            title="Access Restricted"
            description="You must be logged in with administrative access to view and manage users."
          />
        </main>
      </div>
    );
  }

  return (
    <div>
      <DashboardHeader
        eyebrow="ADMINISTRATION"
        title="Users Directory"
        description="Manage platform freelancers, team members, and client permissions."
        badge={
          <div className="hidden lg:flex items-center gap-1.5 ml-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#26211D] bg-[#1A1614]/80 px-2.5 py-1 text-[11px] font-medium text-zinc-300 tabular-nums">
              <span className="font-bold text-white">{counts.all}</span>
              <span className="text-zinc-400">Users</span>
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F97316]/30 bg-[#F97316]/10 px-2.5 py-1 text-[11px] font-medium text-[#FDBA74] tabular-nums">
              <span className="font-bold">{counts.team_user}</span>
              <span className="text-[#FB923C]/90">Team</span>
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300 tabular-nums">
              <span className="font-bold">{counts.client}</span>
              <span className="text-emerald-300/80">Clients</span>
            </span>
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
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, email, or ID..."
                aria-label="Search users"
                className="h-9 w-full rounded-xl border border-[#26211D] bg-[#080706]/90 pl-9 pr-3.5 text-xs text-zinc-100 placeholder:text-zinc-500 transition focus:border-[#F97316] focus:ring-2 focus:ring-[#F97316]/20 focus:outline-none"
              />
            </div>
            <Button
              variant="primary"
              size="md"
              leftIcon={<Plus size={15} />}
              onClick={() => openCreateModal("team_user")}
            >
              Add User
            </Button>
          </div>
        }
      />

      <main className="mx-auto max-w-[1720px] px-4 py-5 pb-28 sm:px-6 lg:px-8">
        <div className="flex flex-col lg:flex-row lg:items-start gap-5">
          {/* Left Sidebar Filter Panel */}
          <aside className="w-full lg:w-64 shrink-0 rounded-2xl border border-[#26211D] bg-[#12100E] p-3.5 space-y-5 lg:sticky lg:top-20">
            <div>
              <div className="px-2 pb-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                Roles
              </div>
              <div className="flex flex-row flex-wrap lg:flex-col gap-1">
                <button
                  type="button"
                  onClick={() => setActiveTab("all")}
                  className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition cursor-pointer lg:w-full ${
                    activeTab === "all"
                      ? "bg-[#F97316] text-white shadow-xs"
                      : "text-zinc-400 hover:bg-[#1A1614] hover:text-zinc-100"
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <Users size={13} />
                    All Users
                  </span>
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[10px] font-mono tabular-nums ${
                      activeTab === "all" ? "bg-black/20 text-white" : "bg-[#1A1614] text-zinc-400"
                    }`}
                  >
                    {counts.all}
                  </span>
                </button>

                {isSuperAdmin && (
                  <button
                    type="button"
                    onClick={() => setActiveTab("freelancer")}
                    className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition cursor-pointer lg:w-full ${
                      activeTab === "freelancer"
                        ? "bg-rose-500/20 text-rose-200 border border-rose-400/35"
                        : "text-zinc-400 hover:bg-[#1A1614] hover:text-zinc-100 border border-transparent"
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <Briefcase size={13} />
                      Freelancers
                    </span>
                    <span className="rounded-full bg-[#1A1614] px-1.5 py-0.2 text-[10px] font-mono tabular-nums text-zinc-400">
                      {counts.freelancer}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setActiveTab("team_user")}
                  className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition cursor-pointer lg:w-full ${
                    activeTab === "team_user"
                      ? "bg-[#F97316]/20 text-[#FDBA74] border border-[#F97316]/35"
                      : "text-zinc-400 hover:bg-[#1A1614] hover:text-zinc-100 border border-transparent"
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <UserCheck size={13} />
                    Team Members
                  </span>
                  <span className="rounded-full bg-[#1A1614] px-1.5 py-0.2 text-[10px] font-mono tabular-nums text-zinc-400">
                    {counts.team_user}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab("client")}
                  className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition cursor-pointer lg:w-full ${
                    activeTab === "client"
                      ? "bg-emerald-500/20 text-emerald-200 border border-emerald-400/35"
                      : "text-zinc-400 hover:bg-[#1A1614] hover:text-zinc-100 border border-transparent"
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <Building2 size={13} />
                    Clients
                  </span>
                  <span className="rounded-full bg-[#1A1614] px-1.5 py-0.2 text-[10px] font-mono tabular-nums text-zinc-400">
                    {counts.client}
                  </span>
                </button>

                {counts.super_admin > 0 && (
                  <button
                    type="button"
                    onClick={() => setActiveTab("super_admin")}
                    className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition cursor-pointer lg:w-full ${
                      activeTab === "super_admin"
                        ? "bg-amber-500/20 text-amber-200 border border-amber-400/35"
                        : "text-zinc-400 hover:bg-[#1A1614] hover:text-zinc-100 border border-transparent"
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <Crown size={13} />
                      Super Admins
                    </span>
                    <span className="rounded-full bg-[#1A1614] px-1.5 py-0.2 text-[10px] font-mono tabular-nums text-zinc-400">
                      {counts.super_admin}
                    </span>
                  </button>
                )}
              </div>
            </div>

            <div className="border-t border-[#26211D] pt-4 space-y-3">
              <div>
                <label
                  htmlFor="users-project-filter"
                  className="block px-1 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500"
                >
                  Project
                </label>
                <select
                  id="users-project-filter"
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

              <div>
                <label
                  htmlFor="users-status-filter"
                  className="block px-1 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500"
                >
                  Status
                </label>
                <select
                  id="users-status-filter"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as any)}
                  className="h-9 w-full rounded-xl border border-[#26211D] bg-[#080706] px-3 text-xs font-medium text-zinc-200 outline-none transition focus:border-[#F97316] cursor-pointer"
                >
                  <option value="all">All Statuses</option>
                  <option value="active">Active Only</option>
                  <option value="disabled">Disabled Only</option>
                </select>
              </div>
            </div>

            {(search.trim() || activeTab !== "all" || projectFilter !== "all" || statusFilter !== "all") && (
              <div className="border-t border-[#26211D] pt-3">
                <button
                  type="button"
                  onClick={() => {
                    setSearch("");
                    setActiveTab("all");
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

          {/* Right Main Users List */}
          <section className="flex-1 min-w-0 space-y-3">

        {error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs sm:text-sm text-rose-300">
            {error}
          </div>
        )}

        {/* Users Directory Table / List */}
        {loading ? (
          <div className="rounded-2xl border border-[#26211D] bg-[#12100E] p-4 space-y-3">
            <TableRowSkeleton cols={4} />
            <TableRowSkeleton cols={4} />
            <TableRowSkeleton cols={4} />
            <TableRowSkeleton cols={4} />
          </div>
        ) : filteredUsers.length === 0 ? (
          users.length === 0 ? (
            <EmptyState
              icon={User}
              title="No users found"
              description={
                isSuperAdmin
                  ? "Create your first team member or freelancer account to get started collaborating."
                  : "Create your first team member or client account to get started collaborating."
              }
              action={
                <Button
                  variant="primary"
                  leftIcon={<Plus size={15} />}
                  onClick={() => openCreateModal("team_user")}
                >
                  Add User
                </Button>
              }
            />
          ) : (
            <div className="rounded-2xl border border-dashed border-[#26211D] bg-[#12100E]/60 p-10 text-center">
              <p className="text-sm font-medium text-zinc-100">No users match your criteria</p>
              <p className="mt-1 text-xs text-zinc-400">Try changing your search term, role tab, or project filter.</p>
              <Button
                variant="secondary"
                size="sm"
                className="mt-4"
                onClick={() => {
                  setSearch("");
                  setActiveTab("all");
                  setProjectFilter("all");
                  setStatusFilter("all");
                }}
              >
                Reset all filters
              </Button>
            </div>
          )
        ) : (
          <div className="space-y-2.5">
            {/* Desktop Column Header */}
            <div className="hidden lg:grid lg:grid-cols-[minmax(0,2.2fr)_124px_minmax(0,1.4fr)_86px_40px] xl:grid-cols-[minmax(0,2.4fr)_128px_minmax(0,1.6fr)_92px_92px_40px] items-center gap-3 xl:gap-4 px-5 py-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              <span>User</span>
              <span>Role</span>
              <span>Projects</span>
              <span>Status</span>
              <span className="hidden xl:block">Added</span>
              <span className="sr-only">Actions</span>
            </div>

            <div className="space-y-2.5">
              {filteredUsers.slice(0, visibleCount).map((u) => {
                const userProjects = Array.from(
                  new Map((u.projects || []).map((p) => [p.id, p])).values()
                );

                return (
                  <div
                    key={`${u.userType}-${u.id}`}
                    className="relative flex flex-col lg:grid lg:grid-cols-[minmax(0,2.2fr)_124px_minmax(0,1.4fr)_86px_40px] xl:grid-cols-[minmax(0,2.4fr)_128px_minmax(0,1.6fr)_92px_92px_40px] lg:items-center gap-3 xl:gap-4 rounded-2xl border border-[#26211D] bg-[#12100E] px-4 py-3.5 lg:px-5 hover:border-[#3A322B] hover:bg-[#171411] transition min-w-0"
                  >
                    {/* User Identity */}
                    <div className="flex items-center gap-3 min-w-0">
                      {renderUserAvatar(u)}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-white truncate">
                            {u.name}
                          </span>
                          {u.loginId && (
                            <span className="inline-flex items-center gap-1 font-mono text-[10px] text-emerald-300 bg-emerald-500/10 px-1.5 py-0.5 rounded border border-emerald-400/20">
                              <KeyRound size={9} />
                              {u.loginId}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-zinc-400 truncate">
                          {u.email && (
                            <span className="inline-flex items-center gap-1 font-mono text-[11px] truncate">
                              <Mail size={10} className="text-zinc-500 shrink-0" />
                              {u.email}
                            </span>
                          )}
                          {u.username && (
                            <span className="inline-flex items-center gap-0.5 font-mono text-[11px] text-zinc-400">
                              <AtSign size={10} className="text-zinc-500 shrink-0" />
                              {u.username}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Role */}
                    <div className="flex items-center gap-2 lg:gap-0 pl-12 lg:pl-0 min-w-0">
                      {renderRoleBadge(u)}
                      <span className="lg:hidden inline-flex items-center gap-1.5 text-[11px] font-medium">
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            u.status === "active" ? "bg-emerald-400" : "bg-zinc-500"
                          }`}
                        />
                        <span className={u.status === "active" ? "text-emerald-300" : "text-zinc-400"}>
                          {u.status === "disabled" ? "Disabled" : "Active"}
                        </span>
                      </span>
                    </div>

                    {/* Projects */}
                    <div className="flex flex-wrap items-center gap-1.5 pl-12 lg:pl-0 min-w-0">
                      {userProjects.length > 0 ? (
                        userProjects.map((p) => (
                          <span
                            key={p.id}
                            className="inline-flex items-center gap-1 rounded-md bg-[#F97316]/10 px-2 py-0.5 text-[11px] font-medium text-[#FDBA74] border border-[#F97316]/20 max-w-full min-w-0"
                          >
                            <FolderKanban size={10} className="text-[#F97316] shrink-0" />
                            <span className="truncate">{p.name}</span>
                          </span>
                        ))
                      ) : u.userType === "super_admin" ? (
                        <span className="inline-flex items-center rounded-md bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-300 border border-amber-400/20">
                          All Projects
                        </span>
                      ) : (
                        <span className="text-xs text-zinc-500">—</span>
                      )}
                    </div>

                    {/* Status (Desktop) */}
                    <div className="hidden lg:flex items-center shrink-0">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium border ${
                          u.status === "active"
                            ? "bg-emerald-500/10 text-emerald-300 border-emerald-400/20"
                            : "bg-zinc-500/10 text-zinc-400 border-zinc-500/20"
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            u.status === "active" ? "bg-emerald-400" : "bg-zinc-500"
                          }`}
                        />
                        {u.status === "disabled" ? "Disabled" : "Active"}
                      </span>
                    </div>

                    {/* Added Date (Desktop XL+) */}
                    <div className="hidden xl:block text-xs text-zinc-400 tabular-nums whitespace-nowrap">
                      {u.created_at ? new Date(u.created_at).toLocaleDateString() : "—"}
                    </div>

                    {/* Actions Menu */}
                    <div className="flex items-center justify-end shrink-0 absolute right-4 top-3.5 lg:static lg:right-auto lg:top-auto">
                      <DropdownMenu
                        ariaLabel={`Actions for ${u.name}`}
                        items={[
                          {
                            label: "Edit details",
                            icon: <Edit3 size={14} />,
                            onClick: () => {
                              setEditingUser(u);
                              setEditName(u.name);
                              setEditRole(u.userType === "team_user" ? "team_user" : u.role || "freelancer");
                              setEditUsername(u.username || u.email?.split("@")[0] || "");
                              setEditEmail(u.email || (u.username?.includes("@") ? u.username : ""));
                              setEditPassword(generateRandomPassword());
                              setEditProjectIds(u.projects.map((p) => p.id));
                              setEditStatus(u.status || "active");
                              setEditError("");
                            },
                        },
                        {
                          label: u.status === "active" ? "Disable account" : "Enable account",
                          icon: u.status === "active" ? <UserX size={14} /> : <UserCheck size={14} />,
                          onClick: () => handleToggleStatus(u),
                        },
                        {
                          label: "Reset password",
                          icon: <KeyRound size={14} />,
                          onClick: () => {
                            setResettingUser(u);
                            setNewPassword(generateRandomPassword());
                            setResetError("");
                            setResetSuccessMessage("");
                          },
                        },
                        {
                          label: "Delete user",
                          icon: <Trash2 size={14} className="text-rose-500" />,
                          onClick: () => setDeletingUser(u),
                        },
                      ]}
                    />
                  </div>
                </div>
              );
            })}
            {visibleCount < filteredUsers.length && (
              <InfiniteScrollSentinel
                label={`Loading more users (${visibleCount}/${filteredUsers.length})...`}
                onIntersect={() => setVisibleCount((prev) => prev + INFINITE_PAGE_SIZE)}
              />
            )}
            </div>
          </div>
        )}
          </section>
        </div>
      </main>

      {/* ============================================================== */}
      {/* 1. Add User Modal (Supports Freelancers, Team Users & Clients) */}
      {/* ============================================================== */}
      <Modal
        isOpen={showCreate}
        onClose={() => setShowCreate(false)}
        title="Add New User"
        description="Select the type of user you wish to create and grant permissions."
        maxWidth="lg"
      >
        <form onSubmit={handleCreateUser} className="space-y-4">
          {/* User Type Switcher Tabs */}
          <div className={`grid ${isSuperAdmin ? "grid-cols-3" : "grid-cols-2"} gap-2 rounded-xl bg-[#F8F9FB] p-1.5 border border-[#E2E8F0]`}>
            <button
              type="button"
              onClick={() => setCreateType("team_user")}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${createType === "team_user"
                  ? "bg-white text-[#C2410C] shadow-xs border border-[#E2E8F0]"
                  : "text-[#334155] hover:text-[#0F172A]"
                }`}
            >
              <Users size={14} />
              <span>Team Member</span>
            </button>
            {isSuperAdmin && (
              <button
                type="button"
                onClick={() => setCreateType("freelancer")}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${createType === "freelancer" || createType === "super_admin"
                    ? "bg-white text-rose-700 shadow-xs border border-[#E2E8F0]"
                    : "text-[#334155] hover:text-[#0F172A]"
                  }`}
              >
                <Briefcase size={14} />
                <span>Freelancer / Admin</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setCreateType("client")}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${createType === "client"
                  ? "bg-white text-emerald-700 shadow-xs border border-[#E2E8F0]"
                  : "text-[#334155] hover:text-[#0F172A]"
                }`}
            >
              <Building2 size={14} />
              <span>Client</span>
            </button>
          </div>

          {/* Form Fields: Shared Full Name */}
          <div>
            <label className="block text-xs font-semibold text-[#0F172A] mb-1">Full Name</label>
            <input
              type="text"
              value={createName}
              onChange={(e) => setCreateName(e.target.value)}
              placeholder="e.g. Vivek Babu"
              className="h-10 w-full rounded-xl border border-[#E2E8F0] bg-white px-3 text-sm text-[#0F172A] outline-none transition focus:border-[#F97316]"
              required
            />
          </div>

          {/* Freelancer Specific: Email & Role */}
          {(createType === "freelancer" || createType === "super_admin") && (
            <>
              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                  Email Address (Login Identity)
                </label>
                <input
                  type="email"
                  value={createEmail}
                  onChange={(e) => setCreateEmail(e.target.value)}
                  placeholder="e.g. vivek@company.com"
                  className="h-10 w-full rounded-xl border border-[#E2E8F0] bg-white px-3 text-sm text-[#0F172A] outline-none transition focus:border-[#F97316]"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                  Platform Role
                </label>
                <select
                  value={createRole}
                  onChange={(e) => setCreateRole(e.target.value as any)}
                  className="h-10 w-full rounded-xl border border-[#E2E8F0] bg-white px-3 text-sm text-[#0F172A] outline-none transition focus:border-[#F97316]"
                >
                  <option value="freelancer">Freelancer (Create & manage projects)</option>
                  <option value="super_admin">Super Admin (Full platform governance)</option>
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-[#0F172A]">
                    Map Initial Projects (Optional)
                  </label>
                  <span className="text-[11px] text-[#334155]">
                    {createProjectIds.length} selected
                  </span>
                </div>
                <p className="text-[11px] text-[#64748B] mb-2">
                  Assign workspace projects created by Super Admin to this freelancer as Project Lead.
                </p>
                {projects.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[#E2E8F0] p-4 text-center text-xs text-zinc-400">
                    No workspace projects available.
                  </div>
                ) : (
                  <div className="max-h-40 overflow-y-auto rounded-xl border border-[#E2E8F0] bg-white p-2 space-y-1.5">
                    {projects.map((p) => {
                      const checked = createProjectIds.includes(p.id);
                      return (
                        <label
                          key={p.id}
                          className={`flex items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium cursor-pointer transition ${checked
                              ? "bg-[rgba(249,115,22,0.10)] text-[#C2410C] border border-[rgba(249,115,22,0.22)]"
                              : "hover:bg-[#F8F9FB] text-[#0F172A] border border-transparent"
                            }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setCreateProjectIds((prev) => [...prev, p.id]);
                                } else {
                                  setCreateProjectIds((prev) => prev.filter((id) => id !== p.id));
                                }
                              }}
                              className="h-4 w-4 rounded border-gray-300 text-[#F97316] focus:ring-[#F97316]"
                            />
                            <span>{p.name}</span>
                          </div>
                          {checked && (
                            <span className="text-[10px] uppercase font-bold tracking-wider text-[#C2410C] bg-white/80 px-1.5 py-0.5 rounded border border-[rgba(249,115,22,0.25)]">
                              Lead
                            </span>
                          )}
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}

          {/* Team Member Specific: Username & Multi-project */}
          {createType === "team_user" && (
            <>
              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                  Username (Team Login Identifier)
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[#64748B]">
                    @
                  </span>
                  <input
                    type="text"
                    value={createUsername}
                    onChange={(e) => setCreateUsername(e.target.value.toLowerCase())}
                    placeholder="vivek.b"
                    className="h-10 w-full rounded-xl border border-[#E2E8F0] bg-white pl-7 pr-3 text-sm text-[#0F172A] outline-none transition focus:border-[#F97316]"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                  Email Address <span className="text-[#64748B] font-normal">(Optional)</span>
                </label>
                <input
                  type="email"
                  value={createEmail}
                  onChange={(e) => setCreateEmail(e.target.value)}
                  placeholder="e.g. member@company.com"
                  className="h-10 w-full rounded-xl border border-[#E2E8F0] bg-white px-3 text-sm text-[#0F172A] outline-none transition focus:border-[#F97316]"
                />
                <p className="text-[11px] text-[#64748B] mt-1">
                  Used for meeting invitations, task notifications & remuneration allocations.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                  Map to Projects (Multi-Select)
                </label>
                <p className="text-[11px] text-[#64748B] mb-2">
                  Select which projects this team member will have access to in their portal.
                </p>
                <div className="max-h-36 overflow-y-auto rounded-xl border border-[#E2E8F0] bg-white p-2 space-y-1.5">
                  {projects.map((p) => {
                    const checked = createProjectIds.includes(p.id);
                    return (
                      <label
                        key={p.id}
                        className={`flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-xs font-medium cursor-pointer transition ${checked
                            ? "bg-[rgba(249,115,22,0.10)] text-[#C2410C]"
                            : "hover:bg-[#F8F9FB] text-[#0F172A]"
                          }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setCreateProjectIds((prev) => [...prev, p.id]);
                            } else {
                              setCreateProjectIds((prev) => prev.filter((id) => id !== p.id));
                            }
                          }}
                          className="h-4 w-4 rounded border-gray-300 text-[#F97316] focus:ring-[#F97316]"
                        />
                        <span>{p.name}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {/* Client Specific: Project selector */}
          {createType === "client" && (
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                Assigned Project
              </label>
              <select
                value={createClientId}
                onChange={(e) => setCreateClientId(e.target.value)}
                className="h-10 w-full rounded-xl border border-[#E2E8F0] bg-white px-3 text-sm text-[#0F172A] outline-none transition focus:border-[#F97316]"
                required
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Password (All types) */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-semibold text-[#0F172A]">Temporary Password</label>
              <button
                type="button"
                onClick={() => setCreatePassword(generateRandomPassword())}
                className="text-[11px] font-medium text-[#C2410C] hover:underline"
              >
                Generate random
              </button>
            </div>
            <input
              type="text"
              value={createPassword}
              onChange={(e) => setCreatePassword(e.target.value)}
              className="h-10 w-full rounded-xl border border-[#E2E8F0] bg-white px-3 font-mono text-sm text-[#0F172A] outline-none transition focus:border-[#F97316]"
              required
            />
          </div>

          {createError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50/80 p-3 text-xs text-[#E11D48]">
              {createError}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" type="button" onClick={() => setShowCreate(false)}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" isLoading={creating}>
              Create User
            </Button>
          </div>
        </form>
      </Modal>

      {/* ============================================================== */}
      {/* 2. One-Time Credentials Success Modal                          */}
      {/* ============================================================== */}
      {createdSuccess && (
        <Modal
          isOpen={true}
          onClose={() => setCreatedSuccess(null)}
          title="Account Created Successfully"
          description="Copy and share these credentials with the user. Passwords are securely hashed."
        >
          <div className="space-y-4">
            <div className="rounded-2xl border border-[rgba(249,115,22,0.25)] bg-[rgba(249,115,22,0.06)] p-4 text-xs sm:text-sm text-[#0F172A] space-y-2">
              <div className="flex justify-between">
                <span className="font-semibold text-[#334155]">User:</span>
                <span className="font-medium text-[#0F172A]">{createdSuccess.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="font-semibold text-[#334155]">Account Type:</span>
                <span className="font-medium text-[#C2410C]">{createdSuccess.userType}</span>
              </div>
              <div className="flex justify-between">
                <span className="font-semibold text-[#334155]">Login Handle / ID:</span>
                <span className="font-mono font-bold text-[#0F172A]">{createdSuccess.identifier}</span>
              </div>
              <div className="flex justify-between">
                <span className="font-semibold text-[#334155]">Projects:</span>
                <span className="font-medium text-[#0F172A]">
                  {createdSuccess.projectNames.join(", ")}
                </span>
              </div>
              <div className="flex justify-between pt-1 border-t border-[rgba(249,115,22,0.18)]">
                <span className="font-semibold text-[#334155]">Password:</span>
                <span className="font-mono font-bold text-[#C2410C]">
                  {createdSuccess.passwordEntered}
                </span>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                leftIcon={copiedCreds ? <Check size={14} /> : <Copy size={14} />}
                onClick={() => {
                  const text = `REQly Account Details\nName: ${createdSuccess.name}\nType: ${createdSuccess.userType}\nLogin: ${createdSuccess.identifier}\nPassword: ${createdSuccess.passwordEntered}\nProjects: ${createdSuccess.projectNames.join(", ")}`;
                  navigator.clipboard.writeText(text);
                  setCopiedCreds(true);
                  setTimeout(() => setCopiedCreds(false), 2000);
                  toast.success("Credentials copied to clipboard");
                }}
              >
                {copiedCreds ? "Copied" : "Copy Credentials"}
              </Button>
              <Button variant="primary" onClick={() => setCreatedSuccess(null)}>
                Done
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* ============================================================== */}
      {/* 3. Edit User Details Modal                                    */}
      {/* ============================================================== */}
      {editingUser && (
        <Modal
          isOpen={true}
          onClose={() => setEditingUser(null)}
          title={`Edit ${editingUser.roleDisplay}: ${editingUser.name}`}
          description="Update account details, role permissions, and project assignments."
        >
          <form onSubmit={handleSaveEdit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1">Full Name</label>
              <input
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="h-10 w-full rounded-xl border border-[#E2E8F0] bg-white px-3 text-sm text-[#0F172A] outline-none transition focus:border-[#F97316]"
                required
              />
            </div>

            {/* Freelancer/Admin: Role Switcher & Conversion */}
            {(editingUser.userType === "freelancer" || editingUser.userType === "super_admin") && (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                    Platform Role & Account Type
                  </label>
                  <select
                    value={editRole}
                    onChange={(e) => setEditRole(e.target.value)}
                    className="h-10 w-full rounded-xl border border-[#E2E8F0] bg-white px-3 text-sm text-[#0F172A] outline-none transition focus:border-[#F97316]"
                  >
                    <option value="freelancer">Freelancer (Platform Lead)</option>
                    <option value="super_admin">Super Admin (Full Platform Governance)</option>
                    <option value="team_user">👥 Switch Role to: Team Member</option>
                  </select>
                </div>

                {/* If converting to Team Member */}
                {editRole === "team_user" && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 space-y-3">
                    <div className="flex items-start gap-2 text-xs text-amber-900">
                      <Users size={16} className="text-amber-700 shrink-0 mt-0.5" />
                      <p>
                        Switching <strong>{editingUser.name}</strong> to a Team Member will grant them access to the Team Portal (<span className="font-mono">/team</span>) with project assignments.
                      </p>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                        Team Username
                      </label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[#64748B]">
                          @
                        </span>
                        <input
                          type="text"
                          value={editUsername}
                          onChange={(e) => setEditUsername(e.target.value.toLowerCase())}
                          placeholder="username"
                          className="h-9 w-full rounded-lg border border-[#E2E8F0] bg-white pl-7 pr-3 text-xs sm:text-sm text-[#0F172A] outline-none transition focus:border-[#F97316]"
                          required
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                        Map to Projects (Multi-Select)
                      </label>
                      <div className="max-h-32 overflow-y-auto rounded-lg border border-[#E2E8F0] bg-white p-2 space-y-1">
                        {projects.map((p) => {
                          const checked = editProjectIds.includes(p.id);
                          return (
                            <label
                              key={p.id}
                              className={`flex items-center gap-2 rounded px-2 py-1 text-xs cursor-pointer transition ${checked
                                  ? "bg-[rgba(249,115,22,0.10)] text-[#C2410C] font-semibold"
                                  : "hover:bg-[#F8F9FB] text-[#0F172A]"
                                }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setEditProjectIds((prev) => [...prev, p.id]);
                                  } else {
                                    setEditProjectIds((prev) => prev.filter((id) => id !== p.id));
                                  }
                                }}
                                className="h-3.5 w-3.5 rounded border-gray-300 text-[#F97316] focus:ring-[#F97316]"
                              />
                              <span>{p.name}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-xs font-semibold text-[#0F172A]">Team Login Password</label>
                        <button
                          type="button"
                          onClick={() => setEditPassword(generateRandomPassword())}
                          className="text-[10px] font-medium text-[#C2410C] hover:underline"
                        >
                          Generate new
                        </button>
                      </div>
                      <input
                        type="text"
                        value={editPassword}
                        onChange={(e) => setEditPassword(e.target.value)}
                        className="h-9 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 font-mono text-xs sm:text-sm text-[#0F172A] outline-none transition focus:border-[#F97316]"
                        required
                      />
                    </div>
                  </div>
                )}

                {editRole !== "team_user" && (
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-semibold text-[#0F172A]">
                        Map Projects to Freelancer
                      </label>
                      <span className="text-[11px] text-[#334155]">
                        {editProjectIds.length} {editProjectIds.length === 1 ? "project" : "projects"} assigned
                      </span>
                    </div>
                    <p className="text-[11px] text-[#64748B] mb-2">
                      Select workspace projects (including projects created by Super Admin) to map to this freelancer as Project Lead.
                    </p>
                    {projects.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-[#E2E8F0] p-4 text-center text-xs text-zinc-400">
                        No projects found in workspace.
                      </div>
                    ) : (
                      <div className="max-h-44 overflow-y-auto rounded-xl border border-[#E2E8F0] bg-white p-2 space-y-1.5">
                        {projects.map((p) => {
                          const checked = editProjectIds.includes(p.id);
                          return (
                            <label
                              key={p.id}
                              className={`flex items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium cursor-pointer transition ${checked
                                  ? "bg-[rgba(249,115,22,0.10)] text-[#C2410C] border border-[rgba(249,115,22,0.22)]"
                                  : "hover:bg-[#F8F9FB] text-[#0F172A] border border-transparent"
                                }`}
                            >
                              <div className="flex items-center gap-2.5">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      setEditProjectIds((prev) => [...prev, p.id]);
                                    } else {
                                      setEditProjectIds((prev) => prev.filter((id) => id !== p.id));
                                    }
                                  }}
                                  className="h-4 w-4 rounded border-gray-300 text-[#F97316] focus:ring-[#F97316]"
                                />
                                <span className="font-semibold">{p.name}</span>
                              </div>
                              {checked && (
                                <span className="text-[10px] uppercase font-bold tracking-wider text-[#C2410C] bg-white/80 px-1.5 py-0.5 rounded border border-[rgba(249,115,22,0.25)]">
                                  Lead
                                </span>
                              )}
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Team User: Role Switcher & Project Mapping */}
            {editingUser.userType === "team_user" && (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                    Role & Account Type
                  </label>
                  <select
                    value={editRole}
                    onChange={(e) => setEditRole(e.target.value)}
                    className="h-10 w-full rounded-xl border border-[#E2E8F0] bg-white px-3 text-sm text-[#0F172A] outline-none transition focus:border-[#F97316]"
                  >
                    <option value="team_user">Team Member (Project Collaborator)</option>
                    <option value="freelancer">💼 Promote / Switch to: Freelancer</option>
                    <option value="super_admin">👑 Promote / Switch to: Super Admin</option>
                  </select>
                </div>

                {/* If converting to Freelancer or Super Admin */}
                {(editRole === "freelancer" || editRole === "super_admin") ? (
                  <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3.5 space-y-3">
                    <div className="flex items-start gap-2 text-xs text-rose-900">
                      <Briefcase size={16} className="text-rose-700 shrink-0 mt-0.5" />
                      <p>
                        Promoting <strong>{editingUser.name}</strong> to a {editRole === "super_admin" ? "Super Admin" : "Freelancer"} will grant platform dashboard login access (<span className="font-mono">/login</span>) with project management capabilities.
                      </p>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                        Email Address (Dashboard Login Identity)
                      </label>
                      <input
                        type="email"
                        value={editEmail}
                        onChange={(e) => setEditEmail(e.target.value)}
                        placeholder="e.g. user@company.com"
                        className="h-9 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs sm:text-sm text-[#0F172A] outline-none transition focus:border-[#F97316]"
                        required
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-xs font-semibold text-[#0F172A]">Dashboard Login Password</label>
                        <button
                          type="button"
                          onClick={() => setEditPassword(generateRandomPassword())}
                          className="text-[10px] font-medium text-rose-700 hover:underline"
                        >
                          Generate new
                        </button>
                      </div>
                      <input
                        type="text"
                        value={editPassword}
                        onChange={(e) => setEditPassword(e.target.value)}
                        className="h-9 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 font-mono text-xs sm:text-sm text-[#0F172A] outline-none transition focus:border-[#F97316]"
                        required
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-xs font-semibold text-[#0F172A]">
                          Map Projects as Lead
                        </label>
                        <span className="text-[11px] text-[#334155]">
                          {editProjectIds.length} selected
                        </span>
                      </div>
                      <div className="max-h-32 overflow-y-auto rounded-lg border border-[#E2E8F0] bg-white p-2 space-y-1">
                        {projects.map((p) => {
                          const checked = editProjectIds.includes(p.id);
                          return (
                            <label
                              key={p.id}
                              className={`flex items-center justify-between rounded px-2 py-1 text-xs cursor-pointer transition ${checked
                                  ? "bg-[rgba(249,115,22,0.10)] text-[#C2410C] font-semibold"
                                  : "hover:bg-[#F8F9FB] text-[#0F172A]"
                                }`}
                            >
                              <div className="flex items-center gap-2">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      setEditProjectIds((prev) => [...prev, p.id]);
                                    } else {
                                      setEditProjectIds((prev) => prev.filter((id) => id !== p.id));
                                    }
                                  }}
                                  className="h-3.5 w-3.5 rounded border-gray-300 text-[#F97316] focus:ring-[#F97316]"
                                />
                                <span>{p.name}</span>
                              </div>
                              {checked && (
                                <span className="text-[9px] uppercase font-bold text-[#C2410C]">
                                  Lead
                                </span>
                              )}
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                        Email Address <span className="text-[#64748B] font-normal">(Optional)</span>
                      </label>
                      <input
                        type="email"
                        value={editEmail}
                        onChange={(e) => setEditEmail(e.target.value)}
                        placeholder="e.g. member@company.com"
                        className="h-10 w-full rounded-xl border border-[#E2E8F0] bg-white px-3 text-sm text-[#0F172A] outline-none transition focus:border-[#F97316]"
                      />
                      <p className="text-[11px] text-[#64748B] mt-1">
                        Used for meeting invitations, task notifications & remuneration allocations.
                      </p>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                        Assigned Projects
                      </label>
                    <div className="max-h-36 overflow-y-auto rounded-xl border border-[#E2E8F0] bg-white p-2 space-y-1.5">
                      {projects.map((p) => {
                        const checked = editProjectIds.includes(p.id);
                        return (
                          <label
                            key={p.id}
                            className={`flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-xs font-medium cursor-pointer transition ${checked
                                ? "bg-[rgba(249,115,22,0.10)] text-[#C2410C]"
                                : "hover:bg-[#F8F9FB] text-[#0F172A]"
                              }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setEditProjectIds((prev) => [...prev, p.id]);
                                } else {
                                  setEditProjectIds((prev) => prev.filter((id) => id !== p.id));
                                }
                              }}
                              className="h-4 w-4 rounded border-gray-300 text-[#F97316] focus:ring-[#F97316]"
                            />
                            <span>{p.name}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>
            )}

            {/* Client: Project picker */}
            {editingUser.userType === "client" && (
              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                  Assigned Project
                </label>
                <select
                  value={editProjectIds[0] || ""}
                  onChange={(e) => setEditProjectIds([e.target.value])}
                  className="h-10 w-full rounded-xl border border-[#E2E8F0] bg-white px-3 text-sm text-[#0F172A] outline-none transition focus:border-[#F97316]"
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Status */}
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1">Account Status</label>
              <select
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value as any)}
                className="h-10 w-full rounded-xl border border-[#E2E8F0] bg-white px-3 text-sm text-[#0F172A] outline-none transition focus:border-[#F97316]"
              >
                <option value="active">Active (Access granted)</option>
                <option value="disabled">Disabled (Access blocked)</option>
              </select>
            </div>

            {editError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50/80 p-3 text-xs text-[#E11D48]">
                {editError}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" type="button" onClick={() => setEditingUser(null)}>
                Cancel
              </Button>
              <Button variant="primary" type="submit" isLoading={savingEdit}>
                {editingUser.userType !== editRole
                  ? `Convert to ${editRole === "team_user" ? "Team Member" : editRole === "super_admin" ? "Super Admin" : "Freelancer"}`
                  : "Save Changes"}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* ============================================================== */}
      {/* 4. Reset Password Modal (All User Types)                      */}
      {/* ============================================================== */}
      {resettingUser && (
        <Modal
          isOpen={true}
          onClose={() => setResettingUser(null)}
          title={`Reset Password for ${resettingUser.name}`}
          description={`Set a new secure password for this ${resettingUser.roleDisplay.toLowerCase()}.`}
        >
          {resetSuccessMessage ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-4 text-xs sm:text-sm text-emerald-800">
                <p className="font-semibold">Password updated successfully!</p>
                <div className="mt-2 flex items-center justify-between rounded-lg bg-white p-2.5 border border-emerald-200">
                  <span className="font-mono font-bold text-sm text-[#0F172A]">
                    {resetSuccessMessage}
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    leftIcon={<Copy size={13} />}
                    onClick={() => {
                      navigator.clipboard.writeText(resetSuccessMessage);
                      toast.success("Password copied");
                    }}
                  >
                    Copy
                  </Button>
                </div>
              </div>
              <div className="flex justify-end">
                <Button variant="primary" onClick={() => setResettingUser(null)}>
                  Close
                </Button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleResetPassword} className="space-y-4">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-[#0F172A]">New Password</label>
                  <button
                    type="button"
                    onClick={() => setNewPassword(generateRandomPassword())}
                    className="text-[11px] font-medium text-[#C2410C] hover:underline"
                  >
                    Generate random
                  </button>
                </div>
                <input
                  type="text"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="h-10 w-full rounded-xl border border-[#E2E8F0] bg-white px-3 font-mono text-sm text-[#0F172A] outline-none transition focus:border-[#F97316]"
                  required
                />
              </div>

              {resetError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50/80 p-3 text-xs text-[#E11D48]">
                  {resetError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" type="button" onClick={() => setResettingUser(null)}>
                  Cancel
                </Button>
                <Button variant="primary" type="submit" isLoading={resetting}>
                  Update Password
                </Button>
              </div>
            </form>
          )}
        </Modal>
      )}

      {/* ============================================================== */}
      {/* 5. Delete User Confirmation Dialog                            */}
      {/* ============================================================== */}
      {deletingUser && (
        <ConfirmDialog
          isOpen={true}
          onClose={() => setDeletingUser(null)}
          onConfirm={confirmDeleteUser}
          title={`Remove ${deletingUser.roleDisplay}?`}
          description={`Are you sure you want to remove ${deletingUser.name} (${deletingUser.email || deletingUser.username || deletingUser.loginId || "account"
            })? They will immediately lose platform access.`}
          confirmLabel="Delete User"
          variant="danger"
          isLoading={deletingLoading}
        />
      )}
    </div>
  );
}
