import test from "node:test";
import assert from "node:assert/strict";
import { fresh, act, signs, view, may } from "../src/rules.js";
const T = 1e12, base = () => fresh({ id: "x", parent: "Mum", family: "Ada", mins: 1 });
const run = (s, ...as) => as.reduce((p, [a, t = T]) => { const r = act(p, a, t); assert.equal(r.error, undefined, r.error); return r.s; }, s);
const asked = () => run(base(), [{ t: "ask", id: "q", what: "Light bill", amount: 14 }]);
const opened = () => run(asked(), [{ t: "yes", id: "q" }], [{ t: "opened" }]);

test("starts locked", () => assert.equal(base().lock, "locked"));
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
