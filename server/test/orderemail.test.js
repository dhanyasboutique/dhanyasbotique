import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import nodemailer from 'nodemailer';
import { loadConfig } from '../config.js';
import { createDb, migrate } from '../db/index.js';
import { seed } from '../db/seed.js';
import { createApp } from '../app.js';
import { createMailer, sendOrderEmail } from '../lib/orderEmail.js';
import { invoicePdf, inWords, sumRows } from '../lib/invoicePdf.js';
import { getSale, shopInfo } from '../lib/pos.js';
import { billRows } from '../../client/src/lib/billSummary.js';
import { inWords as pageWords } from '../../client/src/lib/invoiceFormat.js';

const cfg = loadConfig({ NODE_ENV: 'test', JWT_SECRET: 'test-secret-test-secret-123456', PGLITE_DIR: 'memory', ADMIN_EMAIL: 'owner@test.dev', ADMIN_PASSWORD: 'OwnerPass123!', CLIENT_ORIGIN: 'https://shop.test' });
const SECRET = 's', sign = (o, p) => crypto.createHmac('sha256', SECRET).update(`${o}|${p}`).digest('hex');
const payments = { name: 'stub', testMode: true, publicConfig: () => ({}), createOrder: async ({ receipt }) => ({ providerOrderId: 'po_' + receipt }), verifySignature: ({ orderId, paymentId, signature }) => sign(orderId, paymentId) === signature,
  parseWebhook: raw => { const e = JSON.parse(raw); return { type: 'captured', providerOrderId: e.id, providerPaymentId: 'p' + e.id } } };
const sent = []; let fail = 0; const mailer = { from: 'shop@test.dev', copy: 'shop@test.dev', send: async m => { if (fail-- > 0) throw Object.assign(new Error('mail server down'), { code: 'ECONNECTION' }); sent.push(m) } };
let db, server, base;
before(async () => { db = await createDb(cfg); await migrate(db, () => {}); await seed(db, cfg, () => {}); server = createApp({ db, cfg, payments, mailer }).listen(0); base = `http://localhost:${server.address().port}/api` });
after(async () => { server.close(); await db.close() });
const settle = async n => { for (let i = 0; i < 100 && (await db.query("SELECT 1 FROM order_emails WHERE status <> 'sending'")).rows.length < n; i++) await new Promise(r => setTimeout(r, 50)) };
function client() { const jar = new Map(); return async (method, path, body) => { const r = await fetch(base + path, { method, body: body && JSON.stringify(body), headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'dhanya', Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } });
  for (const c of r.headers.getSetCookie()) { const [k, v] = c.split(';')[0].split('='); v ? jar.set(k, v) : jar.delete(k) } return { status: r.status, body: await r.json().catch(() => null) } } }
let n = 0;
async function order(qty = 1) {
  const c = client(); await c('POST', '/auth/register', { email: `m${++n}@test.dev`, password: 'Password123!' });
  const v = (await db.query('SELECT id FROM product_variants WHERE stock_quantity >= $1 AND active ORDER BY id LIMIT 1', [qty])).rows[0].id; await c('POST', '/cart/items', { variantId: v, quantity: qty });
  const co = await c('POST', '/checkout', { email: `m${n}@test.dev`, address: { name: 'Meera <b>Nair', phone: '9876501234', line1: '12 Temple Road', city: 'Kumbakonam', state: 'Tamil Nadu', pin: '612001' } }); assert.equal(co.status, 200, JSON.stringify(co.body));
  return { c, po: co.body.providerOrderId, no: co.body.orderNumber, email: `m${n}@test.dev` };
}
const pay = o => o.c('POST', '/payments/verify', { razorpay_order_id: o.po, razorpay_payment_id: 'p' + o.po, razorpay_signature: sign(o.po, 'p' + o.po) });
const hook = o => fetch(base + '/payments/webhook', { method: 'POST', body: JSON.stringify({ id: o.po }) });

