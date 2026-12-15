import { NextResponse, type NextRequest } from "next/server";
import {
  ADMIN_SESSION_COOKIE,
  verifyAdminSessionToken,
} from "@/lib/auth-edge";
import { isBlockedBotUserAgent, isBlockedProbePath } from "@/lib/bot-guard";

const NO_INDEX_HEADER =
  "noindex, nofollow, noarchive, nosnippet, noimageindex";

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  // Layer B: Immediately drop common recon/scanner probe paths with silent 404
  if (isBlockedProbePath(pathname)) {
    return new NextResponse(null, {
      status: 404,
      headers: {
        "Cache-Control": "no-store",
        "X-Robots-Tag": NO_INDEX_HEADER,
      },
    });
  }

  // Layer B: Block automated crawlers, scrapers, headless bots & scanners at Edge
  if (isBlockedBotUserAgent(request.headers.get("user-agent"))) {
    return new NextResponse(null, {
      status: 403,
      headers: {
        "Cache-Control": "no-store",
        "X-Robots-Tag": NO_INDEX_HEADER,
      },
    });
  }

  // Defense-in-depth Layer 1: Protect all /api/admin/* endpoints
  if (pathname.startsWith("/api/admin")) {
    const sessionCookie = request.cookies.get(ADMIN_SESSION_COOKIE)?.value;
    const session = await verifyAdminSessionToken(sessionCookie);
    if (!session) {
      return NextResponse.json(
        { error: "Unauthorized. Admin session required." },
        {
          status: 401,
          headers: { "X-Robots-Tag": NO_INDEX_HEADER },
        }
      );
    }
    const res = NextResponse.next();
    res.headers.set("X-Robots-Tag", NO_INDEX_HEADER);
    return res;
  }

  // Defense-in-depth Layer 1: Protect all /admin/* pages
  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    const sessionCookie = request.cookies.get(ADMIN_SESSION_COOKIE)?.value;
    const session = await verifyAdminSessionToken(sessionCookie);
    if (!session) {
      const loginUrl = new URL("/login", request.url);
      if (pathname !== "/admin" || search) {
        loginUrl.searchParams.set("next", `${pathname}${search}`);
      }
      return NextResponse.redirect(loginUrl);
    }
    const res = NextResponse.next();
    res.headers.set("X-Robots-Tag", NO_INDEX_HEADER);
    return res;
  }

  // Redirect already authenticated admin away from /login
  if (pathname === "/login") {
    const sessionCookie = request.cookies.get(ADMIN_SESSION_COOKIE)?.value;
    const session = await verifyAdminSessionToken(sessionCookie);
    if (session) {
      return NextResponse.redirect(new URL("/admin", request.url));
    }
  }

  const response = NextResponse.next();
  response.headers.set("X-Robots-Tag", NO_INDEX_HEADER);
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|robots\\.txt|icon\\.svg).*)"],
};
