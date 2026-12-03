"use client";

import React from "react";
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

  return (
    <div
      style={{ width: size, height: size }}
      className={`relative shrink-0 select-none transition-transform duration-200 group-hover:scale-[1.03] ${className}`}
    >
      <svg
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="h-full w-full drop-shadow-xs"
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
            <stop offset="50%" stopColor="#CCA038" />
            <stop offset="100%" stopColor="#8A6014" />
          </linearGradient>

          {/* Center Diamond Core */}
          <linearGradient id={`ap-core-${id}`} x1="12.5" y1="12.5" x2="19.5" y2="19.5" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFF7DF" />
            <stop offset="45%" stopColor="#E8C97E" />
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
              floodColor="#785312"
              floodOpacity="0.28"
            />
            <feDropShadow
              dx="0"
              dy="0.5"
              stdDeviation="0.4"
              floodColor="#09090B"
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
          {/* Top-left interlocking bracket */}
          <path
            d="M5.5 17.5V8C5.5 6.61929 6.61929 5.5 8 5.5H20.5L15.5 10.5H10.5V17.5H5.5Z"
            fill={bg === "white" ? "#27272A" : `url(#ap-titanium-${id})`}
          />
          {/* Bottom-right interlocking gold bracket */}
          <path
            d="M26.5 14.5V24C26.5 25.3807 25.3807 26.5 24 26.5H11.5L16.5 21.5H21.5V14.5H26.5Z"
            fill={`url(#ap-gold-${id})`}
          />
          {/* Center rotated diamond nucleus */}
          <rect
            x="13.2"
            y="13.2"
            width="5.6"
            height="5.6"
            rx="1.2"
            transform="rotate(45 16 16)"
            fill={`url(#ap-core-${id})`}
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
            REQ<span className="text-[#CCA038]">ly</span>
          </span>
          {badge && (
            <span
              className={`rounded-md px-1.5 py-0.5 font-semibold uppercase tracking-wider border ${
                sizeConfig.badge
              } ${
                inverted
                  ? "bg-white/15 text-white border-white/20"
                  : "bg-[rgba(204,160,56,0.12)] text-[#785312] border-[rgba(204,160,56,0.16)]"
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
          REQ<span className="text-[#CCA038]">ly</span>
        </span>
        {badge && (
          <span
            className={`rounded-md px-1.5 py-0.5 font-semibold uppercase tracking-wider border shrink-0 ${
              sizeConfig.badge
            } ${
              inverted
                ? "bg-white/15 text-white border-white/20"
                : "bg-[rgba(204,160,56,0.10)] text-[#785312] border-[rgba(204,160,56,0.14)]"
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
