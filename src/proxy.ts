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

const SECURITY_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(self)",
  "Content-Security-Policy":
    "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data: https:; connect-src 'self' https: ws: wss:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
};

function withSecurityHeaders(res: NextResponse): NextResponse {
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
    res.headers.set(k, v);
  }
  return res;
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
      return withSecurityHeaders(NextResponse.rewrite(new URL("/login", request.url)));
    }
    return withSecurityHeaders(NextResponse.next());
  }

  if (PUBLIC_EXACT_PATHS.has(pathname)) {
    return withSecurityHeaders(NextResponse.next());
  }

  if (!authenticated) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", `${pathname}${search}`);
    return withSecurityHeaders(NextResponse.redirect(loginUrl));
  }

  return withSecurityHeaders(NextResponse.next());
}

export const config = {
  matcher: ["/((?!_next/static|_next/image).*)"],
};
