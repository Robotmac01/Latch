// The few Solana pieces Latch needs, written out so the browser and the server build the very same bytes.
import { getPublicKeyAsync, signAsync, Point } from "@noble/ed25519";
const A = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
export function b58(u) {
  let n = 0n, s = ""; for (const x of u) n = n * 256n + BigInt(x);
  for (; n; n /= 58n) s = A[Number(n % 58n)] + s;
  for (const x of u) { if (x) break; s = "1" + s; }
  return s;
}
export function un58(s, len) {
  let n = 0n, z = 0; for (const c of s) { const i = A.indexOf(c); if (i < 0) throw new Error("Bad address"); n = n * 58n + BigInt(i); }
  const o = []; for (; n; n /= 256n) o.unshift(Number(n % 256n));
  while (s[z] === "1") { o.unshift(0); z++; }
  if (len && o.length !== len) throw new Error("Bad address");
  return Uint8Array.from(o);
}
export const b64 = u => btoa(String.fromCharCode(...u));
const cat = (...l) => { const o = new Uint8Array(l.reduce((a, x) => a + x.length, 0)); let i = 0; for (const x of l) { o.set(x, i); i += x.length; } return o; };
const u64 = n => { const o = new Uint8Array(8); new DataView(o.buffer).setBigUint64(0, BigInt(n), true); return o; };
const short = n => n < 128 ? [n] : [n & 127 | 128, n >> 7];
const utf = t => new TextEncoder().encode(t);
export const units = usd => Math.round(usd * 1e6);

export const SYSTEM = "11111111111111111111111111111111", TOKEN = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", ATA = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL", MEMO = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";
export const newSeed = () => crypto.getRandomValues(new Uint8Array(32));
export const address = async seed => b58(await getPublicKeyAsync(seed));
export const sign = async (msg, seed) => b58(await signAsync(msg, seed));

// Where a wallet's tokens live.
const known = {};
export async function ata(owner, mint) {
  const k = owner + mint; if (known[k]) return known[k];
  for (let bump = 255; bump >= 0; bump--) {
    const h = new Uint8Array(await crypto.subtle.digest("SHA-256", cat(un58(owner, 32), un58(TOKEN), un58(mint, 32), [bump], un58(ATA), utf("ProgramDerivedAddress"))));
    try { Point.fromBytes(h); } catch { return known[k] = b58(h); }
  }
}

const w = (key, signer) => ({ key, signer, write: true }), r = (key, signer) => ({ key, signer, write: false });
export const ix = {
  account: (payer, key, lamports, space, owner) => ({ p: SYSTEM, keys: [w(payer, true), w(key, true)], data: cat([0, 0, 0, 0], u64(lamports), u64(space), un58(owner)) }),
  mint: (mint, authority) => ({ p: TOKEN, keys: [w(mint)], data: cat([20, 6], un58(authority), [0]) }),
  wallet: (payer, to, owner, mint) => ({ p: ATA, keys: [w(payer, true), w(to), r(owner), r(mint), r(SYSTEM), r(TOKEN)], data: Uint8Array.of(1) }),
  give: (mint, to, authority, n) => ({ p: TOKEN, keys: [w(mint), w(to), r(authority, true)], data: cat([7], u64(n)) }),
  send: (from, mint, to, authority, n) => ({ p: TOKEN, keys: [w(from), r(mint), w(to), r(authority, true)], data: cat([12], u64(n), [6]) }),
  allow: (from, mint, who, owner, n) => ({ p: TOKEN, keys: [w(from), r(mint), r(who), r(owner, true)], data: cat([13], u64(n), [6]) }),
  memo: text => ({ p: MEMO, keys: [], data: utf(text) })
};
export function message(payer, blockhash, list) {
  const m = new Map([[payer, { key: payer, signer: true, write: true }]]);
  for (const i of list) { for (const k of i.keys) { const o = m.get(k.key); o ? (o.signer ||= k.signer, o.write ||= k.write) : m.set(k.key, { ...k }); } if (!m.has(i.p)) m.set(i.p, { key: i.p }); }
  const rank = k => k.key === payer ? -1 : (k.signer ? 0 : 2) + (k.write ? 0 : 1), all = [...m.values()].sort((a, b) => rank(a) - rank(b)), at = Object.fromEntries(all.map((k, i) => [k.key, i])), n = f => all.filter(f).length;
  return { signers: all.filter(k => k.signer).map(k => k.key), bytes: cat(
    [n(k => k.signer), n(k => k.signer && !k.write), n(k => !k.signer && !k.write)], short(all.length), ...all.map(k => un58(k.key, 32)), un58(blockhash, 32), short(list.length),
    ...list.map(i => cat([at[i.p]], short(i.keys.length), i.keys.map(k => at[k.key]), short(i.data.length), i.data))) };
}
export const wire = (m, sigs) => cat(short(m.signers.length), ...m.signers.map(k => { if (!sigs[k]) throw new Error("Not signed"); return un58(sigs[k], 64); }), m.bytes);

// The two things a family wallet ever signs. Both sides build them from the same facts.
// pay: one exact amount, once. allow: a ceiling for regular bills.
export async function order(q) {
  const from = await ata(q.wallet, q.mint);
  return message(q.till, q.blockhash, [q.kind === "allow" ? ix.allow(from, q.mint, q.till, q.wallet, q.units) : ix.send(from, q.mint, await ata(q.till, q.mint), q.wallet, q.units), ix.memo(q.memo)]);
}
