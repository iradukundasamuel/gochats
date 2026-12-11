require("dotenv").config();
const express = require("express");
const path = require("path");
const fs = require("fs");
const multer = require("multer");
const session = require("express-session");
const bcrypt = require("bcrypt");
const db = require("./database");

const app = express();
const port = process.env.PORT || 5000;
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || "iradukundas814@gmail.com";
const MESSAGE_LIMIT = Number(process.env.MESSAGE_LIMIT) || 500; // messages a user may keep
const GRACE_DAYS = Number(process.env.GRACE_DAYS) || 3;          // days to clean up before auto-delete

/* ---------- uploads ---------- */
const uploadDir = path.join(__dirname, "uploads");
fs.mkdirSync(uploadDir, { recursive: true });

const upload = multer({
    storage: multer.diskStorage({
        destination: uploadDir,
        filename: (req, file, cb) =>
            cb(null, `${Date.now()}-${Math.round(Math.random() * 1e9)}${path.extname(file.originalname).toLowerCase()}`)
    }),
    limits: { fileSize: 8 * 1024 * 1024 },
    fileFilter: (req, file, cb) =>
        file.mimetype.startsWith("image/") ? cb(null, true) : cb(new Error("Only image files are allowed"))
});

const relPath = (file) => (file ? `uploads/${file.filename}` : null);
function removeFile(rel) {
    if (!rel) return;
    const full = path.join(__dirname, rel);
    if (full.startsWith(uploadDir)) fs.unlink(full, () => {});
}

/* ---------- middleware ---------- */
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(session({
    secret: process.env.SESSION_SECRET || "change-me-in-env",
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: "lax", maxAge: 1000 * 60 * 60 * 24 * 14 }
}));
app.use("/uploads", express.static(uploadDir));

const requireAuth = (req, res, next) =>
    req.session.user_id ? next() : res.status(401).json({ message: "Please log in" });

/* ---------- helpers ---------- */
const publicUser = (u) => ({
    id: u.user_id,
    firstname: u.firstname,
    lastname: u.lastname,
    name: `${u.firstname || ""} ${u.lastname || ""}`.trim(),
    email: u.email,
    avatar: u.avatar_path || null,
    about: u.about || ""
});
const meUser = (u) => ({ ...publicUser(u), isAdmin: u.email === ADMIN_EMAIL });

function startSession(req, user) {
    req.session.user_id = user.user_id;
    req.session.email = user.email;
    req.session.names = `${user.firstname} ${user.lastname}`;
}
async function getUser(id) {
    const [rows] = await db.query("SELECT * FROM users WHERE user_id = ?", [id]);
    return rows[0];
}

/* ---------- auth ---------- */
app.post("/api/register", upload.single("avatar"), async (req, res) => {
    const { firstname, lastname = "", email, password } = req.body;
    if (!firstname || !email || !password || password.length < 6) {
        removeFile(relPath(req.file));
        return res.status(400).json({ message: "Fill in all fields (password needs 6+ characters)." });
    }
    const [exists] = await db.query("SELECT user_id FROM users WHERE email = ?", [email]);
    if (exists.length) {
        removeFile(relPath(req.file));
        return res.status(409).json({ message: "That email is already registered." });
    }
    const hash = await bcrypt.hash(password, 10);
    const [result] = await db.query(
        "INSERT INTO users(firstname, lastname, email, password, avatar_path) VALUES(?,?,?,?,?)",
        [firstname, lastname, email, hash, relPath(req.file)]
    );
    const user = await getUser(result.insertId);
    startSession(req, user);
    res.json({ user: meUser(user) });
});

app.post("/api/login", async (req, res) => {
    const { email, password } = req.body;
    const [rows] = await db.query("SELECT * FROM users WHERE email = ?", [email]);
    const user = rows[0];
    if (!user || !(await bcrypt.compare(password || "", user.password))) {
        return res.status(401).json({ message: "Incorrect email or password." });
    }
    startSession(req, user);
    res.json({ user: meUser(user) });
});

app.post("/api/logout", (req, res) => req.session.destroy(() => res.json({ ok: true })));

app.get("/api/me", async (req, res) => {
    if (!req.session.user_id) return res.json({ user: null });
    const user = await getUser(req.session.user_id);
    if (!user) return req.session.destroy(() => res.json({ user: null }));
    res.json({ user: meUser(user) });
});

