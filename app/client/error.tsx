"use client";

import { useEffect } from "react";

export default function ClientPortalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[ClientPortalError]", error);
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#080706] p-6 text-[#F4F4F5]">
      <div className="w-full max-w-[440px] rounded-2xl border border-zinc-800 bg-[#12100E] p-8 text-center shadow-2xl">
        <div className="mx-auto mb-4 flex h-13 w-13 items-center justify-center rounded-full border border-[#F97316]/30 bg-[#F97316]/15 text-2xl">
          ⚡
        </div>

        <h1 className="mb-2 text-lg font-bold tracking-tight text-[#F4F4F5]">
          Something went wrong
        </h1>

        <p className="mb-6 text-sm leading-relaxed text-[#A1A1AA]">
          An unexpected error occurred. Please try reloading the page. If this keeps happening,
          contact your project owner.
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
            className="gold-3d-button rounded-xl px-5 py-2.5 text-sm font-semibold text-white transition hover:brightness-110"
          >
            Try again
          </button>
          <button
            type="button"
            onClick={() => (window.location.href = "/client")}
            className="rounded-xl border border-zinc-800 bg-zinc-900/70 px-4 py-2.5 text-sm font-medium text-[#D4D4D8] transition hover:bg-zinc-800 hover:text-white"
          >
            Client home
          </button>
        </div>
      </div>
    </div>
  );
}
