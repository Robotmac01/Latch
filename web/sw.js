// Shows an alert when Latch is closed. Keeps nothing.
addEventListener("install", () => skipWaiting());
addEventListener("activate", e => e.waitUntil(clients.claim()));
addEventListener("push", e => {
  let d = {}; try { d = e.data.json(); } catch {}
  e.waitUntil(registration.showNotification(d.title || "Latch", { body: d.body || "", tag: d.tag, renotify: !!d.tag, requireInteraction: !!d.keep, icon: "/icon-192.png", badge: "/icon-96.png", vibrate: [90, 60, 90], data: { url: d.url || "/family" } }));
});
addEventListener("notificationclick", e => {
  e.notification.close(); const url = e.notification.data.url;
  e.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then(l => { const w = l.find(c => new URL(c.url).pathname === url); return w ? w.focus() : clients.openWindow(url); }));
});
