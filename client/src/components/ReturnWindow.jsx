import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import { useApp } from '../context/App';
import Modal from './Modal';
import { money } from '../lib/invoiceFormat';

const toPaise = s => { const n = Math.round(parseFloat(String(s ?? '').replace(/,/g, '')) * 100); return Number.isFinite(n) && n > 0 ? n : 0 };

// Return items window (Order History → Return on any bill, and the invoice page).
//  - how many of each line come back, and a tick per item: ticked items go back into stock, unticked ones do not
//    (manual items — services, custom items — never touch stock);
//  - how the refund is paid (cash, GPay / UPI, card or a split);
//  - the delivery charge is never refunded;
//  - an admin has to confirm the refund: an owner / admin ticks the box, any other staff member types the admin password.
// kind = 'return' (items come back and go back into stock) or 'refund' (money back; items stay out of stock unless ticked, e.g. damaged).
export default function ReturnWindow({ invoiceNo, onClose, onDone, kind = 'return' }) {
  const isRefund = kind === 'refund';
  const { user } = useApp();
  const admin = ['owner', 'admin'].includes(user?.role);
  const [full, setFull] = useState(null); const [qty, setQty] = useState({}); const [back, setBack] = useState({}); const [reason, setReason] = useState('');
  const [mode, setMode] = useState('cash'); const [split, setSplit] = useState({ cash: '', upi: '', card: '' });
  const [ok, setOk] = useState(false); const [pwd, setPwd] = useState(''); const [err, setErr] = useState(); const [busy, setBusy] = useState(false);
  useEffect(() => { api('/admin/pos/sales/' + encodeURIComponent(invoiceNo)).then(setFull).catch(e => setErr(e.message)) }, [invoiceNo]);
  const left = i => i.quantity - (i.returnedQty || 0);
  const picked = Object.entries(qty).filter(([, n]) => n > 0);
  const refund = useMemo(() => (full?.items || []).reduce((s, i) => s + Math.round((i.lineTotal - i.discount + i.tax) * (qty[i.id] || 0) / i.quantity), 0), [full, qty]);
  const splitSum = toPaise(split.cash) + toPaise(split.upi) + toPaise(split.card);
  const stocked = i => i.stocked !== false && !!i.sku;
  const canGo = picked.length && (admin ? ok : pwd.length > 0) && (mode !== 'split' || splitSum === refund) && !busy;
  const go = async () => {
    setBusy(true); setErr();
    try {
      const r = await api(`/admin/pos/sales/${encodeURIComponent(invoiceNo)}/returns`, { method: 'POST', body: {
        items: picked.map(([itemId, n]) => { const it = full.items.find(x => x.id === +itemId); return { itemId: +itemId, qty: n, restock: stocked(it) && (isRefund ? back[itemId] === true : back[itemId] !== false) } }),
        reason, refundMode: mode, ...(mode === 'split' ? { refundSplit: { cash: toPaise(split.cash), upi: toPaise(split.upi), card: toPaise(split.card) } } : {}),
        approval: admin ? { approved: ok } : { adminPassword: pwd } } });
      onDone(r);
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  };
  const pay = [['cash', 'Cash'], ['upi', 'GPay / UPI'], ['card', 'Card'], ['split', 'Split']];
  const card = (title, kids) => <section className="cm-card"><h4>{title}</h4>{kids}</section>;
  const nothing = full && !full.items.some(i => left(i) > 0);
  return (
    <Modal title={`${isRefund ? 'Refund' : 'Return / Refund'} · bill ${invoiceNo}`} sub={isRefund ? 'Money back to the customer. Items stay out of stock unless you tick them.' : 'Ticked items go back into stock and the customer is refunded. Untick an item (e.g. damaged) to refund it without restocking.'} wide className="cm cm-ret" onClose={onClose}
      footer={<><button type="button" className="dpos-btn ghost" onClick={onClose}>Cancel</button><button type="button" className="dpos-btn" disabled={!canGo} onClick={go}>{busy ? 'Processing…' : `${isRefund ? 'Confirm refund' : 'Confirm return / refund'} ${money(refund)}`}</button></>}>
      {err && <p className="dpos-err" role="alert">{err}</p>}
      {!full ? <p className="muted">Loading…</p> : (
        <>
          <div className="cm-cols">
            <div className="cm-col">
              {card(isRefund ? 'Items being refunded' : 'Items being returned', <>
                <div className="cm-items">
                  <div className="cm-row cm-th"><span>Item</span><span>Return</span><span>Stock</span></div>
                  {full.items.map(i => (
                    <div className="cm-row" key={i.id}>
                      <span className="cm-n"><b>{i.name}</b><small>Bought {i.quantity} · {money(Math.round(i.lineTotal / i.quantity))} each{i.returnedQty ? ` · already returned ${i.returnedQty}` : ''}</small></span>
                      {left(i) > 0 ? <span className="cm-q"><input type="text" inputMode="numeric" autoComplete="off" value={qty[i.id] || ''} placeholder="0" aria-label={`Quantity of ${i.name} to return`} onFocus={e => e.target.select()} onChange={e => { const n = e.target.value.replace(/\D/g, '').slice(0, 5); setQty(q => ({ ...q, [i.id]: n ? Math.min(left(i), Number(n)) : 0 })) }} />
                        <button type="button" onClick={() => setQty(q => ({ ...q, [i.id]: left(i) }))}>of {left(i)}</button></span> : <span className="cm-done">Fully returned</span>}
                      {stocked(i) ? <label className="cm-chk"><input type="checkbox" checked={isRefund ? back[i.id] === true : back[i.id] !== false} disabled={!(qty[i.id] > 0)} onChange={e => setBack(b => ({ ...b, [i.id]: e.target.checked }))} aria-label={`Put ${i.name} back into stock`} /> Add back to stock</label> : <span className="cm-done">Manual item (no stock)</span>}
                    </div>))}
                </div>
                <p className="cm-note">{nothing ? 'Everything on this bill has already been returned.' : isRefund ? 'Tick “Add back to stock” only for items that can be sold again.' : 'Untick “Add back to stock” for damaged items that cannot be sold again.'}</p>
              </>)}
              {card('Reason (optional)', <input className="cm-field" aria-label="Reason" value={reason} maxLength={300} onChange={e => setReason(e.target.value)} placeholder="e.g. wrong size, damaged, customer changed mind" />)}
            </div>
            <div className="cm-col">
              {card('Summary', <div className="cm-sum">
                <p><span>Returned items</span><b>{picked.reduce((s, [, n]) => s + n, 0)}</b></p>
                <p className="tot"><span>Refund to customer</span><b>{money(refund)}</b></p>
                <small>Delivery charge{full.deliveryFee > 0 ? ` (${money(full.deliveryFee)})` : ''} is never refunded.</small>
              </div>)}
              {card('Refund paid as', <>
                <div className="cm-pay">{pay.map(([k, l]) => <button key={k} type="button" className={mode === k ? 'on' : ''} onClick={() => setMode(k)}>{l}</button>)}</div>
                {mode === 'split' && <><div className="cm-split">{pay.slice(0, 3).map(([k, l]) => <label key={k}>{l} ₹<input className="cm-field" inputMode="decimal" value={split[k]} onChange={e => setSplit({ ...split, [k]: e.target.value })} /></label>)}</div>
                  <p className={splitSum === refund ? 'rw-ok' : 'rw-bad'}>Split {money(splitSum)} of {money(refund)}</p></>}
              </>)}
              {card('Admin confirmation', <>
                {admin
                  ? <label className="cm-chk"><input type="checkbox" checked={ok} onChange={e => setOk(e.target.checked)} /> I confirm this refund of {money(refund)} as admin.</label>
                  : <input className="cm-field" type="password" autoComplete="off" aria-label="Admin password" value={pwd} onChange={e => setPwd(e.target.value)} placeholder="Admin password: an admin must approve this" />}
                <p className="cm-note">The return records who approved it.</p>
              </>)}
            </div>
          </div>
        </>)}
    </Modal>
  );
}
