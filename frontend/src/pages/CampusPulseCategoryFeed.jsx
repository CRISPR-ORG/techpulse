import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { newsApi } from "../services/apiClient";
import "./CampusPulse.css";

function toTimestamp(value) {
  const timestamp = new Date(value || "").getTime();
  return Number.isNaN(timestamp) ? 0 : timestamp;
}

function formatDate(value) {
  const date = new Date(value || "");
  return Number.isNaN(date.getTime())
    ? "Recently published"
    : new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(date);
}

export default function CampusPulseCategoryFeed({ category, emptyMessage }) {
  const [items, setItems] = useState([]);
  const [status, setStatus] = useState("loading");
  const returnTo = category === "fests" ? "/fests" : "/clubs";

  useEffect(() => {
    let cancelled = false;

    async function loadPosts() {
      try {
        const stories = await newsApi.getStoriesByCategory(category);
        const posts = await Promise.all((Array.isArray(stories) ? stories : []).map(async (story) => {
          let article = null;
          try {
            const articles = await newsApi.getStoryArticles(story.id);
            article = articles?.[0] || null;
          } catch {
            article = null;
          }
          return {
            storyId: story.id,
            title: article?.title || story.title || "Campus update",
            summary: article?.description || "Open this post to read the full story.",
            source: article?.source_name || "Campus Pulse",
            url: article?.url || "#",
            image: article?.image_url || story.main_image || "",
            publishedAt: article?.published_at || story.published_at || story.created_at,
          };
        }));

        posts.sort((a, b) => toTimestamp(b.publishedAt) - toTimestamp(a.publishedAt));
        if (!cancelled) {
          setItems(posts);
          setStatus("ready");
        }
      } catch {
        if (!cancelled) setStatus("error");
      }
    }

    loadPosts();
    return () => { cancelled = true; };
  }, [category]);

  if (status === "loading") return <div className="card cp-empty-state">Loading {category} posts…</div>;
  if (status === "error") return <div className="card cp-empty-state">Unable to load these posts. Please try again.</div>;
  if (!items.length) return <div className="card cp-empty-state">{emptyMessage}</div>;

  return (
    <div className="cp-feed">
      {items.map((item) => (
        <article className="cp-item" key={item.storyId}>
          <div className="cp-time">{formatDate(item.publishedAt)}</div>
          <div className="cp-content">
            <div className="cp-header"><span className="tag tag--blue">{category.toUpperCase()}</span></div>
            <h2 className="cp-title"><Link to={`/campus-pulse/${item.storyId}`} state={{ from: returnTo }}>{item.title}</Link></h2>
            <p className="cp-detail">{item.summary}</p>
            {item.image ? (
              <Link to={`/campus-pulse/${item.storyId}`} state={{ from: returnTo }} className="cp-image-link">
                <img className="cp-image" src={item.image} alt={item.title} loading="lazy" onError={(event) => { event.currentTarget.hidden = true; }} />
              </Link>
            ) : null}
            <div className="cp-footer">
              <span className="cp-source">{item.source}</span>
              <Link to={`/campus-pulse/${item.storyId}`} state={{ from: returnTo }} className="cp-open-link">READ STORY</Link>
              {item.url !== "#" && !item.url.includes("techpulse.local") ? (
                <a href={item.url} target="_blank" rel="noreferrer" className="cp-open-link">SOURCE</a>
              ) : null}
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}
