import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../config.js';
import { createDb, migrate } from '../db/index.js';
import { seed } from '../db/seed.js';
import { createApp } from '../app.js';
import { _setTemplate } from '../lib/seo.js';

const cfg = loadConfig({ NODE_ENV: 'test', JWT_SECRET: 'test-secret-test-secret-123456', PGLITE_DIR: 'memory', ADMIN_EMAIL: 'owner@test.dev', ADMIN_PASSWORD: 'OwnerPass123!' });
let db, server, origin;
// A stand-in for the built client/dist/index.html: same SEO markers, so the test does not depend on a client build.
const TEMPLATE = '<!doctype html><html lang="en-IN"><head><meta charset="utf-8"><!--seo-->\n<title>Dhanyas Boutique | Sarees Online</title>\n<!--/seo--><script>window.keep=1</script></head><body><div id="root"></div></body></html>';
before(async () => {
  db = await createDb(cfg); await migrate(db, () => {}); await seed(db, cfg, () => {});
  _setTemplate(TEMPLATE);
  server = createApp({ db, cfg, payments: {} }).listen(0); origin = `http://localhost:${server.address().port}`;
});
after(async () => { server.close(); await db.close() });

const ldOf = html => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => JSON.parse(m[1]));

test('product page HTML carries title, canonical, Open Graph and Product + BreadcrumbList JSON-LD (no ratings)', async () => {
  const { items } = await (await fetch(origin + '/api/products?limit=1')).json();
  const p = items[0];
  const r = await fetch(origin + '/product/' + p.slug);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /text\/html/);
  assert.match(r.headers.get('cache-control'), /s-maxage=/);
  assert.equal(r.headers.get('content-security-policy'), null, 'the page keeps its own scripts working');
  const html = await r.text();
  assert.ok(html.includes(`<link rel="canonical" href="https://www.dhanyasboutique.com/product/${p.slug}">`));
  assert.ok(html.includes('<meta property="og:type" content="product">'));
  assert.ok(html.includes('window.keep=1'), 'the rest of the page is untouched');
  assert.equal((html.match(/<title>/g) || []).length, 1, 'exactly one title');
  const ld = ldOf(html);
  const prod = ld.find(x => x['@type'] === 'Product');
  assert.ok(prod && prod.name === p.name);
  assert.equal(prod.offers.priceCurrency, 'INR');
  assert.match(prod.offers.availability, /schema\.org\/(InStock|OutOfStock)/);
  assert.equal(prod.aggregateRating, undefined); assert.equal(prod.review, undefined);
  assert.ok(ld.find(x => x['@type'] === 'BreadcrumbList'));
});

test('unknown product, collection and page URLs return a real 404 marked noindex', async () => {
  for (const u of ['/product/no-such-piece', '/collections/no-such-collection', '/some/old/page']) {
    const r = await fetch(origin + u);
    assert.equal(r.status, 404, u);
    assert.equal(r.headers.get('x-robots-tag'), 'noindex');
    assert.match(await r.text(), /<meta name="robots" content="noindex,follow">/);
  }
  assert.equal((await fetch(origin + '/api/no-such-endpoint')).headers.get('content-type').includes('json'), true, 'API 404s stay JSON');
});

test('collection page HTML has its own title and canonical', async () => {
  const cols = await (await fetch(origin + '/api/collections')).json();
  if (!cols.length) return; // nothing published in the seed
  const r = await fetch(origin + '/collections/' + cols[0].slug);
  assert.equal(r.status, 200);
  const html = await r.text();
  assert.ok(html.includes(`<link rel="canonical" href="https://www.dhanyasboutique.com/collections/${cols[0].slug}">`));
});

test('sitemap.xml lists public pages, categories, collections and active products only', async () => {
  const r = await fetch(origin + '/sitemap.xml');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /application\/xml/);
  assert.match(r.headers.get('cache-control'), /s-maxage=3600/);
  const xml = await r.text();
  assert.ok(xml.startsWith('<?xml'));
  assert.ok(xml.includes('<loc>https://www.dhanyasboutique.com/</loc>'));
  assert.ok(xml.includes('<loc>https://www.dhanyasboutique.com/shop?category='));
  const { items } = await (await fetch(origin + '/api/products?limit=1')).json();
  assert.ok(xml.includes(`/product/${items[0].slug}</loc>`));
  for (const priv of ['/cart', '/checkout', '/account', '/admin', '/journal', '/invoice/', '/coupon/']) assert.ok(!xml.includes('dhanyasboutique.com' + priv), priv);
});

test('invoice and coupon API responses are marked noindex', async () => {
  for (const u of ['/api/invoice/abc', '/api/coupon/ABC']) assert.match((await fetch(origin + u)).headers.get('x-robots-tag') || '', /noindex/, u);
});
