"use client";

import { ArrowRight, CheckCircle2, Table2, Upload, XCircle } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ErrorState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { ImportJobDetail, ImportStatus } from "@/lib/types";
import { useImportJob } from "@/lib/queries";
import { cn } from "@/lib/utils";
import { importDateTime, importSource, StatusBadge } from "./import-status";
import { PageTrail } from "./page-trail";

const EASE = [0.23, 1, 0.32, 1] as const;
const STEPS = ["Uploaded", "Validating and saving", "Done"] as const;

function Steps({ status }: { status: ImportStatus }) {
  const current = status === "queued" ? 0 : status === "running" ? 1 : 2;
  return (
    <ol className="grid grid-cols-3 gap-2" aria-label="Progress">
      {STEPS.map((label, i) => {
        const done = i < current || (i === current && (status === "succeeded" || status === "failed"));
        const failed = status === "failed" && i === 2;
        return (
          <li key={label} className="grid gap-2">
            <div className="h-1 overflow-hidden rounded-full bg-secondary">
              <motion.div
                className={cn("h-full rounded-full", failed ? "bg-critical" : "bg-primary")}
                initial={false}
                animate={{ width: done ? "100%" : i === current ? "55%" : "0%" }}
                transition={{ duration: 0.4, ease: EASE }}
              />
            </div>
            <span className={cn("text-xs", i <= current ? "text-foreground" : "text-muted-foreground")}>{failed ? "Failed" : label}</span>
          </li>
        );
      })}
    </ol>
  );
}

