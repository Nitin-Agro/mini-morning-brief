import type { Metadata } from "next";
import { Suspense } from "react";
import { ImportReviewView } from "@/components/import/import-review-view";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Review file" };

export default function ImportReviewPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full rounded-xl" />}>
      <ImportReviewView />
    </Suspense>
  );
}
