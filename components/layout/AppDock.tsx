"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { Info, LogOut, Moon, PanelLeft, Shuffle, Sun } from "lucide-react";
import { StoryBoardLogoMark } from "@/components/brand/StoryBoardLogo";
import { useTheme } from "@/components/ThemeProvider";
import { VersionPill } from "@/components/releases/VersionPill";
import { getAppSemver, openReleaseNotes } from "@/lib/releases";
import {
  DEV_STICKER_NAMES,
  DevStickerAvatar,
  useAvatarSticker,
} from "@/components/ui/DevStickerAvatar";

export interface DockItemConfig {
  id: string;
  label: string;
  href: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  isActive: boolean;
  badge?: number | string | null;
  onClick?: () => void;
  /** Optional interactive shortcut popover shown on hover above the dock item */
  popover?: React.ReactNode;
  /** Optional callback triggered when the item's hover popover opens (e.g. lazy fetch) */
  onPopoverOpen?: () => void;
}

export interface DockSectionConfig {
  id: string;
  title?: string;
  items: DockItemConfig[];
}

export interface DockUserConfig {
  name: string;
  email?: string | null;
  role?: string;
  roleDisplay?: string;
  initials: string;
  onSignOut: () => void;
}

export interface AppDockProps {
  brand?: {
    label: string;
    href: string;
    badge?: string;
  };
  sections: DockSectionConfig[];
  user?: DockUserConfig | null;
  onToggleLayout?: () => void;
  layoutMode?: "dock" | "sidebar";
  className?: string;
}

