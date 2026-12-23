import Link from "next/link";

export default function NotFound() {
  return (
    <div
      className="flex min-h-screen items-center justify-center bg-[#080706] p-6 text-[#F4F4F5]"
      style={{
        backgroundImage:
          "radial-gradient(circle at 15% 10%, rgba(249,115,22,0.12), transparent 35%), radial-gradient(circle at 85% 85%, rgba(249,115,22,0.06), transparent 35%)",
      }}
    >
      <div className="w-full max-w-[480px] rounded-2xl border border-zinc-800 bg-[#12100E] p-8 text-center shadow-2xl">
        <div className="mb-4 text-6xl font-extrabold leading-none tracking-tighter text-[#F97316]/30">
          404
        </div>

        <h1 className="mb-2 text-xl font-bold tracking-tight text-[#F4F4F5]">
          Page not found
        </h1>

        <p className="mb-7 text-sm leading-relaxed text-[#A1A1AA]">
          The page you&apos;re looking for doesn&apos;t exist or may have been moved.
        </p>

        <Link
          href="/"
          className="gold-3d-button inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-sm font-semibold text-white transition hover:brightness-110"
        >
          ← Back to home
        </Link>
      </div>
    </div>
  );
}
