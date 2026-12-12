# GoChats maintenance
- Keep notification state in server tables, scoped to the authenticated account, so badges persist across sessions and devices.
- Mark only visible incoming messages and visible posts as read/seen; fetching a list alone must not clear badges.
- Use the shared badge formatter for all counters so small counts and the 9+ cap stay consistent.
- Keep the sitemap limited to public pages and derive URLs from the configured public website origin, never a request Host header.
