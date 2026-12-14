// Invoice sheets (.bd2) have their own phone layout and are never scaled. Other sheets: on phones an invoice keeps its desktop layout (860px wide) and is scaled down to fit the screen,
// so it looks exactly like it does on a computer. The sheet is only as tall as the bill (no empty A4 space below). Printing uses the real size.
const W = 860;
let raf = 0, printing = false;
function fit() {
  raf = 0;
  for (const d of document.querySelectorAll('.bill-doc')) {
    if (printing || window.innerWidth > 900 || d.classList.contains('bd2')) { if (d.dataset.fit) { d.style.zoom = ''; d.style.width = ''; d.style.maxWidth = ''; d.style.minHeight = ''; delete d.dataset.fit } continue }
    const host = d.parentElement; if (!host) continue;
    const cs = getComputedStyle(host);
    const room = host.clientWidth - parseFloat(cs.paddingLeft || 0) - parseFloat(cs.paddingRight || 0);
    if (room <= 0) continue;
    d.style.width = W + 'px'; d.style.maxWidth = 'none'; d.style.minHeight = ''; d.style.boxSizing = 'border-box';
    d.style.zoom = String(Math.min(1, room / W)); d.dataset.fit = '1';
  }
}
const later = () => { if (!raf) raf = requestAnimationFrame(fit) };
export function installFitDocs() {
  if (typeof window === 'undefined') return;
  addEventListener('resize', later);
  addEventListener('beforeprint', () => { printing = true; fit() });
  addEventListener('afterprint', () => { printing = false; fit() });
  new MutationObserver(later).observe(document.body, { childList: true, subtree: true });
  later();
}
