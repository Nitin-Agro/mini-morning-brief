import type { Metadata } from "next";
import { Suspense } from "react";
import { ImportView } from "@/components/import/import-view";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Import" };

export default function ImportPage() {
  return (
    <Suspense fallback={<Skeleton className="h-64 w-full rounded-xl" />}>
      <ImportView />
    </Suspense>
  );
}
