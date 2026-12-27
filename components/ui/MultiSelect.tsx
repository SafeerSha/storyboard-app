"use client";

import React, {
  useState,
  useRef,
  useEffect,
  useCallback,
  useMemo,
} from "react";
import { createPortal } from "react-dom";
import { Search, ChevronDown, Check, X } from "lucide-react";
import { useDropdownPortal, type SelectOption } from "./Select";

export type MultiSelectOption = SelectOption;

export interface MultiSelectProps {
  options: MultiSelectOption[];
  values: string[];
  onChange: (values: string[]) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  searchable?: boolean;
  showSelectAll?: boolean;
  maxSummaryItems?: number;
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
}

/**
 * Shared multi-selectable dropdown with checkboxes, optional search, and select-all/clear.
 * Uses a portal popover so it never clips inside modals or overflow containers.
 */
export function MultiSelect({
  options,
  values,
  onChange,
  placeholder = "Select options...",
  searchPlaceholder = "Search...",
  searchable,
  showSelectAll = true,
  maxSummaryItems = 2,
  icon,
  className = "",
  triggerClassName,
  menuWidthClass = "",
  align = "left",
  size = "md",
  fullWidth = false,
  disabled = false,
  ariaLabel = "Select multiple options",
  id,
}: MultiSelectProps) {
  const isSearchable = searchable !== undefined ? searchable : options.length > 5;
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const close = useCallback(() => setIsOpen(false), []);

  const { position } = useDropdownPortal({
    isOpen,
    onClose: close,
    triggerRef,
    menuRef,
    align,
    matchTriggerWidth: fullWidth && !menuWidthClass,
    estimatedHeight: 330,
  });

  const selectedSet = useMemo(() => new Set(values), [values]);

  const selectedOptions = useMemo(
    () => options.filter((opt) => selectedSet.has(opt.value)),
    [options, selectedSet]
  );

  const filteredOptions = useMemo(() => {
    if (!searchQuery.trim()) return options;
    const query = searchQuery.toLowerCase().trim();
    return options.filter((opt) => {
      const labelMatch = opt.label.toLowerCase().includes(query);
      const descMatch = opt.description?.toLowerCase().includes(query);
      return labelMatch || descMatch;
    });
  }, [options, searchQuery]);

  const enabledFiltered = useMemo(
    () => filteredOptions.filter((opt) => !opt.disabled),
    [filteredOptions]
  );

  const allFilteredSelected =
    enabledFiltered.length > 0 &&
    enabledFiltered.every((opt) => selectedSet.has(opt.value));

  useEffect(() => {
    if (isOpen) {
      setSearchQuery("");
      if (isSearchable) {
        const timer = setTimeout(() => {
          searchInputRef.current?.focus();
        }, 40);
        return () => clearTimeout(timer);
      }
    }
  }, [isOpen, isSearchable]);

  const toggleValue = (opt: SelectOption) => {
    if (opt.disabled) return;
    if (selectedSet.has(opt.value)) {
      onChange(values.filter((v) => v !== opt.value));
    } else {
      onChange([...values, opt.value]);
    }
  };

  const handleToggleAll = () => {
    if (allFilteredSelected) {
      const filteredSet = new Set(enabledFiltered.map((o) => o.value));
      onChange(values.filter((v) => !filteredSet.has(v)));
    } else {
      const next = new Set(values);
      enabledFiltered.forEach((o) => next.add(o.value));
      onChange(Array.from(next));
    }
  };

  const handleClear = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    onChange([]);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;
    if (e.key === "Escape" && isOpen) {
      e.preventDefault();
      e.stopPropagation();
      setIsOpen(false);
      triggerRef.current?.focus();
    }
  };

  const summaryText = useMemo(() => {
    if (selectedOptions.length === 0) return placeholder;
    if (selectedOptions.length <= maxSummaryItems) {
      return selectedOptions.map((o) => o.label).join(", ");
    }
    return `${selectedOptions
      .slice(0, maxSummaryItems)
      .map((o) => o.label)
      .join(", ")} +${selectedOptions.length - maxSummaryItems}`;
  }, [selectedOptions, placeholder, maxSummaryItems]);

  const sizeClasses =
    size === "sm"
      ? "min-h-[34px] px-2.5 py-1.5 text-xs rounded-lg"
      : "min-h-[40px] px-3 py-2 text-sm rounded-xl";

  return (
    <div
      className={`relative ${fullWidth ? "block w-full" : "inline-block"} text-left ${className}`}
      onKeyDown={handleKeyDown}
    >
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
          {icon && (
            <span className="shrink-0 text-zinc-400 group-hover:text-[#F97316] transition-colors">
              {icon}
            </span>
          )}
          <span
            className={`truncate ${
              selectedOptions.length > 0 ? "" : "text-zinc-400 font-normal"
            }`}
          >
            {summaryText}
          </span>
          {selectedOptions.length > 0 && (
            <span className="rounded-full bg-[#F97316]/20 px-1.5 py-0.2 text-[10px] font-bold text-[#FB923C] tabular-nums shrink-0">
              {selectedOptions.length}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {selectedOptions.length > 0 && !disabled && (
            <span
              role="button"
              tabIndex={-1}
              onClick={handleClear}
              aria-label="Clear selection"
              className="rounded p-0.5 text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition"
            >
              <X size={12} />
            </span>
          )}
          <ChevronDown
            size={size === "sm" ? 13 : 15}
            className={`text-zinc-400 transition-transform duration-200 group-hover:text-zinc-100 ${
              isOpen ? "rotate-180 text-[#F97316]" : ""
            }`}
          />
        </div>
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
              minWidth: Math.max(position.minWidth, fullWidth ? 0 : 230),
              maxWidth: position.maxWidth,
            }}
            className={`z-[10010] ${
              menuWidthClass || (fullWidth ? "" : "w-64 sm:w-72")
            } rounded-2xl border border-[#26211D] bg-[#12100E]/98 backdrop-blur-xl shadow-[0_18px_40px_rgba(0,0,0,0.7)] p-1.5 animate-in fade-in-50 zoom-in-95 duration-150 ${
              position.openUpward ? "origin-bottom" : "origin-top"
            }`}
          >
            {isSearchable && (
              <div className="relative mb-1">
                <div className="flex items-center gap-1.5 rounded-xl border border-[#26211D] bg-[#080706] px-2.5 py-1.5 transition-all focus-within:border-[#F97316] focus-within:ring-2 focus-within:ring-[#F97316]/20">
                  <Search size={12} className="text-zinc-400 shrink-0" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={searchPlaceholder}
                    className="w-full bg-transparent text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery("");
                        searchInputRef.current?.focus();
                      }}
                      className="rounded-md p-0.5 text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition cursor-pointer"
                      aria-label="Clear search"
                    >
                      <X size={11} />
                    </button>
                  )}
                </div>
              </div>
            )}

            {showSelectAll && enabledFiltered.length > 0 && (
              <div className="flex items-center justify-between px-2 py-1 mb-0.5 border-b border-zinc-800/80">
                <button
                  type="button"
                  onClick={handleToggleAll}
                  className="text-[11px] font-medium text-zinc-300 hover:text-[#FB923C] transition cursor-pointer"
                >
                  {allFilteredSelected ? "Deselect all" : "Select all"}
                </button>
                {values.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onChange([])}
                    className="text-[11px] font-medium text-zinc-400 hover:text-rose-400 transition cursor-pointer"
                  >
                    Clear ({values.length})
                  </button>
                )}
              </div>
            )}

            <div
              role="listbox"
              aria-multiselectable="true"
              aria-label={ariaLabel}
              className="max-h-60 overflow-y-auto space-y-0.5 pr-0.5"
            >
              {filteredOptions.length === 0 ? (
                <div className="py-6 text-center">
                  <Search size={16} className="mx-auto text-zinc-500 mb-1.5" />
                  <p className="text-xs font-medium text-zinc-300">No matching options</p>
                  <p className="text-[10px] text-zinc-500 mt-0.5">Try a different search term</p>
                </div>
              ) : (
                filteredOptions.map((opt) => {
                  const isSelected = selectedSet.has(opt.value);

                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="option"
                      disabled={opt.disabled}
                      aria-selected={isSelected}
                      onClick={() => toggleValue(opt)}
                      className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs text-left transition outline-none ${
                        opt.disabled
                          ? "opacity-40 cursor-not-allowed text-zinc-500"
                          : isSelected
                          ? "bg-[#F97316]/12 text-zinc-100 font-medium cursor-pointer"
                          : "text-zinc-300 hover:bg-zinc-800/70 hover:text-zinc-100 cursor-pointer"
                      }`}
                    >
                      <span
                        className={`grid h-4 w-4 shrink-0 place-items-center rounded border transition ${
                          isSelected
                            ? "border-[#F97316] bg-[#F97316] text-white"
                            : "border-zinc-600 bg-transparent"
                        }`}
                      >
                        {isSelected && <Check size={11} strokeWidth={3} />}
                      </span>

                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        {opt.icon && <span className="shrink-0">{opt.icon}</span>}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate">{opt.label}</span>
                            {typeof opt.count === "number" && (
                              <span className="rounded-full bg-zinc-800 px-1.5 py-0.2 text-[9px] font-bold text-zinc-400 tabular-nums shrink-0">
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
                            <p className="text-[10px] text-zinc-400 truncate mt-0.5 font-normal">
                              {opt.description}
                            </p>
                          )}
                        </div>
                      </div>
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
