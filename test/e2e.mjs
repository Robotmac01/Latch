// Runs the built Worker against stand-ins for Vibed and Telegram. Used only in tests.
import { createServer } from "node:http";
import { createHmac } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import assert from "node:assert/strict";
const calls = [], cards = {}, sent = []; let failFreeze = 0, broke = false, made = 0;
createServer((q, r) => { let b = ""; q.on("data", d => b += d).on("end", () => {
  const j = b ? JSON.parse(b) : {}, out = (o, c = 200) => { r.writeHead(c, { "content-type": "application/json" }); r.end(JSON.stringify(o)); };
  if (q.url.startsWith("/bot")) { const m = q.url.split("/").pop(); sent.push([m, j]); return out(m === "getMe" ? { ok: true, result: { username: "latch_test_bot" } } : { ok: true }); }
  calls.push(q.method + " " + q.url);
  if (q.url === "/sandbox/reset") { broke = false; for (const k in cards) delete cards[k]; return out({ ok: true }); }
  if (q.url === "/cards") { if (broke) return out({ error: { message: "INSUFFICIENT_BALANCE" } }, 402); const id = "c" + ++made; cards[id] = { id, last4: "424" + made, balance_usd: 0, frozen: false }; return out({ card: cards[id] }); }
  const [, , id, op] = q.url.split("/"), c = cards[q.url.includes("sandbox") ? q.url.split("/")[3] : id];
  if (!c) return out({ error: { message: "No such card" } }, 404);
  if (/topup$/.test(q.url)) { c.balance_usd += j.amount; return out({ status: "processing" }); }
  if (/unfreeze$/.test(q.url)) { c.frozen = false; return out({ status: "active" }); }
  if (/freeze$/.test(q.url)) { if (failFreeze-- > 0) return out({ error: "busy" }, 503); c.frozen = true; return out({ status: "frozen" }); }
  if (/transactions$/.test(q.url)) { if (!c.frozen) c.balance_usd -= j.amount_usd; return out(c.frozen ? { status: "declined", decline_reason: "card frozen" } : { status: "approved" }); }
  out(c || {});
}); }).listen(8799);
const w = spawn("npx", ["wrangler", "dev", "--port", "8798", "--persist-to", mkdtempSync("/tmp/latch-"), "--var", "VIBED_KEY:vbd_test_x", "VIBED_URL:http://127.0.0.1:8799", "VIBED_WEBHOOK_SECRET:s3", "TG_TOKEN:t0k", "TG_URL:http://127.0.0.1:8799"], { stdio: "pipe", detached: true });
let logs = ""; w.stdout.on("data", d => logs += d); w.stderr.on("data", d => logs += d);
const U = "http://127.0.0.1:8798", wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (f, what, ms = 15000) => { for (const t = Date.now(); Date.now() - t < ms; await wait(60)) { const x = await f(); if (x) return x; } throw new Error("Timed out: " + what); };
const ok = t => console.log("ok  " + t);
try {
  await until(() => fetch(U).then(r => r.ok).catch(() => 0), "server", 60000);
  const c = await (await fetch(U + "/api/new", { method: "POST", body: JSON.stringify({ parent: "Mum", family: "Ada", word: "Kettle", mins: 1, tz: "UTC" }) })).json();
  const join = key => { const s = new WebSocket(`ws://127.0.0.1:8798/ws/${c.id}`), o = { r: [], send: m => s.send(JSON.stringify(m)) }; s.onopen = () => o.send({ t: "hi", key }); s.onmessage = e => { const m = JSON.parse(e.data); if (m.v) o.v = m.v; if (m.r) o.r.push(m.r); if (m.gone) o.gone = 1; }; return o; };
  const bad = join("0".repeat(32)); await until(() => bad.gone, "wrong key refused"); ok("a wrong key gets nothing");
  const mum = join(c.parent), ada = join(c.family);
  await until(() => mum.v?.lock === "locked" && mum.v.card.ready, "card made and locked"); assert.ok(cards.c1.frozen); ok("card is made, loaded and frozen before anyone uses it");
  const http = (key, m) => fetch(`${U}/api/c/${c.id}`, { method: "POST", body: JSON.stringify({ key, m }) }).then(r => r.json());
  assert.ok((await http("0".repeat(32))).gone); assert.ok((await http(c.parent, { t: "yes", id: "x" })).r.error); assert.equal((await http(c.family)).v.role, "family"); ok("works, with the same rules, when live connections are blocked");
  const pay = async () => { const n = mum.r.length; mum.send({ t: "pay", amount: 5 }); return until(() => mum.r[n], "pay"); };
  assert.equal((await pay()).ok, false); ok("paying while locked is declined by the card");
  mum.send({ t: "yes", id: "x" }); await until(() => mum.r.some(r => r.t === "yes" && r.error), "refused"); ok("she cannot say yes to herself");
  mum.send({ t: "ask", what: "Light bill, urgent", amount: 5 }); await until(() => ada.v.ask, "ask");
  assert.equal(ada.v.ask.signs.length, 1); assert.equal(mum.v.ask.signs, undefined); ok("the warning reaches family only");
  ada.send({ t: "yes", id: ada.v.ask.id }); await until(() => mum.v.lock === "open", "open"); assert.equal(cards.c1.frozen, false); ok("yes unfreezes the card on both screens");
  failFreeze = 1; assert.equal((await pay()).ok, true); await until(() => mum.v.lock === "locked", "relock"); assert.ok(cards.c1.frozen); ok("one payment, then locked again, even when the first freeze fails");
  assert.equal((await pay()).ok, false); ok("the second payment is declined");
  mum.send({ t: "ask", what: "Money for the kettle" }); await until(() => ada.v.held, "alarm");
  assert.ok(!JSON.stringify(mum.v).match(/held|secret/)); ada.send({ t: "yes", id: ada.v.ask.id }); await until(() => ada.r.some(r => r.t === "yes" && r.error), "held"); ok("secret word: alarm for family, normal screen for her, no yes possible");
  ada.send({ t: "safe" }); await until(() => !ada.v.held, "safe");
  const ev = JSON.stringify({ type: "card.otp", data: { card_id: "c1", code: "419027" } }), hook = sig => fetch(U + "/hook/vibed", { method: "POST", body: ev, headers: { "x-vibed-signature": sig } });
  assert.equal((await hook("00")).status, 401); await hook(createHmac("sha256", "s3").update(ev).digest("hex")); await until(() => ada.v.code === "419027", "code"); assert.ok(!JSON.stringify(mum.v).includes("419027")); ok("signed codes reach family only, forged ones are refused");
  const got = async (who, m) => { const n = who.r.length; who.send(m); return until(() => who.r.slice(n).find(r => r.t === m.t), m.t); };
  assert.ok((await got(mum, { t: "rules", rules: { two: 0 } })).error); const { key } = await got(ada, { t: "backup", name: "Tobi" }); const tobi = join(key); await until(() => tobi.v?.role === "backup", "second person");
  assert.ok((await got(tobi, { t: "rules", rules: { two: 0 } })).error); ok("a second person can join, and only family sets the rules");
  await got(mum, { t: "ask", what: "Fridge", amount: 120 }); await until(() => tobi.v.ask && ada.v.ask?.two, "both asked"); const id = ada.v.ask.id;
  await got(ada, { t: "yes", id }); await until(() => tobi.v.ask.yes.length === 1, "first yes"); assert.ok(cards.c1.frozen); await got(tobi, { t: "yes", id }); await until(() => mum.v.lock === "open", "two yeses"); assert.equal(cards.c1.frozen, false); ok("$120 opens only after two people say yes");
  await got(mum, { t: "lock" }); await until(() => mum.v.lock === "locked", "lock");
  const day = +new Date().toLocaleDateString("en-GB", { day: "numeric", timeZone: "UTC" });
  { await got(ada, { t: "addbill", what: "Light", amount: 5, day: Math.min(28, day) }); await until(() => mum.v.due.length, "bill due"); await got(mum, { t: "bill", id: mum.v.due[0].id }); await until(() => mum.v.lock === "open", "bill opens"); assert.equal((await pay()).ok, true); await until(() => mum.v.lock === "locked" && !mum.v.due.length, "bill used"); ok("a regular bill opens once without a new yes"); }
  await got(ada, { t: "rules", rules: { day: 10 } }); await got(mum, { t: "ask", what: "Shoes", amount: 40 }); await until(() => ada.v.ask, "ask"); assert.match((await got(ada, { t: "yes", id: ada.v.ask.id })).error, /daily limit/); await got(ada, { t: "rules", rules: { day: 0 } }); await got(ada, { t: "no", id: ada.v.ask.id }); ok("the daily limit holds against a yes");
  await fetch(U + "/api/status"); const sec = sent.find(x => x[0] === "setWebhook")[1].secret_token, tg = b => fetch(U + "/hook/telegram", { method: "POST", body: JSON.stringify(b), headers: { "x-telegram-bot-api-secret-token": sec } });
  const say = (id, text) => tg({ message: { chat: { id }, text, message_id: 1 } }), tap = (id, data) => tg({ callback_query: { id: "1", data, message: { chat: { id } } } });
  await say(1, `/start ${c.id}_${c.parent}`); await say(2, `/start ${c.id}_${c.family}`); await until(() => ada.v.lock === "locked", "locked"); await say(1, "Shoes $12"); await tap(1, "call:0");
  const m = await until(() => sent.find(x => x[1].chat_id === 2 && x[1].reply_markup), "Telegram ask"); await tap(2, m[1].reply_markup.inline_keyboard[0][0].callback_data);
  await until(() => mum.v.lock === "open", "Telegram yes"); ok("ask and answer work in Telegram");
  await got(mum, { t: "lock" }); await until(() => mum.v.lock === "locked", "locked");
  await got(mum, { t: "ask", what: "Transfer", amount: 5, onCall: true }); await until(() => ada.v.ask, "ask"); assert.match((await got(ada, { t: "yes", id: ada.v.ask.id })).error, /Cooling off/); assert.ok(!JSON.stringify(mum.v).match(/cool/i)); await got(ada, { t: "no", id: ada.v.ask.id }); await until(() => ada.v.stops.length, "counted"); ok("someone on the phone: nobody can open it, and a no is counted as stopped");
  broke = true; const d = await (await fetch(U + "/api/new", { method: "POST", body: JSON.stringify({ parent: "Dad", family: "Ada" }) })).json(), dad = async m => (await fetch(`${U}/api/c/${d.id}`, { method: "POST", body: JSON.stringify({ key: d.parent, m }) })).json();
  await until(async () => (await dad()).v.card.ready, "refill", 25000); ok("when the test money runs out it starts again by itself");
  assert.ok((await pay()).error); await until(() => mum.v.card.ready && mum.v.lock === "locked", "renewed", 25000); assert.equal(mum.v.card.last4, "4243"); assert.equal((await pay()).ok, false); ok("older cards are made again, and stay locked");
  if (process.argv[2] === "--time") { await until(() => ada.v.lock === "locked", "x"); await until(() => mum.v.lock === "locked", "timer", 70000); ok("locks by itself after 1 minute"); }
  console.log("all good");
} catch (e) { console.error(e, logs.slice(-1500)); process.exitCode = 1; }
finally { try { process.kill(-w.pid); } catch {} process.exit(); }
