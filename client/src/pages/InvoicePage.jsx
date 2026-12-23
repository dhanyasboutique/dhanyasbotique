import { Fragment, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import ReturnWindow from '../components/ReturnWindow';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useApp } from '../context/App';
import { DEFAULT_LOGO } from '../components/Wordmark';
import PrintSettings, { readPrintPrefs } from '../components/PrintSettings';
import { PrintIcon } from '../components/PrintIcon';
import { CHANNEL, MODE, clock, inWords, longDate, money, num2 } from '../lib/invoiceFormat';
import { brand } from '../config/content';
import InvoiceDownload from '../components/InvoiceDownload';
import { sheetToPdf, sheetPages, invoicePages } from '../lib/invoicePdf';
import { IOS } from '../lib/ios';
import { measureSummary } from '../components/MeasureModal';
import { billRows, modeName, returnRows } from '../lib/billSummary';
import { billMessage, returnMessage } from '../lib/waMessage';
import Modal from '../components/Modal';
import InvoiceMobile from '../components/InvoiceMobile';
import '../invoice.css';

const phoneShown = p => { const d = String(p || '').replace(/\D/g, ''); return d.length === 10 ? `+91 ${d}` : p || '' };
// sheet invoices show whole rupees without ".00" (₹899), and paise when there are any (₹2,988.51)
const rs = v => { const t = money(v); return Math.round(v) % 100 === 0 ? t.replace(/\.00$/, '') : t };
const amt = v => v < 0 ? `- ${rs(-v)}` : rs(v);

// The full A4 / A5 invoice. Also draws the balance invoice of an advance order that is not billed yet
// (an advance has a deposit and no payment mode yet; see advanceAsBill).
// An advance order (not billed yet) in the shape the invoice layouts read.
export const advanceAsBill = a => ({
  ...a, invoiceNo: a.code, billDate: new Date(a.createdAt).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }),
  items: (a.items || []).map(i => ({ name: i.name, variant: { size: i.size, color: i.color, measure: i.measure }, quantity: i.qty, unitPrice: i.price, lineTotal: i.price * i.qty, taxRate: i.taxRate })),
  notes: [`Advance order ${a.code}`, a.deliveryDate && `Due date ${a.deliveryDate.split('-').reverse().join('-')}`, a.notes].filter(Boolean).join(' · '),
});

