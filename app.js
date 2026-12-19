require("dotenv").config();
const express = require("express");
const path = require("path");
const fs = require("fs");
const multer = require("multer");
const session = require("express-session");
const bcrypt = require("bcrypt");
const crypto = require("crypto");
const db = require("./database");
const captcha = require("./captcha");
const seo = require("./seo");
const makeActivity = require("./activity");
const makePush = require("./push");

const app = express();
app.set("trust proxy", 1); // behind Render's proxy: req.ip is the visitor's address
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
// Keep people's photos out of search results.
app.use("/uploads", express.static(uploadDir, { setHeaders: (res) => res.setHeader("X-Robots-Tag", "noindex") }));

const requireAuth = (req, res, next) =>
    req.session.user_id ? next() : res.status(401).json({ message: "Please log in" });

/* ---------- helpers ---------- */
// Other people only see a name, photo and about line. Email and phone stay private.
const publicUser = (u) => ({
    id: u.user_id,
    firstname: u.firstname,
    lastname: u.lastname,
    name: `${u.firstname || ""} ${u.lastname || ""}`.trim(),
    avatar: u.avatar_path || null,
    about: u.about || ""
});
const isAdminEmail = (e) => !!e && e.toLowerCase() === ADMIN_EMAIL.toLowerCase();
const meUser = (u) => ({ ...publicUser(u), email: u.email || "", phone: u.phone || "", isAdmin: isAdminEmail(u.email) });
const contactOf = (u) => u.email || u.phone || "";

function startSession(req, user) {
    req.session.user_id = user.user_id;
    req.session.email = user.email || null;
    req.session.names = `${user.firstname} ${user.lastname}`;
}
async function getUser(id) {
    const [rows] = await db.query("SELECT * FROM users WHERE user_id = ?", [id]);
    return rows[0];
}

/* ----- email / phone ----- */
const EMAIL_RE = /^\S+@\S+\.\S+$/;
function normalizePhone(v) {
    let p = String(v || "").replace(/[\s\-().]/g, "");
    if (p.startsWith("00")) p = "+" + p.slice(2);
    return /^\+[1-9][0-9]{7,14}$/.test(p) ? p : null;
}
// Returns { type: "email" | "phone", value } or null when it is neither
function parseContact(v) {
    v = String(v || "").trim();
    if (v.includes("@")) return EMAIL_RE.test(v) ? { type: "email", value: v.toLowerCase() } : null;
    const p = normalizePhone(v);
    return p ? { type: "phone", value: p } : null;
}
async function findByContact(c) {
    const [rows] = await db.query(`SELECT * FROM users WHERE ${c.type === "email" ? "email" : "phone"} = ?`, [c.value]);
    return rows[0];
}

/* ----- live events (typing, new messages) over Server-Sent Events ----- */
const streams = new Map(); // user id -> set of open responses
function pushEvent(userId, data) {
    const set = streams.get(Number(userId));
    if (!set) return;
    const line = `data: ${JSON.stringify(data)}\n\n`;
    for (const res of set) res.write(line);
}
// Same, for everyone who is online except one person (used for new posts and statuses)
function broadcast(data, exceptId) {
    const line = `data: ${JSON.stringify(data)}\n\n`;
    for (const [id, set] of streams) {
        if (id === Number(exceptId)) continue;
        for (const res of set) res.write(line);
    }
}

// Alerts: follow, follow back, like, comment, status view. New ones are pushed live over the stream.
const webPush = makePush(db, require("web-push"));
const activity = makeActivity(db, pushEvent, webPush);

/* ---------- "I am not a robot" check on signup ---------- */
// Option 1 (recommended): Cloudflare Turnstile. Set TURNSTILE_SITE_KEY and TURNSTILE_SECRET.
// Option 2 (default, no account needed): a picture with 6 digits made by this server.
const TURNSTILE_SITE_KEY = process.env.TURNSTILE_SITE_KEY || "";
const TURNSTILE_SECRET = process.env.TURNSTILE_SECRET || "";
const TURNSTILE_URL = process.env.TURNSTILE_VERIFY_URL || "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const useTurnstile = !!(TURNSTILE_SITE_KEY && TURNSTILE_SECRET);

