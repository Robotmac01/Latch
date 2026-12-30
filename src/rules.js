// The lock. Pure functions, no network, so every rule can be tested.
export const MINS = [1, 5, 10, 30];
const ASK_LIFE = 30 * 60e3, CODE_LIFE = 5 * 60e3, HOUR = 3600e3;

const SIGNS = [
  [/\b(gift ?cards?|itunes|steam|razer|google play)\b/i, "Asks for gift cards"],
  [/\b(urgent(ly)?|immediately|right now|hurry|last chance|today only|asap|final notice)\b/i, "Rushing her"],
  [/(don'?t tell|do not tell|\bsecret|keep (it|this) (quiet|between)|nobody should know)/i, "Wants it kept secret"],
  [/\b(police|efcc|cbn|customs|court|warrant|irs|hmrc|immigration|bank (officer|agent|staff|manager))\b/i, "Claims to be an official"],
  [/\b(otp|one.?time (code|password)|pin|cvv|bvn|nin|passcode)\b/i, "Asks for a code or PIN"],
  [/\b(won|winner|prize|lottery|jackpot|double your|guaranteed|profit|investment)\b/i, "Promises easy money"],
  [/\b(verify|unblock|suspended|reactivate|blocked|deactivated)\b/i, "Threatens to block an account"],
  [/\b(new number|lost my phone|stranded|bail|hospital bill)\b/i, "Pretends to be family in trouble"]
];
export const signs = (text, onCall) => [
  ...(onCall ? ["Someone on the phone is telling her to pay"] : []),
  ...SIGNS.filter(([r]) => r.test(text || "")).map(x => x[1])
];
export const words = t => (t || "").toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];

export const fresh = o => ({
  id: o.id, parent: { name: o.parent }, family: { name: o.family }, mins: MINS.includes(o.mins) ? o.mins : 10,
  lock: "locked", until: 0, held: false, ask: null, code: null, card: null, log: [], asks: []
});

// Every change goes through here. Returns the new state and what to do about it.
export function act(prev, a, now) {
  const s = structuredClone(prev), fx = [];
  const P = s.parent.name, F = s.family.name;
  const log = (text, only) => { s.log.unshift({ at: now, text, only }); s.log.length = Math.min(s.log.length, 40); };
  const tell = (to, msg, btn) => fx.push({ to, msg, btn });
  const no = error => ({ s: prev, fx: [], error });
  const shut = () => { s.lock = "locking"; s.until = 0; fx.push({ card: "freeze" }); };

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
      s.ask = { id: a.id, what, amount, at: now, signs: signs(what, a.onCall) };
      log(`${P} asked: ${what}${amount ? ` ($${amount})` : ""}`);
      if (a.quiet) {
        s.held = true; shut();
        log(`${P} used the secret word. Card held.`, "family");
        tell("family", `ALARM. ${P} used the secret word. The card is locked and stays locked. ${P}'s screen looks normal. Call from another phone.`, "safe");
      } else {
        const w = s.ask.signs.length ? `\n\nWarning signs:\n${s.ask.signs.map(x => "• " + x).join("\n")}` : "";
        tell("family", `${P} wants to pay${amount ? ` $${amount}` : ""}: ${what}${w}`, s.held ? "safe" : "yesno");
      }
      break;
    }
    case "yes":
      if (s.held) return no("The secret word was used. Mark her safe first.");
      if (!s.ask || s.ask.id !== a.id || now - s.ask.at > ASK_LIFE) return no("That request is gone.");
      s.lock = "opening"; fx.push({ card: "unfreeze" });
      break;
    case "opened":
      if (s.lock !== "opening") return { s: prev, fx };
      s.lock = "open"; s.until = now + s.mins * 60e3; s.ask = null;
      log(`${F} said yes. Open for ${s.mins} min or one payment.`);
      tell("parent", `${F} said yes. You have ${s.mins} minutes to pay.`, "lock");
      break;
    case "openfail":
      s.lock = "locked"; log("The card did not open. It is still locked.");
      tell("family", "The card did not open. It is still locked. Try yes again."); break;
    case "no":
      if (!s.ask || s.ask.id !== a.id) return no("That request is gone.");
      s.ask = null; log(`${F} said no.`); tell("parent", `${F} said no. Call ${F} before you pay anyone.`);
      break;
    case "safe":
      if (!s.held) return no("Nothing to clear.");
      s.held = false; s.ask = null; log(`${F} marked ${P} safe.`, "family"); break;
    case "lock":
      if (s.lock !== "open" && s.lock !== "opening") return no("Already locked.");
      log(`${a.by === "parent" ? P : F} locked the card.`); shut(); break;
    case "locked":
      if (s.lock === "locking") s.lock = "locked"; break;
    case "spent": {
      const line = `${a.ok ? "Paid" : "Declined"} $${a.amount} at ${a.where}`;
      log(line); tell("family", line + ".");
      if (a.ok && s.lock === "open") shut();
      break;
    }
    case "code":
      s.code = { v: String(a.code).slice(0, 12), at: now };
      log("A payment code arrived.", "family");
      tell("family", `Payment code for ${P}'s card: ${s.code.v}\nOnly pass it on if you said yes to this payment.`); break;
    case "mins":
      if (!MINS.includes(a.mins)) return no("Pick a time.");
      s.mins = a.mins; break;
    case "tick":
      if (s.lock === "open" && now >= s.until) { log("Time is up. Locked."); shut(); tell("parent", "Time is up. The card is locked."); }
      if (s.ask && !s.held && now - s.ask.at > ASK_LIFE) s.ask = null;
      if (s.code && now - s.code.at > CODE_LIFE) s.code = null;
      break;
    default: return no("Unknown action.");
  }
  return { s, fx };
}

// Who may do what. The parent can never open the card.
export const may = { parent: ["ask", "lock"], family: ["yes", "no", "safe", "lock", "mins"] };

// What each person sees. The parent's view never shows the alarm, the signs or the code.
export function view(s, role) {
  const fam = role === "family";
  return {
    role, parent: s.parent.name, family: s.family.name, mins: s.mins, lock: s.lock, until: s.until,
    ask: s.ask && (fam ? s.ask : { what: s.ask.what, amount: s.ask.amount, at: s.ask.at }),
    held: fam ? s.held : undefined, code: fam && s.code ? s.code.v : undefined,
    card: s.card && { last4: s.card.last4, ready: s.card.step === "ready", balance: s.card.balance },
    log: s.log.filter(l => fam || l.only !== "family").slice(0, 12).map(({ at, text }) => ({ at, text }))
  };
}
