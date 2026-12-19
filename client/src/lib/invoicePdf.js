// "Download invoice": a real PDF file of the A4 invoice, the same from a phone or a computer.
// The invoice page is opened in a hidden, desktop-width frame with ?pdf=1; there it pictures the sheet, places it on A4 and hands the file back.
const A4 = { w: 210, h: 297, m: 8 }; // mm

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

// runs inside the hidden frame
export async function sheetToPdf(el) {
  const [{ toCanvas }, { jsPDF }] = await Promise.all([import('html-to-image'), import('jspdf')]);
  await document.fonts?.ready;
  await Promise.all([...el.querySelectorAll('img')].map(i => i.complete ? null : new Promise(r => { i.onload = i.onerror = r; setTimeout(r, 4000) })));
  const fontEmbedCSS = await fontCss(el);
  const c = await toCanvas(el, { pixelRatio: 2, ...(fontEmbedCSS ? { fontEmbedCSS } : {}), backgroundColor: '#ffffff', style: { margin: '0', boxShadow: 'none', border: '0', borderRadius: '0' } });
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  const w = A4.w - 2 * A4.m, room = A4.h - 2 * A4.m, h = c.height * w / c.width;
  if (h <= room * 1.35) { // one page; a slightly long bill is made a little smaller to fit
    const k = Math.min(1, room / h); pdf.addImage(c.toDataURL('image/jpeg', 0.93), 'JPEG', (A4.w - w * k) / 2, A4.m, w * k, h * k);
  } else { // long bill: cut between rows, never through one
    const top = el.getBoundingClientRect().top, px = c.width / el.offsetWidth, max = Math.floor(room * c.width / w);
    const cuts = [...el.querySelectorAll('tr, .bd-foot, .bd-end, .bd-gst')].map(x => Math.round((x.getBoundingClientRect().top - top) * px)).sort((a, b) => a - b);
    for (let y = 0; y < c.height;) {
      let end = Math.min(c.height, y + max);
      if (end < c.height) end = cuts.filter(v => v > y + max * 0.4 && v <= end).pop() ?? end;
      const s = document.createElement('canvas'); s.width = c.width; s.height = end - y;
      const g = s.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, s.width, s.height); g.drawImage(c, 0, -y);
      if (y) pdf.addPage(); pdf.addImage(s.toDataURL('image/jpeg', 0.93), 'JPEG', A4.m, A4.m, w, s.height * w / c.width); y = end;
    }
  }
  return pdf.output('blob');
}

// called by the buttons; resolves once the file has been handed to the browser
export function downloadInvoice(token, name = 'invoice') {
  return new Promise((ok, fail) => {
    const f = document.createElement('iframe'); f.title = 'Preparing invoice'; f.setAttribute('aria-hidden', 'true'); f.tabIndex = -1;
    f.style.cssText = 'position:fixed;left:-10000px;top:0;width:900px;height:1300px;border:0;opacity:0;pointer-events:none';
    const end = e => { clearTimeout(t); removeEventListener('message', got); f.remove(); e ? fail(e) : ok() };
    const got = e => {
      if (e.origin !== location.origin || e.source !== f.contentWindow || e.data?.type !== 'invoice-pdf') return;
      if (!e.data.blob) return end(new Error('The invoice could not be prepared. Please try again.'));
      const url = URL.createObjectURL(e.data.blob), a = document.createElement('a'); a.href = url; a.download = `${name}.pdf`; document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000); end();
    };
    const t = setTimeout(() => end(new Error('The invoice is taking too long. Please try again.')), 45000);
    addEventListener('message', got); f.src = `/invoice/${encodeURIComponent(token)}?pdf=1`; document.body.append(f);
  });
}
