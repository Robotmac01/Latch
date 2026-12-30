import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { chain } from "./chain.mjs";
import { till } from "../src/till.js";
import { newSeed, address, sign, order, ata, b58, un58, units } from "../src/solana.js";
const c = chain(), srv = createServer((q, r) => { let b = ""; q.on("data", d => b += d).on("end", () => { const a = c.answer(JSON.parse(b)); r.writeHead(a ? 200 : 503); r.end(JSON.stringify(a || {})); }); });
await new Promise(r => srv.listen(8796, r)); test.after(() => srv.close());
const mem = new Map(), t = till({ SOL_RPC: "http://127.0.0.1:8796" }, { get: k => mem.get(k), put: (k, v) => void mem.set(k, structuredClone(v)) });
const seed = newSeed(), me = await address(seed);
const own = async (who = me) => Number(c.token(await ata(who, (await t.info()).mint)).amount) / 1e6;

test("addresses survive the round trip", () => { for (const s of ["11111111111111111111111111111111", me]) assert.equal(b58(un58(s, 32)), s); assert.throws(() => un58("0OIl")); });
test("a new wallet gets test dollars once", async () => { assert.equal((await t.open(me)).usd, 200); assert.equal((await t.open(me)).usd, 200); assert.equal(await own(), 200); });
test("a signed yes moves exactly the amount, and cannot be used twice", async () => {
  const q = await t.quote(me, 9.44, "latch"), s = await sign((await order(q)).bytes, seed);
  await t.settle(q, s); assert.equal(await own(), 190.56);
  await t.settle(q, s); assert.equal(await own(), 190.56);
});
test("changing the amount after signing is refused by Solana", async () => {
  const q = await t.quote(me, 9, "latch"), s = await sign((await order(q)).bytes, seed);
  await assert.rejects(t.settle({ ...q, units: units(100) }, s)); assert.equal(await own(), 190.56);
});
test("someone else's signature is refused", async () => { const q = await t.quote(me, 9, "x"); await assert.rejects(t.settle(q, await sign((await order(q)).bytes, newSeed()))); });
test("Latch cannot take money without an allowance", async () => { await assert.rejects(t.pull(me, 5, "bill")); assert.equal(await own(), 190.56); });
test("bills stop at the ceiling the family signed", async () => {
  const q = await t.quote(me, 20, "bills", "allow"); await t.settle(q, await sign((await order(q)).bytes, seed));
  await t.pull(me, 14, "bill"); assert.equal(await own(), 176.56); await assert.rejects(t.pull(me, 14, "bill")); assert.equal(await own(), 176.56);
});
test("a refund returns the money", async () => { await t.refund(me, 9.44, "refund"); assert.equal(await own(), 186); });
test("when devnet is down it says so", async () => { c.down.on = true; await assert.rejects(t.open(me, 500), /not answering/); c.down.on = false; });
