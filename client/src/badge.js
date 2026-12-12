export function badgeText(count) {
  const n = Math.max(0, Math.floor(Number(count) || 0));
  return n > 9 ? "9+" : n ? String(n) : "";
}
