import { marks } from "../src/rules.js";
import { families, api } from "./store.js";
// Is this a scam? Works alone: no card, no sign-up. The message stays on the phone, and in the link you choose to send.
const esc = t => String(t ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const WHY = {
  "Asks for gift cards": "No real office is paid in gift cards.", "Rushing them": "Hurry stops you thinking. Anything real can wait a day.", "Wants it kept secret": "The person who says don't tell your family is the danger.",
  "Claims to be an official": "Anyone can type that. Call the office on a number you find yourself.", "Asks for a code or PIN": "No bank needs it. Whoever has it can empty the account.", "Promises easy money": "If it was real, they wouldn't need yours.",
  "Threatens to block an account": "Open your bank's app yourself and look. Don't use their link.", "Pretends to be family in trouble": "Call the number you already have for them.", "Wants to control the phone": "They will see your screen and move your money.",
  "Asks for a fee first": "Paying to receive money is the oldest trick there is.", "Wants your crypto wallet": "Nobody honest asks for this. It is the key to everything in it.", "Pushes a link": "The page behind it can look exactly like your bank."
};
const TRY = { Bank: "Dear customer, your account will be suspended today. Your BVN is not verified. Click the link below and enter your OTP immediately to avoid being blocked.", "New number": "Hi, it's me. I lost my phone, this is my new number. I need $200 urgently for something. Please don't tell anyone yet, I will explain.", Prize: "Congratulations! You won $5,000 in our promo. Pay a small fee of $20 for delivery and send us your PIN to receive it.", "Ordinary": "Hello, the light bill is ready. You can pay when you come on Saturday. Thank you." };
const enc = t => btoa(String.fromCharCode(...new TextEncoder().encode(t))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, ""), dec = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0)));

function result(text) {
  const all = marks(text); let at = 0, h = "";
  for (const m of all) { if (m.at < at) continue; h += esc(text.slice(at, m.at)) + `<mark>${esc(text.slice(m.at, m.at + m.len))}</mark>`; at = m.at + m.len; }
  const kinds = [...new Map(all.map(m => [m.sign, text.slice(m.at, m.at + m.len)])).entries()], n = kinds.length;
  return { n, html: `<p class="bubble">${h + esc(text.slice(at))}</p>
    <h2 class="verdict ${n ? "" : "calm"}">${n > 2 ? "This looks like a scam." : n ? `Be careful. ${n} warning sign${n > 1 ? "s" : ""}.` : "No warning signs we know."}</h2>
    ${n ? `<ul class="why">${kinds.map(([k, w]) => `<li><q>${esc(w)}</q><div><b>${esc(k.replace(" them", " you"))}</b><span>${WHY[k] || ""}</span></div></li>`).join("")}</ul><p class="rule">Don't pay, don't reply, don't tap. Call them on a number you already have.</p>` : `<p class="rule">That doesn't make it real. New tricks appear every day. If it asks for money or a code, call them on a number you already have.</p>`}` };
}
const wa = t => "https://wa.me/?text=" + encodeURIComponent(t);

export function check(app) {
  const $ = s => app.querySelector(s); let shared; try { const h = location.hash.match(/^#m=([\w-]+)$/); shared = h && dec(h[1]).slice(0, 1200); } catch {}
  if (shared) {
    const r = result(shared);
    app.innerHTML = `<div class="scam"><h1>They got this message. Is it real?</h1><section class="out">${r.html}
      <div class="row"><a class="btn" target="_blank" rel="noopener" href="${wa("That message looks like a scam. Don't pay and don't reply. Call me.")}">Tell them it's a scam</a><a class="btn line" target="_blank" rel="noopener" href="${wa("I'm not sure about that message. Don't do anything yet. Call me first.")}">Tell them to call you</a></div></section>
      <aside class="next2"><h2>Next time, the money waits for you.</h2><p>Give them a virtual card that stays locked until you say yes.</p><div class="row"><a class="btn sun" href="/start">Set up a card</a><a class="btn line" href="/check">Check another message</a></div></aside></div>`;
    $("[href='/check']").onclick = e => { e.preventDefault(); history.pushState(0, "", "/check"); check(app); };
    return;
  }
  app.innerHTML = `<div class="scam"><h1>Is this a scam?</h1><p class="sub">Paste the message. It stays on this phone until you share it.</p>
    <form><textarea rows="6" maxlength="1200" aria-label="Message" placeholder="Paste or type the message here"></textarea><div class="row"><button class="btn go">Check it</button><button class="btn line" type="button" data-paste>Paste</button></div><div class="tries"><span>Or try one</span>${Object.keys(TRY).map(k => `<button type="button" data-try="${k}">${k}</button>`).join("")}</div></form>
    <section class="out" hidden aria-live="polite"></section>
    <aside class="next2"><h2>Still not sure? Ask family.</h2><p>They see the message, the warning signs, and two ready answers.</p>${families().length ? `<button class="btn lime" type="button" id="warn" hidden>Warn everyone on Latch</button>` : ""}<a class="btn sun go" id="ask" hidden target="_blank" rel="noopener">Ask family on WhatsApp</a><a class="btn line" href="/start">Set up a card for them</a></aside></div>`;
  const f = $("form"), box = $("textarea"), out = $(".out"), ask = $("#ask"); let last;
  f.onsubmit = e => {
    e.preventDefault(); const t = box.value.trim(); if (!t) return box.focus();
    out.innerHTML = result(t).html; out.hidden = false; ask.hidden = false; const w = $("#warn");
    if (w) { w.hidden = false; w.disabled = false; w.textContent = "Warn everyone on Latch"; w.onclick = async () => { w.disabled = true; const r = await Promise.all(families().map(c => api("/api/c/" + c.id, { key: c.key, m: { t: "warn", text: t } }).then(x => x.r, () => null))); const ok = r.some(x => x?.ok); w.textContent = ok ? "They have been warned" : r.find(x => x?.error)?.error || "It did not send. Try again"; w.disabled = ok; }; }
    ask.href = wa(`I got this message. Is it real?\n${location.origin}/check#m=${enc(t)}`);
    if (t !== last && !Object.values(TRY).includes(t)) fetch("/api/checked", { method: "POST" }).catch(() => {}); last = t;
    out.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  app.querySelectorAll("[data-try]").forEach(b => b.onclick = () => { box.value = TRY[b.dataset.try]; f.requestSubmit(); });
  try { const m = sessionStorage["latch.msg"]; if (m) { delete sessionStorage["latch.msg"]; box.value = m; f.requestSubmit(); } } catch {}
  $("[data-paste]").onclick = async () => { try { box.value = (await navigator.clipboard.readText()).slice(0, 1200); f.requestSubmit(); } catch { box.focus(); } };
}
