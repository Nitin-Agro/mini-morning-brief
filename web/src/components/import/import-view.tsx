"use client";

import { ChevronRight, Download, FileSpreadsheet, Loader2, Terminal, Upload } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useRef, useState, type DragEvent } from "react";
import { toast } from "sonner";
import { Pager } from "@/components/pager";
import { EmptyState, ErrorState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { setImportDraft } from "@/lib/import-draft";
import { useImports } from "@/lib/queries";
import { cn } from "@/lib/utils";
import { importDateTime, importSource, StatusBadge } from "./import-status";

const MAX_BYTES = 4 * 1024 * 1024;
const HISTORY_COLUMNS = "md:grid-cols-[minmax(0,1fr)_7.5rem_3.5rem_3.5rem_4rem_8rem_1rem]";

function Dropzone({ onFile, busy }: { onFile: (file: File) => void; busy: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const accept = (file: File | undefined) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".csv")) return toast.error("Choose a .csv file.");
    if (file.size > MAX_BYTES) return toast.error("That file is larger than 4 MB.");
    onFile(file);
  };

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    if (!busy) accept(event.dataTransfer.files[0]);
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      className={cn(
        "flex flex-col items-center gap-4 rounded-xl border-2 border-dashed bg-card px-6 py-10 text-center transition-colors duration-150",
        dragging && "border-primary bg-primary-soft/50",
      )}
    >
      <span className="grid size-11 place-items-center rounded-full bg-primary-soft text-primary">
        {busy ? <Loader2 className="size-5 animate-spin" /> : <Upload className="size-5" />}
      </span>
      <div>
        <p className="font-medium">{busy ? "Opening…" : "Drop a CSV file here"}</p>
        <p className="mt-1 text-sm text-muted-foreground">Columns: date, symbol, name, sector, open, high, low, close, volume. Up to 4 MB.</p>
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        <Button onClick={() => input.current?.click()} disabled={busy} className="gap-2">
          <FileSpreadsheet /> Choose file
        </Button>
        <Button variant="outline" className="gap-2" render={<a href="/sample-prices.csv" download="sample-prices.csv" />}>
          <Download /> Download the sample file
        </Button>
      </div>
      <input
        ref={input}
        type="file"
        accept=".csv,text/csv"
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          accept(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </div>
  );
}

function History({ page, onPage }: { page: number; onPage: (p: number) => void }) {
  const { data, error, isPending, refetch, isFetching } = useImports(page);

  if (isPending) return <Skeleton className="h-48 rounded-xl" />;
  if (error && !data) return <ErrorState error={error} onRetry={() => refetch()} title="Import history didn't load" />;
  if (!data || data.meta.total === 0) {
    return <EmptyState title="No imports yet">Upload a file above to load prices.</EmptyState>;
  }

  return (
    <section className="grid gap-3" aria-labelledby="history-heading">
      <h2 id="history-heading" className="font-semibold">
        History
      </h2>
      <div className="overflow-hidden rounded-xl border bg-card shadow-xs">
        <div aria-hidden className={cn("hidden gap-x-4 border-b bg-muted/50 px-4 py-2 text-xs font-medium text-muted-foreground md:grid", HISTORY_COLUMNS)}>
          <span>File</span>
          <span>Status</span>
          <span className="text-right">Read</span>
          <span className="text-right">New</span>
          <span className="text-right">Skipped</span>
          <span>Started</span>
          <span />
        </div>
        <ul className="divide-y">
          {data.data.map((job) => {
            const SourceIcon = job.trigger === "cli" ? Terminal : Upload;
            return (
              <li key={job.id}>
                {/* The whole row is one link: click, middle-click or open in a new tab all work. */}
                <Link
                  href={`/import/${job.id}`}
                  className={cn(
                    "group grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 gap-y-1 px-4 py-3 text-sm outline-none transition-colors duration-150 hover-pointer:hover:bg-muted/50 focus-visible:bg-muted/60 md:gap-x-4",
                    HISTORY_COLUMNS,
                  )}
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary">
                      <FileSpreadsheet className="size-4" aria-hidden />
                    </span>
                    <span className="grid min-w-0">
                      <span className="truncate font-medium">{job.fileName ?? "CSV upload"}</span>
                      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <SourceIcon className="size-3" aria-hidden />#{job.id} · {importSource(job)}
                      </span>
                    </span>
                  </span>
                  <span className="justify-self-end md:justify-self-start">
                    <StatusBadge status={job.status} />
                  </span>
                  <span className="hidden text-right tabular md:block">{job.rowsRead}</span>
                  <span className="hidden text-right tabular md:block">{job.rowsInserted}</span>
                  <span className={cn("hidden text-right tabular md:block", job.rowsSkipped > 0 && "font-medium text-caution-ink")}>{job.rowsSkipped}</span>
                  <span className="hidden text-muted-foreground tabular md:block">{importDateTime.format(new Date(job.startedAt))}</span>
                  <ChevronRight className="size-4 text-muted-foreground transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden />
                  {/* Phones: the counts on one line under the file. */}
                  <span className="col-span-3 pl-12 text-xs text-muted-foreground tabular md:hidden">
                    {job.rowsRead} read · {job.rowsInserted} new · {job.rowsSkipped} skipped · {importDateTime.format(new Date(job.startedAt))}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
      <Pager meta={data.meta} label="Import history pages" busy={isFetching} onPageChange={onPage} />
    </section>
  );
}

export function ImportView() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const page = Math.max(1, Number(params.get("page")) || 1);
  const [reading, setReading] = useState(false);

  const setPage = (next: number) => router.replace(next > 1 ? `${pathname}?page=${next}` : pathname, { scroll: false });

  // A chosen file opens as a sheet first, so problems can be fixed before anything is imported.
  const onFile = async (file: File) => {
    setReading(true);
    try {
      setImportDraft({ fileName: file.name, content: await file.text() });
      router.push("/import/review");
    } catch {
      toast.error("That file couldn't be read.");
    } finally {
      // Reset now: this page is kept alive in the background and must be ready when you come back.
      setReading(false);
    }
  };

  return (
    <div className="grid gap-8">
      <section>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Import prices</h1>
        <p className="mt-1 text-sm text-muted-foreground">Choose a file to review it as a sheet, fix any problems, then import it as a background job.</p>
      </section>

      <Dropzone onFile={onFile} busy={reading} />

      <History page={page} onPage={setPage} />
    </div>
  );
}
