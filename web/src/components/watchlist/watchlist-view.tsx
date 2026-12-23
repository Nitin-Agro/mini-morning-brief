"use client";

import { Loader2, Plus, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import dynamic from "next/dynamic";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Pager } from "@/components/pager";
import { EmptyState, ErrorState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatInr } from "@/lib/format";
import { useAddToWatchlist, useRemoveFromWatchlist, useWatchlist } from "@/lib/queries";
import type { WatchlistItem } from "@/lib/types";

// The search dialog (and cmdk) only download the first time someone opens it.
const AddStockDialog = dynamic(() => import("./add-stock-dialog"));

const EASE_OUT = [0.23, 1, 0.32, 1] as const;

function Row({ item, onRemove, removing }: { item: WatchlistItem; onRemove: () => void; removing: boolean }) {
  return (
    <motion.li
      layout="position"
      initial={{ opacity: 0, transform: "translateY(6px)" }}
      animate={{ opacity: 1, transform: "translateY(0px)" }}
      // Exits are quicker than entrances: the system is responding, not presenting.
      exit={{ opacity: 0, transform: "scale(0.98)", transition: { duration: 0.15, ease: EASE_OUT } }}
      transition={{ duration: 0.24, ease: EASE_OUT, layout: { duration: 0.25, ease: [0.77, 0, 0.175, 1] } }}
      className="group/row grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 border-b px-4 py-3 last:border-b-0 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_7rem_2rem]"
    >
      <div className="min-w-0">
        <p className="text-sm font-semibold">{item.symbol}</p>
        <p className="truncate text-xs text-muted-foreground">{item.name}</p>
      </div>
      <p className="hidden text-sm text-muted-foreground sm:block">{item.sector}</p>
      <p className="hidden text-right text-sm font-medium tabular sm:block">
        {item.lastClose !== null ? formatInr(item.lastClose) : "—"}
      </p>
      <Button
        variant="ghost"
        size="icon"
        onClick={onRemove}
        disabled={removing}
        aria-label={`Remove ${item.symbol} from watchlist`}
        className="row-span-2 text-muted-foreground hover-pointer:hover:bg-critical-soft hover-pointer:hover:text-critical sm:row-span-1"
      >
        {removing ? <Loader2 className="animate-spin" /> : <X />}
      </Button>
      <p className="text-xs text-muted-foreground tabular sm:hidden">
        {item.lastClose !== null ? formatInr(item.lastClose) : "—"} · {item.sector}
      </p>
    </motion.li>
  );
}

const WATCHLIST_LIMIT = 50;

/** The cap only matters near it, so it is mentioned only then. */
function watchlistCount(total: number): string {
  if (total === 0) return "\u00a0"; // the empty state below explains what to do
  const count = `${total} ${total === 1 ? "stock" : "stocks"}`;
  return total >= WATCHLIST_LIMIT - 10 ? `${count} · ${WATCHLIST_LIMIT - total} left of ${WATCHLIST_LIMIT}` : count;
}

export function WatchlistView() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const page = Math.max(1, Number(params.get("page")) || 1);
  const [dialogOpen, setDialogOpen] = useState(false);

  const { data, error, isPending, refetch, isFetching } = useWatchlist(page);
  const remove = useRemoveFromWatchlist(page);
  const add = useAddToWatchlist();

  const goToPage = (p: number) => router.push(p > 1 ? `${pathname}?page=${p}` : pathname);

  // Removing the last row on a page leaves it empty; step back to the last real page.
  useEffect(() => {
    if (data && page > data.meta.totalPages) router.replace(data.meta.totalPages > 1 ? `${pathname}?page=${data.meta.totalPages}` : pathname);
  }, [data, page, pathname, router]);

  const removeSymbol = (symbol: string) =>
    remove.mutate(symbol, {
      onSuccess: () =>
        toast(`${symbol} removed`, {
          action: { label: "Undo", onClick: () => add.mutate(symbol, { onError: (e) => toast.error(e.message) }) },
        }),
      onError: (e) => toast.error(e.message),
    });

  return (
    <div className="grid gap-8">
      <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Watchlist</h1>
          <p className="mt-1 text-sm text-muted-foreground tabular">{data ? watchlistCount(data.meta.total) : "\u00a0"}</p>
        </div>
        {/* An empty list has its own call to action; don't show the same button twice. */}
        {data && data.meta.total > 0 && (
          <Button size="lg" onClick={() => setDialogOpen(true)} className="gap-2 self-start sm:self-auto">
            <Plus /> Add stock
          </Button>
        )}
      </section>

      {isPending ? (
        <div className="grid gap-px" aria-busy="true" aria-label="Loading watchlist">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-16" />
          ))}
        </div>
      ) : error && !data ? (
        <ErrorState error={error} onRetry={() => refetch()} title="Your watchlist didn't load" />
      ) : data && data.meta.total === 0 ? (
        <EmptyState
          title="No stocks yet"
          action={
            <Button onClick={() => setDialogOpen(true)} className="gap-2">
              <Plus /> Add your first stock
            </Button>
          }
        >
          Each stock you add gets a card in the brief.
        </EmptyState>
      ) : data ? (
        <div className="grid gap-4">
          <div className="overflow-hidden rounded-xl border bg-card shadow-xs">
          <div aria-hidden className="hidden grid-cols-[minmax(0,2fr)_minmax(0,1fr)_7rem_2rem] gap-x-4 border-b bg-muted/50 px-4 py-2 text-xs font-medium text-muted-foreground sm:grid">
            <span>Stock</span>
            <span>Sector</span>
            <span className="text-right">Last close</span>
            <span />
          </div>
          <ul aria-label="Watchlist" aria-busy={isFetching}>
            <AnimatePresence initial={false} mode="popLayout">
              {data.data.map((item) => (
                <Row
                  key={item.symbol}
                  item={item}
                  removing={remove.isPending && remove.variables === item.symbol}
                  onRemove={() => removeSymbol(item.symbol)}
                />
              ))}
            </AnimatePresence>
          </ul>
          </div>
          <Pager meta={data.meta} label="Watchlist pages" busy={isFetching} onPageChange={goToPage} />
        </div>
      ) : null}

      {dialogOpen && <AddStockDialog open={dialogOpen} onOpenChange={setDialogOpen} />}
    </div>
  );
}
