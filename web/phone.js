// Alerts and the Home Screen icon.
const un = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
export const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
export const installed = () => matchMedia("(display-mode:standalone)").matches || navigator.standalone === true;
const reg = "serviceWorker" in navigator ? navigator.serviceWorker.register("/sw.js").catch(() => null) : Promise.resolve(null);
let ask; addEventListener("beforeinstallprompt", e => { e.preventDefault(); ask = e; dispatchEvent(new Event("latch-install")); });
export const canInstall = () => !installed() && (ios || !!ask);
export async function install() {
  if (ask) { ask.prompt(); const r = await ask.userChoice; ask = null; return r.outcome === "accepted" ? "Latch is on your Home Screen." : ""; }
  return "Tap the Share button, then Add to Home Screen.";
}
export const canAlert = () => "PushManager" in globalThis && "Notification" in globalThis;
export async function alerts() { if (!canAlert() || Notification.permission !== "granted") return null; return (await reg)?.pushManager.getSubscription() ?? null; }
// send is the live connection of one card. The same phone can be on several.
export async function alertsOn(send) {
  if (!canAlert()) return ios ? "On iPhone, add Latch to your Home Screen first. Then open it there." : "This browser has no alerts.";
  if (await Notification.requestPermission() !== "granted") return "Alerts are blocked for Latch. Allow them in your browser settings.";
  try {
    const r = await reg; if (!r) return "This browser has no alerts."; await navigator.serviceWorker.ready;
    const { key } = await fetch("/api/push").then(x => x.json()), old = await r.pushManager.getSubscription();
    const s = old || await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: un(key) });
    send({ t: "push", sub: s.toJSON() }); return "";
  } catch { return "Alerts did not turn on. Try again."; }
}
export async function alertsOff(send) { const s = await alerts(); if (s) send({ t: "push", sub: s.toJSON(), off: true }); }
