import { NextResponse, type NextRequest } from 'next/server';
import { canonicalRedirect } from './lib/edge';

export function middleware(req: NextRequest) {
  const to = canonicalRedirect(req.nextUrl, req.headers.get('x-itv-edge-key'), { EDGE_PROXY_SECRET: process.env.EDGE_PROXY_SECRET, PUBLIC_ORIGIN: process.env.PUBLIC_ORIGIN });
  return to ? NextResponse.redirect(to, 308) : NextResponse.next();
}

export const config = {
  runtime: 'nodejs',
  matcher: ['/((?!_next/static|_next/image).*)'],
};
