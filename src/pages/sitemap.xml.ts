export const prerender = true;
const routes = ['', 'skills', 'gallery', 'models', 'work', 'about', 'pricing', 'contact', 'privacy', 'terms', 'hire'];
export function GET({ site }: { site?: URL }) {
  const base = (site?.toString() ?? 'https://www.jiro.id.vn').replace(/\/$/, '');
  const paths = routes.flatMap((r) => [r, r ? `vi/${r}` : 'vi']);
  const entries = paths.map((r) => `  <url><loc>${base}/${r}${r ? "/" : ""}</loc></url>`);
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.join('\n')}\n</urlset>\n`;
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
}
