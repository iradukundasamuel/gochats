import { Link } from "react-router-dom";
import { useAuth } from "../context";
import { useInstall } from "../install";
import Icon from "../components/Icon";
import ThemeToggle from "../components/ThemeToggle";
import Footer from "../components/Footer";

const platforms = [
  {
    id: "android",
    name: "Android",
    note: "Chrome, Edge, Samsung Internet",
    steps: ["Open GoChat in Chrome.", "Tap Install app below (or the ⋮ menu → Install app).", "Open GoChat from your home screen."]
  },
  {
    id: "ios",
    name: "iPhone & iPad",
    note: "Safari",
    steps: ["Open GoChat in Safari.", "Tap the Share button.", "Choose Add to Home Screen, then Add."]
  },
  {
    id: "windows",
    name: "Windows",
    note: "Chrome or Edge",
    steps: ["Open GoChat in Chrome or Edge.", "Click Install app below, or the install icon in the address bar.", "Launch it from the Start menu."]
  },
  {
    id: "mac",
    name: "Mac",
    note: "Chrome, Edge or Safari",
    steps: ["Chrome/Edge: click the install icon in the address bar.", "Safari: File → Add to Dock.", "Open GoChat from Launchpad or the Dock."]
  },
  {
    id: "linux",
    name: "Linux & ChromeOS",
    note: "Chrome, Edge or Chromium",
    steps: ["Open GoChat in Chrome or Chromium.", "Click Install app below, or the install icon in the address bar.", "Start it from your app launcher."]
  }
];

export default function Install() {
  const { user } = useAuth();
  const { canPrompt, installed, platform, install } = useInstall();
  const ordered = [...platforms].sort((a, b) => (a.id === platform ? -1 : b.id === platform ? 1 : 0));

  return (
    <div className="install-page">
      <header className="landing-nav">
        <Link to={user ? "/app/chats" : "/"} className="brand"><img src="/logo.png" alt="" /> GoChat</Link>
        <div className="landing-actions">
          <ThemeToggle />
          {user ? <Link to="/app/chats" className="btn btn-ghost">Open chats</Link> : <Link to="/login" className="btn btn-ghost">Log in</Link>}
        </div>
      </header>

      <section className="install-hero">
        <img src="/icon-192.png" alt="GoChat app icon" className="app-icon" />
        <h1>Get the GoChat app</h1>
        <p>Install GoChat on your phone, tablet or computer. It opens in its own window, has its own icon, and loads fast. No app store needed.</p>

        {installed ? (
          <div className="alert ok">You are already using the installed app.</div>
        ) : canPrompt ? (
          <button className="btn btn-primary btn-lg" onClick={install}><Icon name="download" size={20} /> Install app</button>
        ) : (
          <div className="install-hint card">
            {platform === "ios"
              ? "On iPhone and iPad, use Safari: tap Share, then Add to Home Screen."
              : "Open this page in Chrome or Edge to see the Install button, or follow the steps for your device below."}
          </div>
        )}
      </section>

      <section className="platform-grid">
        {ordered.map((p) => (
          <article key={p.id} className={`card platform ${p.id === platform ? "current" : ""}`}>
            <div className="platform-head">
              <h3>{p.name}</h3>
              {p.id === platform && <span className="pill">Your device</span>}
            </div>
            <small className="muted">{p.note}</small>
            <ol>{p.steps.map((s) => <li key={s}>{s}</li>)}</ol>
          </article>
        ))}
      </section>

      <p className="install-note muted">Installing needs a secure (https) address. It also works on localhost while you test.</p>
      <Footer />
    </div>
  );
}
