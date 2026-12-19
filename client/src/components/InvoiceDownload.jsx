import { useState } from 'react';
import { downloadInvoice } from '../lib/invoicePdf';

// "Download invoice" button: saves the bill as a PDF. `children` is the label.
export default function InvoiceDownload({ token, number, className = '', children = 'Download invoice' }) {
  const [busy, setBusy] = useState(false); const [err, setErr] = useState();
  if (!token) return null;
  const go = async () => { setBusy(true); setErr(); try { await downloadInvoice(token, number || 'invoice') } catch (e) { setErr(e.message) } finally { setBusy(false) } };
  return <>
    <button type="button" className={className} onClick={go} disabled={busy} aria-busy={busy}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 4v11M7.5 11 12 15.5 16.5 11M5 20h14" /></svg>
      {busy ? 'Preparing PDF…' : children}</button>
    {err && <small role="alert" className="inv-dl-err">{err}</small>}
  </>;
}
