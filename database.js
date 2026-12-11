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
    if (rows.length === 0) await pool.query(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
}

async function ensureSchema() {
    try {
        await addColumn("messages", "image_path", "VARCHAR(255) NULL");
        await addColumn("users", "avatar_path", "VARCHAR(255) NULL");
        await addColumn("users", "about", "VARCHAR(140) NULL");

        await addColumn("messages", "reply_to", "INT NULL");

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
    } catch (error) {
        console.error("Database schema initialization failed:", error.message);
        throw error;
    }
}

module.exports = {
    query: (sql, params) => pool.query(sql, params),
    ensureSchema
};
