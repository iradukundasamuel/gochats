export const fmtTime = (v) =>
  v ? new Date(v).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "";

export function fmtDay(v) {
  const d = new Date(v);
  const today = new Date();
  const yest = new Date();
  yest.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === yest.toDateString()) return "Yesterday";
  return d.toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" });
}

export function fmtAgo(v) {
  const d = new Date(v);
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 60) return "Just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return `Today, ${fmtTime(v)}`;
  return `Yesterday, ${fmtTime(v)}`;
}

export function fmtList(v) {
  if (!v) return "";
  const d = new Date(v);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return fmtTime(v);
  return fmtDay(v) === "Yesterday" ? "Yesterday" : d.toLocaleDateString([], { day: "numeric", month: "short" });
}

export const STATUS_BACKGROUNDS = [
  "#2563eb",
  "#16a34a",
  "#dc2626",
  "#7c3aed",
  "#111827",
  "#ea580c"
];

export function fmtExpires(v) {
  const left = new Date(v).getTime() + 24 * 3600 * 1000 - Date.now();
  if (left <= 0) return "Expiring now";
  const h = Math.floor(left / 3600000);
  const m = Math.floor((left % 3600000) / 60000);
  return h > 0 ? `${h}h ${m}m left` : `${m}m left`;
}

export const fmtDateTime = (v) =>
  v ? new Date(v).toLocaleString([], { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "";
