"use client";

import { useEffect, useState, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { Bell, BellRing, Check, ExternalLink, X } from "lucide-react";
import { InAppNotification } from "@/lib/types/remuneration";
import { getRealtimeSocket } from "@/lib/realtime";
import { toast } from "@/lib/toast";
import {
  getCurrentPushSubscription,
  isWebPushSupported,
  subscribeToWebPush,
  unsubscribeFromWebPush,
} from "@/lib/web-push";

export function NotificationCenter() {
  const [notifications, setNotifications] = useState<InAppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isOpen, setIsOpen] = useState(false);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [drawerFilter, setDrawerFilter] = useState<"all" | "unread">("all");
  const [loading, setLoading] = useState(false);
  const [pushSupported, setPushSupported] = useState(false);
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [showPushPrompt, setShowPushPrompt] = useState(false);
  const [pushPromptClosing, setPushPromptClosing] = useState(false);
  const promptDismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const promptUnmountTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const promptReappearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const PUSH_PROMPT_VISIBLE_MS = 5 * 60 * 1000;
  const PUSH_PROMPT_REMIND_MS = 30 * 60 * 1000;
  const PUSH_PROMPT_STORAGE_KEY = "reqly:push-prompt-next-at";

  const showPromptWithAutoHide = useCallback(
    (hideFn: (scheduleReminder: boolean) => void) => {
      if (promptDismissTimerRef.current) clearTimeout(promptDismissTimerRef.current);
      if (promptUnmountTimerRef.current) clearTimeout(promptUnmountTimerRef.current);
      setPushPromptClosing(false);
      setShowPushPrompt(true);
      promptDismissTimerRef.current = setTimeout(() => {
        hideFn(true);
      }, PUSH_PROMPT_VISIBLE_MS);
    },
    []
  );

  const dismissPushPrompt = useCallback(
    (scheduleReminder = true) => {
      if (promptDismissTimerRef.current) {
        clearTimeout(promptDismissTimerRef.current);
        promptDismissTimerRef.current = null;
      }
      if (promptReappearTimerRef.current) {
        clearTimeout(promptReappearTimerRef.current);
        promptReappearTimerRef.current = null;
      }
      if (scheduleReminder) {
        const nextAt = Date.now() + PUSH_PROMPT_REMIND_MS;
        try {
          window.sessionStorage.setItem(PUSH_PROMPT_STORAGE_KEY, String(nextAt));
        } catch {
          // Ignore storage errors
        }
        // Re-appear in 30 minutes if still not enabled
        promptReappearTimerRef.current = setTimeout(() => {
          getCurrentPushSubscription()
            .then((sub) => {
              if (!sub && Notification.permission !== "denied") {
                showPromptWithAutoHide(dismissPushPrompt);
              }
            })
            .catch(() => {});
        }, PUSH_PROMPT_REMIND_MS);
      } else {
        try {
          window.sessionStorage.removeItem(PUSH_PROMPT_STORAGE_KEY);
        } catch {
          // Ignore storage errors
        }
      }
      setPushPromptClosing(true);
      if (promptUnmountTimerRef.current) {
        clearTimeout(promptUnmountTimerRef.current);
      }
      promptUnmountTimerRef.current = setTimeout(() => {
        setShowPushPrompt(false);
        setPushPromptClosing(false);
      }, 280);
    },
    [showPromptWithAutoHide]
  );
  const [panelPos, setPanelPos] = useState<{
    top: number;
    right: number;
    btnTop: number;
    btnLeft: number;
    btnWidth: number;
    btnHeight: number;
  } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const portalButtonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const updatePanelPosition = useCallback(() => {
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    setPanelPos({
      top: rect.bottom + 8,
      right: Math.max(16, window.innerWidth - rect.right),
      btnTop: rect.top,
      btnLeft: rect.left,
      btnWidth: rect.width,
      btnHeight: rect.height,
    });
  }, []);

  const fetchNotifications = async () => {
    try {
      const res = await fetch("/api/notifications", {
        headers: { "x-skip-loader": "1" },
      });
      if (res.ok) {
        const data = await res.json();
        setNotifications(data.notifications || []);
        setUnreadCount(data.unreadCount || 0);
      }
    } catch {
      // Ignore polling errors
    }
  };

  useEffect(() => {
    fetchNotifications();
    if (isWebPushSupported()) {
      setPushSupported(true);
      getCurrentPushSubscription()
        .then((sub) => {
          const hasSub = Boolean(sub);
          setPushSubscribed(hasSub);
          if (hasSub || Notification.permission === "denied") return;

          let nextAt = 0;
          try {
            const raw = window.sessionStorage.getItem(PUSH_PROMPT_STORAGE_KEY);
            nextAt = raw ? Number(raw) : 0;
          } catch {
            nextAt = 0;
          }

          const remainingMs = nextAt - Date.now();
          if (Number.isFinite(remainingMs) && remainingMs > 0) {
            // Still inside the 30-min cooldown window; schedule next reminder
            if (promptReappearTimerRef.current) {
              clearTimeout(promptReappearTimerRef.current);
            }
            promptReappearTimerRef.current = setTimeout(() => {
              getCurrentPushSubscription()
                .then((latestSub) => {
                  if (!latestSub && Notification.permission !== "denied") {
                    showPromptWithAutoHide(dismissPushPrompt);
                  }
                })
                .catch(() => {});
            }, remainingMs);
            return;
          }

          // Pop out immediately on login / after 30-min interval
          updatePanelPosition();
          showPromptWithAutoHide(dismissPushPrompt);
        })
        .catch(() => {});
    }

    const socket = getRealtimeSocket();
    const handleNewNotification = (payload: {
      notification?: InAppNotification;
      unreadCount?: number;
    }) => {
      const incoming = payload?.notification;
      if (!incoming?.id) return;
      setNotifications((prev) => {
        if (prev.some((n) => n.id === incoming.id)) return prev;
        return [incoming, ...prev].slice(0, 50);
      });
      if (typeof payload.unreadCount === "number") {
        setUnreadCount(payload.unreadCount);
      } else {
        setUnreadCount((c) => c + 1);
      }
      toast.info(incoming.title || "New notification", incoming.message || undefined);
    };
    socket.on("notification:new", handleNewNotification);

    const interval = setInterval(() => {
      if (document.visibilityState === "visible" && !socket.connected) {
        fetchNotifications();
      }
    }, 60_000);
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        fetchNotifications();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      socket.off("notification:new", handleNewNotification);
      clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibility);
      if (promptDismissTimerRef.current) clearTimeout(promptDismissTimerRef.current);
      if (promptUnmountTimerRef.current) clearTimeout(promptUnmountTimerRef.current);
      if (promptReappearTimerRef.current) clearTimeout(promptReappearTimerRef.current);
    };
  }, [dismissPushPrompt, showPromptWithAutoHide]);

  // Handle outside click, Escape key, and viewport resize/scroll while open
  useEffect(() => {
    if (!isOpen) return;
    updatePanelPosition();

    function handleClickOutside(e: MouseEvent) {
      const target = e.target as Node;
      if (
        panelRef.current &&
        !panelRef.current.contains(target) &&
        buttonRef.current &&
        !buttonRef.current.contains(target) &&
        portalButtonRef.current &&
        !portalButtonRef.current.contains(target)
      ) {
        setIsOpen(false);
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setIsOpen(false);
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", updatePanelPosition);
    window.addEventListener("scroll", updatePanelPosition, true);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", updatePanelPosition);
      window.removeEventListener("scroll", updatePanelPosition, true);
    };
  }, [isOpen, updatePanelPosition]);

  const markAllAsRead = async () => {
    setLoading(true);
    try {
      await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markAllRead: true }),
      });
      setUnreadCount(0);
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    } finally {
      setLoading(false);
    }
  };

  const markAsRead = async (id: string) => {
    try {
      await fetch("/api/notifications", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-skip-loader": "1",
        },
        body: JSON.stringify({ notificationId: id }),
      });
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch {
      // Ignore
    }
  };

  const formatTimeAgo = (dateStr: string) => {
    const diff = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000);
    if (diff < 60) return "just now";
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    return `${Math.floor(diff / 86400)}d ago`;
  };

  useEffect(() => {
    if (!showPushPrompt) return;
    updatePanelPosition();
    window.addEventListener("resize", updatePanelPosition);
    window.addEventListener("scroll", updatePanelPosition, true);
    return () => {
      window.removeEventListener("resize", updatePanelPosition);
      window.removeEventListener("scroll", updatePanelPosition, true);
    };
  }, [showPushPrompt, updatePanelPosition]);

  // Close drawer on Escape key
  useEffect(() => {
    if (!isDrawerOpen) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setIsDrawerOpen(false);
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isDrawerOpen]);

  const filteredNotifications =
    drawerFilter === "unread"
      ? notifications.filter((n) => !n.is_read)
      : notifications;

  return (
    <div className="relative">
      {/* Pop-out push enable card rendered in portal to the LEFT of the bell icon */}
      {showPushPrompt &&
        !isOpen &&
        !pushSubscribed &&
        typeof document !== "undefined" &&
        panelPos &&
        createPortal(
          <div
            role="dialog"
            aria-label="Enable browser push notifications"
            style={{
              position: "fixed",
              top: `${panelPos.btnTop + panelPos.btnHeight / 2}px`,
              right: `${Math.max(16, window.innerWidth - panelPos.btnLeft + 10)}px`,
              transformOrigin: "right center",
              zIndex: 55,
            }}
            className={`hidden sm:flex items-center gap-2.5 -translate-y-1/2 w-[285px] rounded-xl border border-[#F97316]/45 bg-[#12100E] px-3 py-2.5 shadow-[0_18px_44px_rgba(0,0,0,0.85)] transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
              pushPromptClosing
                ? "opacity-0 scale-50 translate-x-6 pointer-events-none"
                : "opacity-100 scale-100 translate-x-0"
            }`}
          >
            <div className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-[#F97316]/15 border border-[#F97316]/30 text-[#FB923C]">
              <BellRing size={14} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold text-zinc-100 leading-tight">
                Enable push alerts
              </p>
              <p className="text-[10px] text-zinc-400 leading-tight truncate mt-0.5">
                Get task &amp; review updates instantly
              </p>
            </div>
            <button
              type="button"
              disabled={pushBusy}
              onClick={async () => {
                setPushBusy(true);
                try {
                  const res = await subscribeToWebPush();
                  if (res.ok) {
                    setPushSubscribed(true);
                    setShowPushPrompt(false);
                    dismissPushPrompt(false);
                    toast.success("Browser push alerts enabled");
                  } else {
                    toast.error(res.reason);
                  }
                } catch (err) {
                  toast.error(
                    err instanceof Error ? err.message : "Failed to enable push alerts"
                  );
                } finally {
                  setPushBusy(false);
                }
              }}
              className="shrink-0 rounded-lg bg-[#F97316] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#EA580C] transition cursor-pointer disabled:opacity-60"
            >
              {pushBusy ? "..." : "Enable"}
            </button>
            <button
              type="button"
              aria-label="Dismiss notification prompt"
              onClick={() => dismissPushPrompt(true)}
              className="shrink-0 rounded-md p-1 text-zinc-400 hover:bg-white/10 hover:text-zinc-100 transition cursor-pointer"
            >
              <X size={13} />
            </button>
          </div>,
          document.body
        )}

      <button
        ref={buttonRef}
        type="button"
        onClick={() => {
          const nextOpen = !isOpen;
          if (nextOpen) {
            if (showPushPrompt) dismissPushPrompt(true);
            updatePanelPosition();
            fetchNotifications();
          }
          setIsOpen(nextOpen);
        }}
        className="relative grid h-9 w-9 place-items-center rounded-lg border border-[rgba(15,23,42,0.12)] bg-white/70 text-[#334155] hover:bg-[#F1F5F9]/20 hover:text-[#0F172A] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]"
        aria-label="View notifications"
        aria-expanded={isOpen}
      >
        <Bell size={17} />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#F97316] px-1 text-[10px] font-bold text-white shadow-sm ring-2 ring-white animate-in zoom-in-50">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {isOpen &&
        typeof document !== "undefined" &&
        panelPos &&
        createPortal(
          <>
            <div
              className="fixed inset-0 z-[60] bg-black/40 backdrop-blur-sm animate-in fade-in duration-150"
              onClick={() => setIsOpen(false)}
              aria-hidden="true"
            />
            <button
              ref={portalButtonRef}
              type="button"
              onClick={() => setIsOpen(false)}
              style={{
                top: panelPos.btnTop,
                left: panelPos.btnLeft,
                width: panelPos.btnWidth,
                height: panelPos.btnHeight,
              }}
              className="fixed z-[61] grid place-items-center rounded-lg border border-[rgba(15,23,42,0.12)] bg-white/70 text-[#334155] hover:bg-[#F1F5F9]/20 hover:text-[#0F172A] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]"
              aria-label="Close notifications"
              aria-expanded={true}
            >
              <Bell size={17} />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#F97316] px-1 text-[10px] font-bold text-white shadow-sm ring-2 ring-white">
                  {unreadCount > 9 ? "9+" : unreadCount}
                </span>
              )}
            </button>
            <div
              ref={panelRef}
              style={{ top: panelPos.top, right: panelPos.right }}
              className="fixed w-[calc(100vw-2rem)] max-w-[360px] sm:w-96 sm:max-w-none rounded-xl border border-[rgba(15,23,42,0.12)] bg-white/95 backdrop-blur-xl shadow-2xl z-[61] overflow-hidden animate-in fade-in-50 zoom-in-95"
            >
              <div className="flex items-center justify-between border-b border-[rgba(15,23,42,0.08)] px-4 py-3 bg-[#F8F9FB]/70">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-[#0F172A]">Notifications</span>
                  {unreadCount > 0 && (
                    <span className="rounded-full bg-[rgba(249,115,22,0.14)] px-2 py-0.5 text-[11px] font-bold text-[#C2410C]">
                      {unreadCount} new
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={markAllAsRead}
                      disabled={loading}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#C2410C] hover:text-[#5f4921] transition-colors"
                    >
                      <Check size={13} />
                      <span>Mark all read</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setIsOpen(false);
                      setIsDrawerOpen(true);
                      fetchNotifications();
                    }}
                    className="text-xs font-medium text-[#C2410C] hover:underline transition-colors"
                  >
                    View all
                  </button>
                </div>
              </div>

              {pushSupported && (
                <div className="flex items-center justify-between gap-2 border-b border-[rgba(15,23,42,0.08)] px-4 py-2 bg-[#F8F9FB]/40 text-xs">
                  <div className="flex items-center gap-2 min-w-0 text-[#334155]">
                    <BellRing
                      size={13}
                      className={pushSubscribed ? "text-[#F97316] shrink-0" : "text-[#64748B] shrink-0"}
                    />
                    <span className="truncate">
                      {pushSubscribed ? "Browser push alerts on" : "Enable browser push alerts"}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={pushBusy}
                    onClick={async () => {
                      setPushBusy(true);
                      try {
                        if (pushSubscribed) {
                          await unsubscribeFromWebPush();
                          setPushSubscribed(false);
                          toast.info("Push alerts disabled on this browser");
                        } else {
                          const res = await subscribeToWebPush();
                          if (res.ok) {
                            setPushSubscribed(true);
                            toast.success("Browser push alerts enabled");
                          } else {
                            toast.error(res.reason);
                          }
                        }
                      } finally {
                        setPushBusy(false);
                      }
                    }}
                    className={`shrink-0 rounded-md px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer disabled:opacity-60 ${
                      pushSubscribed
                        ? "border border-[rgba(15,23,42,0.14)] text-[#334155] hover:bg-black/5"
                        : "bg-[#F97316] text-white hover:bg-[#EA580C]"
                    }`}
                  >
                    {pushBusy ? "..." : pushSubscribed ? "Disable" : "Enable"}
                  </button>
                </div>
              )}

              <div className="max-h-80 overflow-y-auto divide-y divide-[rgba(15,23,42,0.06)]">
                {notifications.length === 0 ? (
                  <div className="py-8 text-center text-xs text-[#64748B]">
                    No notifications yet
                  </div>
                ) : (
                  notifications.map((n) => (
                    <div
                      key={n.id}
                      className={`p-3.5 transition-colors hover:bg-[rgba(249,115,22,0.03)] ${
                        !n.is_read ? "bg-[rgba(249,115,22,0.04)]" : ""
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-semibold text-[#0F172A]">
                              {n.title}
                            </span>
                            {!n.is_read && (
                              <span className="h-1.5 w-1.5 rounded-full bg-[#F97316]" />
                            )}
                          </div>
                          <p className="mt-0.5 text-xs text-[#334155] leading-relaxed">
                            {n.message}
                          </p>
                          <div className="mt-2 flex items-center justify-between text-[11px] text-[#64748B]">
                            <span>{formatTimeAgo(n.created_at)}</span>
                            {n.link_url && (
                              <Link
                                href={n.link_url}
                                onClick={() => {
                                  markAsRead(n.id);
                                  setIsOpen(false);
                                }}
                                className="inline-flex items-center gap-1 font-medium text-[#C2410C] hover:underline"
                              >
                                <span>View</span>
                                <ExternalLink size={11} />
                              </Link>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </>,
          document.body
        )}

      {isDrawerOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <>
            <div
              className="fixed inset-0 z-[60] bg-black/40 backdrop-blur-sm animate-in fade-in duration-150"
              onClick={() => setIsDrawerOpen(false)}
              aria-hidden="true"
            />
            <div
              role="dialog"
              aria-modal="true"
              aria-label="All notifications"
              className="fixed inset-y-0 right-0 z-[61] flex w-full max-w-md flex-col border-l border-[rgba(15,23,42,0.12)] bg-white/95 backdrop-blur-xl shadow-2xl animate-in slide-in-from-right duration-200"
            >
              <div className="flex items-center justify-between border-b border-[rgba(15,23,42,0.08)] px-5 py-4 bg-[#F8F9FB]/70">
                <div className="flex items-center gap-2">
                  <span className="text-base font-semibold text-[#0F172A]">
                    Notifications
                  </span>
                  {unreadCount > 0 && (
                    <span className="rounded-full bg-[rgba(249,115,22,0.14)] px-2 py-0.5 text-[11px] font-bold text-[#C2410C]">
                      {unreadCount} new
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={markAllAsRead}
                      disabled={loading}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#C2410C] hover:text-[#5f4921] transition-colors"
                    >
                      <Check size={13} />
                      <span>Mark all read</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsDrawerOpen(false)}
                    className="grid h-8 w-8 place-items-center rounded-lg text-[#64748B] hover:bg-[rgba(15,23,42,0.08)] hover:text-[#0F172A] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]"
                    aria-label="Close notifications panel"
                  >
                    <X size={17} />
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-1.5 border-b border-[rgba(15,23,42,0.08)] px-5 py-2.5">
                <button
                  type="button"
                  onClick={() => setDrawerFilter("all")}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    drawerFilter === "all"
                      ? "bg-[rgba(249,115,22,0.14)] text-[#C2410C]"
                      : "text-[#64748B] hover:text-[#0F172A]"
                  }`}
                >
                  All ({notifications.length})
                </button>
                <button
                  type="button"
                  onClick={() => setDrawerFilter("unread")}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    drawerFilter === "unread"
                      ? "bg-[rgba(249,115,22,0.14)] text-[#C2410C]"
                      : "text-[#64748B] hover:text-[#0F172A]"
                  }`}
                >
                  Unread ({unreadCount})
                </button>
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-[rgba(15,23,42,0.06)]">
                {filteredNotifications.length === 0 ? (
                  <div className="py-16 text-center text-xs text-[#64748B]">
                    {drawerFilter === "unread"
                      ? "No unread notifications"
                      : "No notifications yet"}
                  </div>
                ) : (
                  filteredNotifications.map((n) => (
                    <div
                      key={n.id}
                      className={`p-4 transition-colors hover:bg-[rgba(249,115,22,0.03)] ${
                        !n.is_read ? "bg-[rgba(249,115,22,0.04)]" : ""
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-semibold text-[#0F172A]">
                              {n.title}
                            </span>
                            {!n.is_read && (
                              <span className="h-1.5 w-1.5 rounded-full bg-[#F97316]" />
                            )}
                          </div>
                          <p className="mt-1 text-xs text-[#334155] leading-relaxed">
                            {n.message}
                          </p>
                          <div className="mt-2.5 flex items-center justify-between text-[11px] text-[#64748B]">
                            <span>{formatTimeAgo(n.created_at)}</span>
                            <div className="flex items-center gap-3">
                              {!n.is_read && (
                                <button
                                  type="button"
                                  onClick={() => markAsRead(n.id)}
                                  className="inline-flex items-center gap-1 font-medium text-[#64748B] hover:text-[#0F172A] transition-colors"
                                >
                                  <Check size={11} />
                                  <span>Mark read</span>
                                </button>
                              )}
                              {n.link_url && (
                                <Link
                                  href={n.link_url}
                                  onClick={() => {
                                    markAsRead(n.id);
                                    setIsDrawerOpen(false);
                                  }}
                                  className="inline-flex items-center gap-1 font-medium text-[#C2410C] hover:underline"
                                >
                                  <span>View</span>
                                  <ExternalLink size={11} />
                                </Link>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </>,
          document.body
        )}
    </div>
  );
}
