import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import Avatar from "../components/Avatar";
import { fmtDateTime } from "../utils";

export default function Storage() {
  const [quota, setQuota] = useState(null);
  const [convos, setConvos] = useState([]);
  const [count, setCount] = useState("");
  const [note, setNote] = useState(null);

  const load = useCallback(async () => {
    const [q, c] = await Promise.all([api.quota(), api.quotaConversations()]);
    setQuota(q);
    setConvos(c.conversations);
    setCount((cur) => (cur === "" && q.over > 0 ? String(q.over) : cur));
    window.dispatchEvent(new Event("gc-quota"));
  }, []);
  useEffect(() => { load().catch(() => {}); }, [load]);

  async function deleteOldest(e) {
    e.preventDefault();
    const n = parseInt(count, 10);
    if (!n || n < 1) return setNote({ text: "Enter how many messages to delete." });
    if (!confirm(`Delete your ${n} oldest messages? This cannot be undone.`)) return;
    try {
      await api.deleteOldest(n);
      setCount("");
      setNote({ ok: true, text: "Messages deleted." });
      await load();
    } catch (err) {
      setNote({ text: err.message });
    }
  }

  async function deleteConversation(c) {
    if (!c.user) return;
    if (!confirm(`Delete all ${c.count} messages you sent to ${c.user.name}?`)) return;
    await api.deleteConversation(c.user.id);
    setNote({ ok: true, text: `Deleted your messages to ${c.user.name}.` });
    await load();
  }

  if (!quota) return <div className="page"><p className="muted pad">Loading…</p></div>;
  const pct = Math.min(100, Math.round((quota.count / quota.limit) * 100));

  return (
    <div className="page">
      <div className="pane-head"><h2>Message storage</h2></div>

      <section className="card">
        <h3>{quota.count} of {quota.limit} messages used</h3>
        <div className={`meter ${quota.over > 0 ? "over" : ""}`}><i style={{ width: pct + "%" }} /></div>
        {quota.over > 0 ? (
          <div className="alert" style={{ marginTop: 14 }}>
            You are {quota.over} messages over the limit. Delete at least {quota.over} before {fmtDateTime(quota.deadline)}.
            If you do not, GoChat will delete your {quota.over} oldest messages automatically.
          </div>
        ) : (
          <p className="muted" style={{ marginTop: 12 }}>
            You are within the limit. If you go over {quota.limit} messages you get {quota.graceDays} days to delete some before GoChat removes the oldest ones for you.
          </p>
        )}
        {note && <div className={`alert ${note.ok ? "ok" : ""}`} style={{ marginTop: 12 }}>{note.text}</div>}

        <form className="inline-form" onSubmit={deleteOldest}>
          <label>Delete my oldest
            <input type="number" min="1" value={count} onChange={(e) => setCount(e.target.value)} placeholder="e.g. 100" />
          </label>
          <button className="btn btn-primary">Delete messages</button>
        </form>
      </section>

      <h4 className="section-label">Messages you sent, by chat</h4>
      <div className="status-list">
        {convos.length === 0 && <p className="muted pad">You have not sent any messages.</p>}
        {convos.map((c) => (
          <div className="person" key={c.user?.id ?? "other"}>
            <Avatar user={c.user || { name: "?" }} size={44} />
            <div className="grow person-main">
              <strong>{c.user?.name || "Other messages"}</strong>
              <small>{c.count} {c.count === 1 ? "message" : "messages"}</small>
            </div>
            {c.user && <button className="btn btn-sm btn-danger-ghost" onClick={() => deleteConversation(c)}>Delete all</button>}
          </div>
        ))}
      </div>
    </div>
  );
}
