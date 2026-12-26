"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  AtSign,
  Building2,
  Check,
  Copy,
  FolderKanban,
  Loader2,
  LogOut,
  Plus,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { toast } from "@/lib/toast";

interface OrganizationItem {
  id: string;
  name: string;
  slug: string;
  status: string;
  role: string | null;
  memberCount: number;
  projectCount: number;
}

interface OrgMember {
  id: string;
  userId: string;
  role: string;
  status: string;
  user: {
    id: string;
    reqlyId?: string | null;
    name: string;
    email?: string;
  };
}

interface OrgInvite {
  id: string;
  email: string;
  reqlyId?: string | null;
  role: string;
  expiresAt: string;
}

interface LookupUser {
  id: string;
  reqlyId?: string | null;
  name: string;
  alreadyMember: boolean;
  currentRole?: string | null;
}

function formatOrgRole(role?: string | null): string {
  if (role === "admin") return "Partner";
  if (role === "owner") return "Owner";
  if (role === "member") return "Member";
  if (role === "viewer") return "Viewer";
  return role ?? "";
}

export default function OrganizationsPage() {
  const [orgs, setOrgs] = useState<OrganizationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedOrgId, setSelectedOrgId] = useState<string | null>(null);
  const [myReqlyId, setMyReqlyId] = useState<string>("");
  const [reqlyIdDraft, setReqlyIdDraft] = useState<string>("");
  const [editingReqlyId, setEditingReqlyId] = useState(false);
  const [savingReqlyId, setSavingReqlyId] = useState(false);
  const [copiedId, setCopiedId] = useState(false);

  // Create org modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newSlug, setNewSlug] = useState("");
  const [creating, setCreating] = useState(false);

  // Members & invites
  const [members, setMembers] = useState<OrgMember[]>([]);
  const [pendingInvites, setPendingInvites] = useState<OrgInvite[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(false);

  // Search & add member
  const [lookupQuery, setLookupQuery] = useState("");
  const [lookingUp, setLookingUp] = useState(false);
  const [lookupAttempted, setLookupAttempted] = useState(false);
  const [lookupResults, setLookupResults] = useState<LookupUser[]>([]);
  const [selectedCandidate, setSelectedCandidate] = useState<LookupUser | null>(null);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [inviteRole, setInviteRole] = useState<"member" | "admin">("member");
  const [adding, setAdding] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement>(null);

  // Leave org modal
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);

  // Member role update
  const [updatingMemberId, setUpdatingMemberId] = useState<string | null>(null);

  // Delete org modal
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirmName, setDeleteConfirmName] = useState("");
  const [deleting, setDeleting] = useState(false);

  const selectedOrg = orgs.find((o) => o.id === selectedOrgId) ?? null;
  const canManageSelected =
    selectedOrg?.role === "owner" || selectedOrg?.role === "admin";
  const canLeaveSelected = Boolean(
    selectedOrg && selectedOrg.role && selectedOrg.role !== "owner"
  );
  const canDeleteSelected = selectedOrg?.role === "owner";

  async function fetchInitial() {
    setLoading(true);
    try {
      const [orgsRes, meRes] = await Promise.all([
        fetch("/api/organizations"),
        fetch("/api/auth/me"),
      ]);
      if (orgsRes.ok) {
        const data = await orgsRes.json();
        const list = Array.isArray(data.organizations)
          ? (data.organizations as OrganizationItem[])
          : [];
        setOrgs(list);
        if (list.length > 0 && !selectedOrgId) {
          setSelectedOrgId(list[0].id);
        }
      }
      if (meRes.ok) {
        const me = await meRes.json();
        const handle = me?.user?.reqlyId ?? "";
        setMyReqlyId(handle);
        setReqlyIdDraft(handle);
      }
    } catch {
      toast.error("Unable to load organizations");
    } finally {
      setLoading(false);
    }
  }

  async function fetchMembers(orgId: string) {
    setLoadingMembers(true);
    try {
      const res = await fetch(`/api/organizations/${orgId}/members`);
      if (!res.ok) throw new Error("Failed to load members");
      const data = await res.json();
      setMembers(Array.isArray(data.members) ? data.members : []);
      setPendingInvites(Array.isArray(data.pendingInvites) ? data.pendingInvites : []);
    } catch {
      setMembers([]);
      setPendingInvites([]);
    } finally {
      setLoadingMembers(false);
    }
  }

  useEffect(() => {
    fetchInitial();
  }, []);

  useEffect(() => {
    if (selectedOrgId) {
      fetchMembers(selectedOrgId);
      setLookupQuery("");
      setLookupResults([]);
      setSelectedCandidate(null);
      setLookupAttempted(false);
      setDropdownOpen(false);
    }
  }, [selectedOrgId]);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  const trimmedQuery = lookupQuery.trim();
  const queryLooksLikeEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedQuery);
  const inputIsEmailMode = trimmedQuery.includes("@");

  useEffect(() => {
    if (!selectedOrgId || !canManageSelected) return;
    const isExactSelection =
      selectedCandidate &&
      ((selectedCandidate.reqlyId &&
        selectedCandidate.reqlyId.toLowerCase() === trimmedQuery.toLowerCase()) ||
        selectedCandidate.name.toLowerCase() === trimmedQuery.toLowerCase());
    if (isExactSelection) return;

    const readyToSearch = inputIsEmailMode
      ? queryLooksLikeEmail
      : trimmedQuery.length >= 2;

    if (!readyToSearch) {
      setLookupResults([]);
      setLookupAttempted(false);
      setLookingUp(false);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLookingUp(true);
      try {
        const qParam = inputIsEmailMode ? trimmedQuery : `@${trimmedQuery}`;
        const res = await fetch(
          `/api/organizations/${selectedOrgId}/member-lookup?q=${encodeURIComponent(qParam)}`,
          { signal: controller.signal }
        );
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Search failed");
        const list = Array.isArray(data.users)
          ? (data.users as LookupUser[])
          : data.found && data.user
            ? [data.user as LookupUser]
            : [];
        setLookupResults(list);
        setLookupAttempted(true);
        setDropdownOpen(true);
      } catch (err) {
        if ((err as { name?: string })?.name !== "AbortError") {
          setLookupResults([]);
          setLookupAttempted(true);
        }
      } finally {
        setLookingUp(false);
      }
    }, 200);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [selectedOrgId, canManageSelected, trimmedQuery, inputIsEmailMode, queryLooksLikeEmail, selectedCandidate]);

  async function handleCreateOrg(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreating(true);
    try {
      const payload: Record<string, string> = { name: newName.trim() };
      if (newSlug.trim()) payload.slug = newSlug.trim().toLowerCase();

      const res = await fetch("/api/organizations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || data.message || "Failed to create organization");

      const created: OrganizationItem = {
        ...data,
        role: data.role || "owner",
        memberCount: 1,
        projectCount: 0,
      };
      setOrgs((prev) => [created, ...prev]);
      setSelectedOrgId(created.id);
      setNewName("");
      setNewSlug("");
      setCreateOpen(false);
      toast.success(`Organization "${created.name}" created`);
    } catch (err) {
      toast.error(
        "Unable to create organization",
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setCreating(false);
    }
  }

  async function handleSaveReqlyId(e: React.FormEvent) {
    e.preventDefault();
    if (!reqlyIdDraft.trim()) return;
    setSavingReqlyId(true);
    try {
      const res = await fetch("/api/organizations/me/reqly-id", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reqlyId: reqlyIdDraft.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || data.message || "Failed to update REQly ID");
      setMyReqlyId(data.reqlyId);
      setReqlyIdDraft(data.reqlyId);
      setEditingReqlyId(false);
      toast.success(`Your REQly ID is now @${data.reqlyId}`);
    } catch (err) {
      toast.error(
        "Unable to update REQly ID",
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setSavingReqlyId(false);
    }
  }

  async function handleAddMember(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedOrgId) return;

    const payload: {
      userId?: string;
      reqlyId?: string;
      email?: string;
      role: "member" | "admin";
    } = { role: inviteRole };

    if (selectedCandidate) {
      if (selectedCandidate.alreadyMember) {
        toast.error("User is already a member of this organization");
        return;
      }
      payload.userId = selectedCandidate.id;
    } else if (queryLooksLikeEmail) {
      payload.email = trimmedQuery;
    } else if (trimmedQuery.length >= 2) {
      payload.reqlyId = trimmedQuery;
    } else {
      return;
    }

    setAdding(true);
    try {
      const res = await fetch(`/api/organizations/${selectedOrgId}/members`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || data.message || "Failed to add member");

      const addedName = data?.member?.user?.name || "Member";
      toast.success(`${addedName} added to organization`);
      setLookupQuery("");
      setLookupResults([]);
      setSelectedCandidate(null);
      setLookupAttempted(false);
      setDropdownOpen(false);
      fetchMembers(selectedOrgId);
      setOrgs((prev) =>
        prev.map((o) =>
          o.id === selectedOrgId ? { ...o, memberCount: o.memberCount + 1 } : o
        )
      );
    } catch (err) {
      toast.error(
        "Unable to add member",
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setAdding(false);
    }
  }

  async function handleDeleteOrg(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedOrgId || !selectedOrg) return;
    if (selectedOrg.projectCount > 0) {
      toast.error("Cannot delete organization with linked projects");
      return;
    }
    if (deleteConfirmName.trim() !== selectedOrg.name.trim()) {
      toast.error("Organization name does not match");
      return;
    }

    setDeleting(true);
    try {
      const res = await fetch(`/api/organizations/${selectedOrgId}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || data.message || "Failed to delete organization");
      const deletedName = selectedOrg.name;
      const remaining = orgs.filter((o) => o.id !== selectedOrgId);
      setOrgs(remaining);
      setSelectedOrgId(remaining[0]?.id ?? null);
      setDeleteOpen(false);
      setDeleteConfirmName("");
      toast.success(`Organization "${deletedName}" deleted`);
    } catch (err) {
      toast.error(
        "Unable to delete organization",
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setDeleting(false);
    }
  }

  async function handleLeaveOrg() {
    if (!selectedOrgId || !selectedOrg) return;
    setLeaving(true);
    try {
      const res = await fetch(`/api/organizations/${selectedOrgId}/leave`, {
        method: "POST",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || data.message || "Failed to leave organization");
      const leavingName = selectedOrg.name;
      const remaining = orgs.filter((o) => o.id !== selectedOrgId);
      setOrgs(remaining);
      setSelectedOrgId(remaining[0]?.id ?? null);
      setLeaveOpen(false);
      toast.success(`You left "${leavingName}"`);
    } catch (err) {
      toast.error(
        "Unable to leave organization",
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setLeaving(false);
    }
  }

  async function handleRevokeInvite(inviteId: string) {
    if (!selectedOrgId) return;
    try {
      const res = await fetch(`/api/organizations/${selectedOrgId}/invites/${inviteId}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Failed to revoke invite");
      setPendingInvites((prev) => prev.filter((i) => i.id !== inviteId));
      toast.success("Invite revoked");
    } catch {
      toast.error("Unable to revoke invite");
    }
  }

  async function handleUpdateMemberRole(memberId: string, newRole: "member" | "admin") {
    if (!selectedOrgId) return;
    setUpdatingMemberId(memberId);
    try {
      const res = await fetch(`/api/organizations/${selectedOrgId}/members/${memberId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: newRole }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || data.message || "Failed to update role");
      setMembers((prev) =>
        prev.map((m) => (m.id === memberId ? { ...m, role: newRole } : m))
      );
      toast.success(`Role updated to ${formatOrgRole(newRole)}`);
    } catch (err) {
      toast.error(
        "Unable to update role",
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setUpdatingMemberId(null);
    }
  }

  async function handleRemoveMember(memberId: string) {
    if (!selectedOrgId) return;
    try {
      const res = await fetch(`/api/organizations/${selectedOrgId}/members/${memberId}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || data.message || "Failed to remove member");
      setMembers((prev) => prev.filter((m) => m.id !== memberId));
      toast.success("Member removed");
      setOrgs((prev) =>
        prev.map((o) =>
          o.id === selectedOrgId
            ? { ...o, memberCount: Math.max(0, o.memberCount - 1) }
            : o
        )
      );
    } catch (err) {
      toast.error(
        "Unable to remove member",
        err instanceof Error ? err.message : undefined
      );
    }
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-100">
            Organizations
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-zinc-400">
            Create workspaces, manage members by unique <span className="font-mono text-zinc-300">@reqlyId</span> or email.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {!editingReqlyId ? (
            <div className="inline-flex items-center gap-1.5 rounded-xl border border-[#26211D] bg-[#12100E] px-3 py-1.5 text-xs">
              <span className="text-zinc-500">Your ID:</span>
              <span className="font-mono font-semibold text-[#FB923C]">
                {myReqlyId ? `@${myReqlyId}` : "Not set"}
              </span>
              {myReqlyId && (
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(`@${myReqlyId}`);
                    setCopiedId(true);
                    setTimeout(() => setCopiedId(false), 1800);
                    toast.success("Copied your REQly ID");
                  }}
                  className="text-zinc-400 hover:text-zinc-100 cursor-pointer"
                  title="Copy your REQly ID"
                >
                  {copiedId ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
                </button>
              )}
              <button
                type="button"
                onClick={() => setEditingReqlyId(true)}
                className="ml-1 text-[11px] font-medium text-zinc-400 hover:text-zinc-100 underline cursor-pointer"
              >
                {myReqlyId ? "Edit" : "Set"}
              </button>
            </div>
          ) : (
            <form onSubmit={handleSaveReqlyId} className="flex items-center gap-1.5">
              <input
                type="text"
                value={reqlyIdDraft}
                onChange={(e) => setReqlyIdDraft(e.target.value)}
                placeholder="your-handle"
                className="h-8 w-36 rounded-lg border border-[#26211D] bg-[#080706] px-2.5 font-mono text-xs text-zinc-100 focus:border-[#F97316] focus:outline-none"
              />
              <Button type="submit" size="sm" variant="primary" isLoading={savingReqlyId}>
                Save
              </Button>
              <button
                type="button"
                onClick={() => setEditingReqlyId(false)}
                className="p-1 text-zinc-400 hover:text-zinc-100 cursor-pointer"
              >
                <X size={14} />
              </button>
            </form>
          )}

          <Button
            variant="primary"
            size="md"
            leftIcon={<Plus size={15} />}
            onClick={() => setCreateOpen(true)}
          >
            Create Organization
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20 text-zinc-400 gap-2 text-sm">
          <Loader2 size={16} className="animate-spin" />
          Loading organizations...
        </div>
      ) : orgs.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#26211D] bg-[#12100E]/60 p-12 text-center space-y-4">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-[rgba(249,115,22,0.12)] text-[#F97316] border border-[rgba(249,115,22,0.2)]">
            <Building2 size={22} />
          </div>
          <div>
            <h2 className="text-base font-semibold text-zinc-100">No organizations yet</h2>
            <p className="mt-1 text-xs sm:text-sm text-zinc-400 max-w-sm mx-auto">
              Create your first organization to group projects and invite collaborators by their @reqlyId or email.
            </p>
          </div>
          <Button
            variant="primary"
            size="md"
            leftIcon={<Plus size={15} />}
            onClick={() => setCreateOpen(true)}
          >
            Create Organization
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-5 items-start">
          {/* Org List */}
          <div className="space-y-2.5">
            {orgs.map((org) => {
              const active = org.id === selectedOrgId;
              return (
                <button
                  key={org.id}
                  type="button"
                  onClick={() => setSelectedOrgId(org.id)}
                  className={`w-full text-left rounded-2xl border p-4 transition cursor-pointer ${
                    active
                      ? "border-[#F97316]/60 bg-[#1A1614]"
                      : "border-[#26211D] bg-[#12100E] hover:border-zinc-700"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-zinc-100">{org.name}</p>
                      <p className="truncate font-mono text-[11px] text-zinc-500 mt-0.5">
                        {org.slug}
                      </p>
                    </div>
                    {org.role && (
                      <span className="shrink-0 rounded-md border border-[#26211D] bg-[#080706] px-2 py-0.5 text-[10px] font-semibold uppercase text-[#FB923C]">
                        {formatOrgRole(org.role)}
                      </span>
                    )}
                  </div>
                  <div className="mt-3 flex items-center gap-4 text-[11px] text-zinc-400">
                    <span className="inline-flex items-center gap-1">
                      <Users size={12} /> {org.memberCount}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <FolderKanban size={12} /> {org.projectCount}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Selected Org Members & Invites */}
          {selectedOrg && (
            <div className="rounded-2xl border border-[#26211D] bg-[#12100E] p-5 sm:p-6 space-y-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold text-zinc-100">{selectedOrg.name}</h2>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    {canManageSelected
                      ? "Add members by @reqlyId or email, and manage workspace access."
                      : "Members of this organization."}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {canDeleteSelected && (
                    <Button
                      type="button"
                      variant="danger"
                      size="sm"
                      leftIcon={<Trash2 size={13} />}
                      onClick={() => {
                        setDeleteConfirmName("");
                        setDeleteOpen(true);
                      }}
                    >
                      Delete
                    </Button>
                  )}
                  {canLeaveSelected && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      leftIcon={<LogOut size={13} />}
                      onClick={() => setLeaveOpen(true)}
                    >
                      Leave
                    </Button>
                  )}
                </div>
              </div>

              {canManageSelected && (
                <div className="rounded-xl border border-[#26211D] bg-[#080706] p-4 space-y-3">
                  <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    Find & Add Member
                  </p>
                  <form onSubmit={handleAddMember} className="flex flex-col sm:flex-row gap-2">
                    <div ref={searchBoxRef} className="relative flex-1">
                      <AtSign
                        size={14}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-white pointer-events-none"
                      />
                      <input
                        type="text"
                        value={lookupQuery}
                        onFocus={() => {
                          if (lookupResults.length > 0 || lookupAttempted) {
                            setDropdownOpen(true);
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Escape") setDropdownOpen(false);
                        }}
                        onChange={(e) => {
                          const raw = e.target.value;
                          const cleaned = raw.startsWith("@") ? raw.replace(/^@+/, "") : raw;
                          setLookupQuery(cleaned);
                          setSelectedCandidate(null);
                          setLookupAttempted(false);
                        }}
                        placeholder={inputIsEmailMode ? "email@example.com" : "reqlyId or email"}
                        autoComplete="off"
                        className="h-10 w-full rounded-xl border border-[#26211D] bg-[#12100E] pl-9 pr-8 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#F97316] focus:outline-none"
                      />
                      {lookingUp && (
                        <Loader2
                          size={14}
                          className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-zinc-500"
                        />
                      )}

                      {dropdownOpen && (lookupResults.length > 0 || (lookupAttempted && !lookingUp)) && (
                        <div className="absolute left-0 right-0 top-full z-30 mt-1.5 overflow-hidden rounded-xl border border-[#26211D] bg-[#12100E] shadow-xl">
                          {lookupResults.length > 0 ? (
                            <ul className="max-h-60 overflow-y-auto divide-y divide-[#26211D]/70">
                              {lookupResults.map((user) => (
                                <li key={user.id}>
                                  <button
                                    type="button"
                                    disabled={user.alreadyMember}
                                    onClick={() => {
                                      setSelectedCandidate(user);
                                      setLookupQuery(user.reqlyId ?? user.name);
                                      setDropdownOpen(false);
                                    }}
                                    className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 text-left transition ${
                                      user.alreadyMember
                                        ? "opacity-60 cursor-not-allowed"
                                        : "hover:bg-[#1A1614] cursor-pointer"
                                    }`}
                                  >
                                    <div className="min-w-0">
                                      <p className="truncate text-sm font-medium text-zinc-100">
                                        {user.name}
                                      </p>
                                      {user.reqlyId && (
                                        <p className="truncate font-mono text-xs text-[#FB923C]">
                                          @{user.reqlyId}
                                        </p>
                                      )}
                                    </div>
                                    {user.alreadyMember ? (
                                      <span className="shrink-0 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-400">
                                        Already member ({formatOrgRole(user.currentRole)})
                                      </span>
                                    ) : (
                                      <span className="shrink-0 text-[11px] font-medium text-zinc-400">
                                        Select
                                      </span>
                                    )}
                                  </button>
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className="px-3 py-2.5 text-xs text-zinc-400">
                              No active REQly user found for{" "}
                              <span className="font-mono text-zinc-200">
                                {inputIsEmailMode ? trimmedQuery : `@${trimmedQuery}`}
                              </span>
                              .
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                    <select
                      aria-label="Member role"
                      value={inviteRole}
                      onChange={(e) =>
                        setInviteRole(e.target.value as "member" | "admin")
                      }
                      className="h-10 rounded-xl border border-[#26211D] bg-[#12100E] px-3 text-xs font-semibold text-zinc-200 focus:border-[#F97316] focus:outline-none cursor-pointer"
                    >
                      <option value="member">Member</option>
                      {selectedOrg.role === "owner" && <option value="admin">Partner</option>}
                    </select>
                    <Button
                      type="submit"
                      variant="primary"
                      size="md"
                      isLoading={adding}
                      leftIcon={<UserPlus size={14} />}
                      disabled={
                        selectedCandidate
                          ? selectedCandidate.alreadyMember
                          : inputIsEmailMode
                            ? !queryLooksLikeEmail
                            : trimmedQuery.length < 2
                      }
                    >
                      Add
                    </Button>
                  </form>

                  {selectedCandidate && (
                    <div className="flex items-center justify-between gap-3 rounded-xl border border-[#F97316]/40 bg-[#1A1614] px-3.5 py-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#F97316]/15 text-[#FB923C]">
                          <Check size={14} />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-zinc-100">
                            {selectedCandidate.name}
                            {selectedCandidate.reqlyId && (
                              <span className="ml-1.5 font-mono text-xs text-[#FB923C]">
                                @{selectedCandidate.reqlyId}
                              </span>
                            )}
                          </p>
                          <p className="text-[11px] text-zinc-400">
                            Selected — will be added as{" "}
                            <span className="font-semibold text-zinc-200">
                              {formatOrgRole(inviteRole)}
                            </span>
                            . Click <span className="font-semibold text-[#FB923C]">Add</span> to confirm.
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCandidate(null);
                          setLookupQuery("");
                        }}
                        title="Clear selection"
                        className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-zinc-400 hover:bg-[#12100E] hover:text-zinc-100 cursor-pointer"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Members list */}
              <div className="space-y-2.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Members ({members.length})
                </p>
                {loadingMembers ? (
                  <p className="text-xs text-zinc-500">Loading members...</p>
                ) : (
                  <div className="space-y-2">
                    {members.map((m) => (
                      <div
                        key={m.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-[#26211D] bg-[#080706] px-4 py-3"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-zinc-100">
                            {m.user.name}
                          </p>
                          <div className="flex items-center gap-2 text-xs text-zinc-500">
                            {m.user.reqlyId && (
                              <span className="font-mono text-[#FB923C]">@{m.user.reqlyId}</span>
                            )}
                            {m.user.email && <span className="truncate">{m.user.email}</span>}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {selectedOrg.role === "owner" && m.role !== "owner" ? (
                            <select
                              aria-label={`Change role for ${m.user.name}`}
                              value={m.role}
                              disabled={updatingMemberId === m.id}
                              onChange={(e) =>
                                handleUpdateMemberRole(
                                  m.id,
                                  e.target.value as "member" | "admin"
                                )
                              }
                              className="h-7 rounded-md border border-[#26211D] bg-[#12100E] px-2 text-[10px] font-semibold uppercase text-zinc-200 focus:border-[#F97316] focus:outline-none disabled:opacity-50 cursor-pointer"
                            >
                              {m.role === "viewer" && (
                                <option value="viewer" disabled>
                                  Viewer
                                </option>
                              )}
                              <option value="member">Member</option>
                              <option value="admin">Partner</option>
                            </select>
                          ) : (
                            <span className="rounded-md border border-[#26211D] bg-[#12100E] px-2 py-0.5 text-[10px] font-semibold uppercase text-zinc-300">
                              {formatOrgRole(m.role)}
                            </span>
                          )}
                          {canManageSelected && m.role !== "owner" && (
                            <button
                              type="button"
                              onClick={() => handleRemoveMember(m.id)}
                              title="Remove member"
                              className="grid h-7 w-7 place-items-center rounded-lg text-zinc-500 hover:bg-rose-500/10 hover:text-rose-400 transition cursor-pointer"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Pending Invites */}
              {canManageSelected && pendingInvites.length > 0 && (
                <div className="space-y-2.5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    Pending Invites ({pendingInvites.length})
                  </p>
                  <div className="space-y-2">
                    {pendingInvites.map((inv) => (
                      <div
                        key={inv.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-[#26211D] bg-[#080706]/60 px-4 py-2.5"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium text-zinc-200">{inv.email}</p>
                          <p className="text-[11px] text-zinc-500">
                            Role: {formatOrgRole(inv.role)}
                            {inv.reqlyId ? ` • @${inv.reqlyId}` : ""}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRevokeInvite(inv.id)}
                          className="text-xs font-medium text-rose-400 hover:text-rose-300 cursor-pointer"
                        >
                          Revoke
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Delete Organization Modal */}
      <Modal
        isOpen={deleteOpen}
        onClose={() => {
          if (!deleting) {
            setDeleteOpen(false);
            setDeleteConfirmName("");
          }
        }}
        title="Delete Organization"
        description={
          selectedOrg
            ? `Permanently delete "${selectedOrg.name}". This action cannot be undone.`
            : undefined
        }
        footer={
          <>
            <Button
              variant="outline"
              size="md"
              type="button"
              disabled={deleting}
              onClick={() => {
                setDeleteOpen(false);
                setDeleteConfirmName("");
              }}
            >
              Cancel
            </Button>
            <Button
              variant="danger-solid"
              size="md"
              type="submit"
              form="delete-org-form"
              isLoading={deleting}
              disabled={
                !selectedOrg ||
                selectedOrg.projectCount > 0 ||
                deleteConfirmName.trim() !== selectedOrg.name.trim()
              }
            >
              Delete Organization
            </Button>
          </>
        }
      >
        <form id="delete-org-form" onSubmit={handleDeleteOrg} className="space-y-4">
          {selectedOrg && selectedOrg.projectCount > 0 ? (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
              This organization still has{" "}
              <span className="font-semibold">
                {selectedOrg.projectCount} linked project{selectedOrg.projectCount === 1 ? "" : "s"}
              </span>
              . Move or remove those projects before deleting this organization.
            </div>
          ) : (
            <>
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
                Deleting this organization will remove{" "}
                <span className="font-semibold">
                  {selectedOrg?.memberCount ?? 0} member{(selectedOrg?.memberCount ?? 0) === 1 ? "" : "s"}
                </span>{" "}
                and any pending invites.
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-1.5">
                  Type{" "}
                  <span className="font-mono normal-case text-zinc-100">
                    {selectedOrg?.name}
                  </span>{" "}
                  to confirm
                </label>
                <input
                  type="text"
                  autoComplete="off"
                  value={deleteConfirmName}
                  onChange={(e) => setDeleteConfirmName(e.target.value)}
                  placeholder={selectedOrg?.name}
                  className="h-10 w-full rounded-xl border border-[#26211D] bg-[#080706] px-3 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-rose-500 focus:outline-none"
                />
              </div>
            </>
          )}
        </form>
      </Modal>

      {/* Leave Organization Modal */}
      <Modal
        isOpen={leaveOpen}
        onClose={() => !leaving && setLeaveOpen(false)}
        title="Leave Organization"
        description={
          selectedOrg
            ? `Are you sure you want to leave "${selectedOrg.name}"? You will lose access to this organization until someone adds you again.`
            : undefined
        }
        footer={
          <>
            <Button
              variant="outline"
              size="md"
              type="button"
              disabled={leaving}
              onClick={() => setLeaveOpen(false)}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              size="md"
              type="button"
              isLoading={leaving}
              onClick={handleLeaveOrg}
            >
              Leave Organization
            </Button>
          </>
        }
      >
        <p className="text-xs text-zinc-400">
          Organization owners cannot leave their own organization.
        </p>
      </Modal>

      {/* Create Organization Modal */}
      <Modal
        isOpen={createOpen}
        onClose={() => !creating && setCreateOpen(false)}
        title="Create Organization"
        description="Set up a workspace to organize projects and invite team members by @reqlyId or email."
        footer={
          <>
            <Button
              variant="outline"
              size="md"
              type="button"
              disabled={creating}
              onClick={() => setCreateOpen(false)}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              size="md"
              type="submit"
              form="create-org-form"
              isLoading={creating}
              disabled={newName.trim().length < 2}
            >
              Create Organization
            </Button>
          </>
        }
      >
        <form id="create-org-form" onSubmit={handleCreateOrg} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-1.5">
              Organization Name <span className="text-rose-400">*</span>
            </label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={120}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. Acme Studio"
              className="h-10 w-full rounded-xl border border-[#26211D] bg-[#080706] px-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#F97316] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-1.5">
              Slug <span className="text-zinc-500 font-normal">(optional)</span>
            </label>
            <input
              type="text"
              maxLength={50}
              value={newSlug}
              onChange={(e) => setNewSlug(e.target.value)}
              placeholder="e.g. acme-studio"
              className="h-10 w-full rounded-xl border border-[#26211D] bg-[#080706] px-3 font-mono text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#F97316] focus:outline-none"
            />
          </div>
        </form>
      </Modal>
    </div>
  );
}