/* ---------- profile ---------- */
app.put("/api/profile", requireAuth, async (req, res) => {
    const { firstname, lastname = "", about = "" } = req.body;
    if (!firstname || !firstname.trim()) return res.status(400).json({ message: "First name is required." });
    await db.query("UPDATE users SET firstname=?, lastname=?, about=? WHERE user_id=?",
        [firstname.trim(), lastname.trim(), about.slice(0, 140), req.session.user_id]);
    req.session.names = `${firstname.trim()} ${lastname.trim()}`;
    res.json({ user: meUser(await getUser(req.session.user_id)) });
});

app.post("/api/profile/avatar", requireAuth, upload.single("avatar"), async (req, res) => {
    if (!req.file) return res.status(400).json({ message: "Choose an image first." });
    const user = await getUser(req.session.user_id);
    await db.query("UPDATE users SET avatar_path=? WHERE user_id=?", [relPath(req.file), user.user_id]);
    removeFile(user.avatar_path);
    res.json({ user: meUser(await getUser(user.user_id)) });
});

app.delete("/api/profile/avatar", requireAuth, async (req, res) => {
    const user = await getUser(req.session.user_id);
    await db.query("UPDATE users SET avatar_path=NULL WHERE user_id=?", [user.user_id]);
    removeFile(user.avatar_path);
    res.json({ user: meUser(await getUser(user.user_id)) });
});

app.post("/api/settings/email", requireAuth, async (req, res) => {
    const newEmail = (req.body.newEmail || "").trim();
    if (!/^\S+@\S+\.\S+$/.test(newEmail)) return res.status(400).json({ message: "Enter a valid email." });
    const [existing] = await db.query("SELECT user_id FROM users WHERE email = ?", [newEmail]);
    if (existing.length) return res.status(409).json({ message: "That email is already in use." });
    const oldEmail = req.session.email;
    await db.query("UPDATE users SET email = ? WHERE user_id = ?", [newEmail, req.session.user_id]);
    await db.query("UPDATE messages SET receiver_m = ? WHERE receiver_m = ?", [newEmail, oldEmail]);
    req.session.email = newEmail;
    res.json({ user: meUser(await getUser(req.session.user_id)) });
});

app.post("/api/settings/password", requireAuth, async (req, res) => {
    const { currentPass, newPass } = req.body;
    if (!newPass || newPass.length < 6) return res.status(400).json({ message: "New password needs 6+ characters." });
    const user = await getUser(req.session.user_id);
    if (!(await bcrypt.compare(currentPass || "", user.password))) {
        return res.status(400).json({ message: "Current password is incorrect." });
    }
    await db.query("UPDATE users SET password = ? WHERE user_id = ?", [await bcrypt.hash(newPass, 10), user.user_id]);
    res.json({ ok: true });
});

/* ---------- who can see / message whom ---------- */
async function iFollow(meId, otherId) {
    const [r] = await db.query("SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ?", [meId, otherId]);
    return r.length > 0;
}
const BETWEEN = "((sender_id = ? AND receiver_m = ?) OR (sender_id = ? AND receiver_m = ?))";
const between = (req, other) => [other.user_id, req.session.email, req.session.user_id, other.email];

/* ---------- typing events (Server-Sent Events, one server process) ---------- */
const streams = new Map(); // user_id -> Set of open responses
app.get("/api/events", requireAuth, (req, res) => {
    const id = req.session.user_id;
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", "X-Accel-Buffering": "no" });
    res.write(": connected\n\n");
    if (!streams.has(id)) streams.set(id, new Set());
    streams.get(id).add(res);
    const ping = setInterval(() => res.write(": ping\n\n"), 25000);
    req.on("close", () => {
        clearInterval(ping);
        streams.get(id)?.delete(res);
        if (!streams.get(id)?.size) streams.delete(id);
    });
});
app.post("/api/chats/:id/typing", requireAuth, async (req, res) => {
    const target = Number(req.params.id);
    if (await iFollow(req.session.user_id, target)) {
        streams.get(target)?.forEach((s) => s.write(`event: typing\ndata: ${JSON.stringify({ from: req.session.user_id })}\n\n`));
    }
    res.json({ ok: true });
});

