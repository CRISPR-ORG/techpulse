import { Link, useLocation } from "react-router-dom";
import { useState, useEffect } from "react";
import "./Navbar.css";

export default function Navbar() {
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      setMobileOpen(false);
    });

    return () => window.cancelAnimationFrame(frame);
  }, [location.pathname, location.hash]);

  return (
    <nav className="navbar" id="main-nav">
      <div className="navbar-inner">
        <Link to="/" className="navbar-brand">
          <span className="brand-text">TECHPULSE</span>
          <span className="brand-sub">CAMPUS TECH BRIEFING</span>
        </Link>

        <div id="primary-navigation" className={`navbar-links ${mobileOpen ? "open" : ""}`}>
          <Link
            to="/"
            className={`nav-link ${location.pathname === "/" ? "active" : ""}`}
          >
            HOME
          </Link>
          <Link
            to="/news"
            className={`nav-link ${location.pathname === "/news" ? "active" : ""}`}
          >
            NEWS
          </Link>

          <Link
            to="/opportunities"
            className={`nav-link ${location.pathname === "/opportunities" ? "active" : ""}`}
          >
            OPPORTUNITIES
          </Link>

          <Link
            to="/opensource"
            className={`nav-link ${location.pathname === "/opensource" ? "active" : ""}`}
          >
            OPEN SOURCE
          </Link>

          <details className="nav-dropdown">
            <summary
              className={`nav-link ${
                ["/campus-pulse", "/fests", "/clubs"].includes(
                  location.pathname,
                )
                  ? "active"
                  : ""
              }`}
            >
              CAMPUS
            </summary>
            <div className="dropdown-menu">
              <Link to="/campus-pulse" className="dropdown-item">
                Campus Pulse
              </Link>
              <Link to="/fests" className="dropdown-item">
                Fests
              </Link>
              <Link to="/clubs" className="dropdown-item">
                Clubs
              </Link>
            </div>
          </details>
        </div>

        <button
          className={`navbar-hamburger ${mobileOpen ? "open" : ""}`}
          onClick={() => setMobileOpen(!mobileOpen)}
          aria-label="Toggle navigation"
          aria-expanded={mobileOpen}
          aria-controls="primary-navigation"
        >
          <span />
          <span />
          <span />
        </button>
      </div>
    </nav>
  );
}
