"use client";

import { formatInr, formatPct, formatRatio, formatVolume } from "@/lib/format";
import type { BriefItem } from "@/lib/types";
import { cn } from "@/lib/utils";
import { FlagChip } from "./flag-chip";
import { RangeBar } from "./range-bar";

/**
 * One card per stock. Cards in the same grid row share their row tracks (CSS subgrid),
 * so prices, stats and sentences line up across the row and can be compared at a glance.
 */
function changeTone(pct: number) {
  // A move that rounds to 0.00% is neither a gain nor a loss.
  return pct >= 0.005 ? "text-up" : pct <= -0.005 ? "text-down" : "text-muted-foreground";
}

function Flags({ item }: { item: BriefItem }) {
  if (!item.flags.length) return null;
  return (
    <ul className="flex flex-wrap gap-1" aria-label="Flags">
      {item.flags.map((flag) => (
        <li key={flag.code}>
          <FlagChip flag={flag} />
        </li>
      ))}
    </ul>
  );
}

function statusNote(item: BriefItem) {
  return item.status === "insufficient_history"
    ? `Not enough history: ${item.tradingDays} of the 21 trading days needed.`
    : "No trading on this date.";
}

/** One stock: price and change, flags, the facts, then the sentence. */
function Card({ item }: { item: BriefItem }) {
  const f = item.facts;
  return (
    <article
      aria-labelledby={`card-${item.symbol}`}
      className="row-span-4 grid grid-rows-subgrid gap-y-3 rounded-xl border bg-card p-5 shadow-xs transition-shadow duration-200 hover-pointer:hover:shadow-md"
    >
      <header className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5">
        <h3 id={`card-${item.symbol}`} className="font-semibold tracking-tight">
          {item.symbol}
        </h3>
        <span className="text-right text-lg leading-6 font-semibold tracking-tight tabular">{item.close !== null ? formatInr(item.close) : "—"}</span>
        <span className="truncate text-xs text-muted-foreground">
          {item.name} · {item.sector}
        </span>
        <span className={cn("text-right text-sm font-medium tabular", f && changeTone(f.dayChangePct))}>{f ? formatPct(f.dayChangePct) : ""}</span>
      </header>

      {/* Kept as a row even when empty, so the facts below line up with neighbouring cards. */}
      <div>
        <Flags item={item} />
      </div>

      {f ? (
        <>
          <dl className="grid grid-cols-[auto_auto_minmax(0,1fr)] gap-x-6 border-t pt-3 text-sm">
            <div>
              <dt className="text-xs text-muted-foreground">Volume</dt>
              <dd className="mt-0.5 font-medium tabular">{formatVolume(f.volume)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Vol. ratio</dt>
              <dd className={cn("mt-0.5 font-medium tabular", f.volumeRatio >= 2 && "font-semibold text-caution-ink")} title={`20-day average ${formatVolume(f.avgVolume20)}`}>
                {formatRatio(f.volumeRatio)}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs text-muted-foreground">20-day range</dt>
              <dd className="pt-1.5">
                <RangeBar low={f.low20} high={f.high20} close={f.close} stacked />
              </dd>
            </div>
          </dl>
          <p className="text-sm leading-relaxed text-muted-foreground">{item.sentence}</p>
        </>
      ) : (
        <>
          <p className="border-t pt-3 text-sm text-muted-foreground">{statusNote(item)}</p>
          <span />
        </>
      )}
    </article>
  );
}

/** Ranked as the API sends it: highest flag level first, then the size of the move. */
export function BriefList({ items }: { items: BriefItem[] }) {
  return (
    <div aria-label="Stocks" role="list" className="grid gap-x-4 gap-y-3 md:grid-cols-2 xl:grid-cols-3">
      {items.map((item) => (
        <div key={item.symbol} role="listitem" className="row-span-4 grid grid-rows-subgrid">
          <Card item={item} />
        </div>
      ))}
    </div>
  );
}
