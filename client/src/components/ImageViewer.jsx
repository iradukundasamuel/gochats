import { useCallback, useEffect, useRef, useState } from "react";
import Icon from "./Icon";

// Full-screen image box. images: [{ src, title, subtitle, caption }]
export default function ImageViewer({ images, index, onIndex, onClose }) {
  const [zoom, setZoom] = useState(false);
  const touch = useRef(null);
  const n = images.length;
  const img = images[index];

  const go = useCallback((d) => { setZoom(false); onIndex((index + d + n) % n); }, [index, n, onIndex]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight" && n > 1) go(1);
      if (e.key === "ArrowLeft" && n > 1) go(-1);
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [go, n, onClose]);

  if (!img) return null;
  const stop = (e) => e.stopPropagation();

  return (
    <div
      className="lightbox"
      role="dialog"
      aria-modal="true"
      aria-label="Image viewer"
      onClick={onClose}
      onTouchStart={(e) => { touch.current = e.touches[0].clientX; }}
      onTouchEnd={(e) => {
        if (touch.current === null || zoom || n < 2) return;
        const dx = e.changedTouches[0].clientX - touch.current;
        if (Math.abs(dx) > 60) go(dx < 0 ? 1 : -1);
        touch.current = null;
      }}
    >
      <header onClick={stop}>
        <div className="lb-title">
          <strong>{img.title}</strong>
          {img.subtitle && <small>{img.subtitle}</small>}
        </div>
        <div className="lb-tools">
          <a className="icon-btn light" href={img.src} download target="_blank" rel="noreferrer" aria-label="Download image" title="Download"><Icon name="download" /></a>
          <button className="icon-btn light" onClick={onClose} aria-label="Close"><Icon name="x" /></button>
        </div>
      </header>

      <div className={`lb-stage ${zoom ? "zoomed" : ""}`}>
        {n > 1 && <button className="lb-nav lb-prev" onClick={(e) => { stop(e); go(-1); }} aria-label="Previous image"><Icon name="back" size={26} /></button>}
        <img src={img.src} alt={img.caption || "Image"} onClick={(e) => { stop(e); setZoom(!zoom); }} />
        {n > 1 && <button className="lb-nav lb-next" onClick={(e) => { stop(e); go(1); }} aria-label="Next image"><Icon name="next" size={26} /></button>}
      </div>

      <footer onClick={stop}>
        {img.caption && <p>{img.caption}</p>}
        {n > 1 && <span className="lb-count">{index + 1} / {n}</span>}
      </footer>
    </div>
  );
}
