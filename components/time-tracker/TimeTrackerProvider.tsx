"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { Clock, PictureInPicture2, Square, Timer } from "lucide-react";
import { toast } from "@/lib/toast";

export interface ActiveTaskTimer {
  id: string;
  taskId: string;
  projectId: string;
  startedAt: string;
  note?: string | null;
  task?: {
    id: string;
    title: string;
    projectId: string;
    project?: { id: string; name: string } | null;
  };
}

interface TimeTrackerContextValue {
  activeTimer: ActiveTaskTimer | null;
  elapsedSeconds: number;
  busy: boolean;
  isPiPOpen: boolean;
  canPopOutPiP: boolean;
  refreshActiveTimer: () => Promise<void>;
  startTimer: (taskId: string, note?: string) => Promise<void>;
  stopTimer: () => Promise<void>;
  popOutPiP: () => Promise<void>;
}

const TimeTrackerContext = createContext<TimeTrackerContextValue>({
  activeTimer: null,
  elapsedSeconds: 0,
  busy: false,
  isPiPOpen: false,
  canPopOutPiP: false,
  refreshActiveTimer: async () => {},
  startTimer: async () => {},
  stopTimer: async () => {},
  popOutPiP: async () => {},
});

export function formatDurationHms(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return [h, m, s].map((v) => String(v).padStart(2, "0")).join(":");
}

export function formatDurationCompact(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  if (h > 0 && m > 0) return `${h}h ${m}m`;
  if (h > 0) return `${h}h`;
  if (m > 0) return `${m}m`;
  return `${safe}s`;
}

