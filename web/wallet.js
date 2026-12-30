// The family's test wallet. The key is made on this phone and stays on it. Devnet only.
import { newSeed, address, sign, order, b58, un58 } from "../src/solana.js";
let seed; try { seed = un58(localStorage["latch.wallet"], 32); } catch { seed = newSeed(); try { localStorage["latch.wallet"] = b58(seed); } catch {} }
export const me = address(seed);
// Signs only a payment or a bill ceiling for exactly the amount the person was shown.
export async function approve(q, kind, usd) {
  if (q.wallet !== await me || q.kind !== kind || q.units !== Math.round(usd * 1e6)) throw new Error("The amount changed. Not signed.");
  return sign((await order(q)).bytes, seed);
}
export const receipt = sig => sig ? ` <a class="key out2" href="https://explorer.solana.com/tx/${encodeURIComponent(sig)}?cluster=devnet" target="_blank" rel="noopener">Receipt</a>` : "";
