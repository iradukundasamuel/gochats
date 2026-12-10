import { useTheme } from "../context";
import Icon from "./Icon";

export default function ThemeToggle({ className = "" }) {
  const { resolved, toggle } = useTheme();
  return (
    <button
      type="button"
      className={`icon-btn ${className}`}
      onClick={toggle}
      aria-label={resolved === "dark" ? "Switch to light mode" : "Switch to dark mode"}
      title={resolved === "dark" ? "Light mode" : "Dark mode"}
    >
      <Icon name={resolved === "dark" ? "sun" : "moon"} />
    </button>
  );
}
