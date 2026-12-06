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
          <span className="subscribe-pending">Subscribing…</span>
        )}
      </div>
      <p className="subscribe-fineprint">
        We only use your Google account to verify your email address.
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
      {/* ── HERO + BENTO OVERVIEW ── */}
      <section className="home-hero">
        <div className="home-hero-bg" aria-hidden="true" />
        <div className="home-hero-spotlight" aria-hidden="true" />
        <div className="container home-hero-inner">
          <h1 className="home-hero-title">
            What matters in tech,{" "}
            <span className="home-hero-highlight">distilled daily.</span>
          </h1>

          <p className="home-hero-lead">
            TechPulse brings together ranked industry news, engineering roles,
            open-source issues, and campus updates in one calm, fast read.
          </p>

          <div className="home-hero-actions">
            <Link to="/news" className="btn btn--green">
              <span>Read today&rsquo;s stories</span>
              <span className="btn-arrow" aria-hidden="true">→</span>
            </Link>
            <a href="#subscribe" className="btn btn--ghost">
              <span>Get the 7 AM email</span>
            </a>
          </div>

          <div className="home-bento">
            <Link to="/news" className="bento-card bento-card--wide">
              <div className="bento-meta">
                <span className="bento-kicker">01 / News Feed</span>
                <span className="bento-arrow" aria-hidden="true">↗</span>
              </div>
              <h2>Ranked tech coverage without the noise</h2>
              <p>
                Deduplicated headlines from 60+ engineering blogs, research labs,
                and tech publications.
              </p>
            </Link>

            <Link to="/opportunities" className="bento-card">
              <div className="bento-meta">
                <span className="bento-kicker">02 / Jobs</span>
                <span className="bento-arrow" aria-hidden="true">↗</span>
              </div>
              <h2>Engineering opportunities</h2>
              <p>
                Curated internships and remote software roles updated daily.
              </p>
            </Link>

            <Link to="/opensource" className="bento-card">
              <div className="bento-meta">
                <span className="bento-kicker">03 / GitHub</span>
                <span className="bento-arrow" aria-hidden="true">↗</span>
              </div>
              <h2>Open-source picks</h2>
              <p>
                Unassigned good-first-issues and active repositories to ship to.
              </p>
            </Link>
          </div>
        </div>
      </section>

      {/* ── DAILY DIGEST SUBSCRIBE ── */}
      <section className="section subscribe-section" id="subscribe">
        <div className="container">
          <div className="subscribe-card">
            <div className="subscribe-copy">
              <p className="section-label">The Daily Email</p>
              <h2 className="section-title subscribe-title">
                The important tech stories.{" "}
                <span className="highlight">Every morning.</span>
              </h2>
              <p className="subscribe-desc">
                A concise edit of the day&rsquo;s top 25 stories, delivered at
                7:00 AM. Sign in with Google to subscribe—no passwords, no spam.
              </p>
            </div>
            <div className="subscribe-panel">
              <DigestSubscribe />
            </div>
          </div>
        </div>
      </section>

      {/* ── LATEST NEWS PREVIEW ── */}
      <section className="section" id="news-preview">
        <div className="container">
          <div className="preview-header">
            <div>
              <p className="section-label">The Latest</p>
              <h2 className="section-title preview-title">
                Worth your <span className="highlight">attention.</span>
              </h2>
            </div>
            <Link to="/news" className="preview-all-link">
              All stories →
            </Link>
          </div>

          <div className="home-stories-grid">
            {previewNews.map((news) => (
              <article key={news.id} className="card news-card">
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
              </article>
            ))}

            {previewNews.length === 0 && (
              <div className="card news-card news-card--empty">
                <h3 className="news-card-title">Loading stories…</h3>
                <p className="news-card-desc">
                  The latest headlines will appear here shortly.
                </p>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
