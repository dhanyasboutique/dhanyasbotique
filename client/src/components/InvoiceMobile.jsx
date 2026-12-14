import { DEFAULT_LOGO } from './Wordmark';
import { brand } from '../config/content';
import { billRows, payRows } from '../lib/billSummary';
import { MODE, clock, inWords, money as money2 } from '../lib/invoiceFormat';

// The invoice as it opens on a phone: one card (shop, invoice number and time, billed to, payment, items, totals,
// amount in words and the thank-you footer). Only shown on phone-sized screens; desktop and every printout keep the A4 / thermal layouts.
const money = v => Math.round(v) % 100 === 0 ? money2(v).replace(/\.00$/, '') : money2(v); // ₹899 rather than ₹899.00, paise only when there are any
const phoneShown = p => { const d = String(p || '').replace(/\D/g, ''); return d.length === 10 ? `+91 ${d}` : p || '' };
const amt = v => v < 0 ? `- ${money(-v)}` : money(v);
const shortDate = d => new Date(`${String(d).slice(0, 10)}T12:00:00+05:30`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
const variantText = (v, name = '') => v?.size ? ` (${v.size}${v.color && v.color !== 'Default' && !name.toLowerCase().includes(v.color.toLowerCase()) ? `, ${v.color}` : ''})` : '';

export default function InvoiceMobile({ sale, shop }) {
  const open = 'deposit' in sale && !('paymentMode' in sale);
  const rows = billRows(sale); const t = rows.findIndex(r => r.kind === 'total');
  const before = rows.slice(0, t).filter(r => r.kind !== 'muted' || r.label === 'TAXABLE VALUE');
  const after = rows.filter(r => /^(Less: returned|NET AFTER)/.test(r.label));
  const pays = payRows(sale);
  const mode = open ? `Advance · ${MODE[sale.depositMode] || sale.depositMode || ''}` : sale.advance ? 'Advance + balance' : (MODE[sale.paymentMode] || sale.paymentMode || '');
  const status = sale.status === 'voided' ? ['VOID', 'bad'] : open ? (sale.status === 'cancelled' ? ['CANCELLED', 'bad'] : ['BALANCE DUE', 'due']) : ['PAID', 'ok'];
  const channel = sale.channel === 'wholesale' ? 'WHOLESALE' : sale.source === 'online' ? 'ONLINE' : 'IN-STORE';
  const simple = !open && !sale.advance && sale.status !== 'voided' && sale.paymentMode !== 'split';
  const tendered = sale.paymentMode === 'cash' && sale.cashTendered > sale.total ? sale.cashTendered : sale.total;
  const site = typeof location !== 'undefined' ? location.host.replace(/^(?!www\.)(?=[^.]+\.[^.]+$)/, 'www.') : '';
  const contact = [shop.email, shop.phone && phoneShown(shop.phone), site].filter(Boolean);
  return (
    <div className="inv-mob">
      <article className="im-card">
        {sale.status === 'voided' && <div className="im-void" aria-hidden="true">VOID</div>}
        <header className="im-head">
          <img src={shop.logo || DEFAULT_LOGO} alt="" />
          <div className="im-shop"><h1>{shop.name}</h1><p>{brand.tagline || 'BOUTIQUE & TAILORS'}</p></div>
          <div className="im-meta"><p className="im-kind">{open ? 'ADVANCE' : sale.isGst ? 'TAX INVOICE' : 'INVOICE'}</p><p className="im-no">#{sale.invoiceNo}</p><p className="im-when">{shortDate(sale.billDate)}{sale.createdAt ? ` · ${clock(sale.createdAt)}` : ''}</p></div>
        </header>
        <section className="im-sec">
          <p className="im-l">BILLED TO</p>
          <b className="im-name">{sale.customerName || 'Walk-in Customer'}</b>
          {sale.customerPhone && <p className="im-ph"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z" /></svg>{phoneShown(sale.customerPhone)}</p>}
          {sale.customerAddress && <p className="im-ph">{sale.customerAddress}</p>}
          <p className="im-l im-gap">PAYMENT</p>
          <b className="im-name">{mode}</b>
          <div className="im-chips"><span className={`im-chip ${status[1]}`}><i />{status[0]}</span><span className="im-chip">{channel}</span></div>
          {sale.returns?.length > 0 && <p className="im-ret">Returned: {sale.returns.map(r => <a key={r.returnNo} href={`/invoice/${r.shareToken}`}>{r.returnNo}</a>)}</p>}
        </section>
        <section className="im-items">
          <table>
            <thead><tr><th>#</th><th>ITEM</th><th className="c">QTY</th><th className="r">RATE</th><th className="r">AMOUNT</th></tr></thead>
            <tbody>{sale.items.map((i, n) => (
              <tr key={n}><td className="n">{n + 1}</td>
                <td className="d">{i.name}{variantText(i.variant, i.name)}{i.returnedQty > 0 && <small>returned {i.returnedQty}</small>}</td>
                <td className="c">{i.quantity}</td><td className="r m">{money(i.unitPrice)}</td><td className="r b">{money(i.lineTotal)}</td></tr>))}
            </tbody>
          </table>
          <div className="im-sum">
            {before.map((r, n) => <p key={n}><span>{r.label === 'TAXABLE VALUE' ? 'Taxable value' : r.label}</span><b>{amt(r.value)}</b></p>)}
            {!(sale.deliveryFee > 0) && <p><span>Delivery</span><b>Free</b></p>}
          </div>
          <div className="im-total"><span>TOTAL</span><b>{money(sale.total)}</b></div>
          <div className="im-pay">
            {simple
              ? <><p><span>Paid via {MODE[sale.paymentMode] || sale.paymentMode}</span><b>{money(tendered)}</b></p>
                {tendered > sale.total && <p className="sub"><span>Change returned</span><b>{money(tendered - sale.total)}</b></p>}</>
              : pays.map((r, n) => <p key={n} className={r.kind === 'paysub' ? 'sub' : r.kind === 'strong' ? 'strong' : ''}><span>{r.label}{r.note ? ` · ${r.note}` : ''}</span>{r.value != null && <b>{money(r.value)}</b>}</p>)}
            {after.map((r, n) => <p key={'a' + n} className={r.kind === 'strong' ? 'strong' : ''}><span>{r.label}</span><b>{amt(r.value)}</b></p>)}
          </div>
          <p className="im-l im-gap">AMOUNT IN WORDS</p>
          <p className="im-words">{inWords(sale.total)}</p>
          {sale.notes && <p className="im-note">{sale.notes}</p>}
          <p className="im-cg"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /><path d="m9 12 2 2 4-4" /></svg> Computer-generated invoice — no signature required.</p>
        </section>
        <footer className="im-foot">
          <p className="im-thanks">Thank you for shopping with {shop.name}!</p>
          {contact.length > 0 && <p>{contact.join(' · ')}</p>}
          {brand.credit && <p className="im-pw">Powered by <b>{brand.credit}</b></p>}
        </footer>
      </article>
    </div>
  );
}
