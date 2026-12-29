"use client";

import React from "react";
import { createPortal } from "react-dom";
import { PRODUCT_NAME } from "@/lib/brand";

export interface ReqlyLogoProps {
  /** Size preset or custom pixel number */
  size?: "sm" | "md" | "lg" | "xl" | number;
  /** Presentation variant */
  variant?: "icon" | "full" | "stacked";
  /** Optional role/portal badge (e.g. "Admin", "Team", "Client Portal") */
  badge?: string;
  /** Inverted theme for dark backgrounds */
  inverted?: boolean;
  /** Background tile style: 'none' (transparent, default) or 'white' (porcelain pearl) */
  bg?: "none" | "white";
  /** Custom outer wrapper className */
  className?: string;
  /** Custom icon wrapper className */
  iconClassName?: string;
}

// Legacy alias — keep old name importable so no import sites break immediately
/** @deprecated Use ReqlyLogoProps */
export type StoryBoardLogoProps = ReqlyLogoProps;

const SIZE_MAP = {
  sm: { icon: 28, text: "text-sm", badge: "text-[9px]" },
  md: { icon: 32, text: "text-base", badge: "text-[10px]" },
  lg: { icon: 44, text: "text-xl", badge: "text-xs" },
  xl: { icon: 56, text: "text-2xl", badge: "text-xs" },
};

const EASTER_EGG_MESSAGES = [
  "Zero bugs… probably. 🐛🤞",
  "Requirements → Delivery → Coffee. ☕",
  "Ship it. 🚀",
  "Built for builders. 🛠️",
  "Plot twist: the spec changed. 🫠",
];

const HOURLY_PEEK_MS = 60 * 60 * 1000;
const AUTO_PEEK_DURATION_MS = 4500;
const AUTO_PEEK_STORAGE_KEY = "reqly_logo_last_peek_at";

/**
 * Reqly Signature Vector Logo Mark — Concept C: Modular Aperture Core
 * Interlocking titanium & champagne-gold brackets framing a diamond core.
 * Pure geometric modular symbol — crisp at 16px favicon and 56px hero scale.
 */
