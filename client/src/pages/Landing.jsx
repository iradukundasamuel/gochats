import { Link } from "react-router-dom";
import Icon from "../components/Icon";
import ThemeToggle from "../components/ThemeToggle";

const features = [
  { icon: "chat", title: "Instant chats", text: "Message any friend, send photos, and edit or delete what you sent." },
  { icon: "feed", title: "24-hour posts", text: "Share a post with text or a photo. Friends can like and comment, and it disappears after 24 hours." },
  { icon: "users", title: "Follow & follow back", text: "Follow people to see their status, and follow back the ones who follow you." },
  { icon: "status", title: "Status updates", text: "Post a photo or coloured text status and see who viewed it." },
  { icon: "camera", title: "Your own profile", text: "Add a profile picture and a short about line so friends know it's you." },
  { icon: "moon", title: "Light & dark", text: "A clean look in both modes, following your device or your choice." }
];

export default function Landing() {
  return (
    <div className="landing">
      <header className="landing-nav">
        <div className="brand"><img src="/logo.png" alt="" /> GoChat</div>
        <div className="landing-actions">
          <ThemeToggle />
          <Link to="/install" className="btn btn-ghost nav-install"><Icon name="download" size={17} /> Get the app</Link>
          <Link to="/login" className="btn btn-ghost">Log in</Link>
          <Link to="/signup" className="btn btn-primary">Sign up</Link>
        </div>
      </header>

      <section className="hero">
        <div className="hero-glow" />
        <span className="pill">Simple. Fast. Social.</span>
        <h1>Chat with your people,{" "}<br /><span className="grad">share your moments.</span></h1>
        <p>
          GoChat is a chat and social app with 24-hour posts, likes, comments, follows and status updates.
          Chat, post, like, comment and follow friends. Create an account and start talking.
        </p>
        <div className="hero-cta">
          <Link to="/signup" className="btn btn-primary btn-lg">Create account</Link>
          <Link to="/install" className="btn btn-ghost btn-lg"><Icon name="download" size={20} /> Get the app</Link>
        </div>
      </section>

      <section className="features">
        {features.map((f) => (
          <div className="card feature" key={f.title}>
            <div className="feature-icon"><Icon name={f.icon} /></div>
            <h3>{f.title}</h3>
            <p>{f.text}</p>
          </div>
        ))}
      </section>

      <footer className="landing-foot">
        <div>
          <strong>Contact</strong>
          <p>iradukundas814@gmail.com · +250 727 212 099</p>
        </div>
        <p>&copy; 2026 Goprin Technologies. All rights reserved. · Developed by Iradukunda Samuel · <Link to="/install">Get the app</Link></p>
      </footer>
    </div>
  );
}
