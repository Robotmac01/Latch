import { signs } from "../src/rules.js";
const $ = (s, el = document) => el.querySelector(s);
const esc = t => String(t ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const path = location.pathname, app = $("#app"), home = $("#home");

// Metal on metal. Made in the browser, no sound files.
let ac;
function clunk(open) {
  try {
    ac ||= new AudioContext();
    const t = ac.currentTime;
    [[open ? 520 : 210, 0], [open ? 780 : 140, .07]].forEach(([f, d]) => {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = "square"; o.frequency.setValueAtTime(f, t + d); o.frequency.exponentialRampToValueAtTime(f / 2, t + d + .09);
      g.gain.setValueAtTime(.09, t + d); g.gain.exponentialRampToValueAtTime(.001, t + d + .13);
      o.connect(g).connect(ac.destination); o.start(t + d); o.stop(t + d + .15);
    });
  } catch {}
  navigator.vibrate?.(open ? [20, 40, 60] : 90);
}

// Press and hold to draw the bolt. A quick tap never opens the card.
function hold(el, label, done, on) {
  el.innerHTML = `<button class="hold" type="button"><i></i><span>${esc(label)}</span></button>`;
  const b = $("button", el), sp = $("span", b), MS = 1100;
  let start = 0, p = 0, raf, busy = false;
  const set = x => { p = x; b.style.setProperty("--p", x); on?.(x); };
  const loop = now => {
    if (start) set(Math.min(1, (now - start) / MS)); else set(Math.max(0, p - .06));
    if (start && p >= 1) { start = 0; busy = true; b.classList.add("on"); clunk(true); done({ say: t => sp.textContent = t, reset() { busy = false; b.classList.remove("on"); sp.textContent = label; raf = requestAnimationFrame(loop); } }); return; }
    if (start || p > 0) raf = requestAnimationFrame(loop);
  };
  const down = e => { if (busy || start) return; e.preventDefault(); start = performance.now(); cancelAnimationFrame(raf); raf = requestAnimationFrame(loop); };
  const up = () => { start = 0; };
  b.addEventListener("pointerdown", e => { b.setPointerCapture?.(e.pointerId); down(e); });
  ["pointerup", "pointercancel", "blur"].forEach(k => b.addEventListener(k, up));
  b.addEventListener("keydown", e => { if ([" ", "Enter"].includes(e.key)) down(e); });
  b.addEventListener("keyup", up); b.addEventListener("contextmenu", e => e.preventDefault());
}

const time = t => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });

