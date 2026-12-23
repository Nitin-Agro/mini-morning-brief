import type { Metadata } from "next";
import { Suspense } from "react";
import { BriefView } from "@/components/brief/brief-view";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Brief" };

export default function BriefPage() {
  return (
    <Suspense fallback={<Skeleton className="h-64 w-full rounded-xl" />}>
      <BriefView />
    </Suspense>
  );
}
