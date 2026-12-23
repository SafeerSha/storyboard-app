"use client";

import { useEffect } from "react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Log to console in all environments. In production this surfaces in your
    // log drain (Vercel / Datadog). Replace with logger.error() when you have
    // a server-side logger accessible from client boundaries, or use Sentry here.
    console.error("[GlobalError]", error);
  }, [error]);

  return (
    <div
      className="flex min-h-screen items-center justify-center bg-[#080706] p-6 text-[#F4F4F5]"
      style={{
        backgroundImage:
          "radial-gradient(circle at 15% 10%, rgba(249,115,22,0.12), transparent 35%), radial-gradient(circle at 85% 85%, rgba(249,115,22,0.06), transparent 35%)",
      }}
    >
      <div className="w-full max-w-[480px] rounded-2xl border border-zinc-800 bg-[#12100E] p-8 text-center shadow-2xl">
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full border border-[#F97316]/30 bg-[#F97316]/15 text-2xl">
          ⚡
        </div>

        <h1 className="mb-2 text-xl font-bold tracking-tight text-[#F4F4F5]">
          Something went wrong
        </h1>

        <p className="mb-7 text-sm leading-relaxed text-[#A1A1AA]">
          An unexpected error occurred. This has been logged and we&apos;ll look into it. Please try
          again.
        </p>

        {error.digest && (
          <p className="-mt-3 mb-5 font-mono text-xs text-zinc-500">
            Error ID: {error.digest}
          </p>
        )}

        <div className="flex justify-center gap-3">
          <button
            type="button"
            onClick={() => reset()}
            className="gold-3d-button rounded-xl px-5 py-2.5 text-sm font-semibold text-white transition hover:brightness-110"
          >
            Try again
          </button>
          <button
            type="button"
            onClick={() => (window.location.href = "/")}
            className="rounded-xl border border-zinc-800 bg-zinc-900/70 px-5 py-2.5 text-sm font-medium text-[#D4D4D8] transition hover:bg-zinc-800 hover:text-white"
          >
            Go home
          </button>
        </div>
      </div>
    </div>
  );
}
