"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { EmptyState, ErrorState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { sheetFromCsv } from "@/lib/csv-sheet";
import { clearImportDraft, getImportDraft } from "@/lib/import-draft";
import { useImportFile, useUploadImport } from "@/lib/queries";
import { PageTrail } from "./page-trail";
import { SheetEditor } from "./sheet-editor";

const noop = () => () => {};

function Editor({ fileName, content }: { fileName: string; content: string }) {
  const router = useRouter();
  const upload = useUploadImport();
  const sheet = useMemo(() => sheetFromCsv(content), [content]);

  const notices = [
    sheet.missingColumns.length > 0 &&
      `The file has no ${sheet.missingColumns.join(", ")} ${sheet.missingColumns.length === 1 ? "column" : "columns"}. Those cells start empty, so fill them in before importing.`,
    sheet.extraColumns.length > 0 && `Ignored ${sheet.extraColumns.length === 1 ? "column" : "columns"} the import doesn't use: ${sheet.extraColumns.join(", ")}.`,
  ].filter((n): n is string => Boolean(n));

  const onImport = (csv: string) =>
    upload.mutate(new File([csv], fileName, { type: "text/csv" }), {
      onSuccess: (job) => {
        clearImportDraft();
        router.push(`/import/${job.id}`);
      },
      onError: (error) => toast.error(error.message),
    });

  return <SheetEditor fileName={fileName} initialRows={sheet.rows} notices={notices} importing={upload.isPending || upload.isSuccess} onImport={onImport} />;
}

export function ImportReviewView() {
  const params = useSearchParams();
  const fromParam = Number(params.get("from"));
  const fromJob = Number.isInteger(fromParam) && fromParam > 0 ? fromParam : null;

  const stored = useImportFile(fromJob);
  // The draft lives in the browser only; on the server there is none yet.
  const draft = useSyncExternalStore(noop, getImportDraft, () => undefined);

  const source = fromJob ? stored.data : draft;
  const fileName = source?.fileName ?? (fromJob ? `Import #${fromJob}` : "Review file");

  let body: React.ReactNode;
  if (fromJob && stored.error) {
    body = (
      <ErrorState
        error={stored.error}
        title="That file couldn't be opened"
        action={
          <Button variant="outline" render={<Link href={`/import/${fromJob}`} />}>
            Back to the import
          </Button>
        }
      />
    );
  } else if ((fromJob && stored.isPending) || draft === undefined) {
    body = <Skeleton className="h-[min(62dvh,640px)] rounded-xl" />;
  } else if (!source) {
    body = (
      <EmptyState title="No file to review" action={<Button render={<Link href="/import" />}>Choose a file</Button>}>
        Choose a CSV on the Import page and it opens here as a sheet.
      </EmptyState>
    );
  } else {
    body = <Editor key={`${fromJob ?? "draft"}:${source.fileName}`} fileName={source.fileName} content={source.content} />;
  }

  return (
    <div className="grid gap-6">
      <PageTrail current="Review" backHref={fromJob ? `/import/${fromJob}` : "/import"} backLabel={fromJob ? "Back to the import" : "Back to imports"} />
      <header>
        <h1 className="truncate text-2xl font-semibold tracking-tight sm:text-3xl">{fileName}</h1>
        <p className="mt-1 text-sm text-muted-foreground">Fix problems in place, add or remove rows, then import. Nothing is saved until you import.</p>
      </header>
      {body}
    </div>
  );
}
