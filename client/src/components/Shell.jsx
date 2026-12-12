import { useCallback, useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../context";
import { useInstall } from "../install";
import { fmtDateTime } from "../utils";
import Avatar from "./Avatar";
import Icon from "./Icon";
import ThemeToggle from "./ThemeToggle";
import { StreamProvider, useStream } from "../stream";
import CountBadge from "./CountBadge";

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

function ShellContent() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { installed } = useInstall();
  const { subscribe } = useStream();
  const [counts, setCounts] = useState({});
  useEffect(() => {
    let active = true;
    const load = () => api.counts().then(d => { if (active) setCounts(d); }).catch(() => {});
    load();
    const t = setInterval(load, 15000);
    const off = subscribe(ev => { if (ev.type !== "typing") load(); });
    window.addEventListener("gc-counts", load);
    window.addEventListener("focus", load);
    return () => { active = false; clearInterval(t); off(); window.removeEventListener("gc-counts", load); window.removeEventListener("focus", load); };
  }, [subscribe]);
  const inChat = /^\/app\/chats\/\d+/.test(pathname);

  const links = [
    { to: "/app/chats", icon: "chat", label: "Chats" },
    { to: "/app/feed", icon: "feed", label: "Posts" },
    { to: "/app/people", icon: "users", label: "People" },
    { to: "/app/status", icon: "status", label: "Status" },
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
              <span className="nav-icon"><Icon name={l.icon} /><CountBadge count={counts[l.to === "/app/feed" ? "posts" : l.to.split("/").pop()]} label={l.label === "Chats" ? "unread messages" : `unseen ${l.label.toLowerCase()}`} /></span>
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

export default function Shell() { return <StreamProvider><ShellContent /></StreamProvider>; }
