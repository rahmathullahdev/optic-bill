import Image from "next/image";
import { LoginForm } from "@/components/auth/LoginForm";
import { LoginThemeToggle } from "@/components/auth/LoginThemeToggle";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Glasses, ShieldCheck, Stethoscope, Receipt, UserCog } from "lucide-react";

export default function LoginPage() {
  return (
    <div className="relative min-h-[100dvh] w-full flex flex-col justify-between overflow-hidden bg-slate-100/80 dark:bg-background p-4 sm:p-6 md:p-10">
      {/* Optical Pattern Background */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0">
        <Image
          src="/images/optical-pattern-v2.webp"
          alt=""
          fill
          priority
          sizes="100vw"
          className="object-cover object-center opacity-70 mix-blend-multiply dark:mix-blend-normal dark:opacity-12 dark:invert"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(circle at 50% 45%, color-mix(in oklab, var(--primary) 7%, transparent) 0%, color-mix(in oklab, var(--background) 45%, transparent) 65%, color-mix(in oklab, var(--background) 75%, transparent) 100%)",
          }}
        />
      </div>

      {/* Top Minimal Header */}
      <header className="relative z-10 w-full max-w-[900px] mx-auto flex items-center justify-between">
        <div className="inline-flex items-center gap-2.5 rounded-full bg-card/85 backdrop-blur-md border border-border/80 px-3.5 py-1.5 shadow-xs">
          <div className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <Glasses className="h-3.5 w-3.5" />
          </div>
          <span className="text-sm font-semibold tracking-tight text-foreground">
            Optics ERP
          </span>
        </div>

        <LoginThemeToggle />
      </header>

      {/* Centerpiece Two-Tone Shadcn Login Card */}
      <main className="relative z-10 w-full max-w-[900px] mx-auto my-6">
        <Card className="overflow-hidden rounded-2xl border border-border/90 bg-card/95 backdrop-blur-md shadow-[0_24px_60px_-15px_rgba(79,70,229,0.18),0_8px_24px_-6px_rgba(15,23,42,0.08)] p-0 gap-0">
          <div className="grid md:grid-cols-12">
            {/* Left Indigo Brand & Context Panel */}
            <div className="md:col-span-5 relative overflow-hidden bg-gradient-to-br from-primary via-indigo-600 to-indigo-800 text-primary-foreground p-6 sm:p-8 flex flex-col justify-between gap-8">
              {/* Subtle Inverted Pattern Texture */}
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-12">
                <Image
                  src="/images/optical-pattern-v2.webp"
                  alt=""
                  fill
                  sizes="400px"
                  className="object-cover object-center invert"
                />
              </div>

              <div className="relative z-10 space-y-4">
                <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-white/15 border border-white/20 backdrop-blur-xs shadow-sm">
                  <Glasses className="h-5 w-5 text-white" />
                </div>

                <div className="space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-widest text-indigo-100/85">
                    Optical Store &amp; Lab Suite
                  </p>
                  <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight text-white leading-tight">
                    Sign in to your store workspace
                  </h1>
                  <p className="text-sm text-indigo-100/85 leading-relaxed">
                    Access counter POS billing, customer eye prescriptions, lab jobs, and frame inventory.
                  </p>
                </div>
              </div>

              {/* Staff Roles Supported */}
              <div className="relative z-10 space-y-2.5 pt-4 border-t border-white/15">
                <p className="text-[11px] font-medium uppercase tracking-wider text-indigo-100/75">
                  Staff Access Roles
                </p>
                <div className="flex flex-wrap gap-1.5">
                  <Badge className="bg-white/15 hover:bg-white/20 text-white border-white/20 gap-1 font-normal">
                    <UserCog className="h-3 w-3" />
                    Admin
                  </Badge>
                  <Badge className="bg-white/15 hover:bg-white/20 text-white border-white/20 gap-1 font-normal">
                    <Stethoscope className="h-3 w-3" />
                    Optometrist
                  </Badge>
                  <Badge className="bg-white/15 hover:bg-white/20 text-white border-white/20 gap-1 font-normal">
                    <Receipt className="h-3 w-3" />
                    Cashier
                  </Badge>
                </div>
              </div>
            </div>

            {/* Right Clean Sign-In Form Panel */}
            <div className="md:col-span-7 bg-card p-6 sm:p-8 lg:p-10 flex flex-col justify-center">
              <div className="w-full max-w-[380px] mx-auto space-y-6">
                <div className="space-y-1.5">
                  <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
                    Welcome back
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    Enter your credentials to continue to the dashboard.
                  </p>
                </div>

                <LoginForm />

                <div className="pt-4 border-t border-border/70 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="h-3.5 w-3.5 text-primary shrink-0" />
                    Encrypted session
                  </span>
                  <span>Contact admin for password resets</span>
                </div>
              </div>
            </div>
          </div>
        </Card>
      </main>

      {/* Bottom Minimal Footer */}
      <footer className="relative z-10 text-center text-xs text-muted-foreground">
        Optics ERP &bull; Billing, Prescriptions &amp; Optical Inventory
      </footer>
    </div>
  );
}
