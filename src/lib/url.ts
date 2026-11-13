/** Accepts https://, http://, mailto: and bare domains ("behance.net/x" → https://behance.net/x). Anything else → ''. */
export function normalizeUrl(value: string): string {
  const v = (value ?? '').trim();
  if (!v) return '';
  if (/^(https?:\/\/|mailto:)/i.test(v)) return v;
  if (/^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/|\?|#|$)/i.test(v)) return `https://${v}`;
  return '';
}
