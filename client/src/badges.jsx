import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { api } from "./api";
import { useStream } from "./stream";

// Numbers shown on the menu: unread messages, new posts, new statuses, new alerts.
const BadgeCtx = createContext({ badges: { chats: 0, posts: 0, status: 0, activity: 0 }, refresh: () => {} });
export const useBadges = () => useContext(BadgeCtx);

// 1..9 as they are, anything bigger shows "9+"
export const badgeText = (n) => (n > 9 ? "9+" : String(n));

export function BadgeProvider({ children }) {
  const { subscribe } = useStream();
  const { pathname } = useLocation();
  const [badges, setBadges] = useState({ chats: 0, posts: 0, status: 0, activity: 0 });
  const onFeed = pathname.startsWith("/app/feed");
  const onFeedRef = useRef(onFeed);
  onFeedRef.current = onFeed;

  const refresh = useCallback(async () => {
    try {
      if (onFeedRef.current) await api.markPostsSeen(); // reading the Posts page: nothing is new
      setBadges(await api.badges());
    } catch { /* try again later */ }
  }, []);

  useEffect(() => { refresh(); }, [refresh, pathname]);

  useEffect(() => {
    const t = setInterval(refresh, 30000);
    window.addEventListener("gc-badges", refresh);
    return () => { clearInterval(t); window.removeEventListener("gc-badges", refresh); };
  }, [refresh]);

  // instant update when a message, post or status arrives
  useEffect(() => subscribe((ev) => {
    if (ev.type === "message" || ev.type === "post" || ev.type === "status" || ev.type === "notification") refresh();
  }), [subscribe, refresh]);

  // number in the browser tab and on the installed app icon
  const total = badges.chats + badges.posts + badges.status + (badges.activity || 0);
  useEffect(() => {
    document.title = total > 0 ? `(${badgeText(total)}) GoChat` : "GoChat";
    if (navigator.setAppBadge) {
      if (total > 0) navigator.setAppBadge(total).catch(() => {});
      else navigator.clearAppBadge?.().catch(() => {});
    }
  }, [total]);
  useEffect(() => () => { document.title = "GoChat"; navigator.clearAppBadge?.().catch(() => {}); }, []);

  return <BadgeCtx.Provider value={{ badges, refresh }}>{children}</BadgeCtx.Provider>;
}

export function Badge({ count, className = "" }) {
  if (!count || count < 1) return null;
  return <span className={`badge ${className}`} aria-label={`${count} new`}>{badgeText(count)}</span>;
}
