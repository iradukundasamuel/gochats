import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api";
import { useAuth, useTheme } from "../context";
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
  const [form, setForm] = useState({ identifier: "", password: "" });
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
      subtitle="Log in with your email or phone number."
      footer={<>New here? <Link to="/signup">Create an account</Link></>}
    >
      <form onSubmit={submit} className="form">
        {error && <div className="alert">{error}</div>}
        <label>Email or phone number
          <input required value={form.identifier} onChange={(e) => setForm({ ...form, identifier: e.target.value })} placeholder="you@gmail.com or +250788123456" autoComplete="username" />
        </label>
        <label>Password
          <input type="password" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="Your password" autoComplete="current-password" />
        </label>
        <button className="btn btn-primary btn-block" disabled={busy}>{busy ? "Logging in…" : "Log in"}</button>
      </form>
    </AuthFrame>
  );
}

let turnstilePromise = null;
function loadTurnstile() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (!turnstilePromise) {
    turnstilePromise = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      s.async = true;
      s.onload = () => resolve(window.turnstile);
      s.onerror = () => { turnstilePromise = null; reject(new Error("The human check could not load. Check your connection and try again.")); };
      document.head.appendChild(s);
    });
  }
  return turnstilePromise;
}

/* Last step of signup: prove you are not a robot (Turnstile if the site has keys, otherwise a picture code) */
function HumanCheck({ attempt, busy, error, onDone }) {
  const { resolved } = useTheme();
  const [cfg, setCfg] = useState(null);
  const [problem, setProblem] = useState("");
  const [token, setToken] = useState("");
  const [pic, setPic] = useState(null);
  const [answer, setAnswer] = useState("");
  const [honey, setHoney] = useState("");
  const box = useRef();
  const widget = useRef(null);

  useEffect(() => {
    api.captchaConfig().then(setCfg).catch(() => setProblem("Could not start the human check. Check your connection and try again."));
  }, []);

  const newPicture = useCallback(() => {
    setAnswer("");
    setPic(null);
    api.captcha().then(setPic).catch((e) => setProblem(e.message));
  }, []);

  // built-in picture: a new one at the start and after every failed try
  useEffect(() => { if (cfg?.provider === "builtin") newPicture(); }, [cfg, newPicture, attempt]);

  // Turnstile widget
  useEffect(() => {
    if (cfg?.provider !== "turnstile") return;
    let gone = false;
    loadTurnstile().then((ts) => {
      if (gone || !box.current) return;
      widget.current = ts.render(box.current, {
        sitekey: cfg.siteKey,
        theme: resolved,
        callback: (t) => setToken(t),
        "expired-callback": () => setToken(""),
        "error-callback": () => setProblem("The human check had an error. Please reload the page.")
      });
    }).catch((e) => setProblem(e.message));
    return () => {
      gone = true;
      if (widget.current && window.turnstile) { try { window.turnstile.remove(widget.current); } catch { /* already gone */ } }
      widget.current = null;
      setToken("");
    };
  }, [cfg, resolved, attempt]);

  const canSend = !!cfg && (cfg.provider === "turnstile" ? !!token : !!pic && answer.length === 6);

  function submit(e) {
    e.preventDefault();
    if (!canSend) return;
    if (cfg.provider === "turnstile") onDone({ cfToken: token, website: honey });
    else onDone({ captchaToken: pic.token, captchaAnswer: answer, website: honey });
  }

  return (
    <form className="form" onSubmit={submit}>
      <div className="verify-icon"><Icon name="shield" size={26} /></div>
      {(error || problem) && <div className="alert">{error || problem}</div>}
      {!cfg && !problem && <p className="muted human-note">Loading…</p>}

      {cfg?.provider === "turnstile" && <div ref={box} className="turnstile-box" />}

      {cfg?.provider === "builtin" && (
        <>
          <div className="captcha-pic">
            {pic ? <img src={pic.image} alt="Six digits to type" /> : <div className="captcha-skel" />}
            <button type="button" className="icon-btn" onClick={newPicture} aria-label="Show a new picture" title="New picture"><Icon name="refresh" /></button>
          </div>
          <label>Type the 6 digits you see
            <input
              className="code-input"
              inputMode="numeric"
              autoComplete="off"
              maxLength={6}
              placeholder="000000"
              value={answer}
              onChange={(e) => setAnswer(e.target.value.replace(/\D/g, "").slice(0, 6))}
              autoFocus
            />
          </label>
        </>
      )}

      <input className="hp" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" value={honey} onChange={(e) => setHoney(e.target.value)} />
      <button className="btn btn-primary btn-block" disabled={!canSend || busy}>{busy ? "Creating account…" : "I am not a robot, create my account"}</button>
    </form>
  );
}

