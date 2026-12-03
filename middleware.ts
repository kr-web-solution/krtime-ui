import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/** Strip legacy /en and /ta prefixes. */
export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const match = pathname.match(/^\/(en|ta)(\/.*)?$/);
  if (match) {
    const url = request.nextUrl.clone();
    url.pathname = match[2] && match[2].length > 0 ? match[2] : "/";
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/en", "/en/:path*", "/ta", "/ta/:path*"],
};
