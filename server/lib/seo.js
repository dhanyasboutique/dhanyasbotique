import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rows } from '../db/index.js';
import { listCollections, productBySlug } from './catalog.js';

// Server-rendered <head> for product and collection pages, the sitemap, and a real 404 for unknown pages.
// The page itself is still the React app: these routes return the built client/dist/index.html with the SEO block
// (between <!--seo--> and <!--/seo-->) replaced, so link previews and crawlers that skip JavaScript see the right tags.
export const SITE = 'https://www.dhanyasboutique.com';
export const BRAND = 'Dhanyas Boutique';
const SHARE = SITE + '/images/og-share.jpg';
const here = path.dirname(fileURLToPath(import.meta.url));
const BUILT = path.resolve(here, '../../client/dist/index.html');
// Used only when the built page cannot be found (tests, or a broken deploy): still valid HTML that loads the site.
const MINIMAL = '<!doctype html><html lang="en-IN"><head><meta charset="utf-8"><!--seo--><!--/seo--></head><body><div id="root"></div><script>location.replace("/")</script></body></html>';

let template = null;
async function loadTemplate(req) {
  if (template) return template;
  try { template = await fs.readFile(BUILT, 'utf8'); return template } catch { /* not bundled with the function: fetch the static copy */ }
  try {
    const host = req.get('x-forwarded-host') || req.get('host');
    if (host) {
      const r = await fetch(`${req.get('x-forwarded-proto') || 'https'}://${host}/index.html`, { signal: AbortSignal.timeout(4000) });
      const html = r.ok ? await r.text() : '';
      if (html.includes('<!--seo-->')) { template = html; return template }
    }
  } catch { /* fall through */ }
  return MINIMAL;
}
export const _setTemplate = html => { template = html }; // tests

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const clip = (s, n = 158) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : t };
const abs = u => !u ? SHARE : /^https?:\/\//.test(u) ? u : SITE + (u.startsWith('/') ? u : '/' + u);
const ld = data => `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;
const rupees = paise => (Number(paise || 0) / 100).toFixed(2);

export function headTags({ title, description, canonical, image, imageAlt, type = 'website', noindex = false, jsonLd = [], extra = [] }) {
  const img = abs(image), d = clip(description);
  const m = (k, v, attr = 'property') => v == null || v === '' ? '' : `<meta ${attr}="${k}" content="${esc(v)}">`;
  return [
    `<title>${esc(title)}</title>`, m('description', d, 'name'), m('robots', noindex ? 'noindex,follow' : 'index,follow', 'name'),
    canonical && !noindex ? `<link rel="canonical" href="${esc(canonical)}">` : '',
    m('og:site_name', BRAND), m('og:type', type), m('og:locale', 'en_IN'), m('og:title', title), m('og:description', d),
    !noindex && canonical ? m('og:url', canonical) : '', m('og:image', img), m('og:image:alt', imageAlt || title),
    ...(img === SHARE ? [m('og:image:width', '1200'), m('og:image:height', '630')] : []),
    m('twitter:card', 'summary_large_image', 'name'), m('twitter:title', title, 'name'), m('twitter:description', d, 'name'), m('twitter:image', img, 'name'),
    ...extra, ...jsonLd.map(ld),
  ].filter(Boolean).join('\n');
}

export function inject(html, tags) {
  if (html.includes('<!--seo-->') && html.includes('<!--/seo-->')) return html.replace(/<!--seo-->[\s\S]*?<!--\/seo-->/, `<!--seo-->\n${tags}\n<!--/seo-->`);
  return html.replace(/<title>[\s\S]*?<\/title>/, '').replace(/<meta name="description"[^>]*>/, '').replace('</head>', `${tags}\n</head>`);
}

const crumbs = items => ({
  '@context': 'https://schema.org', '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, p], i) => ({ '@type': 'ListItem', position: i + 1, name, item: SITE + p })),
});

// Product with INR price and availability. Never ratings or reviews: the shop's sample reviews must not reach search results.
export function productLd(p) {
  const url = `${SITE}/product/${p.slug}`;
  const prices = (p.variants?.length ? p.variants.map(v => Number(v.price)) : [Number(p.price)]).filter(n => n > 0);
  const lo = prices.length ? Math.min(...prices) : Number(p.price), hi = prices.length ? Math.max(...prices) : Number(p.price);
  const inStock = p.variants?.length ? p.variants.some(v => v.stock > 0) : p.stock > 0;
  const images = (p.images?.length ? p.images.map(i => i.url) : [p.image]).filter(Boolean).map(abs);
  const offer = lo === hi ? { '@type': 'Offer', price: rupees(lo), priceCurrency: 'INR' }
    : { '@type': 'AggregateOffer', lowPrice: rupees(lo), highPrice: rupees(hi), offerCount: prices.length, priceCurrency: 'INR' };
  return {
    '@context': 'https://schema.org', '@type': 'Product', name: p.name, url,
    ...(images.length && { image: images }),
    description: clip(p.description || `${p.name} from ${BRAND}.`, 500),
    ...(p.variants?.[0]?.sku && { sku: p.variants[0].sku }),
    ...(p.category && { category: p.category }), ...(p.material && { material: p.material }),
    brand: { '@type': 'Brand', name: BRAND },
    offers: { ...offer, url, itemCondition: 'https://schema.org/NewCondition', availability: `https://schema.org/${inStock ? 'InStock' : 'OutOfStock'}`, seller: { '@type': 'Organization', name: BRAND } },
  };
}

