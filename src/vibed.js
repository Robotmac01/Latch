// Vibed Cards API. https://vibed.cards/developers/docs
export function vibed(env) {
  if (!env.VIBED_KEY) return null;
  const base = env.VIBED_URL || "https://vibed.cards/api/v1";
  // Every POST carries a key, so a repeat is never charged twice. A lock always gets a new one: an old key could replay an old answer and leave the card open.
  const call = async (method, path, body, idem = method === "POST" ? crypto.randomUUID() : "") => {
    const r = await fetch(base + path, {
      method, headers: { authorization: `Bearer ${env.VIBED_KEY}`, "content-type": "application/json", ...(idem ? { "idempotency-key": idem } : {}) },
      body: body ? JSON.stringify(body) : undefined
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j?.error?.message || j?.message || (typeof j?.error === "string" ? j.error : `Vibed answered ${r.status}`)), { status: r.status });
    return j;
  };
  return {
    test: env.VIBED_KEY.startsWith("vbd_test_"),
    issue: (ref, name, gen = "") => call("POST", "/cards", { type: "online", email: `${ref}@latch.card`, name, client_ref: ref }, ref + "-issue" + gen),
    topup: (id, amount, ref, gen = "") => call("POST", `/cards/${id}/topup`, { amount }, ref + "-topup" + gen),
    activate: id => call("POST", `/sandbox/cards/${id}/activate`),
    get: id => call("GET", `/cards/${id}`),
    // Number, expiry and CVV, or a single-use page. Never stored, never logged.
    reveal: id => call("GET", `/cards/${id}?reveal=true`).then(r => r.card || r),
    // Codes a shop asks for, from the last 30 minutes.
    codes: id => call("GET", `/cards/${id}/codes`).then(r => r.codes || []),
    freeze: id => call("POST", `/cards/${id}/freeze`),
    unfreeze: id => call("POST", `/cards/${id}/unfreeze`),
    buy: (id, amount_usd, merchant) => call("POST", `/sandbox/cards/${id}/transactions`, { amount_usd, merchant, outcome: "approved" }),
    history: id => call("GET", `/cards/${id}/transactions`),
    reset: () => call("POST", "/sandbox/reset"),
    checkout: (card_id, amount_usd, client_ref) => call("POST", "/payments", { type: "topup", card_id, amount_usd, client_ref }).then(r => r.payment || r),
    payment: id => call("GET", `/payments/${id}`).then(r => r.payment || r),
    // Sandbox only: tells Vibed the customer paid. With a live key the customer pays Vibed's own address.
    paid: id => call("POST", `/sandbox/payments/${id}/pay`, undefined, id + "-paid")
  };
}
// Vibed's sandbox shows every card as zeros. For a test card we draw digits of its own, the same each time, around Vibed's real last four.
// The check digit is always wrong, so it can never be anyone's real card.
export async function testFace(seed, last4) {
  const h = await hmac(seed, "face"), at = i => parseInt(h.slice(i * 4, i * 4 + 4), 16) % 10, end = String(last4).slice(-4).padStart(4, "0");
  let d = [4, ...Array.from({ length: 11 }, (_, i) => at(i)), ...end].map(Number);
  if (luhn(d)) d[11] = (d[11] + 1) % 10;
  return { number: d.join(""), cvv: [11, 12, 13].map(at).join("") };
}
export const luhn = d => [...d].map(Number).reverse().reduce((s, x, i) => s + (i % 2 ? (x * 2 > 9 ? x * 2 - 9 : x * 2) : x), 0) % 10 === 0;
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
export async function hmac(secret, text) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(text)));
}
export function same(a, b) {
  a = String(a || ""); b = String(b || "");
  let d = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i % (b.length || 1));
  return d === 0;
}
