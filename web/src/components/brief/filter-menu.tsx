"use client";

import { Menu as MenuPrimitive } from "@base-ui/react/menu";
import { Check, ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

export interface FilterOption {
  value: string;
  label: string;
  count: number;
  /** Shown before the label, e.g. the level's colour dot. */
  marker?: ReactNode;
  /** Secondary detail on the right, e.g. "1 up · 0 down". */
  detail?: ReactNode;
}

/**
 * A dropdown of checkboxes. The menu stays open while ticking, so several values can be
 * picked in one go; the trigger summarises what is selected.
 */
export function FilterMenu({
  label,
  options,
  selected,
  onChange,
}: {
  label: string;
  options: FilterOption[];
  selected: string[];
  onChange: (next: string[]) => void;
}) {
  const chosen = options.filter((o) => selected.includes(o.value));
  const summary = chosen.length === 0 ? "All" : chosen.length === 1 ? chosen[0].label : `${chosen.length} selected`;

  const toggle = (value: string, on: boolean) => onChange(on ? [...selected, value] : selected.filter((v) => v !== value));

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="outline"
            className={cn("h-9 gap-1.5 rounded-lg px-3", chosen.length > 0 && "border-primary/40 bg-primary-soft text-primary hover:bg-primary-soft")}
          />
        }
      >
        <span className={cn(chosen.length ? "text-primary/80" : "text-muted-foreground")}>{label}:</span>
        <span className="max-w-40 truncate font-medium">{summary}</span>
        <ChevronDown className="size-4 opacity-60" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72 p-1">
        {options.map((option) => {
          const checked = selected.includes(option.value);
          return (
            <MenuPrimitive.CheckboxItem
              key={option.value}
              checked={checked}
              onCheckedChange={(on) => toggle(option.value, on)}
              disabled={option.count === 0 && !checked}
              className="flex cursor-default items-center gap-2.5 rounded-md px-2 py-1.5 text-sm outline-none select-none data-disabled:opacity-40 data-highlighted:bg-accent"
            >
              <span
                aria-hidden
                className={cn(
                  "grid size-4 shrink-0 place-items-center rounded-[4px] border transition-colors duration-100",
                  checked ? "border-primary bg-primary text-primary-foreground" : "border-input bg-background",
                )}
              >
                <MenuPrimitive.CheckboxItemIndicator>
                  <Check className="size-3" strokeWidth={3} />
                </MenuPrimitive.CheckboxItemIndicator>
              </span>
              {option.marker}
              <span className="min-w-0 flex-1 truncate">{option.label}</span>
              {option.detail && <span className="text-xs text-muted-foreground tabular">{option.detail}</span>}
              <span className="w-5 text-right text-xs text-muted-foreground tabular">{option.count}</span>
            </MenuPrimitive.CheckboxItem>
          );
        })}
        {chosen.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <MenuPrimitive.Item onClick={() => onChange([])} className="cursor-default rounded-md px-2 py-1.5 text-sm text-muted-foreground outline-none select-none data-highlighted:bg-accent data-highlighted:text-foreground">
              Clear {label.toLowerCase()}
            </MenuPrimitive.Item>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
