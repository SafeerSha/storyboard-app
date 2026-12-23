"use client";

import { useEffect } from "react";
import Link from "next/link";

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[DashboardError]", error);
  }, [error]);

  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6">
      <div className="w-full max-w-[480px] rounded-2xl border border-zinc-800 bg-[#12100E] p-8 text-center shadow-2xl">
        <div className="mx-auto mb-4 flex h-13 w-13 items-center justify-center rounded-full border border-[#F97316]/30 bg-[#F97316]/15 text-2xl">
          ⚡
        </div>

        <h2 className="mb-2 text-lg font-bold tracking-tight text-[#F4F4F5]">
          Something went wrong
        </h2>

        <p className="mb-6 text-sm leading-relaxed text-[#A1A1AA]">
          This section ran into an unexpected error. You can try again or navigate back to the
          dashboard.
        </p>

        {error.digest && (
          <p className="-mt-2 mb-4 font-mono text-[11px] text-zinc-500">
            Error ID: {error.digest}
          </p>
        )}

        <div className="flex justify-center gap-2.5">
          <button
            type="button"
            onClick={() => reset()}
            className="gold-3d-button rounded-xl px-4 py-2 text-xs font-semibold text-white transition hover:brightness-110"
          >
            Try again
          </button>
          <Link
            href="/"
            className="inline-flex items-center rounded-xl border border-zinc-800 bg-zinc-900/70 px-4 py-2 text-xs font-medium text-[#D4D4D8] transition hover:bg-zinc-800 hover:text-white"
          >
            Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
