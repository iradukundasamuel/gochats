import { fileUrl } from "../api";

const hues = [255, 190, 330, 160, 25, 280, 210, 350];
function hueFor(name = "") {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return hues[h % hues.length];
}

export default function Avatar({ user, size = 44, ring, onClick, className = "" }) {
  const name = user?.name || user?.firstname || "?";
  const hue = hueFor(name);
  const inner = user?.avatar ? (
    <img src={fileUrl(user.avatar)} alt={name} style={{ width: size, height: size }} className="avatar-img" />
  ) : (
    <span
      className="avatar-fallback"
      style={{ width: size, height: size, fontSize: size * 0.42, background: `hsl(${hue} 55% 46%)` }}
    >
      {name.charAt(0).toUpperCase()}
    </span>
  );
  const cls = `avatar ${ring ? "ring-" + ring : ""} ${onClick ? "clickable" : ""} ${className}`;
  const Tag = onClick ? "button" : "span";
  return (
    <Tag className={cls} onClick={onClick} type={onClick ? "button" : undefined} style={{ "--s": size + "px" }}>
      {inner}
    </Tag>
  );
}
