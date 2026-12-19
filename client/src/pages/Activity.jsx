import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api";
import Avatar from "../components/Avatar";
import Icon from "../components/Icon";
import { useStream } from "../stream";
import { fmtAgo } from "../utils";

const ICONS = { follow: "users", follow_back: "users", like: "heart", comment: "comment", status_view: "eye" };

function message(item) {
  const name = item.actor.name || "Someone";
  switch (item.type) {
    case "follow": return { text: `${name} started following you. They can now see your status.`, to: "/app/people" };
    case "follow_back": return { text: `${name} followed you back.`, to: "/app/people" };
    case "like": return { text: `${name} liked your post.`, to: "/app/feed" };
    case "comment": return { text: `${name} commented on your post.`, to: "/app/feed" };
    case "status_view": return { text: `${name} viewed your status.`, to: "/app/feed" };
    default: return { text: name, to: "/app/people" };
  }
}

export default function Activity() {
  const navigate = useNavigate();
  const { subscribe } = useStream();
  const [items, setItems] = useState(null);
  const unreadIds = useRef(new Set()); // alerts that were new when the page opened stay highlighted

  const load = useCallback(async () => {
    try {
      const d = await api.activity();
      d.items.forEach((i) => { if (!i.read) unreadIds.current.add(i.id); });
      setItems(d.items);
      // only mark what is on screen, and only while the page is visible
      if (d.items.length && !document.hidden && d.items.some((i) => !i.read)) {
        await api.readActivity(Math.max(...d.items.map((i) => i.id)));
        window.dispatchEvent(new Event("gc-badges"));
      }
    } catch { setItems((cur) => cur || []); }
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => subscribe((ev) => { if (ev.type === "notification") load(); }), [subscribe, load]);
  useEffect(() => {
    const onVisible = () => { if (!document.hidden) load(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [load]);

  return (
    <div className="page activity-page">
      <div className="pane-head"><h2>Alerts</h2></div>
      {items === null && <p className="muted pad">Loading…</p>}
      {items && items.length === 0 && (
        <div className="empty small">
          <div className="empty-icon"><Icon name="bolt" size={30} /></div>
          <h3>No alerts yet</h3>
          <p>You will see it here when someone follows you, follows you back, likes or comments on your post, or views your status.</p>
        </div>
      )}
      {items && items.length > 0 && (
        <div className="people-list">
          {items.map((item) => {
            const m = message(item);
            const isNew = unreadIds.current.has(item.id);
            return (
              <button type="button" key={item.id} className={`person activity-row ${isNew ? "is-new" : ""}`} onClick={() => navigate(m.to)}>
                <span className="activity-avatar">
                  <Avatar user={item.actor} size={46} />
                  <span className={`activity-kind ${item.type}`}><Icon name={ICONS[item.type]} size={12} /></span>
                </span>
                <span className="grow person-main">
                  <strong className="activity-text">{m.text}</strong>
                  {item.text && <small className="truncate">“{item.text}”</small>}
                  <small>{fmtAgo(item.createdAt)}</small>
                </span>
                {isNew && <span className="activity-dot" aria-label="New" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