/* ---------- contacts + chats ---------- */
app.get("/api/users", requireAuth, async (req, res) => {
    const search = (req.query.search || "").trim();
    const me = req.session;
    // only people I follow or already have a conversation with
    const like = `%${search}%`;
    const [users] = await db.query(
        `SELECT * FROM users WHERE user_id != ?
           AND (user_id IN (SELECT following_id FROM follows WHERE follower_id = ?)
             OR user_id IN (SELECT sender_id FROM messages WHERE receiver_m = ?)
             OR email IN (SELECT receiver_m FROM messages WHERE sender_id = ?))
           AND CONCAT_WS(' ', firstname, lastname) LIKE ?
         ORDER BY firstname`,
        [me.user_id, me.user_id, me.email, me.user_id, like]);

    const [recent] = await db.query(
        "SELECT sender_id, receiver_m, message, image_path, created_at FROM messages WHERE sender_id = ? OR receiver_m = ? ORDER BY created_at DESC LIMIT 1000",
        [me.user_id, me.email]);
    const byId = new Map(users.map((u) => [u.user_id, u]));
    const byEmail = new Map(users.map((u) => [u.email, u]));
    const last = new Map();
    for (const m of recent) {
        const other = m.sender_id === me.user_id ? byEmail.get(m.receiver_m) : byId.get(m.sender_id);
        if (other && !last.has(other.user_id)) {
            last.set(other.user_id, {
                text: m.message || (m.image_path ? "📷 Photo" : ""),
                at: m.created_at,
                mine: m.sender_id === me.user_id
            });
        }
    }
    const list = users.map((u) => ({ ...publicUser(u), last: last.get(u.user_id) || null }));
    list.sort((a, b) => {
        if (a.last && b.last) return new Date(b.last.at) - new Date(a.last.at);
        if (a.last) return -1;
        if (b.last) return 1;
        return a.name.localeCompare(b.name);
    });
    res.json({ users: list });
});

app.get("/api/chats/:id", requireAuth, async (req, res) => {
    const other = await getUser(req.params.id);
    if (!other) return res.status(404).json({ message: "User not found" });
    const [rows] = await db.query(
        `SELECT m.mess_id AS id, m.message, m.sender_id, m.created_at, m.image_path AS image, m.reply_to,
                r.message AS reply_text, r.sender_id AS reply_sender, r.image_path AS reply_image
         FROM (SELECT * FROM messages WHERE ${BETWEEN}) m
         LEFT JOIN messages r ON r.mess_id = m.reply_to
         ORDER BY m.created_at ASC, m.mess_id ASC`, between(req, other));
    const canSend = await iFollow(req.session.user_id, other.user_id);
    if (!canSend && !rows.length) return res.status(403).json({ message: "Follow this person first." });
    res.json({ user: publicUser(other), messages: rows, canSend });
});

app.post("/api/chats/:id", requireAuth, upload.single("image"), async (req, res) => {
    const other = await getUser(req.params.id);
    if (!other) return res.status(404).json({ message: "User not found" });
    if (!(await iFollow(req.session.user_id, other.user_id))) {
        removeFile(relPath(req.file));
        return res.status(403).json({ message: "Follow this person to send a message." });
    }
    const message = (req.body.message || "").trim();
    if (!message && !req.file) return res.status(400).json({ message: "Write a message or add a photo." });
    let replyTo = Number(req.body.reply_to) || null;
    if (replyTo) { // a reply must point at a message in this same conversation
        const [r] = await db.query(`SELECT 1 FROM messages WHERE mess_id = ? AND ${BETWEEN}`, [replyTo, ...between(req, other)]);
        if (!r.length) replyTo = null;
    }
    await db.query("INSERT INTO messages(receiver_m, message, sender_id, image_path, reply_to) VALUES(?,?,?,?,?)",
        [other.email, message, req.session.user_id, relPath(req.file), replyTo]);
    res.json({ ok: true });
});

app.put("/api/messages/:id", requireAuth, async (req, res) => {
    const [rows] = await db.query("SELECT sender_id FROM messages WHERE mess_id = ?", [req.params.id]);
    if (!rows.length || rows[0].sender_id !== req.session.user_id) return res.status(403).json({ message: "Not allowed" });
    await db.query("UPDATE messages SET message = ? WHERE mess_id = ?", [req.body.message || "", req.params.id]);
    res.json({ ok: true });
});

