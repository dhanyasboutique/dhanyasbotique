import { Link } from 'react-router-dom';
import { useApp } from '../context/App';
import { Emblem } from './Wordmark';
import { brand } from '../config/content';

const Ig = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4.2" /><circle cx="17.4" cy="6.6" r="1" fill="currentColor" stroke="none" /></svg>;
const Fb = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13.5 21v-8h2.7l.5-3.2h-3.2V7.9c0-.9.4-1.6 1.7-1.6h1.6V3.5c-.3 0-1.3-.2-2.4-.2-2.5 0-4 1.5-4 4.2v2.3H7.7V13h2.7v8h3.1Z" /></svg>;
const Yt = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M21.6 7.2a2.5 2.5 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4A2.5 2.5 0 0 0 2.4 7.2C2 8.8 2 12 2 12s0 3.2.4 4.8a2.5 2.5 0 0 0 1.8 1.8C5.8 19 12 19 12 19s6.2 0 7.8-.4a2.5 2.5 0 0 0 1.8-1.8c.4-1.6.4-4.8.4-4.8s0-3.2-.4-4.8ZM10 15V9l5.2 3L10 15Z" /></svg>;
const iconFor = label => (/insta/i.test(label) ? <Ig /> : /face/i.test(label) ? <Fb /> : /you/i.test(label) ? <Yt /> : <span className="soc-t">{label.slice(0, 2).toUpperCase()}</span>);

// Dark footer: Follow Us (social links from the admin-managed store settings), an oversized wordmark, policies.
// Contact details already sit in the Contact section above, so they are not repeated here.
export default function LuxuryFooter() {
  const { site, replayIntro } = useApp();
  const { social } = site;
  const ig = social?.instagram;
  const socials = [ig?.url && { label: 'Instagram', url: ig.url }, ...(social?.links ?? [])].filter(Boolean);
  return (
    <>
      <div className="footer-fade" aria-hidden="true" />
      <footer className="site-footer">
        <div className="foot-grid">
          <div><h2 className="foot-h">Follow Us</h2>
            <p className="muted">See our latest drops and store moments across our channels.</p>
            {socials.length > 0
              ? <ul className="soc">{socials.map(s => <li key={s.url}><a href={s.url} target="_blank" rel="noopener noreferrer" aria-label={s.label}>{iconFor(s.label)}</a></li>)}</ul>
              : <p className="muted small">Social channels coming soon.</p>}
          </div>
        </div>
        <div className="foot-mark" aria-hidden="true"><span>DHANYA</span><small>BOUTIQUE</small></div>
        <div className="foot-base">
          <span>© {new Date().getFullYear()} DHANYA BOUTIQUE. All Rights Reserved</span>
          <nav className="foot-legal" aria-label="Policies"><Link to="/privacy">Privacy Policy</Link><Link to="/terms">Terms &amp; Conditions</Link></nav>
          <span>Powered by <strong>{brand.credit}</strong> © {new Date().getFullYear()}</span>
          <span className="foot-tag">ELEGANCE <i>•</i> BEYOND <i>•</i> ORDINARY</span>
        </div>
      </footer>
    </>
  );
}
