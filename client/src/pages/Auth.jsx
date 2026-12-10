import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../context";
import Icon from "../components/Icon";
import ThemeToggle from "../components/ThemeToggle";
import Footer from "../components/Footer";

function AuthFrame({ title, subtitle, children, footer }) {
  return (
    <div className="auth">
      <div className="auth-top">
        <Link to="/" className="brand"><img src="/logo.png" alt="" /> GoChat</Link>
        <ThemeToggle />
      </div>
      <div className="auth-card card">
        <h1>{title}</h1>
        <p className="muted">{subtitle}</p>
        {children}
        <p className="auth-foot">{footer}</p>
      </div>
      <Footer />
    </div>
  );
}

export function Login() {
  const { setUser } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { user } = await api.login(form);
      setUser(user);
      navigate("/app/chats", { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthFrame
      title="Welcome back"
      subtitle="Log in to continue your conversations."
      footer={<>New here? <Link to="/signup">Create an account</Link></>}
    >
      <form onSubmit={submit} className="form">
        {error && <div className="alert">{error}</div>}
        <label>Email
          <input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="you@gmail.com" autoComplete="email" />
        </label>
        <label>Password
          <input type="password" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="Your password" autoComplete="current-password" />
        </label>
        <button className="btn btn-primary btn-block" disabled={busy}>{busy ? "Logging in…" : "Log in"}</button>
      </form>
    </AuthFrame>
  );
}

export function Signup() {
  const { setUser } = useAuth();
  const navigate = useNavigate();
  const fileRef = useRef();
  const [form, setForm] = useState({ firstname: "", lastname: "", email: "", password: "" });
  const [photo, setPhoto] = useState(null);
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function pick(e) {
    const f = e.target.files?.[0];
    if (!f) return;
    setPhoto(f);
    setPreview(URL.createObjectURL(f));
  }

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const fd = new FormData();
      Object.entries(form).forEach(([k, v]) => fd.append(k, v));
      if (photo) fd.append("avatar", photo);
      const { user } = await api.register(fd);
      setUser(user);
      navigate("/app/chats", { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthFrame
      title="Create your account"
      subtitle="Add a profile picture so friends recognise you."
      footer={<>Already registered? <Link to="/login">Log in</Link></>}
    >
      <form onSubmit={submit} className="form">
        {error && <div className="alert">{error}</div>}
        <button type="button" className="photo-pick" onClick={() => fileRef.current.click()}>
          {preview ? <img src={preview} alt="Profile preview" /> : <Icon name="camera" size={28} />}
          <span className="photo-badge"><Icon name="plus" size={14} /></span>
        </button>
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={pick} />
        <div className="row2">
          <label>First name
            <input required value={form.firstname} onChange={(e) => setForm({ ...form, firstname: e.target.value })} autoComplete="given-name" />
          </label>
          <label>Last name
            <input value={form.lastname} onChange={(e) => setForm({ ...form, lastname: e.target.value })} autoComplete="family-name" />
          </label>
        </div>
        <label>Email
          <input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="you@gmail.com" autoComplete="email" />
        </label>
        <label>Password
          <input type="password" required minLength={6} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="At least 6 characters" autoComplete="new-password" />
        </label>
        <button className="btn btn-primary btn-block" disabled={busy}>{busy ? "Creating…" : "Sign up"}</button>
      </form>
    </AuthFrame>
  );
}
