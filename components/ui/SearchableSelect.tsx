"use client";

import React, {
  useState,
  useRef,
  useEffect,
  useCallback,
  useMemo,
} from "react";
import { createPortal } from "react-dom";
import { Search, ChevronDown, Check, X, GripVertical, ArrowUp, ArrowDown } from "lucide-react";
import { useDropdownPortal, type SelectOption } from "./Select";

export type SearchableSelectOption = SelectOption;

export interface SearchableSelectProps {
  options: SearchableSelectOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  searchable?: boolean;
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
  /** Optional callback to enable drag-and-drop and up/down reordering of options (disabled while searching). */
  onReorder?: (orderedValues: string[]) => void;
}

/**
 * Shared searchable single-select dropdown.
 * Shows search input when `searchable` is true (or automatically when options > 5).
 * Renders its popover in a portal so it never clips inside modals.
 */
export function SearchableSelect({
  options,
  value,
  onChange,
  placeholder = "Select an option...",
  searchPlaceholder = "Search...",
  searchable,
  icon,
  className = "",
  triggerClassName,
  menuWidthClass = "",
  align = "left",
  size = "sm",
  fullWidth = false,
  disabled = false,
  ariaLabel = "Select option",
  id,
  name,
  onReorder,
}: SearchableSelectProps) {
  const isSearchable = searchable !== undefined ? searchable : options.length > 5;
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [highlightedIndex, setHighlightedIndex] = useState<number>(-1);
  const [draggedValue, setDraggedValue] = useState<string | null>(null);
  const [dragOverValue, setDragOverValue] = useState<string | null>(null);

  const canReorder = Boolean(onReorder && !searchQuery.trim() && options.length > 1);

  const moveOption = (fromIndex: number, toIndex: number) => {
    if (!onReorder || fromIndex === toIndex) return;
    if (fromIndex < 0 || toIndex < 0 || fromIndex >= options.length || toIndex >= options.length) {
      return;
    }
    const next = options.map((o) => o.value);
    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    onReorder(next);
  };

  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const close = useCallback(() => setIsOpen(false), []);

  const { position } = useDropdownPortal({
    isOpen,
    onClose: close,
    triggerRef,
    menuRef,
    align,
    matchTriggerWidth: fullWidth && !menuWidthClass,
    estimatedHeight: 310,
  });

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value),
    [options, value]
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

  useEffect(() => {
    if (isOpen) {
      setSearchQuery("");
      setHighlightedIndex(-1);
      if (isSearchable) {
        const timer = setTimeout(() => {
          searchInputRef.current?.focus();
        }, 40);
        return () => clearTimeout(timer);
      }
    }
  }, [isOpen, isSearchable]);

  useEffect(() => {
    if (!isOpen || highlightedIndex < 0 || !listRef.current) return;
    const el = listRef.current.children[highlightedIndex] as HTMLElement | undefined;
    el?.scrollIntoView({ block: "nearest" });
  }, [isOpen, highlightedIndex]);

  const handleSelect = (opt: SelectOption) => {
    if (opt.disabled) return;
    onChange(opt.value);
    setIsOpen(false);
    triggerRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;

    if (!isOpen) {
      if (e.key === "Enter" || e.key === "ArrowDown" || e.key === " ") {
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
        setHighlightedIndex((prev) =>
          filteredOptions.length === 0 ? -1 : prev < filteredOptions.length - 1 ? prev + 1 : 0
        );
        break;
      case "ArrowUp":
        e.preventDefault();
        setHighlightedIndex((prev) =>
          filteredOptions.length === 0 ? -1 : prev > 0 ? prev - 1 : filteredOptions.length - 1
        );
        break;
      case "Enter":
        if (highlightedIndex >= 0 && highlightedIndex < filteredOptions.length) {
          e.preventDefault();
          handleSelect(filteredOptions[highlightedIndex]);
        }
        break;
      case "Tab":
        setIsOpen(false);
        break;
    }
  };

  const sizeClasses =
    size === "sm"
      ? "px-3 py-2 text-xs rounded-xl"
      : "h-10 px-3 text-sm rounded-xl";

  return (
    <div
      className={`relative ${fullWidth ? "block w-full" : "inline-block"} text-left ${className}`}
      onKeyDown={handleKeyDown}
    >
      {name && <input type="hidden" name={name} value={value} />}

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
          } ${sizeClasses} border border-[#26211D] bg-[#080706] hover:bg-[#1A1614] font-medium text-zinc-100 outline-none transition-all hover:border-[#F97316]/50 focus:outline-none focus-visible:border-[#F97316] focus-visible:ring-2 focus-visible:ring-[#F97316]/25 cursor-pointer disabled:opacity-50 disabled:pointer-events-none ${
            isOpen ? "bg-[#1A1614] border-[#F97316] ring-2 ring-[#F97316]/20" : ""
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
              fullWidth ? "" : "max-w-[150px] sm:max-w-[190px]"
            } ${selectedOption ? "" : "text-zinc-400 font-normal"}`}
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
              minWidth: Math.max(position.minWidth, fullWidth ? 0 : 220),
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
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setHighlightedIndex(0);
                    }}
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

            <div
              ref={listRef}
              role="listbox"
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
                filteredOptions.map((opt, idx) => {
                  const isSelected = opt.value === value;
                  const isHighlighted = idx === highlightedIndex;
                  const isDragOver = canReorder && dragOverValue === opt.value && draggedValue !== opt.value;

                  if (!canReorder) {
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
                        className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-xs text-left transition outline-none ${
                          opt.disabled
                            ? "opacity-40 cursor-not-allowed text-zinc-500"
                            : isSelected
                            ? "bg-[#F97316]/18 text-[#FB923C] font-semibold border border-[#F97316]/35 cursor-pointer"
                            : isHighlighted
                            ? "bg-zinc-800/80 text-zinc-100 cursor-pointer"
                            : "text-zinc-300 hover:bg-zinc-900 hover:text-zinc-100 cursor-pointer"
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
                              <p className="text-[10px] text-zinc-400 truncate mt-0.5">
                                {opt.description}
                              </p>
                            )}
                          </div>
                        </div>

                        {isSelected && (
                          <Check size={13} className="text-[#F97316] shrink-0 ml-1 stroke-[2.5]" />
                        )}
                      </button>
                    );
                  }

                  return (
                    <div
                      key={opt.value}
                      role="option"
                      aria-selected={isSelected}
                      draggable={!opt.disabled}
                      onDragStart={(e) => {
                        setDraggedValue(opt.value);
                        e.dataTransfer.effectAllowed = "move";
                        e.dataTransfer.setData("text/plain", opt.value);
                      }}
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = "move";
                        if (dragOverValue !== opt.value) setDragOverValue(opt.value);
                      }}
                      onDragLeave={() => {
                        if (dragOverValue === opt.value) setDragOverValue(null);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        const fromValue = draggedValue ?? e.dataTransfer.getData("text/plain");
                        const fromIdx = options.findIndex((o) => o.value === fromValue);
                        if (fromIdx !== -1 && fromIdx !== idx) {
                          moveOption(fromIdx, idx);
                        }
                        setDraggedValue(null);
                        setDragOverValue(null);
                      }}
                      onDragEnd={() => {
                        setDraggedValue(null);
                        setDragOverValue(null);
                      }}
                      onMouseEnter={() => {
                        if (!opt.disabled) setHighlightedIndex(idx);
                      }}
                      className={`group/item w-full flex items-center gap-1 px-1.5 py-1 rounded-xl text-xs transition ${
                        isDragOver
                          ? "border border-[#F97316] bg-[#F97316]/12"
                          : opt.disabled
                          ? "opacity-40 text-zinc-500 border border-transparent"
                          : isSelected
                          ? "bg-[#F97316]/18 text-[#FB923C] font-semibold border border-[#F97316]/35"
                          : isHighlighted
                          ? "bg-zinc-800/80 text-zinc-100 border border-transparent"
                          : "text-zinc-300 hover:bg-zinc-900 hover:text-zinc-100 border border-transparent"
                      }`}
                    >
                      <span
                        title="Drag to reorder"
                        className="shrink-0 p-0.5 text-zinc-500 hover:text-zinc-200 cursor-grab active:cursor-grabbing"
                      >
                        <GripVertical size={12} />
                      </span>
                      <button
                        type="button"
                        disabled={opt.disabled}
                        onClick={() => handleSelect(opt)}
                        className="flex items-center justify-between gap-2 min-w-0 flex-1 py-0.5 text-left outline-none cursor-pointer disabled:cursor-not-allowed"
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          {opt.icon && <span className="shrink-0">{opt.icon}</span>}
                          <div className="min-w-0 flex-1">
                            <span className="truncate block">{opt.label}</span>
                            {opt.description && (
                              <p className="text-[10px] text-zinc-400 truncate mt-0.5">
                                {opt.description}
                              </p>
                            )}
                          </div>
                        </div>
                        {isSelected && (
                          <Check size={13} className="text-[#F97316] shrink-0 stroke-[2.5]" />
                        )}
                      </button>
                      <div className="flex items-center gap-0.5 shrink-0 opacity-70 group-hover/item:opacity-100">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={(e) => {
                            e.stopPropagation();
                            moveOption(idx, idx - 1);
                          }}
                          title="Move up"
                          aria-label={`Move ${opt.label} up`}
                          className="rounded p-0.5 text-zinc-400 hover:text-zinc-100 hover:bg-zinc-700/70 disabled:opacity-25 disabled:pointer-events-none cursor-pointer"
                        >
                          <ArrowUp size={11} />
                        </button>
                        <button
                          type="button"
                          disabled={idx === options.length - 1}
                          onClick={(e) => {
                            e.stopPropagation();
                            moveOption(idx, idx + 1);
                          }}
                          title="Move down"
                          aria-label={`Move ${opt.label} down`}
                          className="rounded p-0.5 text-zinc-400 hover:text-zinc-100 hover:bg-zinc-700/70 disabled:opacity-25 disabled:pointer-events-none cursor-pointer"
                        >
                          <ArrowDown size={11} />
                        </button>
                      </div>
                    </div>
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
