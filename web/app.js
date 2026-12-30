import { signs, load, heard } from "../src/rules.js";
import { mem, cards, keepCard, dropCard, mine, keepMine } from "./store.js";
import { able, account, save, signIn, sync } from "./account.js";
import { ios, installed, canInstall, install, canAlert, alerts, alertsOn, alertsOff } from "./phone.js";
import { me, approve, receipt } from "./wallet.js";
import { check } from "./check.js";
import { board, shell } from "./family.js";
import { LANGS, say, speak } from "./words.js";
const $ = (s, el = document) => el.querySelector(s);
const esc = t => String(t ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
// On an iPhone, a personal link must keep its key when it is added to the Home Screen, so no app file is offered there.
if (!(ios && location.pathname.startsWith("/c/"))) document.head.insertAdjacentHTML("beforeend", `<link rel="manifest" href="/app.webmanifest">`);
if (cards().length || mine().length) { $("#in").textContent = "Dashboard"; }
const path = location.pathname, app = $("#app"), home = $("#home");

const clamp = x => Math.max(0, Math.min(1, x));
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

// Slide to open. A tap does nothing. The right arrow key works too.
const ARROW = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>`, TICK = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 13 4 4L19 7"/></svg>`;
function slide(el, label, done, on) {
  el.innerHTML = `<div class="slide" role="slider" tabindex="0" aria-label="${esc(label)}. Use the right arrow key." aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i></i><span>${esc(label)}</span><b>${ARROW}</b></div>`;
  const t = $(".slide", el), knob = $("b", t), sp = $("span", t);
  let p = 0, from = null, busy = false;
  const set = x => { p = Math.max(0, Math.min(1, x)); t.style.setProperty("--p", p); t.setAttribute("aria-valuenow", Math.round(p * 100)); on?.(p); };
  const end = () => {
    if (from === null && p < 1) return; from = null; t.classList.remove("drag");
    if (p < .92) return set(0);
    set(1); busy = true; t.classList.add("on"); knob.innerHTML = TICK; clunk(true);
    done({ say: x => sp.textContent = x, reset() { busy = false; t.classList.remove("on"); knob.innerHTML = ARROW; sp.textContent = label; set(0); } });
  };
  knob.addEventListener("pointerdown", e => { if (busy) return; e.preventDefault(); knob.setPointerCapture(e.pointerId); from = e.clientX; t.classList.add("drag"); });
  knob.addEventListener("pointermove", e => { if (from !== null) set((e.clientX - from) / (t.clientWidth - knob.offsetWidth - 12)); });
  ["pointerup", "pointercancel"].forEach(k => knob.addEventListener(k, end));
  t.addEventListener("keydown", e => { if (busy) return; if (e.key === "ArrowRight") { e.preventDefault(); set(p + .2); if (p >= .99) end(); } else if (e.key === "ArrowLeft") { e.preventDefault(); set(p - .2); } });
  t.addEventListener("blur", () => { if (!busy && from === null) set(0); });
}

const time = t => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });

const TURN = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9a8 8 0 0 1 14-3l2 2m0-5v5h-5M20 15a8 8 0 0 1-14 3l-2-2m0 5v-5h5"/></svg>`;
const LOCK = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3"/></svg>`;

// Say it instead of typing it. The phone's own speech service listens. Nothing is sent to the family until Ask is pressed.
const EAR = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
let hearing;
function listen(b, t, lang, done, bad) {
  if (hearing) return hearing.stop();
  const s = hearing = new EAR(), label = $("span", b); s.lang = { en: "en-NG", pcm: "en-NG", yo: "yo-NG", ig: "ig-NG", ha: "ha-NG" }[lang]; s.interimResults = true;
  b.classList.add("on"); label.textContent = t.hear; let text = "";
  s.onresult = e => { text = [...e.results].map(r => r[0].transcript).join(" "); label.textContent = text; };
  s.onerror = e => bad(e.error === "not-allowed" ? "The microphone is blocked. Allow it in your browser settings." : e.error === "no-speech" ? "Nothing was heard. Try again." : e.error === "language-not-supported" ? "This phone cannot listen in that language." : "It could not listen. Type it instead.");
  s.onend = () => { hearing = null; b.classList.remove("on"); label.textContent = t.tell; if (text) done(text); };
  s.start();
}

// Latch, whose card it is, and Vibe.
const FACE = n => `<em>Latch<small>${esc(n)}</small></em><i class="chip"></i><s>Vibe</s>`;

// The back of the card. Dots until there is a yes.
const BACK = (last4, n) => `<div class="bank-card black rear" aria-hidden="true"><i class="strip"></i><div class="sign"><i>${n?.test ? "Test card, cannot pay" : ""}</i><b>${n ? esc(n.cvv) : "•••"}</b><small>CVV</small></div><p class="num">${n ? esc(n.number.replace(/(.{4})(?=.)/g, "$1 ")) : `•••• •••• •••• ${esc(last4 || "••••")}`}</p><p class="exp"><small>Expires</small>${n ? esc(n.expiry) : "••/••"}</p></div>`;