// very small rate limiter (per visitor address, kept in memory)
const hits = new Map();
function tooMany(key, max, windowMs) {
    const now = Date.now();
    const list = (hits.get(key) || []).filter((t) => now - t < windowMs);
    list.push(now);
    hits.set(key, list);
    if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < windowMs)) hits.delete(k);
    return list.length > max;
}

app.get("/api/captcha/config", (req, res) =>
    res.json(useTurnstile ? { provider: "turnstile", siteKey: TURNSTILE_SITE_KEY } : { provider: "builtin" }));

app.get("/api/captcha", (req, res) => {
    if (useTurnstile) return res.status(404).json({ message: "Not used" });
    if (tooMany(`pic:${req.ip}`, 60, 10 * 60 * 1000)) return res.status(429).json({ message: "Too many requests. Try again in a few minutes." });
    const { token, image } = captcha.issue();
    res.set("Cache-Control", "no-store");
    res.json({ token, image });
});

async function verifyHuman(req) {
    if (req.body.website) return false; // hidden field that only robots fill in
    if (useTurnstile) {
        const response = req.body.cfToken;
        if (!response) return false;
        const params = new URLSearchParams({ secret: TURNSTILE_SECRET, response });
        if (req.ip) params.set("remoteip", req.ip);
        try {
            const r = await fetch(TURNSTILE_URL, { method: "POST", body: params });
            return !!(await r.json()).success;
        } catch (e) {
            console.error("Human check service failed:", e.message);
            return false;
        }
    }
    return captcha.checkPictureCode(req.body.captchaToken, req.body.captchaAnswer);
}

/* ---------- auth ---------- */
async function activate(userId) {
    await db.query("UPDATE users SET verified = 1 WHERE user_id = ?", [userId]);
    await db.query("DELETE FROM verification_codes WHERE user_id = ?", [userId]);
    return getUser(userId);
}

app.post("/api/register/start", upload.single("avatar"), async (req, res) => {
    const { firstname, lastname = "", contact, password } = req.body;
    const fail = (status, message) => { removeFile(relPath(req.file)); return res.status(status).json({ message }); };
    if (tooMany(`signup:${req.ip}`, 20, 60 * 60 * 1000)) return fail(429, "Too many sign-up attempts from this connection. Please try again later.");
    if (!(await verifyHuman(req))) {
        removeFile(relPath(req.file));
        return res.status(400).json({ message: "The human check failed. Please try again.", captchaFailed: true });
    }
    const c = parseContact(contact);
    if (!firstname || !firstname.trim()) return fail(400, "Enter your first name.");
    if (!c) return fail(400, "Enter a valid email, or a phone number with country code like +250788123456.");
    if (!password || password.length < 6) return fail(400, "Password needs 6+ characters.");

    const hash = await bcrypt.hash(password, 10);
    const existing = await findByContact(c);
    let user;
    if (existing) {
        if (existing.verified) return fail(409, c.type === "email" ? "That email is already registered." : "That phone number is already registered.");
        // An earlier signup was never verified: let this person start over
        await db.query("UPDATE users SET firstname = ?, lastname = ?, password = ?, avatar_path = ? WHERE user_id = ?",
            [firstname.trim(), lastname.trim(), hash, req.file ? relPath(req.file) : existing.avatar_path, existing.user_id]);
        if (req.file) removeFile(existing.avatar_path);
        user = await getUser(existing.user_id);
    } else {
        const [result] = await db.query(
            "INSERT INTO users(firstname, lastname, email, phone, password, avatar_path, verified) VALUES(?,?,?,?,?,?,?)",
            [firstname.trim(), lastname.trim(), c.type === "email" ? c.value : null, c.type === "phone" ? c.value : null, hash, relPath(req.file), 0]);
        user = await getUser(result.insertId);
    }
    // No code needed: activate and log in right away
    const fresh = await activate(user.user_id);
    startSession(req, fresh);
    res.json({ user: meUser(fresh) });
});

app.post("/api/login", async (req, res) => {
    const c = parseContact(req.body.identifier ?? req.body.email);
    const user = c ? await findByContact(c) : null;
    if (!user || !(await bcrypt.compare(req.body.password || "", user.password))) {
        return res.status(401).json({ message: "Incorrect email, phone or password." });
    }
    // Accounts left unverified from before are activated on login
    if (!user.verified) await activate(user.user_id);
    startSession(req, user);
    res.json({ user: meUser(user) });
});

