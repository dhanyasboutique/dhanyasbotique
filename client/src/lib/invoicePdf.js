// "Download invoice": a real PDF file of the A4 invoice, the same from a phone or a computer.
// The invoice page is opened in a hidden, desktop-width frame with ?pdf=1; there it pictures the sheet, places it on A4 and hands the file back.

// The invoice's own web fonts, packed into the picture (otherwise it falls back to a wider font and lines wrap differently).
async function fontCss(el) {
  try {
    const used = new Set([el, ...el.querySelectorAll('*')].map(n => getComputedStyle(n).fontFamily.split(',')[0].replace(/["']/g, '').trim()));
    const text = [...el.textContent].map(c => c.codePointAt(0)); const files = new Map(); let css = '';
    for (const l of document.querySelectorAll('link[rel="stylesheet"][href*="fonts.googleapis"]')) css += await (await fetch(l.href)).text();
    const inRange = r => !r || r.split(',').some(x => { const [a, b] = x.trim().slice(2).split('-').map(v => parseInt(v, 16)); return text.some(c => c >= a && c <= (b ?? a)) });
    const faces = (css.match(/@font-face\s*{[^}]*}/g) || []).filter(f => used.has(f.match(/font-family:\s*['"]?([^;'"]+)/)?.[1].trim()) && inRange(f.match(/unicode-range:\s*([^;}]+)/)?.[1]));
    const data = async u => { const b = await (await fetch(u)).blob(); return new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(b) }) };
    for (const f of faces) { const u = f.match(/url\(([^)]+)\)/)[1].replace(/["']/g, ''); if (!files.has(u)) files.set(u, data(u)) }
    let outCss = ''; for (const f of faces) { const u = f.match(/url\(([^)]+)\)/)[1]; outCss += f.replace(u, await files.get(u.replace(/["']/g, ''))) }
    return outCss || undefined;
  } catch { return undefined } // offline font server: html-to-image tries by itself
}

// The sheet pictured and cut into pages: one picture per page, each exactly the printable area of the paper.
export const PAPER = { a4: { w: 210, h: 297, m: 8 }, a5: { w: 148, h: 210, m: 8 } }; // mm

// The hidden desktop-width frame the invoice is pictured in. iPhone Safari pauses work in frames that are off-screen or
// invisible, so the frame sits on screen, under a cover that says what is happening; both go when done.
// Its reply is matched by a one-time code in the address: Safari does not report the frame itself as the sender (e.source).
function helperFrame(src, text) {
  const key = Math.random().toString(36).slice(2) + Date.now().toString(36);
  const f = document.createElement('iframe'); f.title = 'Preparing invoice'; f.setAttribute('aria-hidden', 'true'); f.tabIndex = -1;
  f.style.cssText = 'position:fixed;left:0;top:0;width:900px;height:1300px;border:0;z-index:2147483000;pointer-events:none;background:#fff';
  if (!document.getElementById('inv-prep-css')) { const st = document.createElement('style'); st.id = 'inv-prep-css'; st.textContent = '.inv-prep{position:fixed;inset:0;z-index:2147483001;background:#f1efea;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;color:#4a404d;font:15px/1.4 system-ui,-apple-system,sans-serif;text-align:center;padding:24px}.inv-prep i{width:30px;height:30px;border-radius:50%;border:3px solid #e2d9e4;border-top-color:#2a0a24;animation:invprep .8s linear infinite}@keyframes invprep{to{transform:rotate(360deg)}}@media print{.inv-prep{display:none!important}}'; document.head.append(st) }
  const c = document.createElement('div'); c.className = 'inv-prep'; c.setAttribute('role', 'status');
  c.innerHTML = '<i aria-hidden="true"></i><span></span>'; c.lastChild.textContent = text;
  f.src = `${src}&k=${key}`; document.body.append(f, c);
  return { f, key, remove: () => { f.remove(); c.remove() } };
}

// runs inside the hidden frame
export async function sheetPages(el, paper = 'a4') {
  const P = PAPER[paper] || PAPER.a4;
  const { toCanvas } = await import('html-to-image');
  await document.fonts?.ready;
  await Promise.all([...el.querySelectorAll('img')].map(i => i.complete ? null : new Promise(r => { i.onload = i.onerror = r; setTimeout(r, 4000) })));
  const fontEmbedCSS = await fontCss(el);
  const opts = { pixelRatio: 2, ...(fontEmbedCSS ? { fontEmbedCSS } : {}), backgroundColor: '#ffffff', style: { margin: '0', boxShadow: 'none', border: '0', borderRadius: '0' } };
  const c = await toCanvas(el, opts);
  // Safari leaves pictures (the logo) out of the drawing: paint them in from the page, in the same place and shape
  if (/AppleWebKit/.test(navigator.userAgent) && !/Chrome|Chromium|CriOS|Edg/.test(navigator.userAgent)) {
    const g = c.getContext('2d'), box = el.getBoundingClientRect(), k = c.width / box.width;
    for (const im of el.querySelectorAll('img')) {
      if (!im.complete || !im.naturalWidth) continue;
      const r = im.getBoundingClientRect(); if (!r.width || !r.height) continue;
      const x = (r.left - box.left) * k, y = (r.top - box.top) * k, w = r.width * k, h = r.height * k;
      const rad = Math.min(parseFloat(getComputedStyle(im).borderTopLeftRadius) || 0, r.width / 2, r.height / 2) * k;
      // object-fit: cover — the middle of the picture, cut to the box
      const s = getComputedStyle(im).objectFit === 'cover' ? Math.max(r.width / im.naturalWidth, r.height / im.naturalHeight) : null;
      const sw = s ? r.width / s : im.naturalWidth, sh = s ? r.height / s : im.naturalHeight;
      g.save(); g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, rad) : g.rect(x, y, w, h); g.clip();
      g.drawImage(im, (im.naturalWidth - sw) / 2, (im.naturalHeight - sh) / 2, sw, sh, x, y, w, h); g.restore();
    }
  }
  const w = P.w - 2 * P.m, room = P.h - 2 * P.m, h = c.height * w / c.width;
  const pxH = Math.round(c.width * room / w); // one page's height, in picture pixels
  const page = (y, end, k = 1) => { // a white page-sized picture with the slice y..end on top, centred
    const s = document.createElement('canvas'); s.width = c.width; s.height = pxH;
    const g = s.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, s.width, s.height);
    g.drawImage(c, 0, y, c.width, end - y, (c.width - c.width * k) / 2, 0, c.width * k, (end - y) * k);
    return { src: s.toDataURL('image/jpeg', 0.93), w, h: room };
  };
  if (h <= room * 1.35) return [page(0, c.height, Math.min(1, room / h))]; // one page; a slightly long bill is made a little smaller to fit
  // long bill: cut between rows, never through one
  const top = el.getBoundingClientRect().top, px = c.width / el.offsetWidth;
  const cuts = [...el.querySelectorAll('tr, .bd-foot, .bd-end, .bd-gst')].map(x => Math.round((x.getBoundingClientRect().top - top) * px)).sort((a, b) => a - b);
  const out = [];
  for (let y = 0; y < c.height;) {
    let end = Math.min(c.height, y + pxH);
    if (end < c.height) end = cuts.filter(v => v > y + pxH * 0.4 && v <= end).pop() ?? end;
    out.push(page(y, end)); y = end;
  }
  return out;
}

export async function sheetToPdf(el, paper = 'a4') {
  const P = PAPER[paper] || PAPER.a4;
  const [pages, { jsPDF }] = await Promise.all([sheetPages(el, paper), import('jspdf')]);
  const pdf = new jsPDF({ unit: 'mm', format: paper === 'a5' ? 'a5' : 'a4', compress: true });
  pages.forEach((pg, i) => { if (i) pdf.addPage(); pdf.addImage(pg.src, 'JPEG', P.m, P.m, pg.w, pg.h) });
  return pdf.output('blob');
}

// iPhone printing: the page pictures of an invoice, made in a hidden desktop-width frame (?pdf=img)
export function invoicePages(token, paper = 'a4') {
  return new Promise((ok, fail) => {
    const h = helperFrame(`/invoice/${encodeURIComponent(token)}?pdf=img&size=${paper}`, `Preparing the ${String(paper).toUpperCase()} bill for printing…`);
    const end = (e, v) => { clearTimeout(t); removeEventListener('message', got); h.remove(); e ? fail(e) : ok(v) };
    const got = e => {
      if (e.origin !== location.origin || e.data?.type !== 'invoice-pages' || e.data.key !== h.key) return;
      e.data.pages?.length ? end(null, e.data.pages) : end(new Error('The invoice could not be prepared. Please try again.'));
    };
    const t = setTimeout(() => end(new Error('The invoice is taking too long. Please try again.')), 45000);
    addEventListener('message', got);
  });
}

// called by the buttons; resolves once the file has been handed to the browser
export function downloadInvoice(token, name = 'invoice') {
  return new Promise((ok, fail) => {
    const h = helperFrame(`/invoice/${encodeURIComponent(token)}?pdf=1`, 'Preparing your invoice…');
    const end = e => { clearTimeout(t); removeEventListener('message', got); h.remove(); e ? fail(e) : ok() };
    const got = e => {
      if (e.origin !== location.origin || e.data?.type !== 'invoice-pdf' || e.data.key !== h.key) return;
      if (!e.data.blob) return end(new Error('The invoice could not be prepared. Please try again.'));
      const url = URL.createObjectURL(e.data.blob), a = document.createElement('a'); a.href = url; a.download = `${name}.pdf`; document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000); end();
    };
    const t = setTimeout(() => end(new Error('The invoice is taking too long. Please try again.')), 45000);
    addEventListener('message', got);
  });
}
