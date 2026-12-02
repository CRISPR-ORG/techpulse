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
          <span>Made By</span>
          <img src="/crispr.png" alt="CRISPR logo" width="22" height="22" />
          <span className="footer-credit-name">Crispr.</span>
        </div>
        <div className="footer-meta">
          <span className="footer-copy">© 2026 TechPulse</span>
          <Link to="/developers" className="footer-developers">developers</Link>
        </div>
      </div>
    </footer>
  );
}
