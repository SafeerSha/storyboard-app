"use client";

import React, {
  useState,
  useRef,
  useEffect,
  useCallback,
  useMemo,
} from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Check } from "lucide-react";

export interface SelectOption {
  value: string;
  label: string;
  count?: number;
  icon?: React.ReactNode;
  badge?: string;
  description?: string;
  disabled?: boolean;
}

export interface PortalPosition {
  top?: number;
  bottom?: number;
  left: number;
  width?: number;
  minWidth: number;
  maxWidth: number;
  openUpward: boolean;
}

/**
 * Shared portal positioning, outside-click, and Escape handling for custom dropdowns.
 * Keeps popovers unclipped inside modals (z-[9999]) and scrollable containers.
 */
export function useDropdownPortal({
  isOpen,
  onClose,
  triggerRef,
  menuRef,
  align = "left",
  matchTriggerWidth = false,
  estimatedHeight = 280,
}: {
  isOpen: boolean;
  onClose: () => void;
  triggerRef: React.RefObject<HTMLElement | null>;
  menuRef: React.RefObject<HTMLElement | null>;
  align?: "left" | "right";
  matchTriggerWidth?: boolean;
  estimatedHeight?: number;
}) {
  const [position, setPosition] = useState<PortalPosition>({
    top: 0,
    left: 0,
    minWidth: 180,
    maxWidth: 360,
    openUpward: false,
  });

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;

    const rect = trigger.getBoundingClientRect();
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const margin = 8;
    const gap = 6;

    const spaceBelow = viewportH - rect.bottom - margin;
    const spaceAbove = rect.top - margin;
    const openUpward = spaceBelow < estimatedHeight && spaceAbove > spaceBelow;

    const desiredWidth = matchTriggerWidth ? rect.width : Math.max(rect.width, 200);
    const maxWidth = Math.max(160, viewportW - margin * 2);
    const effectiveWidth = Math.min(desiredWidth, maxWidth);

    let left = align === "right" ? rect.right - effectiveWidth : rect.left;
    if (left + effectiveWidth > viewportW - margin) {
      left = viewportW - margin - effectiveWidth;
    }
    if (left < margin) {
      left = margin;
    }

    setPosition({
      top: openUpward ? undefined : rect.bottom + gap,
      bottom: openUpward ? viewportH - rect.top + gap : undefined,
      left,
      width: matchTriggerWidth ? rect.width : undefined,
      minWidth: Math.min(rect.width, maxWidth),
      maxWidth,
      openUpward,
    });
  }, [align, estimatedHeight, matchTriggerWidth, triggerRef]);

  useEffect(() => {
    if (!isOpen) return;

    updatePosition();

    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      onClose();
    };

    const handleScrollOrResize = () => updatePosition();

    document.addEventListener("mousedown", handleMouseDown);
    window.addEventListener("scroll", handleScrollOrResize, true);
    window.addEventListener("resize", handleScrollOrResize);

    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      window.removeEventListener("scroll", handleScrollOrResize, true);
      window.removeEventListener("resize", handleScrollOrResize);
    };
  }, [isOpen, onClose, updatePosition, triggerRef, menuRef]);

  return { position, updatePosition };
}

export interface SelectProps {
  options: SelectOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  icon?: React.ReactNode;
  className?: string;
  triggerClassName?: string;
  menuWidthClass?: string;
  align?: "left" | "right";
  size?: "sm" | "md";
  fullWidth?: boolean;
  disabled?: boolean;
  ariaLabel?: string;
  id?: string;
  name?: string;
  required?: boolean;
}

/**
 * Shared normal single-select dropdown (no search bar).
 * Uses a portal popover so it never clips inside modals or overflow containers.
 */
