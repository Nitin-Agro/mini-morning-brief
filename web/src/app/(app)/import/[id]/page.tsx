import type { Metadata } from "next";
import { Suspense } from "react";
import { ImportJobView } from "@/components/import/import-job-view";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Import details" };

export default function ImportJobPage() {
  return (
    <Suspense fallback={<Skeleton className="h-64 w-full rounded-xl" />}>
      <ImportJobView />
    </Suspense>
  );
}
