import { Link, useLocation } from "react-router-dom";
import { useState, useEffect } from "react";
import "./Navbar.css";

const THEME_STORAGE_KEY = "techpulse_theme_mode";

function getSavedTheme() {
  try {
    return window.localStorage.getItem(THEME_STORAGE_KEY) === "dark"
      ? "dark"
      : "light";
  } catch {
    return "light";
  }
}

export default function Navbar() {
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [theme, setTheme] = useState(getSavedTheme);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      setMobileOpen(false);
    });

    return () => window.cancelAnimationFrame(frame);
  }, [location.pathname, location.hash]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // The current page still gets the selected theme if storage is blocked.
    }
  }, [theme]);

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
          <button
            type="button"
            className="theme-toggle"
            onClick={() => setTheme((current) => current === "dark" ? "light" : "dark")}
            aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
            aria-pressed={theme === "dark"}
            title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
          >
            <span aria-hidden="true">{theme === "dark" ? "☀" : "☾"}</span>
            <span>{theme === "dark" ? "LIGHT" : "DARK"}</span>
          </button>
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
