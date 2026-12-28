import { redirect } from "next/navigation";
import { backendFetchJson } from "@/lib/backend-server";
import { SetPasswordForm } from "./SetPasswordForm";
import { StoryBoardLogoMark } from "@/components/brand/StoryBoardLogo";

export const dynamic = "force-dynamic";

export default async function SetPasswordPage() {
  const me = await backendFetchJson<{
    actorType?: string;
    user?: { id?: string; name?: string | null; isPasswordChanged?: boolean } | null;
  }>("/api/auth/me");

  // 1. If not authenticated, bounce to login
  if (!me?.user?.id || me.actorType !== "client") {
    redirect("/login");
  }

  // 2. If password has already been set, forbid accessing onboarding; bounce to client portal
  if (me.user.isPasswordChanged !== false) {
    redirect("/client");
  }

  return (
    <main className="grid min-h-screen place-items-center bg-[#080706] px-4 py-8 sm:px-6">
      <div className="w-full max-w-md">
        <div className="mb-6 sm:mb-8 text-center">
          <div className="flex justify-center mb-4">
            <StoryBoardLogoMark size={44} />
          </div>
          <h1 className="mt-4 text-xl sm:text-2xl font-bold tracking-tight text-[#F4F4F5]">
            Create a new password
          </h1>
          <p className="mt-1.5 text-xs sm:text-sm text-[#A1A1AA]">
            For security, please create a new password before continuing.
          </p>
        </div>

        <SetPasswordForm clientName={me.user.name || "Client"} />
      </div>
    </main>
  );
}
