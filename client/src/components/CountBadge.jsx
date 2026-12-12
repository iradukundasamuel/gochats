import { badgeText } from "../badge";
export default function CountBadge({ count, label = "unread", className = "" }) {
  const text = badgeText(count);
  return text ? <span className={`count-badge ${className}`} aria-label={`${count} ${label}`}>{text}</span> : null;
}
