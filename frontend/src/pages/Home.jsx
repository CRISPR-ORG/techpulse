import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import GoogleSignInButton from "../components/GoogleSignInButton";
import TerminalWindow from "../components/TerminalWindow";
import { terminalLines } from "../data/mockData";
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
          <div className="hero-grid">
            <div className="hero-content">
              <p className="hero-subtitle">
                ● CAMPUS // INTERNAL NETWORK // RESTRICTED ACCESS PORTAL
              </p>
              <h1 className="hero-title">
                <span className="text-outline">THE</span>{" "}
                <span className="text-outline-green">CAMPUS</span>
                <br />
                <span className="text-outline">TECH NERVE</span>
                <br />
                <span className="hero-title-solid">CENTER.</span>
              </h1>
              <p className="hero-desc">
                A real feed. Real infrastructure. Real updates.
                <br />
                No babysitting. No hand-holding.
                <br />
                Just raw access — and the freedom to explore
                <br />
                everything tech on campus.
              </p>
              <div className="hero-actions">
                <Link to="/news" className="btn btn--green">
                  <span>// EXPLORE FEED</span>
                </Link>
                <Link
                  to="/opportunities#opportunities-section"
                  className="btn btn--ghost"
                >
                  <span>// VIEW OPPORTUNITIES</span>
                </Link>
              </div>
            </div>

            <div className="hero-terminal">
              <TerminalWindow title="techpulse@node-01:~$">
                {terminalLines.map((line, i) => (
                  <div key={i} className="terminal-line">
                    {line.type === "command" && (
                      <span className="prompt">{line.prompt}</span>
                    )}
                    {line.type === "output" && (
                      <span className={`output ${line.color || ""}`}>
                        {line.text}
                      </span>
                    )}
                    {line.type === "blank" && <br />}
                  </div>
                ))}
                <div className="terminal-line">
                  <span className="prompt">$ </span>
                  <span className="terminal-cursor" />
                </div>
              </TerminalWindow>
            </div>
          </div>
        </div>
      </section>

      {/* ── DAILY DIGEST SUBSCRIBE ── */}
      <section className="section subscribe-section" id="subscribe">
        <div className="container">
          <div className="subscribe-card card">
            <div className="subscribe-copy">
              <p className="section-label">// daily digest</p>
              <h2 className="section-title subscribe-title">
                get the <span className="highlight">top tech stories</span>
                <br />
                in your inbox at 7:00 AM.
              </h2>
              <p className="subscribe-desc">
                One email, every morning. The day's most important tech news,
                ranked and summarized. No spam, unsubscribe anytime.
                <br />
                Sign in with <strong>Google</strong> to subscribe — open to
                everyone, no college email needed.
              </p>
            </div>
            <DigestSubscribe />
          </div>
        </div>
      </section>

      {/* ── LATEST NEWS PREVIEW ── */}
      <section className="section" id="news-preview">
        <div className="container">
          <p className="section-label">01 //</p>
          <h2 className="section-title">
            what's <span className="highlight">breaking</span> in tech
          </h2>
          <div className="grid-3">
            {previewNews.map((news) => (
              <div key={news.id} className="card news-card">
                <div className="news-card-header">
                  <span
                    className={`tag tag--${news.tag === "BREAKING" ? "red" : news.tag === "CRITICAL" ? "red" : "green"}`}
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
                <h3 className="news-card-title">Syncing latest stories...</h3>
                <p className="news-card-desc">
                  Live feed will appear here once the API responds.
                </p>
              </div>
            )}
          </div>
          <div className="section-cta">
            <Link to="/news" className="btn btn--green">
              <span>// VIEW ALL NEWS →</span>
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
