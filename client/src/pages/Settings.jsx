import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import { useAuth, useTheme } from "../context";
import Avatar from "../components/Avatar";
import Icon from "../components/Icon";
import Footer from "../components/Footer";
import { Link } from "react-router-dom";
import { useInstall } from "../install";
import { disablePush, enablePush, pushAvailable, pushEnabled, pushPermission, pushSupported } from "../push";

function Msg({ note }) {
  if (!note) return null;
  return <div className={`alert ${note.ok ? "ok" : ""}`}>{note.text}</div>;
}

function NotificationsCard() {
  const [available, setAvailable] = useState(false);
  const [on, setOn] = useState(false);
  const [note, setNote] = useState(null);
  const [busy, setBusy] = useState(false);
  const permission = pushPermission();

  useEffect(() => {
    pushAvailable().then(setAvailable);
    pushEnabled().then(setOn);
  }, []);

  async function turnOn() {
    setBusy(true);
    setNote(null);
    try {
      const result = await enablePush();
      setOn(result === "granted");
      if (result === "denied") setNote({ text: "Notifications are blocked for GoChat. Allow them in your browser or phone settings, then try again." });
      else if (result === "granted") setNote({ ok: true, text: "Notifications are on." });
    } catch (err) {
      setNote({ text: err.message });
    } finally { setBusy(false); }
  }
  async function turnOff() {
    setBusy(true);
    await disablePush();
    setOn(false);
    setNote({ ok: true, text: "Notifications are off on this device." });
    setBusy(false);
  }

  return (
    <section className="card">
      <h3>Notifications</h3>
      {!pushSupported() && <p className="muted">This browser cannot show notifications. On iPhone, tap Share, then Add to Home Screen, and open GoChat from there.</p>}
      {pushSupported() && !available && <p className="muted">Notifications are not switched on for this server yet.</p>}
      {pushSupported() && available && (
        <>
          <p className="muted">Get a notification on this device for new messages, follows, follow backs, likes, comments and status views, even when GoChat is closed.</p>
          {permission === "denied" && <p className="muted">They are blocked in your browser settings. Allow them there to turn this on.</p>}
          {on
            ? <button className="btn btn-ghost" onClick={turnOff} disabled={busy}>Turn off on this device</button>
            : <button className="btn btn-primary" onClick={turnOn} disabled={busy || permission === "denied"}>Turn on notifications</button>}
          <Msg note={note} />
        </>
      )}
    </section>
  );
}

