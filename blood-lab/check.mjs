// Blood lab check driver: type-checks a whole Blood program (multi-file) the
// way `blood check` does, using the WASM compiler's `check`.
//
// Usage: node check.mjs DIR
// Reads every *.blood file under DIR (recursively) and checks them together.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { load, BLOOD } from "./.blood-wasm/dist/direct.js";

const dir = process.argv[2];
if (!dir) {
  console.error("usage: node check.mjs DIR");
  process.exit(2);
}

function walk(d, base, out) {
  for (const name of readdirSync(d)) {
    const p = join(d, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, base, out);
    else if (p.endsWith(".blood")) out.push([relative(base, p), readFileSync(p, "utf8")]);
  }
}

const files = [];
// Use package-root-relative paths: if DIR is a "src" dir, base on its parent.
const base = dir.endsWith("/src") || dir.endsWith("\\src") ? dir.replace(/[\\/]src$/, "") : dir
walk(dir, base, files);
const record = {};
for (const [path, src] of files) record[path] = src;

const core = await load();
const report = core.check(record);
console.log(report.text);
console.log(`[blood ${BLOOD}] check: ${report.ok ? "OK" : "FAILED"}`);
process.exit(report.ok ? 0 : 1);
