async function unreadBySender(db, userId) {
    const [rows] = await db.query(
        "SELECT sender_id, COUNT(*) AS count FROM messages WHERE receiver_id = ? AND read_at IS NULL GROUP BY sender_id", [userId]);
    return new Map(rows.map(r => [Number(r.sender_id), Number(r.count)]));
}
async function counts(db, userId) {
    const unread = await unreadBySender(db, userId);
    const [[posts]] = await db.query(`SELECT COUNT(*) AS count FROM posts p
        WHERE p.user_id != ? AND p.created_at > (NOW() - INTERVAL 24 HOUR)
        AND NOT EXISTS (SELECT 1 FROM post_views v WHERE v.post_id = p.post_id AND v.user_id = ?)`, [userId, userId]);
    const [[statuses]] = await db.query(`SELECT COUNT(*) AS count FROM statuses s
        WHERE s.user_id != ? AND s.created_at > (NOW() - INTERVAL 24 HOUR)
        AND NOT EXISTS (SELECT 1 FROM status_views v WHERE v.status_id = s.status_id AND v.viewer_id = ?)`, [userId, userId]);
    return { chats: [...unread.values()].reduce((sum, n) => sum + n, 0), posts: Number(posts.count), status: Number(statuses.count) };
}
module.exports = { counts, unreadBySender };
