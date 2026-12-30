// Phone alerts. Web Push (RFC 8291 and 8292) with the keys already in the platform, no library.
import { un, b64 } from "./passkey.js";
const te = new TextEncoder(), EC = { name: "ECDH", namedCurve: "P-256" };
const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let p = 0; for (const x of a) { o.set(x, p); p += x.length; } return o; };

export async function newKeys() {
  const k = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  return { pub: b64(await crypto.subtle.exportKey("raw", k.publicKey)), jwk: await crypto.subtle.exportKey("jwk", k.privateKey) };
}
// Only the push services phones really use. Anything else could point Latch at a stranger's server.
const HOSTS = /^(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[\w-]+\.notify\.windows\.com)$/;
export function sane(sub, test) {
  try {
    const u = new URL(sub.endpoint);
    if (!(test && u.origin === test) && !(u.protocol === "https:" && !u.port && HOSTS.test(u.hostname))) return null;
    if (un(sub.keys.p256dh).length !== 65 || un(sub.keys.auth).length !== 16 || sub.endpoint.length > 600) return null;
    return { endpoint: u.href, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } };
  } catch { return null; }
}
async function derive(ikm, salt, info, n) {
  const k = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, k, n * 8));
}
export async function seal(text, keys) {
  const me = await crypto.subtle.generateKey(EC, true, ["deriveBits"]), mine = new Uint8Array(await crypto.subtle.exportKey("raw", me.publicKey));
  const theirs = un(keys.p256dh), pub = await crypto.subtle.importKey("raw", theirs, EC, false, []), salt = crypto.getRandomValues(new Uint8Array(16));
  const both = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: pub }, me.privateKey, 256));
  const ikm = await derive(both, un(keys.auth), cat(te.encode("WebPush: info\0"), theirs, mine), 32);
  const key = await crypto.subtle.importKey("raw", await derive(ikm, salt, te.encode("Content-Encoding: aes128gcm\0"), 16), "AES-GCM", false, ["encrypt"]);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: await derive(ikm, salt, te.encode("Content-Encoding: nonce\0"), 12) }, key, cat(te.encode(text), new Uint8Array([2]))));
  return cat(salt, new Uint8Array([0, 0, 16, 0, 65]), mine, body);
}
export async function send(v, sub, text, site) {
  const part = o => b64(te.encode(JSON.stringify(o))), head = part({ typ: "JWT", alg: "ES256" }) + "." + part({ aud: new URL(sub.endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: site });
  const k = await crypto.subtle.importKey("jwk", v.jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const sig = b64(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, k, te.encode(head)));
  const r = await fetch(sub.endpoint, { method: "POST", redirect: "manual", headers: { authorization: `vapid t=${head}.${sig}, k=${v.pub}`, "content-encoding": "aes128gcm", "content-type": "application/octet-stream", ttl: "1800", urgency: "high" }, body: await seal(text, sub.keys) });
  return r.status;
}
