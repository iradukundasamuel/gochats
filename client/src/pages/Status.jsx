import { useCallback, useEffect, useRef, useState } from "react";
import { api, fileUrl } from "../api";
import { useAuth } from "../context";
import Avatar from "../components/Avatar";
import Icon from "../components/Icon";
import { STATUS_BACKGROUNDS, fmtAgo } from "../utils";
import { Badge } from "../badges";

/* ---------- create a status ---------- */
function Composer({ onClose, onPosted }) {
  const fileRef = useRef();
  const [mode, setMode] = useState("choose"); // choose | image | text
  const [image, setImage] = useState(null);
  const [preview, setPreview] = useState(null);
  const [caption, setCaption] = useState("");
  const [bg, setBg] = useState(STATUS_BACKGROUNDS[0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function pick(e) {
    const f = e.target.files?.[0];
    if (!f) return;
    setImage(f);
    setPreview(URL.createObjectURL(f));
    setMode("image");
  }

  async function post() {
    setBusy(true);
    setError("");
    try {
      const fd = new FormData();
      fd.append("caption", caption);
      if (mode === "image") fd.append("image", image);
      else fd.append("bg", bg);
      await api.postStatus(fd);
      onPosted();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  const canPost = mode === "image" ? !!image : caption.trim().length > 0;

  return (
    <div className="overlay" role="dialog" aria-modal="true">
      <div className="composer-modal">
        <header>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="x" /></button>
          <strong>New status</strong>
          <span style={{ width: 40 }} />
        </header>

        {mode === "choose" && (
          <div className="choose">
            <button className="choice" onClick={() => fileRef.current.click()}>
              <span className="choice-icon"><Icon name="camera" size={26} /></span>
              <strong>Photo</strong>
              <small>Share a picture with a caption</small>
            </button>
            <button className="choice" onClick={() => setMode("text")}>
              <span className="choice-icon alt"><Icon name="text" size={26} /></span>
              <strong>Text</strong>
              <small>Write on a colourful background</small>
            </button>
          </div>
        )}
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={pick} />

        {mode === "image" && (
          <div className="compose-stage">
            <img src={preview} alt="Status preview" />
            <input className="caption-input" placeholder="Add a caption…" maxLength={500} value={caption} onChange={(e) => setCaption(e.target.value)} />
          </div>
        )}

        {mode === "text" && (
          <>
            <div className="compose-stage text" style={{ background: bg }}>
              <textarea placeholder="Type a status" maxLength={300} value={caption} onChange={(e) => setCaption(e.target.value)} autoFocus />
            </div>
            <div className="swatches">
              {STATUS_BACKGROUNDS.map((b) => (
                <button key={b} className={`swatch ${b === bg ? "on" : ""}`} style={{ background: b }} onClick={() => setBg(b)} aria-label="Choose background" />
              ))}
            </div>
          </>
        )}

        {error && <div className="alert">{error}</div>}
        {mode !== "choose" && (
          <footer>
            <button className="btn btn-ghost" onClick={() => { setMode("choose"); setImage(null); setPreview(null); setCaption(""); }}>Back</button>
            <button className="btn btn-primary" disabled={!canPost || busy} onClick={post}>
              <Icon name="send" size={16} /> {busy ? "Posting…" : "Post status"}
            </button>
          </footer>
        )}
      </div>
    </div>
  );
}

/* ---------- full-screen story viewer ---------- */
const DURATION = 5000;

function Viewer({ group, startIndex = 0, own, onClose, onChanged }) {
  const [i, setI] = useState(startIndex);
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState(0);
  const [showViewers, setShowViewers] = useState(false);
  const [viewers, setViewers] = useState([]);
  const items = group.items;
  const item = items[i];

  const next = useCallback(() => {
    if (i < items.length - 1) { setI(i + 1); setProgress(0); }
    else onClose();
  }, [i, items.length, onClose]);
  const prev = () => { if (i > 0) { setI(i - 1); setProgress(0); } else setProgress(0); };

  useEffect(() => {
    if (!own) api.viewStatus(item.id).then(onChanged).catch(() => {});
    setShowViewers(false);
    // eslint-disable-next-line
  }, [item.id]);

  useEffect(() => {
    if (paused || showViewers) return;
    const start = performance.now() - progress * DURATION;
    let raf;
    const tick = (t) => {
      const p = (t - start) / DURATION;
      if (p >= 1) { next(); return; }
      setProgress(p);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line
  }, [i, paused, showViewers]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") next();
      if (e.key === "ArrowLeft") prev();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  async function openViewers() {
    setShowViewers(true);
    api.viewers(item.id).then((d) => setViewers(d.viewers)).catch(() => {});
  }

  async function remove() {
    if (!confirm("Delete this status?")) return;
    await api.deleteStatus(item.id);
    onChanged();
    if (items.length === 1) onClose();
    else { items.splice(i, 1); setI(Math.min(i, items.length - 1)); setProgress(0); }
  }

  return (
    <div className="viewer" role="dialog" aria-modal="true">
      <div className="viewer-box">
        <div className="bars">
          {items.map((_, idx) => (
            <span key={idx}><i style={{ width: idx < i ? "100%" : idx === i ? `${progress * 100}%` : "0%" }} /></span>
          ))}
        </div>
        <header className="viewer-head">
          <Avatar user={group.user} size={38} />
          <div>
            <strong>{own ? "My status" : group.user.name}</strong>
            <small>{fmtAgo(item.createdAt)}</small>
          </div>
          <div className="spacer" />
          {own && <button className="icon-btn light" onClick={remove} aria-label="Delete status"><Icon name="trash" /></button>}
          <button className="icon-btn light" onClick={onClose} aria-label="Close"><Icon name="x" /></button>
        </header>

        <div
          className="story"
          style={item.type === "text" ? { background: item.bg || STATUS_BACKGROUNDS[0] } : undefined}
          onMouseDown={() => setPaused(true)}
          onMouseUp={() => setPaused(false)}
          onTouchStart={() => setPaused(true)}
          onTouchEnd={() => setPaused(false)}
        >
          {item.type === "image" ? (
            <>
              <img src={fileUrl(item.image)} alt="Status" />
              {item.caption && <p className="story-caption">{item.caption}</p>}
            </>
          ) : (
            <p className="story-text">{item.caption}</p>
          )}
          <button className="tap tap-left" onClick={prev} aria-label="Previous" />
          <button className="tap tap-right" onClick={next} aria-label="Next" />
        </div>

        {own && (
          <button className="viewer-foot" onClick={openViewers}>
            <Icon name="eye" size={18} /> {item.views} {item.views === 1 ? "view" : "views"}
          </button>
        )}

        {showViewers && (
          <div className="viewers-sheet">
            <header>
              <strong>Viewed by {viewers.length}</strong>
              <button className="icon-btn" onClick={() => setShowViewers(false)} aria-label="Close"><Icon name="x" /></button>
            </header>
            {viewers.length === 0 && <p className="muted pad">No views yet.</p>}
            {viewers.map((v) => (
              <div key={v.id} className="viewer-row">
                <Avatar user={v} size={38} />
                <div><strong>{v.name}</strong><small>{fmtAgo(v.viewedAt)}</small></div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------- page ---------- */
export default function Status() {
  const { user } = useAuth();
  const [data, setData] = useState({ mine: [], others: [] });
  const [loading, setLoading] = useState(true);
  const [composer, setComposer] = useState(false);
  const [viewer, setViewer] = useState(null); // { group, start, own }

  const load = useCallback(() => {
    api.statuses().then((d) => { setData(d); setLoading(false); window.dispatchEvent(new Event("gc-badges")); }).catch(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, [load]);

  const hasMine = data.mine.length > 0;
  const unseen = data.others.filter((g) => !g.allViewed);
  const seen = data.others.filter((g) => g.allViewed);

  const openOthers = (g) => {
    const first = g.items.findIndex((x) => !x.viewed);
    setViewer({ group: { user: g.user, items: [...g.items] }, start: first === -1 ? 0 : first, own: false });
  };

  const row = (g) => (
    <button key={g.user.id} className="status-row" onClick={() => openOthers(g)}>
      <Avatar user={g.user} size={50} ring={g.allViewed ? "seen" : "new"} />
      <div className="grow">
        <strong>{g.user.name}</strong>
        <small>{g.items.length > 1 ? `${g.items.length} updates · ` : ""}{fmtAgo(g.latest)}</small>
      </div>
      <Badge count={g.items.filter((i) => !i.viewed).length} className="inline" />
    </button>
  );

  return (
    <div className="page status-page">
      <div className="pane-head"><h2>Status</h2></div>

      <div className="status-me-row">
        <div className="me-avatar">
          <Avatar
            user={user}
            size={56}
            ring={hasMine ? "mine" : undefined}
            onClick={hasMine ? () => setViewer({ group: { user, items: data.mine.map((x) => ({ ...x })) }, start: 0, own: true }) : () => setComposer(true)}
          />
          <button className="add-badge" onClick={() => setComposer(true)} aria-label="Add status"><Icon name="plus" size={14} /></button>
        </div>
        <div className="grow">
          <strong>My status</strong>
          <small>{hasMine ? `${data.mine.length} update${data.mine.length > 1 ? "s" : ""} · ${fmtAgo(data.mine[data.mine.length - 1].createdAt)}` : "Tap to add a status update"}</small>
        </div>
        <button className="btn btn-primary btn-sm" onClick={() => setComposer(true)}><Icon name="plus" size={16} /> Add</button>
      </div>

      <p className="people-note">Your status is seen by people you follow who follow you back.</p>
      {loading && <p className="muted pad">Loading…</p>}
      {!loading && data.others.length === 0 && (
        <div className="empty small">
          <div className="empty-icon"><Icon name="status" size={30} /></div>
          <p>No status updates to show.<br />You see the status of people you follow who follow you back. Updates disappear after 24 hours.</p>
        </div>
      )}
      {unseen.length > 0 && <><h4 className="section-label">Recent updates</h4><div className="status-list">{unseen.map(row)}</div></>}
      {seen.length > 0 && <><h4 className="section-label">Viewed</h4><div className="status-list">{seen.map(row)}</div></>}

      {composer && <Composer onClose={() => setComposer(false)} onPosted={() => { setComposer(false); load(); }} />}
      {viewer && <Viewer group={viewer.group} startIndex={viewer.start} own={viewer.own} onClose={() => { setViewer(null); load(); }} onChanged={load} />}
    </div>
  );
}
