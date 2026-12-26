import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"

export function middleware(request: NextRequest) {
  const token = request.cookies.get("token")?.value || request.headers.get("authorization")
  // fallback: check localStorage not available in middleware; rely on cookie
  const isAuthPage = request.nextUrl.pathname.startsWith("/login") || request.nextUrl.pathname.startsWith("/register")
  const isProtected = request.nextUrl.pathname.startsWith("/chat")

  if (isProtected && !token) {
    // token may be in localStorage; can't read here. Allow client guard to handle.
    return NextResponse.next()
  }
  if (isAuthPage && token) {
    return NextResponse.redirect(new URL("/chat", request.url))
  }
  return NextResponse.next()
}

export const config = {
  matcher: ["/", "/chat/:path*", "/login", "/register"],
}
