"use client";

import React, { useEffect, useState, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowRight,
  Building2,
  Calendar,
  ChevronDown,
  ChevronRight,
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
  Shuffle,
  Sun,
  Users,
  BotMessageSquare,
} from "lucide-react";
import { useTheme } from "@/components/ThemeProvider";
import { toast } from "@/lib/toast";
import { unsubscribeFromWebPush } from "@/lib/web-push";
import { DashboardUser, useDashboard } from "./FreelancerLayout";
import { StoryBoardLogo } from "@/components/brand/StoryBoardLogo";
import { VersionPill } from "@/components/releases/VersionPill";
import { MobileNavigationSheet, NavSheetItem, NavSheetSection } from "./MobileNavigationSheet";
import { MobileBottomDock, MobileDockItem } from "./MobileBottomDock";
import { AppDock, DockSectionConfig } from "./AppDock";
import {
  DEV_STICKER_NAMES,
  DevStickerAvatar,
  useAvatarSticker,
} from "@/components/ui/DevStickerAvatar";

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
  const [userId, setUserId] = useState<string | null>(initialUser?.id || null);
  const [userReqlyId, setUserReqlyId] = useState<string>("");
  const [userEmail, setUserEmail] = useState<string | null>(initialUser?.email || null);
  const [userRole, setUserRole] = useState<string>(initialUser?.role || "freelancer");
  const [userNameState, setUserNameState] = useState<string>(initialUser?.name || "");
  const userSeed = userEmail || userNameState || initialUser?.name || "reqly";
  const [showUserMenu, setShowUserMenu] = useState(false);
  const { stickerIndex, resolvedIndex, shuffleSticker } = useAvatarSticker(userSeed);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // If initialUser wasn't provided, fetch it
    if (!initialUser) {
      fetch("/api/auth/me")
        .then((r) => r.json())
        .then((data) => {
          const resolvedUser = data?.user;
          if ((data?.authenticated || data?.actorType) && resolvedUser) {
            if (typeof resolvedUser.id === "string") setUserId(resolvedUser.id);
            if (typeof resolvedUser.reqlyId === "string") setUserReqlyId(resolvedUser.reqlyId);
            else if (typeof resolvedUser.username === "string") setUserReqlyId(resolvedUser.username);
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
          // Handled by NestJS /api/auth/me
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
    await unsubscribeFromWebPush();
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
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

  const [dockProjects, setDockProjects] = useState<{ id: string; name: string }[]>([]);
  const [dockProjectsLoading, setDockProjectsLoading] = useState(false);
  const [dockProjectsError, setDockProjectsError] = useState(false);
  const dockProjectsFetchedAtRef = useRef<number>(0);
  const dockProjectsInFlightRef = useRef<boolean>(false);

  const loadDockProjects = () => {
    const now = Date.now();
    if (dockProjectsInFlightRef.current) return;
    if (dockProjectsFetchedAtRef.current && now - dockProjectsFetchedAtRef.current < 60_000) {
      return;
    }
    dockProjectsInFlightRef.current = true;
    setDockProjectsLoading(dockProjects.length === 0);
    setDockProjectsError(false);

    fetch("/api/projects", { headers: { "x-skip-loader": "1" } })
      .then((res) => {
        if (!res.ok) throw new Error("Failed to load projects");
        return res.json();
      })
      .then((data) => {
        const list = Array.isArray(data?.projects) ? data.projects : [];
        const normalized = list
          .filter(
            (p: unknown): p is { id: string; name: string } =>
              Boolean(
                p &&
                  typeof p === "object" &&
                  typeof (p as { id?: unknown }).id === "string" &&
                  (p as { id: string }).id.length > 0 &&
                  typeof (p as { name?: unknown }).name === "string"
              )
          )
          .map((p: { id: string; name: string }) => ({ id: p.id, name: p.name }));
        setDockProjects(normalized);
        dockProjectsFetchedAtRef.current = Date.now();
      })
      .catch(() => {
        setDockProjectsError(true);
      })
      .finally(() => {
        dockProjectsInFlightRef.current = false;
        setDockProjectsLoading(false);
      });
  };

  const [dockTasks, setDockTasks] = useState<
    { id: string; title: string; status: string; projectName?: string }[]
  >([]);
  const [dockStories, setDockStories] = useState<
    { id: string; title: string; status: string; projectId: string; projectName?: string }[]
  >([]);
  const [dockTasksLoading, setDockTasksLoading] = useState(false);
  const [dockTasksError, setDockTasksError] = useState(false);
  const dockTasksFetchedAtRef = useRef<number>(0);
  const dockTasksInFlightRef = useRef<boolean>(false);

  const loadDockTasks = () => {
    const now = Date.now();
    if (dockTasksInFlightRef.current) return;
    if (dockTasksFetchedAtRef.current && now - dockTasksFetchedAtRef.current < 60_000) {
      return;
    }
    dockTasksInFlightRef.current = true;
    setDockTasksLoading(dockTasks.length === 0 && dockStories.length === 0);
    setDockTasksError(false);

    const headers = { "x-skip-loader": "1" };

    const tasksPromise = fetch("/api/tasks", { headers })
      .then((res) => {
        if (!res.ok) throw new Error("Failed to load tasks");
        return res.json();
      })
      .then((data) => {
        const list = Array.isArray(data?.tasks) ? data.tasks : [];
        return list
          .filter((t: unknown) => {
            if (!t || typeof t !== "object") return false;
            const task = t as {
              id?: unknown;
              title?: unknown;
              status?: unknown;
              assignee_id?: unknown;
              assignees?: unknown;
            };
            if (typeof task.id !== "string" || !task.id) return false;
            if (typeof task.title !== "string") return false;
            const st = typeof task.status === "string" ? task.status.toLowerCase() : "";
            if (st === "done" || st === "completed") return false;
            if (!userId) return false;
            if (task.assignee_id === userId) return true;
            if (Array.isArray(task.assignees)) {
              return task.assignees.some(
                (a: unknown) =>
                  a &&
                  typeof a === "object" &&
                  (a as { id?: unknown }).id === userId
              );
            }
            return false;
          })
          .map(
            (t: {
              id: string;
              title: string;
              status?: string;
              project?: { name?: string } | null;
              project_name?: string;
            }) => ({
              id: t.id,
              title: t.title,
              status: typeof t.status === "string" ? t.status : "todo",
              projectName: t.project?.name || t.project_name || undefined,
            })
          );
      });

    const projectsPromise =
      dockProjects.length > 0
        ? Promise.resolve(dockProjects)
        : fetch("/api/projects", { headers })
            .then((res) => (res.ok ? res.json() : { projects: [] }))
            .then((data) => {
              const list = Array.isArray(data?.projects) ? data.projects : [];
              const normalized = list
                .filter(
                  (p: unknown): p is { id: string; name: string } =>
                    Boolean(
                      p &&
                        typeof p === "object" &&
                        typeof (p as { id?: unknown }).id === "string" &&
                        (p as { id: string }).id.length > 0 &&
                        typeof (p as { name?: unknown }).name === "string"
                    )
                )
                .map((p: { id: string; name: string }) => ({ id: p.id, name: p.name }));
              if (normalized.length > 0) {
                setDockProjects(normalized);
                dockProjectsFetchedAtRef.current = Date.now();
              }
              return normalized;
            })
            .catch(() => [] as { id: string; name: string }[]);

    const storiesPromise = projectsPromise.then((projs: { id: string; name: string }[]) => {
      if (!projs.length || !userId) return [];
      const projectNameById = new Map<string, string>(projs.map((p) => [p.id, p.name]));
      const myReqly = userReqlyId.toLowerCase().trim();

      return Promise.all(
        projs.slice(0, 10).map((p) =>
          fetch(`/api/stories?projectId=${encodeURIComponent(p.id)}`, { headers })
            .then((r) => (r.ok ? r.json() : { stories: [] }))
            .then((d) => (Array.isArray(d?.stories) ? d.stories : []))
            .catch(() => [])
        )
      ).then((groups) => {
        const flat = groups.flat();
        return flat
          .filter((s: unknown) => {
            if (!s || typeof s !== "object") return false;
            const story = s as {
              id?: unknown;
              title?: unknown;
              project_id?: unknown;
              status?: unknown;
              reviewers?: unknown;
              reviewer_ids?: unknown;
            };
            if (typeof story.id !== "string" || !story.id) return false;
            if (typeof story.title !== "string") return false;
            if (typeof story.project_id !== "string" || !story.project_id) return false;
            const st = typeof story.status === "string" ? story.status.toLowerCase() : "";
            if (st === "approved" || st === "completed" || st === "done") return false;

            if (Array.isArray(story.reviewers) && story.reviewers.length > 0) {
              return story.reviewers.some((r: unknown) => {
                if (!r || typeof r !== "object") return false;
                const rev = r as {
                  team_user_id?: unknown;
                  id?: unknown;
                  username?: unknown;
                };
                if (rev.team_user_id === userId || rev.id === userId) return true;
                if (
                  myReqly &&
                  typeof rev.username === "string" &&
                  rev.username.toLowerCase().trim() === myReqly
                ) {
                  return true;
                }
                return false;
              });
            }
            if (Array.isArray(story.reviewer_ids)) {
              return story.reviewer_ids.includes(userId);
            }
            return false;
          })
          .map(
            (s: {
              id: string;
              title: string;
              project_id: string;
              status?: string;
            }) => ({
              id: s.id,
              title: s.title,
              projectId: s.project_id,
              status: typeof s.status === "string" ? s.status : "draft",
              projectName: projectNameById.get(s.project_id),
            })
          );
      });
    });

    Promise.all([tasksPromise, storiesPromise])
      .then(([assignedTasks, assignedStories]) => {
        setDockTasks(assignedTasks);
        setDockStories(assignedStories);
        dockTasksFetchedAtRef.current = Date.now();
      })
      .catch(() => {
        setDockTasksError(true);
      })
      .finally(() => {
        dockTasksInFlightRef.current = false;
        setDockTasksLoading(false);
      });
  };

  const renderDockTasksPopover = () => {
    const visibleStories = dockStories.slice(0, 5);
    const visibleTasks = dockTasks.slice(0, 5);

    const statusDotClass = (status: string) => {
      const s = status.toLowerCase();
      if (s === "in_progress") return "bg-[#FB923C] shadow-[0_0_8px_rgba(251,146,60,0.65)]";
      if (s === "in_review" || s === "review" || s === "pending_review") return "bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.45)]";
      if (s === "blocked" || s === "changes_requested") return "bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.45)]";
      return "bg-zinc-500";
    };

    return (
      <div className="flex flex-col">
        {dockTasksLoading ? (
          <div className="space-y-1.5 p-1.5">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-9 rounded-xl bg-white/5 animate-pulse" />
            ))}
          </div>
        ) : dockTasksError ? (
          <p className="px-3 py-5 text-[11px] text-zinc-400 text-center">
            Couldn&apos;t load assignments
          </p>
        ) : (
          <div className="max-h-72 overflow-y-auto space-y-2 pr-0.5 [scrollbar-width:thin]">
            {/* Assigned Stories Section */}
            <div>
              <div className="flex items-center justify-between px-2 pb-1.5 mb-1 border-b border-[#26211D]">
                <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-zinc-400">
                  Assigned Stories
                </span>
                <span className="rounded-full bg-white/5 border border-[#2C2621] px-1.5 py-0.5 text-[10px] font-semibold leading-none text-zinc-300 tabular-nums">
                  {dockStories.length}
                </span>
              </div>
              <div className="space-y-0.5">
                {visibleStories.length === 0 ? (
                  <p className="px-2 py-2 text-[11px] text-zinc-500">
                    No assigned stories
                  </p>
                ) : (
                  visibleStories.map((story) => (
                    <Link
                      key={story.id}
                      href={`/tasks?tab=stories&projectId=${encodeURIComponent(story.projectId)}`}
                      role="menuitem"
                      className="group flex items-center gap-2.5 rounded-xl border border-transparent px-2 py-1.5 text-left hover:border-[#2C2621] hover:bg-[#1E1A16] transition-all duration-150"
                    >
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-white/5 border border-[#2A2520]">
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${statusDotClass(story.status)}`}
                          aria-hidden="true"
                        />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[12px] font-medium text-stone-200 group-hover:text-white transition-colors leading-tight">
                          {story.title}
                        </p>
                        {story.projectName && (
                          <p className="truncate text-[10px] text-zinc-500 leading-tight mt-0.5">
                            {story.projectName}
                          </p>
                        )}
                      </div>
                      <ChevronRight
                        size={13}
                        className="shrink-0 opacity-0 -translate-x-0.5 group-hover:opacity-100 group-hover:translate-x-0 text-[#FB923C] transition-all duration-150"
                      />
                    </Link>
                  ))
                )}
              </div>
            </div>

            {/* Assigned Tasks Section */}
            <div className="pt-1">
              <div className="flex items-center justify-between px-2 pb-1.5 mb-1 border-b border-[#26211D]">
                <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-zinc-400">
                  Assigned Tasks
                </span>
                <span className="rounded-full bg-[#F97316]/10 border border-[#F97316]/25 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-[#FDBA74] tabular-nums">
                  {dockTasks.length}
                </span>
              </div>
              <div className="space-y-0.5">
                {visibleTasks.length === 0 ? (
                  <p className="px-2 py-2 text-[11px] text-zinc-500">
                    No assigned tasks
                  </p>
                ) : (
                  visibleTasks.map((task) => (
                    <Link
                      key={task.id}
                      href={`/tasks?taskId=${encodeURIComponent(task.id)}`}
                      role="menuitem"
                      className="group flex items-center gap-2.5 rounded-xl border border-transparent px-2 py-1.5 text-left hover:border-[#2C2621] hover:bg-[#1E1A16] transition-all duration-150"
                    >
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-white/5 border border-[#2A2520]">
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${statusDotClass(task.status)}`}
                          aria-hidden="true"
                        />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[12px] font-medium text-stone-200 group-hover:text-white transition-colors leading-tight">
                          {task.title}
                        </p>
                        {task.projectName && (
                          <p className="truncate text-[10px] text-zinc-500 leading-tight mt-0.5">
                            {task.projectName}
                          </p>
                        )}
                      </div>
                      <ChevronRight
                        size={13}
                        className="shrink-0 opacity-0 -translate-x-0.5 group-hover:opacity-100 group-hover:translate-x-0 text-[#FB923C] transition-all duration-150"
                      />
                    </Link>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        <div className="border-t border-[#26211D] pt-2 mt-2 flex items-center gap-1.5">
          <Link
            href="/tasks?tab=stories"
            role="menuitem"
            className="flex-1 text-center rounded-xl border border-[#2A2520] bg-white/5 px-2 py-1.5 text-[11px] font-semibold text-zinc-300 hover:bg-white/10 hover:text-white transition-colors"
          >
            All stories
          </Link>
          <Link
            href="/tasks"
            role="menuitem"
            className="group flex-1 flex items-center justify-center gap-1 rounded-xl border border-[#F97316]/25 bg-[#F97316]/10 px-2 py-1.5 text-[11px] font-semibold text-[#FDBA74] hover:bg-[#F97316]/20 hover:border-[#F97316]/40 transition-colors"
          >
            <span>All tasks</span>
            <ArrowRight size={11} className="group-hover:translate-x-0.5 transition-transform" />
          </Link>
        </div>
      </div>
    );
  };

  const renderDockProjectPopover = (mode: "projects" | "tasks") => {
    const isTasks = mode === "tasks";
    const visibleProjects = dockProjects.slice(0, 8);
    const Icon = isTasks ? CheckSquare : FolderKanban;

    return (
      <div className="flex flex-col">
        <div className="flex items-center justify-between px-2 pb-2 mb-1.5 border-b border-[#26211D]">
          <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-zinc-400">
            {isTasks ? "Tasks by Project" : "Projects"}
          </span>
          {!dockProjectsLoading && dockProjects.length > 0 && (
            <span className="rounded-full bg-[#F97316]/10 border border-[#F97316]/25 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-[#FDBA74] tabular-nums">
              {dockProjects.length}
            </span>
          )}
        </div>

        <div className="max-h-64 overflow-y-auto space-y-1 pr-0.5 [scrollbar-width:thin]">
          {dockProjectsLoading ? (
            <div className="space-y-1.5 px-1 py-1.5">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="h-9 rounded-xl bg-white/5 animate-pulse"
                />
              ))}
            </div>
          ) : dockProjectsError ? (
            <p className="px-2.5 py-4 text-[11px] text-zinc-400 text-center">
              Couldn&apos;t load projects
            </p>
          ) : visibleProjects.length === 0 ? (
            <p className="px-2.5 py-4 text-[11px] text-zinc-400 text-center">
              No projects yet
            </p>
          ) : (
            visibleProjects.map((proj) => (
              <Link
                key={proj.id}
                href={
                  isTasks
                    ? `/tasks?projectId=${encodeURIComponent(proj.id)}`
                    : `/project/${encodeURIComponent(proj.id)}`
                }
                role="menuitem"
                className="group flex items-center gap-2.5 rounded-xl border border-transparent px-2 py-1.5 text-[13px] font-medium text-stone-200 hover:border-[#2C2621] hover:bg-[#1E1A16] hover:text-white transition-all duration-150"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#2A2520] bg-[#1A1613] text-zinc-400 group-hover:border-[#F97316]/40 group-hover:bg-[#F97316]/15 group-hover:text-[#FB923C] transition-all duration-150">
                  <Icon size={13} />
                </span>
                <span className="truncate flex-1">{proj.name}</span>
                <ChevronRight
                  size={13}
                  className="shrink-0 opacity-0 -translate-x-0.5 group-hover:opacity-100 group-hover:translate-x-0 text-[#FB923C] transition-all duration-150"
                />
              </Link>
            ))
          )}
        </div>

        <div className="border-t border-[#26211D] pt-2 mt-2">
          <Link
            href={isTasks ? "/tasks" : "/projects"}
            role="menuitem"
            className="group flex items-center justify-between rounded-xl border border-[#F97316]/25 bg-[#F97316]/10 px-2.5 py-2 text-[11.5px] font-semibold text-[#FDBA74] hover:bg-[#F97316]/20 hover:border-[#F97316]/40 transition-all duration-150"
          >
            <span>{isTasks ? "View all tasks" : "View all projects"}</span>
            <ArrowRight
              size={12}
              className="group-hover:translate-x-0.5 transition-transform duration-150"
            />
          </Link>
        </div>
      </div>
    );
  };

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
          popover: renderDockProjectPopover("projects"),
          onPopoverOpen: loadDockProjects,
        },
        {
          id: "dock-tasks",
          label: "Tasks",
          href: "/tasks",
          icon: CheckSquare,
          isActive: isTasksActive,
          popover: renderDockTasksPopover(),
          onPopoverOpen: loadDockTasks,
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
          <Link href="/flow" title="Open Live Flow Map" className="block">
            <StoryBoardLogo
              size="md"
              variant="full"
              badge={userRole === "super_admin" ? "Admin" : undefined}
            />
          </Link>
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
              onClick={shuffleSticker}
              className="mt-1 flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-[#F97316]/12 transition cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <Shuffle size={14} className="text-[#F97316]" />
                <span>Shuffle sticker</span>
              </span>
              <span className="rounded-md bg-[#F97316]/15 px-1.5 py-0.5 text-[10px] font-medium text-[#FB923C]">
                {DEV_STICKER_NAMES[resolvedIndex]}
              </span>
            </button>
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
          <div className="relative h-8 w-8 shrink-0">
            <DevStickerAvatar
              seed={userSeed}
              stickerIndex={stickerIndex}
              size={32}
              className="h-8 w-8 drop-shadow-[0_2px_6px_rgba(0,0,0,0.45)]"
            />
            <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-[#12100E] shadow-[0_0_6px_rgba(52,211,153,0.85)]" />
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
        <div className="mt-1 border-t border-[#26211D]/60 pt-1">
          <VersionPill />
        </div>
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
            label: "Reqly Flow Map",
            href: "/flow",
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