export function ReqlyLogoMark({
  size = 32,
  className = "",
  bg = "none",
}: {
  size?: number;
  className?: string;
  bg?: "none" | "white";
}) {
  const rawId = React.useId();
  const id = rawId.replace(/[^a-zA-Z0-9-_]/g, "");
  const containerRef = React.useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = React.useState(false);
  const [autoPeek, setAutoPeek] = React.useState(false);
  const [eggMessage, setEggMessage] = React.useState<string | null>(null);
  const [tooltipCoords, setTooltipCoords] = React.useState<{
    left: number;
    top?: number;
    bottom?: number;
    placeBelow: boolean;
  } | null>(null);
  const holdTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoHideTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const msgIndexRef = React.useRef(0);

  const isActive = hovered || autoPeek;

  const pickMessage = React.useCallback(() => {
    const hour = new Date().getHours();
    if (hour >= 0 && hour < 5) {
      return "Still shipping? Respect. 🌙✦";
    }
    const msg = EASTER_EGG_MESSAGES[msgIndexRef.current % EASTER_EGG_MESSAGES.length];
    msgIndexRef.current += 1;
    return msg;
  }, []);

  const updateTooltipPlacement = React.useCallback(() => {
    if (containerRef.current && typeof window !== "undefined") {
      const rect = containerRef.current.getBoundingClientRect();
      const below = rect.top < 80;
      setTooltipCoords(
        below
          ? { left: rect.left, top: rect.bottom + 12, placeBelow: true }
          : {
              left: rect.left + rect.width / 2,
              bottom: window.innerHeight - rect.top + 12,
              placeBelow: false,
            }
      );
    }
  }, []);

  React.useEffect(() => {
    if (!eggMessage) return;
    updateTooltipPlacement();
    window.addEventListener("resize", updateTooltipPlacement);
    window.addEventListener("scroll", updateTooltipPlacement, true);
    return () => {
      window.removeEventListener("resize", updateTooltipPlacement);
      window.removeEventListener("scroll", updateTooltipPlacement, true);
    };
  }, [eggMessage, updateTooltipPlacement]);

  const handleMouseEnter = () => {
    setHovered(true);
    updateTooltipPlacement();
    if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
    holdTimerRef.current = setTimeout(() => {
      setEggMessage(pickMessage());
    }, 350);
  };

  const handleMouseLeave = () => {
    setHovered(false);
    if (!autoPeek) setEggMessage(null);
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  };

  React.useEffect(() => {
    const triggerHourlyPeek = () => {
      if (typeof document === "undefined") return;
      if (document.visibilityState !== "visible" || !document.hasFocus()) return;

      const now = Date.now();
      try {
        const last = Number(window.localStorage.getItem(AUTO_PEEK_STORAGE_KEY) || "0");
        if (last && now - last < HOURLY_PEEK_MS) return;
        window.localStorage.setItem(AUTO_PEEK_STORAGE_KEY, String(now));
      } catch {
        // Ignore storage errors (e.g. restricted browser contexts)
      }

      updateTooltipPlacement();
      setAutoPeek(true);
      setEggMessage(pickMessage());

      if (autoHideTimerRef.current) clearTimeout(autoHideTimerRef.current);
      autoHideTimerRef.current = setTimeout(() => {
        setAutoPeek(false);
        setEggMessage(null);
      }, AUTO_PEEK_DURATION_MS);
    };

    const interval = setInterval(triggerHourlyPeek, 60 * 1000);

    return () => {
      clearInterval(interval);
      if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
      if (autoHideTimerRef.current) clearTimeout(autoHideTimerRef.current);
    };
  }, [pickMessage, updateTooltipPlacement]);

  return (
    <div
      ref={containerRef}
      style={{ width: size, height: size }}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      className={`relative shrink-0 select-none transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${
        isActive ? "scale-[1.22]" : "scale-100"
      } ${className}`}
    >
      {/* Glowing radial aura ring on hover or hourly peek */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute -inset-2 rounded-full bg-[radial-gradient(circle,rgba(249,115,22,0.45)_0%,rgba(249,115,22,0.12)_50%,transparent_72%)] transition-all duration-300 ${
          isActive ? "scale-125 opacity-100" : "scale-75 opacity-0"
        }`}
      />

      {/* Hidden hover / hourly Easter egg tooltip rendered in portal to avoid dock overflow clipping */}
      {eggMessage &&
        tooltipCoords &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            role="tooltip"
            style={{
              position: "fixed",
              left: `${tooltipCoords.left}px`,
              ...(tooltipCoords.placeBelow
                ? { top: `${tooltipCoords.top}px` }
                : { bottom: `${tooltipCoords.bottom}px` }),
              zIndex: 99998,
            }}
            className={`pointer-events-none whitespace-nowrap rounded-xl border border-[#F97316]/50 bg-[#12100E]/95 px-3.5 py-1.5 text-xs font-semibold text-[#FDBA74] shadow-[0_8px_24px_rgba(249,115,22,0.28)] backdrop-blur-md animate-in fade-in duration-150 ${
              tooltipCoords.placeBelow
                ? "slide-in-from-top-1"
                : "-translate-x-1/2 slide-in-from-bottom-1"
            }`}
          >
            {eggMessage}
            <span
              className={`absolute border-4 border-transparent ${
                tooltipCoords.placeBelow
                  ? "left-3 bottom-full border-b-[#F97316]/50"
                  : "left-1/2 top-full -translate-x-1/2 border-t-[#F97316]/50"
              }`}
            />
          </div>,
          document.body
        )}

      <svg
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`relative h-full w-full overflow-visible transition-[filter] duration-300 ${
          isActive ? "drop-shadow-[0_0_12px_rgba(249,115,22,0.75)]" : "drop-shadow-xs"
        }`}
        aria-hidden="true"
      >
        <defs>
          {/* Optional Porcelain Pearl Squircle Gradient */}
          <linearGradient
            id={`ap-white-bg-${id}`}
            x1="0"
            y1="0"
            x2="32"
            y2="32"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="100%" stopColor="#F8F9FA" />
          </linearGradient>

          {/* Champagne Gold Perimeter Hairline Rim */}
          <linearGradient
            id={`ap-rim-${id}`}
            x1="0"
            y1="0"
            x2="32"
            y2="32"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#FCE5A4" stopOpacity="0.85" />
            <stop offset="35%" stopColor="#D4A73B" stopOpacity="0.5" />
            <stop offset="70%" stopColor="#8A6014" stopOpacity="0.25" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.1" />
          </linearGradient>

          {/* Top-Left Titanium / Silver Bracket */}
          <linearGradient id={`ap-titanium-${id}`} x1="5" y1="5" x2="18" y2="18" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F4F4F5" />
            <stop offset="55%" stopColor="#D4D4D8" />
            <stop offset="100%" stopColor="#A1A1AA" />
          </linearGradient>

          {/* Bottom-Right Champagne Gold Bracket */}
          <linearGradient id={`ap-gold-${id}`} x1="12" y1="12" x2="27" y2="27" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FCEAB8" />
            <stop offset="50%" stopColor="#F97316" />
            <stop offset="100%" stopColor="#8A6014" />
          </linearGradient>

          {/* Center Diamond Core */}
          <linearGradient id={`ap-core-${id}`} x1="12.5" y1="12.5" x2="19.5" y2="19.5" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFF7DF" />
            <stop offset="45%" stopColor="#FB923C" />
            <stop offset="100%" stopColor="#B88622" />
          </linearGradient>

          {/* Warm Amber Ambient Drop Shadow */}
          <filter
            id={`ap-drop-${id}`}
            x="-20%"
            y="-20%"
            width="140%"
            height="140%"
          >
            <feDropShadow
              dx="0"
              dy="1.5"
              stdDeviation="1.2"
              floodColor="#C2410C"
              floodOpacity="0.28"
            />
            <feDropShadow
              dx="0"
              dy="0.5"
              stdDeviation="0.4"
              floodColor="#080706"
              floodOpacity="0.25"
            />
          </filter>
        </defs>

        {/* 1. Optional White Porcelain Badge (Only rendered if bg === "white") */}
        {bg === "white" && (
          <>
            <rect width="32" height="32" rx="8" fill={`url(#ap-white-bg-${id})`} />
            <rect
              x="0.5"
              y="0.5"
              width="31"
              height="31"
              rx="7.5"
              stroke={`url(#ap-rim-${id})`}
              strokeWidth="1"
            />
          </>
        )}

        {/* 2. Modular Aperture Core */}
        <g filter={`url(#ap-drop-${id})`}>
          {/* Sparkle burst dots radiating from corners on hover */}
          {[
            { cx: 4, cy: 4, tx: -5, ty: -5, fill: "#FDBA74" },
            { cx: 28, cy: 4, tx: 5, ty: -5, fill: "#FFFFFF" },
            { cx: 4, cy: 28, tx: -5, ty: 5, fill: "#FFFFFF" },
            { cx: 28, cy: 28, tx: 5, ty: 5, fill: "#F97316" },
          ].map((s, i) => (
            <circle
              key={i}
              cx={s.cx}
              cy={s.cy}
              r={isActive ? 1.8 : 0}
              fill={s.fill}
              style={{
                opacity: isActive ? 1 : 0,
                transform: isActive ? `translate(${s.tx}px, ${s.ty}px)` : "translate(0px, 0px)",
                transition: "all 420ms cubic-bezier(0.34, 1.56, 0.64, 1)",
              }}
            />
          ))}
          {/* Top-left interlocking bracket */}
          <path
            d="M5.5 17.5V8C5.5 6.61929 6.61929 5.5 8 5.5H20.5L15.5 10.5H10.5V17.5H5.5Z"
            fill={bg === "white" ? "#27272A" : `url(#ap-titanium-${id})`}
            style={{
              transform: isActive ? "translate(-3.5px, -3.5px)" : "translate(0px, 0px)",
              transition: "transform 360ms cubic-bezier(0.34, 1.56, 0.64, 1)",
            }}
          />
          {/* Bottom-right interlocking gold bracket */}
          <path
            d="M26.5 14.5V24C26.5 25.3807 25.3807 26.5 24 26.5H11.5L16.5 21.5H21.5V14.5H26.5Z"
            fill={`url(#ap-gold-${id})`}
            style={{
              transform: isActive ? "translate(3.5px, 3.5px)" : "translate(0px, 0px)",
              transition: "transform 360ms cubic-bezier(0.34, 1.56, 0.64, 1)",
            }}
          />
          {/* Center rotated diamond nucleus */}
          <rect
            x="13.2"
            y="13.2"
            width="5.6"
            height="5.6"
            rx="1.2"
            fill={`url(#ap-core-${id})`}
            style={{
              transformOrigin: "16px 16px",
              transform: isActive ? "rotate(225deg) scale(1.38)" : "rotate(45deg) scale(1)",
              transition: "transform 520ms cubic-bezier(0.34, 1.56, 0.64, 1)",
            }}
          />
        </g>
      </svg>
    </div>
  );
}

