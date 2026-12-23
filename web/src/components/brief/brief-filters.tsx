"use client";

import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Brief, BriefLevel } from "@/lib/types";
import { cn } from "@/lib/utils";
import { FilterMenu, type FilterOption } from "./filter-menu";
import { LEVEL_STYLES } from "./flag-chip";

const LEVEL_ORDER: BriefLevel[] = ["critical", "caution", "info", "none"];

export interface BriefFilterValue {
  levels: BriefLevel[];
  sectors: string[];
}

/** Flag level and sector, each a multi-select dropdown, plus one way to clear both. */
export function BriefFilters({ brief, value, onChange }: { brief: Brief; value: BriefFilterValue; onChange: (next: BriefFilterValue) => void }) {
  const levelOptions: FilterOption[] = LEVEL_ORDER.map((level) => ({
    value: level,
    label: level === "none" ? "No flags" : LEVEL_STYLES[level].label,
    count: brief.counts[level],
    marker: <span className={cn("size-2 shrink-0 rounded-full", level === "none" ? "bg-muted-foreground/40" : LEVEL_STYLES[level].dot)} aria-hidden />,
  }));

  // A selected sector stays listed even when the level filter leaves it empty, so it can be unticked.
  const sectorRows = [...brief.sectors];
  for (const sector of value.sectors) {
    if (!sectorRows.some((s) => s.sector === sector)) sectorRows.push({ sector, up: 0, down: 0, unchanged: 0 });
  }
  const sectorOptions: FilterOption[] = sectorRows
    .sort((a, b) => a.sector.localeCompare(b.sector))
    .map((s) => ({
      value: s.sector,
      label: s.sector,
      count: s.up + s.down + s.unchanged,
      detail: (
        <>
          <span className={s.up ? "text-up" : undefined}>{s.up}↑</span> <span className={s.down ? "text-down" : undefined}>{s.down}↓</span>
        </>
      ),
    }));

  const active = value.levels.length + value.sectors.length > 0;

  return (
    <div role="group" aria-label="Filters" className="flex flex-wrap items-center gap-2">
      <FilterMenu label="Flag level" options={levelOptions} selected={value.levels} onChange={(levels) => onChange({ ...value, levels: levels as BriefLevel[] })} />
      <FilterMenu label="Sector" options={sectorOptions} selected={value.sectors} onChange={(sectors) => onChange({ ...value, sectors })} />
      {active && (
        <Button variant="ghost" className="h-9 gap-1 text-muted-foreground" onClick={() => onChange({ levels: [], sectors: [] })}>
          <X /> Clear filters
        </Button>
      )}
    </div>
  );
}
