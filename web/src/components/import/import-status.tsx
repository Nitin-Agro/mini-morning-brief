import { CheckCircle2, Clock, Loader2, XCircle, type LucideIcon } from "lucide-react";
import type { ImportJob, ImportStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

const STATUS: Record<ImportStatus, { label: string; className: string; icon: LucideIcon; spin?: boolean }> = {
  queued: { label: "Queued", className: "bg-secondary text-muted-foreground", icon: Clock },
  running: { label: "Running", className: "bg-primary-soft text-primary", icon: Loader2, spin: true },
  succeeded: { label: "Succeeded", className: "bg-up-soft text-up", icon: CheckCircle2 },
  failed: { label: "Failed", className: "bg-critical-soft text-critical", icon: XCircle },
};

export const importDateTime = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export const importSource = (job: Pick<ImportJob, "trigger">) => (job.trigger === "cli" ? "Python importer" : "Web upload");

/** Status as icon + word, so it never relies on colour alone. */
export function StatusBadge({ status }: { status: ImportStatus }) {
  const { label, className, icon: Icon, spin } = STATUS[status];
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full py-0.5 pr-2 pl-1.5 text-xs font-medium", className)}>
      <Icon className={cn("size-3.5", spin && "animate-spin")} aria-hidden />
      {label}
    </span>
  );
}