// Shared pieces of the sheet (A4 / A5) documents: header (logo, name, title, number, date and time), the billed-to / payment strip and the thank-you footer.
const TAGLINE = 'BOUTIQUE & TAILORING';
const Ic = ({ d }) => <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
const PHONE_IC = <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2Z" />;
function SheetHead({ shop, title, no, date, time, showGst, edited }) {
  return (
    <header className="bd-head">
      <div className="bd-brand">
        <div className="bd-name"><img src={shop.logo || DEFAULT_LOGO} alt="" /><div><h1>{shop.name}</h1><p className="bd-tag">{TAGLINE}</p></div></div>
        {showGst && <p className="bd-gstin">GSTIN: {shop.gstin}</p>}
      </div>
      <div className="bd-meta">
        <h2>{title}</h2>
        <p className="bd-no">#{no}</p>
        <p className="bd-dt">{date}{time ? ` · ${time}` : ''}</p>
        {edited && <p className="inv-edited">EDITED</p>}
      </div>
    </header>
  );
}
// pills: PAID / ADVANCE / CANCELLED / VOID and IN-STORE / ONLINE / WHOLESALE
const Pill = ({ tone, children }) => <span className={`bd-pill ${tone}`}>{tone === 'ok' && <i aria-hidden="true" />}{children}</span>;
const cap = t => String(t || '').toLowerCase().replace(/(^|[\s+/(-])(\w)/g, (m, a, c) => a + c.toUpperCase()).replace(/\bUpi\b/g, 'UPI').replace(/\bGpay\b/g, 'GPay');
const BilledTo = ({ name, phone, address, shop, mode, pills = [], gst = false }) => (
  <section className="bd-bill">
    <div><p className="bd-l">BILLED TO</p><b>{name || 'Walk-in Customer'}</b>{phone && <p className="bd-ph"><Ic d={PHONE_IC} /> {phoneShown(phone)}</p>}{address && <p className="bd-ad">{address}</p>}</div>
    <div className="bd-r"><p className="bd-l">PAYMENT</p>{mode && <b>{cap(mode)}</b>}
      {pills.length > 0 && <p className="bd-pills">{pills.map(([t, l]) => <Pill key={l} tone={t}>{l}</Pill>)}</p>}
      {gst && shop.state && <p className="bd-pos">Place of supply: {shop.state}</p>}
    </div>
  </section>
);
const SheetFoot = ({ shop }) => (
  <footer className="bd-end">
    <p className="bd-thx">Thank you for shopping with {shop.name}!</p>
    <p className="bd-ct">{[shop.email, shop.phone && phoneShown(shop.phone)].filter(Boolean).join(' · ')}</p>
    {(shop.address || []).length > 0 && <p className="bd-ct">{(shop.address || []).join(', ')}</p>}
    <p className="bd-pw">Powered by <b>{brand.credit}</b></p>
  </footer>
);
const CompNote = () => <p className="bd-cg"><Ic d={<><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" /><path d="m9 12 2 2 4-4" /></>} /> Computer-generated invoice — no signature required.</p>;
const SumRow = ({ r }) => <div className={`bd-k-${r.kind}`}><span>{r.label}{r.note && <small> {r.note}</small>}</span>{r.value != null && <b>{amt(r.value)}</b>}</div>;
const PayLine = ({ l, v, cls = '' }) => <div className={cls}><span>{l}</span><b>{v}</b></div>;
const variantText = v => v?.size ? ` (${v.size}${v.color && v.color !== 'Default' ? `, ${v.color}` : ''})` : '';

// How a bill was (or will be) paid, shown under the amount in words.
function Paid({ sale, open }) {
  if (sale.status === 'voided') return <PayLine l="VOID — this bill was cancelled" v="" />;
  if (open && sale.status === 'cancelled') return <PayLine l="Deposit to hand back:" v={rs(sale.deposit)} />;
  const parts = split => Object.entries(split || {}).filter(([, v]) => v > 0);
  const via = (mode, split) => mode === 'split' ? parts(split).map(([k]) => MODE[k] || k).join(' + ') : (MODE[mode] || mode || '');
  const when = t => t ? ` · ${new Date(t).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })}` : '';
  const subs = split => parts(split).length > 1 && parts(split).map(([k, v]) => <PayLine key={k} l={MODE[k] || k} v={rs(v)} cls="sub" />);
  if (open) return <>
    <PayLine l="Bill Total:" v={rs(sale.total)} />
    <PayLine l={`Advance Paid (${via(sale.depositMode, sale.depositSplit)})${when(sale.createdAt)}:`} v={rs(sale.deposit)} />{subs(sale.depositSplit)}
    <PayLine l="Balance Due:" v={rs(sale.total - sale.deposit)} cls="due" />
    {sale.deliveryDate && <PayLine l="Due Date:" v={longDate(sale.deliveryDate)} />}
  </>;
  const a = sale.advance;
  if (a) return <>
    <PayLine l={`Advance Paid (${parts(a.depositSplit).map(([k]) => MODE[k] || k).join(' + ')})${when(a.depositAt)}:`} v={rs(a.deposit)} />{subs(a.depositSplit)}
    <PayLine l={`Balance Paid (${parts(a.balanceSplit).map(([k]) => MODE[k] || k).join(' + ')})${when(a.balanceAt)}:`} v={rs(a.balance)} />{subs(a.balanceSplit)}
    {a.balanceChange > 0 && <><PayLine l="Cash received" v={rs(a.balanceCashGiven)} cls="sub" /><PayLine l="Amount returned" v={rs(a.balanceChange)} cls="sub" /></>}
    <PayLine l="Amount Paid:" v={rs(a.deposit + a.balance)} />
    <PayLine l="Balance Due:" v={rs(0)} cls="ok" />
  </>;
  const split = { cash: sale.payCash, upi: sale.payUpi, card: sale.payCard };
  if (sale.paymentMode !== 'split' && !(sale.paymentMode === 'cash' && sale.cashTendered > sale.total)) return <PayLine l={`Paid via ${via(sale.paymentMode, split)}`} v={rs(sale.total)} cls="one" />;
  return <>
    <PayLine l="Paid Via:" v={via(sale.paymentMode, split)} />{sale.paymentMode === 'split' && subs(split)}
    {sale.paymentMode === 'cash' && sale.cashTendered > sale.total && <><PayLine l="Cash received" v={rs(sale.cashTendered)} cls="sub" /><PayLine l="Amount returned" v={rs(sale.change || sale.cashTendered - sale.total)} cls="sub" /></>}
    <PayLine l="Amount Paid:" v={rs(sale.total)} />
    <PayLine l="Balance Due:" v={rs(0)} cls="ok" />
  </>;
}

export function A4Doc({ sale, shop }) {
  const open = 'deposit' in sale && !('paymentMode' in sale);
  const showGst = shop.gstin && shop.showGst?.[sale.channel];
  const terms = String(shop.terms || '').split('\n').map(t => t.trim()).filter(Boolean);
  // GST columns and the GST-by-rate table (GST bills only)
  const gst = !!sale.isGst && sale.tax > 0;
  const incl = gst && !!(sale.taxInclusive ?? sale.gstInclusive); // prices already include GST: rate and amount are shown with it
  const rateOf = i => sale.gstRate ?? i.taxRate ?? 0;
  const gstTable = gst ? Object.values(sale.items.reduce((m, i) => {
    const r = rateOf(i), base = (i.lineTotal || 0) - (i.discount || 0); const g = m[r] ??= { rate: r, taxable: 0, tax: 0 };
    g.taxable += base; g.tax += i.tax ?? Math.round(base * r / 100); return m;
  }, {})).filter(g => g.rate > 0).sort((a, b) => a.rate - b.rate).map(g => { const c = Math.floor(g.tax / 2); return { ...g, cgst: c, sgst: g.tax - c } }) : [];
  const rows = billRows(sale);
  const t = rows.findIndex(r => r.kind === 'total');
  const after = rows.filter(r => /^(Less: returned|NET AFTER)/.test(r.label));
  const mode = sale.status === 'voided' ? 'VOID' : open ? (sale.status === 'cancelled' ? 'ADVANCE CANCELLED' : 'ADVANCE') : sale.advance ? 'ADVANCE + BALANCE' : (MODE[sale.paymentMode] || sale.paymentMode || '').toUpperCase();
  return (
    <article className="bill-doc bd2">
      {sale.status === 'voided' && <div className="inv-void" aria-hidden="true">VOID</div>}
      <SheetHead shop={shop} title={open ? 'ADVANCE RECEIPT' : sale.isGst ? 'TAX INVOICE' : 'INVOICE'} no={sale.invoiceNo} date={longDate(sale.billDate)} time={sale.createdAt ? clock(sale.createdAt) : ''} showGst={showGst} edited={sale.editedAt} />
      {sale.returns?.length > 0 && <div className="inv-retbanner" role="note"><b>{sale.items.every(i => (i.returnedQty || 0) >= i.quantity) ? 'RETURNED: every item on this bill has been returned' : 'PARTLY RETURNED: some items on this bill have been returned'}</b>
        <span>{sale.returns.map(r => <a key={r.returnNo} href={`/invoice/${r.shareToken}`}>{r.returnNo} · {rs(r.total)}</a>)}</span></div>}
      <BilledTo name={sale.customerName} phone={sale.customerPhone} address={sale.customerAddress} shop={shop} mode={mode} pills={[
        sale.status === 'voided' ? ['bad', 'VOID'] : open ? (sale.status === 'cancelled' ? ['bad', 'CANCELLED'] : ['warn', 'BALANCE DUE']) : ['ok', 'PAID'],
        ['plain', sale.channel === 'wholesale' ? 'WHOLESALE' : sale.source === 'online' ? 'ONLINE' : 'IN-STORE']]} gst={!!sale.isGst} />
      <div className="bd-tw"><table className="bd-items">
        <thead><tr><th>#</th><th>ITEM</th>{shop.hsn && <th className="c">HSN</th>}{gst && <th className="c">GST %</th>}{gst && <th className="r">MRP (₹)</th>}<th className="c">QTY</th><th className="r">RATE</th><th className="r">AMOUNT</th></tr></thead>
        <tbody>{sale.items.map((i, n) => (
          <Fragment key={n}><tr className={i.variant?.measure ? 'has-msr' : ''}><td className="n">{n + 1}</td>
            <td className="d">{i.name}{variantText(i.variant)}{i.returnedQty > 0 && <em className="bd-retag">{i.returnedQty === i.quantity ? 'RETURNED' : `${i.returnedQty} RETURNED`}</em>}</td>
            {shop.hsn && <td className="c" data-l="HSN">{shop.hsn}</td>}{gst && <td className="c" data-l="GST">{rateOf(i)}%</td>}{gst && <td className="r m" data-l="MRP">{rs(Math.round(sale.taxInclusive ? ((i.lineTotal || 0) + (i.tax || 0)) / i.quantity : i.unitPrice * (100 + rateOf(i)) / 100))}</td>}<td className="c" data-l="QTY">{i.quantity}</td><td className="r m" data-l="RATE">{rs(incl ? Math.round(((i.lineTotal || 0) + (i.tax || 0)) / (i.quantity || 1)) : i.unitPrice)}</td><td className="r m b" data-l="TOTAL">{rs(incl ? (i.lineTotal || 0) + (i.tax || 0) : i.lineTotal)}</td></tr>
            {i.variant?.measure && <tr className="msr-row"><td /><td colSpan={4 + (shop.hsn ? 1 : 0) + (gst ? 2 : 0)}><span className="inv-msr">{measureSummary(i.variant.measure)}</span></td></tr>}</Fragment>))}</tbody>
      </table></div>
      {gst && gstTable.length > 0 && (
        <div className="bd-tw"><table className="bd-gst">
          <thead><tr><th>GST RATE</th><th className="r">TAXABLE VALUE</th><th className="r">CGST</th><th className="r">SGST</th><th className="r">TOTAL TAX</th></tr></thead>
          <tbody>{gstTable.map(g => <tr key={g.rate}><td>{g.rate}%</td><td className="r">{rs(g.taxable)}</td><td className="r">{rs(g.cgst)} <small>@{g.rate / 2}%</small></td><td className="r">{rs(g.sgst)} <small>@{g.rate / 2}%</small></td><td className="r">{rs(g.cgst + g.sgst)}</td></tr>)}</tbody>
        </table></div>)}
      <section className="bd-foot">
        <div className="bd-left">
          <p className="bd-l">AMOUNT IN WORDS</p>
          <p className="bd-wd">{inWords(sale.total)}</p>
          <div className="bd-pay"><Paid sale={sale} open={open} /></div>
          <CompNote />
          {(terms.length > 0 || sale.notes) && <div className="bd-terms"><b>Terms &amp; Notes:</b>{terms.map((x, i) => <p key={i}>• {x}</p>)}{sale.notes && <p>• {sale.notes}</p>}</div>}
        </div>
        <div className="bd-sum">
          {rows.slice(0, t).map((r, n) => <SumRow key={n} r={r} />)}
          <div className="bd-total"><span>TOTAL</span><b>{rs(rows[t].value)}</b></div>
          {after.map((r, n) => <SumRow key={n} r={r} />)}
        </div>
      </section>
      <SheetFoot shop={shop} />
    </article>
  );
}

// Advance receipt on a thermal roll: bill details, an Item / Qty / Rate / Amount table, the total between double rules, then what was paid.
function AdvanceThermal({ sale, shop, paper }) {
  const showGst = shop.gstin && shop.showGst?.[sale.channel];
  const row = (l, v, cls = '') => <div className={`inv-tr ${cls}`}><span>{l}</span><span>{v}</span></div>;
  const rows = billRows(sale);
  const extras = rows.slice(0, rows.findIndex(r => r.kind === 'total')).filter(r => r.value != null && !/^sub ?total/i.test(r.label));
  const qty = sale.items.reduce((n, i) => n + i.quantity, 0);
  // stitching due date: the earliest one set on the garments of this order
  const due = sale.items.map(i => i.variant?.measure?.dueDate || i.measure?.dueDate).filter(Boolean).sort()[0] || null;
  const via = sale.depositMode === 'split' ? Object.entries(sale.depositSplit || {}).filter(([, v]) => v > 0).map(([k, v]) => `${MODE[k] || k} ${num2(v)}`).join(' + ') : (MODE[sale.depositMode] || sale.depositMode);
  return (
    <article className={`inv-th adv w${paper}`}>
      <h1>{shop.name}</h1>
      <p className="c">{(shop.address || []).join(', ')}</p>
      {shop.phone && <p className="c">Ph: {phoneShown(shop.phone)}</p>}
      {showGst && <p className="c">GSTIN: {shop.gstin}</p>}
      <hr />
      <p className="c title">ADVANCE RECEIPT</p>
      <hr />
      <p>Bill No: {sale.invoiceNo}</p>
      {row(`Date: ${thDate(sale.billDate)}`, thTime(sale.createdAt))}
      <p>Name: {sale.customerName || 'Walk-in'}{sale.customerPhone ? ` · ${sale.customerPhone}` : ''}</p>
      <hr />
      <ThItems paper={paper} items={sale.items} incl={!!(sale.isGst && sale.tax > 0 && (sale.taxInclusive ?? sale.gstInclusive))} />
      <hr />
      {row(`Items: ${sale.items.length}   Qty: ${qty}`, money(rows[0].value))}
      {extras.filter(r => r.label !== 'TAXABLE VALUE' && !/^total gst/i.test(r.label)).map((r, n) => <div key={n}>{row(thLabel(r.label, paper), r.value < 0 ? `-${money(-r.value)}` : money(r.value))}</div>)}
      <hr className="dbl" />
      {row('TOTAL', money(sale.total), 'tot')}
      <hr className="dbl" />
      {row('Advance Paid:', money(sale.deposit), 'b')}
      {via && row('Advance Paid Via:', via)}
      {row('Balance Due:', money(sale.total - sale.deposit), 'b')}
      {(sale.deliveryDate || due) && row('Due Date:', longDate(sale.deliveryDate || due), 'b')}
      <hr />
      <p className="c b">thank you — come again</p>
      <p className="c">* * *</p>
    </article>
  );
}

// The thermal roll receipt (58 or 80 mm).
// Thermal receipt helpers: a dd-mm-yyyy date, a 12-hour clock, and the item table. On an 80 mm roll the item name sits in the
// first column (wrapping between words); on a narrow 58 mm roll it gets its own line, with Qty / Rate / Amount under it.
// short receipt labels: "Coupon FEST5 @ 5%", "Manual Discount @ 5%", "CGST @ 2.5%"
const thLabel = (l, paper) => String(paper) === '58' ? thLabel0(l).replace('Manual Discount', 'Manual Disc.') : thLabel0(l);
const thLabel0 = l => {
  const c = l.match(/^Coupon discount( reversed)? \(([^·)\s]+)(?:\s*·\s*([\d.]+%))?\)$/);
  if (c) return `Coupon ${c[2]}${c[1] ? ' rev.' : ''}${c[3] ? ` @ ${c[3]}` : ''}`;
  const m = l.match(/^Manual discount( reversed)?(?: \(([\d.]+%)\))?$/);
  if (m) return `Manual Discount${m[1] ? ' rev.' : ''}${m[2] ? ` @ ${m[2]}` : ''}`;
  return l.replace(/\s*\((\d+(?:\.\d+)?%)\)/, ' @ $1');
};
const thDate = d => String(d || '').slice(0, 10).split('-').reverse().join('-');
const thTime = t => t ? new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(t)).toUpperCase() : '';
// thermal item table: a ruled grid, one row per item with Item | Qty | Rate | Amount columns; long names wrap
// inside the Item column. On the narrow 58mm roll whole-rupee figures drop the ".00" so the item name keeps room.
function ThItems({ items, incl = false, paper }) {
  const line = i => incl ? (i.lineTotal || 0) + (i.tax || 0) : i.lineTotal, unit = i => incl ? Math.round(line(i) / (i.quantity || 1)) : i.unitPrice;
  const name = i => `${i.name}${i.variant?.size ? ` (${i.variant.size})` : ''}`;
  const f = v => String(paper) === '58' && Number(v) % 100 === 0 ? num2(v).replace(/\.00$/, '') : num2(v);
  return (
    <div className="th-items">
      <table className="th-tbl"><thead><tr><th className="l">Item</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead>
        <tbody>{items.map((i, n) => <tr key={n}><td className="l">{name(i)}</td><td>{i.quantity}</td><td>{f(unit(i))}</td><td>{f(line(i))}</td></tr>)}</tbody></table>
    </div>);
}

