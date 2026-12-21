import { one } from '../db/index.js';
import { getSale, shopInfo } from './pos.js';
import { invoicePdf, longDate, rs } from './invoicePdf.js';

// "Order confirmed" email after an online payment, with the invoice PDF attached. Off until SMTP_USER and SMTP_PASS are set.
// The customer gets it at the email typed at checkout; the shop gets a blind copy (ORDER_MAIL_COPY, or the sending mailbox).
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const line = s => String(s ?? '').replace(/[\r\n]+/g, ' ').trim();

export function createMailer(cfg) {
  if (!cfg.SMTP_USER || !cfg.SMTP_PASS) return null;
  const pass = /gmail/i.test(cfg.SMTP_HOST) ? cfg.SMTP_PASS.replace(/\s+/g, '') : cfg.SMTP_PASS; // Google shows App passwords with spaces
  let tx;
  return {
    from: cfg.MAIL_FROM || cfg.SMTP_USER, copy: cfg.ORDER_MAIL_COPY || cfg.SMTP_USER,
    async send(msg) {
      const { default: nodemailer } = await import('nodemailer');
      tx ??= nodemailer.createTransport({ host: cfg.SMTP_HOST, port: cfg.SMTP_PORT, secure: cfg.SMTP_PORT === 465, requireTLS: cfg.SMTP_PORT !== 465, auth: { user: cfg.SMTP_USER, pass }, connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 15000 });
      return tx.sendMail(msg);
    },
  };
}

