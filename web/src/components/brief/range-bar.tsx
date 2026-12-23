import { formatInr, formatInrWhole as compactInr } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * Where today's close sits in the previous 20 days' low–high band, like a 52-week range.
 * A close beyond the band is pinned to that end and drawn in the info colour
 * (it is also flagged as a new 20-day high or low).
 */
export function RangeBar({ low, high, close, stacked = false }: { low: number; high: number; close: number; stacked?: boolean }) {
  const span = high - low;
  const position = Math.min(1, Math.max(0, span > 0 ? (close - low) / span : 0.5));
  const outside = close > high || close < low;
  const label = `Close ${formatInr(close)}${close > high ? ", above" : close < low ? ", below" : ", within"} the 20-day range ${formatInr(low)} to ${formatInr(high)}`;

  const bar = (
    <div className="relative h-1 flex-1 rounded-full bg-border" role="img" aria-label={label}>
      <span
        className={cn("absolute top-1/2 h-3 w-[3px] -translate-x-1/2 -translate-y-1/2 rounded-full", outside ? "bg-info" : "bg-foreground")}
        style={{ left: `${position * 100}%` }}
      />
    </div>
  );

  if (stacked) {
    return (
      <div className="grid gap-1.5">
        {bar}
        <div className="flex justify-between text-xs text-muted-foreground tabular">
          <span>{compactInr(low)}</span>
          <span>{compactInr(high)}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2.5 text-xs text-muted-foreground tabular" title={`${formatInr(low)} – ${formatInr(high)}`}>
      <span className="w-12 text-right">{compactInr(low)}</span>
      {bar}
      <span className="w-12">{compactInr(high)}</span>
    </div>
  );
}
