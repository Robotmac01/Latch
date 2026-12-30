// Fingerprint sign-in. Checks what the phone sends, with nothing but the browser standard.
export const un = s => Uint8Array.from(atob(String(s).replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
export const b64 = u => btoa(String.fromCharCode(...new Uint8Array(u))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
const sha = x => crypto.subtle.digest("SHA-256", x);
const no = m => { throw new Error(m); };

async function look(m, type, challenge, origin) {
  const c = JSON.parse(new TextDecoder().decode(un(m.client))), a = un(m.auth);
  if (c.type !== type || c.challenge !== challenge || c.origin !== origin || c.crossOrigin) no("That sign-in was for another page");
  if (b64(a.slice(0, 32)) !== b64(await sha(new TextEncoder().encode(new URL(origin).hostname)))) no("That sign-in was for another site");
  // Bit 1: someone was there. Bit 4: the phone checked it was them.
  if ((a[32] & 5) !== 5) no("The phone did not check who you are");
  return a;
}
const ALG = { "-7": [{ name: "ECDSA", namedCurve: "P-256" }, { name: "ECDSA", hash: "SHA-256" }], "-257": [{ name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, { name: "RSASSA-PKCS1-v1_5" }] };
const load = (spki, alg) => ALG[alg] ? crypto.subtle.importKey("spki", un(spki), ALG[alg][0], false, ["verify"]) : no("This phone's key is not supported");

export async function made(m, challenge, origin) {
  const a = await look(m, "webauthn.create", challenge, origin);
  if (!(a[32] & 64) || b64(a.slice(55, 55 + (a[53] << 8 | a[54]))) !== m.id) no("The new key does not match");
  await load(m.spki, m.alg);
  return { spki: m.spki, alg: m.alg };
}
// ES256 signatures arrive as DER. The check wants two plain 32 byte numbers.
function raw(d) {
  const out = new Uint8Array(64); let p = 2;
  for (const end of [32, 64]) { const n = d[p + 1]; let v = d.slice(p + 2, p + 2 + n); while (v.length > 32) v = v.slice(1); out.set(v, end - v.length); p += 2 + n; }
  return out;
}
export async function proved(m, key, challenge, origin) {
  const a = await look(m, "webauthn.get", challenge, origin), h = new Uint8Array(await sha(un(m.client))), all = new Uint8Array(a.length + 32);
  all.set(a); all.set(h, a.length);
  const sig = un(m.sig);
  if (!await crypto.subtle.verify(ALG[key.alg][1], await load(key.spki, key.alg), String(key.alg) === "-7" ? raw(sig) : sig, all)) no("That sign-in did not match");
}
