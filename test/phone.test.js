import test from "node:test";
import assert from "node:assert/strict";
import { createECDH, createHash, generateKeyPairSync, hkdfSync, createDecipheriv, randomBytes, sign as nsign } from "node:crypto";
import { made, proved, b64, un } from "../src/passkey.js";
import { seal, sane } from "../src/push.js";
const O = "https://latch.test", sha = x => createHash("sha256").update(x).digest(), u = x => Buffer.from(x).toString("base64url");
// A stand-in for a phone's fingerprint reader.
function phone(host = "latch.test") {
  const k = generateKeyPairSync("ec", { namedCurve: "P-256" }), id = randomBytes(32), spki = u(k.publicKey.export({ type: "spki", format: "der" }));
  const auth = (flags, more = Buffer.alloc(0)) => Buffer.concat([sha(host), Buffer.from([flags]), Buffer.alloc(4), more]);
  const client = (type, challenge, origin) => Buffer.from(JSON.stringify({ type, challenge, origin }));
  return { id: u(id),
    make: (c, o = O) => ({ id: u(id), spki, alg: -7, client: u(client("webauthn.create", c, o)), auth: u(auth(0x45, Buffer.concat([Buffer.alloc(16), Buffer.from([0, 32]), id]))) }),
    get: (c, o = O, flags = 5) => { const a = auth(flags), cl = client("webauthn.get", c, o); return { id: u(id), client: u(cl), auth: u(a), sig: u(nsign("sha256", Buffer.concat([a, sha(cl)]), k.privateKey)) }; } };
}
test("a fingerprint signs in, many times over", async () => { const p = phone(), k = await made(p.make("c1"), "c1", O); for (let i = 0; i < 40; i++) await proved(p.get("n" + i), k, "n" + i, O); });
test("a used challenge, another site, another phone or no fingerprint is refused", async () => {
  const p = phone(), k = await made(p.make("c1"), "c1", O);
  await assert.rejects(proved(p.get("old"), k, "new", O)); await assert.rejects(proved(p.get("a", "https://evil.test"), k, "a", O));
  await assert.rejects(proved(phone().get("a"), k, "a", O)); await assert.rejects(proved(p.get("a", O, 1), k, "a", O));
  await assert.rejects(proved(phone("evil.test").get("a"), k, "a", O)); await assert.rejects(made(p.get("a"), "a", O));
});
test("an alert can be read by the phone it was sent to, and only there", async () => {
  const e = createECDH("prime256v1"); e.generateKeys(); const auth = randomBytes(16), keys = { p256dh: u(e.getPublicKey()), auth: u(auth) };
  const b = Buffer.from(await seal("Mum asks for $14", keys)), salt = b.subarray(0, 16), from = b.subarray(21, 86), body = b.subarray(86);
  const open = (ec, a) => { const ikm = Buffer.from(hkdfSync("sha256", ec.computeSecret(from), a, Buffer.concat([Buffer.from("WebPush: info\0"), ec.getPublicKey(), from]), 32)), k = Buffer.from(hkdfSync("sha256", ikm, salt, "Content-Encoding: aes128gcm\0", 16)), iv = Buffer.from(hkdfSync("sha256", ikm, salt, "Content-Encoding: nonce\0", 12)), d = createDecipheriv("aes-128-gcm", k, iv); d.setAuthTag(body.subarray(-16)); return Buffer.concat([d.update(body.subarray(0, -16)), d.final()]); };
  assert.equal(open(e, auth).toString(), "Mum asks for $14\x02"); assert.ok(!b.includes("Mum")); const x = createECDH("prime256v1"); x.generateKeys(); assert.throws(() => open(x, auth));
});
test("alerts only go to real phone services", () => {
  const keys = { p256dh: b64(new Uint8Array(65)), auth: b64(new Uint8Array(16)) }, is = e => !!sane({ endpoint: e, keys });
  assert.ok(is("https://fcm.googleapis.com/fcm/send/x") && is("https://web.push.apple.com/x"));
  for (const e of ["http://fcm.googleapis.com/x", "https://evil.test/x", "https://fcm.googleapis.com.evil.test/x", "https://fcm.googleapis.com@evil.test/", "https://fcm.googleapis.com:99/", "http://127.0.0.1/", "x"]) assert.ok(!is(e), e);
});
