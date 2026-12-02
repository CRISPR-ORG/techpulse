import CampusPulseCategoryFeed from "./CampusPulseCategoryFeed";
import "./Clubs.css";

export default function Clubs({ embedded = false, showHeader = true } = {}) {
  const content = (
    <div className="container">
      {showHeader ? (
        <div className="page-header">
          <p className="section-label">STUDENT CLUBS</p>
          <h1 className="section-title">Club <span className="highlight">stories.</span></h1>
          <p className="page-desc">News, events, and updates from student clubs.</p>
        </div>
      ) : null}
      <CampusPulseCategoryFeed category="clubs" emptyMessage="No club posts have been published yet." />
    </div>
  );

  return embedded ? content : <div className="page-enter page-content">{content}</div>;
}
