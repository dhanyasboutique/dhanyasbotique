import { useEffect } from 'react';

// Per-page <head> tags for search engines and link previews. The server writes the same tags into the HTML of
// product and collection pages (server/lib/seo.js), so crawlers that do not run JavaScript still see them.
export const SITE = 'https://www.dhanyasboutique.com';
export const BRAND = 'Dhanyas Boutique';
export const DEFAULT_TITLE = 'Dhanyas Boutique | Sarees Online';
export const DEFAULT_DESC = 'Shop sarees online at Dhanyas Boutique: Kanjivaram, Banarasi, silk and handloom sarees, lehengas, salwar suits, blouses and designer wear, with delivery across India.';
export const SHARE_IMAGE = SITE + '/images/og-share.jpg';

export const abs = u => !u ? SHARE_IMAGE : /^https?:\/\//.test(u) ? u : SITE + (u.startsWith('/') ? u : '/' + u);
export const clip = (s, n = 158) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : t };

function tag(sel, make) {
  let el = document.head.querySelector(sel);
  if (!el) { el = make(); document.head.appendChild(el) }
  return el;
}
const meta = (attr, key, value) => {
  const el = tag(`meta[${attr}="${key}"]`, () => { const m = document.createElement('meta'); m.setAttribute(attr, key); return m });
  if (value == null || value === '') el.remove(); else el.setAttribute('content', value);
};

// path: the canonical path (and query) of the page, e.g. '/shop?category=sarees'. Omit for pages that must not be indexed.
export function setSeo({ title, description, path, image, imageAlt, type = 'website', noindex = false, jsonLd } = {}) {
  const t = title || DEFAULT_TITLE, d = clip(description || DEFAULT_DESC);
  document.title = t;
  meta('name', 'description', d);
  meta('name', 'robots', noindex ? 'noindex,follow' : 'index,follow');
  const canon = !noindex && path != null ? SITE + path : null;
  const link = document.head.querySelector('link[rel="canonical"]');
  if (canon) tag('link[rel="canonical"]', () => { const l = document.createElement('link'); l.rel = 'canonical'; return l }).href = canon;
  else link?.remove();
  meta('property', 'og:title', t); meta('property', 'og:description', d); meta('property', 'og:type', type);
  meta('property', 'og:url', canon); meta('property', 'og:image', abs(image)); meta('property', 'og:image:alt', imageAlt || t);
  const own = !image; meta('property', 'og:image:width', own ? '1200' : null); meta('property', 'og:image:height', own ? '630' : null);
  meta('name', 'twitter:card', 'summary_large_image'); meta('name', 'twitter:title', t); meta('name', 'twitter:description', d); meta('name', 'twitter:image', abs(image));
  document.head.querySelectorAll('script[type="application/ld+json"]').forEach(s => s.remove());
  for (const data of [].concat(jsonLd || [])) {
    const s = document.createElement('script'); s.type = 'application/ld+json'; s.textContent = JSON.stringify(data); document.head.appendChild(s);
  }
}

// Call from a page component; re-applies whenever the values change.
export function useSeo(opts) {
  const key = JSON.stringify(opts);
  useEffect(() => { setSeo(opts) }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
}

// ---- structured data ----
export const breadcrumbs = items => ({
  '@context': 'https://schema.org', '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: SITE + path })),
});

const rupees = paise => (Number(paise || 0) / 100).toFixed(2);
// Product with an INR price and stock availability. No ratings or reviews: the shop's sample reviews must never reach search results.
export function productLd(p) {
  const prices = (p.variants?.length ? p.variants.map(v => Number(v.price)) : [Number(p.price)]).filter(n => n > 0);
  const lo = Math.min(...prices), hi = Math.max(...prices);
  const inStock = (p.variants?.length ? p.variants.some(v => v.stock > 0) : p.stock > 0);
  const url = `${SITE}/product/${p.slug}`;
  const offer = lo === hi || !prices.length
    ? { '@type': 'Offer', price: rupees(lo || p.price), priceCurrency: 'INR' }
    : { '@type': 'AggregateOffer', lowPrice: rupees(lo), highPrice: rupees(hi), offerCount: prices.length, priceCurrency: 'INR' };
  const images = (p.images?.length ? p.images.map(i => i.url) : [p.image]).filter(Boolean).map(abs);
  return {
    '@context': 'https://schema.org', '@type': 'Product', name: p.name, url,
    ...(images.length && { image: images }),
    description: clip(p.description || `${p.name} from ${BRAND}.`, 500),
    ...(p.variants?.[0]?.sku && { sku: p.variants[0].sku }),
    ...(p.category && { category: p.category }),
    ...(p.material && { material: p.material }),
    brand: { '@type': 'Brand', name: BRAND },
    offers: { ...offer, url, itemCondition: 'https://schema.org/NewCondition', availability: inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock', seller: { '@type': 'Organization', name: BRAND } },
  };
}

export function storeLd(store, social) {
  const s = store || {};
  const same = [social?.instagram?.url || (social?.instagram?.handle && `https://www.instagram.com/${social.instagram.handle}/`), ...(social?.links || []).map(l => l.url)].filter(Boolean);
  const addr = Array.isArray(s.address) ? s.address.filter(Boolean) : [];
  return {
    '@context': 'https://schema.org', '@type': 'ClothingStore', '@id': SITE + '/#store',
    name: s.name && !/^dhanya$/i.test(s.name) ? s.name : BRAND, url: SITE + '/', image: SHARE_IMAGE, logo: SITE + '/images/dhanya-logo.jpg',
    description: DEFAULT_DESC, priceRange: '₹₹', currenciesAccepted: 'INR',
    ...(s.phone && { telephone: s.phone }), ...(s.email && { email: s.email }),
    ...(addr.length && { address: { '@type': 'PostalAddress', streetAddress: addr.join(', '), addressCountry: 'IN' } }),
    ...(s.location?.lat != null && { geo: { '@type': 'GeoCoordinates', latitude: s.location.lat, longitude: s.location.lng } }),
    ...(s.mapsUrl && { hasMap: s.mapsUrl }),
    ...(same.length && { sameAs: same }),
  };
}
