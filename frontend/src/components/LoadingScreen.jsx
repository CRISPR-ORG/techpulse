import { useEffect, useState } from "react";
import "../styles/loading.css";

export default function LoadingScreen({ onComplete }) {
  const [progress, setProgress] = useState(0);
  const [fading, setFading] = useState(false);

  useEffect(() => {
    const startedAt = Date.now();
    const duration = 950;
    const interval = window.setInterval(() => {
      const next = Math.min(((Date.now() - startedAt) / duration) * 100, 100);
      setProgress(next);
      if (next >= 100) {
        window.clearInterval(interval);
        setFading(true);
        window.setTimeout(onComplete, 220);
      }
    }, 32);

    return () => window.clearInterval(interval);
  }, [onComplete]);

  return (
    <div className={`loading-screen${fading ? " fade-out" : ""}`} aria-label="Loading TechPulse">
      <div className="loading-brand"><span>TECH</span>PULSE</div>
      <p className="loading-copy">Campus technology, in focus.</p>
      <div className="loading-track" aria-hidden="true"><span style={{ width: `${progress}%` }} /></div>
      <p className="loading-caption">PREPARING TODAY’S BRIEFING <span>{Math.round(progress)}%</span></p>
    </div>
  );
}
