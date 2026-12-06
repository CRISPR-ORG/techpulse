import { useEffect, useRef } from "react";
import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
  useLocation,
} from "react-router-dom";
import Lenis from "lenis";
import "lenis/dist/lenis.css";
import Navbar from "./components/Navbar";
import Footer from "./components/Footer";
import Home from "./pages/Home";
import News from "./pages/News";
import Opportunities from "./pages/Opportunities";
import Fests from "./pages/Fests";
import Clubs from "./pages/Clubs";
import Feed from "./pages/Feed";
import CampusPulse from "./pages/CampusPulse";
import CampusPulseArticle from "./pages/CampusPulseArticle";
import OpenSource from "./pages/OpenSource";
import Admin from "./pages/Admin";
import Styleguide from "./pages/Styleguide";
import Developers from "./pages/Developers";

function ScrollToTop({ lenisRef }) {
  const { pathname, hash } = useLocation();

  useEffect(() => {
    if (!hash) {
      if (lenisRef.current) {
        lenisRef.current.scrollTo(0, { immediate: true });
      } else {
        window.scrollTo(0, 0);
      }
      return undefined;
    }

    const frame = window.requestAnimationFrame(() => {
      const target = document.getElementById(hash.slice(1));

      if (target) {
        if (lenisRef.current) {
          lenisRef.current.scrollTo(target, { offset: -80 });
        } else {
          target.scrollIntoView({ behavior: "smooth", block: "start" });
        }
        return;
      }

      if (lenisRef.current) {
        lenisRef.current.scrollTo(0, { immediate: true });
      } else {
        window.scrollTo(0, 0);
      }
    });

    return () => window.cancelAnimationFrame(frame);
  }, [pathname, hash, lenisRef]);

  return null;
}

function AppContent() {
  const lenisRef = useRef(null);

  useEffect(() => {
    const reducedMotion = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (reducedMotion) return undefined;

    const lenis = new Lenis({
      duration: 1.05,
      smoothWheel: true,
      anchors: { offset: -80 },
    });
    lenisRef.current = lenis;

    let rafId = 0;
    function raf(time) {
      lenis.raf(time);
      rafId = window.requestAnimationFrame(raf);
    }
    rafId = window.requestAnimationFrame(raf);

    return () => {
      window.cancelAnimationFrame(rafId);
      lenis.destroy();
      lenisRef.current = null;
    };
  }, []);

  return (
    <div className="app-content">
      <ScrollToTop lenisRef={lenisRef} />
      <Navbar />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/news" element={<News />} />
        <Route path="/campus-pulse" element={<CampusPulse />} />
        <Route path="/campus-pulse/:storyId" element={<CampusPulseArticle />} />
        <Route path="/opportunities" element={<Opportunities />} />
        <Route path="/opensource" element={<OpenSource />} />
        <Route path="/developers" element={<Developers />} />
        <Route path="/fests" element={<Fests />} />
        <Route path="/clubs" element={<Clubs />} />
        <Route path="/feed" element={<Feed />} />
        <Route path="/styleguide" element={<Styleguide />} />
        {/* /campus-admin is the Campus Pulse publishing portal. */}
        <Route path="/campus-admin" element={<Admin />} />
        <Route path="/admin" element={<Navigate to="/campus-admin" replace />} />
      </Routes>
      <Footer />
    </div>
  );
}

export default function App() {
  return (
    <div className="app-shell">
      <Router>
        <AppContent />
      </Router>
    </div>
  );
}
