"use client";

import React from "react";
import Link from "next/link";
import { ArrowLeft, Menu, Search } from "lucide-react";
import { useDashboard } from "./FreelancerLayout";
import { NotificationCenter } from "@/components/notifications/NotificationCenter";

interface DashboardHeaderProps {
  category?: string;
  eyebrow?: string;
  title: string;
  description?: string;
  subtitle?: string;
  backHref?: string;
  backLabel?: string;
  badge?: React.ReactNode;
  actions?: React.ReactNode;
  maxWidth?: string;
  hideNotifications?: boolean;
}

export function DashboardHeader({
  category,
  eyebrow,
  title,
  description,
  subtitle,
  backHref,
  backLabel,
  badge,
  actions,
  maxWidth = "max-w-[1720px]",
  hideNotifications = false,
}: DashboardHeaderProps) {
  const { toggleMobile, openSearch } = useDashboard();
  const label = eyebrow || category;
  const desc = description || subtitle;

  return (
    <header className="w-full sticky top-0 z-20 border-b border-[#26211D] bg-[#0E0C0A]/90 backdrop-blur-[20px] transition-colors">
      <div
        className={`relative w-full mx-auto ${maxWidth} px-4 sm:px-8 py-2.5 sm:py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4`}
      >
        <div className="flex items-start justify-between gap-3 min-w-0 w-full sm:w-auto sm:flex-1 pr-11 sm:pr-0">
          <div className="flex items-start gap-2.5 sm:gap-3 min-w-0 flex-1">
            {/* Mobile navigation trigger */}
            <button
              type="button"
              onClick={toggleMobile}
              className="mt-0.5 grid h-8 w-8 sm:h-9 sm:w-9 shrink-0 place-items-center rounded-lg text-[#334155] hover:bg-[#F1F5F9]/30 hover:text-[#0F172A] transition-colors md:hidden"
              aria-label="Toggle navigation menu"
            >
              <Menu size={19} />
            </button>

            <div className="min-w-0 flex-1">
              {label && !backHref && (
                <p className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-[#64748B] mb-0.5">
                  {label}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2">
                {backHref && (
                  <>
                    <Link
                      href={backHref}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#26211D] bg-[#1A1614]/80 px-2.5 py-1 text-xs font-medium text-stone-300 hover:text-white hover:border-[#F97316]/50 transition-colors group shrink-0"
                    >
                      <ArrowLeft size={13} className="transition-transform group-hover:-translate-x-0.5" />
                      <span>{backLabel || (backHref === "/projects" ? "Projects" : "Back")}</span>
                    </Link>
                    <span className="text-zinc-600 text-sm select-none">/</span>
                  </>
                )}
                <h1 className="text-lg sm:text-xl lg:text-2xl font-semibold tracking-tight text-[#0F172A] leading-tight truncate">
                  {title}
                </h1>
                {badge && <div className="shrink-0">{badge}</div>}
              </div>

              {desc && (
                <p className="mt-0.5 text-xs sm:text-sm text-[#334155] font-normal leading-relaxed max-w-2xl line-clamp-1 sm:line-clamp-none">
                  {desc}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Actions toolbar */}
        {actions && (
          <div className="flex items-center gap-2 w-full sm:w-auto min-w-0 sm:shrink-0 justify-between sm:justify-start">
            <div className="flex items-center gap-2 w-full sm:w-auto min-w-0">
              {actions}
            </div>
          </div>
        )}

        {/* Single NotificationCenter mount for mobile & desktop */}
        <div className="absolute right-4 top-3.5 sm:static sm:shrink-0 flex items-center gap-2">
          <button
            type="button"
            onClick={openSearch}
            className="reqly-search-trigger hidden sm:inline-flex items-center gap-2 rounded-lg border border-[#26211D] bg-[#1A1614]/80 px-2.5 py-1.5 text-xs font-medium text-stone-300 hover:text-white hover:border-[#F97316]/50 transition-colors cursor-pointer"
            aria-label="Open semantic search"
          >
            <Search size={13} />
            <span>Search</span>
            <kbd className="reqly-search-kbd rounded bg-[#26211D] px-1.5 py-0.5 text-[10px] text-stone-400 font-mono">
              ⌘K
            </kbd>
          </button>
          {!hideNotifications && <NotificationCenter />}
        </div>
      </div>
    </header>
  );
}