export function Signup() {
  const { setUser } = useAuth();
  const navigate = useNavigate();
  const fileRef = useRef();
  const [mode, setMode] = useState("email");
  const [form, setForm] = useState({ firstname: "", lastname: "", contact: "", password: "" });
  const [photo, setPhoto] = useState(null);
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState("form"); // form -> human check -> account created
  const [attempt, setAttempt] = useState(0);

  function pick(e) {
    const f = e.target.files?.[0];
    if (!f) return;
    setPhoto(f);
    setPreview(URL.createObjectURL(f));
  }

  // 1) the form is filled in: go to the human check (nothing is created yet)
  function next(e) {
    e.preventDefault();
    setError("");
    setStep("human");
  }

  // 2) the human check passed in the browser: the server checks it again and creates the account
  async function create(human) {
    setBusy(true);
    setError("");
    try {
      const fd = new FormData();
      Object.entries(form).forEach(([k, v]) => fd.append(k, v));
      if (photo) fd.append("avatar", photo);
      Object.entries(human).forEach(([k, v]) => fd.append(k, v));
      const r = await api.registerStart(fd);
      setUser(r.user);
      navigate("/app/chats", { replace: true });
    } catch (err) {
      setError(err.message);
      if (err.data?.captchaFailed) setAttempt((a) => a + 1); // new picture / reset the check
      else setStep("form");                                   // another problem: back to the form
    } finally {
      setBusy(false);
    }
  }

  if (step === "human") {
    return (
      <AuthFrame
        title="Confirm you are human"
        subtitle="One last step before your account is created."
        footer={<button type="button" className="link-btn" onClick={() => { setStep("form"); setError(""); }}>Back</button>}
      >
        <HumanCheck attempt={attempt} busy={busy} error={error} onDone={create} />
      </AuthFrame>
    );
  }

  return (
    <AuthFrame
      title="Create your account"
      subtitle="Sign up with your email or phone number."
      footer={<>Already registered? <Link to="/login">Log in</Link></>}
    >
      <form onSubmit={next} className="form">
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
        <div className="segmented tabs-2">
          <button type="button" className={mode === "email" ? "on" : ""} onClick={() => { setMode("email"); setForm({ ...form, contact: "" }); }}><Icon name="mail" size={16} /> Email</button>
          <button type="button" className={mode === "phone" ? "on" : ""} onClick={() => { setMode("phone"); setForm({ ...form, contact: "" }); }}><Icon name="phone" size={16} /> Phone</button>
        </div>
        <label>{mode === "email" ? "Email" : "Phone number"}
          <input
            required
            type={mode === "email" ? "email" : "tel"}
            value={form.contact}
            onChange={(e) => setForm({ ...form, contact: e.target.value })}
            placeholder={mode === "email" ? "you@gmail.com" : "+250788123456"}
            autoComplete={mode === "email" ? "email" : "tel"}
          />
          {mode === "phone" && <small className="hint">Include the country code, for example +250 for Rwanda.</small>}
        </label>
        <label>Password
          <input type="password" required minLength={6} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="At least 6 characters" autoComplete="new-password" />
        </label>
        <button className="btn btn-primary btn-block">Create account</button>
      </form>
    </AuthFrame>
  );
}
