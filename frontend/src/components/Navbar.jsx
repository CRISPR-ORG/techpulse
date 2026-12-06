import { Link, useLocation } from "react-router-dom";
import { useState, useEffect, useRef } from "react";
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
  const [scrolled, setScrolled] = useState(false);
  const toggleRef = useRef(null);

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

  useEffect(() => {
    function onScroll() {
      setScrolled(window.scrollY > 18);
    }
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  function handleThemeToggle(event) {
    const nextTheme = theme === "dark" ? "light" : "dark";
    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    if (!document.startViewTransition || reducedMotion) {
      setTheme(nextTheme);
      return;
    }

    const rect = toggleRef.current?.getBoundingClientRect();
    const x = rect ? rect.left + rect.width / 2 : event.clientX;
    const y = rect ? rect.top + rect.height / 2 : event.clientY;
    const endRadius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y),
    );

    const transition = document.startViewTransition(() => {
      document.documentElement.dataset.theme = nextTheme;
      setTheme(nextTheme);
    });

    transition.ready
      .then(() => {
        document.documentElement.animate(
          {
            clipPath: [
              `circle(0px at ${x}px ${y}px)`,
              `circle(${endRadius}px at ${x}px ${y}px)`,
            ],
          },
          {
            duration: 420,
            easing: "cubic-bezier(0.22, 1, 0.36, 1)",
            pseudoElement: "::view-transition-new(root)",
          },
        );
      })
      .catch(() => {
        // Ignore if view transition animation is aborted.
      });
  }

  return (
    <header className={`navbar-wrap ${scrolled ? "is-scrolled" : ""}`} id="main-nav">
      <nav className="navbar" aria-label="Primary">
        <Link to="/" className="navbar-brand">
          <span className="brand-dot" aria-hidden="true" />
          <span className="brand-text">TechPulse</span>
        </Link>

        <div id="primary-navigation" className={`navbar-links ${mobileOpen ? "open" : ""}`}>
          <Link
            to="/"
            className={`nav-link ${location.pathname === "/" ? "active" : ""}`}
          >
            Home
          </Link>
          <Link
            to="/news"
            className={`nav-link ${location.pathname === "/news" ? "active" : ""}`}
          >
            News
          </Link>
          <Link
            to="/opportunities"
            className={`nav-link ${location.pathname === "/opportunities" ? "active" : ""}`}
          >
            Opportunities
          </Link>
          <Link
            to="/opensource"
            className={`nav-link ${location.pathname === "/opensource" ? "active" : ""}`}
          >
            Open Source
          </Link>

          <details className="nav-dropdown">
            <summary
              className={`nav-link ${
                ["/campus-pulse", "/fests", "/clubs"].includes(location.pathname)
                  ? "active"
                  : ""
              }`}
            >
              Campus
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

        <div className="navbar-actions">
          <button
            ref={toggleRef}
            type="button"
            className={`theme-toggle ${theme === "dark" ? "is-dark" : "is-light"}`}
            onClick={handleThemeToggle}
            aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
            aria-pressed={theme === "dark"}
            title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
          >
            <svg
              className="theme-toggle-icon"
              viewBox="0 0 24 24"
              width="18"
              height="18"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <mask id="tp-moon-mask">
                <rect x="0" y="0" width="24" height="24" fill="white" />
                <circle className="moon-cutout" cx="17" cy="7" r="6" fill="black" />
              </mask>
              <circle
                className="sun-core"
                cx="12"
                cy="12"
                r="5"
                fill="currentColor"
                mask="url(#tp-moon-mask)"
              />
              <g className="sun-rays">
                <line x1="12" y1="2" x2="12" y2="4" />
                <line x1="12" y1="20" x2="12" y2="22" />
                <line x1="4.93" y1="4.93" x2="6.34" y2="6.34" />
                <line x1="17.66" y1="17.66" x2="19.07" y2="19.07" />
                <line x1="2" y1="12" x2="4" y2="12" />
                <line x1="20" y1="12" x2="22" y2="12" />
                <line x1="4.93" y1="19.07" x2="6.34" y2="17.66" />
                <line x1="17.66" y1="6.34" x2="19.07" y2="4.93" />
              </g>
            </svg>
          </button>

          <button
            type="button"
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
    </header>
  );
}