app.post("/api/logout", (req, res) => req.session.destroy(() => res.json({ ok: true })));

app.get("/api/me", async (req, res) => {
    if (!req.session.user_id) return res.json({ user: null });
    const user = await getUser(req.session.user_id);
    if (!user || !user.verified) return req.session.destroy(() => res.json({ user: null }));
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
    await db.query("UPDATE users SET email = ? WHERE user_id = ?", [newEmail.toLowerCase(), req.session.user_id]);
    req.session.email = newEmail.toLowerCase();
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

/* ---------- live events ---------- */
app.get("/api/stream", requireAuth, (req, res) => {
    res.set({
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no"
    });
    res.flushHeaders();
    res.write("retry: 3000\n\n");
    const id = req.session.user_id;
    if (!streams.has(id)) streams.set(id, new Set());
    streams.get(id).add(res);
    const beat = setInterval(() => res.write(": ping\n\n"), 25000);
    req.on("close", () => {
        clearInterval(beat);
        const set = streams.get(id);
        if (set) { set.delete(res); if (!set.size) streams.delete(id); }
    });
});

// "Someone is typing" signal: sent while a person types in the message box
app.post("/api/chats/:id/typing", requireAuth, (req, res) => {
    pushEvent(req.params.id, { type: "typing", from: req.session.user_id });
    res.json({ ok: true });
});

/* ---------- number badges: unread messages, new posts, new statuses ---------- */
app.get("/api/badges", requireAuth, async (req, res) => {
    const meId = req.session.user_id;
    // first time ever: start counting new posts from now
    await db.query("INSERT IGNORE INTO user_seen (user_id, posts_seen_at) VALUES (?, NOW())", [meId]);
    const [chats] = await db.query("SELECT COUNT(*) AS n FROM messages WHERE receiver_id = ? AND read_at IS NULL", [meId]);
    const [posts] = await db.query(
        `SELECT COUNT(*) AS n FROM posts p
         WHERE p.user_id != ? AND p.created_at > (NOW() - INTERVAL 24 HOUR)
           AND p.created_at > (SELECT posts_seen_at FROM user_seen WHERE user_id = ?)`, [meId, meId]);
    const [status] = await db.query(
        `SELECT COUNT(*) AS n FROM statuses s
         WHERE s.user_id IN (${FOLLOWING}) AND s.created_at > (NOW() - INTERVAL 24 HOUR)
           AND NOT EXISTS (SELECT 1 FROM status_views v WHERE v.status_id = s.status_id AND v.viewer_id = ?)`, [meId, meId]);
    res.json({ chats: Number(chats[0].n), posts: Number(posts[0].n), status: Number(status[0].n), activity: await activity.unread(meId) });
});

// the person opened the Posts page: everything up to now is "seen"
app.post("/api/seen/posts", requireAuth, async (req, res) => {
    await db.query(
        "INSERT INTO user_seen (user_id, posts_seen_at) VALUES (?, NOW()) ON DUPLICATE KEY UPDATE posts_seen_at = NOW()", [req.session.user_id]);
    res.json({ ok: true });
});

/* ---------- phone / browser notifications ---------- */
app.get("/api/push/key", requireAuth, (req, res) => res.json({ key: webPush.enabled ? webPush.publicKey : null }));
app.post("/api/push/subscribe", requireAuth, async (req, res) => {
    const ok = await webPush.subscribe(req.session.user_id, req.body.subscription);
    res.status(ok ? 200 : 400).json(ok ? { ok: true } : { message: "Invalid subscription" });
});
app.post("/api/push/unsubscribe", requireAuth, async (req, res) => {
    await webPush.unsubscribe(req.session.user_id, req.body.endpoint);
    res.json({ ok: true });
});

/* ---------- alerts ---------- */
app.get("/api/activity", requireAuth, async (req, res) => {
    const rows = await activity.list(req.session.user_id);
    res.json({
        items: rows.map((r) => ({
            id: r.id, type: r.type, postId: r.post_id || null, statusId: r.status_id || null,
            text: r.text || r.post_preview || "", read: !!r.is_read, createdAt: r.created_at,
            actor: publicUser({ user_id: r.actor_id, firstname: r.firstname, lastname: r.lastname, avatar_path: r.avatar_path, about: r.about })
        })),
        unread: await activity.unread(req.session.user_id)
    });
});

// The person is looking at these alerts: mark them (up to the newest one shown) as read.
app.post("/api/activity/read", requireAuth, async (req, res) => {
    await activity.markRead(req.session.user_id, req.body.upTo);
    res.json({ ok: true });
});

/* ---------- contacts + chats ---------- */
function searchClause(search) {
    const like = `%${search}%`;
    const exact = parseContact(search);
    let sql = "(firstname LIKE ? OR lastname LIKE ? OR CONCAT(firstname, ' ', lastname) LIKE ?";
    const params = [like, like, like];
    if (exact) {
        sql += exact.type === "email" ? " OR email = ?" : " OR phone = ?";
        params.push(exact.value);
    }
    return { sql: sql + ")", params };
}

// Without a search: only people I follow and people I already chat with.
// With a search: anyone on GoChat (by name, or exact email / phone).
app.get("/api/users", requireAuth, async (req, res) => {
    const meId = req.session.user_id;
    const search = (req.query.search || "").trim();
    let users;
    if (search) {
        const s = searchClause(search);
        [users] = await db.query(
            `SELECT * FROM users WHERE verified = 1 AND user_id != ? AND ${s.sql} ORDER BY firstname LIMIT 50`, [meId, ...s.params]);
    } else {
        [users] = await db.query(
            `SELECT * FROM users WHERE verified = 1 AND user_id != ? AND (
                user_id IN (SELECT following_id FROM follows WHERE follower_id = ?)
                OR user_id IN (SELECT receiver_id FROM messages WHERE sender_id = ? AND receiver_id IS NOT NULL)
                OR user_id IN (SELECT sender_id FROM messages WHERE receiver_id = ?)
             ) ORDER BY firstname LIMIT 200`, [meId, meId, meId, meId]);
    }

    const [recent] = await db.query(
        "SELECT sender_id, receiver_id, message, image_path, created_at FROM messages WHERE sender_id = ? OR receiver_id = ? ORDER BY created_at DESC LIMIT 1000",
        [meId, meId]);
    const [unreadRows] = await db.query(
        "SELECT sender_id, COUNT(*) AS n FROM messages WHERE receiver_id = ? AND read_at IS NULL GROUP BY sender_id", [meId]);
    const unread = new Map(unreadRows.map((r) => [r.sender_id, Number(r.n)]));
    const byId = new Map(users.map((u) => [u.user_id, u]));
    const last = new Map();
    for (const m of recent) {
        const otherId = m.sender_id === meId ? m.receiver_id : m.sender_id;
        if (otherId && byId.has(otherId) && !last.has(otherId)) {
            last.set(otherId, { text: m.message || (m.image_path ? "📷 Photo" : ""), at: m.created_at, mine: m.sender_id === meId });
        }
    }
    const list = users.map((u) => ({ ...publicUser(u), last: last.get(u.user_id) || null, unread: unread.get(u.user_id) || 0 }));
    list.sort((a, b) => {
        if (a.last && b.last) return new Date(b.last.at) - new Date(a.last.at);
        if (a.last) return -1;
        if (b.last) return 1;
        return a.name.localeCompare(b.name);
    });
    res.json({ users: list, searching: !!search });
});

app.get("/api/chats/:id", requireAuth, async (req, res) => {
    const meId = req.session.user_id;
    const other = await getUser(req.params.id);
    if (!other || !other.verified) return res.status(404).json({ message: "User not found" });
    const me = await getUser(meId);
    const [rows] = await db.query(
        `SELECT m.mess_id AS id, m.message, m.sender_id, m.created_at, m.image_path AS image, m.reply_to,
                r.mess_id AS r_id, r.sender_id AS r_sender, r.message AS r_message, r.image_path AS r_image
         FROM messages m LEFT JOIN messages r ON r.mess_id = m.reply_to
         WHERE (m.sender_id = ? AND (m.receiver_id = ? OR m.receiver_m = ?))
            OR (m.sender_id = ? AND (m.receiver_id = ? OR m.receiver_m = ?))
         ORDER BY m.created_at ASC, m.mess_id ASC`,
        [meId, other.user_id, contactOf(other), other.user_id, meId, contactOf(me)]);
    // the person is looking at this chat now: their unread messages from it are read
    await db.query("UPDATE messages SET read_at = NOW() WHERE receiver_id = ? AND sender_id = ? AND read_at IS NULL", [meId, other.user_id]);
    res.json({
        user: publicUser(other),
        messages: rows.map((r) => ({
            id: r.id, message: r.message, sender_id: r.sender_id, created_at: r.created_at, image: r.image,
            reply: r.reply_to
                ? (r.r_id ? { id: r.r_id, mine: r.r_sender === meId, message: r.r_message, image: r.r_image } : { deleted: true })
                : null
        }))
    });
});

app.post("/api/chats/:id", requireAuth, upload.single("image"), async (req, res) => {
    const meId = req.session.user_id;
    const other = await getUser(req.params.id);
    if (!other || !other.verified) return res.status(404).json({ message: "User not found" });
    const message = (req.body.message || "").trim();
    if (!message && !req.file) return res.status(400).json({ message: "Write a message or add a photo." });

    let replyTo = null;
    const rid = Number(req.body.replyTo);
    if (rid) {
        const [ok] = await db.query(
            "SELECT mess_id FROM messages WHERE mess_id = ? AND ((sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?))",
            [rid, meId, other.user_id, other.user_id, meId]);
        if (ok.length) replyTo = rid;
    }
    await db.query("INSERT INTO messages(receiver_m, receiver_id, message, sender_id, image_path, reply_to) VALUES(?,?,?,?,?,?)",
        [contactOf(other), other.user_id, message, meId, relPath(req.file), replyTo]);
    pushEvent(other.user_id, { type: "message", from: meId });
    const me = await getUser(meId);
    webPush.sendTo(other.user_id, {
        title: me ? `${me.firstname} ${me.lastname}`.trim() : "GoChat",
        body: message || "Sent you a photo",
        url: `/app/chats/${meId}`,
        tag: `chat-${meId}`
    });
    res.json({ ok: true });
});

app.put("/api/messages/:id", requireAuth, async (req, res) => {
    const [rows] = await db.query("SELECT sender_id, receiver_id FROM messages WHERE mess_id = ?", [req.params.id]);
    if (!rows.length || rows[0].sender_id !== req.session.user_id) return res.status(403).json({ message: "Not allowed" });
    await db.query("UPDATE messages SET message = ? WHERE mess_id = ?", [req.body.message || "", req.params.id]);
    if (rows[0].receiver_id) pushEvent(rows[0].receiver_id, { type: "message", from: req.session.user_id });
    res.json({ ok: true });
});

app.delete("/api/messages/:id", requireAuth, async (req, res) => {
    const [rows] = await db.query("SELECT sender_id, receiver_id, image_path FROM messages WHERE mess_id = ?", [req.params.id]);
    if (!rows.length || rows[0].sender_id !== req.session.user_id) return res.status(403).json({ message: "Not allowed" });
    await db.query("DELETE FROM messages WHERE mess_id = ?", [req.params.id]);
    removeFile(rows[0].image_path);
    if (rows[0].receiver_id) pushEvent(rows[0].receiver_id, { type: "message", from: req.session.user_id });
    res.json({ ok: true });
});

/* ---------- status (WhatsApp-style 24h posts) ---------- */
const ACTIVE = "s.created_at > (NOW() - INTERVAL 24 HOUR)";

// A status can be seen by the people who follow its owner (and by the owner).
// FOLLOWING(?) = the people user ? follows, so their statuses are the ones user ? can see
const FOLLOWING = `SELECT following_id FROM follows WHERE follower_id = ?`;
async function follows(follower, owner) {
    const [rows] = await db.query("SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ?", [follower, owner]);
    return rows.length > 0;
}

app.get("/api/statuses", requireAuth, async (req, res) => {
    const meId = req.session.user_id;
    const [rows] = await db.query(
        `SELECT s.status_id AS id, s.user_id, s.type, s.content_path AS image, s.caption, s.bg, s.created_at,
            (SELECT COUNT(*) FROM status_views v WHERE v.status_id = s.status_id AND v.viewer_id IN (SELECT follower_id FROM follows WHERE following_id = s.user_id)) AS views,
            EXISTS(SELECT 1 FROM status_views v WHERE v.status_id = s.status_id AND v.viewer_id = ?) AS viewed
         FROM statuses s WHERE ${ACTIVE} AND (s.user_id = ? OR s.user_id IN (${FOLLOWING})) ORDER BY s.created_at ASC`, [meId, meId, meId]);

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
    const [followers] = await db.query("SELECT follower_id AS id FROM follows WHERE following_id = ?", [req.session.user_id]);
    followers.forEach((f) => pushEvent(f.id, { type: "status", from: req.session.user_id }));
    res.json({ ok: true });
});

app.post("/api/statuses/:id/view", requireAuth, async (req, res) => {
    const [rows] = await db.query("SELECT user_id FROM statuses WHERE status_id = ?", [req.params.id]);
    if (rows.length && rows[0].user_id !== req.session.user_id) {
        if (!(await follows(req.session.user_id, rows[0].user_id))) return res.status(403).json({ message: "Not allowed" });
        const [seen] = await db.query("INSERT IGNORE INTO status_views(status_id, viewer_id) VALUES(?,?)", [req.params.id, req.session.user_id]);
        if (seen.affectedRows) await activity.notify({ userId: rows[0].user_id, actorId: req.session.user_id, type: "status_view", statusId: Number(req.params.id) });
    }
    res.json({ ok: true });
});

app.get("/api/statuses/:id/viewers", requireAuth, async (req, res) => {
    const [rows] = await db.query("SELECT user_id FROM statuses WHERE status_id = ?", [req.params.id]);
    if (!rows.length || rows[0].user_id !== req.session.user_id) return res.status(403).json({ message: "Not allowed" });
    const [viewers] = await db.query(
        `SELECT u.*, v.viewed_at FROM status_views v JOIN users u ON u.user_id = v.viewer_id WHERE v.status_id = ? AND v.viewer_id IN (SELECT follower_id FROM follows WHERE following_id = ?) ORDER BY v.viewed_at DESC`,
        [req.params.id, req.session.user_id]);
    res.json({ viewers: viewers.map((u) => ({ ...publicUser(u), viewedAt: u.viewed_at })) });
});

app.delete("/api/statuses/:id", requireAuth, async (req, res) => {
    const [rows] = await db.query("SELECT user_id, content_path FROM statuses WHERE status_id = ?", [req.params.id]);
    if (!rows.length || rows[0].user_id !== req.session.user_id) return res.status(403).json({ message: "Not allowed" });
    await db.query("DELETE FROM status_views WHERE status_id = ?", [req.params.id]);
    await db.query("DELETE FROM statuses WHERE status_id = ?", [req.params.id]);
    await activity.remove({ status_id: Number(req.params.id) });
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
        await activity.remove({ status_id: ids });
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
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 10, 1), 30);
    const params = [meId];
    let where = "p.created_at > (NOW() - INTERVAL 24 HOUR)";
    if (req.query.scope === "following") {
        where += " AND (p.user_id = ? OR p.user_id IN (SELECT following_id FROM follows WHERE follower_id = ?))";
        params.push(meId, meId);
    }
    // Next page: posts older than the last one the app already has
    if (req.query.beforeTime && req.query.beforeId) {
        const t = new Date(req.query.beforeTime);
        if (!isNaN(t)) {
            where += " AND (p.created_at < ? OR (p.created_at = ? AND p.post_id < ?))";
            params.push(t, t, Number(req.query.beforeId));
        }
    }
    const [found] = await db.query(
        `SELECT p.post_id AS id, p.user_id, p.content, p.image_path AS image, p.created_at,
            (SELECT COUNT(*) FROM post_likes l WHERE l.post_id = p.post_id) AS likes,
            (SELECT COUNT(*) FROM post_comments c WHERE c.post_id = p.post_id) AS comments,
            EXISTS(SELECT 1 FROM post_likes l WHERE l.post_id = p.post_id AND l.user_id = ?) AS liked
         FROM posts p WHERE ${where} ORDER BY p.created_at DESC, p.post_id DESC LIMIT ?`, [...params, limit + 1]);
    const hasMore = found.length > limit;
    const rows = found.slice(0, limit);
    const users = await usersById(rows.map((r) => r.user_id));
    res.json({
        hasMore,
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
    broadcast({ type: "post", from: req.session.user_id }, req.session.user_id);
    res.json({ ok: true });
});

async function removePost(id) {
    const [rows] = await db.query("SELECT image_path FROM posts WHERE post_id = ?", [id]);
    await db.query("DELETE FROM post_likes WHERE post_id = ?", [id]);
    await db.query("DELETE FROM post_comments WHERE post_id = ?", [id]);
    await db.query("DELETE FROM posts WHERE post_id = ?", [id]);
    await activity.remove({ post_id: Number(id) });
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
    const [owner] = await db.query("SELECT user_id FROM posts WHERE post_id = ?", [id]);
    if (existing.length) {
        await db.query("DELETE FROM post_likes WHERE post_id = ? AND user_id = ?", [id, meId]);
        await activity.remove({ type: "like", actor_id: meId, post_id: Number(id) });
    } else {
        await db.query("INSERT IGNORE INTO post_likes(post_id, user_id) VALUES(?,?)", [id, meId]);
        if (owner[0]) await activity.notify({ userId: owner[0].user_id, actorId: meId, type: "like", postId: Number(id) });
    }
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
    const [added] = await db.query("INSERT INTO post_comments(post_id, user_id, content) VALUES(?,?,?)", [req.params.id, req.session.user_id, content]);
    const [owner] = await db.query("SELECT user_id FROM posts WHERE post_id = ?", [req.params.id]);
    if (owner[0]) await activity.notify({ userId: owner[0].user_id, actorId: req.session.user_id, type: "comment", postId: Number(req.params.id), commentId: added.insertId, text: content });
    res.json({ ok: true });
});

app.delete("/api/comments/:id", requireAuth, async (req, res) => {
    const [rows] = await db.query(
        "SELECT c.user_id, p.user_id AS owner FROM post_comments c JOIN posts p ON p.post_id = c.post_id WHERE c.comment_id = ?",
        [req.params.id]);
    const meId = req.session.user_id;
    if (!rows.length || (rows[0].user_id !== meId && rows[0].owner !== meId)) return res.status(403).json({ message: "Not allowed" });
    await db.query("DELETE FROM post_comments WHERE comment_id = ?", [req.params.id]);
    await activity.remove({ comment_id: Number(req.params.id) });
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
    const iFollow = new Set(mineRows.map((r) => r.id));
    const followsMe = new Set(followerRows.map((r) => r.id));
    const requests = [...followsMe].filter((id) => !iFollow.has(id)); // follow you, waiting for your follow back

    // Which people may be listed:
    //  - Find people + a search      -> anyone on GoChat
    //  - Find people, no search      -> only those who follow you and wait for a follow back
    //  - Followers / Following       -> only those people
    let ids = null;
    if (tab === "followers") ids = [...followsMe];
    else if (tab === "following") ids = [...iFollow];
    else if (!search) ids = requests;

    let users = [];
    if (search) {
        const s = searchClause(search);
        if (!ids || ids.length) {
            [users] = await db.query(
                `SELECT * FROM users WHERE verified = 1 AND user_id != ? AND ${s.sql}${ids ? " AND user_id IN (?)" : ""} ORDER BY firstname LIMIT 100`,
                ids ? [meId, ...s.params, ids] : [meId, ...s.params]);
        }
    } else if (ids.length) {
        [users] = await db.query("SELECT * FROM users WHERE verified = 1 AND user_id != ? AND user_id IN (?) ORDER BY firstname LIMIT 200", [meId, ids]);
    }

    const counts = new Map();
    if (users.length) {
        const [c] = await db.query("SELECT following_id AS id, COUNT(*) AS n FROM follows WHERE following_id IN (?) GROUP BY following_id",
            [users.map((u) => u.user_id)]);
        c.forEach((r) => counts.set(r.id, Number(r.n)));
    }

    const list = users.map((u) => ({
        ...publicUser(u), iFollow: iFollow.has(u.user_id), followsMe: followsMe.has(u.user_id), followers: counts.get(u.user_id) || 0
    }));
    list.sort((a, b) => (Number(b.followsMe && !b.iFollow) - Number(a.followsMe && !a.iFollow)) || a.name.localeCompare(b.name));

    res.json({ people: list, searching: !!search, stats: { followers: followsMe.size, following: iFollow.size, requests: requests.length } });
});

app.post("/api/follow/:id", requireAuth, async (req, res) => {
    const target = Number(req.params.id);
    if (target === req.session.user_id) return res.status(400).json({ message: "You cannot follow yourself." });
    if (!(await getUser(target))) return res.status(404).json({ message: "User not found" });
    await db.query("INSERT IGNORE INTO follows(follower_id, following_id) VALUES(?,?)", [req.session.user_id, target]);
    // If they already follow me, this is a follow back.
    const [theyFollowMe] = await db.query("SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ?", [target, req.session.user_id]);
    await activity.notify({ userId: target, actorId: req.session.user_id, type: theyFollowMe.length ? "follow_back" : "follow" });
    pushEvent(req.session.user_id, { type: "status", from: target }); // I may now see their status (refreshes my other devices)
    res.json({ ok: true });
});

app.delete("/api/follow/:id", requireAuth, async (req, res) => {
    await db.query("DELETE FROM follows WHERE follower_id = ? AND following_id = ?", [req.session.user_id, req.params.id]);
    await activity.remove({ user_id: Number(req.params.id), actor_id: req.session.user_id, type: ["follow", "follow_back"] });
    pushEvent(req.session.user_id, { type: "status", from: Number(req.params.id) });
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
        "SELECT receiver_id, COUNT(*) AS n FROM messages WHERE sender_id = ? GROUP BY receiver_id ORDER BY n DESC", [req.session.user_id]);
    const users = await usersById(rows.map((r) => r.receiver_id).filter(Boolean));
    res.json({ conversations: rows.map((r) => ({ user: users.get(r.receiver_id) || null, count: Number(r.n) })) });
});

