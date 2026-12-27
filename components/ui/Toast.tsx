"use client";

import React, { useEffect, useState, useCallback, Suspense } from "react";
import { usePathname } from "next/navigation";
import {
  Check,
  AlertCircle,
  AlertTriangle,
  Info,
  Loader2,
  X,
} from "lucide-react";
import { toast, type ToastItem, type ToastType } from "@/lib/toast";

/**
 * RouteChangeObserver triggers flash toast consumption on page navigation.
 */
function RouteChangeObserver() {
  const pathname = usePathname();

  useEffect(() => {
    toast.consumeFlash();
  }, [pathname]);

  return null;
}

interface ToastItemProps {
  item: ToastItem;
  onDismiss: (id: string) => void;
}

const TOAST_GLOW_CLASS: Record<ToastType, string> = {
  success: "toast-glow-success",
  warning: "toast-glow-warning",
  error: "toast-glow-error",
  info: "",
  loading: "",
};

function ToastElement({ item, onDismiss }: ToastItemProps) {
  useEffect(() => {
    if (item.duration && item.duration > 0) {
      const timer = setTimeout(() => {
        onDismiss(item.id);
      }, item.duration);
      return () => clearTimeout(timer);
    }
  }, [item.id, item.duration, onDismiss]);

  const isAlert = item.type === "error" || item.type === "warning";

  const renderIcon = () => {
    switch (item.type) {
      case "success":
        return (
          <div className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-status-success/15 text-status-success border border-status-success/20">
            <Check size={13} strokeWidth={2.5} />
          </div>
        );
      case "error":
        return (
          <div className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-status-error/15 text-status-error border border-status-error/20">
            <AlertCircle size={13} strokeWidth={2.5} />
          </div>
        );
      case "warning":
        return (
          <div className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-status-warning/15 text-status-warning border border-status-warning/20">
            <AlertTriangle size={13} strokeWidth={2.5} />
          </div>
        );
      case "info":
        return (
          <div className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-status-info/15 text-status-info border border-status-info/20">
            <Info size={13} strokeWidth={2.5} />
          </div>
        );
      case "loading":
        return (
          <div className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-status-info/15 text-status-info border border-status-info/20">
            <Loader2 size={13} className="animate-spin" />
          </div>
        );
    }
  };

  const glowClass = TOAST_GLOW_CLASS[item.type];

  return (
    <div
      role={isAlert ? "alert" : "status"}
      aria-live={isAlert ? "assertive" : "polite"}
      className={`toast-glow-ring ${glowClass} pointer-events-auto w-fit max-w-[min(92vw,340px)] animate-in fade-in slide-in-from-top-3 duration-200 motion-reduce:animate-none select-none`}
    >
      <div className="flex items-start gap-2.5 rounded-[14.5px] bg-[#12100E] px-3.5 py-2.5">
        <div className="mt-0.5 shrink-0">{renderIcon()}</div>
        <div className="min-w-0 flex-1 pt-0.5">
          <p className="text-xs sm:text-[13px] font-semibold tracking-tight text-zinc-100 leading-snug break-words">
            {item.message}
          </p>
          {item.description && (
            <p className="mt-0.5 text-[11px] text-zinc-400 leading-relaxed break-words">
              {item.description}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => onDismiss(item.id)}
          aria-label="Dismiss notification"
          className="ml-0.5 -mr-1 grid h-5 w-5 shrink-0 place-items-center rounded-md text-zinc-500 hover:bg-zinc-800 hover:text-zinc-100 transition cursor-pointer"
        >
          <X size={13} />
        </button>
      </div>
    </div>
  );
}

/**
 * Global Toast Provider mounted in app/layout.tsx
 */
export function ToastProvider() {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  useEffect(() => {
    // Subscribe to toast manager updates
    const unsubscribe = toast.subscribe((updated) => {
      setToasts(updated);
    });

    // Check for any pending flash message on initial load
    toast.consumeFlash();

    return () => {
      unsubscribe();
    };
  }, []);

  const handleDismiss = useCallback((id: string) => {
    toast.dismiss(id);
  }, []);

  return (
    <>
      <Suspense fallback={null}>
        <RouteChangeObserver />
      </Suspense>

      {/* Toast viewport container: top-center compact pill stack */}
      <div
        aria-label="Notifications"
        className="fixed top-4 left-1/2 -translate-x-1/2 sm:top-6 z-[10000] pointer-events-none flex flex-col items-center gap-2.5 max-w-[92vw] pt-[env(safe-area-inset-top)]"
      >
        {toasts.map((t) => (
          <ToastElement key={t.id} item={t} onDismiss={handleDismiss} />
        ))}
      </div>
    </>
  );
}

/**
 * Hook for component-level toast interactions
 */
export function useToast() {
  return {
    toast,
    dismiss: (id?: string) => toast.dismiss(id),
  };
}

/**
 * Backward-compatible single toast component if needed
 */
export function Toast({
  message,
  onDismiss,
  duration = 2500,
}: {
  message: string | null;
  onDismiss: () => void;
  duration?: number;
}) {
  useEffect(() => {
    if (message) {
      toast.success(message, undefined, duration);
      onDismiss();
    }
  }, [message, duration, onDismiss]);

  return null;
}
