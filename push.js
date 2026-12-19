// Phone and browser notifications (Web Push), sent even when GoChat is closed.
// Needs VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY in .env (make them with: npm run vapid).
const crypto = require("crypto");

module.exports = function makePush(db, webpush, env = process.env) {
    const publicKey = env.VAPID_PUBLIC_KEY || "";
    const privateKey = env.VAPID_PRIVATE_KEY || "";
    const enabled = !!(publicKey && privateKey);
    if (enabled) webpush.setVapidDetails(env.VAPID_SUBJECT || "mailto:admin@gochat.app", publicKey, privateKey);

    const hash = (endpoint) => crypto.createHash("sha256").update(endpoint).digest("hex");

    // One browser = one endpoint. If another person logs in on the same browser it moves to them.
    async function subscribe(userId, sub) {
        const endpoint = sub && sub.endpoint;
        const p256dh = sub && sub.keys && sub.keys.p256dh;
        const auth = sub && sub.keys && sub.keys.auth;
        if (typeof endpoint !== "string" || !/^https:\/\//.test(endpoint) || endpoint.length > 1000 || !p256dh || !auth) return false;
        await db.query(
            `INSERT INTO push_subscriptions (endpoint_hash, user_id, endpoint, p256dh, auth) VALUES (?,?,?,?,?)
             ON DUPLICATE KEY UPDATE user_id = VALUES(user_id), p256dh = VALUES(p256dh), auth = VALUES(auth)`,
            [hash(endpoint), userId, endpoint, String(p256dh).slice(0, 200), String(auth).slice(0, 100)]);
        return true;
    }

    async function unsubscribe(userId, endpoint) {
        if (typeof endpoint !== "string") return;
        await db.query("DELETE FROM push_subscriptions WHERE endpoint_hash = ? AND user_id = ?", [hash(endpoint), userId]);
    }

    // payload: { title, body, url, tag }. Never throws: a failed notification must not break the action behind it.
    async function sendTo(userId, payload) {
        if (!enabled) return 0;
        try {
            const [subs] = await db.query("SELECT endpoint_hash, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?", [userId]);
            const body = JSON.stringify({
                title: String(payload.title || "GoChat").slice(0, 80),
                body: String(payload.body || "").slice(0, 140),
                url: payload.url || "/app/activity",
                tag: payload.tag || undefined
            });
            let sent = 0;
            await Promise.all(subs.map(async (s) => {
                try {
                    await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, { TTL: 86400 });
                    sent++;
                } catch (e) {
                    // 404 / 410 = the person removed the permission or uninstalled: forget this browser
                    if (e && (e.statusCode === 404 || e.statusCode === 410)) await db.query("DELETE FROM push_subscriptions WHERE endpoint_hash = ?", [s.endpoint_hash]);
                }
            }));
            return sent;
        } catch (e) {
            console.error("Push failed:", e.message);
            return 0;
        }
    }

    return { enabled, publicKey, subscribe, unsubscribe, sendTo };
};