app.delete("/api/quota/conversations/:userId", requireAuth, async (req, res) => {
    const other = await getUser(req.params.userId);
    if (!other) return res.status(404).json({ message: "User not found" });
    const [rows] = await db.query(
        "SELECT mess_id, image_path FROM messages WHERE sender_id = ? AND (receiver_id = ? OR receiver_m = ?)",
        [req.session.user_id, other.user_id, contactOf(other)]);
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
    for (const job of [purgeExpiredStatuses, purgeExpiredPosts, enforceMessageLimits, activity.cleanup]) {
        try { await job(); } catch (e) { console.error(`${job.name} failed:`, e.message); }
    }
}

/* ---------- admin ---------- */
app.get("/api/admin/tables", requireAuth, async (req, res) => {
    if (!isAdminEmail(req.session.email)) return res.status(403).json({ message: "Access denied" });
    const [users] = await db.query("SELECT user_id, firstname, lastname, email, phone, verified, avatar_path, about FROM users");
    const [messages] = await db.query("SELECT * FROM messages ORDER BY created_at DESC LIMIT 500");
    const [statuses] = await db.query("SELECT * FROM statuses ORDER BY created_at DESC LIMIT 200");
    const [posts] = await db.query("SELECT * FROM posts ORDER BY created_at DESC LIMIT 200");
    const [follows] = await db.query("SELECT * FROM follows ORDER BY created_at DESC LIMIT 500");
    const [warnings] = await db.query("SELECT * FROM message_warnings");
    res.json({ users, messages, statuses, posts, follows, warnings });
});

/* ---------- React app ---------- */
const dist = path.join(__dirname, "client", "dist");
seo.files(app);
if (fs.existsSync(dist)) {
    app.use(express.static(dist, {
        index: false, // pages are sent by seo.pages so each gets its own title
        setHeaders: (res, file) => {
            // Built files have a hash in their name, so browsers can keep them.
            if (path.dirname(file) === path.join(dist, "assets")) res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
            if (file.endsWith("sw.js")) res.setHeader("Cache-Control", "no-cache");
            if (file.endsWith(".webmanifest")) res.setHeader("Content-Type", "application/manifest+json");
        }
    }));
    seo.pages(app, dist);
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
