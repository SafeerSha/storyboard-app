"use client";

import type { ReactNode } from "react";

interface TooltipProps {
  content: ReactNode;
  children: ReactNode;
  side?: "top" | "bottom";
  align?: "center" | "left" | "right";
  disabled?: boolean;
  className?: string;
}

export function Tooltip({
  content,
  children,
  side = "top",
  align = "center",
  disabled = false,
  className = "",
}: TooltipProps) {
  const posClass = side === "bottom" ? "top-full mt-2" : "bottom-full mb-2";
  const alignClass =
    align === "right"
      ? "right-0"
      : align === "left"
      ? "left-0"
      : "left-1/2 -translate-x-1/2";
  const arrowPosClass =
    side === "bottom"
      ? "bottom-full border-b-[#2E2924]"
      : "top-full border-t-[#2E2924]";
  const arrowAlignClass =
    align === "right"
      ? "right-2.5"
      : align === "left"
      ? "left-2.5"
      : "left-1/2 -translate-x-1/2";

  return (
    <span className={`group/tooltip relative inline-flex shrink-0 ${className}`}>
      {children}
      {!disabled && content && (
        <span
          role="tooltip"
          className={`reqly-tooltip pointer-events-none invisible absolute z-50 whitespace-nowrap rounded-lg border border-[#2E2924] bg-[#161311] px-2.5 py-1 text-[11px] font-medium text-zinc-100 opacity-0 shadow-[0_8px_24px_rgba(0,0,0,0.65)] transition-all duration-150 group-hover/tooltip:visible group-hover/tooltip:opacity-100 group-focus-within/tooltip:visible group-focus-within/tooltip:opacity-100 ${posClass} ${alignClass}`}
        >
          {content}
          <span
            aria-hidden="true"
            className={`reqly-tooltip-arrow ${side === "bottom" ? "reqly-tooltip-arrow-bottom" : "reqly-tooltip-arrow-top"} absolute border-4 border-transparent ${arrowPosClass} ${arrowAlignClass}`}
          />
        </span>
      )}
    </span>
  );
}