// One person's live screen.
function pane(el, id, role, key, test, on = {}) {
  let lang = mem.get("lang", "en"), big = mem.get("big", false), cooled;
  let ws, v, skew = 0, was, sig, tries = 0, miss = 0, poll, folded = false;
  el.innerHTML = `<p class="big">Connecting</p>`;
  const live = () => ws?.readyState === 1;
  const post = m => fetch("/api/c/" + id, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key, m }) }).then(r => r.json()).then(r => { if (miss > 2) note(""); miss = 0; got(r); }, () => { if (++miss > 2 || m) note("No connection. Trying again.", "bad"); });
  let saw = mem.get("saw", []), asking = false, given;
  // The numbers live here for 30 seconds and nowhere else.
  let back = false, nums, link, hide; const cover = () => { clearTimeout(hide); nums = link = null; };
  const turn = on => { back = on; cover(); $(".vc", el)?.classList.toggle("turn", on); sig = null; setTimeout(draw, on ? 0 : 420); if (on && v.lock === "open" && v.card?.ready) send({ t: "see" }); };
  if (role === "parent") document.addEventListener("visibilitychange", () => { if (document.hidden && back) turn(false); });
  let slid, made; const usd = n => "$" + (Math.round(n * 100) / 100).toFixed(n % 1 ? 2 : 0);
  const send = m => m.t === "allow" && !m.pub ? me.then(pub => send({ ...m, pub })) : live() ? ws.send(JSON.stringify(m)) : post(m);
  const note = (t, c = "") => { const n = $(".live", el); if (n) { n.className = "live note " + c; n.textContent = t; n.hidden = !t; } };
  const connect = () => {
    ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws/${id}`);
    ws.onopen = () => { tries = 0; ws.send(JSON.stringify({ t: "hi", key })); };
    ws.onclose = e => { if (e.code !== 4001) setTimeout(connect, Math.min(8000, 500 * 2 ** tries++)); };
    ws.onmessage = e => got(JSON.parse(e.data));
  };
  const got = m => {
      if (m.wait) { on.alone?.(true); el.innerHTML = `<h2>Almost there.</h2><p>${esc(m.wait)} has to agree first. Keep this page open, it opens by itself.</p>`; sig = null; return; }
      if (m.gone) { clearInterval(poll); on.gone?.(); on.alone?.(true); el.innerHTML = on.gone ? `<h2>This link has ended.</h2><p>The dashboard moved to another phone, or this link was replaced.</p><div class="row"><a class="btn" href="/family">Sign in</a></div>` : `<h2>This link does not work.</h2><a class="btn" href="/start">Set up a card</a>`; return; }
      if (m.v) { skew = m.now - Date.now(); v = m.v; draw(); on.view?.(v); }
      if (m.r) reply(m.r);
  };
  function reply(r) {
    if (on.reply?.(r)) return;
    if (r.t === "push") return void (r.error && note(r.error, "bad"));
    if (r.t === "move" && r.key) { given = `${location.origin}/c/${id}#f.${r.key}`; asking = false; sig = null; return draw(); }
    if (r.t === "quote" && !r.error) {
      if (!r.q) return void send({ t: "yes", id: r.id });
      slid?.say(`Signing ${usd(r.total)}`);
      return void approve(r.q, "pay", r.total).then(sig => send({ t: "yes", id: r.id, sig }), e => { slid?.reset(); note(e.message, "bad"); });
    }
    if (r.t === "allow" && !r.error) return void (r.q && approve(r.q, "allow", r.total).then(sig => send({ t: "allowed", sig }), e => note(e.message, "bad")));
    if (r.t === "see" && !r.error) { if (!back || v.lock !== "open") return; nums = r.number ? r : null; link = r.url; hide = setTimeout(() => turn(false), 30000); sig = null; return draw(); }
    if (r.error) { if (r.t === "quote" || r.t === "yes") { slid?.reset(); slid = null; } return note(r.error, "bad"); }
    if (r.t !== "pay" && r.t !== "money") note("");
    if (r.t === "pay") note(r.by === "vibed" ? `Vibed ${r.ok ? "approved" : "declined"} it${!r.ok && r.why ? ": " + r.why : ""}.` : r.ok ? "The lock let it through. No card is connected yet." : "Blocked by the lock. No card is connected yet.", r.ok ? "good" : "bad");
    if (r.t === "money" && r.url?.startsWith("https://")) { note(`Pay ${r.usdc} USDC on Solana.`, "good"); open(r.url, "_blank", "noopener"); }
  }
  function draw() {
    const open = v.lock === "open", kin = role !== "parent", fam = role === "family", t = say(kin ? "en" : lang, v.family);
    if (was && was !== v.lock && (open || was === "open")) clunk(open);
    was = v.lock; if (!open && (nums || link)) { cover(); back = false; }
    const s = JSON.stringify([v.lock, v.ask, v.held, v.code, v.card, v.mins, v.due, v.step, v.open, v.pay, v.owner, v.warns, v.move && [v.move.ready, v.move.ready > Date.now() + skew], saw, asking, lang, big, v.ask?.cool > Date.now() + skew, back, !!nums, !!link]);
    // The wallet is made the first time there is something to pay.
    if (kin && v.pay && !made && adds()) { made = true; me.then(pub => v.wallet?.pub === pub || send({ t: "wallet", pub })); }
    if (s === sig) return void ($(".log", el).innerHTML = logs());
    const keep = $("[name=what]", el)?.value, much = $("[name=amount]", el)?.value, live = $(".live", el), L = live && !live.hidden ? [live.textContent, live.className.replace("live note ", "")] : null;
    sig = s;
    const state = open ? t.sOpen : v.lock === "locking" ? (v.card && !v.card.ready ? "Making the card" : "Locking") : v.lock === "opening" ? "Opening" : t.sLocked;
    el.classList.toggle("huge", big && !kin);
    el.innerHTML = `<div class="top"><span>${esc(fam ? v.family : kin ? v.backup : v.parent)}'s phone</span><span>${state}</span></div>
      <div class="vc ${folded ? "open" : ""} ${back ? "turn" : ""}"><div class="bank-card ${fam ? "orange" : kin ? "metal" : "travel"}">${FACE(v.owner)}<b>Open</b></div><div class="slip"><span>Open for one payment</span><span class="left"></span></div><div class="lid"><div class="bank-card black">${FACE(v.owner)}<b>${LOCK}${v.card?.last4 ? "···· " + esc(v.card.last4) : "Locked"}</b></div></div>${kin ? "" : BACK(v.card?.last4, nums)}</div>
      <div class="side"><p class="state">${state}</p><p class="live note" aria-live="polite" hidden></p>${kin || !v.card ? "" : `<div class="over"><button class="btn dark" data-turn aria-pressed="${back}">${TURN}${t.turn}</button>${nums ? `<button class="btn dark" data-copy>${t.copy}</button>` : link ? `<a class="btn" target="_blank" rel="noopener noreferrer" href="${esc(link)}">${t.turn}</a>` : ""}${back ? `<p class="note${nums ? " bad" : ""}">${esc(nums || link ? t.guard : open ? "..." : t.after)}</p>` : ""}${nums ? `<p class="sr">${esc(nums.number)}, CVV ${esc(nums.cvv)}, ${esc(nums.expiry)}</p>` : ""}</div>`}${news()}${kin ? family(open, fam) : parent(open, t)}
      ${test && !fam ? `<div class="row"><button class="btn dark pay" data-n="${open && v.open || 5}">${open && v.open ? "Pay" : "Try to pay"} $${open && v.open || 5}</button>${open && v.open && v.card ? `<button class="btn dark pay" data-n="200">Shop tries $200</button>` : ""}</div>` : ""}<ul class="log">${logs()}</ul>${role !== "family" && !test ? phoneRow(kin) : ""}</div>`;
    const c = $(".vc", el);
    if (folded !== open) { folded = open; c.offsetWidth; requestAnimationFrame(() => c.classList.toggle("open", open)); }
    if (L) note(...L);
    if ($("[name=what]", el)) { if (keep) $("[name=what]", el).value = keep; if (much) $("[name=amount]", el).value = much; }
    wire(open);
  }
  const logs = () => v.log.map(l => `<li><time>${time(l.at)}</time><span>${esc(l.text)}${receipt(l.sig)}</span></li>`).join("");
  const parent = (open, t) => (open ? `<p class="big">${t.open}</p><button class="btn lock">${t.lock}</button>`
    : v.ask ? `<p class="big">${esc(t.asked)}</p><p class="note">${t.other}</p>`
    : `${v.due?.length ? `<div class="field"><b>${t.bills}</b>${v.due.map(b => `<button class="btn sun due" data-b="${b.id}">${esc(b.what)}, $${b.amount}</button>`).join("")}</div>` : ""}<form class="ask field">${EAR ? `<button type="button" class="btn dark mic"><i></i><span>${t.tell}</span></button>` : ""}<label>${t.what}<input name="what" maxlength="140" required autocomplete="off"></label><label>${t.much}<input name="amount" inputmode="decimal" autocomplete="off"></label><button class="btn">${esc(t.ask)}</button></form>
       <div class="call field" hidden><p class="big">${t.phone}</p><div class="row"><button class="btn" data-c="1">${t.yes}</button><button class="btn dark" data-c="0">${t.no}</button></div></div>`)
    + `<div class="ease"><button data-big aria-pressed="${big}">${t.big}</button><button data-read>${t.read}</button><select aria-label="Language">${Object.entries(LANGS).map(([k, n]) => `<option value="${k}"${k === lang ? " selected" : ""}>${n}</option>`).join("")}</select></div>`;
  // A scam message someone in the family shared, and a dashboard moving to a new phone.
  const news = () => { const w = v.warns?.find(x => !saw.includes(x.id)), m = v.move, F = esc(v.family), B = esc(v.backup), me = role === "parent" ? v.parent : role === "family" ? v.family : v.backup, soon = m && m.ready > Date.now() + skew;
    return (m ? role === "parent" ? `<div class="moving"><p class="big">${B} says ${F} has a new phone.</p><p>Call ${F} on the number you know. If it is true, say yes.</p><div class="row"><button class="btn" data-mv="moveyes"${soon ? " disabled" : ""}>Yes, it is true<span class="ready"></span></button><button class="btn dark" data-mv="movestop">No, stop it</button></div></div>`
      : role === "family" ? `<div class="held"><p class="big">${B} is moving your dashboard to a new phone.</p><p>If you did not ask for this, stop it now.</p><button class="btn" data-mv="movestop">Stop it</button></div>`
      : `<div class="moving"><p class="big">Waiting for ${esc(v.parent)} to agree.</p>${given ? `<p>Send this link to ${F}. It works after ${esc(v.parent)} says yes. It is shown once.</p>` : ""}<div class="row">${given ? `<button class="btn" data-give>Send the link</button>` : ""}<button class="btn dark" data-mv="movestop">Stop it</button></div></div>` : "")
      + (w ? `<div class="warned"><p class="big">${w.by === me ? "You warned everyone." : `${esc(w.by)} got a scam message.`}</p><q>${esc(w.text)}</q><p>If you get it, don't pay and don't reply.</p><button class="btn dark" data-saw="${w.id}">OK</button></div>` : ""); };
  const phoneRow = kin => `<div class="ease this">${canAlert() || ios ? `<button data-ring>Alerts</button>` : ""}${canInstall() ? `<button data-home>Add to Home Screen</button>` : ""}${role === "backup" && !v.move ? `<button data-lost>${esc(v.family)} lost their phone</button>` : ""}</div>${asking ? `<div class="moving"><p class="big">Did you speak to ${esc(v.family)}?</p><p>Call the number you know. Never do this because of a message. ${esc(v.parent)} has to agree too.</p><div class="row"><button class="btn" data-mv="move">Yes, we spoke</button><button class="btn dark" data-lost>Not yet</button></div></div>` : ""}`;
  const cooling = () => v.ask?.cool > Date.now() + skew;
  const adds = () => v.pay && v.card?.ready && v.ask?.amount ? load(v.card.balance, v.ask.amount) : 0;
  // What a yes will do, before it is said.
  const fund = () => { if (!v.pay || !v.card?.ready) return ""; const a = adds(), b = v.card.balance || 0, top = b + a; return `<div class="fund">${a ? `<p><span>From your Solana wallet</span><b>${usd(a)}</b><small>plus Vibed's fee</small></p>` : ""}<p><span>${v.ask.amount ? "On the card" : "No amount given. On the card"}</span><b>${usd(top)}</b><small>the most a shop can take</small></p></div>`; };
  const steps = () => { const i = ["solana", "card", "open"].indexOf(v.step); return `<ol class="steps">${(v.step ? ["Paying from the wallet on Solana", "Loading the card", "Opening it"] : ["Opening it"]).map((t, n) => `<li class="${!v.step || n === i ? "now" : n < i ? "done" : ""}">${t}</li>`).join("")}</ol>`; };
  const other = by => by === "family" ? v.family : v.backup;
  const family = (open, fam) => (v.held ? `<div class="held"><p class="big">${esc(v.parent)} used the secret word.</p><p>The card is held. ${esc(v.parent)}'s screen looks normal. Call from another phone.</p>${fam ? `<button class="btn safe">${esc(v.parent)} is safe</button>` : ""}</div>` : "")
    + (v.code ? `<div class="field"><label>Payment code</label><div class="codes">${[...v.code].map(c => `<i>${esc(c)}</i>`).join("")}</div></div>` : "")
    + (v.lock === "opening" ? steps() : v.ask && !v.held ? `<p class="big">${esc(v.parent)} wants to pay${v.ask.amount ? " $" + v.ask.amount : ""}: ${esc(v.ask.what)}</p>${v.ask.signs.length ? `<ul class="signs">${v.ask.signs.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}${v.ask.yes.length ? `<p class="note good">${esc(v.ask.yes.map(other).join(" and "))} said yes.${v.ask.two ? " One more is needed." : ""}</p>` : v.ask.two ? `<p class="note">This one needs two people${v.backup ? `, you and ${esc(fam ? v.backup : v.family)}` : ""}.</p>` : ""}${cooling() ? `<div class="wait"><b class="cooling"></b><p>Nobody can open the card yet. Call ${esc(v.parent)} now.</p></div>` : v.ask.yes.includes(role) ? "" : `${fund()}<div class="yes"></div>`}<button class="btn dark no">No, keep it locked</button>` : "")
    + (open ? `<button class="btn lock">Lock it now</button>` : !v.ask && !v.held && v.lock !== "opening" ? `<p class="big">Nothing to answer.</p>` : "")
    + (!fam ? "" : `<div class="field"><label>A yes lasts</label><div class="seg">${[1, 5, 10, 30].map(m => `<button data-m="${m}" class="${m === v.mins ? "on" : ""}">${m} min</button>`).join("")}</div></div>`)
    + (fam && v.card?.ready && !v.pay ? `<button class="btn money">Add $20 in USDC</button>` : "");
  function wire() {
    const on = (s, f) => el.querySelectorAll(s).forEach(b => b.onclick = () => f(b));
    const f = $(".ask", el);
    if (f) f.onsubmit = e => { e.preventDefault(); f.hidden = true; $(".call", el).hidden = false; };
    on("[data-c]", b => { note(""); send({ t: "ask", what: f.what.value, amount: f.amount.value.replace(/[^\d.]/g, "") || 0, onCall: b.dataset.c === "1" }); f.reset(); f.hidden = false; $(".call", el).hidden = true; });
    if ($(".yes", el)) { const q = v.ask.id; slide($(".yes", el), "Slide to say yes", h => { if (!v.pay) { h.say("Opening"); return send({ t: "yes", id: q }); } slid = h; note(""); h.say("Checking the price"); me.then(pub => send({ t: "quote", id: q, pub })); }); }
    on(".no", () => send({ t: "no", id: v.ask.id })); on(".safe", () => send({ t: "safe" })); on(".lock", () => send({ t: "lock" }));
    on("[data-m]", b => send({ t: "mins", mins: +b.dataset.m })); on(".pay", b => { note("Paying"); send({ t: "pay", amount: +b.dataset.n }); }); on(".money", () => send({ t: "money", amount: 20 }));
    on("[data-turn]", () => turn(!back)); on("[data-copy]", async b => { try { await navigator.clipboard.writeText(nums.number); b.textContent = say(lang, v.family).copied; } catch {} });
    on(".due", b => send({ t: "bill", id: b.dataset.b }));
    on("[data-saw]", b => { mem.set("saw", saw = [b.dataset.saw, ...saw].slice(0, 30)); draw(); });
    on("[data-mv]", b => { if (b.dataset.mv === "movestop") given = null; b.disabled = true; send({ t: b.dataset.mv }); });
    on("[data-lost]", () => { asking = !asking; draw(); });
    on("[data-give]", async b => { try { if (navigator.share) await navigator.share({ title: "Your new Latch link", url: given }); else { await navigator.clipboard.writeText(given); b.textContent = "Link copied"; } } catch {} });
    on("[data-home]", async () => note(await install()));
    const ring = $("[data-ring]", el); if (ring) { alerts().then(s => { ring.setAttribute("aria-pressed", !!s && mem.get("ring", []).includes(id)); if (s && mem.get("ring", []).includes(id)) ring.textContent = "Alerts on"; }); ring.onclick = async () => { const l = mem.get("ring", []), is = ring.getAttribute("aria-pressed") === "true"; if (is) { await alertsOff(send); mem.set("ring", l.filter(x => x !== id)); note("Alerts are off."); } else { const e = await alertsOn(send); if (e) return note(e, "bad"); mem.set("ring", [id, ...l]); note("Alerts are on.", "good"); } sig = null; const n = $(".live", el), k = [n.textContent, n.className.replace("live note ", "")]; draw(); note(...k); }; }
    const mic = $(".mic", el); if (mic) mic.onclick = () => listen(mic, say(lang, v.family), lang, x => { const h = heard(x); f.what.value = h.what; if (h.amount) f.amount.value = h.amount; note(""); }, m => note(m, "bad"));
    on("[data-big]", () => { mem.set("big", big = !big); draw(); });
    on("[data-read]", () => { const call = $(".call", el), t = say(lang, v.family); const m = speak(v.lock === "open" ? t.open : v.ask ? `${t.asked} ${t.other}` : call && !call.hidden ? t.phone : `${t.sLocked}. ${t.what}`, lang); if (m) note(m); });
    if ($(".ease select", el)) $(".ease select", el).onchange = e => { mem.set("lang", lang = e.target.value); draw(); };
  }
  const mmss = at => { const s = Math.max(0, Math.round((at - Date.now() - skew) / 1000)); return `${s / 60 | 0}:${String(s % 60).padStart(2, "0")}`; };
  setInterval(() => { if (!v) return; const c = cooling(); if (cooled && !c) draw(); cooled = c; if (v.move) { const n = $(".ready", el), left = v.move.ready > Date.now() + skew; if (n) n.textContent = left ? ` ${mmss(v.move.ready)}` : ""; if (n && !left && n.parentNode.disabled) draw(); } const w = $(".cooling", el); if (w && c) w.textContent = mmss(v.ask.cool); const l = $(".left", el); if (l && v.until) l.textContent = mmss(v.until); }, 250);
  connect();
  poll = setInterval(() => live() || document.hidden || post(), 1500);
  return send;
}

const make = b => fetch("/api/new", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tz: Intl.DateTimeFormat().resolvedOptions().timeZone, ...b }) }).then(r => r.json());
const link = (c, r) => `${location.origin}/c/${c.id}#${r[0]}.${c[r]}`;
async function qr(el, text) { try { const { renderSVG } = await import("https://cdn.jsdelivr.net/npm/uqr@0.1.2/+esm"); el.innerHTML = renderSVG(text, { border: 1 }); } catch { el.remove(); } }
function dashboard(id, key) {
  if (!cards().some(c => c.id === id)) keepCard(id, key, "Card");
  const list = cards(), root = document.body; root.classList.add("bare"); sync();
  show(shell(list.map(c => `<a href="/c/${c.id}#f.${c.key}" data-id="${c.id}" ${c.id === id ? `aria-current="true"` : ""}><i class="mini"></i><span>${esc(c.name)}</span><small></small></a>`).join("") + `<a class="new" href="/start"><i class="mini">+</i><span>Add a card</span></a>`));
  root.onclick = e => { const a = e.target.closest(".mine a[data-id]"); if (a) { e.preventDefault(); if (a.dataset.id !== id) { history.pushState(0, "", a.href); location.reload(); } } };
  const state = (cid, x) => { app.querySelectorAll(`[data-id="${cid}"] small`).forEach(n => { n.textContent = x.gone ? "Gone" : x.v.held ? "Alarm" : x.v.ask ? "Asking" : x.v.lock === "open" ? "Open" : "Locked"; n.className = x.v?.held || x.v?.ask ? "hot" : ""; if (x.v) n.previousElementSibling.textContent = x.v.parent; }); };
  const look = () => document.hidden || list.forEach(c => c.id !== id && fetch("/api/c/" + c.id, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: c.key }) }).then(r => r.json()).then(x => state(c.id, x)).catch(() => {}));
  if (list.length > 1) { look(); setInterval(look, 5000); }
  let b; const send = pane($("#A"), id, "family", key, false, { alone: x => root.classList.toggle("alone", x), view: v => { root.classList.remove("alone"); if (cards().find(c => c.id === id)?.name !== v.parent) keepCard(id, key, v.parent); b.see(v); state(id, { v }); }, gone: () => { dropCard(id); sync(); }, reply: r => b.reply(r) });
  b = board(app, id, send, qr, true);
}
const show = h => { app.hidden = false; app.innerHTML = h; };
function door(why) {
  show(`<h1>Welcome back</h1><p>${why || "Your fingerprint or face opens your dashboard. No password."}</p><div class="pane">${able ? `<button class="btn" id="enter">Sign in</button><p class="err"></p>` : `<p>This browser has no fingerprint sign in. Open the link you saved.</p>`}<p class="note">New here? <a class="key" href="/start">Set up a card</a></p><p class="note">Lost your phone? Your second person can move your dashboard. They open their own Latch link and tap "lost their phone".</p></div>`);
  if (able) $("#enter").onclick = async e => { e.target.disabled = true; const r = await signIn(); if (!r.error && cards().length) return location.replace("/family"); e.target.disabled = false; $(".err").textContent = r.error || "No cards are saved with that fingerprint."; };
}