export function Select({
  options,
  value,
  onChange,
  placeholder = "Select an option...",
  icon,
  className = "",
  triggerClassName,
  menuWidthClass = "",
  align = "left",
  size = "md",
  fullWidth = false,
  disabled = false,
  ariaLabel = "Select option",
  id,
  name,
  required,
}: SelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState<number>(-1);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const close = useCallback(() => setIsOpen(false), []);

  const { position } = useDropdownPortal({
    isOpen,
    onClose: close,
    triggerRef,
    menuRef,
    align,
    matchTriggerWidth: fullWidth && !menuWidthClass,
    estimatedHeight: Math.min(options.length * 36 + 16, 260),
  });

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value),
    [options, value]
  );

  useEffect(() => {
    if (isOpen) {
      const currentIdx = options.findIndex((opt) => opt.value === value && !opt.disabled);
      setHighlightedIndex(currentIdx >= 0 ? currentIdx : 0);
    }
  }, [isOpen, options, value]);

  // Keep highlighted option scrolled into view
  useEffect(() => {
    if (!isOpen || highlightedIndex < 0 || !listRef.current) return;
    const el = listRef.current.children[highlightedIndex] as HTMLElement | undefined;
    el?.scrollIntoView({ block: "nearest" });
  }, [isOpen, highlightedIndex]);

  const moveHighlight = (direction: 1 | -1) => {
    if (options.length === 0) return;
    let next = highlightedIndex;
    for (let i = 0; i < options.length; i++) {
      next = (next + direction + options.length) % options.length;
      if (!options[next].disabled) {
        setHighlightedIndex(next);
        return;
      }
    }
  };

  const handleSelect = (opt: SelectOption) => {
    if (opt.disabled) return;
    onChange(opt.value);
    setIsOpen(false);
    triggerRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;

    if (!isOpen) {
      if (e.key === "Enter" || e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === " ") {
        e.preventDefault();
        setIsOpen(true);
      }
      return;
    }

    switch (e.key) {
      case "Escape":
        e.preventDefault();
        e.stopPropagation();
        setIsOpen(false);
        triggerRef.current?.focus();
        break;
      case "ArrowDown":
        e.preventDefault();
        moveHighlight(1);
        break;
      case "ArrowUp":
        e.preventDefault();
        moveHighlight(-1);
        break;
      case "Enter":
      case " ":
        e.preventDefault();
        if (highlightedIndex >= 0 && highlightedIndex < options.length) {
          handleSelect(options[highlightedIndex]);
        }
        break;
      case "Tab":
        setIsOpen(false);
        break;
    }
  };

  const sizeClasses =
    size === "sm"
      ? "h-8.5 px-2.5 text-xs rounded-lg"
      : "h-10 px-3 text-sm rounded-xl";

  return (
    <div
      className={`relative ${fullWidth ? "block w-full" : "inline-block"} text-left ${className}`}
      onKeyDown={handleKeyDown}
    >
      {name && (
        <input type="hidden" name={name} value={value} required={required} />
      )}

      <button
        id={id}
        ref={triggerRef}
        type="button"
        disabled={disabled}
        onClick={() => setIsOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label={ariaLabel}
        className={
          triggerClassName ||
          `group flex items-center justify-between gap-2 ${
            fullWidth ? "w-full" : ""
          } ${sizeClasses} border border-[#26211D] bg-[#080706] font-medium text-zinc-100 outline-none transition hover:border-[#F97316]/50 focus:outline-none focus-visible:border-[#F97316] focus-visible:ring-2 focus-visible:ring-[#F97316]/25 cursor-pointer disabled:opacity-50 disabled:pointer-events-none ${
            isOpen ? "border-[#F97316] ring-2 ring-[#F97316]/20" : ""
          }`
        }
      >
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          {icon ? (
            <span className="shrink-0 text-zinc-400 group-hover:text-[#F97316] transition-colors">
              {icon}
            </span>
          ) : selectedOption?.icon ? (
            <span className="shrink-0">{selectedOption.icon}</span>
          ) : null}

          <span
            className={`truncate ${
              selectedOption ? "" : "text-zinc-400 font-normal"
            }`}
          >
            {selectedOption ? selectedOption.label : placeholder}
          </span>

          {typeof selectedOption?.count === "number" && (
            <span className="rounded-full bg-[#F97316]/20 px-1.5 py-0.2 text-[10px] font-bold text-[#FB923C] tabular-nums shrink-0">
              {selectedOption.count}
            </span>
          )}
        </div>

        <ChevronDown
          size={size === "sm" ? 13 : 15}
          className={`shrink-0 text-zinc-400 transition-transform duration-200 group-hover:text-zinc-100 ${
            isOpen ? "rotate-180 text-[#F97316]" : ""
          }`}
        />
      </button>

      {isOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={menuRef}
            onKeyDown={handleKeyDown}
            style={{
              position: "fixed",
              top: position.top,
              bottom: position.bottom,
              left: position.left,
              width: position.width,
              minWidth: position.minWidth,
              maxWidth: position.maxWidth,
            }}
            className={`z-[10010] ${menuWidthClass} rounded-xl border border-[#26211D] bg-[#12100E]/98 backdrop-blur-xl shadow-[0_18px_40px_rgba(0,0,0,0.65)] p-1 animate-in fade-in-50 zoom-in-95 duration-150 ${
              position.openUpward ? "origin-bottom" : "origin-top"
            }`}
          >
            <div
              ref={listRef}
              role="listbox"
              aria-label={ariaLabel}
              className="max-h-60 overflow-y-auto space-y-0.5 pr-0.5"
            >
              {options.length === 0 ? (
                <div className="py-4 px-2 text-center text-xs text-zinc-400">
                  No options available
                </div>
              ) : (
                options.map((opt, idx) => {
                  const isSelected = opt.value === value;
                  const isHighlighted = idx === highlightedIndex;

                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="option"
                      disabled={opt.disabled}
                      aria-selected={isSelected}
                      onClick={() => handleSelect(opt)}
                      onMouseEnter={() => {
                        if (!opt.disabled) setHighlightedIndex(idx);
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs sm:text-[13px] text-left transition outline-none ${
                        opt.disabled
                          ? "opacity-40 cursor-not-allowed text-zinc-500"
                          : isSelected
                          ? "bg-[#F97316]/15 text-[#FB923C] font-semibold cursor-pointer"
                          : isHighlighted
                          ? "bg-zinc-800/80 text-zinc-100 cursor-pointer"
                          : "text-zinc-300 hover:bg-zinc-800/60 hover:text-zinc-100 cursor-pointer"
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        {opt.icon && <span className="shrink-0">{opt.icon}</span>}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate">{opt.label}</span>
                            {typeof opt.count === "number" && (
                              <span
                                className={`rounded-full px-1.5 py-0.2 text-[9px] font-bold tabular-nums shrink-0 ${
                                  isSelected
                                    ? "bg-[#F97316]/25 text-[#FB923C]"
                                    : "bg-zinc-800 text-zinc-400"
                                }`}
                              >
                                {opt.count}
                              </span>
                            )}
                            {opt.badge && (
                              <span className="rounded bg-zinc-800 px-1 py-0.2 text-[8.5px] font-semibold text-zinc-300 uppercase tracking-wider shrink-0">
                                {opt.badge}
                              </span>
                            )}
                          </div>
                          {opt.description && (
                            <p className="text-[11px] text-zinc-400 truncate mt-0.5 font-normal">
                              {opt.description}
                            </p>
                          )}
                        </div>
                      </div>

                      {isSelected && (
                        <Check
                          size={14}
                          className="text-[#F97316] shrink-0 ml-1 stroke-[2.5]"
                        />
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