app.delete("/api/messages/:id", requireAuth, async (req, res) => {
    const [rows] = await db.query("SELECT sender_id, image_path FROM messages WHERE mess_id = ?", [req.params.id]);
    if (!rows.length || rows[0].sender_id !== req.session.user_id) return res.status(403).json({ message: "Not allowed" });
    await db.query("DELETE FROM messages WHERE mess_id = ?", [req.params.id]);
    removeFile(rows[0].image_path);
    res.json({ ok: true });
});

/* ---------- status (WhatsApp-style 24h posts) ---------- */
const ACTIVE = "s.created_at > (NOW() - INTERVAL 24 HOUR)";

app.get("/api/statuses", requireAuth, async (req, res) => {
    const meId = req.session.user_id;
    const [rows] = await db.query(
        `SELECT s.status_id AS id, s.user_id, s.type, s.content_path AS image, s.caption, s.bg, s.created_at,
            (SELECT COUNT(*) FROM status_views v WHERE v.status_id = s.status_id) AS views,
            EXISTS(SELECT 1 FROM status_views v WHERE v.status_id = s.status_id AND v.viewer_id = ?) AS viewed
         FROM statuses s WHERE ${ACTIVE} AND (s.user_id = ? OR s.user_id IN (SELECT following_id FROM follows WHERE follower_id = ?))
         ORDER BY s.created_at ASC`, [meId, meId, meId]);

    const ids = [...new Set(rows.map((r) => r.user_id))];
    const users = new Map();
    if (ids.length) {
        const [u] = await db.query("SELECT * FROM users WHERE user_id IN (?)", [ids]);
        u.forEach((x) => users.set(x.user_id, publicUser(x)));
    }

    const mine = [];
    const groups = new Map();
    for (const r of rows) {
        const item = { id: r.id, type: r.type, image: r.image, caption: r.caption, bg: r.bg, createdAt: r.created_at };
        if (r.user_id === meId) {
            mine.push({ ...item, views: Number(r.views) });
        } else {
            if (!groups.has(r.user_id)) groups.set(r.user_id, { user: users.get(r.user_id), items: [] });
            groups.get(r.user_id).items.push({ ...item, viewed: !!r.viewed });
        }
    }
    const others = [...groups.values()].map((g) => ({
        ...g,
        allViewed: g.items.every((i) => i.viewed),
        latest: g.items[g.items.length - 1].createdAt
    }));
    others.sort((a, b) => (a.allViewed - b.allViewed) || (new Date(b.latest) - new Date(a.latest)));
    res.json({ mine, others });
});

app.post("/api/statuses", requireAuth, upload.single("image"), async (req, res) => {
    const caption = (req.body.caption || "").trim().slice(0, 500);
    const bg = (req.body.bg || "").slice(0, 120) || null;
    if (!req.file && !caption) return res.status(400).json({ message: "Add a photo or some text." });
    await db.query("INSERT INTO statuses(user_id, type, content_path, caption, bg) VALUES(?,?,?,?,?)",
        [req.session.user_id, req.file ? "image" : "text", relPath(req.file), caption || null, req.file ? null : bg]);
    res.json({ ok: true });
});

app.post("/api/statuses/:id/view", requireAuth, async (req, res) => {
    const [rows] = await db.query("SELECT user_id FROM statuses WHERE status_id = ?", [req.params.id]);
    if (rows.length && rows[0].user_id !== req.session.user_id) {
        await db.query("INSERT IGNORE INTO status_views(status_id, viewer_id) VALUES(?,?)", [req.params.id, req.session.user_id]);
    }
    res.json({ ok: true });
});

app.get("/api/statuses/:id/viewers", requireAuth, async (req, res) => {
    const [rows] = await db.query("SELECT user_id FROM statuses WHERE status_id = ?", [req.params.id]);
    if (!rows.length || rows[0].user_id !== req.session.user_id) return res.status(403).json({ message: "Not allowed" });
    const [viewers] = await db.query(
        "SELECT u.*, v.viewed_at FROM status_views v JOIN users u ON u.user_id = v.viewer_id WHERE v.status_id = ? ORDER BY v.viewed_at DESC",
        [req.params.id]);
    res.json({ viewers: viewers.map((u) => ({ ...publicUser(u), viewedAt: u.viewed_at })) });
});

