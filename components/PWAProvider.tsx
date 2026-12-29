"use client";

import { useEffect, useState } from "react";
import { toast } from "@/lib/toast";

const CLIENT_VERSION = process.env.NEXT_PUBLIC_APP_VERSION || "";
const VERSION_CHECK_THROTTLE_MS = 60_000;
const AUTO_UPDATE_GUARD_KEY = "reqly_auto_updated_to";

export function PWAProvider({ children }: { children: React.ReactNode }) {
  const [isOffline, setIsOffline] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);

  useEffect(() => {
    let swRegistration: ServiceWorkerRegistration | null = null;
    let isUpdating = false;
    let lastCheckAt = 0;

    async function applyUpdate(serverVersion: string) {
      if (isUpdating || !serverVersion || serverVersion === CLIENT_VERSION) return;

      // Loop guard: never reload twice for the same target version in one session.
      try {
        if (window.sessionStorage.getItem(AUTO_UPDATE_GUARD_KEY) === serverVersion) {
          return;
        }
        window.sessionStorage.setItem(AUTO_UPDATE_GUARD_KEY, serverVersion);
      } catch {
        // Proceed even if sessionStorage is unavailable.
      }

      isUpdating = true;
      toast.info("New version available — updating app...", {
        id: "pwa-update",
        duration: 4000,
      });

      try {
        if ("caches" in window) {
          const keys = await window.caches.keys();
          await Promise.all(keys.map((k) => window.caches.delete(k)));
        }
      } catch {
        // Ignore cache cleanup errors and continue reload.
      }

      try {
        await swRegistration?.update();
      } catch {
        // Ignore SW update check failures and continue reload.
      }

      window.setTimeout(() => {
        window.location.reload();
      }, 1500);
    }

    async function checkServerVersion(force = false) {
      if (
        process.env.NODE_ENV === "development" ||
        !CLIENT_VERSION ||
        isUpdating ||
        !navigator.onLine
      ) {
        return;
      }

      const now = Date.now();
      if (!force && now - lastCheckAt < VERSION_CHECK_THROTTLE_MS) {
        return;
      }
      lastCheckAt = now;

      try {
        const res = await originalFetch("/api/version", {
          method: "GET",
          cache: "no-store",
          headers: { "x-reqly-version-check": "1" },
        });
        if (!res.ok) return;
        const data = (await res.json()) as { version?: string };
        if (data?.version && data.version !== CLIENT_VERSION) {
          void applyUpdate(data.version);
        }
      } catch {
        // Ignore transient network errors.
      }
    }

    // Service Worker Registration
    const onLoad = () => {
      navigator.serviceWorker
        .register("/sw.js")
        .then((registration) => {
          swRegistration = registration;
          console.log("Service Worker registered with scope:", registration.scope);

          // Listen for waiting service worker (update available)
          registration.addEventListener("updatefound", () => {
            const newWorker = registration.installing;
            if (newWorker) {
              newWorker.addEventListener("statechange", () => {
                if (newWorker.state === "installed" && navigator.serviceWorker.controller) {
                  toast.info("New version available. Refresh to update.", {
                    id: "pwa-update",
                    duration: 10000,
                  });
                }
              });
            }
          });
        })
        .catch((error) => {
          console.error("Service Worker registration failed:", error);
        });
    };

    const onControllerChange = () => {
      window.location.reload();
    };

    if ("serviceWorker" in navigator) {
      if (document.readyState === "complete") {
        onLoad();
      } else {
        window.addEventListener("load", onLoad);
      }
      navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);
    }

    // Intercept same-origin /api/* calls to detect stale client versions without delaying requests.
    const originalFetch = window.fetch.bind(window);
    const wrappedFetch: typeof window.fetch = async (input, init) => {
      const response = await originalFetch(input, init);

      if (process.env.NODE_ENV !== "development" && CLIENT_VERSION && !isUpdating) {
        try {
          const urlStr =
            typeof input === "string"
              ? input
              : input instanceof URL
                ? input.href
                : input.url;
          const resolved = new URL(urlStr, window.location.origin);
          const isSameOriginApi =
            resolved.origin === window.location.origin &&
            resolved.pathname.startsWith("/api/") &&
            resolved.pathname !== "/api/version";

          if (isSameOriginApi) {
            const headerVersion = response.headers.get("x-app-version");
            if (headerVersion && headerVersion !== CLIENT_VERSION) {
              void applyUpdate(headerVersion);
            } else {
              void checkServerVersion(false);
            }
          }
        } catch {
          // Never interfere with app requests.
        }
      }

      return response;
    };
    window.fetch = wrappedFetch;

    // Also check when returning to the tab/installed PWA.
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void checkServerVersion(false);
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    // Offline / Online Handlers
    const handleOnline = () => {
      setIsOffline(false);
      toast.success("You're back online.", { id: "pwa-online" });
      toast.dismiss("pwa-offline");
      void checkServerVersion(true);
    };

    const handleOffline = () => {
      setIsOffline(true);
      toast.warning("You're offline. Some actions may be unavailable.", {
        id: "pwa-offline",
        duration: 0, // Keep until back online
      });
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    // Initial check
    if (!navigator.onLine) {
      handleOffline();
    } else {
      void checkServerVersion(true);
    }

    // Install Prompt Handler
    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);

      // We could store it in context, but for simplicity we'll dispatch a custom event
      // so the InstallPrompt component can react to it.
      window.dispatchEvent(new CustomEvent("pwa-install-prompt", { detail: e }));
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);

    return () => {
      window.fetch = originalFetch;
      window.removeEventListener("load", onLoad);
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
      }
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    };
  }, []);

  return <>{children}</>;
}
