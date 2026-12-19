import { useCallback, useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../context";
import { useInstall } from "../install";
import { fmtDateTime } from "../utils";
import Avatar from "./Avatar";
import Icon from "./Icon";
import ThemeToggle from "./ThemeToggle";
import { StreamProvider } from "../stream";
import { Badge, BadgeProvider, useBadges } from "../badges";
import { enablePush, pushAvailable, pushPermission, syncPush } from "../push";

const ASKED = "gc-push-asked";
const wasAsked = () => { try { return !!localStorage.getItem(ASKED); } catch { return false; } };
const markAsked = () => { try { localStorage.setItem(ASKED, "1"); } catch { /* ignore */ } };

// "Turn on notifications?" bar, shown once. The browser's own Allow/Block question appears when the person taps Allow.
function NotifyAsk() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    syncPush();
    if (pushPermission() !== "default" || wasAsked()) return;
    pushAvailable().then(setShow);
  }, []);
  if (!show) return null;
  const hide = () => { markAsked(); setShow(false); };
  return (
    <div className="banner info">
      <span>Turn on notifications to know when someone messages you, follows you, likes or comments, or views your status.</span>
      <span className="banner-actions">
        <button className="btn btn-sm btn-primary" onClick={async () => { try { await enablePush(); } catch { /* shown in Settings */ } hide(); }}>Allow</button>
        <button className="btn btn-sm btn-ghost" onClick={hide}>Not now</button>
      </span>
    </div>
  );
}

function Banners() {
  const [quota, setQuota] = useState(null);
  const [notices, setNotices] = useState([]);

  const load = useCallback(() => {
    api.quota().then(setQuota).catch(() => {});
    api.notices().then((d) => setNotices(d.notices)).catch(() => {});
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 60000);
    window.addEventListener("gc-quota", load);
    return () => { clearInterval(t); window.removeEventListener("gc-quota", load); };
  }, [load]);

  async function dismiss() {
    await api.readNotices().catch(() => {});
    setNotices([]);
  }

  return (
    <>
      <NotifyAsk />
      {notices.map((n) => (
        <div className="banner info" key={n.id}>
          <span>{n.text}</span>
          <button className="btn btn-sm btn-ghost" onClick={dismiss}>Dismiss</button>
        </div>
      ))}
      {quota && quota.over > 0 && (
        <div className="banner warn">
          <span>
            You have {quota.count} messages and the limit is {quota.limit}. Please delete at least {quota.over} before{" "}
            <strong>{fmtDateTime(quota.deadline)}</strong>, or GoChat will delete your oldest messages for you.
          </span>
          <Link to="/app/storage" className="btn btn-sm btn-primary">Delete messages</Link>
        </div>
      )}
    </>
  );
}

function ShellInner() {
  const { badges } = useBadges();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { installed } = useInstall();
  const inChat = /^\/app\/chats\/\d+/.test(pathname);

  const links = [
    { to: "/app/feed", icon: "feed", label: "Posts", badge: badges.posts + badges.status },
    { to: "/app/chats", icon: "chat", label: "Chats", badge: badges.chats },
    { to: "/app/people", icon: "users", label: "People" },
    { to: "/app/activity", icon: "bell", label: "Alerts", badge: badges.activity },
    { to: "/app/settings", icon: "settings", label: "Settings" },
    ...(user.isAdmin ? [{ to: "/app/admin", icon: "shield", label: "Admin" }] : [])
  ];

  return (
    <div className={`shell ${inChat ? "in-chat" : ""}`}>
      <nav className="rail" aria-label="Main">
        <img src="/logo.png" alt="GoChat" className="rail-logo" />
        <div className="rail-links">
          {links.map((l) => (
            <NavLink key={l.to} to={l.to} className={({ isActive }) => `rail-link ${isActive ? "active" : ""}`}>
              <span className="icon-wrap"><Icon name={l.icon} /><Badge count={l.badge} /></span>
              <span>{l.label}</span>
            </NavLink>
          ))}
        </div>
        <div className="rail-bottom">
          {!installed && (
            <NavLink to="/install" className="icon-btn rail-install" aria-label="Get the app" title="Get the app"><Icon name="download" /></NavLink>
          )}
          <ThemeToggle className="rail-theme" />
          <button type="button" className="icon-btn rail-logout" onClick={logout} aria-label="Log out" title="Log out">
            <Icon name="logout" />
          </button>
          <Avatar user={user} size={38} onClick={() => navigate("/app/settings")} className="rail-me" />
        </div>
      </nav>
      <main className="content">
        <Banners />
        <div className="outlet"><Outlet /></div>
      </main>
    </div>
  );
}

export default function Shell() {
  return (
    <StreamProvider>
      <BadgeProvider>
        <ShellInner />
      </BadgeProvider>
    </StreamProvider>
  );
}
