import { useCallback, useEffect, useRef, useState } from "react";
import { api, fileUrl } from "../api";
import { useAuth } from "../context";
import Avatar from "../components/Avatar";
import Icon from "../components/Icon";
import ImageViewer from "../components/ImageViewer";
import { badgeText } from "../badge";
import { fmtAgo, fmtExpires } from "../utils";

const PAGE = 10;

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

function PostCard({ post, onDeleted }) {
  const cardRef = useRef();
  useEffect(() => {
    if (post.mine) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting) && document.visibilityState === "visible") {
        observer.disconnect();
        api.viewPost(post.id).then(() => window.dispatchEvent(new Event("gc-counts"))).catch(() => {});
      }
    }, { threshold: 0.1 });
    observer.observe(cardRef.current);
    return () => observer.disconnect();
  }, [post.id, post.mine]);
  const [liked, setLiked] = useState(post.liked);
  const [likes, setLikes] = useState(post.likes);
  const [count, setCount] = useState(post.comments);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState(false);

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
    onDeleted(post.id);
  }

  return (
    <article className="card post" ref={cardRef}>
      <header>
        <Avatar user={post.user} size={44} />
        <div className="grow">
          <strong>{post.user?.name}</strong>
          <small>{fmtAgo(post.createdAt)} · <span className="expires">{fmtExpires(post.createdAt)}</span></small>
        </div>
        {post.mine && <button className="icon-btn" onClick={remove} aria-label="Delete post"><Icon name="trash" size={18} /></button>}
      </header>
      {post.content && <p className="post-text">{post.content}</p>}
      {post.image && (
        <button type="button" className="img-btn" onClick={() => setView(true)} aria-label="Open image">
          <img className="post-img" src={fileUrl(post.image)} alt="Post" loading="lazy" />
        </button>
      )}
      <div className="post-actions">
        <button className={`act ${liked ? "liked" : ""}`} onClick={like} aria-pressed={liked}>
          <Icon name="heart" size={19} fill={liked ? "currentColor" : "none"} /> {likes} {likes === 1 ? "like" : "likes"}
        </button>
        <button className="act" onClick={() => setOpen(!open)}>
          <Icon name="comment" size={19} /> {count} {count === 1 ? "comment" : "comments"}
        </button>
      </div>
      {open && <Comments post={post} onCount={setCount} />}
      {view && (
        <ImageViewer
          images={[{ src: fileUrl(post.image), title: post.user?.name, subtitle: fmtAgo(post.createdAt), caption: post.content }]}
          index={0}
          onIndex={() => {}}
          onClose={() => setView(false)}
        />
      )}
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

function Skeleton() {
  return (
    <div className="card post skeleton" aria-hidden="true">
      <div className="sk-row"><span className="sk sk-avatar" /><div className="grow"><span className="sk sk-line w40" /><span className="sk sk-line w25" /></div></div>
      <span className="sk sk-line w90" />
      <span className="sk sk-line w70" />
      <span className="sk sk-block" />
    </div>
  );
}

export default function Feed() {
  const [scope, setScope] = useState("all");
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [pending, setPending] = useState([]);
  const [showTop, setShowTop] = useState(false);
  const pageRef = useRef();
  const sentinel = useRef();
  const postsRef = useRef(posts);
  postsRef.current = posts;

  const toTop = (smooth = true) => pageRef.current?.scrollTo({ top: 0, behavior: smooth ? "smooth" : "instant" });

  const loadFirst = useCallback(async () => {
    setLoading(true);
    setPending([]);
    try {
      const d = await api.posts(scope, { limit: PAGE });
      setPosts(d.posts);
      setHasMore(d.hasMore);
    } finally {
      setLoading(false);
    }
  }, [scope]);

  useEffect(() => { loadFirst(); toTop(false); }, [loadFirst]);

  // next page: the posts older than the last one on screen
  const loadMore = useCallback(async () => {
    const list = postsRef.current;
    if (!list.length) return;
    setLoadingMore(true);
    const last = list[list.length - 1];
    try {
      const d = await api.posts(scope, { limit: PAGE, beforeTime: last.createdAt, beforeId: last.id });
      setPosts((cur) => {
        const ids = new Set(cur.map((p) => p.id));
        return [...cur, ...d.posts.filter((p) => !ids.has(p.id))];
      });
      setHasMore(d.hasMore);
    } finally {
      setLoadingMore(false);
    }
  }, [scope]);

  // infinite scroll: load more shortly before the bottom is reached
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasMore) return;
    const io = new IntersectionObserver(
      (entries) => { if (entries[0].isIntersecting && !loadingMore) loadMore(); },
      { root: pageRef.current, rootMargin: "500px" }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, loadingMore, loadMore, posts.length]);

  // every 30s: refresh counts, drop expired or deleted posts, collect brand new ones
  useEffect(() => {
    const t = setInterval(async () => {
      try {
        const d = await api.posts(scope, { limit: PAGE });
        const cur = postsRef.current;
        const byId = new Map(d.posts.map((p) => [p.id, p]));
        const oldestFetched = d.hasMore ? new Date(d.posts[d.posts.length - 1].createdAt).getTime() : 0;
        const newest = cur.length ? new Date(cur[0].createdAt).getTime() : 0;
        const fresh = d.posts.filter((p) => {
          if (cur.some((c) => c.id === p.id)) return false;
          const time = new Date(p.createdAt).getTime();
          return time > newest || (time === newest && p.id > cur[0].id);
        });
        setPosts((list) => list
          .filter((p) => new Date(p.createdAt).getTime() + 86400000 > Date.now())
          .filter((p) => byId.has(p.id) || new Date(p.createdAt).getTime() < oldestFetched)
          .map((p) => (byId.has(p.id) ? { ...p, ...byId.get(p.id) } : p)));
        if (fresh.length) {
          if ((pageRef.current?.scrollTop || 0) < 120) setPosts((list) => [...fresh, ...list]);
          else setPending((p) => [...fresh.filter((f) => !p.some((x) => x.id === f.id)), ...p]);
        }
      } catch { /* try again next time */ }
    }, 30000);
    return () => clearInterval(t);
  }, [scope]);

  function showPending() {
    setPosts((cur) => [...pending, ...cur]);
    setPending([]);
    toTop();
  }

  return (
    <div className="page feed-page" ref={pageRef} onScroll={(e) => setShowTop(e.currentTarget.scrollTop > 700)}>
      <div className="pane-head"><h2>Posts</h2></div>
      <NewPost onPosted={() => { loadFirst(); toTop(); }} />
      <div className="segmented">
        <button className={scope === "all" ? "on" : ""} onClick={() => setScope("all")}>Everyone</button>
        <button className={scope === "following" ? "on" : ""} onClick={() => setScope("following")}>Following</button>
      </div>

      {pending.length > 0 && (
        <button className="new-posts-pill" onClick={showPending}><Icon name="up" size={16} /> {badgeText(pending.length)} new {pending.length === 1 ? "post" : "posts"}</button>
      )}

      {loading && posts.length === 0 && <div className="post-list"><Skeleton /><Skeleton /><Skeleton /></div>}
      {!loading && posts.length === 0 && (
        <div className="empty small">
          <div className="empty-icon"><Icon name="feed" size={30} /></div>
          <p>{scope === "following" ? "No posts from people you follow in the last 24 hours." : "No posts in the last 24 hours. Share the first one!"}</p>
        </div>
      )}

      <div className="post-list">
        {posts.map((p) => <PostCard key={p.id} post={p} onDeleted={(id) => setPosts((cur) => cur.filter((x) => x.id !== id))} />)}
      </div>

      {hasMore && <div ref={sentinel} className="sentinel">{loadingMore ? <div className="spinner" /> : null}</div>}
      {!hasMore && posts.length > 0 && <p className="end-note">You are all caught up. Posts disappear after 24 hours.</p>}

      {showTop && (
        <button className="to-top" onClick={() => toTop()} aria-label="Back to top" title="Back to top"><Icon name="up" size={22} /></button>
      )}
    </div>
  );
}
