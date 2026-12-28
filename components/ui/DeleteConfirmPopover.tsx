"use client";

import { useEffect, useRef, useState } from "react";
import { Trash2 } from "lucide-react";
import { Tooltip } from "@/components/ui/Tooltip";

interface DeleteConfirmPopoverProps {
  label?: string;
  title?: string;
  confirmText?: string;
  ariaLabel: string;
  disabled?: boolean;
  onConfirm: () => Promise<void> | void;
  className?: string;
}

export function DeleteConfirmPopover({
  label = "Delete?",
  title = "Delete",
  confirmText = "Delete",
  ariaLabel,
  disabled = false,
  onConfirm,
  className = "grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-[#26211D] bg-[#14110E] text-zinc-400 hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-400 transition cursor-pointer disabled:opacity-50",
}: DeleteConfirmPopoverProps) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [open]);

  return (
    <div ref={ref} className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
      <Tooltip content={title} align="right" disabled={open}>
        <button
          type="button"
          disabled={disabled || busy}
          onClick={(e) => {
            e.stopPropagation();
            setOpen((prev) => !prev);
          }}
          aria-label={ariaLabel}
          className={className}
        >
          <Trash2 size={13} />
        </button>
      </Tooltip>

      {open && (
        <div
          className="absolute right-0 top-full mt-1.5 z-50 flex flex-col gap-2 whitespace-nowrap rounded-xl border border-rose-500/35 bg-[#12100E] px-3 py-2.5 shadow-[0_10px_28px_rgba(0,0,0,0.65)] min-w-[132px]"
          onClick={(e) => e.stopPropagation()}
        >
          <span className="text-[11px] font-semibold text-zinc-200">{label}</span>
          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => setOpen(false)}
              className="rounded-md border border-[#2E2924] bg-[#1A1614] px-2.5 py-1 text-[10px] font-semibold text-zinc-300 hover:text-white cursor-pointer"
            >
              No
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await onConfirm();
                  setOpen(false);
                } finally {
                  setBusy(false);
                }
              }}
              className="rounded-md bg-rose-500/90 px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-rose-500 cursor-pointer disabled:opacity-50"
            >
              {busy ? "..." : confirmText}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
