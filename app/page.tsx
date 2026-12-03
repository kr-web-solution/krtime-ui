import { BrandMark } from "@/components/brand-mark";
import { LoginForm } from "@/components/login-form";

export default function LoginPage() {
  return (
    <main className="relative min-h-screen bg-bg">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,_rgba(225,29,46,0.08),_transparent_55%)]"
      />
      <div className="relative mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-6 py-12">
        <div className="mb-8 flex flex-col items-center text-center">
          <BrandMark size={88} showWordmark={false} />
          <h1 className="mt-6 font-display text-4xl font-semibold tracking-tight text-ink">
            KRTime
          </h1>
          <p className="mt-2 max-w-md text-muted">HRMS + Smart Attendance</p>
          <p className="mt-3 text-sm text-muted">
            One sign-in for Owner / Super Admin and Office Manager
          </p>
        </div>

        <section className="rounded-card border border-border bg-surface p-8 shadow-sm">
          <LoginForm />
        </section>
      </div>
    </main>
  );
}
