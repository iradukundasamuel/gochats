import { useCallback, useEffect, useRef, useState } from "react";
import { api, fileUrl } from "../api";
import { useAuth } from "../context";
import Avatar from "../components/Avatar";
import Icon from "../components/Icon";
import { fmtAgo, fmtExpires } from "../utils";

function Comments({ post, onCount }) {
  const { user } = useAuth();
  const [list, setList] = useState(null);
  const [text, setText] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(() => {
    api.comments(post.id).then((d) => { setList(d.comments); onCount(d.comments.length); }).catch((e) => setError(e.message));
  }, [post.id, onCount]);
  useEffect(() => { load(); }, [load]);

  async function submit(e) {
    e.preventDefault();
    if (!text.trim()) return;
    setError("");
    try {
      await api.addComment(post.id, text);
      setText("");
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function remove(id) {
    await api.deleteComment(id).catch(() => {});
    load();
  }

  return (
    <div className="comments">
      {list === null && <p className="muted small-text">Loading…</p>}
      {list && list.length === 0 && <p className="muted small-text">No comments yet. Be the first.</p>}
      {list && list.map((c) => (
        <div className="comment" key={c.id}>
          <Avatar user={c.user} size={32} />
          <div className="comment-body">
            <div><strong>{c.user?.name}</strong> <small>{fmtAgo(c.createdAt)}</small></div>
            <p>{c.content}</p>
          </div>
          {(c.mine || post.mine) && (
            <button className="icon-btn small" onClick={() => remove(c.id)} aria-label="Delete comment"><Icon name="trash" size={15} /></button>
          )}
        </div>
      ))}
      {error && <div className="alert">{error}</div>}
      <form className="comment-form" onSubmit={submit}>
        <Avatar user={user} size={32} />
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Write a comment" maxLength={500} />
        <button className="btn btn-primary btn-sm" disabled={!text.trim()}>Send</button>
      </form>
    </div>
  );
}

function PostCard({ post, onDeleted, startOpen }) {
  const [liked, setLiked] = useState(post.liked);
  const [likes, setLikes] = useState(post.likes);
  const [count, setCount] = useState(post.comments);
  const [open, setOpen] = useState(!!startOpen);

  useEffect(() => { setLiked(post.liked); setLikes(post.likes); setCount(post.comments); }, [post.liked, post.likes, post.comments]);

  async function like() {
    const next = !liked;
    setLiked(next);
    setLikes((n) => n + (next ? 1 : -1));
    try {
      const r = await api.likePost(post.id);
      setLiked(r.liked);
      setLikes(r.likes);
    } catch {
      setLiked(!next);
      setLikes((n) => n + (next ? -1 : 1));
    }
  }

  async function remove() {
    if (!confirm("Delete this post?")) return;
    await api.deletePost(post.id);
    onDeleted();
  }

  return (
    <article className="card post">
      <header>
        <Avatar user={post.user} size={44} />
        <div className="grow">
          <strong>{post.user?.name}</strong>
          <small>{fmtAgo(post.createdAt)} · <span className="expires">{fmtExpires(post.createdAt)}</span></small>
        </div>
        {post.mine && <button className="icon-btn" onClick={remove} aria-label="Delete post"><Icon name="trash" size={18} /></button>}
      </header>
      {post.content && <p className="post-text">{post.content}</p>}
      {post.image && <img className="post-img" src={fileUrl(post.image)} alt="Post" loading="lazy" />}
      <div className="post-actions">
        <button className={`act ${liked ? "liked" : ""}`} onClick={like} aria-pressed={liked}>
          <Icon name="heart" size={19} fill={liked ? "currentColor" : "none"} /> {likes} {likes === 1 ? "like" : "likes"}
        </button>
        <button className="act" onClick={() => setOpen(!open)}>
          <Icon name="comment" size={19} /> {count} {count === 1 ? "comment" : "comments"}
        </button>
      </div>
      {open && <Comments post={post} onCount={setCount} />}
    </article>
  );
}

function NewPost({ onPosted }) {
  const { user } = useAuth();
  const fileRef = useRef();
  const [text, setText] = useState("");
  const [image, setImage] = useState(null);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function pick(e) {
    const f = e.target.files?.[0];
    if (!f) return;
    setImage(f);
    setPreview(URL.createObjectURL(f));
  }
  function clearImage() {
    setImage(null);
    setPreview(null);
    if (fileRef.current) fileRef.current.value = "";
  }

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const fd = new FormData();
      fd.append("content", text);
      if (image) fd.append("image", image);
      await api.createPost(fd);
      setText("");
      clearImage();
      onPosted();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card new-post" onSubmit={submit}>
      <div className="new-post-row">
        <Avatar user={user} size={44} />
        <textarea rows={2} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} placeholder={`What is on your mind, ${user.firstname}?`} />
      </div>
      {preview && (
        <div className="attach-preview flat">
          <img src={preview} alt="Selected" />
          <button type="button" onClick={clearImage} aria-label="Remove photo"><Icon name="x" size={16} /></button>
        </div>
      )}
      {error && <div className="alert">{error}</div>}
      <div className="new-post-foot">
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => fileRef.current.click()}><Icon name="image" size={17} /> Photo</button>
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={pick} />
        <small className="muted grow">Posts disappear after 24 hours.</small>
        <button className="btn btn-primary btn-sm" disabled={busy || (!text.trim() && !image)}>{busy ? "Posting…" : "Post"}</button>
      </div>
    </form>
  );
}

export default function Feed() {
  const [scope, setScope] = useState("all");
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    api.posts(scope).then((d) => { setPosts(d.posts); setLoading(false); }).catch(() => setLoading(false));
  }, [scope]);

  useEffect(() => {
    setLoading(true);
    load();
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, [load]);

  return (
    <div className="page feed-page">
      <div className="pane-head"><h2>Posts</h2></div>
      <NewPost onPosted={load} />
      <div className="segmented">
        <button className={scope === "all" ? "on" : ""} onClick={() => setScope("all")}>Everyone</button>
        <button className={scope === "following" ? "on" : ""} onClick={() => setScope("following")}>Following</button>
      </div>
      {loading && <p className="muted pad">Loading…</p>}
      {!loading && posts.length === 0 && (
        <div className="empty small">
          <div className="empty-icon"><Icon name="feed" size={30} /></div>
          <p>{scope === "following" ? "No posts from people you follow in the last 24 hours." : "No posts in the last 24 hours. Share the first one!"}</p>
        </div>
      )}
      <div className="post-list">
        {posts.map((p) => <PostCard key={p.id} post={p} onDeleted={load} />)}
      </div>
    </div>
  );
}
