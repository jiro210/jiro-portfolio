export type Locale = 'en' | 'vi';

/** Prefixes internal links with /vi while preserving query strings and hashes. */
export function localizedPath(path: string, locale: Locale): string {
  const hashAt = path.indexOf('#');
  const hash = hashAt >= 0 ? path.slice(hashAt) : '';
  const beforeHash = hashAt >= 0 ? path.slice(0, hashAt) : path;
  const queryAt = beforeHash.indexOf('?');
  const query = queryAt >= 0 ? beforeHash.slice(queryAt) : '';
  let pathname = queryAt >= 0 ? beforeHash.slice(0, queryAt) : beforeHash;

  if (locale === 'vi' && !pathname.startsWith('/vi/')) {
    pathname = pathname === '/vi' ? '/vi/' : pathname === '/' ? '/vi/' : `/vi${pathname}`;
  }
  if (locale === 'en' && (pathname === '/vi' || pathname.startsWith('/vi/'))) {
    pathname = pathname.slice(3) || '/';
  }
  return `${pathname}${query}${hash}`;
}
