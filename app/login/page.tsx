import { AuthForm } from "@/components/AuthForm";

export default function LoginPage() {
  return (
    <main
      className="relative grid min-h-screen place-items-center overflow-hidden bg-[#080706] px-4 py-8 sm:px-6"
      style={{
        backgroundImage: `
          radial-gradient(circle at 18% 18%, rgba(234, 88, 12, 0.16), transparent 42%),
          radial-gradient(circle at 82% 22%, rgba(249, 115, 22, 0.10), transparent 38%),
          radial-gradient(circle at 50% 88%, rgba(234, 88, 12, 0.08), transparent 45%)
        `,
      }}
    >
      <AuthForm />
    </main>
  );
}
