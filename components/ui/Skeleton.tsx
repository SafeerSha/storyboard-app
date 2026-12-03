import React from "react";

export function Skeleton({ className = "", ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={`animate-pulse rounded-md bg-gradient-to-r from-[#CCA038]/15 via-[#E8C97E]/30 to-[#CCA038]/15 border border-[#CCA038]/20 ${className}`}
      {...props}
    />
  );
}

export function ProjectCardSkeleton() {
  return (
    <div className="rounded-xl border border-zinc-800 bg-[#141417] p-5 shadow-[0_12px_32px_rgba(0,0,0,0.45)]">
      <div className="flex items-start justify-between gap-4">
        <div className="flex-1 space-y-2.5">
          <div className="flex items-center gap-2">
            <Skeleton className="h-5 w-36 rounded-md" />
            <Skeleton className="h-4 w-14 rounded-full" />
          </div>
          <Skeleton className="h-4 w-3/4 rounded-md" />
          <div className="pt-2 flex items-center gap-3">
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-3 w-20" />
          </div>
        </div>
        <Skeleton className="h-8 w-8 rounded-lg" />
      </div>
      <div className="mt-4 pt-3 border-t border-zinc-800/80 flex items-center justify-between">
        <Skeleton className="h-3 w-28" />
        <Skeleton className="h-3 w-12" />
      </div>
    </div>
  );
}

export function StoryRowSkeleton() {
  return (
    <div className="rounded-xl border border-zinc-800 bg-[#141417] p-4 shadow-[0_12px_32px_rgba(0,0,0,0.45)] space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 space-y-2">
          <div className="flex items-center gap-2">
            <Skeleton className="h-3 w-12" />
            <Skeleton className="h-3 w-16" />
          </div>
          <Skeleton className="h-4.5 w-2/3" />
          <Skeleton className="h-3.5 w-5/6" />
        </div>
        <Skeleton className="h-5 w-20 rounded-full" />
      </div>
    </div>
  );
}

export function TableRowSkeleton({ cols = 5 }: { cols?: number }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-zinc-800/80 py-3.5 px-4">
      {Array.from({ length: cols }).map((_, i) => (
        <Skeleton
          key={i}
          className={`h-4 ${i === 0 ? "w-40" : i === 1 ? "w-28" : "w-20"}`}
        />
      ))}
    </div>
  );
}