// The thermal roll receipt (58 or 80 mm): shop header, TAX INVOICE, bill details, an Item / Qty / Rate / Amount table,
// discount and GST, the total between double rules, then the bill total, how it was paid and the balance due.
export function Thermal({ sale, shop, paper }) {
  if ('deposit' in sale && !('paymentMode' in sale) && sale.status !== 'cancelled') return <AdvanceThermal sale={sale} shop={shop} paper={paper} />;
  const showGst = shop.gstin && shop.showGst?.[sale.channel];
  const row = (l, v, cls = '') => <div className={`inv-tr ${cls}`}><span>{l}</span><span>{v}</span></div>;
  const rows = billRows(sale); const t = rows.findIndex(r => r.kind === 'total');
  const amt2 = v => v == null ? '' : v < 0 ? `-${money(-v)}` : money(v);
  const qty = sale.items.reduce((n, i) => n + i.quantity, 0);
  const pre = rows.slice(0, t).filter(r => !/^sub ?total/i.test(r.label) && r.label !== 'TAXABLE VALUE' && !/^total gst/i.test(r.label));
  const post = rows.slice(t + 1).flatMap(r => {
    // "Paid Via: Split" (each mode and amount is listed under it)
    if (/^Payment: /.test(r.label) && r.value == null) return { label: 'Paid Via:', value: r.label.replace('Payment: ', '').replace(/ \(.*\)$/, ''), text: true };
    // "Less: returned" with the return number on the line under it
    const ret = r.label.match(/^Less: returned \((.+)\)$/);
    if (ret) return [{ ...r, label: 'Less: returned:' }, { label: ret[1], value: null, kind: 'paysub', text: true }];
    if (r.label === 'NET AFTER RETURNS') return { ...r, label: 'Net after returns:' };
    if (r.label === 'Amount paid' || r.label === 'Amount paid so far') return { ...r, label: 'Total Paid:', kind: 'strong' };
    const [l, when] = r.label.replace('Deposit Paid', 'Advance Paid').replace('Final Balance Paid', 'Balance Paid').replace('Remaining Balance (Fully Settled)', 'Balance Due').split(/ · (?=\d{2} )/);
    const via = r.value != null && r.note ? ` (${r.note.split(' + ').map(m => /gpay|upi/i.test(m) ? 'GPay' : m.charAt(0) + m.slice(1).toLowerCase()).join(' + ')})` : '';
    const main = { ...r, label: `${l}${via}${r.value != null && r.kind !== 'paysub' && !/:$/.test(l) ? ':' : ''}`, note: r.note };
    return when ? [main, { label: `on ${when}`, value: null, kind: 'paysub', text: true }] : [main];
  });
  const settled = !post.some(r => /^Balance Due/.test(r.label)) && sale.status !== 'voided';
  return (
    <article className={`inv-th w${paper}`}>
      {sale.status === 'voided' && <p className="inv-th-void">*** VOID ***</p>}
      <h1>{shop.name}</h1>
      <p className="c">{(shop.address || []).join(', ')}</p>
      {shop.phone && <p className="c">Ph: {phoneShown(shop.phone)}</p>}
      {showGst && <p className="c b">GSTIN: {shop.gstin}</p>}
      <hr />
      <p className="c title">{sale.isGst ? 'TAX INVOICE' : 'INVOICE'}</p>
      <hr />
      <p>Bill No: {sale.invoiceNo}</p>
      {row(`Date: ${thDate(sale.billDate)}`, thTime(sale.createdAt))}
      <p>Name: {sale.customerName || 'Walk-in'}{sale.customerPhone ? ` · ${sale.customerPhone}` : ''}</p>
      <hr />
      <ThItems paper={paper} items={sale.items} incl={!!(sale.isGst && sale.tax > 0 && (sale.taxInclusive ?? sale.gstInclusive))} />
      <hr />
      {row(`Items: ${sale.items.length}   Qty: ${qty}`, money(rows[0].value))}
      {pre.map((r, n) => <div key={n}>{row(thLabel(r.label, paper), amt2(r.value))}</div>)}
      <hr className="dbl" />
      {row('TOTAL', money(sale.total), 'tot')}
      <hr className="dbl" />
      {sale.status !== 'voided' && row('Bill Total:', money(sale.total))}
      {post.map((r, n) => <div key={n}>{row(r.label, r.text ? r.value : r.value == null ? (r.note || '') : amt2(r.value), r.kind === 'paysub' ? 'ind' : r.kind === 'strong' ? 'b' : '')}</div>)}
      {settled && row('Balance Due:', money(0), 'b')}
      <hr />
      <p className="c b">thank you — come again</p>
      <p className="c">* * *</p>
    </article>
  );
}

