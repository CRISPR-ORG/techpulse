import { useEffect } from "react";
import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
  useLocation,
} from "react-router-dom";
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

function ScrollToTop() {
  const { pathname, hash } = useLocation();

  useEffect(() => {
    if (!hash) {
      window.scrollTo(0, 0);
      return undefined;
    }

    const frame = window.requestAnimationFrame(() => {
      const target = document.getElementById(hash.slice(1));

      if (target) {
        target.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }

      window.scrollTo(0, 0);
    });

    return () => window.cancelAnimationFrame(frame);
  }, [pathname, hash]);

  return null;
}

function AppContent() {
  return (
    <div className="app-content">
      <ScrollToTop />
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
