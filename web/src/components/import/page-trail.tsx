import { ArrowLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

/** Back button plus breadcrumb, for pages one level below Import. */
export function PageTrail({ current, backHref = "/import", backLabel = "Back to imports" }: { current: string; backHref?: string; backLabel?: string }) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <Button variant="outline" size="icon" render={<Link href={backHref} aria-label={backLabel} />}>
        <ArrowLeft />
      </Button>
      <nav aria-label="Breadcrumb" className="min-w-0">
        <ol className="flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
          <li>
            <Link href="/import" className="rounded-sm outline-none transition-colors duration-150 hover-pointer:hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
              Import
            </Link>
          </li>
          <li aria-hidden>
            <ChevronRight className="size-3.5" />
          </li>
          <li aria-current="page" className="truncate font-medium text-foreground">
            {current}
          </li>
        </ol>
      </nav>
    </div>
  );
}
