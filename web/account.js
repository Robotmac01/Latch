import { mem, every, merge, api } from "./store.js";
// Fingerprint sign-in. The phone makes the key. Cards and wallet are locked with it here, before they are saved.
const te = new TextEncoder(), un = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
const b64 = u => { let s = ""; for (const x of new Uint8Array(u)) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, ""); };
const hex = h => Uint8Array.from(h.match(/../g), x => parseInt(x, 16)), prf = { eval: { first: te.encode("latch vault, version one, 32 byte") } };
export const able = !!(globalThis.PublicKeyCredential && navigator.credentials?.create);
export const account = () => mem.get("account", null);
const start = async () => { const r = await api("/api/key/start", {}); if (r.error) throw new Error(r.error); return r.challenge; };
const kind = e => e.name === "NotAllowedError" ? "You closed it, or it took too long. Try again." : e.name === "InvalidStateError" ? "This phone is already saved." : e.message;

const key = k => crypto.subtle.importKey("raw", un(k), "AES-GCM", false, ["encrypt", "decrypt"]);
async function lock(k) {
  const l = every(); if (!k) return JSON.stringify({ v: 1, cards: l });
  const iv = crypto.getRandomValues(new Uint8Array(12)), wallet = localStorage["latch.wallet"];
  return JSON.stringify({ v: 1, iv: b64(iv), box: b64(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await key(k), te.encode(JSON.stringify({ cards: l, wallet })))) });
}
async function open(vault, k) {
  const o = JSON.parse(vault || "{}"); if (!o.box) return o;
  if (!k) throw new Error("This browser cannot unlock what you saved. Use the one you set it up with.");
  return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: un(o.iv) }, await key(k), un(o.box))));
}
// 32 bytes only this fingerprint can make again. Older phones do not give it, then only the card links are saved.
async function secret(out) { return out ? b64(await crypto.subtle.digest("SHA-256", out)) : null; }

export async function save(name) {
  try {
    const challenge = await start();
    const c = await navigator.credentials.create({ publicKey: {
      challenge: hex(challenge), rp: { name: "Latch", id: location.hostname }, user: { id: crypto.getRandomValues(new Uint8Array(16)), name: `Latch, ${name}'s card`, displayName: `Latch, ${name}'s card` },
      pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }], authenticatorSelection: { residentKey: "required", requireResidentKey: true, userVerification: "required" }, extensions: { prf }
    } });
    let p = c.getClientExtensionResults().prf, out = p?.results?.first;
    if (!out && p?.enabled) { const g = await navigator.credentials.get({ publicKey: { challenge: crypto.getRandomValues(new Uint8Array(32)), rpId: location.hostname, userVerification: "required", allowCredentials: [{ type: "public-key", id: c.rawId }], extensions: { prf } } }).catch(() => null); out = g?.getClientExtensionResults().prf?.results?.first; }
    const k = await secret(out), r = await api("/api/key/new", { challenge, id: b64(c.rawId), spki: b64(c.response.getPublicKey()), alg: c.response.getPublicKeyAlgorithm(), client: b64(c.response.clientDataJSON), auth: b64(c.response.getAuthenticatorData()), vault: await lock(k) });
    if (r.error) throw new Error(r.error);
    mem.set("account", { id: b64(c.rawId), token: r.token, k }); return {};
  } catch (e) { return { error: kind(e) }; }
}
export async function signIn() {
  try {
    const challenge = await start();
    const c = await navigator.credentials.get({ publicKey: { challenge: hex(challenge), rpId: location.hostname, userVerification: "required", extensions: { prf } } });
    const k = await secret(c.getClientExtensionResults().prf?.results?.first);
    const r = await api("/api/key/in", { challenge, id: b64(c.rawId), client: b64(c.response.clientDataJSON), auth: b64(c.response.authenticatorData), sig: b64(c.response.signature) });
    if (r.error) throw new Error(r.error);
    const o = await open(r.vault, k); merge(o.cards); if (o.wallet) localStorage["latch.wallet"] = o.wallet;
    mem.set("account", { id: b64(c.rawId), token: r.token, k }); return {};
  } catch (e) { return { error: kind(e) }; }
}
// Keeps two phones on the same account in step.
export async function sync() {
  const a = account(); if (!a) return;
  try {
    const r = await api("/api/key/get", a && { id: a.id, token: a.token }); if (r.out) return void mem.set("account", null); if (r.error) return;
    const o = await open(r.vault, a.k), was = JSON.stringify(o.cards), now = JSON.stringify(merge(o.cards));
    if (was !== now || o.wallet !== (a.k ? localStorage["latch.wallet"] : undefined)) await api("/api/key/save", { id: a.id, token: a.token, vault: await lock(a.k) });
  } catch {}
}
export async function forget() { const a = account(); mem.set("account", null); if (a) await api("/api/key/drop", { id: a.id, token: a.token }).catch(() => {}); }
