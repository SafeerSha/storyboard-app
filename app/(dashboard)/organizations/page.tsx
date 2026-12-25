"use client";

import React, { useEffect, useState } from "react";
import {
  Building2,
  Check,
  Copy,
  FolderKanban,
  Loader2,
  Plus,
  Search,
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
  role: string;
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

  // Lookup & invite
  const [lookupQuery, setLookupQuery] = useState("");
  const [lookingUp, setLookingUp] = useState(false);
  const [lookupAttempted, setLookupAttempted] = useState(false);
  const [lookupResult, setLookupResult] = useState<LookupUser | null>(null);
  const [inviteRole, setInviteRole] = useState<"member" | "viewer" | "admin">("member");
  const [inviting, setInviting] = useState(false);

  const selectedOrg = orgs.find((o) => o.id === selectedOrgId) ?? null;
  const canManageSelected =
    selectedOrg?.role === "owner" || selectedOrg?.role === "admin";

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
      setLookupResult(null);
      setLookupAttempted(false);
    }
  }, [selectedOrgId]);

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

  async function handleLookup(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedOrgId || !lookupQuery.trim()) return;
    setLookingUp(true);
    setLookupAttempted(false);
    setLookupResult(null);
    try {
      const res = await fetch(
        `/api/organizations/${selectedOrgId}/member-lookup?q=${encodeURIComponent(lookupQuery.trim())}`
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Lookup failed");
      setLookupResult(data.found ? (data.user as LookupUser) : null);
      setLookupAttempted(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Lookup failed");
    } finally {
      setLookingUp(false);
    }
  }

  async function handleSendInvite(target: { reqlyId?: string; email?: string }) {
    if (!selectedOrgId) return;
    setInviting(true);
    try {
      const res = await fetch(`/api/organizations/${selectedOrgId}/invites`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...target, role: inviteRole }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || data.message || "Failed to send invite");
      toast.success("Invitation sent");
      setLookupQuery("");
      setLookupResult(null);
      setLookupAttempted(false);
      fetchMembers(selectedOrgId);
    } catch (err) {
      toast.error(
        "Unable to send invite",
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setInviting(false);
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
    } catch (err) {
      toast.error(
        "Unable to remove member",
        err instanceof Error ? err.message : undefined
      );
    }
  }

  const trimmedQuery = lookupQuery.trim();
  const queryLooksLikeEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedQuery);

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
                    <span className="shrink-0 rounded-md border border-[#26211D] bg-[#080706] px-2 py-0.5 text-[10px] font-semibold uppercase text-[#FB923C]">
                      {org.role}
                    </span>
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
              <div>
                <h2 className="text-lg font-semibold text-zinc-100">{selectedOrg.name}</h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Manage members and pending invitations for this organization.
                </p>
              </div>

              {canManageSelected && (
                <div className="rounded-xl border border-[#26211D] bg-[#080706] p-4 space-y-3">
                  <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    Find & Invite Member
                  </p>
                  <form onSubmit={handleLookup} className="flex flex-col sm:flex-row gap-2">
                    <div className="relative flex-1">
                      <Search
                        size={14}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500"
                      />
                      <input
                        type="text"
                        value={lookupQuery}
                        onChange={(e) => {
                          setLookupQuery(e.target.value);
                          setLookupAttempted(false);
                          setLookupResult(null);
                        }}
                        placeholder="Enter exact @reqlyId or email address..."
                        className="h-10 w-full rounded-xl border border-[#26211D] bg-[#12100E] pl-9 pr-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#F97316] focus:outline-none"
                      />
                    </div>
                    <select
                      value={inviteRole}
                      onChange={(e) =>
                        setInviteRole(e.target.value as "member" | "viewer" | "admin")
                      }
                      className="h-10 rounded-xl border border-[#26211D] bg-[#12100E] px-3 text-xs font-semibold text-zinc-200 focus:border-[#F97316] focus:outline-none cursor-pointer"
                    >
                      <option value="member">Member</option>
                      <option value="viewer">Viewer</option>
                      {selectedOrg.role === "owner" && <option value="admin">Admin</option>}
                    </select>
                    <Button
                      type="submit"
                      variant="secondary"
                      size="md"
                      isLoading={lookingUp}
                      disabled={lookupQuery.trim().length < 3}
                    >
                      Lookup
                    </Button>
                  </form>

                  {lookupResult && (
                    <div className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-[#12100E] p-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-zinc-100 truncate">
                          {lookupResult.name}
                        </p>
                        {lookupResult.reqlyId && (
                          <p className="font-mono text-xs text-[#FB923C]">
                            @{lookupResult.reqlyId}
                          </p>
                        )}
                      </div>
                      {lookupResult.alreadyMember ? (
                        <span className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-400">
                          Already member ({lookupResult.currentRole})
                        </span>
                      ) : (
                        <Button
                          variant="primary"
                          size="sm"
                          isLoading={inviting}
                          leftIcon={<UserPlus size={13} />}
                          onClick={() =>
                            handleSendInvite(
                              lookupResult.reqlyId
                                ? { reqlyId: lookupResult.reqlyId }
                                : { email: trimmedQuery }
                            )
                          }
                        >
                          Invite
                        </Button>
                      )}
                    </div>
                  )}

                  {lookupAttempted && !lookupResult && (
                    <div className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-[#12100E] p-3">
                      <p className="text-xs text-zinc-400">
                        No active REQly user found for{" "}
                        <span className="font-mono text-zinc-200">{trimmedQuery}</span>.
                      </p>
                      {queryLooksLikeEmail && (
                        <Button
                          variant="primary"
                          size="sm"
                          isLoading={inviting}
                          leftIcon={<UserPlus size={13} />}
                          onClick={() => handleSendInvite({ email: trimmedQuery })}
                        >
                          Send email invite
                        </Button>
                      )}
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
                          <span className="rounded-md border border-[#26211D] bg-[#12100E] px-2 py-0.5 text-[10px] font-semibold uppercase text-zinc-300">
                            {m.role}
                          </span>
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
                            Role: {inv.role}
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
              placeholder="e.g. Xmiravo Studio"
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
              placeholder="e.g. xmiravo-studio"
              className="h-10 w-full rounded-xl border border-[#26211D] bg-[#080706] px-3 font-mono text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#F97316] focus:outline-none"
            />
          </div>
        </form>
      </Modal>
    </div>
  );
}
