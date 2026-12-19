import { createContext, useContext, useEffect, useState, useCallback } from "react";
import { api } from "./api";
import { disablePush } from "./push";

const AuthCtx = createContext(null);
const ThemeCtx = createContext(null);
export const useAuth = () => useContext(AuthCtx);
export const useTheme = () => useContext(ThemeCtx);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(undefined); // undefined = loading, null = signed out
  useEffect(() => {
    api.me().then((d) => setUser(d.user)).catch(() => setUser(null));
  }, []);
  const logout = useCallback(async () => {
    await disablePush(); // this browser must stop getting this account's notifications
    await api.logout().catch(() => {});
    setUser(null);
  }, []);
  return <AuthCtx.Provider value={{ user, setUser, logout }}>{children}</AuthCtx.Provider>;
}

export function ThemeProvider({ children }) {
  const [mode, setMode] = useState(() => localStorage.getItem("gc-theme") || "system");
  const [systemDark, setSystemDark] = useState(() => matchMedia("(prefers-color-scheme: dark)").matches);

  useEffect(() => {
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const on = (e) => setSystemDark(e.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

  const resolved = mode === "system" ? (systemDark ? "dark" : "light") : mode;
  useEffect(() => {
    document.documentElement.dataset.theme = resolved;
    localStorage.setItem("gc-theme", mode);
  }, [mode, resolved]);

  const toggle = () => setMode(resolved === "dark" ? "light" : "dark");
  return <ThemeCtx.Provider value={{ mode, setMode, resolved, toggle }}>{children}</ThemeCtx.Provider>;
}
