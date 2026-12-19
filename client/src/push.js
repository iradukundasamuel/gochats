import { api } from "./api";

// Notifications need a browser that supports them (on iPhone: only after "Add to Home Screen").
export const pushSupported = () =>
  typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

export const pushPermission = () => (pushSupported() ? Notification.permission : "unsupported");

function keyBytes(base64url) {
  const pad = "=".repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function registration() {
  return navigator.serviceWorker.ready;
}

// true when the server has notifications switched on (VAPID keys set)
export async function pushAvailable() {
  if (!pushSupported()) return false;
  try { return !!(await api.pushKey()).key; } catch { return false; }
}

export async function pushEnabled() {
  if (!pushSupported() || Notification.permission !== "granted") return false;
  try { return !!(await (await registration()).pushManager.getSubscription()); } catch { return false; }
}

// Must be called from a tap/click: this is what shows the browser's "Allow notifications?" question.
export async function enablePush() {
  const { key } = await api.pushKey();
  if (!key) throw new Error("Notifications are not set up on the server yet.");
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return permission;
  const reg = await registration();
  const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) }));
  await api.pushSubscribe(sub.toJSON());
  return "granted";
}

export async function disablePush() {
  try {
    const sub = await (await registration()).pushManager.getSubscription();
    if (sub) {
      await api.pushUnsubscribe(sub.endpoint).catch(() => {});
      await sub.unsubscribe();
    }
  } catch { /* nothing to turn off */ }
}

// Already allowed earlier: quietly link this browser to the account that just logged in.
export async function syncPush() {
  if (!pushSupported() || Notification.permission !== "granted") return;
  try {
    const { key } = await api.pushKey();
    if (!key) return;
    const reg = await registration();
    const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) }));
    await api.pushSubscribe(sub.toJSON());
  } catch { /* try again next time */ }
}
