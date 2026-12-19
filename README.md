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
- Notifications on phones and browsers: run `npm run vapid` once, then set VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT (for example mailto:you@example.com) in .env or in your host's environment settings. Without the keys the feature stays hidden.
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

## Human check on signup
After filling the signup form, a person must pass an "I am not a robot" step before the account is created.
By default the server draws a picture with 6 digits (no setup). For stronger protection add the free Cloudflare Turnstile keys
`TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET` and the step becomes Cloudflare's checkbox instead. Signups are also limited to 20 per hour per visitor address.

## Develop
Run `npm run dev` (API on :5000) and `npm run client` (React on :5173, proxies /api and /uploads).
