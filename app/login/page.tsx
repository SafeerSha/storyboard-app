import { AuthForm } from "@/components/AuthForm";

export default function LoginPage() {
  return (
    <main
      className="grid min-h-screen place-items-center px-4 py-8 sm:px-6"
      style={{
        backgroundColor: "#09090B",
        backgroundImage: `
          radial-gradient(circle at 20% 15%, rgba(204, 160, 56, 0.12), transparent 42%),
          radial-gradient(circle at 80% 20%, rgba(232, 201, 126, 0.07), transparent 38%),
          radial-gradient(circle at 50% 85%, rgba(204, 160, 56, 0.08), transparent 45%)
        `,
      }}
    >
      <AuthForm />
    </main>
  );
}