app.delete("/api/statuses/:id", requireAuth, async (req, res) => {
    const [rows] = await db.query("SELECT user_id, content_path FROM statuses WHERE status_id = ?", [req.params.id]);
    if (!rows.length || rows[0].user_id !== req.session.user_id) return res.status(403).json({ message: "Not allowed" });
    await db.query("DELETE FROM status_views WHERE status_id = ?", [req.params.id]);
    await db.query("DELETE FROM statuses WHERE status_id = ?", [req.params.id]);
    removeFile(rows[0].content_path);
    res.json({ ok: true });
});

async function purgeExpiredStatuses() {
    try {
        const [old] = await db.query("SELECT status_id, content_path FROM statuses WHERE created_at <= (NOW() - INTERVAL 24 HOUR)");
        if (!old.length) return;
        const ids = old.map((o) => o.status_id);
        await db.query("DELETE FROM status_views WHERE status_id IN (?)", [ids]);
        await db.query("DELETE FROM statuses WHERE status_id IN (?)", [ids]);
        old.forEach((o) => removeFile(o.content_path));
    } catch (e) {
        console.error("Status cleanup failed:", e.message);
    }
}

/* ---------- helpers for lists ---------- */
async function usersById(ids) {
    const map = new Map();
    const unique = [...new Set(ids)];
    if (!unique.length) return map;
    const [rows] = await db.query("SELECT * FROM users WHERE user_id IN (?)", [unique]);
    rows.forEach((u) => map.set(u.user_id, publicUser(u)));
    return map;
}

/* ---------- posts (visible for 24 hours, then deleted) ---------- */
app.get("/api/posts", requireAuth, async (req, res) => {
    const meId = req.session.user_id;
    const params = [meId];
    let where = "p.created_at > (NOW() - INTERVAL 24 HOUR)";
    where += " AND (p.user_id = ? OR p.user_id IN (SELECT following_id FROM follows WHERE follower_id = ?))";
    params.push(meId, meId);
    const [rows] = await db.query(
        `SELECT p.post_id AS id, p.user_id, p.content, p.image_path AS image, p.created_at,
            (SELECT COUNT(*) FROM post_likes l WHERE l.post_id = p.post_id) AS likes,
            (SELECT COUNT(*) FROM post_comments c WHERE c.post_id = p.post_id) AS comments,
            EXISTS(SELECT 1 FROM post_likes l WHERE l.post_id = p.post_id AND l.user_id = ?) AS liked
         FROM posts p WHERE ${where} ORDER BY p.created_at DESC LIMIT 100`, params);
    const users = await usersById(rows.map((r) => r.user_id));
    res.json({
        posts: rows.map((r) => ({
            id: r.id, user: users.get(r.user_id), content: r.content, image: r.image, createdAt: r.created_at,
            likes: Number(r.likes), comments: Number(r.comments), liked: !!r.liked, mine: r.user_id === meId
        }))
    });
});

app.post("/api/posts", requireAuth, upload.single("image"), async (req, res) => {
    const content = (req.body.content || "").trim().slice(0, 1000);
    if (!content && !req.file) return res.status(400).json({ message: "Write something or add a photo." });
    await db.query("INSERT INTO posts(user_id, content, image_path) VALUES(?,?,?)",
        [req.session.user_id, content || null, relPath(req.file)]);
    res.json({ ok: true });
});

async function removePost(id) {
    const [rows] = await db.query("SELECT image_path FROM posts WHERE post_id = ?", [id]);
    await db.query("DELETE FROM post_likes WHERE post_id = ?", [id]);
    await db.query("DELETE FROM post_comments WHERE post_id = ?", [id]);
    await db.query("DELETE FROM posts WHERE post_id = ?", [id]);
    if (rows[0]) removeFile(rows[0].image_path);
}

app.delete("/api/posts/:id", requireAuth, async (req, res) => {
    const [rows] = await db.query("SELECT user_id FROM posts WHERE post_id = ?", [req.params.id]);
    if (!rows.length || rows[0].user_id !== req.session.user_id) return res.status(403).json({ message: "Not allowed" });
    await removePost(req.params.id);
    res.json({ ok: true });
});

async function activePost(id) {
    const [rows] = await db.query("SELECT post_id FROM posts WHERE post_id = ? AND created_at > (NOW() - INTERVAL 24 HOUR)", [id]);
    return rows.length > 0;
}

