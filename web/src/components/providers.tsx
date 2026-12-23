"use client";

import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MotionConfig } from "motion/react";
import { useState, type ReactNode } from "react";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ApiError } from "@/lib/api";

let redirecting = false;

/**
 * A 401 anywhere means the session is gone. Clear the stale cookie first —
 * otherwise the route proxy, which only checks that a cookie exists, would bounce
 * the user straight back from /login.
 */
async function handleUnauthorised(error: unknown) {
  if (!(error instanceof ApiError) || error.status !== 401 || redirecting) return;
  if (window.location.pathname.startsWith("/login")) return;
  redirecting = true;
  await fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
  const next = encodeURIComponent(window.location.pathname + window.location.search);
  // A full navigation (not router.push) also discards every cached query from the old session.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  window.location.assign(`/login?next=${next}&expired=1`);
}

function makeClient() {
  return new QueryClient({
    queryCache: new QueryCache({ onError: handleUnauthorised }),
    mutationCache: new MutationCache({ onError: handleUnauthorised }),
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: false,
        // Client errors (bad date, unknown symbol, signed out) won't fix themselves on retry.
        retry: (count, error) => !(error instanceof ApiError && error.status >= 400 && error.status < 500) && count < 2,
      },
    },
  });
}

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(makeClient);
  return (
    <QueryClientProvider client={client}>
      <MotionConfig reducedMotion="user">
        {/* First tooltip waits; neighbours then open instantly while the group is warm. */}
        <TooltipProvider delay={350}>{children}</TooltipProvider>
        <Toaster position="bottom-center" />
      </MotionConfig>
    </QueryClientProvider>
  );
}
