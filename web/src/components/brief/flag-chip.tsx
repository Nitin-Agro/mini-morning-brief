"use client";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { Flag, FlagLevel } from "@/lib/types";
import { cn } from "@/lib/utils";

/** The written rule behind each flag, shown on hover/focus so a reader can check it. */
export const FLAG_RULES: Record<Flag["code"], string> = {
  LARGE_MOVE: "Day change is 5% or more, up or down.",
  NOTABLE_MOVE: "Day change is 2% or more but below 5%, up or down.",
  VOLUME_SPIKE: "Volume is 2.0 times or more its 20-day average.",
  NEW_20D_HIGH: "Close is above the highest close of the previous 20 days.",
  NEW_20D_LOW: "Close is below the lowest close of the previous 20 days.",
};

export const LEVEL_STYLES: Record<FlagLevel, { chip: string; dot: string; text: string; label: string }> = {
  critical: { chip: "bg-critical-soft text-critical", dot: "bg-critical", text: "text-critical", label: "Critical" },
  caution: { chip: "bg-caution-soft text-caution-ink", dot: "bg-caution", text: "text-caution-ink", label: "Caution" },
  info: { chip: "bg-info-soft text-info", dot: "bg-info", text: "text-info", label: "Info" },
};

export function FlagChip({ flag }: { flag: Flag }) {
  const style = LEVEL_STYLES[flag.level];
  return (
    <Tooltip>
      <TooltipTrigger
        render={<button type="button" />}
        className={cn(
          "inline-flex h-6 cursor-help items-center gap-1.5 rounded-full px-2.5 text-xs font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
          style.chip,
        )}
      >
        <span className={cn("size-1.5 rounded-full", style.dot)} aria-hidden />
        {flag.label}
        <span className="sr-only">({style.label})</span>
      </TooltipTrigger>
      <TooltipContent side="top">
        <span className="font-medium">{style.label}:</span> {FLAG_RULES[flag.code]}
      </TooltipContent>
    </Tooltip>
  );
}
