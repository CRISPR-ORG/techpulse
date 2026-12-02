import "./Footer.css";
import { Link } from "react-router-dom";

export default function Footer() {
  return (
    <footer className="footer" id="footer">
      <div className="container footer-inner">
        <div className="footer-brand">
          <span className="brand-text">TECHPULSE</span>
          <span className="footer-brand-note">A daily campus tech briefing</span>
        </div>
        <div className="footer-credit">
          <img src="/crispr.png" alt="CRISPR logo" width="132" height="132" loading="lazy" />
          <p>Made By <span className="footer-credit-name">Crispr.</span></p>
        </div>
        <div className="footer-meta">
          <span className="footer-copy">© 2026 TechPulse</span>
          <Link to="/developers" className="footer-developers">developers</Link>
        </div>
      </div>
    </footer>
  );
}
