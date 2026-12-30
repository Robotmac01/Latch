import test from "node:test";
import assert from "node:assert/strict";
import { testFace, luhn } from "../src/vibed.js";
import { fresh, act, signs, view, may, heard } from "../src/rules.js";
const T = 1e12, base = () => fresh({ id: "x", parent: "Mum", family: "Ada", mins: 1 });
const run = (s, ...as) => as.reduce((p, [a, t = T]) => { const r = act(p, a, t); assert.equal(r.error, undefined, r.error); return r.s; }, s);
const asked = () => run(base(), [{ t: "ask", id: "q", what: "Light bill", amount: 14 }]);
const opened = () => run(asked(), [{ t: "yes", id: "q" }], [{ t: "opened" }]);

test("starts locked", () => assert.equal(base().lock, "locked"));
test("only the holder may see the card number", () => assert.ok(may.parent.includes("see") && !may.family.includes("see") && !may.backup.includes("see")));
test("a test card gets digits of its own, and they can never be a real card", async () => {
  const seen = new Set(); assert.ok(luhn("4242424242424242"));
  for (let i = 0; i < 400; i++) { const f = await testFace("card" + i, "5232"); assert.match(f.number, /^4\d{11}5232$/); assert.match(f.cvv, /^\d{3}$/); assert.ok(!luhn(f.number)); seen.add(f.number); }
  assert.equal(seen.size, 400); assert.deepEqual(await testFace("a", "5232"), await testFace("a", "5232"));
});
test("the parent cannot open the card", () => assert.ok(!may.parent.includes("yes") && !may.parent.includes("safe")));
test("asking does not open it", () => assert.equal(asked().lock, "locked"));
test("yes opens it only after the card confirms", () => {
  const r = act(asked(), { t: "yes", id: "q" }, T);
  assert.equal(r.s.lock, "opening"); assert.deepEqual(r.fx, [{ card: "unfreeze" }]);
  assert.equal(act(r.s, { t: "openfail" }, T).s.lock, "locked");
});
test("a yes for another request does nothing", () => assert.ok(act(asked(), { t: "yes", id: "old" }, T).error));
test("a request dies after 30 minutes", () => assert.ok(act(asked(), { t: "yes", id: "q" }, T + 31 * 60e3).error));
test("one yes, one payment", () => {
  const r = act(opened(), { t: "spent", ok: true, amount: 14, where: "SHOP" }, T);
  assert.equal(r.s.lock, "locking"); assert.ok(r.fx.some(f => f.card === "freeze"));
});
test("a declined payment does not use up the yes", () => assert.equal(run(opened(), [{ t: "spent", ok: false, amount: 1, where: "S" }]).lock, "open"));
test("time runs out", () => {
  assert.equal(run(opened(), [{ t: "tick" }, T + 59e3]).lock, "open");
  assert.equal(run(opened(), [{ t: "tick" }, T + 60e3]).lock, "locking");
});
test("not locked until the card confirms", () => assert.equal(run(opened(), [{ t: "lock" }], [{ t: "locked" }]).lock, "locked"));
test("the secret word holds the card and no yes can open it", () => {
  const s = run(base(), [{ t: "ask", id: "q", what: "for the kettle", quiet: true }], [{ t: "locked" }]);
  assert.ok(s.held); assert.ok(act(s, { t: "yes", id: "q" }, T).error);
});
test("the secret word locks an open card", () => assert.equal(run(opened(), [{ t: "ask", id: "z", what: "kettle", quiet: true }]).lock, "locking"));
test("her screen never shows the alarm, the signs or the code", () => {
  const s = run(base(), [{ t: "ask", id: "q", what: "kettle now urgent", quiet: true, onCall: true }], [{ t: "code", code: "123456" }]);
  const v = JSON.stringify(view(s, "parent"));
  for (const x of ["held", "secret", "Rushing", "123456", "phone is telling"]) assert.ok(!v.includes(x), x);
  assert.ok(JSON.stringify(view(s, "family")).includes("123456"));
});
test("codes disappear after 5 minutes", () => assert.equal(run(base(), [{ t: "code", code: "1" }], [{ t: "tick" }, T + 301e3]).code, null));
test("20 asks an hour, but the secret word always works", () => {
  let s = base(); for (let i = 0; i < 20; i++) s = run(s, [{ t: "ask", id: "q" + i, what: "a" }]);
  assert.ok(act(s, { t: "ask", id: "n", what: "a" }, T).error);
  assert.ok(act(s, { t: "ask", id: "n", what: "kettle", quiet: true }, T).s.held);
});
test("bad amounts are refused", () => { for (const amount of [-1, 1e6, "x"]) assert.ok(act(base(), { t: "ask", id: "q", what: "a", amount }, T).error); });
test("reads pressure, leaves normal asks alone", () => {
  assert.equal(signs("Your account is blocked. Send the OTP right now, don't tell anyone").length, 4);
  for (const x of ["Light bill", "Shoes for Tobi", "Spinach and pineapple", "Church offering"]) assert.deepEqual(signs(x), [], x);
});

