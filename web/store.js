// What this phone remembers. Cards it decides for, and its own link when it belongs to the card holder or the second person.
export const mem = { get(k, d) { try { return JSON.parse(localStorage["latch." + k]) ?? d; } catch { return d; } }, set(k, v) { try { localStorage["latch." + k] = JSON.stringify(v); } catch {} } };
export const every = () => mem.get("cards", []);
export const cards = () => every().filter(c => !c.gone);
const put = l => mem.set("cards", l.slice(0, 24));
export const keepCard = (id, key, name) => put([{ id, key, name, at: Date.now() }, ...every().filter(c => c.id !== id)]);
// Kept as a note, so signing in elsewhere does not bring a dead link back.
export const dropCard = id => put(every().map(c => c.id === id ? { id, gone: 1, at: Date.now() } : c));
export const merge = l => { const by = {}; for (const c of [...every(), ...(l || [])]) if (c?.id && (!by[c.id] || (c.at || 0) > (by[c.id].at || 0))) by[c.id] = c; const out = Object.values(by).sort((a, b) => (b.at || 0) - (a.at || 0)); put(out); return out; };
export const mine = () => mem.get("mine", []);
export const keepMine = (id, role, key) => mem.set("mine", [{ id, role, key }, ...mine().filter(c => c.id !== id)].slice(0, 6));
// Every family this phone is part of, for sharing a warning.
export const families = () => [...cards(), ...mine().filter(m => !cards().some(c => c.id === m.id))];
export const api = (path, body) => fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then(r => r.json());
