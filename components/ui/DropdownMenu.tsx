"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { MoreHorizontal } from "lucide-react";

export interface DropdownItem {
  label: string;
  onClick: () => void;
  icon?: React.ReactNode;
  variant?: "default" | "danger";
  disabled?: boolean;
}

interface DropdownMenuProps {
  items: DropdownItem[];
  trigger?: React.ReactNode;
  triggerClassName?: string;
  align?: "left" | "right";
  ariaLabel?: string;
}

export function DropdownMenu({
  items,
  trigger,
  triggerClassName,
  align = "right",
  ariaLabel = "More actions",
}: DropdownMenuProps) {
  const [open, setOpen] = useState(false);
  const [openUpward, setOpenUpward] = useState(false);
  const [horizontalAlign, setHorizontalAlign] = useState<"left" | "right">(align);
  const [coords, setCoords] = useState<{ top: number; bottom: number; left: number; right: number }>({
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
  });

  const menuRef = useRef<HTMLDivElement>(null);
  const portalMenuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const itemsRef = useRef<(HTMLButtonElement | null)[]>([]);

  // Calculate dynamic collision bounds relative to viewport
  const updatePosition = useCallback(() => {
    if (!menuRef.current) return;
    const rect = menuRef.current.getBoundingClientRect();

    // Check vertical space (estimated menu height is ~42px per item + padding)
    const estimatedHeight = Math.max(items.length * 42 + 20, 160);
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;

    setCoords({
      top: rect.bottom + 6,
      bottom: window.innerHeight - rect.top + 6,
      left: rect.left,
      right: window.innerWidth - rect.right,
    });

    // Flip upwards if cramped below but room above
    if (spaceBelow < estimatedHeight && spaceAbove > spaceBelow) {
      setOpenUpward(true);
    } else {
      setOpenUpward(false);
    }

    // Check horizontal space
    const estimatedWidth = 175;
    if (align === "right") {
      // Right-aligned opens towards the left: needs `estimatedWidth` space left of rect.right
      if (rect.right < estimatedWidth && window.innerWidth - rect.left > estimatedWidth) {
        setHorizontalAlign("left");
      } else {
        setHorizontalAlign("right");
      }
    } else {
      // Left-aligned opens towards the right: needs `estimatedWidth` space right of rect.left
      if (window.innerWidth - rect.left < estimatedWidth && rect.right > estimatedWidth) {
        setHorizontalAlign("right");
      } else {
        setHorizontalAlign("left");
      }
    }
  }, [align, items.length]);

  useEffect(() => {
    if (!open) return;

    updatePosition();

    function handleClickOutside(e: MouseEvent) {
      const target = e.target as Node;
      if (
        menuRef.current &&
        !menuRef.current.contains(target) &&
        (!portalMenuRef.current || !portalMenuRef.current.contains(target))
      ) {
        setOpen(false);
      }
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
        return;
      }

      if (e.key === "ArrowDown") {
        e.preventDefault();
        const activeElements = itemsRef.current.filter((el): el is HTMLButtonElement => el !== null && !el.disabled);
        if (activeElements.length === 0) return;
        const currentIndex = activeElements.indexOf(document.activeElement as HTMLButtonElement);
        const nextIndex = currentIndex < activeElements.length - 1 ? currentIndex + 1 : 0;
        activeElements[nextIndex]?.focus();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        const activeElements = itemsRef.current.filter((el): el is HTMLButtonElement => el !== null && !el.disabled);
        if (activeElements.length === 0) return;
        const currentIndex = activeElements.indexOf(document.activeElement as HTMLButtonElement);
        const nextIndex = currentIndex > 0 ? currentIndex - 1 : activeElements.length - 1;
        activeElements[nextIndex]?.focus();
      } else if (e.key === "Home") {
        e.preventDefault();
        const activeElements = itemsRef.current.filter((el): el is HTMLButtonElement => el !== null && !el.disabled);
        activeElements[0]?.focus();
      } else if (e.key === "End") {
        e.preventDefault();
        const activeElements = itemsRef.current.filter((el): el is HTMLButtonElement => el !== null && !el.disabled);
        activeElements[activeElements.length - 1]?.focus();
      }
    }

    function handleScrollOrResize() {
      updatePosition();
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("scroll", handleScrollOrResize, true);
    window.addEventListener("resize", handleScrollOrResize);

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("scroll", handleScrollOrResize, true);
      window.removeEventListener("resize", handleScrollOrResize);
    };
  }, [open, updatePosition]);

  return (
    <div
      className={`relative inline-block text-left ${open ? "z-40" : "z-auto"}`}
      ref={menuRef}
    >
      {trigger ? (
        <div
          onClick={() => setOpen((prev) => !prev)}
          className="cursor-pointer"
          aria-haspopup="true"
          aria-expanded={open}
        >
          {trigger}
        </div>
      ) : (
        <button
          ref={triggerRef}
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-label={ariaLabel}
          aria-haspopup="true"
          aria-expanded={open}
          className={
            triggerClassName ||
            `grid h-8 w-8 place-items-center rounded-lg transition ${
              open
                ? "bg-zinc-100 text-zinc-900 ring-1 ring-zinc-300"
                : "text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
            }`
          }
        >
          <MoreHorizontal
            size={triggerClassName ? 13 : 16}
            className={triggerClassName ? "sm:w-3.5 sm:h-3.5" : undefined}
          />
        </button>
      )}

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={portalMenuRef}
            role="menu"
            aria-orientation="vertical"
            aria-label={ariaLabel}
            style={{
              position: "fixed",
              ...(openUpward ? { bottom: coords.bottom } : { top: coords.top }),
              ...(horizontalAlign === "right" ? { right: coords.right } : { left: coords.left }),
            }}
            className={`z-[9999] min-w-[165px] max-w-[calc(100vw-2rem)] rounded-xl border border-[rgba(15,23,42,0.10)] bg-white/95 backdrop-blur-[20px] p-1 shadow-[0_15px_40px_rgba(15,23,42,0.18)] animate-in fade-in zoom-in-95 duration-100 ${
              openUpward ? "origin-bottom-right" : "origin-top-right"
            }`}
          >
            <div className="space-y-0.5">
              {items.map((item, idx) => (
                <button
                  key={idx}
                  ref={(el) => {
                    itemsRef.current[idx] = el;
                  }}
                  type="button"
                  role="menuitem"
                  tabIndex={open ? 0 : -1}
                  disabled={item.disabled}
                  onClick={() => {
                    setOpen(false);
                    item.onClick();
                  }}
                  className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs sm:text-sm font-medium transition text-left disabled:opacity-40 disabled:cursor-not-allowed focus:outline-none ${
                    item.variant === "danger"
                      ? "text-[#E11D48] hover:bg-rose-50/80 focus:bg-rose-50/80"
                      : "text-[#0F172A] hover:bg-[rgba(204,160,56,0.06)] hover:text-[#785312] focus:bg-[rgba(204,160,56,0.06)] focus:text-[#785312]"
                  }`}
                >
                  {item.icon && <span className="shrink-0 text-[#64748B]">{item.icon}</span>}
                  <span className="truncate">{item.label}</span>
                </button>
              ))}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
