"use client";

import { Check, Loader2, Plus } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { formatInr } from "@/lib/format";
import { useAddToWatchlist, useInstrumentSearch } from "@/lib/queries";

function useDebounced<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(id);
  }, [value, delay]);
  return debounced;
}

/** Loads the next page when the sentinel at the bottom of the list scrolls into view. */
function useLoadMoreOnView(onView: () => void, enabled: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node || !enabled) return;
    const observer = new IntersectionObserver(([entry]) => entry.isIntersecting && onView(), { rootMargin: "80px" });
    observer.observe(node);
    return () => observer.disconnect();
  }, [onView, enabled]);
  return ref;
}

export default function AddStockDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [query, setQuery] = useState("");
  const search = useDebounced(query.trim(), 250);
  const instruments = useInstrumentSearch(search, open);
  const add = useAddToWatchlist();
  const [pending, setPending] = useState<string | null>(null);

  const items = instruments.data?.pages.flatMap((page) => page.data) ?? [];
  const { fetchNextPage } = instruments;
  const loadMore = useCallback(() => void fetchNextPage(), [fetchNextPage]);
  const sentinel = useLoadMoreOnView(loadMore, !!instruments.hasNextPage && !instruments.isFetchingNextPage);

  const addSymbol = (symbol: string) => {
    setPending(symbol);
    add.mutate(symbol, {
      onSuccess: () => toast.success(`${symbol} added to your watchlist`),
      onError: (error) => toast.error(error.message),
      onSettled: () => setPending(null),
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-lg">
        <DialogHeader className="px-5 pt-5 pb-3">
          <DialogTitle className="text-lg font-semibold">Add a stock</DialogTitle>
          <DialogDescription>Search by symbol, company or sector.</DialogDescription>
        </DialogHeader>
        <Command shouldFilter={false} className="rounded-none border-t">
          <CommandInput value={query} onValueChange={setQuery} placeholder="e.g. ALPHAENG, Pharma…" autoFocus />
          <CommandList className="max-h-[min(60dvh,380px)]">
            {instruments.isPending ? (
              <div className="grid gap-2 p-3">
                {Array.from({ length: 4 }, (_, i) => (
                  <Skeleton key={i} className="h-12" />
                ))}
              </div>
            ) : instruments.isError ? (
              <p className="p-6 text-center text-sm text-critical">{instruments.error.message}</p>
            ) : (
              <>
                <CommandEmpty>No stocks match &ldquo;{search}&rdquo;.</CommandEmpty>
                <CommandGroup>
                  {items.map((item) => (
                    <CommandItem
                      key={item.symbol}
                      value={item.symbol}
                      disabled={item.inWatchlist || pending !== null}
                      onSelect={() => addSymbol(item.symbol)}
                      className="flex items-center gap-3 py-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold">{item.symbol}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {item.name} · {item.sector}
                        </p>
                      </div>
                      {item.lastClose !== null && (
                        <span className="text-xs text-muted-foreground tabular">{formatInr(item.lastClose)}</span>
                      )}
                      <span className="grid size-7 shrink-0 place-items-center rounded-full border">
                        {pending === item.symbol ? (
                          <Loader2 className="size-3.5 animate-spin" />
                        ) : item.inWatchlist ? (
                          <Check className="size-3.5 text-up" aria-label="On your watchlist" />
                        ) : (
                          <Plus className="size-3.5" aria-label="Add" />
                        )}
                      </span>
                    </CommandItem>
                  ))}
                </CommandGroup>
                <div ref={sentinel} className="h-1" />
                {instruments.isFetchingNextPage && (
                  <p className="flex items-center justify-center gap-2 p-3 text-xs text-muted-foreground">
                    <Loader2 className="size-3.5 animate-spin" /> Loading more
                  </p>
                )}
              </>
            )}
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
