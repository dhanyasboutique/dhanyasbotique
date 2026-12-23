import { useEffect, useRef, useState } from 'react';

// The "PERIOD: All time / Today / This week / This month / This year  +  FROM / TO" filter used by every admin list with dates.
// A value is { p, from, to }; the effective range is periodRange(value). Dates are IST calendar days (YYYY-MM-DD).
export const todayStr = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
export const istDay = iso => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(iso));

const PERIODS = [['all', 'All time'], ['today', 'Today'], ['week', 'This week'], ['month', 'This month'], ['year', 'This year'], ['custom', 'Custom']];

function chipRange(p) {
  const t = todayStr(), d = new Date(t + 'T00:00:00Z'), iso = x => x.toISOString().slice(0, 10);
  if (p === 'today') return [t, t];
  if (p === 'week') { const m = new Date(d); m.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return [iso(m), t] }
  if (p === 'month') return [t.slice(0, 8) + '01', t];
  if (p === 'year') return [t.slice(0, 4) + '-01-01', t];
  return ['', ''];
}
export const chipValue = p => { const [from, to] = chipRange(p); return { p, from, to } };
export const periodRange = v => [v.from || '2000-01-01', v.to || todayStr()];
export const inPeriod = (iso, v) => { if (!iso) return false; const d = String(iso).length > 10 ? istDay(iso) : String(iso); const [a, b] = periodRange(v); return d >= a && d <= b };
export const usePeriod = (initial = 'all') => useState(() => chipValue(initial));

export function PeriodFilter({ value, onChange }) {
  // On a phone the buttons slide sideways: keep the chosen one (e.g. Custom, at the end) in view.
  const row = useRef(null);
  useEffect(() => { const r = row.current, b = r?.querySelector('.on'); if (!r || !b || r.scrollWidth <= r.clientWidth) return; const x = b.offsetLeft - r.offsetLeft; if (x < r.scrollLeft || x + b.offsetWidth > r.scrollLeft + r.clientWidth) r.scrollLeft = x + b.offsetWidth - r.clientWidth + 8 }, [value.p]);
  return (
    <div className={`dpos-pf${value.p === 'custom' ? ' pf-custom' : ''}`}>
      <div className="dpos-pg" ref={row} role="radiogroup" aria-label="Period"><span className="lab">Period:</span>
        {PERIODS.map(([p, l]) => <button key={p} role="radio" aria-checked={value.p === p} className={value.p === p ? 'on' : ''} onClick={() => onChange(chipValue(p))}>{l}</button>)}</div>
      {value.p === 'custom' && <div className="dpos-pg dates">{[['from', 'From:', 'From date'], ['to', 'To:', 'To date']].map(([k, l, aria]) => (
        <label key={k}><span className="lab">{l}</span><span className="pf-in">{!value[k] && <span className="pf-ph" aria-hidden="true">dd-mm-yyyy</span>}
          <input type="date" max={todayStr()} value={value[k]} onChange={e => onChange({ ...value, p: 'custom', [k]: e.target.value })} aria-label={aria} />
          <svg className="pf-cal" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16M9 3v4M15 3v4" /></svg></span></label>))}</div>}
    </div>
  );
}

// A labelled pill group for any other filter ("STATUS:", "STOCK:", "BILLS:" …), styled like the period filter.
export function Chips({ label, options, value, onChange }) {
  return (
    <div className="dpos-pg" role="radiogroup" aria-label={label}>{label && <span className="lab">{label}:</span>}
      {options.map(([v, l]) => <button key={v} role="radio" aria-checked={value === v} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>{l}</button>)}</div>
  );
}
