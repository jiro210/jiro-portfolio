/**
 * Vercel Routing Middleware: the cinematic story is the home page.
 * `/` and `/vi` show /story; the classic home stays reachable at `/?classic=1` and editable at `/?edit=1`.
 * (A static `index.html` wins over plain rewrites, which is why this runs as middleware.)
 */
import { rewrite } from '@vercel/edge';

export const config = { matcher: ['/', '/vi', '/vi/'] };

export default function middleware(request: Request) {
  const url = new URL(request.url);
  if (url.searchParams.has('edit') || url.searchParams.has('classic')) return;   // pass through to the classic page
  return rewrite(new URL(url.pathname.startsWith('/vi') ? '/vi/story/' : '/story/', url));
}
