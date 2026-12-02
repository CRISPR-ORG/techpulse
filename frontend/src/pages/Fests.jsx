import CampusPulseCategoryFeed from "./CampusPulseCategoryFeed";
import "./Fests.css";

export default function Fests({ embedded = false, showHeader = true } = {}) {
  const content = (
    <div className="container">
      {showHeader ? (
        <div className="page-header">
          <p className="section-label">CAMPUS EVENTS</p>
          <h1 className="section-title">Fest <span className="highlight">stories.</span></h1>
          <p className="page-desc">Announcements, results, and updates from campus fests.</p>
        </div>
      ) : null}
      <CampusPulseCategoryFeed category="fests" emptyMessage="No fest posts have been published yet." />
    </div>
  );

  return embedded ? content : <div className="page-enter page-content">{content}</div>;
}