if (path === "/start") {
  show(`<h1>Set up a virtual card</h1><p>For anyone you look after.</p><form class="pane"><label class="field">Name on the card<input name="owner" required placeholder="First and last name" maxlength="30" autocomplete="off" pattern="\\s*\\S+\\s+\\S.*" title="First and last name"></label><label class="field">What you call them<input name="parent" placeholder="Dad, Grandma, Tobi" maxlength="24"></label><label class="field">Your name<input name="family" placeholder="Ada" maxlength="24"></label><label class="field">Secret word<input name="word" maxlength="24" autocomplete="off" placeholder="One word they would never use" pattern="\\s*\\S+\\s*"></label><p class="note">Tell them the word in person. If they type it, the card is held and you get an alarm.</p><p class="err"></p><button class="btn">Make the card</button></form>`);
  $("form").onsubmit = async e => {
    e.preventDefault(); const f = e.target, b = $("button", f); b.disabled = true;
    const [c, st] = await Promise.all([make({ owner: f.owner.value, parent: f.parent.value || f.owner.value.trim().split(/\s+/)[0], family: f.family.value, word: f.word.value }), fetch("/api/status").then(r => r.json())]).catch(() => [{ error: "No connection. Try again." }]);
    if (c.error) { $(".err").textContent = c.error; b.disabled = false; return; }
    keepCard(c.id, c.family, f.parent.value || f.owner.value.trim().split(/\s+/)[0]);
    const her = link(c, "parent"), you = link(c, "family"), n = f.parent.value || f.owner.value.trim().split(/\s+/)[0];
    show(`<h1>Two links. Don't mix them.</h1><p>Yours opens the card. Theirs can only ask.</p>${st.card === "none" ? `<p class="note">The card is not connected yet. You can test the lock.</p>` : ""}<div class="two"><div class="pane"><h2>For ${esc(n)}</h2><div class="qr"></div><button class="btn send">Send it to ${esc(n)}</button>${st.telegram ? `<a class="btn dark" href="https://t.me/${st.telegram}?start=${c.id}_${c.parent}">Their Telegram link</a>` : ""}</div><div class="pane"><h2>For you</h2><a class="btn" href="${you}">Open your dashboard</a>${st.telegram ? `<a class="btn dark" href="https://t.me/${st.telegram}?start=${c.id}_${c.family}">Answer in Telegram</a>` : ""}<div class="keep">${able ? `<p>Lose this phone and you lose the dashboard. Save it first.</p><button class="btn dark" id="save">${account() ? "Saved with your fingerprint" : "Save with my fingerprint"}</button><p class="err"></p>` : `<p>This phone remembers it. Keep the link somewhere safe too.</p><button class="btn dark" id="copy">Copy my link</button>`}</div></div></div>`);
    qr($(".qr"), her);
    if ($("#save")) $("#save").onclick = async e => { const b = e.target; if (account()) return; b.disabled = true; const r = await save(n); b.disabled = !r.error; b.textContent = r.error ? "Save with my fingerprint" : "Saved with your fingerprint"; $(".keep .err").textContent = r.error || ""; };
    if (account()) sync();
    if ($("#copy")) $("#copy").onclick = async e => { try { await navigator.clipboard.writeText(you); e.target.textContent = "Link copied"; } catch {} };
    $(".send").onclick = async ev => { try { if (navigator.share) await navigator.share({ title: "Your Latch card", url: her }); else { await navigator.clipboard.writeText(her); ev.target.textContent = "Link copied"; } } catch {} };
  };
} else if (path === "/try") {
  // The same card for different people. Each one gets a card of their own.
  const FOR = { parent: ["A parent", "Samuel Obi"], grandparent: ["A grandparent", "Ruth Bello"], brother: ["A brother", "David Musa"], friend: ["A friend", "Grace Adeyemi"] }, q = new URLSearchParams(location.search).get("for"), who = Object.hasOwn(FOR, q) ? q : "parent", slot = "latch." + who;
  show(`<h1>Try to break it</h1><div class="seg who" role="group" aria-label="Who is the card for?">${Object.entries(FOR).map(([k, [t]]) => `<button data-for="${k}" class="${k === who ? "on" : ""}" aria-pressed="${k === who}">${t}</button>`).join("")}</div><p>Pay while it is locked. Then ask for $14, say yes on the other side, and let the shop try to take $200. The secret word here is kettle.</p><p class="note" id="st">Making a card</p><div class="two"><div class="pane" id="A"></div><div class="pane" id="B"></div></div><h2 class="mid">Ada's dashboard</h2><div id="D"></div><div class="pane" style="margin-top:22px"><h2>Use a second phone</h2><div class="qr"></div><p>Scan to be the one who says yes.</p></div>`);
  app.querySelectorAll("[data-for]").forEach(b => b.onclick = () => { if (b.dataset.for !== who) location.href = "/try?for=" + b.dataset.for; });
  (async () => {
    let c; try { c = JSON.parse(sessionStorage[slot]); } catch {}
    const [n, st] = await Promise.all([c || make({ owner: FOR[who][1], parent: FOR[who][1].split(" ")[0], family: "Ada", word: "kettle", mins: 1, rules: { cool: 1, wait: 1 } }), fetch("/api/status").then(r => r.json())]);
    if (n.error) return $("#st").textContent = n.error;
    try { sessionStorage[slot] = JSON.stringify(n); } catch {}
    $("#st").textContent = st.card === "vibed-test" ? "Vibed test card and Solana devnet. No real money." : "The card is not connected yet. This tests the lock only.";
    pane($("#A"), n.id, "parent", n.parent, true); const send = pane($("#B"), n.id, "family", n.family, true, { view: v => b.see(v), reply: r => b.reply(r) }), b = board($("#D"), n.id, m => send(m), qr); qr($(".qr"), link(n, "family"));
  })().catch(() => $("#st").textContent = "No connection. Reload to try again.");
} else if (path.startsWith("/c/")) {
  const id = path.slice(3); let [r, k] = location.hash.slice(1).split(".");
  // From an alert the link has no key in it. This phone knows which one is its own.
  if (!k) { const c = cards().find(c => c.id === id), m = mine().find(m => m.id === id); [r, k] = c ? ["f", c.key] : m ? [m.role, m.key] : ["", ""]; }
  if (r === "f") dashboard(id, k);
  else if (!k) door("This phone does not have the key for this card.");
  else { keepMine(id, r, k); show(`<div class="pane" id="A" style="margin:auto"><p>Connecting</p></div>`); pane($("#A"), id, r === "b" ? "backup" : "parent", k, false); }
} else if (path === "/check") {
  app.hidden = false; check(app);
} else if (path === "/family") {
  const c = cards()[0], m = mine()[0];
  if (c) dashboard(c.id, c.key);
  else if (m) location.replace(`/c/${m.id}#${m.role}.${m.key}`);
  else door();
} else {
  home.hidden = false; document.body.classList.add("landing");
  // Slide, or use the switch: the same black card drops and theirs appears.
  const demo = $("#demo"), pick = document.querySelectorAll(".pick button"); let hold, timer2;
  const turn = open => { clearTimeout(timer2); demo.classList.toggle("open", open); pick.forEach((b, i) => { const on = !!i === open; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); }); if (!open) { hold?.reset(); hold = null; } };
  slide($("#heroHold"), "Slide to say yes", h => { hold = h; h.say("Open for one payment"); turn(true); timer2 = setTimeout(() => { clunk(false); turn(false); }, 4200); });
  pick.forEach((b, i) => b.onclick = () => { if (demo.classList.contains("open") !== !!i) { clunk(!!i); turn(!!i); } });
  const scan = () => { const s = signs($("#msg").value); $("#found").innerHTML = s.length ? s.slice(0, 5).map(x => `<li>${x}</li>`).join("") : `<li class="ok">No pressure found. Still ask.</li>`; };
  $("#msg").oninput = scan; $("#msg").onfocus = e => e.target.select(); scan();
  $("#scan").onsubmit = e => { e.preventDefault(); try { sessionStorage["latch.msg"] = $("#msg").value; } catch {} location.href = "/check"; };
  // The black card tilts and catches light under a pointer. The rocks drift a little.
  if (matchMedia("(hover:hover) and (prefers-reduced-motion:no-preference)").matches) {
    addEventListener("mousemove", e => { const r = $(".rocks").style; r.setProperty("--rx", (.5 - e.clientX / innerWidth) * 7 + "px"); r.setProperty("--ry", (.5 - e.clientY / innerHeight) * 4 + "px"); }, { passive: true });
    document.querySelectorAll(".graphic,#demo").forEach(g => { const s = g.style, t = $(".stack-space", g)?.style; g.onpointermove = e => { const b = g.getBoundingClientRect(), x = clamp((e.clientX - b.left) / b.width), y = clamp((e.clientY - b.top) / b.height); g.classList.add("lit"); s.setProperty("--x", x * 100 + "%"); s.setProperty("--y", y * 100 + "%"); t?.setProperty("--tx", (.5 - y) * 11 + "deg"); t?.setProperty("--ty", (x - .5) * 13 + "deg"); }; g.onpointerleave = () => { g.classList.remove("lit"); t?.setProperty("--tx", "0deg"); t?.setProperty("--ty", "0deg"); }; });
  }
  // Three cards fold in turn, the last appears in colour, the slips slide out. Timing after Relay's cards.
  // It plays by itself, follows the scroll, and answers a tap.
  const track = $(".track"), stack = $(".graphic"), layer = [1, 2, 3].map(i => $(".layer-" + i)), slips = track.querySelectorAll(".transaction");
  const ease = x => x < .5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2, glide = x => 1 - (1 - x) ** 4;
  const calm = matchMedia("(prefers-reduced-motion:reduce)").matches;
  let at = 0, frame, next, plays = 0;
  const draw = p => {
    const time = 3.1 + p * 2.8; at = p;
    [3.75, 3.5, 3.25].forEach((start, i) => layer[i].style.transform = `translateZ(${i + 1}px) rotateX(${-90 * ease(clamp(time - start))}deg)`);
    [4.75, 4.9].forEach((start, i) => slips[i].style.transform = `translateY(${-330 * (1 - clamp(time - start)) ** 2}%)`);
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
// The bolt locks the name when the footer comes into view. A tap opens and locks it.
const mark = $("#mark"); let L = 0; const bolt = l => mark.style.setProperty("--l", L = l);
new IntersectionObserver(e => bolt(+e[0].isIntersecting), { threshold: .55 }).observe(mark);
mark.onclick = () => { bolt(1 - L); clunk(!L); };
