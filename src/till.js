// Latch's own side of Solana devnet: it pays the network fees and hands out test dollars.
import { newSeed, address, sign, ata, ix, message, wire, order, b58, b64, un58, units } from "./solana.js";
const wait = ms => new Promise(r => setTimeout(r, ms)), hexed = u => b58(u);

export function till(env, store) {
  const url = env.SOL_RPC || "https://solana-devnet.gateway.tatum.io";
  async function rpc(method, params = []) {
    for (let i = 0; ; i++) {
      let r, j; try { r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(9000) }); j = await r.json(); } catch {}
      if (j && "result" in j) return j.result;
      if (i > 3 || (j?.error && r.status === 200 && j.error.code !== -32029)) { console.log("solana", method, r?.status, JSON.stringify(j?.error || "").slice(0, 300)); throw new Error(j?.error && r?.status === 200 ? "Solana refused it" : "Solana devnet is not answering"); }
      await wait(400 * 2 ** i);
    }
  }
  const hash = async () => (await rpc("getLatestBlockhash", [{ commitment: "confirmed" }])).value.blockhash;
  // Sends, then waits until the network has confirmed it.
  async function push(m, sigs) {
    const tx = b64(wire(m, sigs)), sig = sigs[m.signers[0]], go = () => rpc("sendTransaction", [tx, { encoding: "base64", preflightCommitment: "confirmed", maxRetries: 5 }]);
    await go();
    for (let i = 0; i < 40; i++) {
      await wait(i < 4 ? 500 : 900);
      const s = (await rpc("getSignatureStatuses", [[sig]])).value[0];
      if (s?.err) throw new Error("Solana refused it");
      if (/confirmed|finalized/.test(s?.confirmationStatus)) return sig;
      if (i % 8 === 7) await go().catch(() => {});
    }
    throw new Error("Solana devnet is slow. Try again");
  }
  async function keys() {
    let k = await store.get("till"); if (k) return k;
    const seed = newSeed(), mint = newSeed(); k = { seed: hexed(seed), at: await address(seed), mintSeed: hexed(mint), mint: await address(mint), ready: false };
    const first = await store.get("till"); if (first) return first;
    await store.put("till", k); return k;
  }
  const own = async (k, list, more = {}) => { const m = message(k.at, await hash(), list); return push(m, { [k.at]: await sign(m.bytes, un58(k.seed, 32)), ...Object.fromEntries(await Promise.all(Object.entries(more).map(async ([a, s]) => [a, await sign(m.bytes, un58(s, 32))]))) }); };
  async function ready() {
    const k = await keys(); if (k.ready) return k;
    if (!(await rpc("getAccountInfo", [k.mint, { encoding: "base64" }])).value) {
      const rent = await rpc("getMinimumBalanceForRentExemption", [82]), has = (await rpc("getBalance", [k.at])).value;
      if (has < 1e7) throw new Error("Solana devnet is not set up yet");
      await own(k, [ix.account(k.at, k.mint, rent, 82, "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"), ix.mint(k.mint, k.at), ix.wallet(k.at, await ata(k.at, k.mint), k.at, k.mint)], { [k.mint]: k.mintSeed });
    }
    k.ready = true; await store.put("till", k); return k;
  }
  const holds = async (k, who) => { const a = (await rpc("getAccountInfo", [await ata(who, k.mint), { encoding: "jsonParsed", commitment: "confirmed" }])).value; return a ? Number(a.data.parsed.info.tokenAmount.amount) / 1e6 : null; };

  return {
    info: async () => { const k = await keys(); return { till: k.at, mint: k.mint, ready: k.ready }; },
    // Opens the token account on first use and fills it with test dollars when it is low.
    async open(who, need = 0) {
      un58(who, 32); const k = await ready(); let has = await holds(k, who);
      if (has === null || has < need) {
        const give = Math.max(200, Math.ceil(need)), to = await ata(who, k.mint);
        await own(k, [ix.wallet(k.at, to, who, k.mint), ix.give(k.mint, to, k.at, units(give)), ix.memo("Latch test dollars")]); has = (has || 0) + give;
      }
      return { usd: Math.round(has * 100) / 100 };
    },
    async quote(who, usd, memo, kind = "pay") { const k = await ready(); return { kind, wallet: who, till: k.at, mint: k.mint, units: units(usd), memo, blockhash: await hash() }; },
    // The family signed exactly this quote. Latch signs as the one paying the network fee, and sends it.
    async settle(q, sig) { const k = await keys(), m = await order(q); return push(m, { [q.wallet]: sig, [k.at]: await sign(m.bytes, un58(k.seed, 32)) }); },
    // A regular bill, inside the ceiling the family signed.
    async pull(who, usd, memo) { const k = await ready(); return own(k, [ix.send(await ata(who, k.mint), k.mint, await ata(k.at, k.mint), k.at, units(usd)), ix.memo(memo)]); },
    async refund(who, usd, memo) { const k = await ready(); return own(k, [ix.send(await ata(k.at, k.mint), k.mint, await ata(who, k.mint), k.at, units(usd)), ix.memo(memo)]); }
  };
}