export function AppDock({
  brand,
  sections,
  user,
  onToggleLayout,
  layoutMode = "dock",
  className = "hidden md:flex",
}: AppDockProps) {
  const [tooltip, setTooltip] = useState<{
    id: string;
    content: React.ReactNode;
    x: number;
    bottom: number;
  } | null>(null);
  const [openPopover, setOpenPopover] = useState<{
    id: string;
    x: number;
    bottom: number;
  } | null>(null);
  const { theme, toggleTheme } = useTheme();
  const [showAccountMenu, setShowAccountMenu] = useState(false);
  const { stickerIndex, resolvedIndex, shuffleSticker: handleShuffleSticker } = useAvatarSticker(
    user?.email || user?.name || "reqly",
    { syncServer: user?.roleDisplay !== "Client Reviewer" }
  );
  const [mounted, setMounted] = useState(false);
  const [menuCoords, setMenuCoords] = useState<{ bottom: number; right: number } | null>(null);
  const accountRef = useRef<HTMLDivElement>(null);
  const menuPortalRef = useRef<HTMLDivElement>(null);
  const popoverCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelPopoverClose = useCallback(() => {
    if (popoverCloseTimerRef.current) {
      clearTimeout(popoverCloseTimerRef.current);
      popoverCloseTimerRef.current = null;
    }
  }, []);

  const schedulePopoverClose = useCallback((id?: string) => {
    cancelPopoverClose();
    popoverCloseTimerRef.current = setTimeout(() => {
      setOpenPopover((prev) => (!id || prev?.id === id ? null : prev));
    }, 150);
  }, [cancelPopoverClose]);

  const showItemPopover = useCallback(
    (item: DockItemConfig, el: HTMLElement) => {
      cancelPopoverClose();
      setTooltip(null);
      const rect = el.getBoundingClientRect();
      setOpenPopover({
        id: item.id,
        x: Math.min(Math.max(rect.left + rect.width / 2, 148), window.innerWidth - 148),
        bottom: Math.max(0, window.innerHeight - rect.top),
      });
      item.onPopoverOpen?.();
    },
    [cancelPopoverClose]
  );

  const showTooltip = useCallback((id: string, el: HTMLElement, content: React.ReactNode) => {
    cancelPopoverClose();
    setOpenPopover(null);
    const rect = el.getBoundingClientRect();
    setTooltip({
      id,
      content,
      x: rect.left + rect.width / 2,
      bottom: Math.max(12, window.innerHeight - rect.top + 14),
    });
  }, [cancelPopoverClose]);

  const hideTooltip = useCallback((id: string) => {
    setTooltip((prev) => (prev?.id === id ? null : prev));
  }, []);

  useEffect(() => {
    if (!openPopover) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        cancelPopoverClose();
        setOpenPopover(null);
      }
    };
    const handleResize = () => {
      cancelPopoverClose();
      setOpenPopover(null);
    };
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", handleResize);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", handleResize);
    };
  }, [openPopover, cancelPopoverClose]);

  useEffect(() => {
    return () => cancelPopoverClose();
  }, [cancelPopoverClose]);

  const activePopoverItem = openPopover
    ? sections
        .flatMap((s) => s.items)
        .find((i) => i.id === openPopover.id && i.popover)
    : undefined;

  useEffect(() => {
    setMounted(true);
  }, []);

  const updateMenuPosition = useCallback(() => {
    if (!accountRef.current) return;
    const rect = accountRef.current.getBoundingClientRect();
    setMenuCoords({
      bottom: Math.max(12, window.innerHeight - rect.top + 14),
      right: Math.max(16, window.innerWidth - rect.right),
    });
  }, []);

  // Close account menu on click outside or Escape
  useEffect(() => {
    if (!showAccountMenu) return;

    function handleClickOutside(e: MouseEvent) {
      const target = e.target as Node;
      if (
        accountRef.current &&
        !accountRef.current.contains(target) &&
        menuPortalRef.current &&
        !menuPortalRef.current.contains(target)
      ) {
        setShowAccountMenu(false);
      }
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setShowAccountMenu(false);
      }
    }

    // Small delay to ensure event that triggered open is completed
    const timer = setTimeout(() => {
      document.addEventListener("mousedown", handleClickOutside);
    }, 10);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", updateMenuPosition);
    window.addEventListener("scroll", updateMenuPosition, true);

    return () => {
      clearTimeout(timer);
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", updateMenuPosition);
      window.removeEventListener("scroll", updateMenuPosition, true);
    };
  }, [showAccountMenu, updateMenuPosition]);

  const toggleAccountMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (showAccountMenu) {
      setShowAccountMenu(false);
    } else {
      updateMenuPosition();
      setShowAccountMenu(true);
    }
  };

  return (
    <div
      className={`fixed bottom-5 left-0 right-0 z-[45] flex justify-center pointer-events-none px-4 select-none animate-in slide-in-from-bottom-5 duration-300 ${className}`}
    >
      <nav
        aria-label="macOS Desktop Dock Navigation"
        onScroll={() => {
          setTooltip(null);
          setOpenPopover(null);
        }}
        className="app-dock-nav pointer-events-auto flex items-center h-[60px] sm:h-[66px] rounded-2xl sm:rounded-full border border-zinc-800 bg-[#12100E]/95 backdrop-blur-3xl px-2 sm:px-3.5 xl:px-5 py-1.5 shadow-[0_24px_60px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.06)] gap-0.5 xl:gap-1.5 transition-all duration-200 max-w-[calc(100vw-1.5rem)] overflow-x-auto lg:overflow-visible [&::-webkit-scrollbar]:hidden"
        style={{
          WebkitBackdropFilter: "blur(32px) saturate(190%)",
          backdropFilter: "blur(32px) saturate(190%)",
          scrollbarWidth: "none",
          msOverflowStyle: "none",
        }}
      >
        {/* Brand Icon */}
        {brand && (
          <div className="relative flex items-center justify-center shrink-0 ml-0.5 mr-1 sm:mr-1.5">
            <Link
              href={brand.href}
              className="flex shrink-0 aspect-square items-center justify-center transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] hover:scale-115 active:scale-95 focus-visible:outline-none"
              aria-label={brand.label}
            >
              <StoryBoardLogoMark size={36} />
            </Link>
          </div>
        )}

        {/* Navigation Sections & Items */}
        <div className="flex items-center gap-0.5 xl:gap-1">
          {sections.map((section, sIdx) => (
            <React.Fragment key={section.id}>
              {/* Section Divider with etched glass bevel */}
              {(sIdx > 0 || brand) && (
                <div className="w-[1px] h-6 bg-white/10 mx-0.5 xl:mx-1.5 shrink-0" />
              )}

              {section.items.map((item) => {
                const Icon = item.icon;

                return (
                  <div
                    key={item.id}
                    className="relative flex items-center justify-center shrink-0"
                    onMouseEnter={(e) => {
                      if (item.popover) {
                        showItemPopover(item, e.currentTarget);
                      }
                    }}
                    onMouseLeave={() => {
                      if (item.popover) {
                        schedulePopoverClose(item.id);
                      }
                    }}
                  >
                    <Link
                      href={item.href}
                      onClick={(e) => {
                        if (item.href === "#" || item.href.startsWith("#")) {
                          e.preventDefault();
                        }
                        cancelPopoverClose();
                        setOpenPopover(null);
                        item.onClick?.();
                      }}
                      aria-label={item.label}
                      aria-current={item.isActive ? "page" : undefined}
                      className={`relative flex flex-col items-center justify-center gap-1 min-w-[44px] xl:min-w-[56px] px-1.5 xl:px-2 py-1.5 shrink-0 rounded-xl sm:rounded-2xl transition-all duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] hover:scale-105 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] cursor-pointer ${
                        item.isActive
                          ? "bg-gradient-to-b from-[#F97316]/25 to-[#EA580C]/15 border border-[#F97316]/60 text-[#FB923C] shadow-[0_4px_16px_rgba(249,115,22,0.28)] backdrop-blur-md"
                          : "text-stone-400 hover:bg-white/10 hover:text-white border border-transparent"
                      }`}
                    >
                      {/* Active Indicator Dot Underneath */}
                      {item.isActive && (
                        <span
                          className="absolute -bottom-1 left-1/2 -translate-x-1/2 h-1.5 w-1.5 rounded-full bg-gradient-to-b from-[#FB923C] to-[#EA580C] shadow-[0_0_8px_#F97316]"
                          aria-hidden="true"
                        />
                      )}

                      <Icon
                        size={18}
                        className={`transition-colors duration-150 shrink-0 ${
                          item.isActive ? "text-[#FB923C]" : "text-stone-400 group-hover:text-white"
                        }`}
                      />

                      <span
                        className={`max-w-[64px] truncate text-[9px] sm:text-[10px] font-medium leading-none ${
                          item.isActive ? "text-[#FDBA74]" : "text-stone-400"
                        }`}
                      >
                        {item.label}
                      </span>

                      {/* Notification count badge */}
                      {item.badge !== undefined && item.badge !== null && (
                        <span
                          className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-gradient-to-b from-[#FB923C] to-[#EA580C] text-white text-[10px] font-extrabold flex items-center justify-center shadow-[inset_0_1px_0.5px_rgba(255,255,255,0.45),0_2px_4px_rgba(0,0,0,0.45)] border-2 border-[#12100E] pointer-events-none"
                          aria-label={`${item.badge} notifications`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </Link>
                  </div>
                );
              })}
            </React.Fragment>
          ))}
        </div>

        {/* Theme Switcher (Light / Dark) */}
        <div className="w-[1px] h-6 bg-zinc-400/20 shadow-[1px_0_0_0_rgba(255,255,255,0.5)] mx-1 sm:mx-1.5 shrink-0" />
        <div
          className="relative flex items-center justify-center shrink-0"
          onMouseEnter={(e) =>
            showTooltip(
              "theme-switcher",
              e.currentTarget,
              theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"
            )
          }
          onMouseLeave={() => hideTooltip("theme-switcher")}
        >
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
            className="flex flex-col items-center justify-center gap-1 min-w-[40px] xl:min-w-[52px] px-1.5 xl:px-2 py-1.5 shrink-0 rounded-xl sm:rounded-2xl text-zinc-400 hover:bg-white/10 hover:text-zinc-100 transition-all duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] hover:scale-105 active:scale-95 focus-visible:outline-none cursor-pointer border border-transparent"
          >
            {theme === "dark" ? <Sun size={18} className="text-[#F97316]" /> : <Moon size={18} className="text-[#7C3AED]" />}
            <span className="text-[9px] sm:text-[10px] font-medium leading-none text-stone-400">
              {theme === "dark" ? "Light" : "Dark"}
            </span>
          </button>
        </div>

        {/* Layout Variety Switcher (Sidebar ⇄ Dock) */}
        {onToggleLayout && (
          <>
            <div className="w-[1px] h-6 bg-zinc-400/20 shadow-[1px_0_0_0_rgba(255,255,255,0.5)] mx-1 sm:mx-1.5 shrink-0" />
            <div
              className="relative flex items-center justify-center shrink-0"
              onMouseEnter={(e) =>
                showTooltip("layout-switcher", e.currentTarget, "Switch to Sidebar Layout")
              }
              onMouseLeave={() => hideTooltip("layout-switcher")}
            >
              <button
                type="button"
                onClick={onToggleLayout}
                aria-label="Switch to Sidebar Navigation"
                className="flex flex-col items-center justify-center gap-1 min-w-[42px] xl:min-w-[54px] px-1.5 xl:px-2 py-1.5 shrink-0 rounded-xl sm:rounded-2xl text-zinc-400 hover:bg-white/10 hover:text-zinc-100 transition-all duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] hover:scale-105 active:scale-95 focus-visible:outline-none cursor-pointer border border-transparent"
              >
                <PanelLeft size={18} />
                <span className="text-[9px] sm:text-[10px] font-medium leading-none text-stone-400">
                  Sidebar
                </span>
              </button>
            </div>
          </>
        )}

        {/* User Account Avatar & Popover */}
        {user && (
          <>
            <div className="w-[1px] h-6 bg-zinc-400/20 shadow-[1px_0_0_0_rgba(255,255,255,0.7)] mx-1 sm:mx-1.5 shrink-0" />

            <div
              ref={accountRef}
              className="relative flex items-center justify-center shrink-0"
              onMouseEnter={(e) =>
                showTooltip(
                  "user",
                  e.currentTarget,
                  <>
                    <span>{user.name}</span>
                    <span className="text-zinc-400 mx-1.5">•</span>
                    <span className="text-[#FEF3C7]">
                      {user.roleDisplay || user.role || "User"}
                    </span>
                  </>
                )
              }
              onMouseLeave={() => hideTooltip("user")}
            >
              <button
                type="button"
                onClick={toggleAccountMenu}
                aria-expanded={showAccountMenu}
                aria-haspopup="menu"
                aria-label={`Account menu for ${user.name}`}
                className="relative grid h-10 w-10 sm:h-11 sm:w-11 shrink-0 aspect-square place-items-center rounded-xl sm:rounded-2xl bg-transparent transition-all duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] hover:scale-110 hover:-rotate-3 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] cursor-pointer"
              >
                <DevStickerAvatar
                  seed={user.email || user.name || "reqly"}
                  stickerIndex={stickerIndex}
                  size={44}
                  className="h-full w-full drop-shadow-[0_4px_10px_rgba(0,0,0,0.45)]"
                />
              </button>

              {/* Account Popover Menu Rendered in Body Portal */}
              {mounted && showAccountMenu && menuCoords && typeof document !== "undefined" && createPortal(
                <div
                  ref={menuPortalRef}
                  role="menu"
                  aria-label="Account options"
                  style={{
                    position: "fixed",
                    bottom: `${menuCoords.bottom}px`,
                    right: `${menuCoords.right}px`,
                    zIndex: 99999,
                  }}
                  className="w-64 rounded-2xl border border-zinc-800 bg-[#12100E]/98 backdrop-blur-2xl p-2.5 shadow-[0_24px_50px_rgba(0,0,0,0.75)] animate-in fade-in zoom-in-95 duration-150 pointer-events-auto text-left select-none"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="px-3 py-2 border-b border-zinc-100">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-zinc-900 truncate">{user.name}</p>
                      <span className="rounded-md bg-[#FAF5EC] px-1.5 py-0.5 text-[10px] font-bold text-[#7A5B20] border border-[#E5D2A8] shrink-0">
                        {user.roleDisplay || user.role || "User"}
                      </span>
                    </div>
                    {user.email && (
                      <p className="mt-0.5 text-[11px] text-zinc-500 truncate font-mono">
                        {user.email}
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={handleShuffleSticker}
                    className="mt-1.5 flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950 transition cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Shuffle size={14} className="text-[#F97316]" />
                      <span>Shuffle sticker</span>
                    </span>
                    <span className="rounded-md bg-orange-50 px-1.5 py-0.5 text-[10px] font-medium text-[#EA580C]">
                      {DEV_STICKER_NAMES[resolvedIndex]}
                    </span>
                  </button>

                  {onToggleLayout && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowAccountMenu(false);
                        onToggleLayout();
                      }}
                      className="mt-1.5 flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950 transition cursor-pointer"
                    >
                      <PanelLeft size={14} className="text-zinc-500" />
                      <span>Switch to Sidebar</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setShowAccountMenu(false);
                      openReleaseNotes();
                    }}
                    className="mt-1 flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950 transition cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Info size={14} className="text-[#F97316]" />
                      <span>App version</span>
                    </span>
                    <span className="rounded-md bg-orange-50 px-1.5 py-0.5 text-[10px] font-mono font-medium text-[#EA580C]">
                      v{getAppSemver()}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowAccountMenu(false);
                      user.onSignOut();
                    }}
                    className="mt-1 flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold text-rose-700 bg-rose-50/70 hover:bg-rose-100 transition cursor-pointer"
                  >
                    <LogOut size={14} />
                    <span>Sign out</span>
                  </button>
                </div>,
                document.body
              )}
            </div>
          </>
        )}
      </nav>

      {/* Hidden VersionPill mounts modal listener & one-time "What's New" check in dock mode */}
      <div className="hidden" aria-hidden="true">
        <VersionPill autoShowOnNewRelease />
      </div>

      {/* Interactive Shortcut Popover Rendered in Body Portal (Projects / Tasks) */}
      {mounted &&
        openPopover &&
        activePopoverItem &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            role="menu"
            aria-label={`${activePopoverItem.label} shortcuts`}
            style={{
              position: "fixed",
              left: `${openPopover.x}px`,
              bottom: `${openPopover.bottom}px`,
              zIndex: 99998,
            }}
            onMouseEnter={cancelPopoverClose}
            onMouseLeave={() => schedulePopoverClose(openPopover.id)}
            onClick={(e) => {
              const target = e.target as HTMLElement;
              if (target.closest("a, button")) {
                cancelPopoverClose();
                setOpenPopover(null);
              }
            }}
            className="dock-shortcut-popover -translate-x-1/2 pb-3.5 pointer-events-auto flex flex-col items-center animate-in fade-in slide-in-from-bottom-1 duration-150"
          >
            <div className="dock-shortcut-popover-card relative w-[268px] rounded-2xl border border-[#2C2621] bg-[#14110F]/95 backdrop-blur-2xl p-2 shadow-[0_24px_60px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.07)]">
              {activePopoverItem.popover}
              <span
                aria-hidden="true"
                className="dock-shortcut-popover-arrow pointer-events-none absolute left-1/2 -bottom-[5px] h-2.5 w-2.5 -translate-x-1/2 rotate-45 border-r border-b border-[#2C2621] bg-[#14110F]"
              />
            </div>
          </div>,
          document.body
        )}

      {/* Active Dock Hover Tooltip Rendered in Body Portal (for action/avatar icons) */}
      {mounted &&
        tooltip &&
        !(tooltip.id === "user" && showAccountMenu) &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            role="tooltip"
            style={{
              position: "fixed",
              left: `${tooltip.x}px`,
              bottom: `${tooltip.bottom}px`,
              zIndex: 99998,
            }}
            className="dock-tooltip-pill -translate-x-1/2 pointer-events-none flex flex-col items-center"
          >
            <div className="dock-tooltip-box rounded-xl bg-zinc-900 px-3 py-1.5 text-xs font-bold text-white shadow-2xl whitespace-nowrap animate-in fade-in zoom-in-95 duration-150">
              {tooltip.content}
            </div>
            <div className="w-2 h-1 border-x-4 border-x-transparent border-t-4 border-t-zinc-900" />
          </div>,
          document.body
        )}
    </div>
  );
}