test('a paid order is emailed once, to the customer and the shop, with its invoice as a PDF', async () => {
  const o = await order(2); const [r] = await Promise.all([pay(o), hook(o), hook(o)]); await settle(1); await pay(o); await hook(o); await new Promise(r => setTimeout(r, 200));
  assert.equal(r.body.ok, true); assert.equal(r.body.emailing, true);
  assert.equal(sent.length, 1, 'browser + webhooks + repeats: one email'); const m = sent[0];
  assert.equal(m.to, o.email); assert.equal(m.bcc, 'shop@test.dev'); assert.match(m.subject, new RegExp(o.no));
  const a = m.attachments[0]; assert.match(a.filename, /^Invoice-INV-.*\.pdf$/); assert.equal(a.content.subarray(0, 5).toString(), '%PDF-');
  assert.ok(m.text.includes(o.no) && m.html.includes('https://shop.test/invoice/')); assert.ok(!m.html.includes('<b>Nair'), 'customer text is escaped');
  const raw = (await nodemailer.createTransport({ streamTransport: true, buffer: true }).sendMail(m)).message.toString(); assert.match(raw, /application\/pdf/);
  if (process.env.SAVE_MAIL) { fs.writeFileSync(process.env.SAVE_MAIL + '/mail.html', m.html); fs.writeFileSync(process.env.SAVE_MAIL + '/mail.pdf', a.content) }
});

test('a mail problem never disturbs the payment, and the email can be sent later', async () => {
  const o = await order(); fail = 2; const r = await pay(o); assert.equal(r.status, 200); assert.equal(r.body.ok, true); assert.ok(r.body.invoiceToken); await settle(2);
  const row = async () => (await db.query('SELECT e.*, o.id FROM order_emails e JOIN orders o ON o.id = e.order_id WHERE o.order_number = $1', [o.no])).rows[0];
  const f = await row(); assert.equal(f.status, 'failed'); assert.match(f.error, /mail server down/);
  assert.equal(await sendOrderEmail({ db, cfg, mailer }, f.id), 'sent'); assert.equal((await row()).status, 'sent'); assert.equal(await sendOrderEmail({ db, cfg, mailer }, f.id), 'skipped');
});

test('unpaid orders are not emailed; without mail settings nothing is sent', async () => {
  const o = await order(); const id = (await db.query('SELECT id FROM orders WHERE order_number = $1', [o.no])).rows[0].id;
  assert.equal(await sendOrderEmail({ db, cfg, mailer }, id), 'skipped'); assert.equal(createMailer(cfg), null); assert.equal(await sendOrderEmail({ db, cfg, mailer: null }, id), 'off');
});

test('the emailed invoice shows the same figures as the invoice page', async () => {
  const no = (await db.query('SELECT invoice_no FROM pos_sales WHERE web_order_id IS NOT NULL ORDER BY id LIMIT 1')).rows[0].invoice_no, real = await getSale(db, no), shop = await shopInfo(db);
  const line = (lineTotal, taxRate) => ({ name: 'Kanjivaram Bridal Silk Saree with contrast border', variant: { size: 'Free Size', color: 'Maroon' }, unitPrice: lineTotal, quantity: 1, lineTotal, discount: 0, taxRate, tax: Math.round(lineTotal * taxRate / 100) });
  const many = { ...real, items: Array.from({ length: 40 }, (_, k) => line(100000 + k * 101, k % 2 ? 5 : 18)), discount: 50000, discountType: 'fixed', discountValue: 50000, deliveryFee: 9900 };
  many.subtotal = many.items.reduce((s, i) => s + i.lineTotal, 0); many.tax = many.items.reduce((s, i) => s + i.tax, 0); many.total = many.subtotal + many.tax - many.discount + many.deliveryFee;
  for (const s of [real, many, { ...real, tax: 0, items: real.items.map(i => ({ ...i, tax: 0, taxRate: 0 })) }]) {
    const page = billRows(s); assert.deepEqual(sumRows(s).map(r => [r[0], r[1]]), page.slice(0, page.findIndex(r => r.kind === 'total')).map(r => [r.label, r.value]));
    const pdf = await invoicePdf(db, s, { ...shop, terms: 'Custom-stitched and altered garments are non-returnable.' }); assert.equal(pdf.subarray(0, 5).toString(), '%PDF-'); if (process.env.SAVE_MAIL && s === many) fs.writeFileSync(process.env.SAVE_MAIL + '/many.pdf', pdf);
  }
  for (const v of [0, 100, 237700, 1234567890, 151]) assert.equal(inWords(v), pageWords(v));
});