const PAGE_CACHE = 'public, max-age=0, s-maxage=300, stale-while-revalidate=86400';
async function send(req, res, status, tags) {
  const html = inject(await loadTemplate(req), tags);
  res.status(status).set({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': status === 200 ? PAGE_CACHE : 'public, max-age=0, s-maxage=60' });
  if (status !== 200) res.set('X-Robots-Tag', 'noindex');
  res.send(html);
}
const notFound = (req, res) => send(req, res, 404, headTags({ title: `Page not found | ${BRAND}`, description: `This page could not be found at ${BRAND}.`, noindex: true }));

export async function productPage(db, req, res) {
  const p = /^[a-z0-9-]{1,120}$/.test(req.params.slug) ? await productBySlug(db, req.params.slug) : null;
  if (!p) return notFound(req, res);
  const canonical = `${SITE}/product/${p.slug}`;
  const ld = productLd(p);
  return send(req, res, 200, headTags({
    title: `${p.name}${p.category ? ` – ${p.category}` : ''} | ${BRAND}`, canonical, type: 'product', image: p.images?.[0]?.url || p.image, imageAlt: p.name,
    description: p.description || `Buy ${p.name}${p.category ? `, ${p.category.toLowerCase()}` : ''} online at ${BRAND}. Secure payment and delivery across India.`,
    extra: [`<meta property="product:price:amount" content="${esc(ld.offers.price || ld.offers.lowPrice)}">`, '<meta property="product:price:currency" content="INR">'],
    jsonLd: [ld, crumbs([['Home', '/'], ...(p.category_slug ? [[p.category, `/shop?category=${p.category_slug}`]] : [['Shop', '/shop']]), [p.name, `/product/${p.slug}`]])],
  }));
}

export async function collectionPage(db, req, res) {
  // Same rule as the site: a collection is shown only when it is published and has at least one active piece.
  const c = (await listCollections(db)).find(x => x.slug === req.params.slug);
  if (!c) return notFound(req, res);
  const canonical = `${SITE}/collections/${c.slug}`;
  return send(req, res, 200, headTags({
    title: `${c.name} | ${BRAND}`, canonical, image: c.hero_image || c.cover?.image, imageAlt: c.name,
    description: c.description || `Shop the ${c.name} collection at ${BRAND}, with delivery across India.`,
    jsonLd: [crumbs([['Home', '/'], ['Collections', '/collections'], [c.name, `/collections/${c.slug}`]])],
  }));
}

// Every public, indexable URL. Private pages (bag, checkout, account, admin, invoices, coupons) and the empty journal are left out.
export async function sitemap(db, _req, res) {
  const day = d => (d ? new Date(d) : new Date()).toISOString().slice(0, 10);
  const [products, categories, collections] = await Promise.all([
    rows(db, `SELECT slug, COALESCE(updated_at, created_at) AS at FROM products WHERE status = 'active' ORDER BY id`),
    rows(db, `SELECT slug FROM categories WHERE active ORDER BY display_order, name`),
    listCollections(db),
  ]);
  const urls = [
    ['/', 'daily', '1.0'], ['/shop', 'daily', '0.9'], ['/collections', 'weekly', '0.8'], ['/about', 'monthly', '0.5'], ['/gallery', 'weekly', '0.5'], ['/reels', 'weekly', '0.5'], ['/privacy', 'yearly', '0.2'], ['/terms', 'yearly', '0.2'],
    ...categories.map(c => [`/shop?category=${encodeURIComponent(c.slug)}`, 'weekly', '0.8']),
    ...collections.map(c => [`/collections/${encodeURIComponent(c.slug)}`, 'weekly', '0.7']),
    ...products.map(p => [`/product/${encodeURIComponent(p.slug)}`, 'weekly', '0.7', day(p.at)]),
  ];
  const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    + urls.map(([u, freq, pri, mod]) => `  <url><loc>${esc(SITE + u)}</loc>${mod ? `<lastmod>${mod}</lastmod>` : ''}<changefreq>${freq}</changefreq><priority>${pri}</priority></url>`).join('\n')
    + '\n</urlset>\n';
  res.set({ 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400' }).send(xml);
}

export { notFound as notFoundPage };
