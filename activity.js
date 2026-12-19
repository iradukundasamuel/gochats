// Notifications ("Alerts"): someone followed you, followed you back, liked or commented
// on your post, or viewed your status. Kept in the `activity` table, per account.
const TYPES = ["follow", "follow_back", "like", "comment", "status_view"];

module.exports = function makeActivity(db, push, webPush) {
    // Adds one alert. Returns true when it is new (the same person liking the same post twice is one alert).
    async function notify({ userId, actorId, type, postId = 0, statusId = 0, commentId = 0, text = null }) {
        userId = Number(userId); actorId = Number(actorId);
        if (!TYPES.includes(type) || !userId || !actorId || userId === actorId) return false;
        const [r] = await db.query(
            `INSERT IGNORE INTO activity (user_id, actor_id, type, post_id, status_id, comment_id, text)
             VALUES (?,?,?,?,?,?,?)`,
            [userId, actorId, type, postId, statusId, commentId, text ? String(text).slice(0, 120) : null]);
        if (!r.affectedRows) return false;
        push(userId, { type: "notification" });
        if (webPush) await sendWebPush(userId, actorId, type, text);
        return true;
    }

    const WORDS = {
        follow: "started following you.", follow_back: "followed you back.", like: "liked your post.",
        comment: "commented on your post.", status_view: "viewed your status."
    };
    const URLS = { follow: "/app/people", follow_back: "/app/people", like: "/app/feed", comment: "/app/feed", status_view: "/app/feed" };
    async function sendWebPush(userId, actorId, type, text) {
        try {
            const [rows] = await db.query("SELECT firstname, lastname FROM users WHERE user_id = ?", [actorId]);
            const u = rows && rows[0];
            const name = u ? `${u.firstname || ""} ${u.lastname || ""}`.trim() : "";
            await webPush.sendTo(userId, {
                title: "GoChat",
                body: `${name || "Someone"} ${WORDS[type]}${type === "comment" && text ? ` “${String(text).slice(0, 60)}”` : ""}`,
                url: URLS[type],
                tag: `alert-${type}-${actorId}`
            });
        } catch { /* a notification must never break the action */ }
    }

    // Takes alerts back when the action is undone (unlike, unfollow, comment deleted) or its target is gone.
    async function remove(where) {
        const keys = Object.keys(where).filter((k) => ["user_id", "actor_id", "type", "post_id", "status_id", "comment_id"].includes(k));
        if (!keys.length) return;
        const sql = keys.map((k) => (Array.isArray(where[k]) ? `${k} IN (?)` : `${k} = ?`)).join(" AND ");
        await db.query(`DELETE FROM activity WHERE ${sql}`, keys.map((k) => where[k]));
    }

    async function unread(userId) {
        const [rows] = await db.query("SELECT COUNT(*) AS n FROM activity WHERE user_id = ? AND is_read = 0", [userId]);
        return Number(rows[0].n);
    }

    async function list(userId, limit = 50) {
        const [rows] = await db.query(
            `SELECT a.activity_id AS id, a.type, a.post_id, a.status_id, a.text, a.is_read, a.created_at,
                    u.user_id AS actor_id, u.firstname, u.lastname, u.avatar_path, u.about,
                    (SELECT LEFT(p.content, 60) FROM posts p WHERE p.post_id = a.post_id) AS post_preview
             FROM activity a JOIN users u ON u.user_id = a.actor_id
             WHERE a.user_id = ? ORDER BY a.activity_id DESC LIMIT ?`, [userId, limit]);
        return rows;
    }

    // Marks only the alerts the person was shown (up to the newest one on screen).
    async function markRead(userId, upTo) {
        upTo = Math.floor(Number(upTo));
        if (!(upTo > 0)) return;
        await db.query("UPDATE activity SET is_read = 1 WHERE user_id = ? AND activity_id <= ?", [userId, upTo]);
    }

    async function cleanup() {
        await db.query("DELETE FROM activity WHERE created_at < (NOW() - INTERVAL 30 DAY)");
    }

    return { notify, remove, unread, list, markRead, cleanup };
};
module.exports.TYPES = TYPES;