/** @deprecated Use ReqlyLogoMark */
export const StoryBoardLogoMark = ReqlyLogoMark;

/**
 * Reqly Complete Logo Component
 * Renders the vector mark with typography and optional badges.
 */
export function ReqlyLogo({
  size = "md",
  variant = "full",
  badge,
  inverted = false,
  bg = "none",
  className = "",
  iconClassName = "",
}: ReqlyLogoProps) {
  const pixelSize = typeof size === "number" ? size : SIZE_MAP[size].icon;
  const sizeConfig = typeof size === "string" ? SIZE_MAP[size] : SIZE_MAP.md;

  if (variant === "icon") {
    return <ReqlyLogoMark size={pixelSize} className={iconClassName || className} bg={bg} />;
  }

  if (variant === "stacked") {
    return (
      <div className={`flex flex-col items-center text-center ${className}`}>
        <ReqlyLogoMark size={pixelSize} className={`mb-3 ${iconClassName}`} bg={bg} />
        <div className="flex items-center justify-center gap-2">
          <span
            className={`font-bold tracking-tight ${sizeConfig.text} ${
              inverted ? "text-white" : "text-[#0F172A]"
            }`}
          >
            REQ<span className="text-[#F97316]">ly</span>
          </span>
          {badge && (
            <span
              className={`rounded-md px-1.5 py-0.5 font-semibold uppercase tracking-wider border ${
                sizeConfig.badge
              } ${
                inverted
                  ? "bg-white/15 text-white border-white/20"
                  : "bg-[rgba(249,115,22,0.12)] text-[#C2410C] border-[rgba(249,115,22,0.16)]"
              }`}
            >
              {badge}
            </span>
          )}
        </div>
      </div>
    );
  }

  // Variant === "full" (Horizontal lockup)
  return (
    <div className={`flex items-center gap-2.5 ${className}`}>
      <ReqlyLogoMark size={pixelSize} className={iconClassName} bg={bg} />
      <div className="flex items-center gap-2 min-w-0">
        <span
          className={`font-bold tracking-tight leading-none truncate ${sizeConfig.text} ${
            inverted ? "text-white" : "text-[#0F172A]"
          }`}
        >
          REQ<span className="text-[#F97316]">ly</span>
        </span>
        {badge && (
          <span
            className={`rounded-md px-1.5 py-0.5 font-semibold uppercase tracking-wider border shrink-0 ${
              sizeConfig.badge
            } ${
              inverted
                ? "bg-white/15 text-white border-white/20"
                : "bg-[rgba(249,115,22,0.10)] text-[#C2410C] border-[rgba(249,115,22,0.14)]"
            }`}
          >
            {badge}
          </span>
        )}
      </div>
    </div>
  );
}

/** @deprecated Use ReqlyLogo */
export const StoryBoardLogo = ReqlyLogo;
