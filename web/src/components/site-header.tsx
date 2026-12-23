"use client";

import { LogOut } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense } from "react";
import { toast } from "sonner";
import { Logo } from "@/components/logo";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useLogout, useMe } from "@/lib/queries";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/brief", label: "Brief" },
  { href: "/watchlist", label: "Watchlist" },
  { href: "/import", label: "Import" },
] as const;

function initials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

function UserMenu() {
  const { data: user } = useMe();
  const logout = useLogout();
  const router = useRouter();

  const signOut = () =>
    logout.mutate(undefined, {
      onSuccess: () => router.replace("/login"),
      onError: () => toast.error("Couldn't sign out. Try again."),
    });

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Account menu"
        className="pressable grid size-8 place-items-center rounded-full bg-primary-soft text-xs font-semibold text-primary outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {user ? initials(user.name) : ""}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex flex-col gap-0.5">
            <span className="truncate text-foreground">{user?.name ?? "…"}</span>
            <span className="truncate font-normal">{user?.email}</span>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={signOut} disabled={logout.isPending}>
          <LogOut /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Pure so it can also render, unhighlighted, while the current path is still streaming in. */
function NavLinks({ pathname }: { pathname: string | null }) {
  return (
    <nav aria-label="Main" className="flex h-full items-center gap-1">
      {NAV.map(({ href, label }) => {
        const active = pathname?.startsWith(href) ?? false;
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative flex h-full items-center px-3 text-sm font-medium transition-colors duration-150 outline-none focus-visible:text-primary",
              active ? "text-foreground" : "text-muted-foreground hover-pointer:hover:text-foreground",
            )}
          >
            {label}
            {active && (
              <motion.span
                layoutId="nav-underline"
                className="absolute inset-x-3 -bottom-px h-0.5 rounded-full bg-primary"
                transition={{ type: "spring", duration: 0.3, bounce: 0.1 }}
              />
            )}
          </Link>
        );
      })}
    </nav>
  );
}

function MainNav() {
  return <NavLinks pathname={usePathname()} />;
}

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b bg-card/80 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-4 sm:px-6">
        <Link href="/brief" aria-label="Morning Brief home" className="flex items-center rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          <Logo className="[&>span:last-child]:hidden sm:[&>span:last-child]:inline" />
        </Link>

        <Suspense fallback={<NavLinks pathname={null} />}>
          <MainNav />
        </Suspense>

        <div className="ml-auto">
          <UserMenu />
        </div>
      </div>
    </header>
  );
}