app.post("/api/posts/:id/like", requireAuth, async (req, res) => {
    const id = req.params.id;
    const meId = req.session.user_id;
    if (!(await activePost(id))) return res.status(404).json({ message: "This post is no longer available." });
    const [existing] = await db.query("SELECT 1 FROM post_likes WHERE post_id = ? AND user_id = ?", [id, meId]);
    if (existing.length) await db.query("DELETE FROM post_likes WHERE post_id = ? AND user_id = ?", [id, meId]);
    else await db.query("INSERT IGNORE INTO post_likes(post_id, user_id) VALUES(?,?)", [id, meId]);
    const [c] = await db.query("SELECT COUNT(*) AS n FROM post_likes WHERE post_id = ?", [id]);
    res.json({ liked: !existing.length, likes: Number(c[0].n) });
});

app.get("/api/posts/:id/comments", requireAuth, async (req, res) => {
    const [rows] = await db.query(
        "SELECT comment_id AS id, user_id, content, created_at FROM post_comments WHERE post_id = ? ORDER BY created_at ASC, comment_id ASC LIMIT 200",
        [req.params.id]);
    const users = await usersById(rows.map((r) => r.user_id));
    res.json({
        comments: rows.map((r) => ({ id: r.id, user: users.get(r.user_id), content: r.content, createdAt: r.created_at, mine: r.user_id === req.session.user_id }))
    });
});

app.post("/api/posts/:id/comments", requireAuth, async (req, res) => {
    const content = (req.body.content || "").trim().slice(0, 500);
    if (!content) return res.status(400).json({ message: "Write a comment first." });
    if (!(await activePost(req.params.id))) return res.status(404).json({ message: "This post is no longer available." });
    await db.query("INSERT INTO post_comments(post_id, user_id, content) VALUES(?,?,?)", [req.params.id, req.session.user_id, content]);
    res.json({ ok: true });
});

app.delete("/api/comments/:id", requireAuth, async (req, res) => {
    const [rows] = await db.query(
        "SELECT c.user_id, p.user_id AS owner FROM post_comments c JOIN posts p ON p.post_id = c.post_id WHERE c.comment_id = ?",
        [req.params.id]);
    const meId = req.session.user_id;
    if (!rows.length || (rows[0].user_id !== meId && rows[0].owner !== meId)) return res.status(403).json({ message: "Not allowed" });
    await db.query("DELETE FROM post_comments WHERE comment_id = ?", [req.params.id]);
    res.json({ ok: true });
});

async function purgeExpiredPosts() {
    const [old] = await db.query("SELECT post_id FROM posts WHERE created_at <= (NOW() - INTERVAL 24 HOUR)");
    for (const p of old) await removePost(p.post_id);
}

/* ---------- follow / follow back ---------- */
app.get("/api/people", requireAuth, async (req, res) => {
    const meId = req.session.user_id;
    const search = (req.query.search || "").trim();
    const tab = req.query.tab || "discover";

    const [mineRows] = await db.query("SELECT following_id AS id FROM follows WHERE follower_id = ?", [meId]);
    const [followerRows] = await db.query("SELECT follower_id AS id FROM follows WHERE following_id = ?", [meId]);
    const following = new Set(mineRows.map((r) => r.id));
    const followsMe = new Set(followerRows.map((r) => r.id));

    let users = [];
    const like = `%${search}%`;
    if (tab === "discover") {
        if (search.length >= 2) { // by name, or the exact email address
            [users] = await db.query(
                "SELECT * FROM users WHERE user_id != ? AND (CONCAT_WS(' ', firstname, lastname) LIKE ? OR email = ?) ORDER BY firstname LIMIT 20",
                [meId, like, search]);
        }
    } else {
        const ids = [...(tab === "followers" ? followsMe : following)];
        if (ids.length) {
            [users] = await db.query("SELECT * FROM users WHERE user_id IN (?) AND CONCAT_WS(' ', firstname, lastname) LIKE ?", [ids, like]);
        }
    }

    const counts = new Map();
    if (users.length) {
        const [c] = await db.query("SELECT following_id AS id, COUNT(*) AS n FROM follows WHERE following_id IN (?) GROUP BY following_id",
            [users.map((u) => u.user_id)]);
        c.forEach((r) => counts.set(r.id, Number(r.n)));
    }

    let list = users.map((u) => ({
        ...publicUser(u), email: undefined, iFollow: following.has(u.user_id), followsMe: followsMe.has(u.user_id), followers: counts.get(u.user_id) || 0
    }));
    list.sort((a, b) => (Number(b.followsMe && !b.iFollow) - Number(a.followsMe && !a.iFollow)) || a.name.localeCompare(b.name));

    res.json({ people: list, stats: { followers: followsMe.size, following: following.size } });
});

