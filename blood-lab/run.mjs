// Blood lab driver: loads the Blood 0.0.30 compiler (WASM, in-process) and
// evaluates a Blood source file, running every `test "..."` block it contains.
//
// Usage: node run.mjs FILE.blood
//
// The compiler's REPL keeps definitions across calls but takes ONE statement
// per call, so this driver splits the file into complete top-level statements
// (tracking brace depth, strings, raw strings, char literals and line
// comments) and feeds each one in order. Each `test` block is reported.
import { readFileSync } from "node:fs";
import { load, BLOOD } from "./.blood-wasm/dist/direct.js";

// Split Blood source into top-level statements.
// Handles: brace/paren/bracket depth, "..." strings (with $ interpolation and
// escaped quotes), r"..." / r#"..."# raw strings, """...""" block strings,
// 'c' char literals, and // / /// line comments.
function splitStatements(src) {
  const stmts = [];
  let buf = "";
  let depth = 0;
  const lines = src.split("\n");

  function flush() {
    const s = buf.trim();
    if (s.length > 0) stmts.push(s);
    buf = "";
  }

  for (const rawLine of lines) {
    // Process the line char by char, tracking string state.
    let i = 0;
    let line = rawLine;
    const n = line.length;
    // We append the whole line to buf (preserving indentation), but compute
    // depth changes and whether the line closes a block.
    let inStr = null; // null | '"' | "'" | 'raw'
    let rawHashes = 0;
    // Determine if this line, after processing, leaves depth == 0 and the
    // buffer holds a complete statement.
    // We must process strings so braces inside them don't count.
    let j = 0;
    while (j < n) {
      const c = line[j];
      if (inStr === null) {
        if (c === "/" && line[j + 1] === "/") break; // line comment
        if (c === '"') {
          // could be block string
          if (line.startsWith('"""', j)) { inStr = 'block'; j += 3; continue; }
          inStr = '"'; j++; continue;
        }
        if (c === "'") { inStr = "'"; j++; continue; }
        if (c === "r" && (line[j + 1] === '"' || (line[j + 1] === "#" && line[j + 2] === '"'))) {
          inStr = "raw"; rawHashes = (line[j + 1] === "#") ? 1 : 0;
          j += 1 + (rawHashes ? 2 : 1);
          continue;
        }
        if (c === "{" || c === "(" || c === "[") depth++;
        else if (c === "}" || c === ")" || c === "]") depth--;
        j++;
        continue;
      }
      // inside string
      if (inStr === '"') {
        if (c === "\\" && j + 1 < n) { j += 2; continue; }
        if (c === '"') { inStr = null; }
        j++;
        continue;
      }
      if (inStr === "'") {
        if (c === "\\" && j + 1 < n) { j += 2; continue; }
        if (c === "'") { inStr = null; }
        j++;
        continue;
      }
      if (inStr === "raw") {
        // find closing quote + hashes
        const close = line.indexOf('"', j);
        if (close === -1) { j = n; continue; }
        // verify trailing hashes match
        const after = line[close + 1];
        let k = close + 1;
        let hashCount = 0;
        while (line[k] === "#") { hashCount++; k++; }
        if (hashCount === rawHashes) { inStr = null; j = k; continue; }
        j = close + 1;
        continue;
      }
      if (inStr === "block") {
        // find closing """
        const close = line.indexOf('"""', j);
        if (close === -1) { j = n; continue; }
        inStr = null;
        j = close + 3;
        continue;
      }
    }

    buf += rawLine + "\n";

    // A statement is complete when depth is back to 0 and we have content,
    // OR when depth is 0 and the line is a complete one-liner.
    // Flush when depth == 0 after having accumulated. But avoid flushing
    // attribute lines (@derive) that prefix the next item: if the trimmed
    // buffer so far is exactly an attribute, keep it attached.
    if (depth === 0) {
      const trimmed = buf.trim();
      // keep @derive(...) lines attached to the following item
      const isAttrOnly = /^@[\w(]/m.test(trimmed) && !/\n\s*(fn|struct|enum|test|const|namespace|layer|service|impl|trait|provide)\b/.test(trimmed);
      if (trimmed.length > 0 && !isAttrOnly) {
        flush();
      }
    }
  }
  flush();
  return stmts;
}

const file = process.argv[2];
if (!file) {
  console.error("usage: node run.mjs FILE.blood");
  process.exit(2);
}

const src = readFileSync(file, "utf8");
const core = await load();
const stmts = splitStatements(src);

let passed = 0;
let failed = 0;
let lastKind = "";
for (const s of stmts) {
  const reply = core.evaluate(s);
  lastKind = reply.kind;
  if (reply.kind === "pass") {
    passed++;
    console.log(`  pass  ${reply.text}`);
  } else if (reply.kind === "failed" || reply.kind === "error") {
    failed++;
    console.log(`  FAIL  ${s.split("\n")[0]}`);
    console.log(`        ${reply.text}`);
  } else if (reply.kind === "value" || reply.kind === "says") {
    if (reply.printed) console.log(`  out   ${reply.printed.trim()}`);
    console.log(`  value ${reply.type_name}: ${reply.text}`);
  } else if (reply.kind === "defined") {
    // quiet
  }
}

console.log(`[blood ${BLOOD}] ${file}: ${passed} passed, ${failed} failed (last: ${lastKind})`);
process.exit(failed > 0 ? 1 : 0);
