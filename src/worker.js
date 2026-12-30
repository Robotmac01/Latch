import { DurableObject } from "cloudflare:workers";
import { fresh, up, act, next, may, view, words } from "./rules.js";
import { vibed, hmac, same } from "./vibed.js";
import html from "./index.txt";
import css from "./style.txt";
import js from "./app.txt";

const rnd = n => [...crypto.getRandomValues(new Uint8Array(n))].map(x => x.toString(16).padStart(2, "0")).join("");
const json = (o, status = 200) => Response.json(o, { status, headers: { "cache-control": "no-store" } });
const SEC = {
  "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "x-frame-options": "DENY",
  "content-security-policy": "default-src 'self'; img-src 'self' data: https://images.unsplash.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; script-src 'self' https://cdn.jsdelivr.net; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'"
};
const file = (b, type) => new Response(b, { headers: { "content-type": type + ";charset=utf-8", "cache-control": "no-cache", ...SEC } });
const tg = (env, m, body) => fetch(`${env.TG_URL || "https://api.telegram.org"}/bot${env.TG_TOKEN}/${m}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then(r => r.json());

// One family. Holds the lock, both live screens and the timer that locks the card again.
export class Circle extends DurableObject {
  async get() { return this.s ??= up(await this.ctx.storage.get("s")); }
  async put(s) { this.s = s; await this.ctx.storage.put("s", s); }

  async create(o) {
    const s = fresh(o), v = vibed(this.env);
    s.parent.key = rnd(16); s.family.key = rnd(16); s.salt = rnd(8);
    s.word = o.word ? await hmac(s.salt, words(o.word)[0] || "") : null;
    if (v?.test) { s.card = { step: "issue" }; s.lock = "locking"; }
    await this.put(s);
    if (s.card) await this.ctx.storage.setAlarm(Date.now());
    return { id: s.id, parent: s.parent.key, family: s.family.key };
  }
  async role(key) {
    const s = await this.get();
    return !s ? null : same(key, s.parent.key) ? "parent" : same(key, s.family.key) ? "family" : s.backup && same(key, s.backup.key) ? "backup" : null;
  }
  async fetch() {
    const [a, b] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(b);
    return new Response(null, { status: 101, webSocket: a });
  }
  async webSocketMessage(ws, raw) {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (m.t === "hi") {
      const role = await this.role(m.key);
      if (!role) { ws.send(JSON.stringify({ gone: true })); return ws.close(4001, "no"); }
      ws.serializeAttachment({ role });
      return ws.send(JSON.stringify({ v: view(await this.get(), role), now: Date.now() }));
    }
    const role = ws.deserializeAttachment()?.role;
    if (!role) return;
    ws.send(JSON.stringify({ r: await this.said(role, m) }));
  }
  async said(role, m) {
    const r = m.t === "pay" ? await this.pay(m) : m.t === "money" && role === "family" ? await this.money(m) : await this.from(role, m);
    return { t: m.t, ...r };
  }
  // Same as the live connection, for networks that block it.
  async http(key, m) {
    const role = await this.role(key);
    if (!role) return { gone: true };
    const r = m ? await this.said(role, m) : undefined;
    return { r, v: view(await this.get(), role), now: Date.now() };
  }
  webSocketClose(ws) { try { ws.close(); } catch {} }

  // An action from a person, on the web or in Telegram.
  async from(role, m) {
    if (!may[role].includes(m.t)) return { error: "You cannot do that." };
    const a = { t: m.t, id: m.id, by: role, mins: m.mins, rules: m.rules, what: m.what, amount: m.amount, day: m.day, name: m.name };
    if (m.t === "addbill") a.id = rnd(4);
    if (m.t === "backup") { a.key = rnd(16); const r = await this.run(a); return r.error ? r : { ok: true, key: a.key }; }
    if (m.t === "ask") {
      const s = await this.get();
      Object.assign(a, { id: rnd(4), onCall: !!m.onCall });
      if (s.word) for (const w of words(m.what)) if (same(await hmac(s.salt, w), s.word)) a.quiet = true;
    }
    return this.run(a);
  }
  async run(a) {
    const { s, fx, error } = act(await this.get(), a, Date.now());
    if (error) return { error };
    await this.put(s);
    this.show();
    for (const f of fx) if (f.to) this.ctx.waitUntil(this.tell(f));
    for (const f of fx) if (f.card) await this.card(f.card);
    await this.plan();
    return { ok: true };
  }
  async card(cmd) {
    const s = await this.get(), v = vibed(this.env);
    try {
      if (v && s.card) {
        if (s.card.step !== "ready") throw new Error("Card not ready");
        await v[cmd](s.card.id);
      }
      await this.run({ t: cmd === "freeze" ? "locked" : "opened" });
    } catch (e) {
      console.log(cmd, e.message);
      if (cmd === "unfreeze") await this.run({ t: "openfail" });
      if (e.status === 404) await this.renew();
    }
  }
  // A test card disappears when the sandbox starts again. Make another. It stays locked meanwhile.
  async renew() {
    const s = await this.get();
    s.card = { step: "issue", gen: (s.card.gen || 0) + 1 }; s.lock = "locking"; s.until = 0; s.now = null;
    await this.put(s); this.show(); await this.ctx.storage.setAlarm(Date.now());
  }
  // Fail closed: while a lock is not confirmed, keep asking for it.
  async plan() {
    const s = await this.get(), now = Date.now();
    const slow = s.card && s.card.step !== "ready" && (s.card.tries || 0) > 40;
    const at = s.lock === "locking" ? now + (slow ? 600e3 : 5000) : next(s, now);
    if (at) await this.ctx.storage.setAlarm(Math.max(at, now + 50));
  }
  async alarm() {
    let s = await this.get();
    if (!s) return;
    if (s.card && s.card.step !== "ready") { await this.make(); s = await this.get(); }
    if (s.lock === "locking" && (!s.card || s.card.step === "ready")) return this.card("freeze").then(() => this.plan());
    if (s.lock === "locking") return this.plan();
    await this.run({ t: "tick" });
  }
  async make() {
    const v = vibed(this.env), s = await this.get(), c = s.card;
    try {
      if (c.step === "issue") {
        const r = await v.issue(s.id, s.parent.name, c.gen), k = r.card || r;
        if (!k.id) throw new Error("No card yet");
        Object.assign(c, { id: k.id, last4: k.last4, step: "topup" }); await this.put(s);
        await this.env.HUB.get(this.env.HUB.idFromName("hub")).set("card:" + k.id, s.id);
      }
      if (c.step === "topup") { await v.topup(c.id, 15, s.id, c.gen); c.step = "activate"; await this.put(s); }
      if (c.step === "activate") {
        await v.activate(c.id).catch(() => {});
        const k = await v.get(c.id), d = k.card || k;
        c.last4 = d.last4 || c.last4; c.balance = d.balance_usd;
        if (d.activation_pending) throw new Error("Switching on");
        c.step = "ready"; delete c.error; await this.put(s);
      }
    } catch (e) {
      console.log("make", c.step, e.message);
      // The sandbox starts with $1,000 of test money. When visitors use it up, start it again.
      if (e.status === 402 && v.test) await this.env.HUB.get(this.env.HUB.idFromName("hub")).refill();
      if (e.status === 404) { s.card = { step: "issue", gen: (c.gen || 0) + 1 }; await this.put(s); return this.show(); }
      c.error = e.message; c.tries = (c.tries || 0) + 1; await this.put(s); }
    this.show();
  }
  // Try a payment. With a card, Vibed decides. Without one, only the lock is checked, and we say so.
  async pay(m) {
    const s = await this.get(), v = vibed(this.env);
    const amount = Math.min(40, Math.max(1, Number(m.amount) || 5)), where = String(m.where || "TEST SHOP").replace(/[^\w .&-]/g, "").slice(0, 24) || "TEST SHOP";
    if ((s.tries = (s.tries || 0) + 1) > 60) return { error: "Too many tries on this card." };
    if (!s.card) {
      const ok = s.lock === "open";
      await this.run({ t: "spent", ok, amount, where });
      return { ok, by: "lock" };
    }
    if (s.card.step !== "ready") return { error: "The card is still being made." };
    let ok = false, why;
    try {
      const r = await v.buy(s.card.id, amount, where), t = r.transaction || r.data || r;
      const st = String(t.status || t.outcome || "").toLowerCase();
      ok = !/declin|fail|reject/.test(st); why = t.decline_reason || st;
    } catch (e) {
      if (e.status === 404) { await this.renew(); return { error: "Making a new test card. Try again in a moment." }; }
      why = e.message;
    }
    await this.run({ t: "spent", ok, amount, where });
    v.get(s.card.id).then(async k => { const n = await this.get(); n.card.balance = (k.card || k).balance_usd; await this.put(n); this.show(); }).catch(() => {});
    return { ok, by: "vibed", why };
  }
  async money(m) {
    const s = await this.get(), v = vibed(this.env);
    if (!v || s.card?.step !== "ready") return { error: "No card connected yet." };
    try { const p = await v.checkout(s.card.id, Math.min(500, Math.max(9, Number(m.amount) || 20)), s.id); return { ok: true, url: p.checkout_url, usdc: p.pay_amount }; }
    catch (e) { return { error: e.message }; }
  }
  async hook(type, d) {
    if (type === "card.otp" && d.code) return this.run({ t: "code", code: d.code });
    if (type === "card.transaction") {
      const s = await this.get(), k = String(d.id || d.transaction_id || "");
      const kind = String(d.type || d.kind || "").toLowerCase(), st = String(d.status || "").toLowerCase();
      if (/top.?up|refund/.test(kind) || d.livemode === false || s.card?.step !== "ready" || (k && s.seen === k)) return;
      s.seen = k; await this.put(s);
      return this.run({ t: "spent", ok: !/declin|fail/.test(st), amount: Math.abs(d.amount_usd || 0), where: String(d.merchant || d.description || "a shop").slice(0, 40) });
    }
  }
  show() {
    for (const ws of this.ctx.getWebSockets()) {
      const role = ws.deserializeAttachment()?.role;
      if (role) try { ws.send(JSON.stringify({ v: view(this.s, role), now: Date.now() })); } catch {}
    }
  }

  // Telegram
  async tell({ to, msg, btn }) {
    const s = await this.get(), chat = s[to]?.chat;
    if (!chat || !this.env.TG_TOKEN) return;
    const b = (text, d) => ({ text, callback_data: d });
    const rows = btn === "yesno" ? [[b("Yes, open it", "yes:" + s.ask?.id), b("No", "no:" + s.ask?.id)]] : btn === "safe" ? [[b(`${s.parent.name} is safe`, "safe:")]] : btn === "lock" ? [[b("Lock it now", "lock:")]] : null;
    await tg(this.env, "sendMessage", { chat_id: chat, text: msg, ...(rows ? { reply_markup: { inline_keyboard: rows } } : {}) });
  }
  async join(key, chat) {
    const role = await this.role(key);
    if (!role) return null;
    const s = await this.get(); s[role].chat = chat; await this.put(s);
    return { role, parent: s.parent.name, family: s.family.name };
  }
  async chat(chat, m) {
    const s = await this.get(), role = s.family.chat === chat ? "family" : s.parent.chat === chat ? "parent" : s.backup?.chat === chat ? "backup" : null;
    if (!role) return "This chat is not linked. Open your Latch link again.";
    if (m.data) {
      const [t, id] = m.data.split(":");
      if (t === "call") {
        const p = s.pend; if (!p) return "Tell me again what you want to pay for.";
        delete s.pend; await this.put(s);
        if (p.done) return `Asked ${s.family.name}. Wait for a yes before you pay.`;
        const r = await this.from("parent", { t: "ask", ...p, onCall: id === "1" });
        return r.error || `Asked ${s.family.name}. Wait for a yes before you pay.`;
      }
      const r = await this.from(role, { t, id });
      return r.error || (t === "yes" ? ((await this.get()).ask ? "Your yes is in. One more is needed." : "Opened.") : t === "no" ? "Kept locked." : t === "safe" ? "Alarm cleared. Still locked." : "Locked.");
    }
    if (role !== "parent") return m.text === "/lock" ? (await this.from(role, { t: "lock" })).error || "Locked." : `You decide for ${s.parent.name}. Requests show up here with Yes and No.`;
    if (m.voice) {
      if (s.family.chat) await tg(this.env, "copyMessage", { chat_id: s.family.chat, from_chat_id: chat, message_id: m.message_id });
      s.pend = { what: "Voice note", amount: 0 };
    } else {
      const text = (m.text || "").slice(0, 140);
      if (!text || text[0] === "/") return `Type or say what you want to pay for. ${s.family.name} will answer.`;
      s.pend = { what: text, amount: Number(text.match(/\$\s?(\d+(\.\d+)?)/)?.[1] || 0) };
      if (s.word) for (const w of words(text)) if (same(await hmac(s.salt, w), s.word)) { await this.put(s); await this.from("parent", { t: "ask", what: text }); s.pend.done = true; break; }
    }
    await this.put({ ...(await this.get()), pend: s.pend });
    await tg(this.env, "sendMessage", { chat_id: chat, text: "Is someone on the phone telling you to pay this?", reply_markup: { inline_keyboard: [[{ text: "Yes", callback_data: "call:1" }, { text: "No", callback_data: "call:0" }]] } });
  }
}

// Shared index: which card and chat belong to which family, plus sign-up limits.
export class Hub extends DurableObject {
  set(k, v) { return this.ctx.storage.put(k, v); }
  look(k) { return this.ctx.storage.get(k); }
  async hit(ip) {
    const day = new Date().toISOString().slice(0, 10), h = new Date().toISOString().slice(0, 13);
    const [a, b] = [`n:${h}:${ip}`, `d:${day}`];
    const x = (await this.look(a)) || 0, y = (await this.look(b)) || 0;
    if (x >= 60 || y >= 3000) return false;
    await this.ctx.storage.put({ [a]: x + 1, [b]: y + 1 });
    return true;
  }
  async refill() {
    if (Date.now() - ((await this.look("refill")) || 0) < 120e3) return;
    await this.set("refill", Date.now());
    await vibed(this.env).reset().catch(e => console.log("refill", e.message));
  }
  async bot() {
    if (!this.env.TG_TOKEN) return null;
    const tag = (await hmac(this.env.TG_TOKEN, "tag")).slice(0, 12), old = await this.look("bot");
    if (old?.tag === tag) return old.name;
    const me = await tg(this.env, "getMe", {});
    if (!me.ok) return null;
    await tg(this.env, "setWebhook", { url: this.env.SITE + "/hook/telegram", secret_token: await hmac(this.env.TG_TOKEN, "hook"), allowed_updates: ["message", "callback_query"] });
    await this.set("bot", { tag, name: me.result.username });
    return me.result.username;
  }
}

export default {
  async fetch(req, env) {
    const u = new URL(req.url), p = u.pathname, hub = env.HUB.get(env.HUB.idFromName("hub"));
    const circle = id => env.CIRCLE.get(env.CIRCLE.idFromName(id));
    if (p === "/style.css") return file(css, "text/css");
    if (p === "/app.js") return file(js, "text/javascript");
    if (p === "/api/status") return json({ card: env.VIBED_KEY ? (env.VIBED_KEY.startsWith("vbd_test_") ? "vibed-test" : "live-key-not-used") : "none", telegram: await hub.bot().catch(() => null), codes: !!env.VIBED_WEBHOOK_SECRET });
    if (p === "/api/new" && req.method === "POST") {
      if (!(await hub.hit(req.headers.get("cf-connecting-ip") || "local"))) return json({ error: "Too many cards from here. Try again in an hour." }, 429);
      const b = await req.json().catch(() => ({})), name = (x, d) => String(x || d).replace(/[<>]/g, "").trim().slice(0, 24) || d;
      const id = rnd(5);
      return json(await circle(id).create({ id, parent: name(b.parent, "Mum"), family: name(b.family, "Ada"), word: String(b.word || "").slice(0, 24), mins: Number(b.mins), tz: String(b.tz || ""), rules: b.rules && typeof b.rules === "object" ? b.rules : undefined }));
    }
    const ws = p.match(/^\/ws\/([0-9a-f]{10})$/);
    if (ws) {
      if (req.headers.get("upgrade") !== "websocket" || (req.headers.get("origin") && new URL(req.headers.get("origin")).host !== u.host)) return json({ error: "No" }, 400);
      return circle(ws[1]).fetch(req);
    }
    const c = p.match(/^\/api\/c\/([0-9a-f]{10})$/);
    if (c && req.method === "POST") { const b = await req.json().catch(() => ({})); return json(await circle(c[1]).http(b.key, b.m)); }
    if (p === "/hook/vibed" && req.method === "POST") {
      const raw = await req.text();
      if (!env.VIBED_WEBHOOK_SECRET || !same(await hmac(env.VIBED_WEBHOOK_SECRET, raw), req.headers.get("x-vibed-signature"))) return json({ error: "Bad signature" }, 401);
      const e = JSON.parse(raw), d = e.data || {}, id = await hub.look("card:" + (d.card_id || d.id));
      if (id) await circle(id).hook(e.type, { ...d, livemode: e.livemode ?? d.livemode });
      return json({ ok: true });
    }
    if (p === "/hook/telegram" && req.method === "POST") {
      if (!env.TG_TOKEN || !same(await hmac(env.TG_TOKEN, "hook"), req.headers.get("x-telegram-bot-api-secret-token"))) return json({ error: "No" }, 401);
      const up = await req.json(), cb = up.callback_query, m = cb ? { data: cb.data } : up.message, chat = cb ? cb.message?.chat?.id : m?.chat?.id;
      if (!chat) return json({ ok: true });
      let out;
      const st = m.text?.match(/^\/start ([0-9a-f]{10})_([0-9a-f]{32})$/);
      if (st) {
        const j = await circle(st[1]).join(st[2], chat);
        if (j) await hub.set("chat:" + chat, st[1]);
        out = !j ? "That link does not work." : j.role !== "parent" ? `Linked. When ${j.parent} wants to pay, you answer here.` : `Hello ${j.parent}. Type or say what you want to pay for. ${j.family} will answer.`;
      } else {
        const id = await hub.look("chat:" + chat);
        out = id ? await circle(id).chat(chat, m) : `Set up a card first: ${env.SITE}/start`;
      }
      if (cb) await tg(env, "answerCallbackQuery", { callback_query_id: cb.id });
      if (out) await tg(env, "sendMessage", { chat_id: chat, text: out });
      return json({ ok: true });
    }
    if (p === "/" || p === "/start" || p === "/try" || p === "/family" || /^\/c\/[0-9a-f]{10}$/.test(p)) return file(html, "text/html");
    return Response.redirect(u.origin + "/", 302);
  }
};
