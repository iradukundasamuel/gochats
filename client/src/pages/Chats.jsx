import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, fileUrl } from "../api";
import { useAuth } from "../context";
import Avatar from "../components/Avatar";
import Icon from "../components/Icon";
import { fmtDay, fmtList, fmtTime } from "../utils";

function ContactList({ activeId }) {
  const [users, setUsers] = useState([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    const load = () =>
      api.users(search).then((d) => alive && (setUsers(d.users), setLoading(false))).catch(() => alive && setLoading(false));
    const t = setTimeout(load, search ? 250 : 0);
    const poll = setInterval(load, 8000);
    return () => { alive = false; clearTimeout(t); clearInterval(poll); };
  }, [search]);

  return (
    <aside className="list-pane">
      <div className="pane-head">
        <h2>Chats</h2>
      </div>
      <div className="search">
        <Icon name="search" size={18} />
        <input placeholder="Search your chats" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      <div className="list-scroll">
        {loading && <p className="muted pad">Loading…</p>}
        {!loading && users.length === 0 && <p className="muted pad">No chats yet. <Link to="/app/people">Search for people</Link> to follow.</p>}
        {users.map((u) => (
          <Link key={u.id} to={`/app/chats/${u.id}`} className={`contact ${String(u.id) === activeId ? "active" : ""}`}>
            <Avatar user={u} size={48} />
            <div className="contact-main">
              <div className="contact-top">
                <strong>{u.name}</strong>
                {u.last && <small>{fmtList(u.last.at)}</small>}
              </div>
              <p className="truncate">
                {u.last ? <>{u.last.mine && <span className="you">You: </span>}{u.last.text}</> : <span className="faint">{u.about || "Say hi 👋"}</span>}
              </p>
            </div>
          </Link>
        ))}
      </div>
    </aside>
  );
}

function Bubble({ m, mine, onChanged, onReply, meId, otherName }) {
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
  }

  return (
    <div className={`msg ${mine ? "sent" : "received"}`}>
      <div className="bubble">
        {m.reply_to && (
          <div className="quote">
            <strong>{m.reply_sender == null ? "" : m.reply_sender === meId ? "You" : otherName}</strong>
            <span className="truncate">{m.reply_sender == null ? "Message deleted" : m.reply_text || (m.reply_image ? "📷 Photo" : "")}</span>
          </div>
        )}
        {m.image && <a href={fileUrl(m.image)} target="_blank" rel="noreferrer"><img className="bubble-img" src={fileUrl(m.image)} alt="Shared" loading="lazy" /></a>}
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
          <div className="msg-menu">
            <button className="menu-dot" onClick={() => setMenu(!menu)} aria-label="Message options">⋯</button>
            {menu && (
              <div className="menu-pop" onMouseLeave={() => setMenu(false)}>
                {onReply && <button onClick={() => { setMenu(false); onReply(m); }}>↩ Reply</button>}
                {mine && m.message && <button onClick={() => { setMenu(false); setEditing(true); }}><Icon name="edit" size={15} /> Edit</button>}
                {mine && <button className="danger" onClick={() => { setMenu(false); remove(); }}><Icon name="trash" size={15} /> Delete</button>}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function ChatPane({ userId }) {
  const { user: me } = useAuth();
  const navigate = useNavigate();
  const [other, setOther] = useState(null);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState("");
  const [image, setImage] = useState(null);
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [canSend, setCanSend] = useState(false);
  const [replyTo, setReplyTo] = useState(null);
  const [typing, setTyping] = useState(false);
  const lastTyping = useRef(0);
  const boxRef = useRef();
  const fileRef = useRef();
  const stick = useRef(true);
  const lastCount = useRef(0);

  const load = useCallback(() => {
    api.chat(userId).then((d) => { setOther(d.user); setMessages(d.messages); setCanSend(d.canSend); }).catch((e) => setError(e.message));
  }, [userId]);

  useEffect(() => {
    setMessages([]); setOther(null); setText(""); clearImage(); setError("");
    lastCount.current = 0; stick.current = true;
    load();
    const t = setInterval(load, 4000);
    return () => clearInterval(t);
    // eslint-disable-next-line
  }, [userId]);

  useEffect(() => {
    const events = new EventSource("/api/events");
    let timer;
    events.addEventListener("typing", (e) => {
      if (String(JSON.parse(e.data).from) !== String(userId)) return;
      setTyping(true);
      clearTimeout(timer);
      timer = setTimeout(() => setTyping(false), 3500);
    });
    return () => { clearTimeout(timer); events.close(); };
  }, [userId]);

  function onType(e) {
    setText(e.target.value);
    if (e.target.value && Date.now() - lastTyping.current > 2000) {
      lastTyping.current = Date.now();
      api.typing(userId).catch(() => {});
    }
  }

  useEffect(() => {
    const el = boxRef.current;
    if (el && (stick.current || messages.length > lastCount.current)) {
      if (stick.current) el.scrollTop = el.scrollHeight;
    }
    lastCount.current = messages.length;
  }, [messages]);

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

  async function send(e) {
    e?.preventDefault();
    if (sending || (!text.trim() && !image)) return;
    setSending(true);
    setError("");
    try {
      const fd = new FormData();
      fd.append("message", text);
      if (image) fd.append("image", image);
      if (replyTo) fd.append("reply_to", replyTo.id);
      await api.send(userId, fd);
      setText("");
      setReplyTo(null);
      clearImage();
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
  }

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
              <small className="truncate" aria-live="polite">{typing ? "typing…" : other.about || other.email}</small>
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
              <Bubble m={m} mine={m.sender_id === me.id} onChanged={load} meId={me.id} otherName={other?.firstname} onReply={canSend ? setReplyTo : null} />
            </div>
          );
        })}
      </div>

      {error && <div className="alert chat-alert">{error}</div>}
      {preview && (
        <div className="attach-preview">
          <img src={preview} alt="Selected" />
          <button type="button" onClick={clearImage} aria-label="Remove photo"><Icon name="x" size={16} /></button>
        </div>
      )}
      {replyTo && (
        <div className="reply-bar">
          <div className="quote"><strong>Replying to {replyTo.sender_id === me.id ? "yourself" : other?.firstname}</strong>
            <span className="truncate">{replyTo.message || "📷 Photo"}</span></div>
          <button type="button" className="icon-btn" onClick={() => setReplyTo(null)} aria-label="Cancel reply"><Icon name="x" size={16} /></button>
        </div>
      )}
      {other && !canSend && <p className="muted pad">Follow {other.firstname} on the <Link to="/app/people">People</Link> page to reply.</p>}
      {canSend && <form className="composer" onSubmit={send}>
        <button type="button" className="icon-btn" onClick={() => fileRef.current.click()} aria-label="Attach photo"><Icon name="image" /></button>
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={pick} />
        <textarea rows={1} value={text} onChange={onType} onKeyDown={onKey} placeholder="Type a message" />
        <button className="send-btn" disabled={sending || (!text.trim() && !image)} aria-label="Send"><Icon name="send" size={20} /></button>
      </form>}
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
            <p>Pick a friend from the list to start a conversation.</p>
          </div>
        </section>
      )}
    </div>
  );
}