app.post("/api/follow/:id", requireAuth, async (req, res) => {
    const target = Number(req.params.id);
    if (target === req.session.user_id) return res.status(400).json({ message: "You cannot follow yourself." });
    if (!(await getUser(target))) return res.status(404).json({ message: "User not found" });
    await db.query("INSERT IGNORE INTO follows(follower_id, following_id) VALUES(?,?)", [req.session.user_id, target]);
    res.json({ ok: true });
});

app.delete("/api/follow/:id", requireAuth, async (req, res) => {
    await db.query("DELETE FROM follows WHERE follower_id = ? AND following_id = ?", [req.session.user_id, req.params.id]);
    res.json({ ok: true });
});

/* ---------- message limit: warn first, then delete oldest automatically ---------- */
async function deleteOldestMessages(userId, n) {
    n = Math.floor(Number(n));
    if (!(n > 0)) return 0;
    const [rows] = await db.query(
        "SELECT mess_id, image_path FROM messages WHERE sender_id = ? ORDER BY created_at ASC, mess_id ASC LIMIT ?", [userId, n]);
    if (!rows.length) return 0;
    await db.query("DELETE FROM messages WHERE mess_id IN (?)", [rows.map((r) => r.mess_id)]);
    rows.forEach((r) => removeFile(r.image_path));
    return rows.length;
}

// Checks one user: clears the warning if they are under the limit, creates a warning if over,
// and deletes the oldest messages if the warning deadline has passed.
async function refreshQuota(userId) {
    const [c] = await db.query("SELECT COUNT(*) AS n FROM messages WHERE sender_id = ?", [userId]);
    let count = Number(c[0].n);
    const [found] = await db.query("SELECT user_id, deadline, (deadline <= NOW()) AS expired FROM message_warnings WHERE user_id = ?", [userId]);
    let warning = found[0] || null;

    if (count <= MESSAGE_LIMIT) {
        if (warning) await db.query("DELETE FROM message_warnings WHERE user_id = ?", [userId]);
        return { count, warning: null };
    }
    if (!warning) {
        await db.query("INSERT INTO message_warnings(user_id, deadline) VALUES(?, NOW() + INTERVAL ? DAY)", [userId, GRACE_DAYS]);
        const [again] = await db.query("SELECT user_id, deadline, 0 AS expired FROM message_warnings WHERE user_id = ?", [userId]);
        return { count, warning: again[0] };
    }
    if (warning.expired) {
        const removed = await deleteOldestMessages(userId, count - MESSAGE_LIMIT);
        await db.query("DELETE FROM message_warnings WHERE user_id = ?", [userId]);
        await db.query("INSERT INTO notices(user_id, text) VALUES(?,?)", [userId,
            `You were over the limit of ${MESSAGE_LIMIT} messages and did not clean up in time, so GoChat deleted your ${removed} oldest messages.`]);
        return { count: count - removed, warning: null };
    }
    return { count, warning };
}

async function quotaFor(userId) {
    const r = await refreshQuota(userId);
    return {
        count: r.count, limit: MESSAGE_LIMIT, over: Math.max(0, r.count - MESSAGE_LIMIT),
        deadline: r.warning ? r.warning.deadline : null, graceDays: GRACE_DAYS
    };
}

app.get("/api/quota", requireAuth, async (req, res) => res.json(await quotaFor(req.session.user_id)));

app.post("/api/quota/delete-oldest", requireAuth, async (req, res) => {
    const n = Math.min(Math.floor(Number(req.body.count)) || 0, 100000);
    if (n < 1) return res.status(400).json({ message: "Enter how many messages to delete." });
    await deleteOldestMessages(req.session.user_id, n);
    res.json(await quotaFor(req.session.user_id));
});

