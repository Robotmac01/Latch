import { local, ceiling } from "../src/rules.js";
import { me, receipt } from "./wallet.js";
import { able, account, save, forget } from "./account.js";
import { mem } from "./store.js";
import { ios, installed, canInstall, install, canAlert, alerts, alertsOn, alertsOff } from "./phone.js";
// The family dashboard. Layouts from shadcn/ui: dashboard-01, notification settings, payout threshold,
// savings targets, upcoming payments, contribution history. Bar list and progress from Tremor.
const esc = t => String(t ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const usd = n => "$" + (Math.round((n || 0) * 100) / 100).toLocaleString("en-US", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
const mon = (m, o = { month: "short" }) => new Date(m + "-15T12:00:00Z").toLocaleDateString("en-GB", { ...o, timeZone: "UTC" });
const hour = h => String(h).padStart(2, "0") + ":00";
const ord = d => d + (d > 3 && d < 21 ? "th" : ["th", "st", "nd", "rd"][d % 10] || "th");

const I = Object.fromEntries(Object.entries({
  home: "M4 11 12 4l8 7v9h-5v-6H9v6H4z", rules: "M4 7h9m5 0h2M4 17h2m5 0h9M15.5 4.5v5M8.5 14.5v5", bills: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6", people: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21c0-4 3-6 7-6s7 2 7 6M16 4a4 4 0 0 1 0 7M18 15c3 .6 4 3 4 6", report: "M5 21V11M12 21V4M19 21v-7",
  paid: "m5 13 4 4L19 7", no: "M6 6l12 12M18 6 6 18", ask: "M4 5h16v11H9l-5 4z", key: "M14 10a4 4 0 1 0-4 4c.7 0 1.400-.2 2-.5L14 15h2v2h2v2h3v-3l-7-6z", lock: "M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3", dot: "M12 11v2", two: "M9 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM17 13a3 3 0 1 0 0-6M2 21c0-4 3-6 7-6s7 2 7 6M18 16c3 0 4 2 4 5", clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2", pass: "M4 12h14m-5-5 5 5-5 5", wallet: "M4 7h14a2 2 0 0 1 2 2v9H4zM4 7l11-3v3M16 13h4", moon: "M20 14A8 8 0 1 1 10 4a7 7 0 0 0 10 10z", gauge: "M4 18a9 9 0 1 1 16 0M12 14l4-5"
}).map(([k, d]) => [k, `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`]));
const NAV = [["home", "Home"], ["rules", "Rules"], ["bills", "Bills"], ["people", "People"], ["report", "Report"]];
const nav = () => NAV.map(([k, n]) => `<button data-tab="${k}">${I[k]}<span>${n}</span></button>`).join("");

export const shell = cards => `<div class="shell"><aside class="rail"><a class="logo" href="/"><i></i>latch</a><nav aria-label="Dashboard">${nav()}</nav><div class="mine"><small>Cards</small>${cards}</div></aside>
  <div class="work"><header class="hi"><a class="logo" href="/"><i></i>latch</a><div><h1></h1><p></p></div><div class="mine">${cards}</div></header>
  <p class="unsaved" hidden></p><section class="home"><div class="pane" id="A"></div><div class="pair"><div class="purse" hidden></div><div class="ledger"></div></div><div class="duo"><div class="card spend"></div><div class="card feed"></div></div></section><section class="tab" hidden></section></div>
  <nav class="dock" aria-label="Dashboard">${nav()}</nav></div><p class="toast" role="status" hidden></p>`;

export function board(el, id, send, qr, full) {
  let v, tab = full ? "home" : "rules", asked, month, sig, link, timer, ringing = false;
  if (!full) el.innerHTML = `<div class="ledger"></div><div class="card"><div class="tabs">${NAV.slice(1).map(([k, n]) => `<button data-tab="${k}">${n}</button>`).join("")}</div><div class="tab"></div></div><p class="toast" role="status" hidden></p>`;
  const $ = s => el.querySelector(s), body = $(".tab");
  const toast = (t, bad) => { const n = $(".toast"); n.textContent = t; n.className = "toast" + (bad ? " bad" : ""); n.hidden = false; clearTimeout(timer); timer = setTimeout(() => n.hidden = true, 3500); };
  // Alerts belong to one card on one phone.
  const rings = () => mem.get("ring", []), redraw = () => { sig = null; if (v) draw(); };
  if (full) { alerts().then(s => { ringing = !!s && rings().includes(id); if (ringing) send({ t: "push", sub: s.toJSON() }); redraw(); }); addEventListener("latch-install", redraw); }
  const nag = () => { const n = $(".unsaved"); if (!n) return; const no = able && !account(), al = !no && canAlert() && !ringing && Notification.permission !== "denied"; n.hidden = !(no || al) || mem.get("later", 0) > Date.now(); const h = no ? `<span>Not saved yet. Lose this phone and you lose this dashboard.</span><button class="btn small" data-save>Save with my fingerprint</button>` : `<span>Get an alert when ${esc(v.parent)} asks.</span><button class="btn small" data-ring>Turn on alerts</button>`; if (n.dataset.h !== h) { n.dataset.h = h; n.innerHTML = h + `<button class="key" data-later>Later</button>`; } };
  const set = rules => send({ t: "rules", rules });
  const seg = (k, opts) => `<div class="seg">${opts.map(([n, l]) => `<button data-k="${k}" data-n="${n}" aria-pressed="${v.rules[k] === n}" class="${v.rules[k] === n ? "on" : ""}">${l}</button>`).join("")}</div>`;
  const hours = (k, l) => `<label>${l}<select data-h="${k}">${Array.from({ length: 24 }, (_, h) => `<option value="${h}"${h === v.rules[k] ? " selected" : ""}>${hour(h)}</option>`).join("")}</select></label>`;
  const cap = (k, l, max, step) => { const c = v.rules[k], u = v.spent[k]; return `<div class="cap"><div class="between"><label for="${id}${k}">${l}</label><b data-v>${c ? usd(c) : "No limit"}</b></div><input id="${id}${k}" type="range" data-r="${k}" min="0" max="${max}" step="${step}" value="${c}">${c ? `<div class="bar"><i style="width:${Math.min(100, u / c * 100)}%"></i></div><small>${usd(u)} spent, ${usd(Math.max(0, c - u))} left</small>` : ""}</div>`; };

  const views = {
    rules: () => { const need = "Needs a second person.", add = `<button class="btn mini2" data-tab="people">Add a second person</button>`, B = esc(v.backup), P = esc(v.parent);
      const opt = (i, h, p, c) => `<article class="opt"><i class="ic">${I[i]}</i><h3>${h}</h3><p>${p}</p>${c}</article>`;
      return `<div class="opts">
      ${v.card ? opt("wallet", "Pay on yes", v.rules.pay ? `Your money stays in your Solana wallet. A yes loads only what ${P} asked for.` : `The money sits on the card. A shop can take all of it once it is open.`, `<button class="sw" role="switch" aria-checked="${v.rules.pay}" aria-label="Pay on yes" data-payon></button>`).replace('"opt"', '"opt wide"') : ""}
      ${opt("two", "Two people for big amounts", v.backup ? `${B} must say yes too.` : need, v.backup ? seg("two", [[0, "Off"], [50, "$50"], [100, "$100"], [250, "$250"]]) : add)}
      ${opt("clock", "Cooling off", `Someone on the phone with ${P}? Nobody can open the card.`, seg("cool", [[0, "Off"], [1, "1 min"], [10, "10 min"], [30, "30 min"]]))}
      ${opt("pass", "If you don't answer", v.backup ? `Send the request to ${B}.` : need, v.backup ? seg("wait", [[0, "Never"], [1, "1 min"], [5, "5 min"], [15, "15 min"]]) : add)}
      ${opt("moon", "Quiet hours", v.backup ? "The card needs two people at night." : "Nobody can open the card at night.", `<div class="night"><button class="sw" role="switch" aria-checked="${v.rules.quiet}" aria-label="Quiet hours" data-q></button>${v.rules.quiet ? hours("from", "From") + hours("to", "To") : ""}</div>`)}
      ${opt("gauge", "Limits", "They hold even after a yes.", `<div class="caps">${cap("day", "Daily", 500, 10)}${cap("month", "Monthly", 3000, 50)}</div><p class="fine">Limits stop the card from opening. A shop can never take more than what is on the card${v.card?.balance !== undefined ? `, now ${usd(v.card.balance)}` : ""}.</p>`).replace('"opt"', '"opt wide"')}</div>`; },
    bills: () => `${full ? "" : `<p class="lead">Say yes once. ${esc(v.parent)} opens the card for it alone, once a month.</p>`}
      ${v.bills.length ? `<ul class="items">${v.bills.map(b => `<li><div><b>${esc(b.what)}</b><small>From the ${ord(b.day)}, for five days${b.used === local(Date.now(), v.tz).month ? ". Used this month" : ""}</small></div><span class="badge">${usd(b.amount)}</span><button class="rm" data-drop="${b.id}" aria-label="Remove ${esc(b.what)}">Remove</button></li>`).join("")}</ul>` : `<p class="none">No regular bills yet.</p>`}
      ${v.pay && v.bills.length ? `<div class="sum"><i class="ic">${I.wallet}</i><p>${signed() ? `You signed for up to <b>${usd(v.wallet.allow)}</b> of bills on Solana. Latch can't take more.` : `Not signed yet. ${esc(v.parent)} can't use these until you sign.`}</p>${signed() ? "" : `<button class="btn mini2" data-allow>Sign for the bills</button>`}</div>` : ""}
      <form class="bill"><label>Bill<input name="what" maxlength="40" placeholder="Light" required></label><label>Amount<input name="amount" inputmode="decimal" placeholder="14" required></label><label>Day<input name="day" type="number" min="1" max="28" value="${Math.min(28, local(Date.now(), v.tz).day)}" required></label><button class="btn">Add</button></form>`,
    people: () => `<ul class="items"><li><i class="av">${esc(v.family[0])}</i><div><b>${esc(v.family)}</b><small>Says yes. Sets the rules.</small></div></li>
      ${v.backup ? `<li><i class="av two">${esc(v.backup[0])}</i><div><b>${esc(v.backup)}</b><small>Second yes. Answers when ${esc(v.family)} doesn't.</small></div><button class="rm" data-dropb>Remove</button></li>` : ""}<li><i class="av mum">${esc(v.parent[0])}</i><div><b>${esc(v.parent)}</b><small>Asks and pays. Can never say yes.</small></div></li></ul>
      <form class="add" data-owner><label>Name on the card<input name="name" maxlength="30" placeholder="First and last name" value="${esc(/\s/.test(v.owner) ? v.owner : "")}" required></label><button class="btn">Save</button></form>
      ${link ? `<div class="share"><div class="qr"></div><div><b>${esc(v.backup)}'s link</b><p>Send it now. It is shown once.</p><div class="row"><button class="btn" data-share>Send it</button><a class="btn dark" target="_blank" href="${link}">Open it</a></div></div></div>`
        : `<form class="add"><label>${v.backup ? "Change the second person" : "Add a second person"}<input name="name" maxlength="24" placeholder="Brother, sister, friend" required></label><button class="btn">${v.backup ? "Change" : "Add"}</button></form>`}
      ${full ? `<h2 class="ph">This phone</h2><ul class="items phone">
        ${able ? `<li><i class="ic">${I.key}</i><div><b>Fingerprint sign in</b><small>${account() ? account().k ? "On. Your cards and wallet are locked with it." : "On. Your cards are saved. The wallet stays on this phone." : "Off. Lose this phone and you lose the dashboard."}</small></div>${account() ? `<button class="rm" data-forget>Turn off</button>` : `<button class="btn mini2" data-save>Turn on</button>`}</li>` : ""}
        <li><i class="ic">${I.ask}</i><div><b>Alerts</b><small>${ringing ? "On. This phone tells you when they ask." : canAlert() ? "Off. You only see requests when Latch is open." : ios ? "Add Latch to your Home Screen first." : "This browser has no alerts."}</small></div>${canAlert() ? `<button class="sw" role="switch" aria-checked="${ringing}" aria-label="Alerts" data-ring></button>` : ""}</li>
        ${installed() ? "" : `<li><i class="ic">${I.home}</i><div><b>Add to Home Screen</b><small>${canInstall() && !ios ? "Opens like an app." : ios ? "Tap Share, then Add to Home Screen." : "Use your browser menu, then Add to Home Screen."}</small></div>${canInstall() && !ios ? `<button class="btn mini2" data-home>Add</button>` : ""}</li>`}</ul>` : ""}`,
    report: () => {
      const now = local(Date.now(), v.tz).month, months = Array.from({ length: 6 }, (_, i) => { const [y, m] = now.split("-").map(Number), d = new Date(Date.UTC(y, m - 6 + i, 15)); return d.toISOString().slice(0, 7); });
      month = months.includes(month) ? month : now;
      const of = (l, m) => l.filter(x => local(x.at, v.tz).month === m), sum = l => l.reduce((a, x) => a + x.amount, 0);
      const tot = months.map(m => sum(of(v.pays, m).filter(p => p.ok))), max = Math.max(...tot, 1), rows = of(v.pays, month), paid = rows.filter(p => p.ok), st = of(v.stops, month);
      const by = {}; for (const p of paid) by[p.what || p.where] = (by[p.what || p.where] || 0) + p.amount; const list = Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 6), top = list[0]?.[1] || 1;
      const all = [...rows.map(p => ({ ...p, k: p.ok ? "Paid" : "Blocked" })), ...st.map(p => ({ ...p, k: "Stopped" }))].sort((a, b) => b.at - a.at).slice(0, 60);
      return `<h2 class="ph">${esc(v.parent)}'s card, ${mon(month, { month: "long", year: "numeric" })}</h2><div class="hist">${months.map((m, i) => `<button data-mon="${m}" aria-pressed="${m === month}" class="${m === month ? "on" : ""}" aria-label="${mon(m, { month: "long" })}, ${usd(tot[i])}"><em>${tot[i] ? usd(tot[i]) : ""}</em><i style="height:${Math.max(3, tot[i] / max * 100)}%"></i><span>${mon(m)}</span></button>`).join("")}</div>
        <div class="trio"><div><small>Spent</small><b>${usd(sum(paid))}</b></div><div><small>Blocked by the lock</small><b>${rows.length - paid.length}</b></div><div><small>Risky, stopped</small><b>${st.length}</b></div></div>
        ${list.length ? `<div class="blist">${list.map(([n, a]) => `<div><span><i style="width:${Math.max(2, a / top * 100)}%"></i><b>${esc(n)}</b></span><em>${usd(a)}</em></div>`).join("")}</div>` : ""}
        ${all.length ? `<div class="scroll"><table><thead><tr><th>Date</th><th>What</th><th>Approved by</th><th></th><th>Amount</th></tr></thead><tbody>${all.map(p => `<tr><td>${new Date(p.at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</td><td>${esc(p.what || p.where)}</td><td>${esc(p.by || "")}</td><td><span class="badge ${p.k}">${p.k}</span></td><td>${usd(p.amount)}</td></tr>`).join("")}</tbody></table></div><div class="row noprint"><button class="btn" data-print>Print or save as PDF</button></div>` : `<p class="none">Nothing this month.</p>`}`;
    }
  };

  const signed = () => (v.wallet?.allow || 0) >= ceiling(v.bills) / 12;
  // Fourteen days of spending, on the family's clock.
  function days() {
    const by = {}, out = []; for (const p of v.pays) if (p.ok) { const d = local(p.at, v.tz).date; by[d] = (by[d] || 0) + p.amount; }
    for (let i = 13; i >= 0; i--) { const at = Date.now() - i * 864e5, d = local(at, v.tz).date; out.push([new Date(d + "T12:00:00Z"), by[d] || 0]); } return out;
  }
  function draw() {
    const kept = v.stops.reduce((a, x) => a + x.amount, 0), c = v.card, m = v.rules.month, left = c?.ready && c.balance !== undefined;
    const lines = [["On the card", left ? usd(c.balance) : "None yet"], [m ? `Spent this month, of ${usd(m)}` : "Spent this month", usd(v.spent.month), m ? `<span class="bar"><i style="width:${Math.min(100, v.spent.month / m * 100)}%"></i></span>` : ""], ["Risky asks stopped", v.stops.length], ["Kept safe", usd(kept)]];
    $(".ledger").innerHTML = lines.map(([l, n, f]) => `<div><span>${l}</span><b>${n}</b>${f || ""}</div>`).join("");
    el.querySelectorAll("[data-tab]:not(.btn)").forEach(b => { const on = b.dataset.tab === tab; b.classList.toggle("on", on); on ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"); if (b.dataset.tab === "home") b.classList.toggle("hot", !!v.ask || !!v.held); });
    if (full) {
      const home = tab === "home", T = { rules: ["Rules", `What ${v.parent}'s card can and can't do.`], bills: ["Regular bills", `Say yes once. ${v.parent} opens the card for it, once a month.`], people: ["People", "Who can ask, and who can say yes."], report: ["Report", "Every payment, and who agreed to it."] };
      $(".hi h1").textContent = home ? `${v.parent}'s card` : T[tab][0];
      $(".hi p").textContent = home ? (v.held ? `${v.parent} needs you now.` : v.ask ? `${v.parent} is asking.` : v.lock === "open" ? "Open for one payment." : "Nothing moves until you say yes.") : T[tab][1];
      $(".home").hidden = !home; body.hidden = home;
      if (v.ask && !asked && !home) toast(`${v.parent} is asking. Go to Home.`); asked = !!v.ask;
      const d = days(), max = Math.max(...d.map(x => x[1]), 1), sum = d.reduce((a, x) => a + x[1], 0);
      $(".spend").innerHTML = `<div class="between"><h2>Last 14 days</h2><b>${usd(sum)}</b></div>${!sum ? `<p class="none">Nothing spent yet. It shows up here by day.</p>` : `<div class="spark" role="img" aria-label="${usd(sum)} spent in 14 days">${d.map(([t, n], i) => `<div class="${n ? "has" : ""}${i === 13 ? " now" : ""}"><em>${n ? usd(n) : ""}</em><i style="height:${n ? Math.max(8, n / max * 100) : 4}%"></i><span>${i % 2 ? t.getUTCDate() : ""}</span></div>`).join("")}</div>`}${v.bills.length ? `<ul class="next">${v.bills.slice(0, 3).map(b => `<li><i class="ic">${I.bills}</i><b>${esc(b.what)}</b><small>${ord(b.day)}</small><span>${usd(b.amount)}</span></li>`).join("")}</ul>` : `<button class="btn mini2" data-tab="bills">Add a regular bill</button>`}`;
      $(".feed").innerHTML = `<div class="slot"></div><div class="paper"><h2>Activity<small>${esc(v.parent)}'s card</small></h2>${v.log.length ? `<ol>${v.log.slice(0, 8).map(l => `<li><time>${new Date(l.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false })}</time><p>${esc(l.text)}${receipt(l.sig)}</p></li>`).join("")}</ol>` : `<p class="none">Requests and payments print here.</p>`}</div>`;
      nag();
      const w = v.wallet, purse = $(".purse"); purse.hidden = !v.pay;
      const ph = v.pay ? `<div><small>Your wallet, test dollars</small><b>${w ? usd(w.usd) : "$0"}</b></div><div class="foot"><span>Solana devnet</span>${w ? `<a class="key out2" href="https://explorer.solana.com/address/${w.pub}?cluster=devnet" target="_blank" rel="noopener" aria-label="See the wallet on Solana">${w.pub.slice(0, 4)}...${w.pub.slice(-4)}</a>` : ""}${w && w.usd >= 50 ? "" : `<button class="btn lime small" data-fill>Get test dollars</button>`}</div>` : "";
      if (purse.dataset.h !== ph) { purse.innerHTML = ph; purse.dataset.h = ph; }
      if (home) return;
    }
    const s = JSON.stringify([tab, month, link, v.backup, v.rules, v.bills, v.spent, v.pays.length, v.stops.length, v.wallet?.allow, v.card?.balance]);
    if (s === sig) return;
    const held = document.activeElement, form = body.contains(held) && held.name && $(".tab form") ? [held.name, ...[...$(".tab form").elements].map(e => e.value)] : null, same = sig && JSON.parse(sig)[0] === tab;
    sig = s; body.innerHTML = views[tab]();
    if (form && same && $(".tab form")) { [...$(".tab form").elements].forEach((e, i) => { if (e.name) e.value = form[i + 1] ?? e.value; }); body.querySelector(`[name=${form[0]}]`)?.focus(); }
    if (link && tab === "people" && qr) qr($(".share .qr"), link);
  }
  el.addEventListener("click", e => {
    const b = e.target.closest("button"), d = b?.dataset; if (!b) return;
    if (d.tab) { tab = d.tab; draw(); if (full) scrollTo(0, 0); }
    else if (d.k) set({ [d.k]: +d.n });
    else if ("payon" in d) set({ pay: !v.rules.pay });
    else if ("allow" in d) { b.disabled = true; b.textContent = "Signing"; send({ t: "allow" }); }
    else if ("fill" in d) { b.disabled = true; b.textContent = "Asking Solana"; me.then(pub => send({ t: "wallet", pub, need: 50 })); }
    else if ("q" in d) set({ quiet: !v.rules.quiet });
    else if (d.drop) send({ t: "dropbill", id: d.drop });
    else if ("dropb" in d) { link = null; send({ t: "dropbackup" }); }
    else if (d.mon) { month = d.mon; draw(); }
    else if ("print" in d) print();
    else if ("later" in d) { mem.set("later", Date.now() + 864e5); nag(); }
    else if ("save" in d) { b.disabled = true; save(v.parent).then(r => { b.disabled = false; toast(r.error || "Saved. Sign in with your fingerprint on any phone that shares it.", !!r.error); redraw(); }); }
    else if ("forget" in d) forget().then(() => { toast("Fingerprint sign in is off."); redraw(); });
    else if ("home" in d) install().then(m => { if (m) toast(m); redraw(); });
    else if ("ring" in d) (ringing ? alertsOff(send).then(() => "") : alertsOn(send)).then(e => { if (e) return toast(e, true); ringing = !ringing; mem.set("ring", ringing ? [id, ...rings().filter(x => x !== id)] : rings().filter(x => x !== id)); toast(ringing ? "Alerts are on." : "Alerts are off."); redraw(); });
    else if ("share" in d) (navigator.share ? navigator.share({ title: `Latch for ${v.parent}`, url: link }) : navigator.clipboard.writeText(link).then(() => toast("Link copied"))).catch(() => {});
  });
  el.addEventListener("input", e => { const r = e.target.dataset.r; if (r) e.target.closest(".cap").querySelector("[data-v]").textContent = +e.target.value ? usd(+e.target.value) : "No limit"; });
  el.addEventListener("change", e => { const { r, h } = e.target.dataset; if (r || h) set({ [r || h]: +e.target.value }); });
  el.addEventListener("submit", e => {
    if ("owner" in e.target.dataset) { e.preventDefault(); return void send({ t: "owner", name: e.target.name.value }); }
    e.preventDefault(); const f = e.target, num = x => x.replace(/[^\d.]/g, "");
    if (f.classList.contains("bill")) { send({ t: "addbill", what: f.what.value, amount: num(f.amount.value), day: +f.day.value }); f.what.value = f.amount.value = ""; f.what.blur(); document.activeElement?.blur(); }
    else { send({ t: "backup", name: f.elements.name.value }); document.activeElement?.blur(); }
  });
  return {
    see(x) { v = x; draw(); },
    reply(r) {
      if (r.t === "push") { if (r.error) toast(r.error, true); return true; }
      if (r.t === "allow" && !r.error) return false;
      if ((r.t === "allow" || r.t === "wallet") && r.error) $(".purse")?.removeAttribute("data-h");
      if (r.t === "wallet") { if (r.error) { toast(r.error, true); draw(); } return true; }
      if (!["rules", "addbill", "dropbill", "backup", "dropbackup", "allow", "allowed"].includes(r.t)) return false;
      if (r.error && /^allow/.test(r.t)) { sig = null; draw(); }
      if (r.t === "allowed" && !r.error) { toast(r.total ? "Signed on Solana" : "Ceiling removed"); return true; }
      if (/bill$/.test(r.t) && !r.error && v?.pay) send({ t: "allow" });
      if (r.t === "backup" && r.key) { link = `${location.origin}/c/${id}#b.${r.key}`; if (v) draw(); }
      toast(r.error || (r.t === "addbill" ? "Bill added" : r.t.startsWith("drop") ? "Removed" : "Saved"), !!r.error); return true;
    }
  };
}
