// The app icon, drawn here so there is no picture file to ship: a card with a lock's shackle.
const box = (x, y, l, t, r, b, c) => { const dx = Math.max(l + c - x, 0, x - r + c), dy = Math.max(t + c - y, 0, y - b + c); return dx * dx + dy * dy <= c * c && x >= l && x <= r && y >= t && y <= b; };
const ring = (x, y) => { const w = y > 40 ? Math.abs(x - 50) : Math.hypot(x - 50, y - 40); return w <= 15 && w >= 8.5 && y <= 48; };
// 0 nothing, 1 card, 2 shackle
const at = (x, y) => box(x, y, 20, 46, 80, 80, 5) ? (box(x, y, 27, 55, 39, 64, 2) ? 0 : 1) : ring(x, y) ? 2 : 0;
const crc = u => { let c = -1; for (const b of u) { c ^= b; for (let k = 0; k < 8; k++) c = c >>> 1 ^ (c & 1 && 0xedb88320); } return ~c >>> 0; };
export async function icon(n) {
  // The small one is the badge Android shows in the top bar: white on nothing.
  const flat = n === 96, paint = [[12, 12, 13, flat ? 0 : 255], flat ? [255, 255, 255, 255] : [124, 201, 176, 255], flat ? [255, 255, 255, 255] : [241, 241, 238, 255]];
  const px = new Uint8Array(n * (n * 4 + 1)); let p = 0;
  for (let y = 0; y < n; y++) { p++; for (let x = 0; x < n; x++) { const s = [0, 0, 0, 0]; for (let i = 0; i < 9; i++) paint[at((x + (i % 3 + .5) / 3) * 100 / n, (y + ((i / 3 | 0) + .5) / 3) * 100 / n)].forEach((v, k) => s[k] += v); for (const v of s) px[p++] = v / 9; } }
  const z = new Uint8Array(await new Response(new Blob([px]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
  const part = (name, d) => { const o = new Uint8Array(d.length + 12), v = new DataView(o.buffer); v.setUint32(0, d.length); o.set(new TextEncoder().encode(name), 4); o.set(d, 8); v.setUint32(d.length + 8, crc(o.subarray(4, d.length + 8))); return o; };
  const head = new Uint8Array(13), h = new DataView(head.buffer); h.setUint32(0, n); h.setUint32(4, n); head.set([8, 6], 8);
  return new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), part("IHDR", head), part("IDAT", z), part("IEND", new Uint8Array())], { type: "image/png" });
}
