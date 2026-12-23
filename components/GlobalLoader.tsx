"use client";

import React, { createContext, useContext, useEffect, useState, useRef, Suspense } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";

interface LoadingContextType {
  isLoading: boolean;
  startLoading: () => void;
  stopLoading: () => void;
}

const LoadingContext = createContext<LoadingContextType>({
  isLoading: false,
  startLoading: () => {},
  stopLoading: () => {},
});

export const useGlobalLoading = () => useContext(LoadingContext);

function RouteChangeTracker({ onRouteFinished }: { onRouteFinished: () => void }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  useEffect(() => {
    onRouteFinished();
  }, [pathname, searchParams, onRouteFinished]);

  return null;
}

export function GlobalLoader() {
  const [activeRequests, setActiveRequests] = useState(0);
  const [manualLoading, setManualLoading] = useState(0);
  const [isNavigating, setIsNavigating] = useState(false);
  
  const [visible, setVisible] = useState(false);
  const [progress, setProgress] = useState(0);
  
  const trickleInterval = useRef<NodeJS.Timeout | null>(null);
  const safetyTimeout = useRef<NodeJS.Timeout | null>(null);
  const showDelayTimeout = useRef<NodeJS.Timeout | null>(null);

  const isLoading = manualLoading > 0 || isNavigating;

  // Intercept window.fetch to automatically catch all client requests (ignoring bot/copilot chats)
  useEffect(() => {
    if (typeof window === "undefined") return;

    const originalFetch = window.fetch;
    window.fetch = async (...args) => {
      let url = "";
      if (typeof args[0] === "string") {
        url = args[0];
      } else if (args[0] instanceof URL) {
        url = args[0].href;
      } else if (args[0] && typeof (args[0] as Request).url === "string") {
        url = (args[0] as Request).url;
      }

      const headers = args[1]?.headers;
      const skipHeader =
        (headers && typeof (headers as any)["x-skip-loader"] !== "undefined") ||
        (headers instanceof Headers && headers.get("x-skip-loader")) ||
        (args[0] instanceof Request && args[0].headers.get("x-skip-loader"));

      const isBotRequest =
        url.includes("/api/bot") ||
        url.includes("/api/copilot") ||
        url.includes("/api/notifications") ||
        Boolean(skipHeader);

      // Do NOT trigger global loader for Copilot / Bot conversations
      if (isBotRequest) {
        return originalFetch(...args);
      }

      setActiveRequests(prev => prev + 1);
      try {
        return await originalFetch(...args);
      } finally {
        setActiveRequests(prev => Math.max(0, prev - 1));
      }
    };

    return () => {
      window.fetch = originalFetch;
    };
  }, []);

  // Listen for clicks on internal navigation links
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      const target = (e.target as HTMLElement).closest("a");
      if (!target || !target.href) return;
      
      // Ignore new tabs, external links, hashes or modified clicks
      if (
        target.target === "_blank" ||
        e.ctrlKey ||
        e.metaKey ||
        e.shiftKey ||
        e.altKey ||
        target.getAttribute("download") !== null
      ) {
        return;
      }

      try {
        const url = new URL(target.href, window.location.href);
        const isSameOrigin = url.origin === window.location.origin;
        const isSamePathAndQuery = url.pathname === window.location.pathname && url.search === window.location.search;

        if (isSameOrigin && !isSamePathAndQuery && !url.hash.startsWith("#")) {
          setIsNavigating(true);
        }
      } catch {
        // Ignore invalid URLs
      }
    };

    document.addEventListener("click", handleClick);
    return () => document.removeEventListener("click", handleClick);
  }, []);

  const handleRouteFinished = React.useCallback(() => {
    setIsNavigating(false);
  }, []);

  // Animate progress bar based on isLoading (debounced 300ms so fast calls never flash)
  useEffect(() => {
    if (isLoading) {
      if (showDelayTimeout.current) clearTimeout(showDelayTimeout.current);
      showDelayTimeout.current = setTimeout(() => {
        setVisible(true);
        setProgress(prev => (prev === 0 ? 20 : prev));

        if (trickleInterval.current) clearInterval(trickleInterval.current);
        trickleInterval.current = setInterval(() => {
          setProgress(prev => {
            if (prev < 60) return prev + Math.random() * 15;
            if (prev < 85) return prev + Math.random() * 5;
            if (prev < 95) return prev + 0.5;
            return prev;
          });
        }, 250);
      }, 300);

      // Safety timer to clear stuck loaders after 12 seconds
      if (safetyTimeout.current) clearTimeout(safetyTimeout.current);
      safetyTimeout.current = setTimeout(() => {
        setActiveRequests(0);
        setManualLoading(0);
        setIsNavigating(false);
      }, 12000);
    } else {
      if (showDelayTimeout.current) clearTimeout(showDelayTimeout.current);
      if (trickleInterval.current) clearInterval(trickleInterval.current);
      if (safetyTimeout.current) clearTimeout(safetyTimeout.current);

      if (visible) {
        setProgress(100);
        const timer = setTimeout(() => {
          setVisible(false);
          setProgress(0);
        }, 250);

        return () => clearTimeout(timer);
      }
      setProgress(0);
    }

    return () => {
      if (showDelayTimeout.current) clearTimeout(showDelayTimeout.current);
      if (trickleInterval.current) clearInterval(trickleInterval.current);
      if (safetyTimeout.current) clearTimeout(safetyTimeout.current);
    };
  }, [isLoading, visible]);

  const startLoading = () => setManualLoading(prev => prev + 1);
  const stopLoading = () => setManualLoading(prev => Math.max(0, prev - 1));

  return (
    <LoadingContext.Provider value={{ isLoading, startLoading, stopLoading }}>
      <Suspense fallback={null}>
        <RouteChangeTracker onRouteFinished={handleRouteFinished} />
      </Suspense>

      {/* Top Slim Progress Bar (2px, no floating pill) */}
      <div
        className="fixed top-0 left-0 right-0 z-[9999] h-[2px] pointer-events-none transition-opacity duration-300"
        style={{ opacity: visible ? 1 : 0 }}
      >
        <div
          className="h-full bg-gradient-to-r from-[#F97316] via-[#F97316] to-[#FB923C] shadow-[0_0_8px_rgba(249,115,22,0.45)] transition-all duration-200 ease-out"
          style={{ width: `${progress}%` }}
        />
      </div>
    </LoadingContext.Provider>
  );
}