export default function Settings() {
  const { user, setUser, logout } = useAuth();
  const { mode, setMode } = useTheme();
  const fileRef = useRef();
  const { installed, canPrompt, install } = useInstall();

  const [profile, setProfile] = useState({ firstname: user.firstname || "", lastname: user.lastname || "", about: user.about || "" });
  const [pNote, setPNote] = useState(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoNote, setPhotoNote] = useState(null);
  const [email, setEmail] = useState("");
  const [eNote, setENote] = useState(null);
  const [pass, setPass] = useState({ currentPass: "", newPass: "" });
  const [passNote, setPassNote] = useState(null);

  async function changePhoto(e) {
    const f = e.target.files?.[0];
    if (!f) return;
    setPhotoBusy(true);
    setPhotoNote(null);
    try {
      const { user: u } = await api.setAvatar(f);
      setUser(u);
      setPhotoNote({ ok: true, text: "Profile photo updated." });
    } catch (err) {
      setPhotoNote({ text: err.message });
    } finally {
      setPhotoBusy(false);
      e.target.value = "";
    }
  }

  async function removePhoto() {
    setPhotoBusy(true);
    try {
      const { user: u } = await api.removeAvatar();
      setUser(u);
      setPhotoNote({ ok: true, text: "Photo removed." });
    } finally {
      setPhotoBusy(false);
    }
  }

  async function saveProfile(e) {
    e.preventDefault();
    setPNote(null);
    try {
      const { user: u } = await api.updateProfile(profile);
      setUser(u);
      setPNote({ ok: true, text: "Profile saved." });
    } catch (err) {
      setPNote({ text: err.message });
    }
  }

  async function saveEmail(e) {
    e.preventDefault();
    setENote(null);
    try {
      const { user: u } = await api.changeEmail(email);
      setUser(u);
      setEmail("");
      setENote({ ok: true, text: "Email updated." });
    } catch (err) {
      setENote({ text: err.message });
    }
  }

  async function savePass(e) {
    e.preventDefault();
    setPassNote(null);
    try {
      await api.changePassword(pass);
      setPass({ currentPass: "", newPass: "" });
      setPassNote({ ok: true, text: "Password changed." });
    } catch (err) {
      setPassNote({ text: err.message });
    }
  }

  return (
    <div className="page settings-page">
      <div className="pane-head"><h2>Settings</h2></div>

      <section className="card profile-hero">
        <div className="big-avatar">
          <Avatar user={user} size={112} />
          <button className="cam-btn" onClick={() => fileRef.current.click()} disabled={photoBusy} aria-label="Change profile photo"><Icon name="camera" size={18} /></button>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={changePhoto} />
        </div>
        <div>
          <h3>{user.name}</h3>
          <p className="muted">{user.email || user.phone}</p>
          <div className="btn-row">
            <button className="btn btn-primary btn-sm" onClick={() => fileRef.current.click()} disabled={photoBusy}>{photoBusy ? "Uploading…" : user.avatar ? "Change photo" : "Add photo"}</button>
            {user.avatar && <button className="btn btn-ghost btn-sm" onClick={removePhoto} disabled={photoBusy}>Remove</button>}
          </div>
          <Msg note={photoNote} />
        </div>
      </section>

      <div className="grid2">
        <section className="card">
          <h3>Profile</h3>
          <form className="form" onSubmit={saveProfile}>
            <div className="row2">
              <label>First name<input required value={profile.firstname} onChange={(e) => setProfile({ ...profile, firstname: e.target.value })} /></label>
              <label>Last name<input value={profile.lastname} onChange={(e) => setProfile({ ...profile, lastname: e.target.value })} /></label>
            </div>
            <label>About<input maxLength={140} value={profile.about} onChange={(e) => setProfile({ ...profile, about: e.target.value })} placeholder="Hey there! I am using GoChat." /></label>
            <Msg note={pNote} />
            <button className="btn btn-primary">Save profile</button>
          </form>
        </section>

        <section className="card">
          <h3>Appearance</h3>
          <p className="muted">Choose how GoChat looks.</p>
          <div className="segmented">
            {[["light", "sun", "Light"], ["dark", "moon", "Dark"], ["system", "settings", "System"]].map(([v, ic, label]) => (
              <button key={v} className={mode === v ? "on" : ""} onClick={() => setMode(v)}>
                <Icon name={ic} size={17} /> {label}
              </button>
            ))}
          </div>
        </section>

        <NotificationsCard />

        <section className="card">
          <h3>Get the app</h3>
          <p className="muted">Install GoChat on this device or another one.</p>
          <div className="btn-row">
            {installed ? <span className="pill">Installed</span> : canPrompt ? <button className="btn btn-primary btn-sm" onClick={install}><Icon name="download" size={16} /> Install app</button> : null}
            <Link to="/install" className="btn btn-ghost btn-sm">All platforms</Link>
          </div>
        </section>

        <section className="card">
          <h3>Message storage</h3>
          <p className="muted">See how many messages you have and delete old ones.</p>
          <div className="btn-row"><Link to="/app/storage" className="btn btn-ghost btn-sm">Manage messages</Link></div>
        </section>

        <section className="card">
          <h3>Change email</h3>
          <form className="form" onSubmit={saveEmail}>
            <label>Current email<input value={user.email || "Not set"} readOnly /></label>
            <label>New email<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="new@gmail.com" /></label>
            <Msg note={eNote} />
            <button className="btn btn-primary">Apply</button>
          </form>
        </section>

        <section className="card">
          <h3>Change password</h3>
          <form className="form" onSubmit={savePass}>
            <label>Current password<input type="password" required value={pass.currentPass} onChange={(e) => setPass({ ...pass, currentPass: e.target.value })} autoComplete="current-password" /></label>
            <label>New password<input type="password" required minLength={6} value={pass.newPass} onChange={(e) => setPass({ ...pass, newPass: e.target.value })} autoComplete="new-password" /></label>
            <Msg note={passNote} />
            <button className="btn btn-primary">Update password</button>
          </form>
        </section>
      </div>

      <button className="btn btn-danger-ghost logout-wide" onClick={logout}><Icon name="logout" size={18} /> Log out</button>
      <Footer className="in-page" />
    </div>
  );
}
