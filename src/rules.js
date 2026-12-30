// The lock. Pure functions, no network, so every rule can be tested.
export const MINS = [1, 5, 10, 30];
const ASK_LIFE = 30 * 60e3, CODE_LIFE = 5 * 60e3, STUCK = 150e3, HOUR = 3600e3;

const SIGNS = [
  [/\b(gift ?cards?|itunes|steam|razer|google play)\b/i, "Asks for gift cards"],
  [/\b(urgent(ly)?|immediately|right now|hurry|last chance|today only|asap|final notice)\b/i, "Rushing them"],
  [/(don'?t tell|do not tell|\bsecret|keep (it|this) (quiet|between)|nobody should know)/i, "Wants it kept secret"],
  [/\b(police|efcc|cbn|customs|court|warrant|irs|hmrc|immigration|bank (officer|agent|staff|manager))\b/i, "Claims to be an official"],
  [/\b(otp|one.?time (code|password)|pin|cvv|bvn|nin|passcode)\b/i, "Asks for a code or PIN"],
  [/\b(won|winner|prize|lottery|jackpot|double your|guaranteed|profit|investment)\b/i, "Promises easy money"],
  [/\b(verify|unblock|suspended|reactivate|blocked|deactivated)\b/i, "Threatens to block an account"],
  [/\b(new number|lost my phone|stranded|bail|hospital bill)\b/i, "Pretends to be family in trouble"],
  [/\b(anydesk|teamviewer|quick ?support|rustdesk|screen ?shar(e|ing))\b/i, "Wants to control the phone"],
  [/\b((processing|clearance|activation|release|delivery|registration|agent) (fee|charge)s?|pay (a |the )?(small|token) (fee|amount))\b/i, "Asks for a fee first"],
  [/\b(seed phrase|recovery phrase|private key|connect your wallet)\b/i, "Wants your crypto wallet"],
  [/\b(bit\.ly|tinyurl\.com|t\.ly|is\.gd|cutt\.ly|rb\.gy|shorturl\.at)\/|\b(click|tap|follow|open) (on )?(the |this )?(link|below)\b/i, "Pushes a link"]
];
export const signs = (text, onCall) => [
  ...(onCall ? ["Someone on the phone is telling them to pay"] : []),
  ...SIGNS.filter(([r]) => r.test(text || "")).map(x => x[1])
];
// Every place in the message where a sign shows, in order.
export const marks = text => SIGNS.flatMap(([r, sign]) => [...text.matchAll(new RegExp(r, "gi"))].map(m => ({ at: m.index, len: m[0].length, sign }))).sort((a, b) => a.at - b.at || b.len - a.len);
// "I want to pay the light bill, fourteen dollars" becomes a name and an amount. Nothing is sent until they press Ask.
const NUM = Object.fromEntries("zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ").map((w, i) => [w, i]).concat("twenty thirty forty fifty sixty seventy eighty ninety".split(" ").map((w, i) => [w, 20 + i * 10])));
const NW = `(?:${Object.keys(NUM).join("|")}|hundred|thousand)`, SAID = new RegExp(`\\$\\s?(\\d[\\d,]*(?:\\.\\d+)?)|(\\d[\\d,]*(?:\\.\\d+)?)\\s*(?:dollars?|bucks|usd)\\b|\\b((?:an? )?${NW}(?:[\\s-]+(?:and\\s+)?${NW})*)\\s+(?:dollars?|bucks)\\b`, "i");
export function heard(text) {
  const t = String(text || "").trim(), m = t.match(SAID); let amount = 0;
  if (m?.[1] || m?.[2]) amount = Number((m[1] || m[2]).replace(/,/g, ""));
  else if (m) { let part = 0; for (const w of m[3].toLowerCase().split(/[\s-]+/)) { if (w === "a" || w === "an") part = 1; else if (w === "hundred") part = (part || 1) * 100; else if (w === "thousand") { amount += (part || 1) * 1000; part = 0; } else if (w in NUM) part += NUM[w]; } amount += part; }
  const what = (m ? t.replace(m[0], " ") : t).replace(/^\s*(please|hello|hi)\b[\s,]*/i, "").replace(/^\s*(i|we)?\s*(want|need|would like|'d like)\s+(to\s+)?(pay|buy|send)?\s*(for|of)?\b/i, "").replace(/^\s*pay\s+(for\s+)?/i, "").replace(/\b(for|of|is|it's|that's|costs?|about)\s*[,.]?\s*$/i, "").replace(/\s+([,.])/g, "$1").replace(/^[\s,.]+|[\s,.]+$/g, "").replace(/^(for|of)\s+/i, "").replace(/\s+/g, " ");
  return { what: what ? what[0].toUpperCase() + what.slice(1, 140) : "", amount };
}
// The name printed on the card, first and last.
export const full = n => String(n || "").replace(/[<>]/g, "").trim().replace(/\s+/g, " ").slice(0, 30);
export const words = t => (t || "").toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];

// Family rules. 0 means off.
export const RULES = { two: 100, cool: 10, wait: 5, day: 0, month: 0, quiet: false, from: 22, to: 6, pay: true };
const LIMIT = { two: 10000, cool: 60, wait: 60, day: 10000, month: 100000, from: 23, to: 23 };

export const fresh = o => up({
  id: o.id, owner: full(o.owner), parent: { name: o.parent }, family: { name: o.family }, mins: MINS.includes(o.mins) ? o.mins : 10, tz: zone(o.tz),
  rules: clean(RULES, o.rules) || RULES, lock: "locked", until: 0, held: false, ask: null, code: null, card: null, log: [], asks: []
});
// Cards made before a feature existed get its default.
export const up = s => s && { ...s, tz: s.tz || "UTC", rules: { ...RULES, ...s.rules }, backup: s.backup || null, bills: s.bills || [], pays: s.pays || [], stops: s.stops || [], cool: s.cool || 0, wal: s.wal || {}, warns: s.warns || [], move: s.move || null };
const zone = z => { try { new Intl.DateTimeFormat("en", { timeZone: z }); return z || "UTC"; } catch { return "UTC"; } };
function clean(old, p) {
  const r = { ...old };
  for (const k in LIMIT) if (p?.[k] !== undefined) { const n = Number(p[k]); if (!(n >= 0 && n <= LIMIT[k])) return null; r[k] = Math.round(n); }
  for (const k of ["quiet", "pay"]) if (p?.[k] !== undefined) r[k] = !!p[k];
  return r;
}

// Pay on yes. The card holds only what was approved, so this is all a yes adds. Vibed takes $5 or more at a time.
export const load = (balance, amount) => amount > (balance || 0) ? Math.max(5, Math.round((amount - (balance || 0)) * 100) / 100) : 0;
// The ceiling the family signs for regular bills: a year of them, with room for Vibed's fee.
export const ceiling = bills => 12 * Math.ceil(bills.reduce((a, b) => a + Math.max(5, b.amount) * 1.05 + .5, 0));

// The family's own clock, for days, months and night hours.
export function local(at, tz) {
  const o = {}; for (const x of new Intl.DateTimeFormat("en-GB", { timeZone: tz || "UTC", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit" }).formatToParts(at)) o[x.type] = x.value;
  return { month: `${o.year}-${o.month}`, date: `${o.year}-${o.month}-${o.day}`, day: +o.day, hour: +o.hour };
}
export function spent(s, now) {
  const t = local(now, s.tz), r = { day: 0, month: 0 };
  for (const p of s.pays) if (p.ok) { const x = local(p.at, s.tz); if (x.month === t.month) r.month += p.amount; if (x.date === t.date) r.day += p.amount; }
  return r;
}
export function night(s, now) {
  const { quiet, from, to } = s.rules, h = local(now, s.tz).hour;
  return quiet && from !== to && (from < to ? h >= from && h < to : h >= from || h < to);
}
// An ask with no amount counts as a big one, so leaving it out is not a way around the rule.
export const needsTwo = (s, now) => !!s.backup && !!s.ask && (night(s, now) || (s.rules.two > 0 && (!s.ask.amount || s.ask.amount >= s.rules.two)));
const over = (s, amount, now) => {
  const d = spent(s, now), { day, month } = s.rules;
  for (const [cap, had, name] of [[day, d.day, "daily"], [month, d.month, "monthly"]])
    if (cap && (had >= cap || had + (amount || 0) > cap)) return `That goes over the ${name} limit. $${Math.max(0, Math.round((cap - had) * 100) / 100)} left.`;
};
// A regular bill can be used once a month, from its day and for four days after.
export const due = (s, now) => { const t = local(now, s.tz); return s.bills.filter(b => b.used !== t.month && t.day >= b.day && t.day <= b.day + 4); };
const hm = h => String(h).padStart(2, "0") + ":00";
const money = n => "$" + Math.round(n * 100) / 100;

// Every change goes through here. Returns the new state and what to do about it.
export function act(prev, a, now) {
  const s = structuredClone(up(prev)), fx = [];
  const P = s.parent.name, F = s.family.name, B = s.backup?.name, R = s.rules;
  const who = a.by === "parent" ? P : a.by === "backup" ? B : F;
  const log = (text, only, sig) => { s.log.unshift({ at: now, text, only, sig }); s.log.length = Math.min(s.log.length, 40); };
  const tell = (to, msg, btn) => { if (to !== "backup" || s.backup) fx.push({ to, msg, btn }); };
  const no = error => ({ s: prev, fx: [], error });
  const shut = () => { s.lock = "locking"; s.until = 0; fx.push({ card: "freeze" }); };
  const stop = (what, amount) => { s.stops.unshift({ at: now, what, amount: amount || 0 }); s.stops.length = Math.min(s.stops.length, 200); };
  const wants = () => `${P} wants to pay${s.ask.amount ? ` $${s.ask.amount}` : ""}: ${s.ask.what}` + (s.ask.signs.length ? `\n\nWarning signs:\n${s.ask.signs.map(x => "• " + x).join("\n")}` : "");
  const live = () => s.ask && s.ask.id === a.id && now - s.ask.at <= ASK_LIFE;

  switch (a.t) {
    case "ask": {
      const what = String(a.what || "").trim().slice(0, 140), amount = Math.round(Number(a.amount || 0) * 100) / 100;
      if (!what) return no("Say what it is for.");
      if (!(amount >= 0 && amount <= 10000)) return no("Check the amount.");
      s.asks = s.asks.filter(x => now - x < HOUR);
      if (!a.quiet) {
        if (s.lock === "open") return no("The card is already open.");
        if (s.asks.length >= 20) return no("Too many requests. Try again in an hour.");
      }
      s.asks.push(now);
      s.ask = { id: a.id, what, amount, at: now, signs: signs(what, a.onCall), yes: [], sent: false };
      log(`${P} asked: ${what}${amount ? ` ($${amount})` : ""}`);
      if (a.quiet) {
        s.held = true; s.ask.alarm = true; shut();
        log(`${P} used the secret word. Card held.`, "family");
        const m = `ALARM. ${P} used the secret word. The card is locked and stays locked. ${P}'s screen looks normal. Call from another phone.`;
        tell("family", m, "safe"); tell("backup", m);
        break;
      }
      // Asking again and answering "nobody" does not shorten the wait.
      if (a.onCall && R.cool && s.cool < now + R.cool * 60e3) { s.cool = now + R.cool * 60e3; log(`Cooling off for ${R.cool} min. Someone is on the phone with ${P}.`, "family"); }
      const cooling = s.cool > now, two = needsTwo(s, now);
      const tail = cooling ? `\n\nNobody can open the card for ${Math.ceil((s.cool - now) / 60e3)} min. Call ${P} now.` : two ? "\n\nThis one needs two people to say yes." : "";
      tell("family", wants() + tail, s.held ? "safe" : cooling ? null : "yesno");
      if (two && !s.held) { s.ask.sent = true; tell("backup", wants() + tail, cooling ? null : "yesno"); }
      break;
    }
    case "yes": {
      if (s.held) return no("The secret word was used. Mark them safe first.");
      if (!live()) return no("That request is gone.");
      if (s.lock !== "locked") return no("The card is busy. Try again.");
      if (s.cool > now) return no(`Cooling off. You can answer in ${Math.ceil((s.cool - now) / 60e3)} min.`);
      const two = needsTwo(s, now);
      if (a.by === "backup" && !two && !s.ask.sent) return no(`${F} answers first.`);
      if (night(s, now) && !s.backup) return no(`Quiet hours. The card can open again at ${hm(R.to)}.`);
      const bad = over(s, s.ask.amount, now); if (bad) return no(bad);
      if (two) {
        if (s.ask.yes.includes(a.by)) return no(`You said yes. Waiting for ${a.by === "backup" ? F : B}.`);
        s.ask.yes.push(a.by); s.ask.sent = true;
        if (s.ask.yes.length < 2) {
          log(`${who} said yes. One more yes is needed.`);
          tell(a.by === "backup" ? "family" : "backup", `${who} said yes. Yours is needed too.\n\n${wants()}`, "yesno");
          break;
        }
      }
      s.now = { what: s.ask.what, amount: s.ask.amount, by: two ? `${F} and ${B}` : who };
      s.lock = "opening"; s.at = now; s.step = ""; fx.push({ card: "unfreeze" });
      break;
    }
    case "bill": {
      const b = due(s, now).find(x => x.id === a.id);
      if (!b) return no("That bill is not ready yet.");
      // Her screen must not show that anything is wrong, so every block reads the same.
      if (s.held || s.cool > now || s.lock !== "locked" || night(s, now) || over(s, b.amount, now)) {
        return no(`It cannot open right now. Ask ${F}.`);
      }
      b.used = local(now, s.tz).month;
      s.now = { what: b.what, amount: b.amount, by: `${F}, regular bill`, bill: b.id };
      s.lock = "opening"; s.at = now; s.step = ""; fx.push({ card: "unfreeze" });
      break;
    }
    case "opened":
      if (s.lock !== "opening") return { s: prev, fx };
      s.lock = "open"; s.step = ""; s.until = now + s.mins * 60e3; s.ask = null;
      log(s.now?.bill ? `Regular bill: ${s.now.what}. Open for ${s.mins} min or one payment.` : `${s.now?.by || F} said yes. Open for ${s.mins} min or one payment.`);
      tell("parent", `The card is open. You have ${s.mins} minutes to pay.`, "lock");
      if (s.now?.bill) tell("family", `${P} opened the card for a regular bill: ${s.now.what}, ${money(s.now.amount)}.`, "lock");
      break;
    case "openfail": {
      if (s.lock !== "opening") break;
      s.lock = "locked"; s.step = ""; const b = s.bills.find(x => x.id === s.now?.bill); if (b) delete b.used;
      if (s.ask) s.ask.yes = [];
      const m = `${a.why ? a.why + ". " : ""}The card did not open. It is still locked.`;
      log(m, a.why ? "family" : undefined); tell("family", m + " Try yes again."); break;
    }
    case "paid":
      log(`${money(a.usd)} left ${a.whose || F}'s wallet on Solana, for ${s.now?.what || "the card"}.`, "family", a.sig); break;
    case "back":
      log(`The card did not load. ${money(a.usd)} went back to ${a.whose || F}'s wallet.`, "family", a.sig); break;
    case "no":
      if (!live()) return no("That request is gone.");
      if (s.held) return no("The secret word was used. Mark them safe first.");
      if (s.lock === "opening") return no("It is already opening. Lock it instead.");
      if (a.by === "backup" && !s.ask.sent) return no(`${F} answers first.`);
      if (s.ask.signs.length) stop(s.ask.what, s.ask.amount);
      s.ask = null; log(`${who} said no.`); tell("parent", `${who} said no. Call ${who} before you pay anyone.`);
      break;
    case "safe":
      if (!s.held) return no("Nothing to clear.");
      if (s.ask) stop(s.ask.what, s.ask.amount);
      s.held = false; s.ask = null; log(`${F} marked ${P} safe.`, "family"); break;
    case "lock":
      if (s.lock !== "open" && s.lock !== "opening") return no("Already locked.");
      log(`${who} locked the card.`); shut(); break;
    case "saw":
      if (s.now) s.now.saw = true;
      log(`${P} looked at the card number.`, "family"); break;
    case "locked":
      if (s.lock === "locking") s.lock = "locked"; break;
    case "spent": {
      const line = `${a.ok ? "Paid" : "Declined"} $${a.amount} at ${a.where}`, open = s.lock === "open" || s.lock === "opening";
      log(line); tell("family", line + ".");
      s.pays.unshift({ at: now, ok: !!a.ok, amount: Number(a.amount) || 0, where: a.where, ...(a.ok && open && s.now ? { what: s.now.what, by: s.now.by } : {}) });
      s.pays.length = Math.min(s.pays.length, 400);
      if (a.ok && open && s.now?.amount && a.amount > s.now.amount) {
        const m = `That is more than the ${money(s.now.amount)} you approved.`; log(m, "family"); tell("family", m);
      }
      if (a.ok && s.lock === "open") { shut(); s.now = null; }
      break;
    }
    case "code":
      s.code = { v: String(a.code).slice(0, 12), at: now };
      log("A payment code arrived.", "family");
      tell("family", `Payment code for ${P}'s card: ${s.code.v}\nOnly pass it on if you said yes to this payment.`); break;
    case "mins":
      if (!MINS.includes(a.mins)) return no("Pick a time.");
      s.mins = a.mins; break;
    case "rules": {
      const r = clean(R, a.rules); if (!r) return no("Check that number.");
      s.rules = r; log(`${F} changed the rules.`, "family"); break;
    }
    case "addbill": {
      const what = String(a.what || "").replace(/[<>]/g, "").trim().slice(0, 40), amount = Math.round(Number(a.amount) * 100) / 100, day = Number(a.day);
      if (!what) return no("Name the bill.");
      if (!(amount > 0 && amount <= 10000)) return no("Check the amount.");
      if (!(Number.isInteger(day) && day >= 1 && day <= 28)) return no("Pick a day from 1 to 28.");
      if (s.bills.length >= 12) return no("12 bills is the most.");
      s.bills.push({ id: a.id, what, amount, day }); log(`${F} added a regular bill: ${what}, ${money(amount)}.`, "family"); break;
    }
    case "dropbill": s.bills = s.bills.filter(b => b.id !== a.id); break;
    case "backup": {
      const name = String(a.name || "").replace(/[<>]/g, "").trim().slice(0, 24); if (!name) return no("Add a name.");
      if (s.backup) fx.push({ drop: "backup" }); s.move = null; s.backup = { name, key: a.key }; if (s.ask) { s.ask.yes = s.ask.yes.filter(x => x !== "backup"); s.ask.sent = false; }
      log(`${F} added ${name} as the second person.`, "family"); break;
    }
    case "dropbackup":
      if (!s.backup) return no("Nobody to remove.");
      log(`${F} removed ${B}.`, "family"); s.backup = null; s.move = null; fx.push({ drop: "backup" }); if (s.ask) s.ask.yes = []; break;
    case "owner": {
      const n = full(a.name); if (!/\s/.test(n)) return no("Write their first name and last name.");
      s.owner = n; log(`${F} set the name on the card.`, "family"); break;
    }
    // Someone in the family got a scam message. Everyone sees it.
    case "warn": {
      const text = String(a.text || "").trim().slice(0, 600); if (!text) return no("There is no message to share.");
      if (s.warns.filter(w => now - w.at < HOUR).length >= 6) return no("That is enough warnings for one hour.");
      s.warns.unshift({ id: a.id, at: now, by: who, text, signs: signs(text) }); s.warns.length = Math.min(s.warns.length, 8);
      log(`${who} warned everyone about a message.`);
      for (const r of ["parent", "family", "backup"]) if (r !== a.by) tell(r, `${who} warns you about a scam message.\n\nIt says: "${text.slice(0, 160)}"\n\nIf you get it, don't pay and don't reply.`);
      break;
    }
    // A lost phone. The second person starts it, the card holder agrees after a wait, and the old phone can stop it.
    case "move":
      if (s.held) return no("The secret word was used. Mark them safe first.");
      s.move = { key: a.key, at: now, ready: now + (a.wait ?? (R.cool || 10) * 60e3) };
      log(`${B} is moving ${F}'s dashboard to a new phone.`);
      tell("family", `${B} is moving your dashboard to a new phone.\n\nIf you did not ask for this, open Latch and stop it now.`);
      tell("parent", `${B} says ${F} has a new phone.\n\nCall ${F} on the number you know. If it is true, say yes in Latch.`); break;
    case "movestop":
      if (!s.move) return no("Nothing to stop.");
      s.move = null; log(`${who} stopped the move to a new phone.`); tell("backup", `${who} stopped the move to a new phone.`); if (a.by !== "family") tell("family", `${who} stopped the move. Your dashboard stays where it is.`); break;
    case "moveyes":
      if (!s.move) return no("Nothing to agree to.");
      if (now < s.move.ready) return no(`Call ${F} first. You can answer in ${Math.ceil((s.move.ready - now) / 60e3)} min.`);
      // The same words when an alarm is on, so this screen gives nothing away.
      if (s.held || s.lock !== "locked") return no("It cannot move right now. Try again later.");
      s.family = { name: s.family.name, key: s.move.key }; s.move = null; delete s.wal.family; if (s.ask) s.ask.yes = [];
      log(`${P} agreed. ${F} is on a new phone.`); fx.push({ drop: "family" }); break;
    case "tick": {
      if (s.move && now - s.move.at > 24 * HOUR) { s.move = null; log("The move to a new phone ran out of time."); }
      if (s.lock === "open" && now >= s.until) { log("Time is up. Locked."); shut(); s.now = null; tell("parent", "Time is up. The card is locked."); }
      if (s.lock === "opening" && now - s.at >= STUCK) { log("The card did not open in time. Locked."); s.step = ""; s.now = null; shut(); }
      if (s.ask && !s.held && now - s.ask.at > ASK_LIFE) s.ask = null;
      if (s.code && now - s.code.at > CODE_LIFE) s.code = null;
      if (s.cool && now >= s.cool) { s.cool = 0; if (s.ask && !s.held) { tell("family", `Cooling off is over.\n\n${wants()}`, "yesno"); if (s.ask.sent) tell("backup", `Cooling off is over.\n\n${wants()}`, "yesno"); } }
      if (s.ask && !s.held && !s.ask.sent && s.backup && R.wait && now - s.ask.at >= R.wait * 60e3) {
        s.ask.sent = true; log(`${F} has not answered. Sent to ${B}.`); tell("backup", `${F} has not answered.\n\n${wants()}`, s.cool > now ? null : "yesno");
      }
      const t = local(now, s.tz);
      if (t.hour >= 8) for (const b of due(s, now)) if (b.told !== t.month) { b.told = t.month; tell("parent", `You can pay ${b.what} now, ${money(b.amount)}. Open your Latch link and tap it.`); }
      break;
    }
    default: return no("Unknown action.");
  }
  return { s, fx };
}

// When something will next need doing.
export function next(s, now) {
  const t = [];
  if (s.lock === "open") t.push(s.until);
  if (s.lock === "opening") t.push((s.at || now) + STUCK);
  if (s.code) t.push(s.code.at + CODE_LIFE);
  if (s.ask && !s.held) t.push(s.ask.at + ASK_LIFE + 1);
  if (s.ask && !s.held && !s.ask.sent && s.backup && s.rules.wait) t.push(s.ask.at + s.rules.wait * 60e3);
  if (s.cool) t.push(s.cool);
  if (s.move) t.push(s.move.at + 24 * HOUR + 1);
  if (s.bills.length) t.push(now + 6 * HOUR);
  return t.length ? Math.min(...t) : 0;
}

// Who may do what. The parent can never open the card for anything the family has not agreed to.
export const may = {
  parent: ["see", "ask", "lock", "bill", "warn", "moveyes", "movestop"], backup: ["quote", "wallet", "yes", "no", "lock", "warn", "move", "movestop"],
  family: ["quote", "wallet", "allow", "allowed", "yes", "no", "safe", "lock", "mins", "rules", "addbill", "dropbill", "owner", "backup", "dropbackup", "warn", "movestop"]
};

// What each person sees. The parent's view never shows the alarm, the signs, the cooling off or the code.
export function view(state, role, now = Date.now()) {
  const s = up(state), kin = role !== "parent", fam = role === "family", a = s.ask;
  const two = needsTwo(s, now), mine = a && (fam || (role === "backup" && (two || a.sent || s.held)));
  return {
    role, owner: s.owner || s.parent.name, parent: s.parent.name, family: s.family.name, backup: s.backup?.name, mins: s.mins, lock: s.lock, until: s.until,
    ask: !a ? null : !kin ? { what: a.what, amount: a.amount, at: a.at } : mine ? { id: a.id, what: a.what, amount: a.amount, at: a.at, signs: a.signs, two, yes: a.yes || [], cool: s.cool > now ? s.cool : 0 } : null,
    open: s.lock === "open" && s.now ? s.now.amount : undefined, step: kin ? s.step : undefined, pay: kin && !!s.card && s.rules.pay, wallet: kin ? s.wal[role] : undefined,
    held: kin ? s.held : undefined, code: fam && s.code ? s.code.v : undefined,
    card: s.card && { last4: s.card.last4, ready: s.card.step === "ready", balance: s.card.balance },
    warns: s.warns.filter(w => now - w.at < 7 * 24 * HOUR).slice(0, 3), move: s.move ? { ready: s.move.ready } : undefined,
    due: role === "parent" ? due(s, now).map(({ id, what, amount }) => ({ id, what, amount })) : undefined,
    ...(fam ? { tz: s.tz, rules: s.rules, bills: s.bills, spent: spent(s, now), pays: s.pays.slice(0, 150), stops: s.stops.slice(0, 100), night: night(s, now) } : {}),
    log: s.log.filter(l => kin || l.only !== "family").slice(0, 12).map(({ at, text, sig }) => ({ at, text, sig }))
  };
}
