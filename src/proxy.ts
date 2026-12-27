import { NextResponse, type NextRequest } from "next/server";

const SESSION_COOKIE_NAME = "lodbod_session";

const PUBLIC_EXACT_PATHS = new Set([
  "/login",
  "/register",
  "/verifyEmail",
  "/verifyNumber",
  "/verifyUsername",
  "/forgotPassword",
  "/resetPassword",
  "/setPassword",
  "/privacy-policy",
  "/favicon.ico",
  "/faviconlodbod.png",
  "/logo192.png",
  "/logo512.png",
  "/manifest.json",
  "/robots.txt",
  "/Order_Template.csv",
  "/Order_Template_By_Admin.csv",
]);

const PUBLIC_PREFIXES = ["/_next/", "/api/", "/images/"];

function hasSessionCookie(request: NextRequest): boolean {
  const val = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!val) return false;
  const dotIdx = val.indexOf(".");
  return dotIdx > 10 && dotIdx < val.length - 10;
}

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (PUBLIC_PREFIXES.some((p) => pathname.startsWith(p))) {
    return NextResponse.next();
  }

  if (/\.(?:png|jpg|jpeg|gif|svg|ico|csv|webp|json|txt|css|js|map)$/i.test(pathname)) {
    return NextResponse.next();
  }

  const authenticated = hasSessionCookie(request);

  if (pathname === "/") {
    if (!authenticated) {
      return NextResponse.rewrite(new URL("/login", request.url));
    }
    return NextResponse.next();
  }

  if (PUBLIC_EXACT_PATHS.has(pathname)) {
    return NextResponse.next();
  }

  if (!authenticated) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", `${pathname}${search}`);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image).*)"],
};
