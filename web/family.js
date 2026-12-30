import { local } from "../src/rules.js";
// The family dashboard. Layouts from shadcn/ui: dashboard-01, notification settings, payout threshold,
// savings targets, upcoming payments, contribution history. Bar list and progress from Tremor.
const esc = t => String(t ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const usd = n => "$" + (Math.round((n || 0) * 100) / 100).toLocaleString("en-US", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
const mon = (m, o = { month: "short" }) => new Date(m + "-15T12:00:00Z").toLocaleDateString("en-GB", { ...o, timeZone: "UTC" });
const hour = h => String(h).padStart(2, "0") + ":00";
const ord = d => d + (d > 3 && d < 21 ? "th" : ["th", "st", "nd", "rd"][d % 10] || "th");

export function board(el, id, send, qr) {
  let v, tab = "rules", month, sig, link, timer;
  el.innerHTML = `<div class="stats"></div><div class="card"><div class="tabs" role="tablist">${[["rules", "Rules"], ["bills", "Bills"], ["people", "People"], ["report", "Report"]].map(([k, n]) => `<button role="tab" data-tab="${k}">${n}</button>`).join("")}</div><div class="tab" role="tabpanel"></div></div><p class="toast" role="status" hidden></p>`;
  const $ = s => el.querySelector(s), body = $(".tab");
  const toast = (t, bad) => { const n = $(".toast"); n.textContent = t; n.className = "toast" + (bad ? " bad" : ""); n.hidden = false; clearTimeout(timer); timer = setTimeout(() => n.hidden = true, 3500); };
  const set = rules => send({ t: "rules", rules });
  const seg = (k, opts) => `<div class="seg">${opts.map(([n, l]) => `<button data-k="${k}" data-n="${n}" aria-pressed="${v.rules[k] === n}" class="${v.rules[k] === n ? "on" : ""}">${l}</button>`).join("")}</div>`;
  const hours = (k, l) => `<label>${l}<select data-h="${k}">${Array.from({ length: 24 }, (_, h) => `<option value="${h}"${h === v.rules[k] ? " selected" : ""}>${hour(h)}</option>`).join("")}</select></label>`;
  const cap = (k, l, max, step) => { const c = v.rules[k], u = v.spent[k]; return `<div class="cap"><div class="between"><label for="${id}${k}">${l}</label><b data-v>${c ? usd(c) : "No limit"}</b></div><input id="${id}${k}" type="range" data-r="${k}" min="0" max="${max}" step="${step}" value="${c}">${c ? `<div class="bar"><i style="width:${Math.min(100, u / c * 100)}%"></i></div><small>${usd(u)} spent, ${usd(Math.max(0, c - u))} left</small>` : ""}</div>`; };

  const views = {
    rules: () => `
      <div class="opt"><div><h3>Two people for big amounts</h3><p>${v.backup ? `${esc(v.backup)} must say yes too.` : `<button class="txt" data-tab="people">Add a second person</button> to use this.`}</p></div>${seg("two", [[0, "Off"], [50, "$50"], [100, "$100"], [250, "$250"]])}</div>
      <div class="opt"><div><h3>Cooling off</h3><p>If someone is on the phone with ${esc(v.parent)}, nobody can open the card.</p></div>${seg("cool", [[0, "Off"], [1, "1 min"], [10, "10 min"], [30, "30 min"]])}</div>
      <div class="opt"><div><h3>If you don't answer</h3><p>${v.backup ? `Send the request to ${esc(v.backup)}.` : `<button class="txt" data-tab="people">Add a second person</button> to use this.`}</p></div>${seg("wait", [[0, "Never"], [1, "1 min"], [5, "5 min"], [15, "15 min"]])}</div>
      <div class="opt"><div><h3>Quiet hours</h3><p>${v.backup ? "The card needs two people at night." : "Nobody can open the card at night."}</p></div><div class="night"><button class="sw" role="switch" aria-checked="${v.rules.quiet}" aria-label="Quiet hours" data-q></button>${v.rules.quiet ? hours("from", "From") + hours("to", "To") : ""}</div></div>
      <div class="caps">${cap("day", "Daily limit", 500, 10)}${cap("month", "Monthly limit", 3000, 50)}</div>
      <p class="fine">Limits stop the card from opening. A shop can still charge more than the amount you said yes to. You get a warning if one does.</p>`,
    bills: () => `<p class="lead">Say yes once. ${esc(v.parent)} opens the card for it herself, once a month.</p>
      ${v.bills.length ? `<ul class="items">${v.bills.map(b => `<li><div><b>${esc(b.what)}</b><small>From the ${ord(b.day)}, for five days${b.used === local(Date.now(), v.tz).month ? ". Used this month" : ""}</small></div><span class="badge">${usd(b.amount)}</span><button class="txt" data-drop="${b.id}" aria-label="Remove ${esc(b.what)}">Remove</button></li>`).join("")}</ul>` : `<p class="none">No regular bills yet.</p>`}
      <form class="bill"><label>Bill<input name="what" maxlength="40" placeholder="Light" required></label><label>Amount<input name="amount" inputmode="decimal" placeholder="14" required></label><label>Day<input name="day" type="number" min="1" max="28" value="${Math.min(28, local(Date.now(), v.tz).day)}" required></label><button class="btn">Add</button></form>`,
    people: () => `<ul class="items"><li><i class="av">${esc(v.family[0])}</i><div><b>${esc(v.family)}</b><small>Says yes. Sets the rules.</small></div></li>
      ${v.backup ? `<li><i class="av two">${esc(v.backup[0])}</i><div><b>${esc(v.backup)}</b><small>Second yes. Answers when ${esc(v.family)} doesn't.</small></div><button class="txt" data-dropb>Remove</button></li>` : ""}<li><i class="av mum">${esc(v.parent[0])}</i><div><b>${esc(v.parent)}</b><small>Asks and pays. Can never say yes.</small></div></li></ul>
      ${link ? `<div class="share"><div class="qr"></div><div><b>${esc(v.backup)}'s link</b><p>Send it now. It is shown once.</p><div class="row"><button class="btn" data-share>Send it</button><a class="btn dark" target="_blank" href="${link}">Open it</a></div></div></div>`
        : `<form class="add"><label>${v.backup ? "Change the second person" : "Add a second person"}<input name="name" maxlength="24" placeholder="Brother, sister, friend" required></label><button class="btn">${v.backup ? "Change" : "Add"}</button></form>`}`,
    report: () => {
      const now = local(Date.now(), v.tz).month, months = Array.from({ length: 6 }, (_, i) => { const [y, m] = now.split("-").map(Number), d = new Date(Date.UTC(y, m - 6 + i, 15)); return d.toISOString().slice(0, 7); });
      month = months.includes(month) ? month : now;
      const of = (l, m) => l.filter(x => local(x.at, v.tz).month === m), sum = l => l.reduce((a, x) => a + x.amount, 0);
      const tot = months.map(m => sum(of(v.pays, m).filter(p => p.ok))), max = Math.max(...tot, 1), rows = of(v.pays, month), paid = rows.filter(p => p.ok), st = of(v.stops, month);
      const by = {}; for (const p of paid) by[p.what || p.where] = (by[p.what || p.where] || 0) + p.amount; const list = Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 6), top = list[0]?.[1] || 1;
      const all = [...rows.map(p => ({ ...p, k: p.ok ? "Paid" : "Blocked" })), ...st.map(p => ({ ...p, k: "Stopped" }))].sort((a, b) => b.at - a.at).slice(0, 60);
      return `<h2 class="ph">${esc(v.parent)}'s card, ${mon(month, { month: "long", year: "numeric" })}</h2><div class="hist">${months.map((m, i) => `<button data-m="${m}" aria-pressed="${m === month}" class="${m === month ? "on" : ""}" aria-label="${mon(m, { month: "long" })}, ${usd(tot[i])}"><em>${tot[i] ? usd(tot[i]) : ""}</em><i style="height:${Math.max(3, tot[i] / max * 100)}%"></i><span>${mon(m)}</span></button>`).join("")}</div>
        <div class="trio"><div><small>Spent</small><b>${usd(sum(paid))}</b></div><div><small>Blocked by the lock</small><b>${rows.length - paid.length}</b></div><div><small>Risky, stopped</small><b>${st.length}</b></div></div>
        ${list.length ? `<div class="blist">${list.map(([n, a]) => `<div><span><i style="width:${Math.max(2, a / top * 100)}%"></i><b>${esc(n)}</b></span><em>${usd(a)}</em></div>`).join("")}</div>` : ""}
        ${all.length ? `<div class="scroll"><table><thead><tr><th>Date</th><th>What</th><th>Approved by</th><th></th><th>Amount</th></tr></thead><tbody>${all.map(p => `<tr><td>${new Date(p.at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</td><td>${esc(p.what || p.where)}</td><td>${esc(p.by || "")}</td><td><span class="badge ${p.k}">${p.k}</span></td><td>${usd(p.amount)}</td></tr>`).join("")}</tbody></table></div><div class="row noprint"><button class="btn" data-print>Print or save as PDF</button></div>` : `<p class="none">Nothing this month.</p>`}`;
    }
  };

  function draw() {
    const kept = v.stops.reduce((a, x) => a + x.amount, 0), c = v.card;
    $(".stats").innerHTML = [["Balance", c?.ready && c.balance !== undefined ? usd(c.balance) : "Not yet", c?.last4 ? `Card ending ${esc(c.last4)}` : "No card connected"], ["Spent this month", usd(v.spent.month), v.rules.month ? `of ${usd(v.rules.month)}` : `${usd(v.spent.day)} today`], ["Risky asks stopped", v.stops.length, "Had warning signs, and you said no"], ["Kept safe", usd(kept), "From those asks"]].map(([l, n, f], i) => `<div class="stat${i === 3 ? " lit" : ""}"><small>${l}</small><b>${n}</b><span>${f}</span></div>`).join("");
    const s = JSON.stringify([tab, month, link, v.backup, v.rules, v.bills, v.spent, v.pays.length, v.stops.length]);
    el.querySelectorAll("[role=tab]").forEach(b => { const on = b.dataset.tab === tab; b.classList.toggle("on", on); b.setAttribute("aria-selected", on); });
    if (s === sig) return;
    const held = document.activeElement, form = body.contains(held) && held.name && $("form") ? [held.name, ...[...$("form").elements].map(e => e.value)] : null, same = sig && JSON.parse(sig)[0] === tab;
    sig = s; body.innerHTML = views[tab]();
    if (form && same && $("form")) { [...$("form").elements].forEach((e, i) => { if (e.name) e.value = form[i + 1] ?? e.value; }); $(`[name=${form[0]}]`)?.focus(); }
    if (link && tab === "people" && qr) qr($(".share .qr"), link);
  }
  el.addEventListener("click", e => {
    const b = e.target.closest("button"), d = b?.dataset; if (!b) return;
    if (d.tab) { tab = d.tab; draw(); }
    else if (d.k) set({ [d.k]: +d.n });
    else if ("q" in d) set({ quiet: !v.rules.quiet });
    else if (d.drop) send({ t: "dropbill", id: d.drop });
    else if ("dropb" in d) { link = null; send({ t: "dropbackup" }); }
    else if (d.m) { month = d.m; draw(); }
    else if ("print" in d) print();
    else if ("share" in d) (navigator.share ? navigator.share({ title: `Latch for ${v.parent}`, url: link }) : navigator.clipboard.writeText(link).then(() => toast("Link copied"))).catch(() => {});
  });
  el.addEventListener("input", e => { const r = e.target.dataset.r; if (r) e.target.closest(".cap").querySelector("[data-v]").textContent = +e.target.value ? usd(+e.target.value) : "No limit"; });
  el.addEventListener("change", e => { const { r, h } = e.target.dataset; if (r || h) set({ [r || h]: +e.target.value }); });
  el.addEventListener("submit", e => {
    e.preventDefault(); const f = e.target, num = x => x.replace(/[^\d.]/g, "");
    if (f.classList.contains("bill")) { send({ t: "addbill", what: f.what.value, amount: num(f.amount.value), day: +f.day.value }); f.what.value = f.amount.value = ""; f.what.blur(); document.activeElement?.blur(); }
    else { send({ t: "backup", name: f.elements.name.value }); document.activeElement?.blur(); }
  });
  return {
    see(x) { v = x; draw(); },
    reply(r) {
      if (!["rules", "addbill", "dropbill", "backup", "dropbackup"].includes(r.t)) return false;
      if (r.t === "backup" && r.key) { link = `${location.origin}/c/${id}#b.${r.key}`; if (v) draw(); }
      toast(r.error || (r.t === "addbill" ? "Bill added" : r.t.startsWith("drop") ? "Removed" : "Saved"), !!r.error); return true;
    }
  };
}
