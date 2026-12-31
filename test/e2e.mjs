// Runs the built Worker against stand-ins for Vibed and Telegram. Used only in tests.
import { createServer } from "node:http";
import { createECDH, randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import assert from "node:assert/strict";
import { chain } from "./chain.mjs";
import { newSeed, address, sign, order, ata } from "../src/solana.js";
const sol = chain(), bills = {}; let stall = 0, held = 0;
const pushed = [], calls = [], cards = {}, sent = []; let failFreeze = 0, broke = false, full = false, down = false, made = 0, shown = 0, keys = [], zeros = false;
createServer((q, r) => { let b = ""; q.on("data", d => b += d).on("end", () => {
  const j = b && !q.url.startsWith("/push/") ? JSON.parse(b) : {}, out = (o, c = 200) => { r.writeHead(c, { "content-type": "application/json" }); r.end(JSON.stringify(o)); };
  if (q.url.startsWith("/bot")) { const m = q.url.split("/").pop(); sent.push([m, j]); return out(m === "getMe" ? { ok: true, result: { username: "latch_test_bot" } } : { ok: true }); }
  if (q.url.startsWith("/push/")) { pushed.push(q.url.slice(6)); r.writeHead(q.url.endsWith("gone") ? 410 : 201); return r.end(); }
  if (q.url === "/solana") { const a = sol.answer(j); return out(a || {}, a ? 200 : 503); }
  calls.push(q.method + " " + q.url); if (q.method === "POST") keys.push([q.url, q.headers["idempotency-key"]]);
  if (q.url === "/sandbox/reset") { broke = full = false; for (const k in cards) delete cards[k]; return out({ ok: true }); }
  if (q.url === "/cards") { if (down) return out({ error: { message: "busy" } }, 503); if (full) return out({ error: { message: "The sandbox holds up to 50 open cards. Close some or reset." } }, 409); if (broke) return out({ error: { message: "INSUFFICIENT_BALANCE" } }, 402); const id = "c" + ++made; cards[id] = { id, last4: "424" + made, balance_usd: 0, frozen: false }; return out({ card: cards[id] }); }
  if (q.url === "/payments") { const id = "p" + Object.keys(bills).length; bills[id] = j; return out({ id, status: "waiting", amount_usd: j.amount_usd, pay_amount: Math.round((j.amount_usd * 1.038 + .1) * 100) / 100 }); }
  if (q.url.startsWith("/sandbox/payments/")) { const p = bills[q.url.split("/")[3]]; if (stall) return out({ error: "busy" }, 503); setTimeout(() => cards[p.card_id].balance_usd += p.amount_usd, held); return out({ status: "paid" }); }
  if (/\?reveal=true$/.test(q.url)) { shown++; const k = cards[q.url.split("/")[2].split("?")[0]]; return out(k ? { card: { ...k, number: (zeros ? "000000000000" : "400000123456") + k.last4, cvv: "123", expiry: "11/29" } } : { error: "no" }, k ? 200 : 404); }
  const [, , id, op] = q.url.split("/"), c = cards[q.url.includes("sandbox") ? q.url.split("/")[3] : id];
  if (!c) return out({ error: { message: "No such card" } }, 404);
  if (/topup$/.test(q.url)) { c.balance_usd += j.amount; return out({ status: "processing" }); }
  if (/unfreeze$/.test(q.url)) { c.frozen = false; return out({ status: "active" }); }
  if (/freeze$/.test(q.url)) { if (failFreeze-- > 0) return out({ error: "busy" }, 503); c.frozen = true; return out({ status: "frozen" }); }
  if (/transactions$/.test(q.url)) { if (j.amount_usd > c.balance_usd && !c.frozen) return out({ status: "declined", decline_reason: "insufficient funds" }); if (!c.frozen) c.balance_usd -= j.amount_usd; return out(c.frozen ? { status: "declined", decline_reason: "card frozen" } : { status: "approved" }); }
  out(c || {});
}); }).listen(8799);
const run = (port, ...more) => spawn("npx", ["wrangler", "dev", "--port", port, "--persist-to", mkdtempSync("/tmp/latch-"), "--var", "VIBED_KEY:vbd_test_x", "VIBED_URL:http://127.0.0.1:8799", "TG_TOKEN:t0k", "SOL_RPC:http://127.0.0.1:8799/solana", "TG_URL:http://127.0.0.1:8799", "PUSH_TEST:http://127.0.0.1:8799", "MOVE_WAIT:1500", "REFILL_WAIT:3000", "SLOW_AFTER:-1", ...more], { stdio: "pipe", detached: true });
const w = run("8798", "STOCK:0"); let w2;
let logs = ""; w.stdout.on("data", d => logs += d); w.stderr.on("data", d => logs += d);
const U = "http://127.0.0.1:8798", wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (f, what, ms = 15000) => { for (const t = Date.now(); Date.now() - t < ms; await wait(60)) { const x = await f(); if (x) return x; } throw new Error("Timed out: " + what); };
const ok = t => console.log("ok  " + t);
try {
  await until(() => fetch(U).then(r => r.ok).catch(() => 0), "server", 60000);
  const c = await (await fetch(U + "/api/new", { method: "POST", body: JSON.stringify({ parent: "Mum", family: "Ada", word: "Kettle", mins: 1, tz: "UTC" }) })).json();
  const join = key => { const s = new WebSocket(`ws://127.0.0.1:8798/ws/${c.id}`), o = { r: [], send: m => s.send(JSON.stringify(m)) }; s.onopen = () => o.send({ t: "hi", key }); s.onmessage = e => { const m = JSON.parse(e.data); if (m.v) o.v = m.v; if (m.r) o.r.push(m.r); if (m.gone) o.gone = 1; if (m.wait) o.wait = m.wait; }; return o; };
  const bad = join("0".repeat(32)); await until(() => bad.gone, "wrong key refused"); ok("a wrong key gets nothing");
  const mum = join(c.parent); let adaKey = c.family, ada = join(c.family);
  await until(() => mum.v?.lock === "locked" && mum.v.card.ready, "card made and locked"); assert.ok(cards.c1.frozen); ok("card is made, loaded and frozen before anyone uses it");
  const http = (key, m) => fetch(`${U}/api/c/${c.id}`, { method: "POST", body: JSON.stringify({ key, m }) }).then(r => r.json());
  assert.ok((await http("0".repeat(32))).gone); assert.ok((await http(c.parent, { t: "yes", id: "x" })).r.error); assert.equal((await http(c.family)).v.role, "family"); ok("works, with the same rules, when live connections are blocked");
  const pay = async (amount = 5) => { const n = mum.r.length; mum.send({ t: "pay", amount }); return until(() => mum.r[n], "pay"); };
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
  const got = async (who, m) => { const n = who.r.length; who.send(m); return until(() => who.r.slice(n).find(r => r.t === m.t), m.t); };
  assert.ok((await got(mum, { t: "rules", rules: { two: 0 } })).error); const { key } = await got(ada, { t: "backup", name: "Tobi" }); const tobi = join(key); await until(() => tobi.v?.role === "backup", "second person");
  assert.ok((await got(tobi, { t: "rules", rules: { two: 0 } })).error); ok("a second person can join, and only family sets the rules");
  // Alerts, a shared warning and a lost phone.
  {
    const e = createECDH("prime256v1"), sub = n => { e.generateKeys(); return { endpoint: "http://127.0.0.1:8799/push/" + n, keys: { p256dh: e.getPublicKey().toString("base64url"), auth: randomBytes(16).toString("base64url") } }; };
    assert.ok((await got(ada, { t: "push", sub: { ...sub("x"), endpoint: "https://evil.test/x" } })).error);
    for (const [w, n] of [[mum, "mum"], [ada, "ada"], [ada, "gone"], [tobi, "tobi"]]) assert.ok((await got(w, { t: "push", sub: sub(n) })).ok);
    await got(mum, { t: "ask", what: "Bread", amount: 5 }); await until(() => pushed.includes("ada") && pushed.includes("gone"), "alert"); assert.ok(!pushed.includes("mum")); await got(ada, { t: "no", id: ada.v.ask.id }); await until(() => pushed.includes("mum"), "her answer");
    pushed.length = 0; await got(mum, { t: "ask", what: "the kettle" }); await until(() => ada.v.held && pushed.includes("ada"), "alarm alert"); await wait(300); assert.ok(!pushed.includes("mum") && !pushed.includes("gone")); await got(ada, { t: "safe" }); ok("alerts reach the right phone, the alarm never reaches hers, dead phones are dropped");
    pushed.length = 0; await got(tobi, { t: "warn", text: "Your account is blocked, pay $20" }); await until(() => mum.v.warns.length && ada.v.warns.length && pushed.includes("mum") && pushed.includes("ada"), "warned"); assert.ok(!pushed.includes("tobi")); ok("one person's warning reaches everyone else");
    await until(() => mum.v.lock === "locked" && ada.v.lock === "locked", "locked");
    assert.ok((await got(ada, { t: "move" })).error); assert.ok((await got(mum, { t: "move" })).error); const mv = await got(tobi, { t: "move" }); await until(() => ada.v.move && mum.v.move, "move shown");
    const early = join(mv.key); await until(() => early.wait === "Mum", "waiting"); assert.ok(!early.v); assert.ok((await got(mum, { t: "moveyes" })).error); assert.ok((await http(mv.key)).wait);
    await got(ada, { t: "movestop" }); assert.ok((await http(mv.key)).gone); ok("a new phone sees nothing until she agrees, and the old phone can stop it");
    const m2 = await got(tobi, { t: "move" }); await wait(1600); assert.ok((await got(mum, { t: "moveyes" })).ok); await until(() => ada.gone, "old phone out"); assert.ok((await http(c.family)).gone);
    pushed.length = 0; ada = join(adaKey = m2.key); await until(() => ada.v?.role === "family", "new phone in"); await got(mum, { t: "ask", what: "Bread", amount: 5 }); await until(() => ada.v.ask, "ask"); await wait(300); assert.ok(!pushed.includes("ada")); await got(ada, { t: "no", id: ada.v.ask.id }); ok("after she agrees the new phone works and the old one is shut out");
    const k = b => fetch(U + "/api/key/" + b[0], { method: "POST", body: JSON.stringify(b[1]), headers: b[2] || {} }).then(r => r.json());
    assert.equal((await k(["start", {}])).challenge.length, 64); assert.ok((await k(["get", { id: "a".repeat(20), token: "x" }])).out); assert.ok((await k(["in", { id: "a".repeat(20), challenge: "00" }])).error); assert.ok((await k(["start", {}, { origin: "https://evil.test" }])).error); ok("sign in refuses made up keys, old challenges and other sites");
  }
  // Pay on yes: quote, sign on the phone, send.
  const seed = newSeed(), tseed = newSeed(), pub = await address(seed), wallet = async (sd = seed) => Number(sol.token(await ata(await address(sd), (await (await fetch(U + "/api/status")).json()).solana.mint)).amount) / 1e6;
  const sayYes = async (who, sd = seed) => { const id = who.v.ask.id, q = await got(who, { t: "quote", id, pub: await address(sd) }); if (q.error) return q; return got(who, { t: "yes", id, sig: q.q && await sign((await order(q.q)).bytes, sd) }); };
  await until(() => mum.v.lock === "locked" && ada.v.lock === "locked", "locked"); cards.c1.balance_usd = 5;
  await got(mum, { t: "ask", what: "Light", amount: 14 }); await until(() => ada.v.ask, "ask"); assert.match((await got(ada, { t: "yes", id: ada.v.ask.id })).error, /your wallet/); assert.ok(cards.c1.frozen);
  assert.ok((await sayYes(ada)).ok); assert.equal(mum.v.lock, "open"); assert.equal(cards.c1.balance_usd, 14); assert.equal(await wallet(), 190.56); assert.ok(ada.v.log.find(l => /Solana/.test(l.text)).sig); assert.ok(!JSON.stringify(mum.v).match(/Solana|wallet"/)); ok("a yes to $14 moves $9.44 on Solana and leaves exactly $14 on the card");
  { const own = await got(mum, { t: "see" }); assert.equal(own.number, "4000001234564241"); assert.equal(own.cvv, "123"); assert.ok((await got(ada, { t: "see" })).error); assert.ok((await http(adaKey, { t: "see" })).r.error);
    zeros = true; const t1 = await got(mum, { t: "see" }), t2 = await got(mum, { t: "see" }); zeros = false; assert.ok(t1.test); assert.match(t1.number, /^4\d{11}4241$/); assert.equal(t1.number, t2.number);
    await got(mum, { t: "see" }); await wait(200); const all = JSON.stringify([ada.v, mum.v, ada.r]) + logs; assert.ok(!all.includes("4000001234564241") && !/"cvv":"123"/.test(all)); assert.equal(ada.v.log.filter(l => /looked at the card number/.test(l.text)).length, 1); assert.ok(!mum.v.log.some(l => /looked/.test(l.text))); ok("while it is open, only the holder can see the number and CVV"); }
  assert.equal((await pay(200)).ok, false); assert.equal((await pay(14)).ok, true); await until(() => mum.v.lock === "locked" && ada.v.lock === "locked", "relock"); assert.equal(cards.c1.balance_usd, 0); { const n = shown; assert.ok((await got(mum, { t: "see" })).error); assert.equal(shown, n); } ok("a shop that tries $200 is declined, the $14 goes through");
  stall = 1; await got(mum, { t: "ask", what: "Soap", amount: 6 }); await until(() => ada.v.ask, "ask"); await sayYes(ada); await until(() => ada.v.log.some(l => /went back/.test(l.text)), "refund"); assert.ok(cards.c1.frozen); assert.equal(ada.v.lock, "locked"); assert.equal(await wallet(), 190.56); stall = 0; ok("if the card does not load, the money goes back and the card stays locked");
  sol.down.on = true; assert.ok((await sayYes(ada)).error || ada.v.lock !== "open"); assert.ok(cards.c1.frozen); sol.down.on = false; ok("if Solana is down, the card stays locked");
  await until(() => ada.v.lock === "locked", "still locked"); await got(ada, { t: "no", id: ada.v.ask.id });
  held = 2500; await got(mum, { t: "ask", what: "Milk", amount: 6 }); await until(() => ada.v.ask, "ask"); { const y = sayYes(ada); await until(() => ada.v.step === "card", "loading"); mum.send({ t: "ask", what: "the kettle" }); await y; } assert.ok(ada.v.held); await until(() => ada.v.lock === "locked", "held shut"); assert.ok(cards.c1.frozen); await got(ada, { t: "safe" }); held = 0; ok("the secret word still stops it while the money is moving");
  await got(mum, { t: "ask", what: "Fridge", amount: 120 }); await until(() => tobi.v.ask && ada.v.ask?.two, "both asked"); const id = ada.v.ask.id;
  await got(ada, { t: "yes", id }); await until(() => tobi.v.ask.yes.length === 1, "first yes"); assert.ok(cards.c1.frozen); assert.ok((await sayYes(tobi, tseed)).ok); await until(() => mum.v.lock === "open", "two yeses"); assert.ok(await wallet(tseed) < 100); assert.equal(cards.c1.frozen, false); ok("$120 opens only after two people say yes");
  await got(mum, { t: "lock" }); await until(() => mum.v.lock === "locked", "lock");
  const day = +new Date().toLocaleDateString("en-GB", { day: "numeric", timeZone: "UTC" });
  { cards.c1.balance_usd = 0; await got(ada, { t: "addbill", what: "Light", amount: 7, day: Math.min(28, day) }); await until(() => mum.v.due.length, "bill due"); assert.ok((await got(mum, { t: "bill", id: mum.v.due[0].id })).error); const al = await got(ada, { t: "allow", pub }); assert.equal(al.total, 96); assert.ok((await got(ada, { t: "allowed", sig: await sign((await order(al.q)).bytes, seed) })).ok); await got(mum, { t: "bill", id: mum.v.due[0].id }); await until(() => mum.v.lock === "open", "bill opens"); assert.equal((await pay(7)).ok, true); await until(() => mum.v.lock === "locked" && !mum.v.due.length, "bill used"); ok("a regular bill opens once without a new yes, inside the ceiling the family signed"); }
  await got(ada, { t: "rules", rules: { day: 10 } }); await got(mum, { t: "ask", what: "Shoes", amount: 40 }); await until(() => ada.v.ask, "ask"); assert.match((await got(ada, { t: "yes", id: ada.v.ask.id })).error, /daily limit/); await got(ada, { t: "rules", rules: { day: 0 } }); await got(ada, { t: "no", id: ada.v.ask.id }); ok("the daily limit holds against a yes");
  assert.ok(keys.length > 8 && keys.every(k => k[1])); { const f = keys.filter(k => /freeze$/.test(k[0])).map(k => k[1]); assert.ok(f.length > 2); assert.equal(new Set(f).size, f.length); } ok("every POST to Vibed has a key, and no lock reuses one");
  await fetch(U + "/api/status"); const sec = sent.find(x => x[0] === "setWebhook")[1].secret_token, tg = b => fetch(U + "/hook/telegram", { method: "POST", body: JSON.stringify(b), headers: { "x-telegram-bot-api-secret-token": sec } });
  const say = (id, text) => tg({ message: { chat: { id }, text, message_id: 1 } }), tap = (id, data) => tg({ callback_query: { id: "1", data, message: { chat: { id } } } });
  await say(1, `/start ${c.id}_${c.parent}`); await say(2, `/start ${c.id}_${adaKey}`); await until(() => ada.v.lock === "locked", "locked"); cards.c1.balance_usd = 12; await say(1, "Shoes $12"); await tap(1, "call:0");
  const m = await until(() => sent.find(x => x[1].chat_id === 2 && x[1].reply_markup), "Telegram ask"); await tap(2, m[1].reply_markup.inline_keyboard[0][0].callback_data);
  await until(() => mum.v.lock === "open", "Telegram yes"); ok("ask and answer work in Telegram");
  await got(mum, { t: "lock" }); await until(() => mum.v.lock === "locked", "locked");
  await got(mum, { t: "ask", what: "Transfer", amount: 5, onCall: true }); await until(() => ada.v.ask, "ask"); assert.match((await got(ada, { t: "yes", id: ada.v.ask.id })).error, /Cooling off/); assert.ok(!JSON.stringify(mum.v).match(/cool/i)); await got(ada, { t: "no", id: ada.v.ask.id }); await until(() => ada.v.stops.length, "counted"); ok("someone on the phone: nobody can open it, and a no is counted as stopped");
  broke = true; const d = await (await fetch(U + "/api/new", { method: "POST", body: JSON.stringify({ parent: "Dad", family: "Ada" }) })).json(), dad = async m => (await fetch(`${U}/api/c/${d.id}`, { method: "POST", body: JSON.stringify({ key: d.parent, m }) })).json();
  await until(async () => (await dad()).v.card.ready, "refill", 25000); ok("when the test money runs out it starts again by itself");
  assert.ok((await pay()).error); await until(() => mum.v.card.ready && mum.v.lock === "locked", "renewed", 25000); assert.equal(mum.v.card.last4, "4243"); assert.equal((await pay()).ok, false); ok("older cards are made again, and stay locked");
  await until(() => mum.v.card.ready, "settled", 25000); full = true; await wait(100);
  const g = await (await fetch(U + "/api/new", { method: "POST", body: JSON.stringify({ parent: "Gran", family: "Ada" }) })).json(), gran = async (key, m) => (await fetch(`${U}/api/c/${g.id}`, { method: "POST", body: JSON.stringify({ key, m }) })).json();
  await gran(g.parent, { t: "ask", what: "Bread", amount: 5 }); const q = (await gran(g.family)).v.ask; assert.match((await gran(g.family, { t: "yes", id: q.id })).r.error, /still being made/);
  await until(async () => (await gran(g.parent)).v.card.ready, "room again", 25000); ok("when the sandbox is full of cards it starts again by itself");
  await wait(3200); down = true; const u = await (await fetch(U + "/api/new", { method: "POST", body: JSON.stringify({ parent: "Uncle", family: "Ada" }) })).json(), uncle = () => fetch(`${U}/api/c/${u.id}`, { method: "POST", body: JSON.stringify({ key: u.parent }) }).then(r => r.json());
  await wait(4000); down = false; await until(async () => (await uncle()).v.card.ready, "woken", 25000); ok("a card in its long wait is made as soon as someone opens it");
  if (process.argv[2] === "--time") { await until(() => ada.v.lock === "locked", "x"); await until(() => mum.v.lock === "locked", "timer", 70000); ok("locks by itself after 1 minute"); }
  // Cards made ahead, on a server of its own.
  process.kill(-w.pid); await wait(1500); w2 = run("8797", "STOCK:2"); const V = "http://127.0.0.1:8797", post = (p, b) => fetch(V + p, { method: "POST", body: JSON.stringify(b) }).then(r => r.json());
  w2.stdout.on("data", d => logs += d); await until(() => fetch(V).then(r => r.ok).catch(() => 0), "second server", 60000);
  const fresh = async () => { const x = await post("/api/new", { parent: "Mum", family: "Ada", mins: 1 }); return [x, (await post("/api/c/" + x.id, { key: x.parent })).v]; };
  await fresh(); await wait(4000); const [n1, v1] = await fresh(), [n2, v2] = await fresh();
  assert.ok(v1.card.ready && v1.lock === "locked" && v2.card.ready && v2.lock === "locked"); assert.notEqual(v1.card.last4, v2.card.last4);
  const say2 = (x, key, m) => post("/api/c/" + x.id, { key, m }); assert.equal((await say2(n1, n1.parent, { t: "pay", amount: 5 })).r.ok, false); ok("a new account has a locked card at once, and no two share one");
  await say2(n1, n1.parent, { t: "ask", what: "Bread", amount: 5 }); const a1 = (await say2(n1, n1.family)).v.ask; await say2(n1, n1.family, { t: "yes", id: a1.id });
  await until(async () => (await say2(n1, n1.parent)).v.lock === "open", "open"); assert.equal((await say2(n1, n1.parent, { t: "pay", amount: 5 })).r.ok, true); await until(async () => (await say2(n1, n1.parent)).v.lock === "locked", "locked again");
  await wait(4000); for (const k in cards) delete cards[k]; const [n3] = await fresh(); await until(async () => { const y = (await say2(n3, n3.parent)).v; return y.card.ready && y.lock === "locked" && Object.keys(cards).some(k => cards[k].last4 === y.card.last4); }, "replaced", 25000); ok("a waiting card that was lost is replaced before it is needed");
  console.log("all good");
} catch (e) { console.error(e, logs.slice(-1500)); process.exitCode = 1; }
finally { for (const x of [w, w2]) try { process.kill(-x.pid); } catch {} process.exit(); }
