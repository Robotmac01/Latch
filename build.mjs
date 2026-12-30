import { build } from "esbuild";
import { copyFileSync, mkdirSync } from "node:fs";
mkdirSync("dist", { recursive: true });
const o = { bundle: true, minify: true, format: "esm", charset: "utf8", legalComments: "none" };
// The rules and the Solana code are one file, used by both the server and the browser.
const shared = { name: "shared", setup: b => { b.onResolve({ filter: /^@noble/ }, () => ({ path: "./noble.js", external: true })); b.onResolve({ filter: /(rules|solana)\.js$/ }, a => /(shared|solana)\.js$/.test(a.importer) ? null : { path: "./shared.js", external: true }); } };
await build({ ...o, entryPoints: ["src/shared.js"], outfile: "dist/shared.js", plugins: [shared] });
for (const f of ["dist/noble.js", "dist/noble.txt"]) copyFileSync("node_modules/@noble/ed25519/index.js", f);
copyFileSync("dist/shared.js", "dist/shared.txt");
await build({ ...o, entryPoints: ["web/app.js"], outfile: "dist/app.txt", external: ["https://*"], plugins: [shared] });
await build({ entryPoints: ["web/style.css"], minify: true, outfile: "dist/style.txt" });
copyFileSync("web/index.html", "dist/index.txt");
copyFileSync("web/icons.json", "dist/icons.txt");
await build({ ...o, entryPoints: ["web/sw.js"], outfile: "dist/sw.txt" });
await build({ ...o, entryPoints: ["src/worker.js"], outfile: "dist/worker.js", external: ["cloudflare:workers", "*.txt"], plugins: [shared] });