// Family rules. 12:00 on 10 March 2026 in Lagos.
const N = Date.UTC(2026, 2, 10, 11), MIN = 60e3, DAY = 864e5;
const fam = (rules = {}, helper = true) => { const s = fresh({ id: "x", parent: "Mum", family: "Ada", mins: 1, tz: "Africa/Lagos", rules }); return helper ? act(s, { t: "backup", name: "Tobi", key: "k" }, N).s : s; };
const ask = (s, o = {}, t = N) => act(s, { t: "ask", id: "q", what: "Light bill", amount: 14, by: "parent", ...o }, t).s;
const yes = (s, by = "family", t = N) => act(s, { t: "yes", id: "q", by }, t);
const pay = (s, amount, t = N) => ["opened", "spent", "locked"].reduce((p, k) => act(p, { t: k, ok: true, amount, where: "SHOP" }, t).s, s);

test("big amounts need two different people", () => {
  const a = yes(ask(fam(), { amount: 100 })); assert.equal(a.s.lock, "locked"); assert.ok(yes(a.s).error);
  assert.equal(yes(a.s, "backup").s.lock, "opening"); assert.equal(yes(ask(fam(), { amount: 99 })).s.lock, "opening");
});
test("leaving the amount out does not dodge the second yes", () => assert.equal(yes(ask(fam(), { amount: 0 })).s.lock, "locked"));
test("the second person cannot jump in on a small ask", () => { assert.ok(yes(ask(fam()), "backup").error); assert.equal(view(ask(fam()), "backup", N).ask, null); });
test("no answer in time sends it to the second person", () => {
  const s = act(ask(fam()), { t: "tick" }, N + 5 * MIN); assert.ok(s.fx.some(f => f.to === "backup"));
  assert.ok(view(s.s, "backup", N + 5 * MIN).ask); assert.equal(yes(s.s, "backup", N + 5 * MIN).s.lock, "opening");
});
test("someone on the phone starts a wait nobody can skip", () => {
  let s = ask(fam(), { onCall: true, amount: 500 }); assert.ok(yes(s).error); assert.ok(yes(s, "backup").error);
  s = ask(s, { onCall: false }, N + MIN); assert.ok(yes(s, "family", N + 9 * MIN).error, "asking again must not reset it");
  assert.equal(yes(s, "family", N + 10 * MIN).s.lock, "opening");
});
test("daily and monthly limits hold after a yes", () => {
  let s = pay(yes(ask(fam({ day: 30 }))).s, 14); assert.match(yes(ask(s, { amount: 20 })).error, /\$16 left/);
  assert.equal(yes(ask(s, { amount: 20 }, N + DAY), "family", N + DAY).s.lock, "opening");
  s = pay(yes(ask(fam({ month: 20 }))).s, 14); assert.ok(yes(ask(s, {}, N + DAY), "family", N + DAY).error);
});
test("declined payments do not count toward a limit", () => { const s = act(fam({ day: 10 }), { t: "spent", ok: false, amount: 50, where: "S" }, N).s; assert.equal(view(s, "family", N).spent.day, 0); });
test("quiet hours across midnight need two people, or nobody can open it", () => {
  const q = { quiet: true, from: 22, to: 6 }, at = N + 11 * 3600e3;
  assert.ok(yes(ask(fam(q, false), {}, at), "family", at).error); const a = yes(ask(fam(q), {}, at), "family", at);
  assert.equal(a.s.lock, "locked"); assert.equal(yes(a.s, "backup", at).s.lock, "opening"); assert.equal(yes(ask(fam(q, false))).s.lock, "opening");
});
test("a regular bill opens once a month, from its day", () => {
  const b = d => act(fam(), { t: "addbill", id: "b", what: "Light", amount: 14, day: d }, N).s, go = (s, t = N) => act(s, { t: "bill", id: "b", by: "parent" }, t);
  assert.ok(go(b(11)).error); assert.ok(go(b(5)).error); const s = go(b(10)); assert.equal(s.s.lock, "opening");
  assert.ok(go(pay(s.s, 14)).error); assert.equal(act(s.s, { t: "openfail" }, N).s.bills[0].used, undefined);
});
test("a regular bill never opens during a wait, an alarm or over a limit", () => {
  const b = r => act(fam(r), { t: "addbill", id: "b", what: "Light", amount: 14, day: 10 }, N).s, go = s => act(s, { t: "bill", id: "b", by: "parent" }, N).error;
  assert.ok(go(ask(b(), { onCall: true }))); assert.ok(go(b({ day: 10 })));
  assert.ok(go(act(ask(b(), { quiet: true }), { t: "locked" }, N).s));
});
test("paying more than was approved warns the family", () => { const s = act(yes(ask(fam())).s, { t: "opened" }, N).s; assert.ok(act(s, { t: "spent", ok: true, amount: 40, where: "S" }, N).fx.some(f => /more than/.test(f.msg))); });
test("only risky asks count as stopped", () => {
  const no = s => act(s, { t: "no", id: "q", by: "family" }, N).s.stops;
  assert.equal(no(ask(fam())).length, 0); assert.deepEqual(no(ask(fam(), { what: "Gift card, urgent", amount: 90 })).map(x => x.amount), [90]);
});
test("nobody but family can change the rules, and bad numbers are refused", () => {
  for (const r of ["parent", "backup"]) for (const t of ["rules", "addbill", "backup", "dropbackup", "safe", "mins"]) assert.ok(!may[r].includes(t));
  assert.ok(act(fam(), { t: "rules", rules: { day: -5 } }, N).error); assert.ok(act(fam(), { t: "rules", rules: { two: "x" } }, N).error);
});
test("her screen does not show the wait, the rules or the second person's part", () => {
  const v = JSON.stringify(view(ask(fam(), { onCall: true, amount: 500 }), "parent", N));
  for (const x of ["cool", "Cooling", "rules", "stops", "signs"]) assert.ok(!v.includes(x), x);
});
test("removing the second person drops their yes", () => { const s = act(yes(ask(fam(), { amount: 200 }), "backup").s, { t: "dropbackup" }, N).s; assert.deepEqual(s.ask.yes, []); assert.equal(s.backup, null); });
test("cards made before these rules still work", () => { const { rules, bills, pays, stops, cool, tz, backup, ...old } = fam(); assert.equal(yes(ask(old)).s.lock, "opening"); assert.ok(view(old, "family", N).rules); });
test("turning cooling off does not end a wait that has started", () => { const s = act(ask(fam(), { onCall: true }), { t: "rules", rules: { cool: 0 } }, N).s; assert.ok(yes(s).error); });

