"use client";

import { Calendar } from "@/components/ui/calendar";
import { Skeleton } from "@/components/ui/skeleton";
import { toDayString } from "@/lib/format";
import { useTradingDates } from "@/lib/queries";

/** Calendar days are local dates; build them from the parts so no timezone shift creeps in. */
const toLocalDate = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d);
};

/**
 * Loaded on demand (next/dynamic) the first time the picker opens, so the
 * calendar code and the dates request never slow down the first paint.
 */
export default function DateCalendar({ value, onSelect }: { value: string; onSelect: (day: string) => void }) {
  const { data: dates, isPending, isError } = useTradingDates(true);

  if (isPending) return <Skeleton className="h-[290px] w-[250px]" />;
  if (isError || !dates?.length) return <p className="p-4 text-sm text-muted-foreground">Couldn&apos;t load available dates.</p>;

  const available = new Set(dates);
  return (
    <Calendar
      mode="single"
      required
      selected={toLocalDate(value)}
      defaultMonth={toLocalDate(value)}
      startMonth={toLocalDate(dates[dates.length - 1])}
      endMonth={toLocalDate(dates[0])}
      disabled={(date) => !available.has(toDayString(date))}
      onSelect={(date) => date && onSelect(toDayString(date))}
      weekStartsOn={1}
    />
  );
}
