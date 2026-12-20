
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
      <div className="mb-8 sm:mb-10 flex flex-col items-center text-center gap-3">
        <StoryBoardLogo size="lg" variant="icon" />

        <div className="flex flex-col items-center gap-1.5">
          <span
            style={{
              fontSize: "24px",
              fontWeight: 700,
              letterSpacing: "-0.04em",
              lineHeight: 1,
              color: "#F4F4F5",
            }}
          >
            REQ<span style={{ color: "#CCA038" }}>ly</span>
          </span>

          {/* Thin gold divider */}
          <span
            style={{
              display: "block",
              width: "28px",
              height: "1px",
              background:
                "linear-gradient(90deg, transparent, rgba(204,160,56,0.5), transparent)",
            }}
          />

          <span
            style={{
              fontSize: "10px",
              fontWeight: 700,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              color: "#A1A1AA",
            }}
          >
            From <span style={{ color: "#CCA038" }}>requirements</span> to <span style={{ color: "#CCA038" }}>delivery</span>
          </span>
        </div>
      </div>

      <form
        onSubmit={submit}
        className="rounded-2xl border border-[rgba(15,23,42,0.08)] bg-white/90 backdrop-blur-[20px] p-6 sm:p-8 shadow-[0_20px_60px_rgba(15,23,42,0.08)] space-y-4"
      >
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-[#64748B] mb-1.5">
            Login ID
          </label>
          <div className="relative">
            <UserCircle
              size={15}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#64748B]"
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
              placeholder="Login Id"
              className="h-10 w-full rounded-xl border border-[rgba(15,23,42,0.11)] bg-white/85 pl-10 pr-3.5 text-sm text-[#0F172A] placeholder-[#64748B] outline-none transition focus:border-[#CCA038] focus:ring-1 focus:ring-[rgba(204,160,56,0.14)] disabled:opacity-60 disabled:cursor-not-allowed"
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#64748B]">
              Password
            </label>
            <button
              type="button"
              onClick={() => setShowForgotPassword(true)}
              className="text-xs font-medium text-[#CCA038] hover:underline transition"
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
          <div className="rounded-xl bg-rose-50/80 border border-rose-200/80 p-3 text-xs text-[#E11D48]">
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