// One person's live screen.
function pane(el, id, role, key, test) {
  let ws, v, skew = 0, was, sig, tries = 0, miss = 0, poll, folded = false;
  el.innerHTML = `<p class="big">Connecting</p>`;
  const live = () => ws?.readyState === 1;
  const post = m => fetch("/api/c/" + id, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key, m }) }).then(r => r.json()).then(r => { if (miss > 2) note(""); miss = 0; got(r); }, () => { if (++miss > 2 || m) note("No connection. Trying again.", "bad"); });
  const send = m => live() ? ws.send(JSON.stringify(m)) : post(m);
  const note = (t, c = "") => { const n = $(".live", el); if (n) { n.className = "live note " + c; n.textContent = t; n.hidden = !t; } };
  const connect = () => {
    ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws/${id}`);
    ws.onopen = () => { tries = 0; ws.send(JSON.stringify({ t: "hi", key })); };
    ws.onclose = e => { if (e.code !== 4001) setTimeout(connect, Math.min(8000, 500 * 2 ** tries++)); };
    ws.onmessage = e => got(JSON.parse(e.data));
  };
  const got = m => {
      if (m.gone) { clearInterval(poll); el.innerHTML = `<h2>This link does not work.</h2><a class="btn" href="/start">Set up a card</a>`; return; }
      if (m.v) { skew = m.now - Date.now(); v = m.v; draw(); }
      if (m.r) reply(m.r);
  };
  function reply(r) {
    if (r.error) return note(r.error, "bad");
    if (r.t !== "pay" && r.t !== "money") note("");
    if (r.t === "pay") note(r.by === "vibed" ? `Vibed ${r.ok ? "approved" : "declined"} it${r.why ? ": " + r.why : ""}.` : r.ok ? "The lock let it through. No card is connected yet." : "Blocked by the lock. No card is connected yet.", r.ok ? "good" : "bad");
    if (r.t === "money" && r.url?.startsWith("https://")) { note(`Pay ${r.usdc} USDC on Solana.`, "good"); open(r.url, "_blank", "noopener"); }
  }
  function draw() {
    const open = v.lock === "open", fam = role === "family";
    if (was && was !== v.lock && (open || was === "open")) clunk(open);
    was = v.lock;
    const s = JSON.stringify([v.lock, v.ask, v.held, v.code, v.card, v.mins]);
    if (s === sig) return void ($(".log", el).innerHTML = logs());
    const keep = $("[name=what]", el)?.value, live = $(".live", el), L = live && !live.hidden ? [live.textContent, live.className.replace("live note ", "")] : null;
    sig = s;
    const state = open ? "Open" : v.lock === "locking" ? (v.card && !v.card.ready ? "Making the card" : "Locking") : v.lock === "opening" ? "Opening" : "Locked";
    el.innerHTML = `<div class="top"><span>${esc(fam ? v.family : v.parent)}'s phone</span><span>${state}</span></div>
      <div class="vc ${folded ? "open" : ""}"><div class="bank-card ${fam ? "orange" : "travel"}"><em>Vibe</em><i class="chip"></i><b>${esc(v.parent)}'s card</b></div><div class="slip"><span>Open for one payment</span><span class="left"></span></div><div class="lid"><div class="bank-card green"><em>Vibe</em><i class="chip"></i><u></u><b>${v.card?.last4 ? "···· " + esc(v.card.last4) : "Locked"}</b></div></div></div>
      <p class="live note" aria-live="polite" hidden></p>${fam ? family(open) : parent(open)}
      ${test && !fam ? `<div class="row"><button class="btn dark pay">Try to pay $5</button></div>` : ""}<ul class="log">${logs()}</ul>`;
    const c = $(".vc", el);
    if (folded !== open) { folded = open; c.offsetWidth; requestAnimationFrame(() => c.classList.toggle("open", open)); }
    if (L) note(...L);
    if (keep && $("[name=what]", el)) $("[name=what]", el).value = keep;
    wire(open);
  }
  const logs = () => v.log.map(l => `<li><time>${time(l.at)}</time>${esc(l.text)}</li>`).join("");
  const parent = open => open ? `<p class="big">Pay now. It locks after one payment.</p><button class="btn lock">Lock it now</button>`
    : v.ask ? `<p class="big">Asked ${esc(v.family)}. Wait for a yes.</p><p class="note">Do not pay anyone another way.</p>`
    : `<form class="ask field"><label>What do you want to pay for?<input name="what" maxlength="140" required autocomplete="off"></label><label>How much, in dollars?<input name="amount" inputmode="decimal" autocomplete="off"></label><button class="btn">Ask ${esc(v.family)}</button></form>
       <div class="call field" hidden><p class="big">Is someone on the phone telling you to pay?</p><div class="row"><button class="btn" data-c="1">Yes</button><button class="btn dark" data-c="0">No</button></div></div>`;
  const family = open => (v.held ? `<div class="held"><p class="big">${esc(v.parent)} used the secret word.</p><p>The card is held. ${esc(v.parent)}'s screen looks normal. Call from another phone.</p><button class="btn safe">${esc(v.parent)} is safe</button></div>` : "")
    + (v.code ? `<div class="field"><label>Payment code</label><div class="codes">${[...v.code].map(c => `<i>${esc(c)}</i>`).join("")}</div></div>` : "")
    + (v.ask && !v.held ? `<p class="big">${esc(v.parent)} wants to pay${v.ask.amount ? " $" + v.ask.amount : ""}: ${esc(v.ask.what)}</p>${v.ask.signs.length ? `<ul class="signs">${v.ask.signs.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}<div class="yes"></div><button class="btn dark no">No, keep it locked</button>` : "")
    + (open ? `<button class="btn lock">Lock it now</button>` : !v.ask && !v.held ? `<p class="big">Nothing to answer.</p>` : "")
    + `<div class="field"><label>A yes lasts</label><div class="seg">${[1, 5, 10, 30].map(m => `<button data-m="${m}" class="${m === v.mins ? "on" : ""}">${m} min</button>`).join("")}</div></div>`
    + (v.card?.ready ? `<button class="btn money">Add $20 in USDC</button>` : "");
  function wire() {
    const on = (s, f) => el.querySelectorAll(s).forEach(b => b.onclick = () => f(b));
    const f = $(".ask", el);
    if (f) f.onsubmit = e => { e.preventDefault(); f.hidden = true; $(".call", el).hidden = false; };
    on("[data-c]", b => { note(""); send({ t: "ask", what: f.what.value, amount: f.amount.value.replace(/[^\d.]/g, "") || 0, onCall: b.dataset.c === "1" }); f.reset(); f.hidden = false; $(".call", el).hidden = true; });
    if ($(".yes", el)) { const q = v.ask.id; hold($(".yes", el), "Hold to say yes", h => { h.say("Opening"); send({ t: "yes", id: q }); }); }
    on(".no", () => send({ t: "no", id: v.ask.id })); on(".safe", () => send({ t: "safe" })); on(".lock", () => send({ t: "lock" }));
    on("[data-m]", b => send({ t: "mins", mins: +b.dataset.m })); on(".pay", () => { note("Paying"); send({ t: "pay", amount: 5 }); }); on(".money", () => send({ t: "money", amount: 20 }));
  }
  setInterval(() => { const l = $(".left", el); if (l && v?.until) { const s = Math.max(0, Math.round((v.until - Date.now() - skew) / 1000)); l.textContent = `${s / 60 | 0}:${String(s % 60).padStart(2, "0")}`; } }, 250);
  connect();
  poll = setInterval(() => live() || document.hidden || post(), 1500);
}

const make = b => fetch("/api/new", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }).then(r => r.json());
const link = (c, r) => `${location.origin}/c/${c.id}#${r[0]}.${c[r]}`;
async function qr(el, text) { try { const { renderSVG } = await import("https://cdn.jsdelivr.net/npm/uqr@0.1.2/+esm"); el.innerHTML = renderSVG(text, { border: 1 }); } catch { el.remove(); } }
const show = h => { app.hidden = false; app.innerHTML = h; };

if (path === "/start") {
  show(`<h1>Set up a card</h1><p>You decide. She pays.</p><form class="pane"><label class="field">Her name<input name="parent" placeholder="Mum" maxlength="24"></label><label class="field">Your name<input name="family" placeholder="Ada" maxlength="24"></label><label class="field">Secret word<input name="word" maxlength="24" autocomplete="off" placeholder="One word she would never use" pattern="\\s*\\S+\\s*"></label><p class="note">Tell her the word in person. If she types it, the card is held and you get an alarm.</p><p class="err"></p><button class="btn">Make the card</button></form>`);
  $("form").onsubmit = async e => {
    e.preventDefault(); const f = e.target, b = $("button", f); b.disabled = true;
    const [c, st] = await Promise.all([make({ parent: f.parent.value, family: f.family.value, word: f.word.value }), fetch("/api/status").then(r => r.json())]).catch(() => [{ error: "No connection. Try again." }]);
    if (c.error) { $(".err").textContent = c.error; b.disabled = false; return; }
    const her = link(c, "parent"), you = link(c, "family"), n = f.parent.value || "Mum";
    show(`<h1>Two links. Don't mix them.</h1><p>Yours opens the card. Hers can only ask.</p>${st.card === "none" ? `<p class="note">The card is not connected yet. You can test the lock.</p>` : ""}<div class="two"><div class="pane"><h2>For ${esc(n)}</h2><div class="qr"></div><button class="btn send">Send it to ${esc(n)}</button>${st.telegram ? `<a class="btn dark" href="https://t.me/${st.telegram}?start=${c.id}_${c.parent}">Her Telegram link</a>` : ""}</div><div class="pane"><h2>For you</h2><a class="btn" href="${you}">Open your screen</a>${st.telegram ? `<a class="btn dark" href="https://t.me/${st.telegram}?start=${c.id}_${c.family}">Answer in Telegram</a>` : ""}<p class="note">Save this link. It cannot be sent again.</p></div></div>`);
    qr($(".qr"), her);
    $(".send").onclick = async ev => { try { if (navigator.share) await navigator.share({ title: "Your Latch card", url: her }); else { await navigator.clipboard.writeText(her); ev.target.textContent = "Link copied"; } } catch {} };
  };
} else if (path === "/try") {
  show(`<h1>Try to break it</h1><p>Pay while it is locked. Then ask, say yes on the other side, and pay again. The secret word here is kettle.</p><p class="note" id="st">Making a card</p><div class="two"><div class="pane" id="A"></div><div class="pane" id="B"></div></div><div class="pane" style="margin-top:22px"><h2>Use a second phone</h2><div class="qr"></div><p>Scan to be the one who says yes.</p></div>`);
  (async () => {
    let c; try { c = JSON.parse(sessionStorage.latch); } catch {}
    const [n, st] = await Promise.all([c || make({ parent: "Mum", family: "Ada", word: "kettle", mins: 1 }), fetch("/api/status").then(r => r.json())]);
    if (n.error) return $("#st").textContent = n.error;
    try { sessionStorage.latch = JSON.stringify(n); } catch {}
    $("#st").textContent = st.card === "vibed-test" ? "Card: Vibed test card. No real money." : "The card is not connected yet. This tests the lock only.";
    pane($("#A"), n.id, "parent", n.parent, true); pane($("#B"), n.id, "family", n.family, true); qr($(".qr"), link(n, "family"));
  })().catch(() => $("#st").textContent = "No connection. Reload to try again.");
} else if (path.startsWith("/c/")) {
  const [r, k] = location.hash.slice(1).split(".");
  show(`<div class="pane" id="A" style="margin:auto"><p>Connecting</p></div>`);
  pane($("#A"), path.slice(3), r === "f" ? "family" : "parent", k || "", false);
} else {
  home.hidden = false;
  const hero = $(".hero");
  hold($("#heroHold"), "Hold to open", h => { h.say("Open"); setTimeout(() => { clunk(false); h.reset(); }, 2600); }, p => hero.style.setProperty("--o", p));
  const scan = () => { const s = signs($("#msg").value); $("#found").innerHTML = s.length ? s.map(x => `<li>${x}</li>`).join("") : `<li class="ok">No pressure found. Still ask.</li>`; };
  $("#msg").oninput = scan; $("#scan").onsubmit = e => e.preventDefault(); scan();
  // Relay's own timeline: three cards fold in turn, the last one lifts, the slips slide out.
  // It plays by itself, follows the scroll with Relay's two second glide, and answers a tap.
  const track = $(".track"), stack = $(".graphic"), layer = [1, 2, 3].map(i => $(".layer-" + i)), slips = track.querySelectorAll(".transaction");
  const ease = x => x < .5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2, glide = x => 1 - (1 - x) ** 4, clamp = x => Math.max(0, Math.min(1, x));
  const calm = matchMedia("(prefers-reduced-motion:reduce)").matches;
  let at = 0, frame, next, plays = 0;
  const draw = p => {
    const time = 3.1 + p * 2.8; at = p;
    [3.75, 3.5, 3.25].forEach((start, i) => layer[i].style.transform = `translateZ(${i + 1}px) rotateX(${-90 * ease(clamp(time - start))}deg)`);
    $(".card-carrier").style.transform = `translateY(${-30 - 20 * ease(clamp((time - 4.75) / .5))}%)`;
    [4.75, 4.9].forEach((start, i) => slips[i].style.transform = `translateY(${-250 * (1 - clamp(time - start)) ** 2}%)`);
    $(".scribble").style.setProperty("--k", ease(p));
  };
  const go = (to, ms, curve, done) => {
    const from = at, t0 = performance.now(); cancelAnimationFrame(frame); clearTimeout(next);
    const tick = now => { const x = clamp((now - t0) / ms); draw(from + (to - from) * curve(x)); x < 1 ? frame = requestAnimationFrame(tick) : done?.(); };
    frame = requestAnimationFrame(tick);
  };
  const play = () => go(1, 3600, x => x, () => next = setTimeout(() => go(0, 2200, ease, () => { if (++plays < 4) next = setTimeout(play, 1200); }), 2200));
  const follow = () => {
    const box = track.getBoundingClientRect(); if (box.bottom < 0) return;
    const p = clamp(-box.top / (track.offsetHeight - innerHeight));
    calm ? (cancelAnimationFrame(frame), draw(p)) : go(p, 2000, glide);
  };
  addEventListener("scroll", follow, { passive: true });
  stack.onclick = () => go(at > .5 ? 0 : 1, 2600, ease);
  draw(0); if (!calm && scrollY < 40) next = setTimeout(play, 900);
  if (location.hash) $(location.hash)?.scrollIntoView();
}
let L = 0; $("#mark").onclick = e => { L ^= 1; e.currentTarget.style.setProperty("--l", L); clunk(!L); };
