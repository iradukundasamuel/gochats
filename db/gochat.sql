-- =====================================================================
-- GoChat database for TiDB Cloud (also works on MySQL)
--
-- How to run on TiDB Cloud:
--   1. Open your cluster > SQL Editor.
--   2. Paste this whole file and run it. It is safe to run again:
--      it only creates what is missing and keeps your existing data.
--   3. If your account cannot create databases, delete the two lines
--      CREATE DATABASE and USE below, pick the "test" database in the
--      editor, and set DB_NAME=test in your .env file.
--
-- Part 1: creates the tables.
-- Part 2: easy queries you can copy and run (commented out).
-- =====================================================================

CREATE DATABASE IF NOT EXISTS easymailer;
USE easymailer;

-- ---------- PART 1: TABLES ----------

-- users: accounts, profile photo and about line
CREATE TABLE IF NOT EXISTS users (
  user_id     INT          NOT NULL AUTO_INCREMENT PRIMARY KEY,
  firstname   VARCHAR(30),
  lastname    VARCHAR(30),
  email       VARCHAR(80)  NOT NULL UNIQUE,
  password    VARCHAR(255) NOT NULL,
  avatar_path VARCHAR(255),
  about       VARCHAR(140)
);

-- messages: chat messages with an optional photo
CREATE TABLE IF NOT EXISTS messages (
  mess_id    INT          NOT NULL AUTO_INCREMENT PRIMARY KEY,
  receiver_m VARCHAR(80)  NOT NULL,
  subject    VARCHAR(30),
  message    TEXT         NOT NULL,
  sender_id  INT,
  image_path VARCHAR(255),
  created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_messages_sender (sender_id),
  INDEX idx_messages_receiver (receiver_m)
);

-- statuses: 24-hour status updates (type is image or text)
CREATE TABLE IF NOT EXISTS statuses (
  status_id    INT          NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id      INT          NOT NULL,
  type         VARCHAR(10)  NOT NULL DEFAULT 'image',
  content_path VARCHAR(255),
  caption      VARCHAR(500),
  bg           VARCHAR(120),
  created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_status_user (user_id),
  INDEX idx_status_created (created_at)
);

-- status_views: who viewed which status
CREATE TABLE IF NOT EXISTS status_views (
  status_id INT       NOT NULL,
  viewer_id INT       NOT NULL,
  viewed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (status_id, viewer_id)
);

-- posts: posts with text and/or a photo. They are deleted after 24 hours.
CREATE TABLE IF NOT EXISTS posts (
  post_id    INT           NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id    INT           NOT NULL,
  content    VARCHAR(1000),
  image_path VARCHAR(255),
  created_at TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_posts_user (user_id),
  INDEX idx_posts_created (created_at)
);

-- post_likes: one row per like
CREATE TABLE IF NOT EXISTS post_likes (
  post_id    INT       NOT NULL,
  user_id    INT       NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (post_id, user_id)
);

-- post_comments: comments on posts
CREATE TABLE IF NOT EXISTS post_comments (
  comment_id INT          NOT NULL AUTO_INCREMENT PRIMARY KEY,
  post_id    INT          NOT NULL,
  user_id    INT          NOT NULL,
  content    VARCHAR(500) NOT NULL,
  created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_comments_post (post_id)
);

-- follows: follower_id follows following_id (follow back = the reverse row)
CREATE TABLE IF NOT EXISTS follows (
  follower_id  INT       NOT NULL,
  following_id INT       NOT NULL,
  created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (follower_id, following_id),
  INDEX idx_follows_following (following_id)
);

-- message_warnings: users who have too many messages and must delete some by the deadline
CREATE TABLE IF NOT EXISTS message_warnings (
  user_id   INT       NOT NULL PRIMARY KEY,
  warned_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deadline  DATETIME  NOT NULL
);

-- notices: short messages shown to a user (for example "we deleted your oldest messages")
CREATE TABLE IF NOT EXISTS notices (
  notice_id  INT          NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id    INT          NOT NULL,
  text       VARCHAR(300) NOT NULL,
  is_read    TINYINT      NOT NULL DEFAULT 0,
  created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_notices_user (user_id)
);

-- Your admin account (password is a bcrypt hash)
INSERT IGNORE INTO users (firstname, lastname, email, password) VALUES
('Iradukunda', 'Samuel', 'iradukundas814@gmail.com', '$2b$10$pcXN2Zileiu1dUUSq.GYpuskyQiyYbaPEEA/eNIh.hhWc.PVPutZ2');


-- ---------- PART 2: EASY QUERIES ----------
-- Remove the leading "-- " to run one. Change the sample values to yours.

-- ===== Users =====
-- See all users
-- SELECT * FROM users;

-- Find a user by email
-- SELECT * FROM users WHERE email = 'aline@gmail.com';

-- Change name and about line
-- UPDATE users SET firstname = 'Aline', lastname = 'Uwase', about = 'Available' WHERE user_id = 1;

-- Set or remove profile photo
-- UPDATE users SET avatar_path = 'uploads/photo.jpg' WHERE user_id = 1;
-- UPDATE users SET avatar_path = NULL WHERE user_id = 1;

