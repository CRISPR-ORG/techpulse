import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import GoogleSignInButton from "../components/GoogleSignInButton";
import {
  buildStoryCards,
  newsApi,
  sortStoriesByClicks,
  subscribeApi,
} from "../services/apiClient";
import "./Home.css";

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || "";

function DigestSubscribe() {
  const [status, setStatus] = useState("idle"); // idle | loading | done | error
  const [message, setMessage] = useState("");

  async function handleCredential(credential) {
    setStatus("loading");
    setMessage("");

    try {
      const response = await subscribeApi.subscribeWithGoogle(credential);
      setStatus("done");
      setMessage(
        response?.message || "You're in. First digest lands at 7:00 AM.",
      );
    } catch (err) {
      setStatus("error");
      setMessage(err?.message || "Subscription failed. Try again.");
    }
  }

  function handleError(error) {
    setStatus("error");
    setMessage(error || "Google sign-in failed. Try again.");
  }

  if (!GOOGLE_CLIENT_ID) {
    return (
      <div className="subscribe-form">
        <p className="subscribe-message subscribe-message--error">
          Google sign-in isn't configured. Set VITE_GOOGLE_CLIENT_ID.
        </p>
      </div>
    );
  }

  return (
    <div className="subscribe-form">
      <div className="subscribe-oauth">
        <GoogleSignInButton
          clientId={GOOGLE_CLIENT_ID}
          onCredential={handleCredential}
          onError={handleError}
          text="continue_with"
        />
        {status === "loading" && (
          <span className="subscribe-pending">// SUBSCRIBING...</span>
        )}
      </div>
      <p className="subscribe-fineprint">
        We only use your Google account to confirm your email address.
      </p>
      {message && (
        <p className={`subscribe-message subscribe-message--${status}`}>
          {status === "done" ? "\u2713 " : status === "error" ? "\u2715 " : ""}
          {message}
        </p>
      )}
    </div>
  );
}

export default function Home() {
  const [previewNews, setPreviewNews] = useState([]);

  useEffect(() => {
    let cancelled = false;

    async function loadPreview() {
      try {
        const [stories, trendingStories] = await Promise.all([
          newsApi.getStories({ limit: 12, includeLead: true }),
          newsApi.getTrendingStories().catch(() => []),
        ]);

        const rankedStories = sortStoriesByClicks(stories || [], trendingStories || []);
        const trendingIds = new Set(
          (trendingStories || []).map((story) => story.id),
        );
        const cards = await buildStoryCards(rankedStories, trendingIds);

        if (!cancelled) {
          setPreviewNews(cards.slice(0, 3));
        }
      } catch {
        if (!cancelled) {
          setPreviewNews([]);
        }
      }
    }

    loadPreview();

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="page-enter">
      {/* ── HERO ── */}
      <section className="hero" id="hero">
        <div className="container">
          <div className="hero-content">
            <p className="hero-subtitle">TECHPULSE · DAILY BRIEFING</p>
            <h1 className="hero-title">
              Tech news,<br />
              <span className="hero-title-accent">without the noise.</span>
            </h1>
            <p className="hero-desc">
              The tech stories, campus updates, and opportunities worth your time.
            </p>
            <div className="hero-actions">
              <Link to="/news" className="btn btn--green">
                <span>Latest stories</span>
              </Link>
              <a href="#subscribe" className="btn btn--ghost">
                <span>Subscribe</span>
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* ── DAILY DIGEST SUBSCRIBE ── */}
      <section className="section subscribe-section" id="subscribe">
        <div className="container">
          <div className="subscribe-card card">
            <div className="subscribe-copy">
              <p className="section-label">THE DAILY EMAIL</p>
              <h2 className="section-title subscribe-title">
                The important tech stories. Every morning.
              </h2>
              <p className="subscribe-desc">
                A concise edit of the day's top stories, delivered at 7:00 AM.
                Sign in with Google to subscribe. Open to everyone.
              </p>
            </div>
            <DigestSubscribe />
          </div>
        </div>
      </section>

      {/* ── LATEST NEWS PREVIEW ── */}
      <section className="section" id="news-preview">
        <div className="container">
          <p className="section-label">THE LATEST</p>
          <h2 className="section-title">
            Worth your <span className="highlight">attention.</span>
          </h2>
          <div className="grid-3">
            {previewNews.map((news) => (
              <div key={news.id} className="card news-card">
                <div className="news-card-header">
                  <span
                    className={`tag tag--${news.tag === "BREAKING" || news.tag === "CRITICAL" ? "red" : news.tag === "TRENDING" ? "yellow" : "dim"}`}
                  >
                    {news.tag}
                  </span>
                  <span className="news-category">{news.category}</span>
                </div>
                <h3 className="news-card-title">
                  {news.url && news.url !== "#" ? (
                    <a
                      href={news.url}
                      target="_blank"
                      rel="noreferrer"
                      className="news-card-title-link"
                      onClick={() => {
                        newsApi.trackStoryClick(news.id);
                      }}
                    >
                      {news.title}
                    </a>
                  ) : (
                    news.title
                  )}
                </h3>
                <p className="news-card-desc">{news.description}</p>
                <div className="news-card-meta">
                  <span className="news-source">{news.source}</span>
                  <span className="news-time">{news.time}</span>
                </div>
              </div>
            ))}
            {previewNews.length === 0 && (
              <div className="card news-card">
                <h3 className="news-card-title">Loading stories…</h3>
                <p className="news-card-desc">
                  The latest headlines will appear here shortly.
                </p>
              </div>
            )}
          </div>
          <div className="section-cta">
            <Link to="/news" className="btn btn--green">
              <span>All stories →</span>
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
