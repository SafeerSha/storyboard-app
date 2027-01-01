"use client";

import { useEffect, useState, useCallback } from "react";
import {
  Bot,
  Calculator,
  CheckCircle2,
  Copy,
  Check,
  LogOut,
  Mail,
  Plug,
  Plus,
  Save,
  Send,
  Rocket,
  ShieldCheck,
  Sparkles,
  User,
  Users,
  KeyRound,
} from "lucide-react";
import { DashboardHeader } from "@/components/layout/DashboardHeader";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { ChangePasswordModal } from "@/components/ChangePasswordModal";
import { toast } from "@/lib/toast";
import { RemunerationClient } from "@/app/(dashboard)/remuneration/RemunerationClient";
import { McpServerTab } from "@/components/settings/McpServerTab";
import { ReleasesAdminTab } from "@/components/settings/ReleasesAdminTab";
import { VersionPill } from "@/components/releases/VersionPill";
import { getAppBuildId, getAppSemver, openReleaseNotes } from "@/lib/releases";

export default function SettingsPage() {
  const [activeTab, setActiveTab] = useState<"general" | "remuneration" | "quotations" | "mcp" | "releases">("general");
  const [email, setEmail] = useState<string | null>(null);
  const [role, setRole] = useState<string>("freelancer");
  const [name, setName] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [showChangePassword, setShowChangePassword] = useState(false);

  // Super Admin — Create Freelancer state
  const [showCreateFreelancer, setShowCreateFreelancer] = useState(false);
  const [newFreelancerName, setNewFreelancerName] = useState("");
  const [newFreelancerEmail, setNewFreelancerEmail] = useState("");
  const [newFreelancerPassword, setNewFreelancerPassword] = useState("");
  const [creatingFreelancer, setCreatingFreelancer] = useState(false);
  const [createFreelancerError, setCreateFreelancerError] = useState("");
  const [createdFreelancerCreds, setCreatedFreelancerCreds] = useState<{
    name: string;
    email: string;
    password: string;
  } | null>(null);
  const [copiedFreelancerCreds, setCopiedFreelancerCreds] = useState(false);

  function generatePassword() {
    const chars = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$%^&*";
    const bytes = new Uint32Array(12);
    if (typeof window !== "undefined" && window.crypto?.getRandomValues) {
      window.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 0xffffffff);
    }
    return Array.from(bytes, (b) => chars[b % chars.length]).join("");
  }

  async function handleCreateFreelancer(e: React.FormEvent) {
    e.preventDefault();
    if (!newFreelancerName.trim() || !newFreelancerEmail.trim() || !newFreelancerPassword.trim()) return;
    setCreatingFreelancer(true);
    setCreateFreelancerError("");
    try {
      const res = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newFreelancerName.trim(),
          email: newFreelancerEmail.trim().toLowerCase(),
          password: newFreelancerPassword,
          role: "freelancer",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create account.");
      toast.success("REQly user account created successfully");
      setCreatedFreelancerCreds({
        name: newFreelancerName.trim(),
        email: newFreelancerEmail.trim().toLowerCase(),
        password: newFreelancerPassword,
      });
      setShowCreateFreelancer(false);
      setNewFreelancerName("");
      setNewFreelancerEmail("");
      setNewFreelancerPassword("");
    } catch (err: any) {
      setCreateFreelancerError(err.message || "Failed to create account.");
    } finally {
      setCreatingFreelancer(false);
    }
  }

  // Email settings state
  const [emailFrom, setEmailFrom] = useState<string>("");
  const [fullName, setFullName] = useState<string>("");
  const [settingsLoading, setSettingsLoading] = useState(false);
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [settingsSaved, setSettingsSaved] = useState(false);

  // Fetch email settings from DB
  const fetchEmailSettings = useCallback(async () => {
    setSettingsLoading(true);
    try {
      const res = await fetch("/api/settings");
      const data = await res.json();
      if (data?.ok && data?.settings) {
        setEmailFrom(data.settings.email_from || "");
        setFullName(data.settings.full_name || "");
      }
    } catch (err) {
      console.error("Failed to load email settings:", err);
    } finally {
      setSettingsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchEmailSettings();
  }, [fetchEmailSettings]);

  async function handleSaveEmailSettings() {
    setSettingsSaving(true);
    setSettingsSaved(false);
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email_from: emailFrom.trim(),
          full_name: fullName.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save settings");
      toast.success("Email settings saved successfully.");
      setSettingsSaved(true);
      setTimeout(() => setSettingsSaved(false), 3000);
    } catch (err: any) {
      toast.error(err.message || "Failed to save email settings.");
    } finally {
      setSettingsSaving(false);
    }
  }

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get("tab");
      if (tabParam === "remuneration") {
        setActiveTab("remuneration");
      } else if (tabParam === "quotations" || tabParam === "sent_quotations") {
        setActiveTab("quotations");
      } else if (tabParam === "mcp" || tabParam === "mcp-server") {
        setActiveTab("mcp");
      } else if (tabParam === "releases") {
        setActiveTab("releases");
      }
    }

    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.user) {
          setEmail(data.user.email || null);
          setRole(data.user.role || data.actorType || "freelancer");
          setName(data.user.name || data.user.fullName || "");
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  function handleTabChange(tab: "general" | "remuneration" | "quotations" | "mcp" | "releases") {
    setActiveTab(tab);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (tab === "general") {
        url.searchParams.delete("tab");
      } else {
        url.searchParams.set("tab", tab);
      }
      window.history.replaceState({}, "", url.toString());
    }
  }

  async function handleSignOut() {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    toast.flash("success", "Signed out successfully");
    window.location.href = "/login";
  }

  const roleTitle = role === "super_admin" ? "Super Admin Account" : "REQly User";
  const roleSubtitle =
    role === "super_admin"
      ? "Authenticated workspace primary administrator"
      : "Signed in to your REQly account";
  const displayLabel = name.trim() || fullName.trim() || roleTitle;
  const avatarInitials = (name.trim() || fullName.trim() || email || "R")
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || "")
    .join("") || "R";
  const previewFrom =
    emailFrom.trim() ||
    (fullName.trim()
      ? `${fullName.trim()} <your-email@reqly.in>`
      : "Your Name <your-email@reqly.in>");

  return (
    <div className="settings-page">
      <DashboardHeader
        eyebrow="MANAGE"
        title="Settings"
        description={
          activeTab === "remuneration"
            ? "Calculate project effort, rate models, and expected remuneration."
            : activeTab === "quotations"
              ? "Track sent quotations, client review decisions, negotiation discussions, and revocations."
              : activeTab === "mcp"
                ? "Generate a personal token and connect REQly MCP to your coding agent."
                : activeTab === "releases"
                  ? "Publish Play Store–style version release notes and fixes for logged-in users."
                  : "Account preferences and system configurations."
        }
        maxWidth="max-w-[1440px]"
      />

      <main className="mx-auto max-w-[1440px] px-4 py-5 sm:px-6 sm:py-6 lg:px-8 space-y-5 transition-all duration-200">
        {/* Navigation Tabs */}
        <div className="flex items-center gap-2 border-b border-[#26211D] pb-4 overflow-x-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none] -mx-4 px-4 sm:mx-0 sm:px-0">
          <button
            type="button"
            onClick={() => handleTabChange("general")}
            className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold transition-all ${activeTab === "general"
              ? "bg-[#F97316] text-white shadow-[0_4px_16px_rgba(249,115,22,0.3)]"
              : "bg-[#12100E] border border-[#26211D] text-stone-300 hover:bg-[#1A1614] hover:border-[#F97316]/40 hover:text-white"
              }`}
          >
            <User size={15} className={activeTab === "general" ? "text-white" : "text-stone-400"} />
            <span>Account & Workspace</span>
          </button>

          <button
            type="button"
            onClick={() => handleTabChange("remuneration")}
            className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold transition-all ${activeTab === "remuneration"
              ? "bg-[#F97316] text-white shadow-[0_4px_16px_rgba(249,115,22,0.3)]"
              : "bg-[#12100E] border border-[#26211D] text-stone-300 hover:bg-[#1A1614] hover:border-[#F97316]/40 hover:text-white"
              }`}
          >
            <Calculator
              size={15}
              className={activeTab === "remuneration" ? "text-white" : "text-[#F97316]"}
            />
            <span>Quotation Estimator</span>
            <span
              className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${activeTab === "remuneration"
                ? "bg-[#C2410C] text-white"
                : "bg-[#F97316]/15 text-[#FDBA74] border border-[#F97316]/25"
                }`}
            >
              AI
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleTabChange("quotations")}
            className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold transition-all ${activeTab === "quotations"
              ? "bg-[#F97316] text-white shadow-[0_4px_16px_rgba(249,115,22,0.3)]"
              : "bg-[#12100E] border border-[#26211D] text-stone-300 hover:bg-[#1A1614] hover:border-[#F97316]/40 hover:text-white"
              }`}
          >
            <Send
              size={14}
              className={activeTab === "quotations" ? "text-white" : "text-[#F97316]"}
            />
            <span>Sent Quotations</span>
            <span
              className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${activeTab === "quotations"
                ? "bg-[#C2410C] text-white"
                : "bg-[#F97316]/15 text-[#FDBA74] border border-[#F97316]/25"
                }`}
            >
              Proposals
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleTabChange("mcp")}
            className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold transition-all ${activeTab === "mcp"
              ? "bg-[#F97316] text-white shadow-[0_4px_16px_rgba(249,115,22,0.3)]"
              : "bg-[#12100E] border border-[#26211D] text-stone-300 hover:bg-[#1A1614] hover:border-[#F97316]/40 hover:text-white"
              }`}
          >
            <Plug
              size={15}
              className={activeTab === "mcp" ? "text-white" : "text-[#F97316]"}
            />
            <span>MCP Server</span>
          </button>

          {role === "super_admin" && (
            <button
              type="button"
              onClick={() => handleTabChange("releases")}
              className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold transition-all ${activeTab === "releases"
                ? "bg-[#F97316] text-white shadow-[0_4px_16px_rgba(249,115,22,0.3)]"
                : "bg-[#12100E] border border-[#26211D] text-stone-300 hover:bg-[#1A1614] hover:border-[#F97316]/40 hover:text-white"
                }`}
            >
              <Rocket
                size={15}
                className={activeTab === "releases" ? "text-white" : "text-[#F97316]"}
              />
              <span>Releases</span>
            </button>
          )}
        </div>

        {/* Tab Content */}
        {activeTab === "releases" && role === "super_admin" ? (
          <ReleasesAdminTab />
        ) : activeTab === "mcp" ? (
          <McpServerTab />
        ) : activeTab === "remuneration" || activeTab === "quotations" ? (
          <div className="animate-in fade-in duration-200">
            <RemunerationClient
              activeView={activeTab === "quotations" ? "quotations" : "calculator"}
              onViewChange={(view) => handleTabChange(view === "quotations" ? "quotations" : "remuneration")}
            />
          </div>
        ) : (
          <div className="space-y-5 animate-in fade-in duration-200">
            {/* Compact Full-Width Account Banner */}
            <section className="rounded-2xl border border-[#26211D] bg-[#12100E] p-5 sm:p-6">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
                <div className="flex items-start sm:items-center gap-4 min-w-0">
                  <div className="grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-[#F97316]/25 to-[#EA580C]/10 border border-[#F97316]/35 text-[#FDBA74] text-lg font-bold tracking-tight shrink-0">
                    {avatarInitials}
                  </div>
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base sm:text-lg font-semibold text-white tracking-tight truncate">
                        {displayLabel}
                      </h2>
                      <span className="inline-flex items-center rounded-md bg-[#F97316]/15 border border-[#F97316]/25 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#FDBA74]">
                        {role === "super_admin" ? "Super Admin" : "REQly User"}
                      </span>
                    </div>
                    <p className="text-xs text-stone-400">{roleSubtitle}</p>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-0.5">
                      <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-stone-200 break-all">
                        <Mail size={13} className="text-stone-400 shrink-0" />
                        {loading ? "Loading account..." : email || "user@reqly"}
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-xs text-emerald-400">
                        <CheckCircle2 size={13} className="shrink-0" />
                        Secure Auth Session
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-[#26211D]">
                  <Button
                    variant="danger"
                    size="sm"
                    leftIcon={<LogOut size={14} />}
                    onClick={handleSignOut}
                  >
                    Sign out of REQly
                  </Button>
                </div>
              </div>
            </section>

            {/* Primary Settings Row */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              {/* Email Sender Identity Card */}
              <section className="lg:col-span-7 rounded-2xl border border-[#26211D] bg-[#12100E] p-5 sm:p-6 flex flex-col justify-between gap-5">
                <div className="space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#26211D] pb-4">
                    <div className="flex items-center gap-3">
                      <div className="grid h-9 w-9 place-items-center rounded-xl bg-[#F97316]/15 border border-[#F97316]/25 text-[#FB923C] shrink-0">
                        <Mail size={17} />
                      </div>
                      <div>
                        <h3 className="text-base font-semibold text-white tracking-tight">
                          Email Sender Identity
                        </h3>
                        <p className="text-xs text-stone-400">
                          Configure the name and &quot;From&quot; address used on outgoing emails
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      {settingsSaved && (
                        <span className="text-xs text-emerald-400 font-medium animate-in fade-in duration-300">
                          ✓ Saved
                        </span>
                      )}
                      <Button
                        variant="primary"
                        size="sm"
                        leftIcon={settingsSaved ? <CheckCircle2 size={14} /> : <Save size={14} />}
                        onClick={handleSaveEmailSettings}
                        disabled={settingsSaving || settingsLoading}
                      >
                        {settingsSaving ? "Saving..." : settingsSaved ? "Saved" : "Save Email Settings"}
                      </Button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1.5">
                        Display Name
                      </label>
                      <input
                        type="text"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="e.g. Your Name"
                        disabled={settingsLoading}
                        className="w-full rounded-xl border border-[#26211D] bg-[#1A1614] px-3.5 py-2.5 text-sm text-white placeholder-stone-500 focus:outline-none focus:ring-2 focus:ring-[#F97316]/30 focus:border-[#F97316] transition-all disabled:opacity-50"
                      />
                      <p className="mt-1.5 text-[11px] text-stone-400">
                        Your name as it appears in sent emails
                      </p>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1.5">
                        Email From Address
                      </label>
                      <input
                        type="text"
                        value={emailFrom}
                        onChange={(e) => setEmailFrom(e.target.value)}
                        placeholder="e.g. Your Name <your-email@reqly.in>"
                        disabled={settingsLoading}
                        className="w-full rounded-xl border border-[#26211D] bg-[#1A1614] px-3.5 py-2.5 text-xs font-mono text-white placeholder-stone-500 focus:outline-none focus:ring-2 focus:ring-[#F97316]/30 focus:border-[#F97316] transition-all disabled:opacity-50"
                      />
                      <p className="mt-1.5 text-[11px] text-stone-400">
                        Format: <code className="bg-[#1A1614] border border-[#26211D] px-1 py-0.5 rounded text-[10px] text-stone-300">Name &lt;email@domain.com&gt;</code>
                      </p>
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-[#26211D] bg-[#1A1614]/70 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                      Outgoing &quot;From&quot; Preview
                    </p>
                    <p className="mt-0.5 font-mono text-xs text-stone-200 truncate">
                      {previewFrom}
                    </p>
                  </div>
                  <span className="text-[11px] text-stone-400 shrink-0">
                    Quotations, discussions &amp; recalls
                  </span>
                </div>
              </section>

              {/* Security & Password Card */}
              <section className="lg:col-span-5 rounded-2xl border border-[#26211D] bg-[#12100E] p-5 sm:p-6 flex flex-col justify-between gap-5">
                <div className="space-y-4">
                  <div className="flex items-center gap-3 border-b border-[#26211D] pb-4">
                    <div className="grid h-9 w-9 place-items-center rounded-xl bg-[#F97316]/15 border border-[#F97316]/25 text-[#FB923C] shrink-0">
                      <KeyRound size={17} />
                    </div>
                    <div>
                      <h3 className="text-base font-semibold text-white tracking-tight">
                        Security & Password
                      </h3>
                      <p className="text-xs text-stone-400">Manage your account login credentials</p>
                    </div>
                  </div>

                  <p className="text-xs sm:text-sm text-stone-400 leading-relaxed">
                    To protect your account, changing your password requires a 6-digit one-time verification code sent to{" "}
                    <span className="text-stone-200 font-medium">{email || "your account email"}</span>.
                  </p>
                </div>

                <Button
                  variant="secondary"
                  size="sm"
                  className="w-full"
                  leftIcon={<KeyRound size={14} className="text-[#F97316]" />}
                  onClick={() => setShowChangePassword(true)}
                  disabled={loading || !email}
                >
                  Change Password
                </Button>
              </section>
            </div>

            {/* Super Admin Only Row */}
            {role === "super_admin" && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch">
                {/* AI Engine Card */}
                <section className="rounded-2xl border border-[#26211D] bg-[#12100E] p-5 sm:p-6 space-y-4">
                  <div className="flex items-center gap-3 border-b border-[#26211D] pb-4">
                    <div className="grid h-9 w-9 place-items-center rounded-xl bg-[#F97316]/15 border border-[#F97316]/25 text-[#FB923C] shrink-0">
                      <Bot size={18} />
                    </div>
                    <div>
                      <h3 className="text-base font-semibold text-white tracking-tight">
                        AI Requirements Engine
                      </h3>
                      <p className="text-xs text-stone-400">Powered by Google Gemini</p>
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                    <div className="rounded-xl border border-[#26211D] bg-[#1A1614]/70 p-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-stone-400 font-medium">Model</span>
                        <Badge variant="approved" size="sm" showIcon={false}>
                          Active
                        </Badge>
                      </div>
                      <p className="mt-2 text-sm font-semibold text-white">Gemini 2.5 Flash</p>
                      <p className="mt-1 text-[11px] text-stone-400">Structured JSON output schema</p>
                    </div>

                    <div className="rounded-xl border border-[#26211D] bg-[#1A1614]/70 p-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-stone-400 font-medium">Features</span>
                        <Sparkles size={14} className="text-[#F97316]" />
                      </div>
                      <p className="mt-2 text-sm font-semibold text-white">Story Decomposition</p>
                      <p className="mt-1 text-[11px] text-stone-400">Criteria, assumptions &amp; Epics</p>
                    </div>
                  </div>
                </section>

                {/* User Management Card */}
                <section className="rounded-2xl border border-[#F97316]/30 bg-[#16120E] p-5 sm:p-6 flex flex-col justify-between gap-4">
                  <div className="space-y-4">
                    <div className="flex items-center gap-3 border-b border-[#26211D] pb-4 min-w-0">
                      <div className="grid h-9 w-9 place-items-center rounded-xl bg-[#F97316]/15 border border-[#F97316]/30 text-[#FB923C] shrink-0">
                        <Users size={17} />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-semibold text-white tracking-tight">
                            User Management
                          </h3>
                          <span className="inline-flex items-center rounded-md bg-[#F97316]/15 border border-[#F97316]/30 px-2 py-0.5 text-[10px] font-semibold text-[#FDBA74]">
                            Super Admin
                          </span>
                        </div>
                        <p className="text-xs text-stone-400">
                          Create REQly user workspace accounts
                        </p>
                      </div>
                    </div>

                    <div className="rounded-xl border border-dashed border-[#F97316]/30 bg-[#F97316]/5 p-3.5">
                      <p className="text-xs text-stone-300 leading-relaxed">
                        REQly user accounts have access to their own organizations, projects, clients, inbox, and settings — but cannot access team member management or other users&apos; data.
                      </p>
                    </div>
                  </div>

                  <Button
                    variant="primary"
                    size="sm"
                    className="w-full"
                    leftIcon={<Plus size={14} />}
                    onClick={() => {
                      setNewFreelancerName("");
                      setNewFreelancerEmail("");
                      setNewFreelancerPassword(generatePassword());
                      setCreateFreelancerError("");
                      setShowCreateFreelancer(true);
                    }}
                  >
                    Add User
                  </Button>
                </section>

                {/* Role & Session Isolation Card */}
                <section className="rounded-2xl border border-[#26211D] bg-[#12100E] p-5 sm:p-6 space-y-3">
                  <div className="flex items-center gap-3 border-b border-[#26211D] pb-4">
                    <div className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-500/15 border border-emerald-500/25 text-emerald-400 shrink-0">
                      <ShieldCheck size={18} />
                    </div>
                    <div>
                      <h3 className="text-base font-semibold text-white tracking-tight">
                        Role & Session Isolation
                      </h3>
                      <p className="text-xs text-stone-400">Client vs Team vs Admin Boundary</p>
                    </div>
                  </div>

                  <p className="text-xs text-stone-400 leading-relaxed">
                    REQly users authenticate via email &amp; password. Clients authenticate via project-scoped 6-digit PINs. Team members authenticate via assigned user sessions. All API routes enforce strict role boundaries and project authorization.
                  </p>
                </section>
              </div>
            )}

            {/* About & Updates Card */}
            <section className="rounded-2xl border border-[#26211D] bg-[#12100E] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <h3 className="text-base font-semibold text-white tracking-tight">
                  About &amp; Updates
                </h3>
                <p className="text-xs text-stone-400">
                  REQly <span className="font-mono text-zinc-200">v{getAppSemver()}</span> · Build{" "}
                  <span className="font-mono text-zinc-400">#{getAppBuildId()}</span>
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  leftIcon={<Rocket size={14} />}
                  onClick={() => openReleaseNotes()}
                >
                  What&apos;s New
                </Button>
                <div className="hidden">
                  <VersionPill autoShowOnNewRelease={false} />
                </div>
              </div>
            </section>
          </div>
        )}
      </main>

      {/* Create Freelancer Modal — Super Admin Only */}
      <Modal
        isOpen={showCreateFreelancer}
        onClose={() => setShowCreateFreelancer(false)}
        title="Add REQly User Account"
        description="Create a new REQly user account."
        footer={
          <>
            <Button variant="outline" type="button" onClick={() => setShowCreateFreelancer(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              type="submit"
              form="create-freelancer-form"
              isLoading={creatingFreelancer}
              disabled={!newFreelancerName.trim() || !newFreelancerEmail.trim() || !newFreelancerPassword.trim()}
            >
              Create Account
            </Button>
          </>
        }
      >
        <form id="create-freelancer-form" onSubmit={handleCreateFreelancer} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#334155] mb-1.5">
              Full Name <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              autoFocus
              value={newFreelancerName}
              onChange={(e) => setNewFreelancerName(e.target.value)}
              placeholder="e.g. Vivek Babu"
              className="h-10 w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 text-sm text-[#0F172A] outline-none transition focus:border-[#F97316] focus:ring-1 focus:ring-[rgba(249,115,22,0.14)]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#334155] mb-1.5">
              Email Address <span className="text-rose-500">*</span>
            </label>
            <input
              type="email"
              required
              autoCapitalize="none"
              autoCorrect="off"
              value={newFreelancerEmail}
              onChange={(e) => setNewFreelancerEmail(e.target.value.toLowerCase())}
              placeholder="e.g. vivek@example.com"
              className="h-10 w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 text-sm font-mono text-[#0F172A] outline-none transition focus:border-[#F97316] focus:ring-1 focus:ring-[rgba(249,115,22,0.14)]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-[#334155]">
                Initial Password <span className="text-rose-500">*</span>
              </label>
              <button
                type="button"
                onClick={() => setNewFreelancerPassword(generatePassword())}
                className="text-xs text-[#C2410C] hover:underline"
              >
                Regenerate
              </button>
            </div>
            <input
              type="text"
              required
              value={newFreelancerPassword}
              onChange={(e) => setNewFreelancerPassword(e.target.value)}
              className="h-10 w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 text-sm font-mono text-[#0F172A] outline-none transition focus:border-[#F97316] focus:ring-1 focus:ring-[rgba(249,115,22,0.14)]"
            />
            <p className="mt-1 text-[11px] text-[#64748B]">Share this with the freelancer — they should change it after first login.</p>
          </div>

          {createFreelancerError && (
            <p className="text-xs text-rose-600 bg-rose-50 p-2.5 rounded-lg">{createFreelancerError}</p>
          )}
        </form>
      </Modal>

      {/* Credentials Reveal Modal */}
      <Modal
        isOpen={Boolean(createdFreelancerCreds)}
        onClose={() => setCreatedFreelancerCreds(null)}
        title="REQly User Account Created"
        description="Share these credentials with the user to grant them access."
        footer={
          <Button variant="primary" onClick={() => setCreatedFreelancerCreds(null)}>
            Done
          </Button>
        }
      >
        {createdFreelancerCreds && (
          <div className="space-y-4">
            <div className="rounded-xl border border-[#C5E8DB] bg-[#E3F4ED]/60 p-4 space-y-2">
              <div className="flex items-center justify-between text-xs text-[#059669] font-medium">
                <span>Full Name:</span>
                <span className="font-semibold text-[#0F172A]">{createdFreelancerCreds.name}</span>
              </div>
              <div className="flex items-center justify-between text-xs text-[#059669] font-medium">
                <span>Email:</span>
                <span className="font-mono font-bold text-[#0F172A]">{createdFreelancerCreds.email}</span>
              </div>
              <div className="flex items-center justify-between text-xs text-[#059669] font-medium">
                <span>Password:</span>
                <span className="font-mono font-bold text-[#0F172A]">{createdFreelancerCreds.password}</span>
              </div>
            </div>

            <Button
              variant="secondary"
              className="w-full"
              leftIcon={copiedFreelancerCreds ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
              onClick={() => {
                const text = `Reqly Login\nURL: ${window.location.origin}/login\nEmail: ${createdFreelancerCreds.email}\nPassword: ${createdFreelancerCreds.password}`;
                navigator.clipboard.writeText(text);
                setCopiedFreelancerCreds(true);
                setTimeout(() => setCopiedFreelancerCreds(false), 2000);
                toast.success("Credentials copied to clipboard");
              }}
            >
              {copiedFreelancerCreds ? "Copied!" : "Copy credentials"}
            </Button>
          </div>
        )}
      </Modal>

      <ChangePasswordModal
        isOpen={showChangePassword}
        onClose={() => setShowChangePassword(false)}
        userEmail={email || ""}
      />
    </div>
  );
}
