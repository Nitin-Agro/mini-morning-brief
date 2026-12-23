import type { Metadata } from "next";
import { Suspense } from "react";
import { AppIllustration } from "@/components/auth/app-illustration";
import { AuthPanel } from "@/components/auth/auth-panel";
import { Logo } from "@/components/logo";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <main className="grid min-h-dvh flex-1 lg:grid-cols-[1.05fr_1fr]">
      <section className="relative hidden flex-col overflow-hidden border-r bg-primary-soft/60 p-10 lg:flex">
        <div aria-hidden className="grid-pattern absolute inset-0 [mask-image:radial-gradient(ellipse_at_50%_60%,black_30%,transparent_75%)]" />
        <Logo className="relative" />
        <div className="relative my-auto py-10">
          <h2 className="max-w-md text-[2rem] leading-tight font-semibold tracking-tight text-balance">
            What moved in your stocks, before the market opens.
          </h2>
          <p className="mt-3 max-w-md text-[0.95rem] text-muted-foreground text-pretty">
            Facts and rule-based flags from end-of-day prices. No tips, no forecasts.
          </p>
          <div className="mt-10">
            <AppIllustration />
          </div>
        </div>
      </section>

      <section className="flex flex-col px-6 py-8 sm:px-10">
        <Logo className="lg:hidden" />
        <div className="flex flex-1 items-center justify-center py-12">
          <Suspense fallback={<Skeleton className="h-[420px] w-full max-w-sm rounded-xl" />}>
            <AuthPanel />
          </Suspense>
        </div>
      </section>
    </main>
  );
}
