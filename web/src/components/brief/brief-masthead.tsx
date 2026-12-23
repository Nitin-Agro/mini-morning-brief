"use client";

import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import dynamic from "next/dynamic";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDay, formatWeekday } from "@/lib/format";
import type { Brief } from "@/lib/types";

const DateCalendar = dynamic(() => import("./date-calendar"), {
  loading: () => <Skeleton className="h-[290px] w-[250px]" />,
});

export function BriefMasthead({ brief, onDateChange }: { brief: Brief; onDateChange: (date: string) => void }) {
  const [open, setOpen] = useState(false);
  const isLatest = brief.date === brief.latestDate;

  return (
    <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Morning brief</h1>
        <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          Data as of {formatDay(brief.date)}, {formatWeekday(brief.date)}
          {!isLatest && (
            <span className="rounded-full bg-caution-soft px-2 py-0.5 text-xs font-medium text-caution-ink">Earlier date</span>
          )}
        </p>
      </div>

      <div className="flex items-center gap-1.5" role="group" aria-label="Choose brief date">
        <Button
          variant="outline"
          size="icon-lg"
          disabled={!brief.previousDate}
          onClick={() => brief.previousDate && onDateChange(brief.previousDate)}
          aria-label={brief.previousDate ? `Previous trading day, ${formatDay(brief.previousDate)}` : "No earlier data"}
        >
          <ChevronLeft />
        </Button>

        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger render={<Button variant="outline" size="lg" className="h-9 min-w-40 gap-2 tabular" />}>
            <CalendarDays className="text-primary" />
            {formatDay(brief.date)}
          </PopoverTrigger>
          <PopoverContent align="end" className="w-auto p-0">
            {open && (
              <DateCalendar
                value={brief.date}
                onSelect={(day) => {
                  setOpen(false);
                  onDateChange(day);
                }}
              />
            )}
          </PopoverContent>
        </Popover>

        <Button
          variant="outline"
          size="icon-lg"
          disabled={!brief.nextDate}
          onClick={() => brief.nextDate && onDateChange(brief.nextDate)}
          aria-label={brief.nextDate ? `Next trading day, ${formatDay(brief.nextDate)}` : "Already at the latest data"}
        >
          <ChevronRight />
        </Button>
      </div>
    </section>
  );
}
