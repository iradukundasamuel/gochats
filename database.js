require("dotenv").config();
const mysql = require("mysql2/promise");

const pool = mysql.createPool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    charset: "utf8mb4",
    timezone: "Z",
    // TiDB Cloud needs a secure (TLS) connection: set DB_SSL=true in .env
    ssl: process.env.DB_SSL === "true" ? { minVersion: "TLSv1.2", rejectUnauthorized: true } : undefined
});

// Keep every connection in UTC so times match on any database
pool.pool.on("connection", (conn) => conn.query("SET time_zone = '+00:00'"));

async function addColumn(table, column, definition) {
    const [rows] = await pool.query(`SHOW COLUMNS FROM ${table} LIKE ?`, [column]);
    if (rows.length === 0) {
        try {
            await pool.query(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
            return true; // the column was just added
        } catch (e) {
            if (e.code === "ER_DUP_FIELDNAME") return false; // another instance just added it
            throw e;
        }
    }
    return false;
}

async function addIndex(table, name, createSql) {
    const [rows] = await pool.query(`SHOW INDEX FROM ${table} WHERE Key_name = ?`, [name]);
    if (rows.length === 0) {
        try {
            await pool.query(createSql);
        } catch (e) {
            if (e.code !== "ER_DUP_KEYNAME") throw e; // another instance just created it
        }
    }
}

// Phone-only accounts have no email, so the email column must allow NULL.
async function makeEmailOptional() {
    const [rows] = await pool.query("SHOW COLUMNS FROM users LIKE 'email'");
    if (rows[0] && rows[0].Null === "NO") await pool.query("ALTER TABLE users MODIFY email VARCHAR(80) NULL");
}

async function ensureSchema() {
    try {
        await addColumn("messages", "image_path", "VARCHAR(255) NULL");
        await addColumn("users", "avatar_path", "VARCHAR(255) NULL");
        await addColumn("users", "about", "VARCHAR(140) NULL");
        await addColumn("users", "phone", "VARCHAR(20) NULL");
        await addColumn("users", "verified", "TINYINT NOT NULL DEFAULT 1"); // old accounts stay verified
        await makeEmailOptional();
        await addIndex("users", "uq_users_phone", "CREATE UNIQUE INDEX uq_users_phone ON users (phone)");

        await addColumn("messages", "receiver_id", "INT NULL");
        await addColumn("messages", "reply_to", "INT NULL");

        // read_at = when the receiver opened the message (NULL = unread). Old messages count as read.
        if (await addColumn("messages", "read_at", "DATETIME NULL")) {
            await pool.query("UPDATE messages SET read_at = created_at");
        }
        await addIndex("messages", "idx_messages_unread", "CREATE INDEX idx_messages_unread ON messages (receiver_id, read_at)");
        // user_seen: the last time each person opened the Posts page (to count new posts)
        await pool.query(`CREATE TABLE IF NOT EXISTS user_seen (
            user_id INT NOT NULL PRIMARY KEY,
            posts_seen_at DATETIME NOT NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
        await addIndex("messages", "idx_messages_receiver_id", "CREATE INDEX idx_messages_receiver_id ON messages (receiver_id)");
        try {
            await pool.query("UPDATE messages m JOIN users u ON u.email = m.receiver_m SET m.receiver_id = u.user_id WHERE m.receiver_id IS NULL");
        } catch (e) {
            console.error("Could not fill messages.receiver_id (old messages still work):", e.message);
        }

        await pool.query(`CREATE TABLE IF NOT EXISTS verification_codes (
            user_id INT NOT NULL PRIMARY KEY,
            code_hash VARCHAR(64) NOT NULL,
            expires_at DATETIME NOT NULL,
            attempts INT NOT NULL DEFAULT 0,
            last_sent DATETIME NOT NULL,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

        await pool.query(`CREATE TABLE IF NOT EXISTS statuses (
            status_id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            user_id INT NOT NULL,
            type VARCHAR(10) NOT NULL DEFAULT 'image',
            content_path VARCHAR(255) NULL,
            caption VARCHAR(500) NULL,
            bg VARCHAR(120) NULL,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_status_user (user_id),
            INDEX idx_status_created (created_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

        await pool.query(`CREATE TABLE IF NOT EXISTS status_views (
            status_id INT NOT NULL,
            viewer_id INT NOT NULL,
            viewed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (status_id, viewer_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

        await pool.query(`CREATE TABLE IF NOT EXISTS posts (
            post_id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            user_id INT NOT NULL,
            content VARCHAR(1000) NULL,
            image_path VARCHAR(255) NULL,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_posts_user (user_id),
            INDEX idx_posts_created (created_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

        await pool.query(`CREATE TABLE IF NOT EXISTS post_likes (
            post_id INT NOT NULL,
            user_id INT NOT NULL,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (post_id, user_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

        await pool.query(`CREATE TABLE IF NOT EXISTS post_comments (
            comment_id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            post_id INT NOT NULL,
            user_id INT NOT NULL,
            content VARCHAR(500) NOT NULL,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_comments_post (post_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

        await pool.query(`CREATE TABLE IF NOT EXISTS follows (
            follower_id INT NOT NULL,
            following_id INT NOT NULL,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (follower_id, following_id),
            INDEX idx_follows_following (following_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

        await pool.query(`CREATE TABLE IF NOT EXISTS message_warnings (
            user_id INT NOT NULL PRIMARY KEY,
            warned_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            deadline DATETIME NOT NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

        await pool.query(`CREATE TABLE IF NOT EXISTS notices (
            notice_id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            user_id INT NOT NULL,
            text VARCHAR(300) NOT NULL,
            is_read TINYINT NOT NULL DEFAULT 0,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_notices_user (user_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

        // activity: alerts for follows, follow backs, likes, comments and status views
        await pool.query(`CREATE TABLE IF NOT EXISTS activity (
            activity_id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            user_id INT NOT NULL,
            actor_id INT NOT NULL,
            type VARCHAR(20) NOT NULL,
            post_id INT NOT NULL DEFAULT 0,
            status_id INT NOT NULL DEFAULT 0,
            comment_id INT NOT NULL DEFAULT 0,
            text VARCHAR(120) NULL,
            is_read TINYINT NOT NULL DEFAULT 0,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY uq_activity (user_id, actor_id, type, post_id, status_id, comment_id),
            INDEX idx_activity_user (user_id, is_read)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

        // push_subscriptions: browsers/phones that allowed notifications
        await pool.query(`CREATE TABLE IF NOT EXISTS push_subscriptions (
            endpoint_hash CHAR(64) NOT NULL PRIMARY KEY,
            user_id INT NOT NULL,
            endpoint VARCHAR(1000) NOT NULL,
            p256dh VARCHAR(200) NOT NULL,
            auth VARCHAR(100) NOT NULL,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_push_user (user_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
    } catch (error) {
        console.error("Database schema initialization failed:", error.message);
        throw error;
    }
}

module.exports = {
    query: (sql, params) => pool.query(sql, params),
    ensureSchema
};
