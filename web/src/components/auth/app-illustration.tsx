"use client";

import { ArrowUpRight } from "lucide-react";
import { motion } from "motion/react";
import { cn } from "@/lib/utils";

const EASE = [0.23, 1, 0.32, 1] as const;

function Chip({ tone, children }: { tone: "critical" | "caution" | "info"; children: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-5 items-center gap-1 rounded-full px-2 text-[0.65rem] font-medium",
        tone === "critical" && "bg-critical-soft text-critical",
        tone === "caution" && "bg-caution-soft text-caution-ink",
        tone === "info" && "bg-info-soft text-info",
      )}
    >
      <span
        className={cn(
          "size-1 rounded-full",
          tone === "critical" && "bg-critical",
          tone === "caution" && "bg-caution",
          tone === "info" && "bg-info",
        )}
      />
      {children}
    </span>
  );
}

function MiniCard({
  symbol,
  name,
  price,
  change,
  level,
  flags,
  marker,
  className,
}: {
  symbol: string;
  name: string;
  price: string;
  change: string;
  level: "critical" | "caution";
  flags: [tone: "critical" | "caution" | "info", label: string][];
  marker: number;
  className?: string;
}) {
  return (
    <div className={cn("relative overflow-hidden rounded-xl border bg-card p-4 shadow-[0_20px_50px_-24px_oklch(0.3_0.1_262/0.35)]", className)}>
      <span className={cn("absolute inset-y-0 left-0 w-[3px]", level === "critical" ? "bg-critical" : "bg-caution")} />
      <div className="flex items-start justify-between">
        <div>
          <p className="text-[0.8rem] font-semibold">{symbol}</p>
          <p className="text-[0.65rem] text-muted-foreground">{name}</p>
        </div>
        <span className="inline-flex items-center gap-0.5 rounded-md bg-up-soft px-1.5 py-0.5 text-[0.7rem] font-semibold text-up tabular">
          <ArrowUpRight className="size-3" />
          {change}
        </span>
      </div>
      <p className="mt-3 text-xl font-semibold tracking-tight tabular">{price}</p>
      <div className="relative mt-3 h-1 rounded-full bg-secondary">
        <div className="absolute inset-y-0 left-0 rounded-full bg-primary/25" style={{ width: `${marker}%` }} />
        <span className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-card bg-primary" style={{ left: `${marker}%` }} />
      </div>
      <div className="mt-3 flex flex-wrap gap-1">
        {flags.map(([tone, label]) => (
          <Chip key={label} tone={tone}>
            {label}
          </Chip>
        ))}
      </div>
    </div>
  );
}

/** Decorative preview of the brief, built from the same visual language as the real cards. */
export function AppIllustration() {
  return (
    <div aria-hidden className="relative mx-auto h-[420px] w-full max-w-[440px] select-none">
      <motion.div
        className="absolute top-0 left-0 w-[260px] rounded-xl border bg-card/90 p-3 shadow-sm backdrop-blur"
        initial={{ opacity: 0, transform: "translateY(12px)" }}
        animate={{ opacity: 1, transform: "translateY(0px)" }}
        transition={{ duration: 0.5, delay: 0.1, ease: EASE }}
      >
        <p className="text-[0.65rem] text-muted-foreground">Data as of 17 Dec 2026</p>
        <div className="mt-2 grid grid-cols-4 gap-1.5 text-center">
          {[
            ["1", "Critical", "text-critical"],
            ["1", "Caution", "text-caution-ink"],
            ["0", "Info", "text-info"],
            ["4", "None", "text-muted-foreground"],
          ].map(([n, label, tone]) => (
            <div key={label} className="rounded-md bg-secondary/70 py-1.5">
              <p className={cn("text-sm font-semibold tabular", tone)}>{n}</p>
              <p className="text-[0.6rem] text-muted-foreground">{label}</p>
            </div>
          ))}
        </div>
      </motion.div>

      <motion.div
        className="absolute top-[84px] right-0 w-[290px]"
        initial={{ opacity: 0, transform: "translateY(16px)" }}
        animate={{ opacity: 1, transform: "translateY(0px)" }}
        transition={{ duration: 0.55, delay: 0.2, ease: EASE }}
      >
        <MiniCard
          symbol="FALCONIT"
          name="Falcon Infotech Ltd"
          price="₹1,636.92"
          change="5.78%"
          level="critical"
          marker={100}
          flags={[
            ["critical", "Large move"],
            ["info", "New 20-day high"],
          ]}
        />
      </motion.div>

      <motion.div
        className="absolute top-[262px] left-0 w-[280px]"
        initial={{ opacity: 0, transform: "translateY(16px)" }}
        animate={{ opacity: 1, transform: "translateY(0px)" }}
        transition={{ duration: 0.55, delay: 0.3, ease: EASE }}
      >
        <MiniCard
          symbol="ALPHAENG"
          name="Alpha Engineering Ltd"
          price="₹1,412.71"
          change="3.20%"
          level="caution"
          marker={92}
          flags={[
            ["caution", "Notable move"],
            ["caution", "Volume spike"],
          ]}
        />
      </motion.div>
    </div>
  );
}