app.get("/api/quota/conversations", requireAuth, async (req, res) => {
    const [rows] = await db.query(
        "SELECT receiver_m, COUNT(*) AS n FROM messages WHERE sender_id = ? GROUP BY receiver_m ORDER BY n DESC", [req.session.user_id]);
    const byEmail = new Map();
    if (rows.length) {
        const [u] = await db.query("SELECT * FROM users WHERE email IN (?)", [rows.map((r) => r.receiver_m)]);
        u.forEach((x) => byEmail.set(x.email, publicUser(x)));
    }
    res.json({ conversations: rows.map((r) => ({ user: byEmail.get(r.receiver_m) || null, email: r.receiver_m, count: Number(r.n) })) });
});

app.delete("/api/quota/conversations/:userId", requireAuth, async (req, res) => {
    const other = await getUser(req.params.userId);
    if (!other) return res.status(404).json({ message: "User not found" });
    const [rows] = await db.query("SELECT mess_id, image_path FROM messages WHERE sender_id = ? AND receiver_m = ?", [req.session.user_id, other.email]);
    if (rows.length) {
        await db.query("DELETE FROM messages WHERE mess_id IN (?)", [rows.map((r) => r.mess_id)]);
        rows.forEach((r) => removeFile(r.image_path));
    }
    res.json(await quotaFor(req.session.user_id));
});

app.get("/api/notices", requireAuth, async (req, res) => {
    const [rows] = await db.query(
        "SELECT notice_id AS id, text, created_at FROM notices WHERE user_id = ? AND is_read = 0 ORDER BY created_at DESC LIMIT 10", [req.session.user_id]);
    res.json({ notices: rows });
});

app.post("/api/notices/read", requireAuth, async (req, res) => {
    await db.query("UPDATE notices SET is_read = 1 WHERE user_id = ?", [req.session.user_id]);
    res.json({ ok: true });
});

async function enforceMessageLimits() {
    const [over] = await db.query("SELECT sender_id FROM messages WHERE sender_id IS NOT NULL GROUP BY sender_id HAVING COUNT(*) > ?", [MESSAGE_LIMIT]);
    const [warned] = await db.query("SELECT user_id FROM message_warnings");
    const ids = new Set([...over.map((r) => r.sender_id), ...warned.map((r) => r.user_id)]);
    for (const id of ids) await refreshQuota(id);
}

async function housekeeping() {
    for (const job of [purgeExpiredStatuses, purgeExpiredPosts, enforceMessageLimits]) {
        try { await job(); } catch (e) { console.error(`${job.name} failed:`, e.message); }
    }
}

/* ---------- admin ---------- */
app.get("/api/admin/tables", requireAuth, async (req, res) => {
    if (req.session.email !== ADMIN_EMAIL) return res.status(403).json({ message: "Access denied" });
    const [users] = await db.query("SELECT user_id, firstname, lastname, email, avatar_path, about FROM users");
    const [messages] = await db.query("SELECT * FROM messages ORDER BY created_at DESC LIMIT 500");
    const [statuses] = await db.query("SELECT * FROM statuses ORDER BY created_at DESC LIMIT 200");
    const [posts] = await db.query("SELECT * FROM posts ORDER BY created_at DESC LIMIT 200");
    const [follows] = await db.query("SELECT * FROM follows ORDER BY created_at DESC LIMIT 500");
    const [warnings] = await db.query("SELECT * FROM message_warnings");
    res.json({ users, messages, statuses, posts, follows, warnings });
});

/* ---------- React app ---------- */
const dist = path.join(__dirname, "client", "dist");
if (fs.existsSync(dist)) {
    app.use(express.static(dist, {
        setHeaders: (res, file) => {
            if (file.endsWith("sw.js")) res.setHeader("Cache-Control", "no-cache");
            if (file.endsWith(".webmanifest")) res.setHeader("Content-Type", "application/manifest+json");
        }
    }));
    app.get(/^\/(?!api|uploads).*/, (req, res) => res.sendFile(path.join(dist, "index.html")));
}

/* ---------- errors ---------- */
app.use((err, req, res, next) => {
    console.error(err.message);
    res.status(err.code === "LIMIT_FILE_SIZE" ? 413 : 500).json({
        message: err.code === "LIMIT_FILE_SIZE" ? "Image is too large (max 8 MB)." : err.message
    });
});

(async () => {
    try {
        await db.ensureSchema();
        housekeeping();
        setInterval(housekeeping, 60 * 60 * 1000);
        app.listen(port, () => console.log(`server is running on port ${port}`));
    } catch (error) {
        console.error("Startup failed", error.message);
    }
})();
