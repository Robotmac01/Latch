// A real Solana runtime in memory (LiteSVM) behind the few RPC calls Latch makes. Used only in tests.
import { LiteSVM } from "litesvm";
import { b58, un58 } from "../src/solana.js";
export function chain() {
  const svm = new LiteSVM(), done = {}, down = { on: false }; svm.warpToSlot(10n);
  const dec = b => { const v = new DataView(b.buffer, b.byteOffset); return { amount: v.getBigUint64(64, true), delegate: v.getUint32(72, true) ? b58(b.slice(76, 108)) : null, delegated: v.getBigUint64(121, true) }; };
  const token = a => { const x = svm.getAccount(a); return x.exists ? dec(Uint8Array.from(x.data)) : null; };
  const call = ({ method, params: p }) => {
    if (method === "getLatestBlockhash") return { value: { blockhash: svm.latestBlockhash() } };
    if (method === "getMinimumBalanceForRentExemption") return Number(svm.minimumBalanceForRentExemption(BigInt(p[0])));
    if (method === "getBalance") { if (!svm.getBalance(p[0])) svm.airdrop(p[0], 1000000000n); return { value: Number(svm.getBalance(p[0])) }; }
    if (method === "getAccountInfo") { const x = svm.getAccount(p[0]); return { value: !x.exists ? null : p[1].encoding === "jsonParsed" ? { data: { parsed: { info: { tokenAmount: { amount: String(token(p[0]).amount) } } } } } : {} }; }
    if (method === "getSignatureStatuses") return { value: p[0].map(s => done[s] || null) };
    if (method === "sendTransaction") {
      const raw = new Uint8Array(Buffer.from(p[0], "base64")), n = raw[0], msg = raw.slice(1 + 64 * n), sigs = {};
      for (let i = 0; i < n; i++) sigs[b58(msg.slice(4 + 32 * i, 36 + 32 * i))] = raw.slice(1 + 64 * i, 65 + 64 * i);
      const id = b58(raw.slice(1, 65)); if (done[id]) return id;
      const r = svm.sendTransaction({ messageBytes: msg, signatures: sigs });
      if (typeof r.err === "function") throw Object.assign(new Error(String(r)), { logs: r.meta().logs() });
      svm.expireBlockhash(); done[id] = { err: null, confirmationStatus: "confirmed" }; return id;
    }
    throw new Error("no " + method);
  };
  return { svm, token, down, sent: done, answer(j) { if (down.on) return null; try { return { jsonrpc: "2.0", id: j.id, result: call(j) }; } catch (e) { return { jsonrpc: "2.0", id: j.id, error: { code: -32002, message: e.message, logs: e.logs } }; } } };
}
