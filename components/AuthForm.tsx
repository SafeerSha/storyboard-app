"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, AtSign, Mail, ShieldCheck, UserCircle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { createClient } from "@/lib/supabase/client";
import { toast } from "@/lib/toast";
import { StoryBoardLogo } from "@/components/brand/StoryBoardLogo";
import { ForgotPasswordModal } from "@/components/ForgotPasswordModal";
import { PasswordInput } from "@/components/ui/PasswordInput";

type AuthMode = "login" | "signup" | "verify_otp";

export function AuthForm() {
  const [mode, setMode] = useState<AuthMode>("login");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");

  // Signup state
  const [signupName, setSignupName] = useState("");
  const [signupEmail, setSignupEmail] = useState("");
  const [signupReqlyId, setSignupReqlyId] = useState("");
  const [signupPassword, setSignupPassword] = useState("");
  const [otp, setOtp] = useState("");

  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [isRedirecting, setIsRedirecting] = useState(false);
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const router = useRouter();

  function switchMode(next: AuthMode) {
    setMode(next);
    setError("");
  }

  async function submitLogin(e: React.FormEvent) {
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
      const userMessage =
        err?.message || "Unable to sign in. Please check your credentials and try again.";
      setError(userMessage);
      toast.error("Unable to sign in", "Please check your credentials and try again.");
    } finally {
      if (!success) {
        setLoading(false);
      }
    }
  }

  async function submitSignup(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const payload: {
        name: string;
        email: string;
        password: string;
        reqlyId?: string;
      } = {
        name: signupName.trim(),
        email: signupEmail.trim().toLowerCase(),
        password: signupPassword,
      };
      if (signupReqlyId.trim()) {
        payload.reqlyId = signupReqlyId.trim().replace(/^@+/, "");
      }

      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const errMsg = Array.isArray(data.message) ? data.message[0] : data.message;
        throw new Error(data.error || errMsg || "Unable to create account");
      }

      setOtp("");
      setMode("verify_otp");
      toast.success("Verification code sent", "Check your inbox (or spam folder) for the 6-digit code.");
    } catch (err: any) {
      setError(err?.message || "Unable to create account. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function submitVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    let success = false;
    try {
      const res = await fetch("/api/auth/register/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: signupEmail.trim().toLowerCase(),
          otp: otp.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const errMsg = Array.isArray(data.message) ? data.message[0] : data.message;
        throw new Error(data.error || errMsg || "Invalid or expired verification code");
      }

      success = true;
      setIsRedirecting(true);
      toast.success("Account verified", "Welcome to REQly!");
      router.push("/organizations");
      router.refresh();
    } catch (err: any) {
      setError(err?.message || "Invalid or expired verification code.");
    } finally {
      if (!success) {
        setLoading(false);
      }
    }
  }

  async function resendOtp() {
    setLoading(true);
    setError("");
    try {
      const payload: { name: string; email: string; password: string; reqlyId?: string } = {
        name: signupName.trim(),
        email: signupEmail.trim().toLowerCase(),
        password: signupPassword,
      };
      if (signupReqlyId.trim()) payload.reqlyId = signupReqlyId.trim().replace(/^@+/, "");

      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const errMsg = Array.isArray(data.message) ? data.message[0] : data.message;
        throw new Error(data.error || errMsg || "Unable to resend code");
      }
      toast.success("New verification code sent", "Check your inbox or spam folder.");
    } catch (err: any) {
      setError(err?.message || "Unable to resend code.");
    } finally {
      setLoading(false);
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
          {mode === "verify_otp"
            ? "Enter the 6-digit verification code sent to your email."
            : "From first requirement to final delivery — plan, review, and ship together."}
        </p>
      </div>

      <div className="rounded-2xl border border-[#26211D] bg-[#12100E]/90 backdrop-blur-xl p-6 sm:p-8 shadow-[0_24px_70px_rgba(0,0,0,0.65)] space-y-5">
        {/* Mode Switch */}
        {mode !== "verify_otp" && (
          <div className="grid grid-cols-2 gap-1 rounded-xl border border-[#26211D] bg-[#080706] p-1">
            <button
              type="button"
              disabled={loading || isRedirecting}
              onClick={() => switchMode("login")}
              className={`h-9 rounded-lg text-xs font-semibold transition cursor-pointer ${
                mode === "login"
                  ? "bg-[#1A1614] text-white border border-[#F97316]/40 shadow-sm"
                  : "text-[#A8A29E] hover:text-white border border-transparent"
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              disabled={loading || isRedirecting}
              onClick={() => switchMode("signup")}
              className={`h-9 rounded-lg text-xs font-semibold transition cursor-pointer ${
                mode === "signup"
                  ? "bg-[#1A1614] text-white border border-[#F97316]/40 shadow-sm"
                  : "text-[#A8A29E] hover:text-white border border-transparent"
              }`}
            >
              Create account
            </button>
          </div>
        )}

        {mode === "login" && (
          <form onSubmit={submitLogin} className="space-y-4">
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
                  className="text-xs font-medium text-[#FB923C] hover:text-[#F97316] hover:underline transition cursor-pointer"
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
        )}

        {mode === "signup" && (
          <form onSubmit={submitSignup} className="space-y-4">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#A8A29E] mb-1.5">
                Full Name
              </label>
              <div className="relative">
                <UserCircle
                  size={15}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#A8A29E]"
                />
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={100}
                  autoFocus
                  disabled={loading}
                  value={signupName}
                  onChange={(e) => setSignupName(e.target.value)}
                  placeholder="Your full name"
                  className="h-11 w-full rounded-xl border border-[#26211D] bg-[#080706] pl-10 pr-3.5 text-sm text-white placeholder-[#78716C] outline-none transition focus:border-[#F97316] focus:ring-1 focus:ring-[#F97316]/25 disabled:opacity-60"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#A8A29E] mb-1.5">
                Email
              </label>
              <div className="relative">
                <Mail
                  size={15}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#A8A29E]"
                />
                <input
                  type="email"
                  required
                  maxLength={200}
                  disabled={loading}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck="false"
                  value={signupEmail}
                  onChange={(e) => setSignupEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="h-11 w-full rounded-xl border border-[#26211D] bg-[#080706] pl-10 pr-3.5 text-sm text-white placeholder-[#78716C] outline-none transition focus:border-[#F97316] focus:ring-1 focus:ring-[#F97316]/25 disabled:opacity-60"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#A8A29E] mb-1.5">
                REQly ID <span className="text-[#78716C] font-normal">(optional)</span>
              </label>
              <div className="relative">
                <AtSign
                  size={14}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white pointer-events-none"
                />
                <input
                  type="text"
                  maxLength={30}
                  disabled={loading}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck="false"
                  value={signupReqlyId}
                  onChange={(e) => setSignupReqlyId(e.target.value.replace(/^@+/, ""))}
                  placeholder="your-handle"
                  className="h-11 w-full rounded-xl border border-[#26211D] bg-[#080706] pl-10 pr-3.5 font-mono text-sm text-white placeholder-[#78716C] outline-none transition focus:border-[#F97316] focus:ring-1 focus:ring-[#F97316]/25 disabled:opacity-60"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#A8A29E] mb-1.5">
                Password
              </label>
              <PasswordInput
                required
                minLength={8}
                maxLength={128}
                disabled={loading}
                value={signupPassword}
                onChange={(e) => setSignupPassword(e.target.value)}
                placeholder="At least 8 characters"
                autoComplete="new-password"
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
              isLoading={loading}
              disabled={loading}
              rightIcon={!loading ? <ArrowRight size={15} /> : undefined}
            >
              {loading ? "Sending code..." : "Create account"}
            </Button>
          </form>
        )}

        {mode === "verify_otp" && (
          <form onSubmit={submitVerifyOtp} className="space-y-4">
            <div className="flex items-start gap-3 rounded-xl border border-[#F97316]/25 bg-[#F97316]/10 p-3.5">
              <ShieldCheck size={18} className="text-[#FB923C] shrink-0 mt-0.5" />
              <div className="text-xs text-zinc-200 space-y-1">
                <div>
                  We sent a 6-digit verification code to{" "}
                  <span className="font-semibold text-white">{signupEmail}</span>.
                </div>
                <div className="text-[11px] text-zinc-400">
                  If you don&apos;t see it in your inbox, please check your spam folder.
                </div>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#A8A29E] mb-1.5">
                Verification Code
              </label>
              <input
                type="text"
                inputMode="numeric"
                pattern="\d{6}"
                maxLength={6}
                required
                autoFocus
                disabled={loading || isRedirecting}
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="000000"
                className="h-12 w-full rounded-xl border border-[#26211D] bg-[#080706] px-4 text-center font-mono text-xl tracking-[0.4em] text-white placeholder-[#78716C] outline-none transition focus:border-[#F97316] focus:ring-1 focus:ring-[#F97316]/25 disabled:opacity-60"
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
              className="w-full"
              isLoading={loading || isRedirecting}
              disabled={loading || isRedirecting || otp.length !== 6}
              rightIcon={!loading && !isRedirecting ? <ArrowRight size={15} /> : undefined}
            >
              {isRedirecting ? "Redirecting..." : loading ? "Verifying..." : "Verify & continue"}
            </Button>

            <div className="flex items-center justify-between text-xs pt-1">
              <button
                type="button"
                disabled={loading || isRedirecting}
                onClick={() => switchMode("signup")}
                className="inline-flex items-center gap-1 text-[#A8A29E] hover:text-white transition cursor-pointer"
              >
                <ArrowLeft size={13} />
                Back
              </button>
              <button
                type="button"
                disabled={loading || isRedirecting}
                onClick={resendOtp}
                className="font-medium text-[#FB923C] hover:text-[#F97316] hover:underline transition cursor-pointer"
              >
                Resend code
              </button>
            </div>
          </form>
        )}
      </div>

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