export function orderEmail({ order, sale, shop, site }) {
  const name = line(sale.customerName).split(' ')[0] || 'there', orders = `${site}/account?tab=orders`, inv = `${site}/invoice/${sale.shareToken}`;
  const items = sale.items.map(i => ({ n: i.name + (i.variant?.size ? ` (${i.variant.size}${i.variant.color && i.variant.color !== 'Default' ? `, ${i.variant.color}` : ''})` : ''), q: i.quantity, t: i.lineTotal + (i.tax || 0) }));
  const extra = [sale.discount > 0 && ['Discount', `- ${rs(sale.discount)}`], sale.deliveryFee > 0 && ['Delivery charge', rs(sale.deliveryFee)]].filter(Boolean);
  const contact = [shop.phone, shop.email].filter(Boolean).join(' · ');
  const text = [`Hi ${name},`, '', `Thank you for shopping with ${shop.name}! Your payment is received and your order is confirmed.`, '', `Order number: ${order.order_number}`, `Invoice: ${sale.invoiceNo} (attached)`, `Date: ${longDate(sale.billDate)}`, '',
    ...items.map(i => `${i.n} x ${i.q} - ${rs(i.t)}`), ...extra.map(([l, v]) => `${l}: ${v}`), `Total paid: ${rs(sale.total)}`, '', sale.customerAddress && `Delivering to: ${sale.customerAddress}`, `Track your order: ${orders}`, `View invoice: ${inv}`, '', contact && `Questions? ${contact}`, shop.name].filter(x => x !== false && x != null && x !== undefined).join('\n');
  const row = (l, v, s = '') => `<tr><td style="padding:7px 0;color:#4d4152;${s}">${l}</td><td align="right" style="padding:7px 0 7px 12px;white-space:nowrap;color:#17131a;${s}">${v}</td></tr>`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Order confirmed</title></head>
<body style="margin:0;background:#f5ede2;font-family:Arial,Helvetica,sans-serif;color:#17131a">
<div style="display:none;max-height:0;overflow:hidden">Your order ${esc(order.order_number)} is confirmed. Your invoice is attached.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5ede2"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td align="center" style="background:#330533;padding:22px;color:#f0d594;font-family:Georgia,serif;font-size:22px;letter-spacing:3px;font-weight:bold">${esc(shop.name.toUpperCase())}</td></tr>
<tr><td style="padding:28px 26px 10px"><h1 style="margin:0 0 10px;font-family:Georgia,serif;font-size:24px;color:#330533">Your order is confirmed</h1>
<p style="margin:0;font-size:15px;line-height:1.55;color:#4d4152">Hi ${esc(name)}, thank you for shopping with us. We have received your payment. Your invoice is attached to this email.</p></td></tr>
<tr><td style="padding:12px 26px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f8f1f8;border-radius:12px;font-size:14px"><tr><td style="padding:12px 16px;color:#6b6573">Order number<br><b style="color:#330533;font-size:15px">${esc(order.order_number)}</b></td><td align="right" style="padding:12px 16px;color:#6b6573">Invoice<br><b style="color:#330533;font-size:15px">${esc(sale.invoiceNo)}</b></td></tr></table></td></tr>
<tr><td style="padding:8px 26px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;line-height:1.45">
${items.map(i => row(`${esc(i.n)} &times; ${i.q}`, rs(i.t))).join('')}${extra.map(([l, v]) => row(l, v)).join('')}${row('Total paid', rs(sale.total), 'border-top:1px solid #e8dfe8;font-weight:bold;font-size:16px;color:#330533')}</table></td></tr>
${sale.customerAddress ? `<tr><td style="padding:10px 26px;font-size:14px;line-height:1.5;color:#4d4152"><b style="color:#17131a">Delivering to</b><br>${esc(sale.customerName)}<br>${esc(sale.customerAddress)}</td></tr>` : ''}
<tr><td align="center" style="padding:18px 26px 26px"><a href="${esc(orders)}" style="display:inline-block;padding:13px 30px;border-radius:999px;background:#4a0f50;color:#ffffff;text-decoration:none;font-size:14px;font-weight:bold">View my order</a>
<p style="margin:14px 0 0;font-size:13px"><a href="${esc(inv)}" style="color:#4a0f50">Open the invoice online</a></p></td></tr>
<tr><td align="center" style="background:#fbf7f2;padding:16px 26px;font-size:12.5px;line-height:1.6;color:#6b6573">${contact ? `Questions? ${esc(contact)}<br>` : ''}${esc((shop.address || []).join(', '))}</td></tr>
</table></td></tr></table></body></html>`;
  return { subject: `Order confirmed: ${order.order_number} | ${shop.name}`, text, html };
}

// Sends the email once per order. Never throws: a mail problem must not disturb a completed payment.
export async function sendOrderEmail({ db, cfg, mailer }, orderId) {
  if (!mailer) return 'off';
  let claimed = false;
  try {
    // the browser and the webhook may both arrive here: only the one that gets this row sends; a failed or stuck try can be repeated
    claimed = !!await one(db, `INSERT INTO order_emails (order_id) SELECT id FROM orders WHERE id = $1 AND payment_status = 'paid'
      ON CONFLICT (order_id) DO UPDATE SET status = 'sending', error = NULL, updated_at = now()
      WHERE order_emails.status = 'failed' OR (order_emails.status = 'sending' AND order_emails.updated_at < now() - interval '5 minutes') RETURNING order_id`, [orderId]);
    if (!claimed) return 'skipped';
    const order = await one(db, 'SELECT order_number, email FROM orders WHERE id = $1', [orderId]);
    const no = (await one(db, 'SELECT invoice_no FROM pos_sales WHERE web_order_id = $1', [orderId]))?.invoice_no;
    if (!no) throw new Error('the order has no invoice yet');
    const [sale, shop] = await Promise.all([getSale(db, no), shopInfo(db)]);
    const pdf = await invoicePdf(db, sale, shop), site = cfg.CLIENT_ORIGIN.split(',')[0].trim().replace(/\/$/, '');
    const msg = { from: { name: shop.name, address: mailer.from }, to: order.email, ...(mailer.copy && mailer.copy.toLowerCase() !== order.email.toLowerCase() ? { bcc: mailer.copy } : {}), ...(shop.email ? { replyTo: shop.email } : {}),
      ...orderEmail({ order, sale, shop, site }), attachments: [{ filename: `Invoice-${sale.invoiceNo}.pdf`, content: pdf, contentType: 'application/pdf' }] };
    try { await mailer.send(msg) } catch (e) { if (e.code === 'EAUTH' || e.responseCode >= 500) throw e; await mailer.send(msg) } // one more try for a passing network problem
    await db.query("UPDATE order_emails SET status = 'sent', updated_at = now() WHERE order_id = $1", [orderId]);
    return 'sent';
  } catch (e) {
    console.error('order email failed', orderId, e.code || '', e.message);
    if (claimed) await db.query("UPDATE order_emails SET status = 'failed', error = $2, updated_at = now() WHERE order_id = $1", [orderId, String(e.message).slice(0, 300)]).catch(() => {});
    return 'failed';
  }
}

// Runs work after the reply has gone out. On Vercel the function is frozen once it replies unless it is told to wait (waitUntil);
// where that is not available on Vercel, the reply waits for the work instead.
export function afterReply(work) {
  const ctx = globalThis[Symbol.for('@vercel/request-context')]?.get?.();
  if (ctx?.waitUntil) { ctx.waitUntil(work); return Promise.resolve() }
  return process.env.VERCEL ? work : Promise.resolve();
}
