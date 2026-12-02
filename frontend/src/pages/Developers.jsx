import "./Developers.css";

const developers = [
  { name: "Aviral Joshi", handle: "@aviraL27", github: "https://github.com/aviraL27", initials: "AJ" },
  { name: "Lakshit Verma", handle: "@yummyPancake2607", github: "https://github.com/yummyPancake2607", initials: "LV" },
];

export default function Developers() {
  return (
    <main className="page-enter page-content developers-page">
      <div className="container">
        <header className="page-header">
          <p className="section-label">THE PEOPLE BEHIND TECHPULSE</p>
          <h1 className="section-title">Meet the <span className="highlight">developers.</span></h1>
          <p className="page-desc">Built by students who care about what’s happening in tech and on campus.</p>
        </header>

        <section className="developers-grid" aria-label="TechPulse developers">
          {developers.map((developer) => (
            <article className="developer-card card" key={developer.github}>
              <div className="developer-avatar" aria-hidden="true">{developer.initials}</div>
              <div className="developer-info">
                <h2>{developer.name}</h2>
                <p>{developer.handle}</p>
              </div>
              <a className="developer-github" href={developer.github} target="_blank" rel="noreferrer">
                GitHub profile <span aria-hidden="true">↗</span>
              </a>
            </article>
          ))}
        </section>
      </div>
    </main>
  );
}
