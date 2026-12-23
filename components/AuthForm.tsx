
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, UserCircle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { createClient } from "@/lib/supabase/client";

import { toast } from "@/lib/toast";
import { StoryBoardLogo } from "@/components/brand/StoryBoardLogo";
import { ForgotPasswordModal } from "@/components/ForgotPasswordModal";
import { PasswordInput } from "@/components/ui/PasswordInput";

export function AuthForm() {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [isRedirecting, setIsRedirecting] = useState(false);
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const router = useRouter();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    let success = false;

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier, password }),
      });

      const rawText = await res.text();
      let data: Record<string, any> = {};
      if (rawText) {
        try {
          data = JSON.parse(rawText);
        } catch {
          throw new Error(
            res.ok
              ? "Unexpected response from server. Please try again."
              : "Server is temporarily unavailable. Please try again in a moment.",
          );
        }
      }

      if (data.action === "SUPABASE_AUTH") {
        const supabase = createClient();
        const { error: authError } = await supabase.auth.signInWithPassword({
          email: identifier,
          password,
        });

        if (authError) throw authError;

        success = true;
        setIsRedirecting(true);
        toast.success("Login successful");
        router.push("/");
        router.refresh();
        return;
      }

      if (!res.ok) {
        const errMsg = Array.isArray(data.message) ? data.message[0] : data.message;
        throw new Error(data.error || errMsg || "Failed to sign in");
      }

      const defaultRedirect =
        data.actorType === "client"
          ? "/client"
          : data.actorType === "team_user"
            ? "/team"
            : "/";

      success = true;
      setIsRedirecting(true);
      toast.success("Login successful");
      router.push(data.redirectTo || defaultRedirect);
      router.refresh();
    } catch (err: any) {
      const userMessage = err?.message || "Unable to sign in. Please check your credentials and try again.";
      setError(userMessage);
      toast.error("Unable to sign in", "Please check your credentials and try again.");
    } finally {
      if (!success) {
        setLoading(false);
      }
    }
  }

  return (
    <div className="w-full max-w-md">
      {/* Brand lockup */}
      <div className="mb-8 sm:mb-9 flex flex-col items-center text-center gap-3.5">
        <div className="inline-flex items-center gap-1.5 rounded-full border border-[#F97316]/30 bg-[#F97316]/10 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#FB923C]">
          <span className="h-1.5 w-1.5 rounded-full bg-[#F97316] shadow-[0_0_8px_#F97316]" />
          Requirements to Delivery
        </div>

        <div className="flex items-center gap-3">
          <StoryBoardLogo size="lg" variant="icon" />
          <span className="text-3xl font-bold tracking-tight text-white">
            REQ
            <span className="bg-gradient-to-r from-[#FB923C] to-[#EA580C] bg-clip-text text-transparent">
              ly
            </span>
          </span>
        </div>

        <p className="max-w-xs text-xs text-[#A8A29E]">
          Sign in to manage projects, stories, team reviews, and client approvals.
        </p>
      </div>

      <form
        onSubmit={submit}
        className="rounded-2xl border border-[#26211D] bg-[#12100E]/90 backdrop-blur-xl p-6 sm:p-8 shadow-[0_24px_70px_rgba(0,0,0,0.65)] space-y-4"
      >
        <div>
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#A8A29E] mb-1.5">
            Login ID
          </label>
          <div className="relative">
            <UserCircle
              size={15}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#A8A29E]"
            />
            <input
              type="text"
              required
              autoFocus
              disabled={loading || isRedirecting}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck="false"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="Email or Login ID"
              className="h-11 w-full rounded-xl border border-[#26211D] bg-[#080706] pl-10 pr-3.5 text-sm text-white placeholder-[#78716C] outline-none transition focus:border-[#F97316] focus:ring-1 focus:ring-[#F97316]/25 disabled:opacity-60 disabled:cursor-not-allowed"
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#A8A29E]">
              Password
            </label>
            <button
              type="button"
              onClick={() => setShowForgotPassword(true)}
              className="text-xs font-medium text-[#FB923C] hover:text-[#F97316] hover:underline transition"
            >
              Forgot password?
            </button>
          </div>
          <PasswordInput
            required
            minLength={6}
            disabled={loading || isRedirecting}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            autoComplete="current-password"
          />
        </div>

        {error && (
          <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-3 text-xs text-rose-300">
            {error}
          </div>
        )}

        <Button
          type="submit"
          variant="primary"
          size="lg"
          className="w-full mt-2"
          isLoading={loading || isRedirecting}
          disabled={loading || isRedirecting}
          rightIcon={!loading && !isRedirecting ? <ArrowRight size={15} /> : undefined}
        >
          {isRedirecting ? "Redirecting..." : loading ? "Signing in..." : "Sign in"}
        </Button>
      </form>

      <ForgotPasswordModal
        isOpen={showForgotPassword}
        onClose={() => setShowForgotPassword(false)}
        initialEmail={identifier.includes("@") ? identifier : ""}
        onSuccess={(resetEmail) => {
          setIdentifier(resetEmail);
          setPassword("");
        }}
      />
    </div>
  );
}
