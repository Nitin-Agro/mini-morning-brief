"use client";

import { ListPlus, Upload } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { Pager } from "@/components/pager";
import { EmptyState, ErrorState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/api";
import { useBrief } from "@/lib/queries";
import { cn } from "@/lib/utils";
import { BriefList } from "./brief-card";
import { BriefMasthead } from "./brief-masthead";
import { BriefFilters, type BriefFilterValue } from "./brief-filters";
import type { Brief, BriefLevel } from "@/lib/types";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const LEVELS: BriefLevel[] = ["critical", "caution", "info", "none"];
/** "a,b" from the URL as a list. */
const listParam = (value: string | null) => (value ? value.split(",").map((v) => v.trim()).filter(Boolean) : []);
/** Stocks followed (within the sector filter), whatever the level filter shows. */
const watchlistSize = (brief: Brief) => brief.counts.critical + brief.counts.caution + brief.counts.info + brief.counts.none;

function BriefSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading brief" className="grid gap-8">
      <div className="grid gap-2">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-4 w-64" />
      </div>
      <Skeleton className="h-5 w-full max-w-xl" />
      <div className="grid gap-3">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-36 rounded-xl" />
        ))}
      </div>
    </div>
  );
}

export function BriefView() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const rawDate = params.get("date");
  const date = rawDate && DATE.test(rawDate) ? rawDate : null;
  const page = Math.max(1, Number(params.get("page")) || 1);
  const filters: BriefFilterValue = {
    levels: listParam(params.get("level")).filter((l): l is BriefLevel => LEVELS.includes(l as BriefLevel)),
    sectors: listParam(params.get("sector")),
  };

  const { data: brief, error, isPending, isPlaceholderData, refetch, isFetching } = useBrief(date, page, filters.levels, filters.sectors);

  // A stale ?page= past the end (e.g. after removing stocks) steps back to the last real page.
  useEffect(() => {
    if (brief && page > brief.meta.totalPages) {
      const search = new URLSearchParams(params.toString());
      if (brief.meta.totalPages > 1) search.set("page", String(brief.meta.totalPages));
      else search.delete("page");
      const query = search.toString();
      router.replace(query ? `${pathname}?${query}` : pathname);
    }
  }, [brief, page, params, pathname, router]);

  const navigate = (next: { date?: string | null; page?: number; filters?: BriefFilterValue }) => {
    const search = new URLSearchParams();
    const nextDate = next.date === undefined ? date : next.date;
    const nextFilters = next.filters ?? filters;
    const nextPage = next.page ?? 1;
    if (nextDate && nextDate !== brief?.latestDate) search.set("date", nextDate);
    if (nextFilters.levels.length) search.set("level", nextFilters.levels.join(","));
    if (nextFilters.sectors.length) search.set("sector", nextFilters.sectors.join(","));
    if (nextPage > 1) search.set("page", String(nextPage));
    const query = search.toString();
    router.push(query ? `${pathname}?${query}` : pathname, { scroll: next.page !== undefined && next.filters === undefined });
  };

  if (isPending) return <BriefSkeleton />;

  if (error instanceof ApiError && error.code === "NO_MARKET_DATA") {
    return (
      <EmptyState
        title="No market data yet"
        action={
          <Button render={<Link href="/import" />} className="gap-2">
            <Upload /> Import prices
          </Button>
        }
      >
        Import a price file and the brief is built from it straight away.
      </EmptyState>
    );
  }

  if (error && !brief) {
    const noData = error instanceof ApiError && (error.status === 404 || error.status === 400);
    return (
      <ErrorState
        error={error}
        title={noData ? "No brief for that date" : "The brief didn't load"}
        onRetry={noData ? undefined : () => refetch()}
        action={
          noData && (
            <Button variant="outline" onClick={() => router.push(pathname)}>
              Show the latest brief
            </Button>
          )
        }
      />
    );
  }
  if (!brief) return null;

  return (
    <div className="grid gap-8">
      <BriefMasthead brief={brief} onDateChange={(d) => navigate({ date: d })} />

      {watchlistSize(brief) === 0 && !filters.levels.length && !filters.sectors.length ? (
        <EmptyState
          title="Your watchlist is empty"
          action={
            <Button render={<Link href="/watchlist" />} className="gap-2">
              <ListPlus /> Add stocks
            </Button>
          }
        >
          The brief shows one card for each stock you follow.
        </EmptyState>
      ) : (
        <>
          <BriefFilters brief={brief} value={filters} onChange={(f) => navigate({ filters: f })} />
          <div
            aria-busy={isFetching}
            className={cn(
              "transition-[opacity,filter] duration-200",
              // Blur bridges the swap from one date's data to the next instead of a hard flash.
              isPlaceholderData && "pointer-events-none opacity-60 blur-[2px]",
            )}
          >
            {brief.data.length ? (
              <BriefList items={brief.data} />
            ) : (
              <EmptyState
                title="No stocks match these filters"
                action={
                  <Button variant="outline" onClick={() => navigate({ filters: { levels: [], sectors: [] } })}>
                    Clear filters
                  </Button>
                }
              />
            )}
          </div>
          <Pager meta={brief.meta} label="Brief pages" busy={isFetching} onPageChange={(p) => navigate({ page: p })} />
        </>
      )}
      {error && brief && (
        <p role="alert" className="text-center text-sm text-critical">
          {error.message}
        </p>
      )}
    </div>
  );
}