// The credit note for a return: what came back, what the customer kept, and the refund. Same layout as the invoice.
function ReturnDoc({ ret, shop }) {
  const rows = returnRows(ret);
  const t = rows.findIndex(r => r.kind === 'total');
  const split = [['cash', ret.refundCash], ['upi', ret.refundUpi], ['card', ret.refundCard]].filter(([, v]) => v > 0);
  const items = (list, kept) => (
    <div className="bd-tw"><table className="bd-items">
      <thead><tr><th>#</th><th>ITEM</th><th className="c">QTY</th><th className="r">RATE</th><th className="r">AMOUNT</th></tr></thead>
      <tbody>{list.map((i, n) => <tr key={n}><td className="n">{n + 1}</td><td className="d">{i.name}{variantText(i.variant)}</td><td className="c" data-l="QTY">{i.qty} of {i.sold}</td><td className="r m" data-l="RATE">{rs(i.unitPrice)}</td><td className="r m b" data-l="TOTAL">{kept ? '—' : rs(i.amount)}</td></tr>)}</tbody>
    </table></div>);
  return (
    <article className="bill-doc bd2">
      <div className="inv-retbanner" role="note"><b>RETURN INVOICE for bill #{ret.invoiceNo}</b>{ret.origToken && <span><a href={`/invoice/${ret.origToken}`}>View the original bill #{ret.invoiceNo}</a>{ret.otherReturns?.map(o => <i key={o.returnNo}> · {o.returnNo}</i>)}</span>}</div>
      <SheetHead shop={shop} title="RETURN INVOICE" no={ret.returnNo} date={longDate(String(ret.createdAt).slice(0, 10))} time={ret.createdAt ? clock(ret.createdAt) : ''} />
      <BilledTo name={ret.customerName} phone={ret.customerPhone} shop={shop} mode={`Refund · ${MODE[ret.refundMode] || ret.refundMode || 'Cash'}`} pills={[['bad', 'REFUNDED'], ['plain', `BILL #${ret.invoiceNo}`]]} />
      <p className="bd-l bd-sec">ITEMS RETURNED</p>
      {items(ret.returned)}
      <p className="bd-l bd-sec">ITEMS NOT RETURNED (KEPT BY THE CUSTOMER)</p>
      {ret.kept.length ? items(ret.kept, true) : <p className="bd-none">Nothing — every item on invoice #{ret.invoiceNo} has now been returned.</p>}
      <section className="bd-foot">
        <div className="bd-left">
          <p className="bd-l">REFUND IN WORDS</p>
          <p className="bd-wd">{inWords(ret.total)}</p>
          <div className="bd-pay">
            <PayLine l="Original Bill:" v={`#${ret.invoiceNo} · ${longDate(ret.billDate)}`} />
            <PayLine l="Refund Via:" v={ret.refundMode === 'split' ? split.map(([k]) => MODE[k] || k).join(' + ') : (MODE[ret.refundMode] || ret.refundMode || 'Cash')} />
            {ret.refundMode === 'split' && split.map(([k, v]) => <PayLine key={k} l={MODE[k] || k} v={rs(v)} cls="sub" />)}
            <PayLine l="Amount Refunded:" v={rs(ret.total)} cls="ok" />
          </div>
          <CompNote />
          <div className="bd-terms"><b>Terms &amp; Notes:</b>
            {ret.reason && <p>• Reason: {ret.reason}</p>}
            {ret.approvedBy && <p>• Refund approved by {ret.approvedBy}</p>}
            <p>• {ret.deliveryFee > 0 ? `Delivery charge of ${rs(ret.deliveryFee)} is not refunded.` : 'Delivery charges are not refunded on returns.'}</p>
            {ret.otherReturns?.map(r => <p key={r.returnNo}>• Also returned: {r.returnNo} · {rs(r.total)}</p>)}
          </div>
        </div>
        <div className="bd-sum">
          {rows.slice(0, t).map((r, n) => <SumRow key={n} r={r} />)}
          <div className="bd-total"><span>{rows[t].label}</span><b>{rs(rows[t].value)}</b></div>
        </div>
      </section>
      <SheetFoot shop={shop} />
    </article>
  );
}

// The return (credit note) on a thermal roll.
function ReturnThermal({ ret, shop, paper }) {
  const row = (l, v, cls = '') => <div className={`inv-tr ${cls}`}><span>{l}</span><span>{v}</span></div>;
  return (
    <article className={`inv-th w${paper}`}>
      <h1>{shop.name}</h1>
      <p className="c">{(shop.address || []).join(', ')}</p>
      {shop.phone && <p className="c">Ph: {phoneShown(shop.phone)}</p>}
      <hr />
      {row('RETURN INVOICE', `#${ret.returnNo}`, 'b')}
      {row('Date:', `${longDate(String(ret.createdAt).slice(0, 10))} ${clock(ret.createdAt)}`)}
      {row('Against bill:', `#${ret.invoiceNo}`)}
      {row('Customer:', ret.customerName || 'Guest', 'cb')}
      <hr />
      <div className="inv-tr b"><span>Returned</span><span className="q">Qty</span><span>Amt</span></div>
      <hr className="soft" />
      {ret.returned.map((i, n) => <div key={n} className="inv-ti"><div className="inv-tr"><span className="nm">{i.name}</span><span className="q">{i.qty}</span><span>{num2(i.amount)}</span></div><hr className="soft" /></div>)}
      {returnRows(ret).map((r, n) => r.kind === 'total'
        ? <div key={n}><hr />{row(`${r.label}:`, money(r.value), 'tot')}<hr /></div>
        : <div key={n}>{row(r.kind === 'paysub' ? `  ${r.label}` : r.label, r.value == null ? '' : r.value < 0 ? `- ${num2(-r.value)}` : num2(r.value), r.kind === 'paysub' || r.kind === 'muted' ? 'sub' : r.kind === 'pay' || r.kind === 'strong' ? 'b' : '')}</div>)}
      {ret.reason && <p className="c words">Reason: {ret.reason}</p>}
      <p className="c words">{inWords(ret.total).toUpperCase()}</p>
      <p className="c thanks">Credit note against invoice #{ret.invoiceNo}</p>
    </article>
  );
}

export const PAGE = { a4: 'A4; margin: 10mm', a5: 'A5; margin: 8mm', 80: '80mm auto; margin: 2mm', 58: '58mm auto; margin: 2mm' };
// A4 / A5 print the invoice exactly as it looks on screen (860 px wide), scaled down to the printable width.
export const FIT = { a4: 190 / 860, a5: 132 / 860 };
// iPhone / iPad print with their own ~18 mm margins: A4 leaves ~174 mm, A5 ~112 mm.
export const IOS_FIT = { a4: 172 / 860, a5: 110 / 860 };
// iPhone / iPad ignore the margins set here and print A4 with their own ~18 mm margins (about 174 mm usable), so there the sheet is fitted to 172 mm.
export const SHEET_CSS = (z, iz = z) => `@media print { .bill-doc { width: 860px !important; max-width: none !important; padding: 0 !important; border: 0 !important; border-radius: 0 !important; box-shadow: none !important; zoom: ${(z * 96 / 25.4).toFixed(4)} } }`
  + `@supports (-webkit-touch-callout: none) { @media print { .bill-doc { zoom: ${(Math.min(z, iz) * 96 / 25.4).toFixed(4)} !important } } }`;

// iPhone printing: a full-screen print view of the bill's page pictures, the only thing printed while it is open
function IosPics({ pics, paper, onDone }) { // eslint-disable-line react/prop-types
  useEffect(() => {
    if (!pics) return;
    document.documentElement.classList.add('ios-pics-on'); // stays until Done: iPhone may report "after print" while its print screen is still open
    return () => document.documentElement.classList.remove('ios-pics-on');
  }, [pics]);
  if (!pics) return null;
  const ready = Array.isArray(pics), size = String(paper || 'a4').toUpperCase();
  return createPortal(
    <div className="ios-pics" role="dialog" aria-modal="true" aria-label="Print bill">
      <div className="ios-pics-bar">
        <span><b>Print · {size}</b><small>{ready ? `${pics.length} page${pics.length > 1 ? 's' : ''} · ready` : 'Preparing…'}</small></span>
        <button type="button" className="ios-pics-done" onClick={onDone}>Done</button>
        <button type="button" className="ios-pics-print" disabled={!ready} onClick={() => window.print()}>Print</button>
      </div>
      {ready ? pics.map((pg, i) => <div className="ios-pg" key={i}><img src={pg.src} alt={`Page ${i + 1}`} /></div>)
        : <div className="ios-pics-wait" role="status"><i aria-hidden="true" />Preparing the {size} bill for printing…</div>}
    </div>, document.body);
}

export default function InvoicePage() {
  const { token } = useParams(); const [qs] = useSearchParams(); const { user } = useApp();
  const [d, setD] = useState(null); const [err, setErr] = useState(); const [copied, setCopied] = useState(false); const [ps, setPs] = useState(false); const [busy, setBusy] = useState(false); const [ret, setRet] = useState(false); const nav = useNavigate();
  const [pics, setPics] = useState(null); // iPhone printing: the bill as page pictures
  const wantsThermal = qs.get('fmt') === 'thermal';
  const [fmt, setFmt] = useState(wantsThermal ? 'thermal' : 'a4');
  const [paper, setPaper] = useState(qs.get('size') || (wantsThermal ? readPrintPrefs().paper : 'a4'));
  const load = () => api('/invoice/' + encodeURIComponent(token)).then(setD).catch(e => setErr(e.message));
  useEffect(() => { load() }, [token]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { // the paper the browser prints on
    let el = document.getElementById('inv-page-size'); if (!el) { el = document.createElement('style'); el.id = 'inv-page-size'; document.head.appendChild(el) }
    el.textContent = `@page { size: ${PAGE[paper] || PAGE.a4} }` + (FIT[paper] || !PAGE[paper] ? SHEET_CSS(FIT[paper] || FIT.a4, IOS_FIT[paper] || IOS_FIT.a4) : '');
  }, [paper]);
  // iPhone / iPad Safari ignore the page size and margins and print the web page at its own scale, so the A4 / A5 bill gets cut off.
  // There the bill is pictured at desktop width, cut into pages, and the pictures are printed: a picture always fits the paper.
  const printSheet = (type, p) => {
    setFmt(type === 'thermal' ? 'thermal' : 'a4'); setPaper(p); setPs(false);
    if (!IOS || type === 'thermal') { setTimeout(() => window.print(), 350); return }
    setPics('wait'); invoicePages(token, p).then(setPics).catch(e => { setPics(null); window.alert(e.message) });
  };
  useEffect(() => { if (Array.isArray(pics)) { const t = setTimeout(() => window.print(), 400); return () => clearTimeout(t) } }, [pics]);
  useEffect(() => { if (d && qs.get('print') === '1') { if (!qs.get('size')) { setPs(true); return } const t = setTimeout(() => printSheet(qs.get('fmt') === 'thermal' ? 'thermal' : 'sheet', qs.get('size')), 700); return () => clearTimeout(t) } }, [d]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { // Ctrl+P / Cmd+P asks the paper first too
    const k = e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p' && window.self === window.top) { e.preventDefault(); setPs(true) } };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, []);
  // ?pdf=1 (hidden frame of "Download invoice"): hand the A4 sheet back as a PDF file
  useEffect(() => {
    if (!(d || err) || !['1', 'img'].includes(qs.get('pdf')) || window.parent === window) return;
    if (qs.get('pdf') === 'img') { // iPhone printing: the page pictures
      const send = pages => window.parent.postMessage({ type: 'invoice-pages', pages, key: qs.get('k') }, location.origin);
      if (err) { send(null); return }
      const t = setTimeout(() => sheetPages(document.querySelector('.bill-doc'), qs.get('size') || 'a4').then(send).catch(() => send(null)), 250); return () => clearTimeout(t);
    }
    const send = blob => window.parent.postMessage({ type: 'invoice-pdf', blob, key: qs.get('k') }, location.origin);
    if (err) { send(null); return }
    const t = setTimeout(() => sheetToPdf(document.querySelector('.bill-doc')).then(send).catch(() => send(null)), 250); return () => clearTimeout(t);
  }, [d, err]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { document.title = d ? (d.kind === 'return' ? `Return ${d.ret.returnNo} · ${d.shop.name}` : `Invoice ${d.sale.invoiceNo} · ${d.shop.name}`) : 'Invoice' }, [d]);

  if (err) return <div className="inv-page"><p className="inv-err">{err}</p></div>;
  if (!d) return <div className="inv-page"><p className="inv-err" style={{ visibility: 'hidden' }}>Loading invoice…</p></div>;
  const { shop } = d;
  if (d.kind === 'return') return (
    <div className="inv-page">
      {window.self === window.top && !!user && ['owner', 'admin', 'cashier'].includes(user.role) && <div className="inv-bar"><Link className="inv-btn" to={`/invoice/${d.ret.invoiceNo ? '' : ''}`} onClick={e => { e.preventDefault(); history.back() }}>← Back</Link><span className="inv-grow" />{d.ret.customerPhone && <a className="inv-btn" href={`https://api.whatsapp.com/send?phone=${String(d.ret.customerPhone).replace(/\D/g, '').slice(-10).replace(/^(\d{10})$/, '91$1')}&text=${encodeURIComponent(returnMessage(d.ret, { shop, link: `${location.origin}/invoice/${token}` }))}`} target="_blank" rel="noopener noreferrer">Share WhatsApp</a>}<button className="inv-btn dark" onClick={() => setPs(true)}><PrintIcon size={15} /> Print</button></div>}
      {fmt === 'thermal' ? <ReturnThermal ret={d.ret} shop={shop} paper={paper} /> : <ReturnDoc ret={d.ret} shop={shop} />}
      {ps && <PrintSettings onClose={() => setPs(false)} onPrint={({ type, paper: p }) => printSheet(type, p)} />}
      <IosPics pics={pics} paper={paper} onDone={() => setPics(null)} />
    </div>
  );
  const { sale } = d;
  const staff = !!user && ['owner', 'admin', 'cashier'].includes(user.role), manager = !!user && ['owner', 'admin'].includes(user.role);
  const link = `${location.origin}/invoice/${token}`;
  const digits = String(sale.customerPhone || '').replace(/\D/g, '').slice(-10);
  const wa = `https://api.whatsapp.com/send?phone=${digits.length === 10 ? '91' + digits : ''}&text=${encodeURIComponent(billMessage(sale, { shop, link }))}`;
  const copy = async () => { try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1800) } catch { window.prompt('Copy this link', link) } };
  const printNow = ({ type, paper: p }) => printSheet(type, p);
  const voidIt = async () => {
    const reason = window.prompt('Reason for voiding this invoice? Stock will be returned.'); if (!reason) return;
    setBusy(true);
    try { await api(`/admin/pos/sales/${encodeURIComponent(sale.invoiceNo)}/void`, { method: 'POST', body: { reason } }); await load() } catch (e) { window.alert(e.message) } finally { setBusy(false) }
  };
  const mob = false; // phones show the same bill as desktop, scaled down to the screen (lib/fitDocs.js); the one-card phone layout is no longer used
  return (
    <div className={`inv-page${mob ? ' mob-on' : ''}${staff ? ' is-staff' : ''}`}>
      {window.self === window.top && staff && <div className="inv-bar">
        {staff ? <Link className="inv-btn" to="/admin/billing/orders">← Return to POS</Link> : <Link className="inv-btn" to="/">← {shop.name}</Link>}
        <span className="inv-grow" />
        <a className="inv-btn" href={wa} target="_blank" rel="noopener noreferrer">Share WhatsApp</a>
        <button className="inv-btn" onClick={copy}>{copied ? 'Link copied ✓' : 'Copy Link'}</button>
        {manager && sale.status === 'completed' && sale.items.some(i => i.quantity > (i.returnedQty || 0)) && <button className="inv-btn" onClick={() => setRet(true)}>↩ Return items</button>}
        {manager && sale.status === 'completed' && !(sale.returns?.length) && <button className="inv-btn bad" onClick={voidIt} disabled={busy}>Void</button>}
        <button className="inv-btn dark" onClick={() => setPs(true)}><PrintIcon size={15} /> Print</button>
      </div>}
      {window.self === window.top && !staff && <div className="inv-cust"><InvoiceDownload token={token} number={sale.invoiceNo} className="inv-btn dark" /></div>}
      {fmt === 'thermal' ? <Thermal sale={sale} shop={shop} paper={paper} /> : <A4Doc sale={sale} shop={shop} />}
      {mob && <InvoiceMobile sale={sale} shop={shop} />}
      {ret && <ReturnWindow invoiceNo={sale.invoiceNo} onClose={() => setRet(false)} onDone={r => { setRet(false); nav('/invoice/' + r.shareToken) }} />}
      {ps && <PrintSettings onClose={() => setPs(false)} onPrint={printNow} />}
      <IosPics pics={pics} paper={paper} onDone={() => setPics(null)} />
    </div>
  );
}