export function TimeTrackerProvider({ children }: { children: React.ReactNode }) {
  const [activeTimer, setActiveTimer] = useState<ActiveTaskTimer | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [busy, setBusy] = useState(false);
  const [pipContainer, setPipContainer] = useState<HTMLElement | null>(null);
  const [canPopOutPiP, setCanPopOutPiP] = useState(false);
  const pathname = usePathname();
  const pipWindowRef = useRef<Window | null>(null);
  const autoPoppedRef = useRef(false);

  useEffect(() => {
    setCanPopOutPiP(
      typeof window !== "undefined" &&
        "documentPictureInPicture" in window &&
        typeof (window as any).documentPictureInPicture?.requestWindow === "function",
    );
  }, []);

  const refreshActiveTimer = useCallback(async () => {
    try {
      const res = await fetch("/api/tasks/timer/active", {
        headers: { "x-skip-loader": "1" },
      });
      if (!res.ok) return;
      const data = await res.json();
      setActiveTimer(data?.activeTimer ?? null);
    } catch {
      // Ignore network/unauthenticated errors on mount
    }
  }, []);

  useEffect(() => {
    refreshActiveTimer();
  }, [refreshActiveTimer, pathname]);

  useEffect(() => {
    const sync = () => {
      if (document.visibilityState === "visible") {
        refreshActiveTimer();
      }
    };
    const onTimerChanged = () => {
      void refreshActiveTimer();
    };
    window.addEventListener("focus", sync);
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("reqly:timer-changed", onTimerChanged);
    return () => {
      window.removeEventListener("focus", sync);
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("reqly:timer-changed", onTimerChanged);
    };
  }, [refreshActiveTimer]);

  useEffect(() => {
    if (!activeTimer?.startedAt) {
      setElapsedSeconds(0);
      return;
    }
    const startMs = Date.parse(activeTimer.startedAt);
    const update = () => {
      const diff = Math.max(0, Math.floor((Date.now() - startMs) / 1000));
      setElapsedSeconds(diff);
    };
    update();
    const id = window.setInterval(update, 1000);
    return () => window.clearInterval(id);
  }, [activeTimer]);

  const closePiP = useCallback(() => {
    try {
      pipWindowRef.current?.close();
    } catch {
      // Ignore
    }
    pipWindowRef.current = null;
    setPipContainer(null);
  }, []);

  const openPiPWindow = useCallback(async () => {
    if (!canPopOutPiP) return;
    if (pipWindowRef.current && !pipWindowRef.current.closed) {
      pipWindowRef.current.focus();
      return;
    }

    try {
      const pipWin: Window = await (window as any).documentPictureInPicture.requestWindow({
        width: 300,
        height: 92,
      });
      pipWindowRef.current = pipWin;
      pipWin.document.body.style.margin = "0";
      pipWin.document.body.style.background = "#080706";
      pipWin.document.body.style.color = "#FFFFFF";
      pipWin.document.body.style.fontFamily =
        '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

      const mount = pipWin.document.createElement("div");
      mount.style.height = "100vh";
      pipWin.document.body.appendChild(mount);
      setPipContainer(mount);

      pipWin.addEventListener("pagehide", () => {
        pipWindowRef.current = null;
        setPipContainer(null);
      });
    } catch {
      // Ignore if blocked or closed
    }
  }, [canPopOutPiP]);

  const startTimer = useCallback(async (taskId: string, note?: string) => {
    setBusy(true);
    // Open Document PiP immediately on user click so transient user activation is preserved
    const pipPromise = canPopOutPiP ? openPiPWindow() : Promise.resolve();
    try {
      const [res] = await Promise.all([
        fetch(`/api/tasks/${encodeURIComponent(taskId)}/timer/start`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-skip-loader": "1" },
          body: JSON.stringify(note ? { note } : {}),
        }),
        pipPromise,
      ]);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        closePiP();
        toast.error(err?.message || "Failed to start timer");
        return;
      }
      const data = await res.json();
      const stoppedList: Array<{
        taskId: string;
        taskTitle?: string | null;
        durationSeconds: number;
      }> = Array.isArray(data?.stoppedTimers) ? data.stoppedTimers : [];
      for (const stopped of stoppedList) {
        window.dispatchEvent(
          new CustomEvent("storyboard:time-log-updated", {
            detail: { taskId: stopped.taskId, durationSeconds: stopped.durationSeconds },
          }),
        );
      }
      setActiveTimer(data?.activeTimer ?? null);
      if (stoppedList.length > 0) {
        const prev = stoppedList[0];
        const prevLabel = prev.taskTitle ? ` on "${prev.taskTitle}"` : "";
        toast.success(
          `Saved ${formatDurationHms(prev.durationSeconds)}${prevLabel} · New timer started`,
        );
      } else {
        toast.success("Timer started");
      }
    } catch {
      closePiP();
      toast.error("Failed to start timer");
    } finally {
      setBusy(false);
    }
  }, [canPopOutPiP, openPiPWindow, closePiP]);

  const stopTimer = useCallback(async () => {
    if (!activeTimer?.taskId) return;
    setBusy(true);
    try {
      const res = await fetch(
        `/api/tasks/${encodeURIComponent(activeTimer.taskId)}/timer/stop`,
        {
          method: "POST",
          headers: { "x-skip-loader": "1" },
        },
      );
      if (!res.ok) {
        toast.error("Failed to stop timer");
        return;
      }
      const data = await res.json();
      const stoppedTaskId = activeTimer.taskId;
      const secs = data?.stopped?.durationSeconds ?? elapsedSeconds;
      setActiveTimer(null);
      closePiP();
      window.dispatchEvent(
        new CustomEvent("storyboard:time-log-updated", {
          detail: { taskId: stoppedTaskId, durationSeconds: secs },
        }),
      );
      toast.success(`Logged ${formatDurationHms(secs)}`);
    } catch {
      toast.error("Failed to stop timer");
    } finally {
      setBusy(false);
    }
  }, [activeTimer, elapsedSeconds, closePiP]);

  const popOutPiP = useCallback(async () => {
    if (!activeTimer) return;
    await openPiPWindow();
  }, [activeTimer, openPiPWindow]);

  const isPiPOpen = Boolean(pipContainer);

  // If a timer is already running on page load, browsers block PiP without a click—
  // so pop it out once on the user's first interaction in this session.
  useEffect(() => {
    if (!activeTimer || isPiPOpen || !canPopOutPiP || autoPoppedRef.current) return;

    const handleFirstClick = (e: MouseEvent) => {
      if (autoPoppedRef.current) return;
      if ((e.target as HTMLElement | null)?.closest?.('[data-timer-control="true"]')) {
        return;
      }
      autoPoppedRef.current = true;
      openPiPWindow();
    };

    window.addEventListener("click", handleFirstClick, { once: true });
    return () => {
      window.removeEventListener("click", handleFirstClick);
    };
  }, [activeTimer, isPiPOpen, canPopOutPiP, openPiPWindow]);

  return (
    <TimeTrackerContext.Provider
      value={{
        activeTimer,
        elapsedSeconds,
        busy,
        isPiPOpen,
        canPopOutPiP,
        refreshActiveTimer,
        startTimer,
        stopTimer,
        popOutPiP,
      }}
    >
      {children}

      {/* Floating In-App Timer Pill (Top Header Center) */}
      {activeTimer && !isPiPOpen && (
        <div
          data-timer-control="true"
          className="fixed top-3 left-1/2 -translate-x-1/2 z-[60] flex max-w-[calc(100vw-2rem)] items-center gap-2.5 rounded-2xl border border-[#F97316]/50 bg-[#12100E]/95 px-3 py-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.55)] backdrop-blur-md"
        >
          <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-[#F97316]/15 border border-[#F97316]/30 text-[#F97316]">
            <Clock size={15} className="animate-[spin_6s_linear_infinite]" />
          </span>

          <div className="min-w-0 max-w-[160px] sm:max-w-[210px]">
            <div className="text-xs font-bold text-[#FDBA74] tabular-nums leading-none">
              {formatDurationHms(elapsedSeconds)}
            </div>
            <div className="mt-0.5 truncate text-[11px] font-medium text-zinc-200">
              {activeTimer.task?.title || "Active Task"}
            </div>
          </div>

          {canPopOutPiP && (
            <button
              type="button"
              onClick={popOutPiP}
              title="Pop out floating timer across screen"
              aria-label="Pop out floating timer across screen"
              className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-[#26211D] bg-[#1A1614] text-zinc-200 hover:border-[#FB923C]/60 hover:text-white transition cursor-pointer"
            >
              <PictureInPicture2 size={13} />
            </button>
          )}

          <button
            type="button"
            disabled={busy}
            onClick={stopTimer}
            title="Stop timer"
            aria-label="Stop timer"
            className="inline-flex h-7 items-center gap-1 rounded-lg bg-rose-500/20 border border-rose-400/40 px-2 text-[11px] font-semibold text-rose-200 hover:bg-rose-500/30 transition cursor-pointer disabled:opacity-50"
          >
            <Square size={11} className="fill-current" />
            <span>Stop</span>
          </button>
        </div>
      )}

      {/* Chrome/Edge Document Picture-in-Picture Floating Window */}
      {activeTimer &&
        pipContainer &&
        createPortal(
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "10px",
              height: "100%",
              padding: "10px 14px",
              boxSizing: "border-box",
              background: "linear-gradient(135deg, #12100E 0%, #080706 100%)",
              border: "1px solid rgba(249,115,22,0.45)",
            }}
          >
            <div style={{ minWidth: 0, flex: 1 }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                  fontSize: "16px",
                  fontWeight: 700,
                  color: "#FDBA74",
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                <Timer size={14} color="#F97316" />
                <span>{formatDurationHms(elapsedSeconds)}</span>
              </div>
              <div
                style={{
                  marginTop: "3px",
                  fontSize: "11px",
                  color: "#E2E8F0",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {activeTimer.task?.title || "Active Task"}
              </div>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={stopTimer}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
                height: "30px",
                padding: "0 10px",
                borderRadius: "8px",
                border: "1px solid rgba(244,63,94,0.45)",
                background: "rgba(244,63,94,0.2)",
                color: "#FECDD3",
                fontSize: "11px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              <Square size={10} fill="currentColor" />
              <span>Stop</span>
            </button>
          </div>,
          pipContainer,
        )}
    </TimeTrackerContext.Provider>
  );
}

export function useTimeTracker() {
  return useContext(TimeTrackerContext);
}
