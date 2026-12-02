import { useEffect, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { newsApi } from "../services/apiClient";
import "./CampusPulse.css";

function safeUrl(value, allowImageData = false) {
  const url = String(value || "").trim();
  if (allowImageData && /^data:image\/(?:webp|png|jpe?g|gif);base64,/i.test(url)) return url;
  try {
    const parsed = new URL(url);
    return ["http:", "https:", "mailto:"].includes(parsed.protocol) ? url : "";
  } catch {
    return "";
  }
}

function renderInline(text, keyPrefix) {
  const pattern = /(!?\[[^\]]*\]\([^)]+\)(?:\{[^}]+\})?|\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\*[^*]+\*|_[^_]+_)/g;
  const output = [];
  let cursor = 0;
  let match;

  while ((match = pattern.exec(text))) {
    if (match.index > cursor) output.push(text.slice(cursor, match.index));
    const token = match[0];
    const image = token.match(/^!\[([^\]]*)\]\((\S+?)(?:\s+"([^"]*)")?\)(?:\{([^}]+)\})?$/);
    const link = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    const key = `${keyPrefix}-${match.index}`;

    if (image) {
      const src = safeUrl(image[2], true);
      const attributes = Object.fromEntries((image[4] || "").split(/\s+/).map((part) => part.split("=")));
      const width = ["50%", "75%", "100%"].includes(attributes.width) ? attributes.width : "100%";
      const alignment = ["left", "center", "right"].includes(attributes.align) ? attributes.align : "center";
      const imageStyle = {
        width,
        marginLeft: alignment === "right" ? "auto" : alignment === "center" ? "auto" : "0",
        marginRight: alignment === "left" ? "auto" : alignment === "center" ? "auto" : "0",
      };
      output.push(src ? (
        <span key={key} className="cp-article-image-figure" style={imageStyle}>
          <img className="cp-article-inline-image" src={src} alt={image[1]} loading="lazy" onError={(event) => { event.currentTarget.hidden = true; }} />
          {image[3] ? <span className="cp-article-image-caption">{image[3]}</span> : null}
        </span>
      ) : image[1]);
    } else if (link) {
      const href = safeUrl(link[2]);
      output.push(href ? <a key={key} href={href} target={href.startsWith("mailto:") ? undefined : "_blank"} rel="noreferrer">{link[1]}</a> : link[1]);
    } else if (token.startsWith("**") || token.startsWith("__")) {
      output.push(<strong key={key}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith("`")) {
      output.push(<code key={key}>{token.slice(1, -1)}</code>);
    } else {
      output.push(<em key={key}>{token.slice(1, -1)}</em>);
    }
    cursor = pattern.lastIndex;
  }

  if (cursor < text.length) output.push(text.slice(cursor));
  return output;
}

export function CampusPulseMarkdown({ content }) {
  const lines = String(content || "").replace(/\r\n?/g, "\n").split("\n");
  const blocks = [];
  let paragraph = [];
  let list = [];
  let listType = "ul";

  const flushParagraph = () => {
    if (paragraph.length) {
      blocks.push(<p key={`p-${blocks.length}`}>{renderInline(paragraph.join(" "), `p-${blocks.length}`)}</p>);
      paragraph = [];
    }
  };
  const flushList = () => {
    if (list.length) {
      const List = listType;
      blocks.push(<List key={`list-${blocks.length}`}>{list.map((item, index) => <li key={index}>{renderInline(item, `list-${blocks.length}-${index}`)}</li>)}</List>);
      list = [];
    }
  };

  lines.forEach((line, index) => {
    const trimmed = line.trim();
    const heading = trimmed.match(/^(#{1,3})\s+(.+)$/);
    const bullet = trimmed.match(/^[-*]\s+(.+)$/);
    const ordered = trimmed.match(/^\d+\.\s+(.+)$/);

    if (!trimmed) {
      flushParagraph();
      flushList();
    } else if (heading) {
      flushParagraph();
      flushList();
      const Heading = `h${Math.min(4, heading[1].length + 1)}`;
      blocks.push(<Heading key={`h-${index}`}>{renderInline(heading[2], `h-${index}`)}</Heading>);
    } else if (/^---+$/.test(trimmed)) {
      flushParagraph();
      flushList();
      blocks.push(<hr key={`hr-${index}`} />);
    } else if (trimmed.startsWith(">")) {
      flushParagraph();
      flushList();
      blocks.push(<blockquote key={`q-${index}`}>{renderInline(trimmed.replace(/^>\s?/, ""), `q-${index}`)}</blockquote>);
    } else if (bullet || ordered) {
      flushParagraph();
      const nextType = ordered ? "ol" : "ul";
      if (list.length && nextType !== listType) flushList();
      listType = nextType;
      list.push((bullet || ordered)[1]);
    } else {
      flushList();
      paragraph.push(trimmed);
    }
  });
  flushParagraph();
  flushList();

  return <div className="cp-article-body">{blocks.length ? blocks : <p>No story content is available.</p>}</div>;
}

function formatDate(value) {
  const date = new Date(value || "");
  if (Number.isNaN(date.getTime())) return "Campus Pulse";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "long" }).format(date);
}

export default function CampusPulseArticle() {
  const { storyId } = useParams();
  const location = useLocation();
  const returnTo = location.state?.from || "/campus-pulse";
  const returnLabel = returnTo === "/fests" ? "Fests" : returnTo === "/clubs" ? "Clubs" : "Campus Pulse";
  const [loadedPost, setLoadedPost] = useState({ storyId: null, article: null, status: "loading" });

  useEffect(() => {
    let cancelled = false;
    newsApi.getStoryArticles(storyId, { includeContent: true })
      .then((articles) => {
        if (cancelled) return;
        const post = (articles || []).find((item) => item.is_admin_post) || articles?.[0];
        setLoadedPost({ storyId, article: post || null, status: post ? "ready" : "missing" });
      })
      .catch(() => {
        if (!cancelled) setLoadedPost({ storyId, article: null, status: "error" });
      });
    return () => { cancelled = true; };
  }, [storyId]);

  const isCurrentPost = loadedPost.storyId === storyId;
  const article = isCurrentPost ? loadedPost.article : null;
  const status = isCurrentPost ? loadedPost.status : "loading";

  return (
    <main className="cp-article-page page-enter">
      <div className="cp-article-shell">
        <Link to={returnTo} className="cp-back-link">← {returnLabel}</Link>
        {status === "loading" ? <div className="cp-article-message">Loading story…</div> : null}
        {status === "error" || status === "missing" ? (
          <div className="cp-article-message">
            <h1>{status === "missing" ? "Story not found" : "Story unavailable"}</h1>
            <p>We couldn’t load this Campus Pulse post.</p>
          </div>
        ) : null}
        {article ? (
          <article className="cp-article">
            <header className="cp-article-header">
              <p className="section-label">CAMPUS NEWS · {formatDate(article.published_at)}</p>
              <h1>{article.title}</h1>
              {article.description ? <p className="cp-article-summary">{article.description}</p> : null}
              <div className="cp-article-byline">By {article.source_name || "Campus Pulse"}</div>
            </header>
            {article.image_url ? <img className="cp-article-cover" src={article.image_url} alt={article.title} onError={(event) => { event.currentTarget.hidden = true; }} /> : null}
            <CampusPulseMarkdown content={article.content || article.description} />
            {article.url && !article.url.includes("techpulse.local") ? (
              <a className="cp-article-source" href={article.url} target="_blank" rel="noreferrer">View source ↗</a>
            ) : null}
          </article>
        ) : null}
      </div>
    </main>
  );
}
