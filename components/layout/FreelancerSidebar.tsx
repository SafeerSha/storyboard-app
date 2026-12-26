"use client";

import React, { useEffect, useState, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Building2,
  Calendar,
  ChevronDown,
  FolderKanban,
  CheckSquare,
  LayoutDashboard,
  Lightbulb,
  LogOut,
  Moon,
  PanelBottom,
  Receipt,
  Settings,
  ShieldCheck,
  Sun,
  Users,
  BotMessageSquare,
} from "lucide-react";
import { useTheme } from "@/components/ThemeProvider";
import { createClient } from "@/lib/supabase/client";
import { toast } from "@/lib/toast";
import { DashboardUser, useDashboard } from "./FreelancerLayout";
import { StoryBoardLogo } from "@/components/brand/StoryBoardLogo";
import { MobileNavigationSheet, NavSheetItem, NavSheetSection } from "./MobileNavigationSheet";
import { MobileBottomDock, MobileDockItem } from "./MobileBottomDock";
import { AppDock, DockSectionConfig } from "./AppDock";

interface FreelancerSidebarProps {
  mobileOpen: boolean;
  setMobileOpen: (open: boolean) => void;
  initialUser?: DashboardUser | null;
}

export function FreelancerSidebar({
  mobileOpen,
  setMobileOpen,
  initialUser = null,
}: FreelancerSidebarProps) {
  const pathname = usePathname();
  const { theme, toggleTheme } = useTheme();
  const { desktopNavMode, toggleDesktopNavMode } = useDashboard();
  const [userEmail, setUserEmail] = useState<string | null>(initialUser?.email || null);
  const [userRole, setUserRole] = useState<string>(initialUser?.role || "freelancer");
  const [userNameState, setUserNameState] = useState<string>(initialUser?.name || "");
  const [showUserMenu, setShowUserMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // If initialUser wasn't provided, fetch it
    if (!initialUser) {
      fetch("/api/auth/me")
        .then((r) => r.json())
        .then((data) => {
          const resolvedUser = data?.user;
          if ((data?.authenticated || data?.actorType) && resolvedUser) {
            setUserEmail(resolvedUser.email || resolvedUser.username || "");
            setUserRole(
              data?.actorType === "team_user"
                ? "collaborator"
                : resolvedUser.role || data?.actorType || "freelancer"
            );
            setUserNameState(resolvedUser.name || resolvedUser.email?.split("@")[0] || "REQly User");
          }
        })
        .catch(() => {
          // Fallback to client-side supabase fetch
          const supabase = createClient();
          supabase.auth.getUser().then(({ data }) => {
            if (data?.user?.email) {
              setUserEmail(data.user.email);
              supabase
                .from("freelancer_profiles")
                .select("name, role")
                .eq("id", data.user.id)
                .single()
                .then((res) => {
                  if (res.data?.role) setUserRole(res.data.role);
                  if (res.data?.name) setUserNameState(res.data.name);
                });
            }
          });
        });
    }
  }, [initialUser]);

  // Click away for desktop user profile menu
  useEffect(() => {
    if (!showUserMenu) return;
    function handleClickOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setShowUserMenu(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [showUserMenu]);

  async function handleSignOut() {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
    } catch {
      // Ignore when running purely on NestJS backend
    }
    toast.flash("success", "Signed out successfully");
    window.location.href = "/login";
  }

  const isOverviewActive = pathname === "/";
  const isProjectsActive = pathname.startsWith("/project") || pathname.startsWith("/projects");
  const isTasksActive = pathname.startsWith("/tasks");
  const isMeetingsActive = pathname.startsWith("/meetings");
  const isInboxActive = pathname.startsWith("/inbox");
  const isClientsActive = pathname.startsWith("/clients");
  const isSettingsActive = pathname.startsWith("/settings") || pathname === "/remuneration" || pathname.startsWith("/remuneration/");
  const isUsersActive = pathname.startsWith("/users");
  const isOrganizationsActive = pathname.startsWith("/organizations");
  const isRemunerationsActive = pathname.startsWith("/remunerations");

  const closeMobile = () => setMobileOpen(false);

  const userName =
    userNameState ||
    (userEmail
      ? userEmail.split("@")[0]
      : userRole === "super_admin"
      ? "Super Admin"
      : "REQly User");
  const roleDisplay =
    userRole === "super_admin"
      ? "Super Admin"
      : userRole === "collaborator"
      ? "Collaborator"
      : "REQly User";
  const userInitials = userName
    ? userName.slice(0, 2).toUpperCase()
    : userEmail
    ? userEmail.slice(0, 2).toUpperCase()
    : "SB";

  // Mobile Bottom Dock shortcuts (1-tap access in thumb zone)
  const mobileDockItems: MobileDockItem[] = [
    {
      id: "dock-overview",
      label: "Overview",
      href: "/",
      icon: LayoutDashboard,
      isActive: isOverviewActive,
      onClick: closeMobile,
    },
    {
      id: "dock-projects",
      label: "Projects",
      href: "/projects",
      icon: FolderKanban,
      isActive: isProjectsActive,
      onClick: closeMobile,
    },
    {
      id: "dock-meetings",
      label: "Meetings",
      href: "/meetings",
      icon: Calendar,
      isActive: isMeetingsActive,
      onClick: closeMobile,
    },
    {
      id: "dock-inbox",
      label: "Ideas",
      href: "/inbox",
      icon: Lightbulb,
      isActive: isInboxActive,
      onClick: closeMobile,
    },
    {
      id: "dock-remunerations",
      label: "Payments",
      href: "/remunerations",
      icon: Receipt,
      isActive: isRemunerationsActive,
      onClick: closeMobile,
    },
    {
      id: "dock-settings",
      label: "Settings",
      href: "/settings",
      icon: Settings,
      isActive: isSettingsActive,
      onClick: closeMobile,
    },
  ];

  // Mobile Action Sheet Config (Full feature sheet sliding from bottom)
  const sheetQuickTiles: NavSheetItem[] = [
    {
      id: "sheet-overview",
      label: "Overview",
      href: "/",
      icon: LayoutDashboard,
      isActive: isOverviewActive,
    },
    {
      id: "sheet-projects",
      label: "Projects",
      href: "/projects",
      icon: FolderKanban,
      isActive: isProjectsActive,
    },
    {
      id: "sheet-tasks",
      label: "Tasks",
      href: "/tasks",
      icon: CheckSquare,
      isActive: isTasksActive,
    },
    {
      id: "sheet-inbox",
      label: "Ideas Inbox",
      href: "/inbox",
      icon: Lightbulb,
      isActive: isInboxActive,
    },
    {
      id: "sheet-copilot",
      label: "AI Copilot",
      href: "#",
      icon: BotMessageSquare,
      isActive: false,
      onClick: () => {
        setMobileOpen(false);
        window.dispatchEvent(new CustomEvent("storyboard:open-copilot"));
      },
    },
    {
      id: "sheet-settings",
      label: "Settings",
      href: "/settings",
      icon: Settings,
      isActive: isSettingsActive,
    },
  ];

  const sheetSections: NavSheetSection[] = [
    {
      id: "manage",
      title: "Manage & Administration",
      items: [
        {
          id: "sheet-meetings",
          label: "Meetings",
          href: "/meetings",
          icon: Calendar,
          isActive: isMeetingsActive,
          description: "Schedule & review client meetings, demos & standups",
        },
        {
          id: "sheet-remunerations",
          label: "Remunerations",
          href: "/remunerations",
          icon: Receipt,
          isActive: isRemunerationsActive,
          description: "Track client payments, installments & proofs",
        },
        {
          id: "sheet-clients",
          label: "Clients",
          href: "/clients",
          icon: Users,
          isActive: isClientsActive,
          description: "Manage client organizations & projects",
        },
        {
          id: "sheet-organizations",
          label: "Organizations",
          href: "/organizations",
          icon: Building2,
          isActive: isOrganizationsActive,
          description: "Create workspaces and invite members by @reqlyId or email",
        },
        {
          id: "sheet-users",
          label: "Users",
          href: "/users",
          icon: ShieldCheck,
          isActive: isUsersActive,
          description: "Manage platform users & project access",
        },
        {
          id: "sheet-settings-item",
          label: "Preferences",
          href: "/settings",
          icon: Settings,
          isActive: isSettingsActive && !isUsersActive,
          description: "Workspace preferences, AI engine & remuneration",
        },
      ],
    },
  ];

  const desktopDockSections: DockSectionConfig[] = [
    {
      id: "dock-workspace",
      items: [
        {
          id: "dock-overview",
          label: "Overview",
          href: "/",
          icon: LayoutDashboard,
          isActive: isOverviewActive,
        },
        {
          id: "dock-projects",
          label: "Projects",
          href: "/projects",
          icon: FolderKanban,
          isActive: isProjectsActive,
        },
        {
          id: "dock-tasks",
          label: "Tasks",
          href: "/tasks",
          icon: CheckSquare,
          isActive: isTasksActive,
        },
        {
          id: "dock-meetings",
          label: "Meetings",
          href: "/meetings",
          icon: Calendar,
          isActive: isMeetingsActive,
        },
        {
          id: "dock-inbox",
          label: "Ideas",
          href: "/inbox",
          icon: Lightbulb,
          isActive: isInboxActive,
        },
      ],
    },
    {
      id: "dock-manage",
      items: [
        {
          id: "dock-remunerations",
          label: "Payments",
          href: "/remunerations",
          icon: Receipt,
          isActive: isRemunerationsActive,
        },
        {
          id: "dock-clients",
          label: "Clients",
          href: "/clients",
          icon: Users,
          isActive: isClientsActive,
        },
        {
          id: "dock-organizations",
          label: "Organizations",
          href: "/organizations",
          icon: Building2,
          isActive: isOrganizationsActive,
        },
        {
          id: "dock-users",
          label: "Users",
          href: "/users",
          icon: ShieldCheck,
          isActive: isUsersActive,
        },
        {
          id: "dock-settings",
          label: "Settings",
          href: "/settings",
          icon: Settings,
          isActive: isSettingsActive && !isUsersActive,
        },
      ],
    },
  ];

  const navItemClass = (active: boolean) =>
    `relative flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-xs sm:text-sm transition-all font-medium ${
      active
        ? "bg-gradient-to-r from-[#F97316]/20 via-[#EA580C]/10 to-transparent border border-[#F97316]/40 text-[#FDBA74] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] before:absolute before:left-0 before:top-1.5 before:bottom-1.5 before:w-[3px] before:rounded-r-full before:bg-[#F97316] before:shadow-[0_0_8px_rgba(249,115,22,0.8)]"
        : "text-stone-300 hover:bg-[#1A1614]/85 hover:text-white border border-transparent"
    }`;

  const renderDesktopNav = () => (
    <div className="flex h-full flex-col bg-transparent">
      {/* Brand Header with Ambient Aura */}
      <div className="flex h-[76px] items-center border-b border-[#26211D] px-5 bg-[radial-gradient(ellipse_at_top_left,rgba(249,115,22,0.16),rgba(249,115,22,0.08)_50%,transparent_75%)]">
        <Link
          href="/"
          className="flex items-center group focus-visible:outline-none"
        >
          <StoryBoardLogo
            size="md"
            variant="full"
            badge={userRole === "super_admin" ? "Admin" : undefined}
          />
        </Link>
      </div>

      {/* Navigation Groups */}
      <div className="flex-1 overflow-y-auto px-2.5 py-4 space-y-5">
        {/* Workspace group */}
        <div>
          <p className="px-2.5 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
            Workspace
          </p>
          <nav className="space-y-0.5">
            <Link href="/" className={navItemClass(isOverviewActive)}>
              <LayoutDashboard
                size={16}
                className={isOverviewActive ? "text-[#F97316] drop-shadow-[0_0_6px_rgba(249,115,22,0.55)]" : "text-zinc-400"}
              />
              <span>Overview</span>
            </Link>
            <Link href="/projects" className={navItemClass(isProjectsActive)}>
              <FolderKanban
                size={16}
                className={isProjectsActive ? "text-[#F97316] drop-shadow-[0_0_6px_rgba(249,115,22,0.55)]" : "text-zinc-400"}
              />
              <span>Projects</span>
            </Link>

            <Link href="/tasks" className={navItemClass(isTasksActive)}>
              <CheckSquare
                size={16}
                className={isTasksActive ? "text-[#F97316] drop-shadow-[0_0_6px_rgba(249,115,22,0.55)]" : "text-zinc-400"}
              />
              <span>Tasks</span>
            </Link>

            <Link href="/meetings" className={navItemClass(isMeetingsActive)}>
              <Calendar
                size={16}
                className={isMeetingsActive ? "text-[#F97316] drop-shadow-[0_0_6px_rgba(249,115,22,0.55)]" : "text-zinc-400"}
              />
              <span>Meetings</span>
            </Link>

            <Link
              href="/inbox"
              className={`${navItemClass(isInboxActive)} justify-between group`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Lightbulb
                  size={16}
                  className={
                    isInboxActive
                      ? "text-[#F97316] drop-shadow-[0_0_6px_rgba(249,115,22,0.55)]"
                      : "text-zinc-400 group-hover:text-[#F97316]"
                  }
                />
                <span className="truncate">Project Inbox</span>
              </div>
              <span className="rounded bg-[#F97316]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#FB923C] border border-[#F97316]/30">
                Ideas
              </span>
            </Link>

            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent("storyboard:open-copilot"))}
              className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs sm:text-sm transition-all text-[#FED7AA] bg-gradient-to-r from-[#F97316]/15 via-[#1A1614]/90 to-[#EA580C]/10 hover:from-[#F97316]/25 hover:to-[#EA580C]/20 border border-[#F97316]/35 hover:border-[#F97316]/60 shadow-[0_0_16px_rgba(249,115,22,0.12)] font-medium group cursor-pointer"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <BotMessageSquare size={16} className="text-[#FB923C] group-hover:scale-110 transition-transform" />
                <span className="truncate">AI Copilot</span>
              </div>
              <span className="rounded bg-[#080706] px-1.5 py-0.5 text-[10px] font-mono text-[#FED7AA] font-semibold border border-[#FB923C]/30">
                Ctrl+J
              </span>
            </button>
          </nav>
        </div>

        {/* Manage group */}
        <div>
          <p className="px-2.5 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
            Manage
          </p>
          <nav className="space-y-0.5">
            <Link href="/remunerations" className={navItemClass(isRemunerationsActive)}>
              <Receipt
                size={16}
                className={isRemunerationsActive ? "text-[#F97316] drop-shadow-[0_0_6px_rgba(249,115,22,0.55)]" : "text-zinc-400"}
              />
              <span>Remunerations</span>
            </Link>
            <Link href="/clients" className={navItemClass(isClientsActive)}>
              <Users
                size={16}
                className={isClientsActive ? "text-[#F97316] drop-shadow-[0_0_6px_rgba(249,115,22,0.55)]" : "text-zinc-400"}
              />
              <span>Clients</span>
            </Link>
            <Link href="/organizations" className={navItemClass(isOrganizationsActive)}>
              <Building2
                size={16}
                className={isOrganizationsActive ? "text-[#F97316] drop-shadow-[0_0_6px_rgba(249,115,22,0.55)]" : "text-zinc-400"}
              />
              <span>Organizations</span>
            </Link>
            <Link href="/users" className={navItemClass(isUsersActive)}>
              <ShieldCheck
                size={16}
                className={isUsersActive ? "text-[#F97316] drop-shadow-[0_0_6px_rgba(249,115,22,0.55)]" : "text-zinc-400"}
              />
              <span>Users</span>
            </Link>
            <Link
              href="/settings"
              className={navItemClass(isSettingsActive && !isUsersActive)}
            >
              <Settings
                size={16}
                className={
                  isSettingsActive && !isUsersActive ? "text-[#F97316] drop-shadow-[0_0_6px_rgba(249,115,22,0.55)]" : "text-zinc-400"
                }
              />
              <span>Settings</span>
            </Link>
          </nav>
        </div>
      </div>

      {/* User Profile Pill & Popover Menu */}
      <div className="relative border-t border-[#26211D] p-3 space-y-2" ref={menuRef}>
        {/* Theme Mode Toggle */}
        <button
          type="button"
          onClick={toggleTheme}
          title={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
          aria-label={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
          className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-xs font-semibold text-zinc-300 hover:text-zinc-50 bg-[#1A1614] hover:bg-[#F97316]/12 border border-[#26211D] hover:border-[#F97316]/40 transition-all cursor-pointer group"
        >
          <div className="flex items-center gap-2 min-w-0">
            {theme === "dark" ? (
              <Sun size={15} className="text-[#F97316] shrink-0" />
            ) : (
              <Moon size={15} className="text-[#7C3AED] shrink-0" />
            )}
            <span className="truncate">{theme === "dark" ? "Light Mode" : "Dark Mode"}</span>
          </div>
          <span className="text-[10px] font-bold text-zinc-400 group-hover:text-[#FB923C] uppercase tracking-wider shrink-0">
            {theme === "dark" ? "Dark" : "Light"}
          </span>
        </button>

        {/* Switch to Bottom Dock Button */}
        <button
          type="button"
          onClick={toggleDesktopNavMode}
          title="Switch to macOS Bottom Dock"
          aria-label="Switch to macOS Bottom Dock"
          className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-xs font-semibold text-zinc-300 hover:text-zinc-50 bg-[#1A1614] hover:bg-[#F97316]/12 border border-[#26211D] hover:border-[#F97316]/40 transition-all cursor-pointer group"
        >
          <div className="flex items-center gap-2 min-w-0">
            <PanelBottom size={15} className="text-zinc-400 group-hover:text-[#F97316] transition-colors shrink-0" />
            <span className="truncate">Dock Layout</span>
          </div>
          <span className="text-[10px] font-bold text-zinc-400 group-hover:text-[#FB923C] uppercase tracking-wider shrink-0">Switch</span>
        </button>

        {showUserMenu && (
          <div className="absolute bottom-full left-3 right-3 mb-2 overflow-hidden rounded-xl border border-[#26211D] bg-[#1A1614]/98 backdrop-blur-[20px] p-1 shadow-[0_15px_40px_rgba(0,0,0,0.7)] animate-in fade-in zoom-in-95 duration-100">
            <div className="border-b border-[#26211D] px-3 py-2">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                Signed in as
              </p>
              <p className="truncate text-xs font-medium text-zinc-100">
                {userEmail || "user@reqly.io"}
              </p>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-rose-300 hover:bg-rose-500/15 transition cursor-pointer"
            >
              <LogOut size={14} />
              <span>Sign out</span>
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={() => setShowUserMenu((prev) => !prev)}
          className="flex w-full items-center gap-2.5 rounded-lg p-1.5 text-left transition hover:bg-[#1A1614] cursor-pointer"
        >
          <div className="relative grid h-7 w-7 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#FB923C] to-[#EA580C] text-[11px] font-semibold text-white shadow-[0_0_10px_rgba(249,115,22,0.35)]">
            {userInitials}
            <span className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full bg-emerald-400 ring-2 ring-[#12100E] shadow-[0_0_6px_rgba(52,211,153,0.85)]" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium text-zinc-100">{userName}</p>
            <p className="truncate text-[11px] text-zinc-400 font-medium">{roleDisplay}</p>
          </div>
          <ChevronDown
            size={14}
            className={`text-zinc-400 transition-transform duration-150 ${
              showUserMenu ? "rotate-180" : ""
            }`}
          />
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop macOS Bottom Center Dock (Default & Preferred Layout) */}
      {desktopNavMode === "dock" && (
        <AppDock
          className="hidden md:flex"
          brand={{
            label: "Reqly",
            href: "/",
            badge: userRole === "super_admin" ? "Admin" : undefined,
          }}
          sections={desktopDockSections}
          user={{
            name: userName,
            email: userEmail,
            role: roleDisplay,
            initials: userInitials,
            onSignOut: handleSignOut,
          }}
          onToggleLayout={toggleDesktopNavMode}
          layoutMode="dock"
        />
      )}

      {/* Desktop Persistent Sidebar (when sidebar mode selected) */}
      {desktopNavMode === "sidebar" && (
        <aside className="fixed inset-y-0 left-0 z-30 hidden w-56 border-r border-[#26211D] bg-gradient-to-b from-[#171310]/95 via-[#12100E]/98 to-[#080706] backdrop-blur-[20px] md:flex md:flex-col after:pointer-events-none after:absolute after:inset-y-0 after:right-0 after:w-px after:bg-gradient-to-b after:from-[#F97316]/30 after:via-[#EA580C]/15 after:to-transparent">
          {renderDesktopNav()}
        </aside>
      )}

      {/* Mobile Floating Bottom Dock (Fast 1-Tap Navigation) */}
      <MobileBottomDock
        items={mobileDockItems}
        onOpenMenu={() => setMobileOpen(true)}
        isMenuOpen={mobileOpen}
        isMoreActive={isTasksActive || isClientsActive || isUsersActive}
      />

      {/* Mobile Sliding Bottom Sheet (Full Action & Workspace Hub) */}
      <MobileNavigationSheet
        isOpen={mobileOpen}
        onClose={closeMobile}
        brandBadge={userRole === "super_admin" ? "Admin" : undefined}
        brandHref="/"
        quickTiles={sheetQuickTiles}
        sections={sheetSections}
        user={{
          name: userName,
          email: userEmail,
          roleDisplay,
          initials: userInitials,
          onSignOut: handleSignOut,
        }}
      />
    </>
  );
}
