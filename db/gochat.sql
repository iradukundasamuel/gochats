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

-- users: accounts. Sign up with an email OR a phone number, verified by a code.
-- verified = 0 until the code is entered. Old accounts stay verified (1).
CREATE TABLE IF NOT EXISTS users (
  user_id     INT          NOT NULL AUTO_INCREMENT PRIMARY KEY,
  firstname   VARCHAR(30),
  lastname    VARCHAR(30),
  email       VARCHAR(80)  UNIQUE,
  phone       VARCHAR(20)  UNIQUE,
  password    VARCHAR(255) NOT NULL,
  avatar_path VARCHAR(255),
  about       VARCHAR(140),
  verified    TINYINT      NOT NULL DEFAULT 1
);

-- messages: chat messages with an optional photo and an optional reply (reply_to = id of the message answered)
CREATE TABLE IF NOT EXISTS messages (
  mess_id    INT          NOT NULL AUTO_INCREMENT PRIMARY KEY,
  receiver_m VARCHAR(80)  NOT NULL,
  receiver_id INT,
  subject    VARCHAR(30),
  message    TEXT         NOT NULL,
  sender_id  INT,
  image_path VARCHAR(255),
  reply_to   INT,
  read_at    DATETIME,
  created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_messages_sender (sender_id),
  INDEX idx_messages_receiver (receiver_m),
  INDEX idx_messages_receiver_id (receiver_id),
  INDEX idx_messages_unread (receiver_id, read_at)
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

-- activity: alerts (followed you, followed you back, liked, commented, viewed your status)
CREATE TABLE IF NOT EXISTS activity (
  activity_id INT         NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id     INT         NOT NULL,  -- who gets the alert
  actor_id    INT         NOT NULL,  -- who did it
  type        VARCHAR(20) NOT NULL,  -- follow | follow_back | like | comment | status_view
  post_id     INT         NOT NULL DEFAULT 0,
  status_id   INT         NOT NULL DEFAULT 0,
  comment_id  INT         NOT NULL DEFAULT 0,
  text        VARCHAR(120) NULL,
  is_read     TINYINT     NOT NULL DEFAULT 0,
  created_at  TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_activity (user_id, actor_id, type, post_id, status_id, comment_id),
  INDEX idx_activity_user (user_id, is_read)
);

-- push_subscriptions: browsers and phones that allowed notifications
CREATE TABLE IF NOT EXISTS push_subscriptions (
  endpoint_hash CHAR(64)       NOT NULL PRIMARY KEY,
  user_id       INT            NOT NULL,
  endpoint      VARCHAR(1000)  NOT NULL,
  p256dh        VARCHAR(200)   NOT NULL,
  auth          VARCHAR(100)   NOT NULL,
  created_at    TIMESTAMP      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_push_user (user_id)
);

-- verification_codes: the 6-digit code sent by email or SMS (only a hash is stored)
CREATE TABLE IF NOT EXISTS verification_codes (
  user_id    INT         NOT NULL PRIMARY KEY,
  code_hash  VARCHAR(64) NOT NULL,
  expires_at DATETIME    NOT NULL,
  attempts   INT         NOT NULL DEFAULT 0,
  last_sent  DATETIME    NOT NULL,
  created_at TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- If your database already exists from an earlier version, just start the app once:
-- it adds the new columns (phone, verified, receiver_id, reply_to) by itself.

-- user_seen: the last time each person opened the Posts page (used to count new posts)
CREATE TABLE IF NOT EXISTS user_seen (
  user_id       INT      NOT NULL PRIMARY KEY,
  posts_seen_at DATETIME NOT NULL
);

-- Your admin account (password is a bcrypt hash)
INSERT IGNORE INTO users (firstname, lastname, email, password) VALUES
('Iradukunda', 'Samuel', 'iradukundas814@gmail.com', '$2b$10$pcXN2Zileiu1dUUSq.GYpuskyQiyYbaPEEA/eNIh.hhWc.PVPutZ2');


-- ---------- PART 2: EASY QUERIES ----------
-- Remove the leading "-- " to run one. Change the sample values to yours.

-- ===== Users =====
-- See all users
-- SELECT * FROM users;

-- Find a user by email or by phone
-- SELECT * FROM users WHERE email = 'aline@gmail.com';
-- SELECT * FROM users WHERE phone = '+250788123456';

-- Sign up with a phone number (verified = 0 until the code is entered)
-- INSERT INTO users (firstname, lastname, phone, password, verified) VALUES ('Aline', 'Uwase', '+250788123456', 'BCRYPT_HASH', 0);

-- ===== Verification code =====
-- Accounts waiting for their code
-- SELECT user_id, firstname, email, phone FROM users WHERE verified = 0;

-- Mark an account as verified by hand
-- UPDATE users SET verified = 1 WHERE user_id = 1;
-- DELETE FROM verification_codes WHERE user_id = 1;

-- Remove signups that were never verified (the app does this after 1 day)
-- DELETE FROM users WHERE verified = 0 AND user_id IN (SELECT user_id FROM verification_codes WHERE created_at < NOW() - INTERVAL 1 DAY);
-- DELETE FROM verification_codes WHERE created_at < NOW() - INTERVAL 1 DAY;

-- Change name and about line
-- UPDATE users SET firstname = 'Aline', lastname = 'Uwase', about = 'Available' WHERE user_id = 1;

-- Set or remove profile photo
-- UPDATE users SET avatar_path = 'uploads/photo.jpg' WHERE user_id = 1;
-- UPDATE users SET avatar_path = NULL WHERE user_id = 1;

-- Search people by name
-- SELECT * FROM users WHERE verified = 1 AND (firstname LIKE '%ali%' OR lastname LIKE '%ali%');

-- Chat list of user 1: people they follow
-- SELECT * FROM users WHERE verified = 1 AND user_id IN (SELECT following_id FROM follows WHERE follower_id = 1);

-- ===== Messages =====
-- Send a message from user 1 to user 2
-- INSERT INTO messages (receiver_m, receiver_id, message, sender_id) VALUES ('aline@gmail.com', 2, 'Hello!', 1);

-- Reply to message 5 (reply_to = the id of the message being answered)
-- INSERT INTO messages (receiver_m, receiver_id, message, sender_id, reply_to) VALUES ('aline@gmail.com', 2, 'Yes, sure', 1, 5);

-- The whole conversation between user 1 and user 2
-- SELECT * FROM messages WHERE (sender_id = 1 AND receiver_id = 2) OR (sender_id = 2 AND receiver_id = 1) ORDER BY created_at;

-- People user 1 has chatted with
-- SELECT DISTINCT receiver_id FROM messages WHERE sender_id = 1;
-- SELECT DISTINCT sender_id FROM messages WHERE receiver_id = 1;

-- Edit or delete a message
-- UPDATE messages SET message = 'Hello again' WHERE mess_id = 1;
-- DELETE FROM messages WHERE mess_id = 1;

-- ===== Posts (24 hours) =====
-- Add a post
-- INSERT INTO posts (user_id, content) VALUES (1, 'Good morning everyone!');

-- Posts from the last 24 hours, newest first (10 at a time)
-- SELECT * FROM posts WHERE created_at > NOW() - INTERVAL 24 HOUR ORDER BY created_at DESC, post_id DESC LIMIT 10;

-- The next 10 posts, older than post 40
-- SELECT * FROM posts WHERE created_at > NOW() - INTERVAL 24 HOUR AND post_id < 40 ORDER BY created_at DESC, post_id DESC LIMIT 10;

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

-- People who follow user 1 but user 1 has not followed back yet (follow back suggestions)
-- SELECT follower_id FROM follows WHERE following_id = 1 AND follower_id NOT IN (SELECT following_id FROM follows WHERE follower_id = 1);

-- Friends of user 1 = people who follow each other with user 1 (only they can see each other's status)
-- SELECT f1.following_id FROM follows f1 JOIN follows f2 ON f2.follower_id = f1.following_id AND f2.following_id = f1.follower_id WHERE f1.follower_id = 1;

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

-- ===== Number badges (unread messages, new posts, new statuses) =====
-- A message is unread while read_at is empty. How many unread messages does user 1 have?
-- SELECT COUNT(*) FROM messages WHERE receiver_id = 1 AND read_at IS NULL;

-- Unread messages of user 1, per person who sent them
-- SELECT sender_id, COUNT(*) AS unread FROM messages WHERE receiver_id = 1 AND read_at IS NULL GROUP BY sender_id;

-- User 1 opened the chat with user 2: mark those messages as read
-- UPDATE messages SET read_at = NOW() WHERE receiver_id = 1 AND sender_id = 2 AND read_at IS NULL;

-- New posts for user 1: other people's posts from the last 24 hours, newer than the last time user 1 opened Posts
-- SELECT COUNT(*) FROM posts WHERE user_id != 1 AND created_at > NOW() - INTERVAL 24 HOUR AND created_at > (SELECT posts_seen_at FROM user_seen WHERE user_id = 1);

-- User 1 opened the Posts page
-- INSERT INTO user_seen (user_id, posts_seen_at) VALUES (1, NOW()) ON DUPLICATE KEY UPDATE posts_seen_at = NOW();

-- New statuses for user 1: statuses of friends (people who follow each other with user 1) from the last 24 hours that user 1 has not viewed yet
-- SELECT COUNT(*) FROM statuses s WHERE s.user_id IN (SELECT f1.following_id FROM follows f1 JOIN follows f2 ON f2.follower_id = f1.following_id AND f2.following_id = f1.follower_id WHERE f1.follower_id = 1) AND s.created_at > NOW() - INTERVAL 24 HOUR AND NOT EXISTS (SELECT 1 FROM status_views v WHERE v.status_id = s.status_id AND v.viewer_id = 1);

-- ===== Status =====
-- Statuses from the last 24 hours
-- SELECT * FROM statuses WHERE created_at > NOW() - INTERVAL 24 HOUR ORDER BY created_at;

-- Statuses user 1 may see: their own, and those of friends (people who follow each other with user 1)
-- SELECT * FROM statuses WHERE created_at > NOW() - INTERVAL 24 HOUR AND (user_id = 1 OR user_id IN (SELECT f1.following_id FROM follows f1 JOIN follows f2 ON f2.follower_id = f1.following_id AND f2.following_id = f1.follower_id WHERE f1.follower_id = 1)) ORDER BY created_at;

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
