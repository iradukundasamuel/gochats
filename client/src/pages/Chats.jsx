import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, fileUrl } from "../api";
import { useAuth } from "../context";
import { useStream } from "../stream";
import Avatar from "../components/Avatar";
import Icon from "../components/Icon";
import ImageViewer from "../components/ImageViewer";
import CountBadge from "../components/CountBadge";
import { badgeText } from "../badge";
import { fmtDay, fmtList, fmtTime } from "../utils";

/* ---------- left side: people I follow, my chats, or search results ---------- */
function ContactList({ activeId }) {
  const { subscribe } = useStream();
  const [users, setUsers] = useState([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [typing, setTyping] = useState({});
  const searchRef = useRef("");
  searchRef.current = search.trim();

  const load = useCallback(() => {
    api.users(searchRef.current).then((d) => { setUsers(d.users); setLoading(false); }).catch(() => setLoading(false));
  }, []);

  useEffect(() => {
    const t = setTimeout(load, search ? 250 : 0);
    return () => clearTimeout(t);
  }, [search, load]);

  useEffect(() => {
    const poll = setInterval(load, 20000);
    return () => clearInterval(poll);
  }, [load]);

  useEffect(() => subscribe((ev) => {
    if (ev.type === "message" || ev.type === "counts") load();
    if (ev.type === "typing") {
      setTyping((t) => ({ ...t, [ev.from]: Date.now() }));
      setTimeout(() => setTyping((t) => {
        if (Date.now() - (t[ev.from] || 0) < 3400) return t;
        const n = { ...t }; delete n[ev.from]; return n;
      }), 3500);
    }
  }), [subscribe, load]);

  const searching = search.trim().length > 0;
  return (
    <aside className="list-pane">
      <div className="pane-head"><h2>Chats</h2></div>
      <div className="search">
        <Icon name="search" size={18} />
        <input placeholder="Search anyone by name" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      {!searching && <p className="list-hint">Showing people you follow and your chats. Search to find anyone else.</p>}
      <div className="list-scroll">
        {loading && <p className="muted pad">Loading…</p>}
        {!loading && users.length === 0 && (
          searching ? (
            <p className="muted pad">No one found. Try another name, or an exact email or phone number.</p>
          ) : (
            <div className="empty small">
              <div className="empty-icon"><Icon name="users" size={28} /></div>
              <h3>No chats yet</h3>
              <p>Follow people to see them here, or search for a name to start a conversation.</p>
              <Link to="/app/people" className="btn btn-primary btn-sm">Find people</Link>
            </div>
          )
        )}
        {users.map((u) => (
          <Link key={u.id} to={`/app/chats/${u.id}`} className={`contact ${String(u.id) === activeId ? "active" : ""}`}>
            <Avatar user={u} size={48} />
            <div className="contact-main">
              <div className="contact-top">
                <strong>{u.name}</strong>
                {u.last && <small>{fmtList(u.last.at)}</small>}
              </div>
              <p className="truncate">
                {typing[u.id] ? <span className="typing-text">typing…</span>
                  : u.last ? <>{u.last.mine && <span className="you">You: </span>}{u.last.text}</>
                  : <span className="faint">{u.about || "Say hi 👋"}</span>}
              </p>
            </div>
            <CountBadge count={u.unread} label="unread messages" />
          </Link>
        ))}
      </div>
    </aside>
  );
}

/* ---------- one message ---------- */
function Bubble({ m, mine, otherName, flash, onReply, onJump, onOpenImage, onChanged }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(m.message);
  const [menu, setMenu] = useState(false);

  async function save() {
    if (text.trim() && text !== m.message) await api.editMessage(m.id, text.trim());
    setEditing(false);
    onChanged();
  }
  async function remove() {
    if (!confirm("Delete this message?")) return;
    await api.deleteMessage(m.id);
    onChanged();
    window.dispatchEvent(new Event("gc-quota"));
  }

  return (
    <div className={`msg ${mine ? "sent" : "received"} ${flash ? "flash" : ""}`} id={`msg-${m.id}`} data-message-id={m.id}>
      <div className="bubble">
        {m.reply && (
          <button type="button" className="quote" onClick={() => !m.reply.deleted && onJump(m.reply.id)} disabled={m.reply.deleted}>
            {m.reply.deleted ? <em>Original message was deleted</em> : (
              <>
                <strong>{m.reply.mine ? "You" : otherName}</strong>
                <span className="truncate">{m.reply.message || "📷 Photo"}</span>
              </>
            )}
          </button>
        )}
        {m.image && (
          <button type="button" className="img-btn" onClick={() => onOpenImage(m)} aria-label="Open image">
            <img className="bubble-img" src={fileUrl(m.image)} alt="Shared" loading="lazy" />
          </button>
        )}
        {editing ? (
          <div className="edit-box">
            <textarea value={text} onChange={(e) => setText(e.target.value)} autoFocus rows={2} />
            <div className="edit-actions">
              <button className="btn btn-sm btn-ghost" onClick={() => { setEditing(false); setText(m.message); }}>Cancel</button>
              <button className="btn btn-sm btn-primary" onClick={save}>Save</button>
            </div>
          </div>
        ) : (
          m.message && <p>{m.message}</p>
        )}
        <span className="time">{fmtTime(m.created_at)}</span>
        {!editing && (
          <div className="msg-actions">
            <button className="menu-dot" onClick={() => onReply(m)} aria-label="Reply" title="Reply"><Icon name="reply" size={15} /></button>
            {mine && (
              <>
                <button className="menu-dot" onClick={() => setMenu(!menu)} aria-label="Message options">⋯</button>
                {menu && (
                  <div className="menu-pop" onMouseLeave={() => setMenu(false)}>
                    {m.message && <button onClick={() => { setMenu(false); setEditing(true); }}><Icon name="edit" size={15} /> Edit</button>}
                    <button className="danger" onClick={() => { setMenu(false); remove(); }}><Icon name="trash" size={15} /> Delete</button>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------- right side: the conversation ---------- */
function ChatPane({ userId }) {
  const { user: me } = useAuth();
  const { subscribe } = useStream();
  const navigate = useNavigate();
  const [other, setOther] = useState(null);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState("");
  const [image, setImage] = useState(null);
  const [preview, setPreview] = useState(null);
  const [replyTo, setReplyTo] = useState(null);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [typing, setTyping] = useState(false);
  const [below, setBelow] = useState(0);
  const [viewer, setViewer] = useState(null);
  const [flash, setFlash] = useState(null);
  const boxRef = useRef();
  const fileRef = useRef();
  const textRef = useRef();
  const stick = useRef(true);
  const lastTyping = useRef(0);
  const typingTimer = useRef();

  const load = useCallback(() => {
    api.chat(userId).then((d) => { setOther(d.user); setMessages(d.messages); }).catch((e) => setError(e.message));
  }, [userId]);

  useEffect(() => {
    setMessages([]); setOther(null); setText(""); setReplyTo(null); setTyping(false); setError("");
    clearImage();
    stick.current = true;
    load();
    const t = setInterval(load, 15000);
    return () => { clearInterval(t); clearTimeout(typingTimer.current); };
    // eslint-disable-next-line
  }, [userId]);

  // live events from the server: new message / the other person is typing
  useEffect(() => subscribe((ev) => {
    if (String(ev.from) !== String(userId)) return;
    if (ev.type === "message") { setTyping(false); load(); }
    if (ev.type === "typing") {
      setTyping(true);
      clearTimeout(typingTimer.current);
      typingTimer.current = setTimeout(() => setTyping(false), 3500);
    }
  }), [subscribe, userId, load]);

  useEffect(() => {
    const el = boxRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [messages, typing]);

  useEffect(() => {
    const root = boxRef.current;
    if (!root) return;
    const unread = messages.filter(m => m.sender_id !== me.id && !m.read_at);
    const updateBelow = () => setBelow(unread.filter(m => {
      const el = document.getElementById(`msg-${m.id}`);
      return el && el.getBoundingClientRect().top >= root.getBoundingClientRect().bottom;
    }).length);
    const pending = new Set();
    let timer;
    const observer = new IntersectionObserver(entries => {
      if (document.visibilityState !== "visible") return;
      entries.filter(e => e.isIntersecting).forEach(e => { pending.add(Number(e.target.dataset.messageId)); observer.unobserve(e.target); });
      clearTimeout(timer);
      if (pending.size) timer = setTimeout(async () => {
        const ids = [...pending]; pending.clear();
        try {
          await api.readMessages(userId, ids);
          setMessages(cur => cur.map(m => ids.includes(m.id) ? { ...m, read_at: new Date().toISOString() } : m));
          window.dispatchEvent(new Event("gc-counts"));
        } catch { load(); }
      }, 150);
    }, { root, threshold: 0 });
    const observe = () => unread.forEach(m => { const el = document.getElementById(`msg-${m.id}`); if (el) observer.observe(el); });
    observe(); updateBelow();
    root.addEventListener("scroll", updateBelow);
    document.addEventListener("visibilitychange", observe);
    return () => { observer.disconnect(); clearTimeout(timer); root.removeEventListener("scroll", updateBelow); document.removeEventListener("visibilitychange", observe); };
  }, [messages, me.id, userId, load]);

  function onScroll() {
    const el = boxRef.current;
    stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
  }

  function clearImage() {
    setImage(null);
    setPreview(null);
    if (fileRef.current) fileRef.current.value = "";
  }

  function pick(e) {
    const f = e.target.files?.[0];
    if (!f) return;
    setImage(f);
    setPreview(URL.createObjectURL(f));
  }

  function onType(e) {
    const v = e.target.value;
    setText(v);
    const now = Date.now();
    if (v.trim() && now - lastTyping.current > 2000) {
      lastTyping.current = now;
      api.typing(userId).catch(() => {});
    }
  }

  async function send(e) {
    e?.preventDefault();
    if (sending || (!text.trim() && !image)) return;
    setSending(true);
    setError("");
    try {
      const fd = new FormData();
      fd.append("message", text);
      if (image) fd.append("image", image);
      if (replyTo) fd.append("replyTo", replyTo.id);
      await api.send(userId, fd);
      setText("");
      setReplyTo(null);
      clearImage();
      lastTyping.current = 0;
      stick.current = true;
      load();
      window.dispatchEvent(new Event("gc-quota"));
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  }

  function onKey(e) {
    if (e.key === "Enter" && !e.shiftKey) send(e);
    if (e.key === "Escape" && replyTo) setReplyTo(null);
  }

  function startReply(m) {
    setReplyTo(m);
    textRef.current?.focus();
  }

  function jumpTo(id) {
    const el = document.getElementById(`msg-${id}`);
    if (!el) return;
    stick.current = false;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    setFlash(id);
    setTimeout(() => setFlash(null), 1400);
  }

  // every photo in this chat, for the viewer
  const gallery = messages.filter((m) => m.image).map((m) => ({
    id: m.id,
    src: fileUrl(m.image),
    title: m.sender_id === me.id ? "You" : other?.name,
    subtitle: `${fmtDay(m.created_at)}, ${fmtTime(m.created_at)}`,
    caption: m.message
  }));
  const openImage = (m) => setViewer(Math.max(0, gallery.findIndex((g) => g.id === m.id)));

  let lastDay = "";
  return (
    <section className="chat-pane">
      <header className="chat-head">
        <button className="icon-btn back-btn" onClick={() => navigate("/app/chats")} aria-label="Back to chats"><Icon name="back" /></button>
        {other ? (
          <>
            <Avatar user={other} size={42} />
            <div className="chat-who">
              <strong>{other.name}</strong>
              {typing
                ? <small className="typing-text">typing<span className="dots"><i /><i /><i /></span></small>
                : other.about ? <small className="truncate">{other.about}</small> : null}
            </div>
          </>
        ) : <div className="muted">Loading…</div>}
      </header>

      <div className="chat-scroll" ref={boxRef} onScroll={onScroll}>
        {messages.length === 0 && other && (
          <div className="empty small">
            <Avatar user={other} size={72} />
            <p>No messages yet. Say hello to {other.firstname}!</p>
          </div>
        )}
        {messages.map((m) => {
          const day = fmtDay(m.created_at);
          const showDay = day !== lastDay;
          lastDay = day;
          return (
            <div key={m.id}>
              {showDay && <div className="day-sep"><span>{day}</span></div>}
              <Bubble
                m={m}
                mine={m.sender_id === me.id}
                otherName={other?.name}
                flash={flash === m.id}
                onReply={startReply}
                onJump={jumpTo}
                onOpenImage={openImage}
                onChanged={load}
              />
            </div>
          );
        })}
        {typing && (
          <div>
            <div className="msg received"><div className="bubble typing-bubble" aria-label="typing"><span className="dots"><i /><i /><i /></span></div></div>
          </div>
        )}
      </div>

      {below > 0 && <button className="unread-jump" aria-label={`${below} new messages, jump to latest`} onClick={() => { stick.current = true; boxRef.current.scrollTo({ top: boxRef.current.scrollHeight, behavior: "smooth" }); }}><span className="down-arrow"><Icon name="up" size={18} /></span> {badgeText(below)} new messages</button>}
      {error && <div className="alert chat-alert">{error}</div>}
      {replyTo && (
        <div className="reply-bar">
          <Icon name="reply" size={18} />
          <div className="reply-text">
            <strong>Replying to {replyTo.sender_id === me.id ? "yourself" : other?.name}</strong>
            <span className="truncate">{replyTo.message || "📷 Photo"}</span>
          </div>
          <button type="button" className="icon-btn small" onClick={() => setReplyTo(null)} aria-label="Cancel reply"><Icon name="x" size={16} /></button>
        </div>
      )}
      {preview && (
        <div className="attach-preview">
          <img src={preview} alt="Selected" />
          <button type="button" onClick={clearImage} aria-label="Remove photo"><Icon name="x" size={16} /></button>
        </div>
      )}
      <form className="composer" onSubmit={send}>
        <button type="button" className="icon-btn" onClick={() => fileRef.current.click()} aria-label="Attach photo"><Icon name="image" /></button>
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={pick} />
        <textarea ref={textRef} rows={1} value={text} onChange={onType} onKeyDown={onKey} placeholder="Type a message" />
        <button className="send-btn" disabled={sending || (!text.trim() && !image)} aria-label="Send"><Icon name="send" size={20} /></button>
      </form>

      {viewer !== null && gallery[viewer] && (
        <ImageViewer images={gallery} index={viewer} onIndex={setViewer} onClose={() => setViewer(null)} />
      )}
    </section>
  );
}

export default function Chats() {
  const { userId } = useParams();
  return (
    <div className={`split ${userId ? "has-chat" : ""}`}>
      <ContactList activeId={userId} />
      {userId ? (
        <ChatPane userId={userId} key={userId} />
      ) : (
        <section className="chat-pane placeholder">
          <div className="empty">
            <div className="empty-icon"><Icon name="chat" size={34} /></div>
            <h3>Select a chat</h3>
            <p>Pick someone from the list, or search for a name to start a conversation.</p>
          </div>
        </section>
      )}
    </div>
  );
}
