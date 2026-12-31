import { DurableObject } from "cloudflare:workers";
import { fresh, up, act, next, may, view, words, load, ceiling } from "./rules.js";
import { vibed, hmac, same, testFace } from "./vibed.js";
import { till } from "./till.js";
import { made, proved } from "./passkey.js";
import { newKeys, sane, send } from "./push.js";
import html from "./index.txt";
import css from "./style.txt";
import js from "./app.txt";
import shared from "./shared.txt";
import noble from "./noble.txt";
import sw from "./sw.txt";
import { icon } from "./icon.js";

const rnd = n => [...crypto.getRandomValues(new Uint8Array(n))].map(x => x.toString(16).padStart(2, "0")).join("");
const json = (o, status = 200) => Response.json(o, { status, headers: { "cache-control": "no-store" } });
const SEC = {
  "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "x-frame-options": "DENY",
  "content-security-policy": "default-src 'self'; img-src 'self' data: https://images.unsplash.com https://res.cloudinary.com/dgqd54pbl/; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; script-src 'self' https://cdn.jsdelivr.net; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'"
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
    // A card made earlier is waiting, already locked. Without one, make it now.
    const k = v?.test && await this.ready();
    if (k) s.card = k; else if (v?.test) { s.card = { step: "issue" }; s.lock = "locking"; }
    await this.put(s);
    if (s.card) await this.ctx.storage.setAlarm(Date.now());
    return { id: s.id, parent: s.parent.key, family: s.family.key };
  }
  async ready(gen = 0) {
    const k = await this.env.HUB.get(this.env.HUB.idFromName("hub")).take().catch(() => null);
    return k && { ...k, step: "ready", gen, check: true };
  }
  async role(key) {
    const s = await this.get();
    return !s ? null : same(key, s.parent.key) ? "parent" : same(key, s.family.key) ? "family" : s.backup && same(key, s.backup.key) ? "backup" : null;
  }
  // A new phone's link, before the card holder has agreed.
  async waiting(key) { const s = await this.get(); return !!s?.move && same(key, s.move.key); }
  soon() { return { wait: this.s.parent.name }; }
  async fetch() {
    const [a, b] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(b);
    return new Response(null, { status: 101, webSocket: a });
  }
  async webSocketMessage(ws, raw) {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (m.t === "hi") {
      const role = await this.role(m.key);
      if (!role && await this.waiting(m.key)) { ws.send(JSON.stringify(this.soon())); return ws.close(4000, "wait"); }
      if (!role) { ws.send(JSON.stringify({ gone: true })); return ws.close(4001, "no"); }
      ws.serializeAttachment({ role }); await this.wake();
      return ws.send(JSON.stringify({ v: view(await this.get(), role), now: Date.now() }));
    }
    const role = ws.deserializeAttachment()?.role;
    if (!role) return;
    ws.send(JSON.stringify({ r: await this.said(role, m) }));
  }
  async said(role, m) {
    if (["quote", "wallet", "allow", "allowed"].includes(m.t)) { if (!may[role].includes(m.t)) return { t: m.t, error: "You cannot do that." }; try { return { t: m.t, ...(await this[m.t](role, m)) }; } catch (e) { console.log(m.t, e.message); return { t: m.t, error: `${e.message}. The card is still locked.` }; } }
    if (m.t === "push") return { t: m.t, ...(await this.phone(role, m)) };
    if (m.t === "see") return { t: m.t, ...(await this.see(role)) };
    const r = m.t === "pay" ? await this.pay(m) : m.t === "money" && role === "family" ? await this.money(m) : await this.from(role, m);
    return { t: m.t, ...r };
  }
  // Same as the live connection, for networks that block it.
  async http(key, m) {
    const role = await this.role(key);
    if (!role) return await this.waiting(key) ? this.soon() : { gone: true };
    const r = m ? await this.said(role, m) : undefined; await this.wake();
    return { r, v: view(await this.get(), role), now: Date.now() };
  }
  webSocketClose(ws) { try { ws.close(); } catch {} }

  // An action from a person, on the web or in Telegram.
  async from(role, m) {
    if (!may[role].includes(m.t)) return { error: "You cannot do that." };
    const a = { t: m.t, id: m.id, by: role, mins: m.mins, rules: m.rules, what: m.what, amount: m.amount, day: m.day, name: m.name, text: m.text };
    if (m.t === "yes" && !(this.q?.id === m.id && this.q.role === role && m.sig)) {
      const n = await this.need(role, m.id); if (n.error) return n;
      if (n.usd) return { error: "Open Latch to say yes. The money comes from your wallet." };
    } else if (m.t === "yes") { this.go = { ...this.q, sig: String(m.sig) }; this.q = null; }
    if (m.t === "bill") { const s = await this.get(), b = s.bills.find(x => x.id === m.id), add = b && this.pays(s) && s.lock === "locked" ? load(await this.balance(), b.amount) : 0; if (add && !(s.wal.family?.allow > add * 1.04 + .2)) return { error: `It cannot open right now. Ask ${s.family.name}.` }; }
    if (m.t === "addbill") a.id = rnd(4);
    if (m.t === "backup") { a.key = rnd(16); const r = await this.run(a); return r.error ? r : { ok: true, key: a.key }; }
    if (m.t === "warn") a.id = rnd(4);
    if (m.t === "move") { a.key = rnd(16); if (this.env.MOVE_WAIT) a.wait = Number(this.env.MOVE_WAIT); const r = await this.run(a); return r.error ? r : { ok: true, key: a.key }; }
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
    for (const f of fx) if (f.drop) await this.drop(f.drop);
    for (const f of fx) if (f.card) await this.card(f.card);
    await this.plan();
    return { ok: true };
  }
  // The old phone is out: its screen, its alerts and anything it was about to sign.
  async drop(role) {
    this.q = this.go = this.al = null;
    for (const ws of this.ctx.getWebSockets()) if (ws.deserializeAttachment()?.role === role) try { ws.send(JSON.stringify({ gone: true })); ws.close(4001, "moved"); } catch {}
    const p = (await this.ctx.storage.get("push")) || {}; p[role] = []; await this.ctx.storage.put("push", p);
  }
  async phone(role, m) {
    const p = (await this.ctx.storage.get("push")) || {}, sub = sane(m.sub, this.env.PUSH_TEST); if (!sub) return { error: "This phone's alerts are not supported." };
    p[role] = (p[role] || []).filter(x => x.endpoint !== sub.endpoint); if (!m.off) p[role] = [sub, ...p[role]].slice(0, 4);
    await this.ctx.storage.put("push", p); return { ok: true, on: !m.off };
  }
  async ring(to, msg, btn) {
    const p = await this.ctx.storage.get("push"), l = p?.[to]; if (!l?.length) return;
    const v = await this.env.HUB.get(this.env.HUB.idFromName("hub")).vapid(), [title, ...rest] = msg.split("\n\n"), s = await this.get();
    const text = JSON.stringify({ title: title.slice(0, 180), body: rest.join("\n").slice(0, 500), url: "/c/" + s.id, tag: s.id, keep: btn === "yesno" || btn === "safe" });
    for (const sub of l) {
      const st = await send(v, sub, text, this.env.SITE).catch(e => (console.log("push", e.message), 0));
      if (st === 404 || st === 410) { const n = (await this.ctx.storage.get("push")) || {}; n[to] = (n[to] || []).filter(x => x.endpoint !== sub.endpoint); await this.ctx.storage.put("push", n); }
    }
  }
  async card(cmd) {
    const s = await this.get(), v = vibed(this.env);
    try {
      if (v && s.card) {
        if (s.card.step !== "ready") throw new Error("Card not ready");
        if (cmd === "unfreeze") await this.fund();
        // Someone may have locked it, or used the secret word, while the money was moving.
        if (cmd === "unfreeze" && (await this.get()).lock !== "opening") return;
        await v[cmd](s.card.id);
      }
      await this.run({ t: cmd === "freeze" ? "locked" : "opened" });
    } catch (e) {
      console.log(cmd, e.message);
      if (cmd === "unfreeze") await this.run({ t: "openfail", why: e.say });
      if (e.status === 404) await this.renew();
    }
  }
  // Pay on yes. The money stays in the family's own wallet until they say yes to one amount.
  // Solana devnet moves it, then Vibed's sandbox loads the card.
  pays(s) { return s.rules.pay && s.card?.step === "ready" && !!vibed(this.env)?.test; }
  sol() { return this.env.HUB.get(this.env.HUB.idFromName("sol")); }
  async balance() {
    let s = await this.get(); try { const k = await vibed(this.env).get(s.card.id); s = await this.get(); s.card.balance = (k.card || k).balance_usd ?? s.card.balance; await this.put(s); }
    catch (e) { if (e.status === 404) { await this.renew(); throw new Error("Making a new test card. Try again in a moment"); } throw e; }
    return s.card.balance || 0;
  }
  // What this yes would add to the card. 0 when it needs nothing, or when it is only the first of two.
  async need(role, id) {
    const s = await this.get(), d = act(s, { t: "yes", id, by: role }, Date.now());
    if (d.error) return { error: d.error };
    return { usd: d.s.lock === "opening" && this.pays(s) && s.ask.amount ? load(await this.balance(), s.ask.amount) : 0 };
  }
  async wallet(role, m) {
    const s = await this.get(), old = s.wal[role]; if (!this.pays(s)) return { ok: true };
    if (old?.pub !== m.pub && (s.wals = (s.wals || 0) + 1) > 8) return { error: "Too many wallets on this card" };
    const r = await this.sol().sol("open", String(m.pub), Number(m.need) || 0), n = await this.get();
    n.wal[role] = { ...(old?.pub === m.pub ? old : {}), pub: String(m.pub), usd: r.usd }; await this.put(n); this.show(); return { ok: true };
  }
  async quote(role, m) {
    const n = await this.need(role, m.id); if (n.error) return { error: n.error }; if (!n.usd) return { ok: true, id: m.id };
    const s = await this.get(); if ((s.quotes = (s.quotes || 0) + 1) > 200) return { error: "Too many tries on this card" };
    const p = await vibed(this.env).checkout(s.card.id, n.usd, s.id), total = Math.round(Number(p.pay_amount || p.amount_usd || n.usd) * 100) / 100;
    if (!(total >= n.usd && total <= n.usd * 1.1 + 1)) return { error: "Vibed's price looks wrong" };
    await this.wallet(role, { pub: m.pub, need: total });
    const q = await this.sol().sol("quote", String(m.pub), total, "Latch " + rnd(6));
    this.q = { role, id: m.id, usd: n.usd, total, pay: p.id, q }; return { ok: true, id: m.id, q, usd: n.usd, total };
  }
  async allow(role, m) {
    const s = await this.get(); if (!this.pays(s)) return { ok: true };
    const total = ceiling(s.bills); await this.wallet(role, { pub: m.pub });
    const q = await this.sol().sol("quote", String(m.pub), total, "Latch bills " + rnd(6), "allow"); this.al = { q, total }; return { ok: true, q, total };
  }
  async allowed(role, m) {
    const a = this.al; if (!a || !m.sig) return { error: "Sign it again" }; this.al = null;
    await this.sol().sol("settle", a.q, String(m.sig));
    const s = await this.get(); s.wal.family = { ...s.wal.family, pub: a.q.wallet, allow: a.total }; await this.put(s); this.show(); return { ok: true, total: a.total };
  }
  async step(x) { const s = await this.get(); s.step = x; await this.put(s); this.show(); }
  async fund() {
    const v = vibed(this.env), s = await this.get(); let g = this.go; this.go = null;
    const bill = s.now?.bill, add = bill && this.pays(s) ? load(await this.balance(), s.now.amount) : 0;
    if (!g && !add) return;
    const fail = m => { throw Object.assign(new Error(m), { say: m }); };
    if (add) { const p = await v.checkout(s.card.id, add, s.id); g = { role: "family", usd: add, total: Math.round(Number(p.pay_amount || add) * 100) / 100, pay: p.id }; }
    const w = s.wal[g.role], whose = g.role === "backup" ? s.backup?.name : s.family.name, before = s.card.balance || 0;
    await this.step("solana");
    let sig; try { sig = g.q ? await this.sol().sol("settle", g.q, g.sig) : await this.sol().sol("pull", w.pub, g.total, "Latch bill " + rnd(6)); } catch (e) { fail(e.message); }
    { const n = await this.get(), o = n.wal[g.role]; if (o) { o.usd = Math.round((o.usd - g.total) * 100) / 100; if (bill) o.allow -= g.total; } await this.put(n); }
    await this.run({ t: "paid", usd: g.total, sig, whose }); await this.step("card");
    try {
      await v.paid(g.pay);
      for (let i = 0; ; i++) { if ((await this.balance()) >= before + g.usd - .01) break; if (i > 24) throw new Error("slow"); await new Promise(r => setTimeout(r, 1000)); }
    } catch (e) {
      console.log("load", e.message);
      const back = await this.sol().sol("refund", g.q?.wallet || w.pub, g.total, "Latch refund " + rnd(6)).catch(() => null);
      if (back) { const n = await this.get(), o = n.wal[g.role]; if (o) o.usd = Math.round((o.usd + g.total) * 100) / 100; await this.put(n); await this.run({ t: "back", usd: g.total, sig: back, whose }); }
      fail("Vibed did not load the card");
    }
    await this.step("open");
  }
  // A test card disappears when the sandbox starts again. Make another. It stays locked meanwhile.
  async renew() {
    const s = await this.get();
    const gen = (s.card.gen || 0) + 1; s.card = await this.ready(gen) || { step: "issue", gen }; s.lock = "locking"; s.until = 0; s.now = null;
    await this.put(s); this.show(); await this.ctx.storage.setAlarm(Date.now());
  }
  // Fail closed: while a lock is not confirmed, keep asking for it.
  async plan() {
    const s = await this.get(), now = Date.now();
    const slow = s.card && s.card.step !== "ready" && (s.card.tries || 0) > (Number(this.env.SLOW_AFTER) || 40);
    const at = s.lock === "locking" ? now + (slow ? 600e3 : 5000) : next(s, now);
    if (at) await this.ctx.storage.setAlarm(Math.max(at, now + 50));
  }
  // Someone is looking at a card that is not made yet. Do not leave it in the long wait.
  async wake() {
    const s = await this.get(), now = Date.now();
    if (!s?.card || s.card.step === "ready" || now - (this.woke || 0) < 10e3) return;
    this.woke = now;
    if (!((await this.ctx.storage.getAlarm()) < now + 6000)) await this.ctx.storage.setAlarm(now);
  }
  async alarm() {
    let s = await this.get();
    if (!s) return;
    if (s.card && s.card.step !== "ready") { await this.make(); s = await this.get(); }
    // A card that was waiting may have gone in a restart. Look once, before anyone needs it.
    if (s.card?.check) {
      const id = s.card.id, gone = await vibed(this.env).get(id).then(() => false, e => e.status === 404);
      s = await this.get(); if (s.card.id === id) { if (gone) return this.renew(); delete s.card.check; await this.put(s); }
    }
    if (s.lock === "locking" && (!s.card || s.card.step === "ready")) return this.card("freeze").then(() => this.plan());
    if (s.lock === "locking") return this.plan();
    await this.run({ t: "tick" });
  }
  async make() {
    const v = vibed(this.env), { id, parent, owner, card } = await this.get(), c = { ...card };
    // Only the card part is written back, so an ask or an alarm that arrives meanwhile is kept.
    const keep = async () => { const n = await this.get(); n.card = { ...c }; await this.put(n); };
    try {
      if (c.step === "issue") {
        const r = await v.issue(id, owner || parent.name, c.gen), k = r.card || r;
        if (!k.id) throw new Error("No card yet");
        Object.assign(c, { id: k.id, last4: k.last4, step: "topup" }); await keep();
      }
      // The smallest first load. After that, each yes adds only what was approved.
      if (c.step === "topup") {
        await v.topup(c.id, 5, id, c.gen).catch(e => { if (e.status !== 400) throw e; return v.topup(c.id, 10, id, "b" + (c.gen || "")); });
        c.step = "activate"; await keep();
      }
      if (c.step === "activate") {
        await v.activate(c.id).catch(() => {});
        const k = await v.get(c.id), d = k.card || k;
        c.last4 = d.last4 || c.last4; c.balance = d.balance_usd;
        if (d.activation_pending) throw new Error("Switching on");
        c.step = "ready"; delete c.error; await keep();
      }
    } catch (e) {
      console.log("make", c.step, e.message);
      // The sandbox has $1,000 of test money and room for 50 cards. When visitors use either up, start it again.
      // A new number for the next try, so Vibed does not repeat its old answer.
      if (v.test && (e.status === 402 || (c.step === "issue" && /open cards|or reset/i.test(e.message)))) {
        await this.env.HUB.get(this.env.HUB.idFromName("hub")).refill(); c.gen = (c.gen || 0) + 1; c.tries = Math.min(c.tries || 0, 20);
      }
      if (e.status === 404) { for (const k in c) if (k !== "gen") delete c[k]; Object.assign(c, { step: "issue", gen: (c.gen || 0) + 1 }); await keep(); return this.show(); }
      c.error = e.message; c.tries = (c.tries || 0) + 1; await keep();
    }
    this.show();
  }
  // Try a payment. With a card, Vibed decides. Without one, only the lock is checked, and we say so.
  async pay(m) {
    const s = await this.get(), v = vibed(this.env);
    const amount = Math.min(200, Math.max(1, Number(m.amount) || 5)), where = String(m.where || "TEST SHOP").replace(/[^\w .&-]/g, "").slice(0, 24) || "TEST SHOP";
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
  // The back of the card. Only for the person whose card it is, and only while a yes is open. It goes straight to that one screen.
  async see(role) {
    if (!may[role].includes("see")) return { error: "Only the person who holds the card can see this." };
    const open = s => s.lock === "open" && !s.held && s.card?.step === "ready", shut = { error: "The numbers show after a yes." }, s = await this.get(), v = vibed(this.env);
    if (!v || !open(s)) return shut;
    if (this.looks?.until !== s.until) this.looks = { until: s.until, n: 0 };
    if (++this.looks.n > 6) return { error: "Too many looks. Ask again for the next payment." };
    let k; try { k = await v.reveal(s.card.id); } catch (e) { return { error: e.status === 503 || e.status === 409 ? "Not ready yet. Try again in a moment." : "The numbers did not load. Try again." }; }
    const n = await this.get(); if (!open(n)) return shut;
    if (!n.now?.saw) await this.run({ t: "saw" });
    if (v.test && /^0{12}/.test(k.number || "")) return { ok: true, test: true, ...(await testFace(`${s.id}.${s.card.id}`, s.card.last4)), expiry: String(k.expiry || "") };
    if (k.number && k.cvv) return { ok: true, number: String(k.number).replace(/\D/g, ""), cvv: String(k.cvv), expiry: String(k.expiry || "") };
    return /^https:\/\//.test(k.details_url || "") ? { ok: true, url: k.details_url } : { error: "The numbers did not load. Try again." };
  }
  async money(m) {
    const s = await this.get(), v = vibed(this.env);
    if (!v || s.card?.step !== "ready") return { error: "No card connected yet." };
    try { const p = await v.checkout(s.card.id, Math.min(500, Math.max(9, Number(m.amount) || 20)), s.id); return { ok: true, url: p.checkout_url, usdc: p.pay_amount }; }
    catch (e) { return { error: e.message }; }
  }
  show() {
    for (const ws of this.ctx.getWebSockets()) {
      const role = ws.deserializeAttachment()?.role;
      if (role) try { ws.send(JSON.stringify({ v: view(this.s, role), now: Date.now() })); } catch {}
    }
  }

  // Telegram
  async tell({ to, msg, btn }) {
    await this.ring(to, msg, btn).catch(e => console.log("ring", e.message));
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
    if (Date.now() - ((await this.look("refill")) || 0) < (Number(this.env.REFILL_WAIT) || 120e3)) return;
    await this.set("refill", Date.now());
    await vibed(this.env).reset().catch(e => console.log("refill", e.message));
    await this.set("stock", []); await this.stock();
  }
  // A few test cards made ahead: loaded and locked, so a new account has one at once.
  async take() {
    const l = (await this.look("stock")) || [], k = l.shift();
    if (k) await this.set("stock", l);
    await this.stock(); return k;
  }
  want() { return vibed(this.env)?.test ? Number(this.env.STOCK ?? 5) : 0; }
  async stock(ms = 50) { if (((await this.look("stock")) || []).length < this.want()) await this.ctx.storage.setAlarm(Date.now() + ms); }
  async alarm() {
    const v = vibed(this.env), n = ((await this.look("stock")) || []).length, era = await this.look("refill"), ref = "stock-" + rnd(5);
    if (n >= this.want()) return;
    try {
      const r = await v.issue(ref, "Latch"), id = (r.card || r).id;
      await v.topup(id, 5, ref); await v.activate(id).catch(() => {});
      const g = await v.get(id), d = g.card || g; if (d.activation_pending) throw new Error("Switching on");
      await v.freeze(id);
      if (era === await this.look("refill")) await this.set("stock", [...((await this.look("stock")) || []), { id, last4: d.last4, balance: d.balance_usd }]);
      this.bad = 0; await this.stock();
    } catch (e) {
      console.log("stock", e.message);
      if (!n && (e.status === 402 || /open cards|or reset/i.test(e.message))) await this.refill();
      await this.stock(Math.min(600e3, 5e3 * 2 ** (this.bad = (this.bad || 0) + 1)));
    }
  }
  // Everything that touches Solana runs here, one place for the whole site.
  async sol(op, ...a) {
    if (op === "open") { const d = "w:" + new Date().toISOString().slice(0, 10), k = "seen:" + a[0]; if (!(await this.look(k))) { const n = (await this.look(d)) || 0; if (n >= 400) throw new Error("No more test wallets today"); await this.ctx.storage.put({ [d]: n + 1, [k]: 1 }); } }
    return till(this.env, this.ctx.storage)[op](...a);
  }
  async tally(ip) {
    const k = `t:${new Date().toISOString().slice(0, 13)}:${ip}`, x = (await this.look(k)) || 0; if (x >= 40) return;
    await this.ctx.storage.put({ [k]: x + 1, checks: ((await this.look("checks")) || 0) + 1 });
  }
  async vapid() { let v = await this.look("vapid"); if (!v) await this.set("vapid", v = await newKeys()); return v; }

  // Fingerprint sign-in. Runs in its own instance. The vault is whatever the phone saved, locked on the phone when it can be.
  async keys(op, m, origin, ip) {
    try {
      if (op === "start") {
        const k = `k:${new Date().toISOString().slice(0, 13)}:${ip}`, x = (await this.look(k)) || 0; if (x >= 60) throw new Error("Too many tries. Wait an hour");
        for (const [c, at] of await this.ctx.storage.list({ prefix: "ch:", limit: 60 })) if (Date.now() - at > 300e3) await this.ctx.storage.delete(c);
        const c = rnd(32); await this.ctx.storage.put({ [k]: x + 1, ["ch:" + c]: Date.now() }); return { challenge: c };
      }
      const id = String(m.id || ""), at = "pk:" + id; if (!/^[\w-]{16,700}$/.test(id)) throw new Error("That key looks wrong");
      if (String(m.vault || "").length > 9000) throw new Error("Too much to save");
      if (op === "new" || op === "in") {
        const c = "ch:" + m.challenge, when = await this.look(c); await this.ctx.storage.delete(c);
        if (!when || Date.now() - when > 300e3) throw new Error("That took too long. Try again");
        // The phone signs the challenge as bytes, so it comes back in its own spelling.
        const said = btoa(String(m.challenge).match(/../g).map(h => String.fromCharCode(parseInt(h, 16))).join("")).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
        const token = rnd(24), mark = await hmac("latch token", token);
        if (op === "new") { if (await this.look(at)) throw new Error("Already saved"); await this.set(at, { ...(await made(m, said, origin)), vault: String(m.vault || ""), marks: [mark] }); return { token }; }
        const r = await this.look(at); if (!r) throw new Error("Latch does not know this fingerprint. Set up a card first");
        await proved(m, r, said, origin);
        await this.set(at, { ...r, marks: [mark, ...r.marks].slice(0, 6) }); return { token, vault: r.vault };
      }
      const r = await this.look(at), mark = await hmac("latch token", String(m.token || "")); if (!r || !r.marks.some(x => same(x, mark))) return { error: "Sign in again", out: true };
      if (op === "get") return { vault: r.vault };
      if (op === "save") { await this.set(at, { ...r, vault: String(m.vault || "") }); return { ok: true }; }
      if (op === "drop") { await this.ctx.storage.delete(at); return { ok: true }; }
      throw new Error("Unknown");
    } catch (e) { return { error: e.message + "." }; }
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
    if (p === "/noble.js") return file(noble, "text/javascript");
    if (p === "/shared.js") return file(shared, "text/javascript");
    if (p === "/app.js") return file(js, "text/javascript");
    if (p === "/sw.js") return file(sw, "text/javascript");
    if (p === "/app.webmanifest") return file(JSON.stringify({ name: "Latch", short_name: "Latch", description: "A virtual card that stays locked until you say yes.", id: "/family", start_url: "/family", scope: "/", display: "standalone", background_color: "#eaeae7", theme_color: "#0c0c0d", icons: [192, 512].flatMap(n => ["any", "maskable"].map(purpose => ({ src: `/icon-${n}.png`, sizes: `${n}x${n}`, type: "image/png", purpose }))) }), "application/manifest+json");
    const ic = p.match(/^\/icon-(180|192|512|96)\.png$/); if (ic) return new Response(await icon(+ic[1]), { headers: { "content-type": "image/png", "cache-control": "public, max-age=86400" } });
    if (p === "/api/push") return json({ key: (await hub.vapid()).pub });
    const kk = p.match(/^\/api\/key\/(start|new|in|get|save|drop)$/);
    if (kk && req.method === "POST") { const o = req.headers.get("origin"); if (o && o !== u.origin) return json({ error: "No" }, 400); return json(await env.HUB.get(env.HUB.idFromName("keys")).keys(kk[1], await req.json().catch(() => ({})), u.origin, req.headers.get("cf-connecting-ip") || "local")); }
    if (p === "/api/status") return json({ card: env.VIBED_KEY ? (env.VIBED_KEY.startsWith("vbd_test_") ? "vibed-test" : "live-key-not-used") : "none", telegram: await hub.bot().catch(() => null), checks: (await hub.look("checks")) || 0, solana: { net: "devnet", ...(await env.HUB.get(env.HUB.idFromName("sol")).sol("info")) } });
    // Counts that a check happened. The message itself never leaves the phone.
    if (p === "/api/checked" && req.method === "POST") { await hub.tally(req.headers.get("cf-connecting-ip") || "local"); return json({ ok: true }); }
    if (p === "/check") return file(html.replace(/(<title>|og:title" content=")[^<"]*/g, "$1Is this a scam? Check a message.").replace(/((?:name="description"|og:description") content=")[^"]*/g, "$1Paste a message and see the warning signs. No sign-up. It stays on your phone."), "text/html");
    if (p === "/api/new" && req.method === "POST") {
      if (!(await hub.hit(req.headers.get("cf-connecting-ip") || "local"))) return json({ error: "Too many cards from here. Try again in an hour." }, 429);
      const b = await req.json().catch(() => ({})), name = (x, d) => String(x || d).replace(/[<>]/g, "").trim().slice(0, 24) || d;
      const id = rnd(5);
      return json(await circle(id).create({ id, parent: name(b.parent, "Grace"), owner: String(b.owner || ""), family: name(b.family, "Ada"), word: String(b.word || "").slice(0, 24), mins: Number(b.mins), tz: String(b.tz || ""), rules: b.rules && typeof b.rules === "object" ? b.rules : undefined }));
    }
    const ws = p.match(/^\/ws\/([0-9a-f]{10})$/);
    if (ws) {
      if (req.headers.get("upgrade") !== "websocket" || (req.headers.get("origin") && new URL(req.headers.get("origin")).host !== u.host)) return json({ error: "No" }, 400);
      return circle(ws[1]).fetch(req);
    }
    const c = p.match(/^\/api\/c\/([0-9a-f]{10})$/);
    if (c && req.method === "POST") { const b = await req.json().catch(() => ({})); return json(await circle(c[1]).http(b.key, b.m)); }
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