test("pay on yes adds only what is missing, five dollars or more", async () => {
  const { load, ceiling, marks, signs } = await import("../src/rules.js");
  assert.deepEqual([load(5, 14), load(14, 14), load(12, 14), load(0, 3), load(undefined, 9.5)], [9, 0, 5, 5, 9.5]);
  assert.equal(ceiling([]), 0); assert.ok(ceiling([{ amount: 14 }]) >= 12 * 14);
  const m = marks("Click the link and send your OTP"); assert.deepEqual(m.map(x => x.sign), ["Pushes a link", "Asks for a code or PIN"]); assert.equal(m[0].at, 0);
  assert.deepEqual(signs("Hello ma, the light bill is ready. You can pay when you come on Saturday."), []);
});

const three = () => { const r = act(fresh({ id: "x", parent: "Mum", family: "Ada", mins: 1 }), { t: "backup", name: "Tobi", key: "k2" }, T); const s = r.s; s.family.key = "old"; return s; };
test("a lost phone needs the second person, a wait, then the card holder", () => {
  assert.ok(may.backup.includes("move") && !may.family.includes("move") && !may.parent.includes("move"));
  assert.ok(may.parent.includes("moveyes") && !may.backup.includes("moveyes") && !may.family.includes("moveyes"));
  const s = run(three(), [{ t: "move", key: "new", by: "backup" }]);
  assert.equal(s.family.key, "old"); assert.match(act(s, { t: "moveyes", by: "parent" }, T + 60e3).error, /Call Ada first/);
  const r = act(s, { t: "moveyes", by: "parent" }, T + 11 * 60e3); assert.equal(r.s.family.key, "new"); assert.equal(r.s.move, null); assert.ok(r.fx.some(f => f.drop === "family"));
});
test("the old phone can stop the move, and it runs out in a day", () => {
  const s = run(three(), [{ t: "move", key: "new", by: "backup" }]);
  assert.equal(run(s, [{ t: "movestop", by: "family" }]).move, null);
  assert.equal(run(s, [{ t: "tick" }, T + 25 * 36e5]).move, null);
});
test("a dashboard never moves during an alarm, and her screen does not say why", () => {
  const s = run(three(), [{ t: "move", key: "new", by: "backup" }], [{ t: "ask", id: "q", what: "kettle", quiet: true }], [{ t: "locked" }]);
  const e = act(s, { t: "moveyes", by: "parent" }, T + 11 * 60e3).error; assert.ok(e); assert.ok(!/secret|alarm|held/i.test(e));
  assert.ok(!JSON.stringify(view(s, "parent", T)).includes("new\""));
});
test("the new key is never shown on any screen", () => { const s = run(three(), [{ t: "move", key: "SECRETKEY", by: "backup" }]); for (const r of ["parent", "family", "backup"]) assert.ok(!JSON.stringify(view(s, r, T)).includes("SECRETKEY")); });
test("a warning reaches the others, not the sender, and stops at six an hour", () => {
  let s = three(); const r = act(s, { t: "warn", id: "w", text: "You won, pay $20 now", by: "parent" }, T);
  assert.deepEqual(r.fx.filter(f => f.tell || f.to).map(f => f.to || f.tell.to || f.tell).sort(), ["backup", "family"]);
  assert.equal(view(r.s, "family", T).warns.length, 1);
  for (let i = 0; i < 6; i++) s = run(s, [{ t: "warn", id: "w" + i, text: "x", by: "family" }]);
  assert.ok(act(s, { t: "warn", id: "z", text: "x", by: "family" }, T).error);
});
test("spoken words become a name and an amount", () => {
  for (const [t, what, amount] of [["I want to pay the light bill, fourteen dollars", "The light bill", 14], ["twenty five dollars for bread and eggs", "Bread and eggs", 25], ["One hundred and twenty dollars for the fridge", "The fridge", 120], ["fuel", "Fuel", 0], ["Light bill is 14.50 dollars", "Light bill", 14.5]]) assert.deepEqual(heard(t), { what, amount });
});

test("the card carries a first and last name, and only family can change it", () => {
  const s = fresh({ id: "x", parent: "Mum", family: "Ada", owner: "  Grace   <b>Adeyemi " }); assert.equal(view(s, "parent", T).owner, "Grace bAdeyemi");
  assert.ok(act(s, { t: "owner", name: "Grace", by: "family" }, T).error); assert.equal(act(s, { t: "owner", name: "Grace Adeyemi", by: "family" }, T).s.owner, "Grace Adeyemi");
  assert.ok(may.family.includes("owner") && !may.parent.includes("owner") && !may.backup.includes("owner")); assert.equal(view(base(), "family", T).owner, "Mum");
});