function SkippedRows({ job }: { job: ImportJobDetail }) {
  const caption = "Skipped rows, with the reason each one was left out";
  return (
    <div className="overflow-hidden rounded-xl border bg-card shadow-xs">
      <ul className="divide-y sm:hidden">
        {job.skipped.map((row) => (
          <li key={`${row.line}-${row.reason}`} className="grid gap-0.5 px-4 py-3 text-sm">
            <span className="font-medium">
              Line {row.line} · {row.symbol || "—"} <span className="font-normal text-muted-foreground tabular">{row.date}</span>
            </span>
            <span className="text-muted-foreground">{row.reason}</span>
          </li>
        ))}
      </ul>
      <table className="hidden w-full text-sm sm:table">
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
          <tr className="border-b">
            <th className="px-4 py-2 font-medium">Line</th>
            <th className="px-4 py-2 font-medium">Symbol</th>
            <th className="px-4 py-2 font-medium">Date</th>
            <th className="px-4 py-2 font-medium">Reason</th>
          </tr>
        </thead>
        <tbody>
          {job.skipped.map((row) => (
            <tr key={`${row.line}-${row.reason}`} className="border-b last:border-b-0">
              <td className="px-4 py-2 tabular">{row.line}</td>
              <td className="px-4 py-2 font-medium">{row.symbol || "—"}</td>
              <td className="px-4 py-2 whitespace-nowrap tabular">{row.date || "—"}</td>
              <td className="px-4 py-2 text-muted-foreground">{row.reason}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function outcome(job: ImportJobDetail): string {
  const saved = job.rowsInserted + job.rowsUpdated;
  if (saved === 0) return `All ${job.rowsUnchanged} valid rows were already saved. Nothing changed.`;
  const parts = [job.rowsInserted && `${job.rowsInserted} new`, job.rowsUpdated && `${job.rowsUpdated} updated`].filter(Boolean).join(" and ");
  return `Saved ${parts} ${saved === 1 ? "row" : "rows"}. The brief now uses this data.`;
}

function JobDetail({ job }: { job: ImportJobDetail }) {
  const active = job.status === "queued" || job.status === "running";
  const stats = [
    ["Read", job.rowsRead],
    ["New", job.rowsInserted],
    ["Updated", job.rowsUpdated],
    ["Unchanged", job.rowsUnchanged],
    ["Skipped", job.rowsSkipped],
  ] as const;

  return (
    <motion.div
      initial={{ opacity: 0, transform: "translateY(6px)" }}
      animate={{ opacity: 1, transform: "translateY(0px)" }}
      transition={{ duration: 0.22, ease: EASE }}
      aria-live="polite"
      className="grid gap-6"
    >
      {/* Progress matters only while the job runs; afterwards the result takes its place. */}
      {active && (
        <div className="rounded-xl border bg-card p-5 shadow-xs">
          <Steps status={job.status} />
        </div>
      )}

      {job.status === "failed" && (
        <p role="alert" className="flex items-start gap-2.5 rounded-xl border border-critical/20 bg-critical-soft p-4 text-sm text-critical">
          <XCircle className="mt-0.5 size-4 shrink-0" /> {job.error ?? "The import failed."}
        </p>
      )}

      {job.status === "succeeded" && (
        <section aria-label="Result" className="overflow-hidden rounded-xl border bg-card shadow-xs">
          <p className="flex items-center gap-2.5 border-b px-5 py-3.5 text-sm">
            <CheckCircle2 className="size-4 shrink-0 text-up" aria-hidden />
            {outcome(job)}
          </p>
          <dl className="divide-y sm:grid sm:grid-cols-5 sm:divide-x sm:divide-y-0">
            {stats.map(([label, value]) => (
              <div key={label} className="flex items-baseline justify-between px-5 py-2.5 sm:block sm:py-3.5">
                <dt className="text-sm text-muted-foreground sm:text-xs">{label}</dt>
                <dd className={cn("font-semibold tracking-tight tabular sm:mt-0.5 sm:text-xl", label === "Skipped" && value > 0 && "text-caution-ink")}>{value}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {job.status === "succeeded" && job.skipped.length > 0 && (
        <section aria-labelledby="skipped-heading" className="grid gap-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 id="skipped-heading" className="font-semibold">
                Skipped rows
              </h2>
              <p className="text-sm text-muted-foreground">These rows were left out. Everything else was saved.</p>
            </div>
            {job.hasFile && (
              <Button variant="outline" className="gap-1.5" render={<Link href={`/import/review?from=${job.id}`} />}>
                <Table2 /> Repair and re-import
              </Button>
            )}
          </div>
          <SkippedRows job={job} />
        </section>
      )}
    </motion.div>
  );
}

/** What to do next, in the page header where the eye starts. */
function JobActions({ job }: { job: ImportJobDetail }) {
  if (job.status === "succeeded") {
    return (
      <div className="flex gap-2">
        <Button variant="outline" render={<Link href="/watchlist" />}>
          Watchlist
        </Button>
        <Button render={<Link href="/brief" />} className="gap-1.5">
          View the brief <ArrowRight />
        </Button>
      </div>
    );
  }
  if (job.status === "failed") {
    return (
      <div className="flex gap-2">
        <Button variant={job.hasFile ? "outline" : "default"} render={<Link href="/import" />} className="gap-1.5">
          <Upload /> Upload another file
        </Button>
        {job.hasFile && (
          <Button render={<Link href={`/import/review?from=${job.id}`} />} className="gap-1.5">
            <Table2 /> Repair and re-import
          </Button>
        )}
      </div>
    );
  }
  return null;
}

export function ImportJobView() {
  const params = useParams<{ id: string }>();
  const parsed = Number(params.id);
  const id = Number.isInteger(parsed) && parsed > 0 ? parsed : null;
  const job = useImportJob(id);
  const label = id ? `Import #${id}` : "Import";

  return (
    <div className="grid gap-6">
      <PageTrail current={label} />

      {id === null ? (
        <ErrorState error={new Error("This import link isn't valid.")} title="Import not found" action={<Button render={<Link href="/import" />}>Back to imports</Button>} />
      ) : job.data ? (
        <>
          <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-3">
                <h1 className="truncate text-2xl font-semibold tracking-tight sm:text-3xl">{job.data.fileName ?? "CSV upload"}</h1>
                <StatusBadge status={job.data.status} />
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                {importSource(job.data)} · {importDateTime.format(new Date(job.data.startedAt))}
              </p>
            </div>
            <JobActions job={job.data} />
          </header>
          <JobDetail job={job.data} />
        </>
      ) : job.error ? (
        <ErrorState
          error={job.error}
          title="That import couldn't be loaded"
          onRetry={() => job.refetch()}
          action={
            <Button variant="outline" render={<Link href="/import" />}>
              Back to imports
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4">
          <Skeleton className="h-9 w-64" />
          <Skeleton className="h-48 rounded-xl" />
        </div>
      )}
    </div>
  );
}
