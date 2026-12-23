import { NextResponse, type NextRequest } from "next/server";

const SESSION_COOKIE = "mmb_session";
const PROTECTED = ["/brief", "/watchlist", "/import"];

/**
 * Optimistic routing only: it checks that a session cookie exists, not that it is valid.
 * The API verifies the token on every request, and the client clears a stale cookie on 401.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const hasSession = request.cookies.has(SESSION_COOKIE);

  if (pathname === "/") {
    return NextResponse.redirect(new URL(hasSession ? "/brief" : "/login", request.url));
  }
  if (!hasSession && PROTECTED.some((path) => pathname.startsWith(path))) {
    const login = new URL("/login", request.url);
    login.searchParams.set("next", pathname + search);
    return NextResponse.redirect(login);
  }
  if (hasSession && pathname === "/login") {
    return NextResponse.redirect(new URL("/brief", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/login", "/brief/:path*", "/watchlist/:path*", "/import/:path*"],
};