-- Search people
-- SELECT * FROM users WHERE firstname LIKE '%ali%' OR lastname LIKE '%ali%' OR email LIKE '%ali%';

-- ===== Messages =====
-- Send a message
-- INSERT INTO messages (receiver_m, message, sender_id) VALUES ('aline@gmail.com', 'Hello!', 1);

-- Messages I (id 1) sent to Aline
-- SELECT * FROM messages WHERE sender_id = 1 AND receiver_m = 'aline@gmail.com' ORDER BY created_at;

-- Edit or delete a message
-- UPDATE messages SET message = 'Hello again' WHERE mess_id = 1;
-- DELETE FROM messages WHERE mess_id = 1;

-- ===== Posts (24 hours) =====
-- Add a post
-- INSERT INTO posts (user_id, content) VALUES (1, 'Good morning everyone!');

-- Posts from the last 24 hours, newest first
-- SELECT * FROM posts WHERE created_at > NOW() - INTERVAL 24 HOUR ORDER BY created_at DESC;

-- Delete posts older than 24 hours (the app does this automatically every hour)
-- DELETE FROM post_likes WHERE post_id IN (SELECT post_id FROM posts WHERE created_at < NOW() - INTERVAL 24 HOUR);
-- DELETE FROM post_comments WHERE post_id IN (SELECT post_id FROM posts WHERE created_at < NOW() - INTERVAL 24 HOUR);
-- DELETE FROM posts WHERE created_at < NOW() - INTERVAL 24 HOUR;

-- Delete one post
-- DELETE FROM post_likes WHERE post_id = 1;
-- DELETE FROM post_comments WHERE post_id = 1;
-- DELETE FROM posts WHERE post_id = 1;

-- ===== Likes =====
-- Like a post (user 2 likes post 1)
-- INSERT IGNORE INTO post_likes (post_id, user_id) VALUES (1, 2);

-- Unlike
-- DELETE FROM post_likes WHERE post_id = 1 AND user_id = 2;

-- Count likes of a post
-- SELECT COUNT(*) FROM post_likes WHERE post_id = 1;

-- ===== Comments =====
-- Add a comment
-- INSERT INTO post_comments (post_id, user_id, content) VALUES (1, 2, 'Nice post!');

-- Comments of a post
-- SELECT * FROM post_comments WHERE post_id = 1 ORDER BY created_at;

-- Count comments of a post
-- SELECT COUNT(*) FROM post_comments WHERE post_id = 1;

-- Delete a comment
-- DELETE FROM post_comments WHERE comment_id = 1;

-- ===== Follow and follow back =====
-- User 2 follows user 1
-- INSERT IGNORE INTO follows (follower_id, following_id) VALUES (2, 1);

-- Follow back: user 1 follows user 2 (same query with the ids swapped)
-- INSERT IGNORE INTO follows (follower_id, following_id) VALUES (1, 2);

-- Unfollow
-- DELETE FROM follows WHERE follower_id = 2 AND following_id = 1;

-- Who follows user 1 (followers)
-- SELECT follower_id FROM follows WHERE following_id = 1;

-- Who user 1 follows (following)
-- SELECT following_id FROM follows WHERE follower_id = 1;

-- Count followers and following of user 1
-- SELECT COUNT(*) FROM follows WHERE following_id = 1;
-- SELECT COUNT(*) FROM follows WHERE follower_id = 1;

-- ===== Message limit (500 messages per person) =====
-- How many messages each person has sent, biggest first
-- SELECT sender_id, COUNT(*) AS total FROM messages GROUP BY sender_id ORDER BY total DESC;

-- People who are over the limit of 500
-- SELECT sender_id, COUNT(*) AS total FROM messages GROUP BY sender_id HAVING COUNT(*) > 500;

-- Warn a person: they have 3 days to delete some messages
-- INSERT INTO message_warnings (user_id, deadline) VALUES (1, NOW() + INTERVAL 3 DAY);

-- Who is warned, and who ran out of time
-- SELECT * FROM message_warnings;
-- SELECT * FROM message_warnings WHERE deadline <= NOW();

-- Delete the 100 oldest messages of user 1 (this is what the system does when the time runs out)
-- DELETE FROM messages WHERE sender_id = 1 ORDER BY created_at ASC LIMIT 100;

-- Remove the warning after the person cleaned up
-- DELETE FROM message_warnings WHERE user_id = 1;

-- Tell the person what happened
-- INSERT INTO notices (user_id, text) VALUES (1, 'We deleted your 100 oldest messages.');

-- ===== Status =====
-- Statuses from the last 24 hours
-- SELECT * FROM statuses WHERE created_at > NOW() - INTERVAL 24 HOUR ORDER BY created_at;

-- Mark a status as viewed (status 1 viewed by user 2) and count views
-- INSERT IGNORE INTO status_views (status_id, viewer_id) VALUES (1, 2);
-- SELECT COUNT(*) FROM status_views WHERE status_id = 1;

-- Delete statuses older than 24 hours
-- DELETE FROM statuses WHERE created_at < NOW() - INTERVAL 24 HOUR;

-- ===== Admin =====
-- SELECT COUNT(*) FROM users;
-- SELECT COUNT(*) FROM messages;
-- SELECT COUNT(*) FROM posts;
-- SELECT COUNT(*) FROM follows;
