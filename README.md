# GoChat

Express + MySQL/TiDB backend (JSON API) with a React (Vite) front end.

## Features
- Sign up with an email or a phone number and a password (no verification code)
- Chats with photo sharing, replies to messages, edit and delete of your own messages
- Image viewer: tap a photo to open it full screen, swipe or use arrows between photos, zoom and download
- Typing indicator and instant new-message updates
- The chat list shows only people you follow and people you already chat with. Use search to find anyone else.
- Profile photo and "about" line
- Posts with likes and comments. Every post is deleted automatically after 24 hours.
- Follow and follow back, with Followers / Following lists
- Message limit: a person with more than MESSAGE_LIMIT sent messages is warned and gets GRACE_DAYS to delete some. If they do not, GoChat deletes their oldest messages and leaves a notice.
- 24-hour status updates (photo or text) with viewers list
- Light, dark and system mode
- "Get the app" page: install GoChat on Android, iPhone/iPad, Windows, Mac and Linux (needs https)
- Admin tables page for ADMIN_EMAIL

## Run (TiDB Cloud)
1. In TiDB Cloud open your cluster > SQL Editor, paste `gochat.sql` and run it (safe to run again).
2. Copy `.env.example` to `.env` and fill in the host, user and password from the cluster's Connect dialog (keep DB_PORT=4000 and DB_SSL=true).
3. `npm install`
4. `npm run build`   (builds the React app in `client/dist`)
5. `npm start`       then open http://localhost:5000

For local MySQL use the commented lines in `.env.example` instead.

## Develop
Run `npm run dev` (API on :5000) and `npm run client` (React on :5173, proxies /api and /uploads).

## Count badges and sitemap

Unread messages and unseen posts/statuses show numeric badges, including counts below nine. Counts above nine show `9+`; zero counts are hidden. Messages are marked read only when visible in the open conversation. Posts are marked seen when they enter the screen; statuses use the existing viewed-status tracking. Counts persist per account on the server. Opening the app runs the existing schema setup, which adds message read tracking and the post_views table without deleting existing content.

The sitemap is available publicly at https://gochati.onrender.com/sitemap.xml. It includes only the public homepage and installation page, never private chats or account pages. If the website moves, set `SITE_URL` to its new public origin. A static copy is also included in `client/public/sitemap.xml`. After deploying this ZIP to your existing Render service, submit `sitemap.xml` in your verified Google Search Console property for https://gochati.onrender.com/. This ZIP does not verify ownership or submit the sitemap to Google for you.

Run the focused checks with `node --test tests/*.test.js client/src/badge.test.js`.
