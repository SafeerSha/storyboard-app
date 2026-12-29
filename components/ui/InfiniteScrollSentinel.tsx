"use client";

import React, { useEffect, useRef } from "react";

export const INFINITE_PAGE_SIZE = 30;

export function InfiniteScrollSentinel({
  onIntersect,
  label,
}: {
  onIntersect: () => void;
  label?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const cbRef = useRef(onIntersect);
  cbRef.current = onIntersect;

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          cbRef.current();
        }
      },
      { root: null, rootMargin: "220px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      aria-hidden="true"
      className="flex items-center justify-center py-3 text-[11px] text-zinc-500"
    >
      <span className="h-3.5 w-3.5 rounded-full border border-zinc-600 border-t-[#F97316] animate-spin mr-2" />
      <span>{label || "Loading more..."}</span>
    </div>
  );
}
