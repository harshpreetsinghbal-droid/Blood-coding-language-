# Blood lab

A hands-on study of the **Blood** programming language (v0.0.30), the
"stupidly fast language for building anything" from
[`anomalyco/blood`](https://github.com/anomalyco/blood). This directory holds a
working compiler driver and a suite of small tasks that exercise every major
language feature, all actually run and passing.

## The compiler

The native `blood` release binaries were unreachable from this sandbox, so this
lab runs the **real Blood 0.0.30 compiler compiled to WebAssembly**, loaded
in-process in Node via the npm package `@sigmasd/blood-wasm` (vendored under
`.blood-wasm/`). It is the same compiler: `check` type-checks whole programs
exactly like `blood check`, and `evaluate` is the REPL that runs code and
`test` blocks with a simulated disk/clock (no network).

- `run.mjs FILE.blood` — splits a `.blood` file into top-level statements and
  feeds each to the REPL, reporting every `test "..." { assert ... }` as pass/fail.
- `check.mjs DIR` — type-checks a whole multi-file package (paths `src/...`)
  the way `blood check` does.
- `run-all.sh` — runs every task plus the package check.

```sh
sh run-all.sh
```

## Tasks (126 assertions, all passing)

| File | Covers |
|---|---|
| `01-basics.blood` | functions, arithmetic, `loop`/`continue`, `for`, `if`, structs, enums, `match`, `@derive(Copy, Eq)` |
| `02-ownership.blood` | `mut`/`move` params, `.clone()`, `get_cloned`, views, `str` slicing, `std.text.join` |
| `03-errors.blood` | `fails`, `fail`, `?`, `try`/`catch`, `??`, `Option`/`Result`, `.Some`/`.None`/`.Ok`/`.Err`, `@derive(Show, Eq)` |
| `04-collections.blood` | `Vec` (`push`, `filter`, `map`, `len`, indexing), `Map` (`insert`/`lookup`), `Set`, `for x in xs` |
| `05-text-bytes.blood` | string interpolation, `trim`/`split`/`lines`/`replace`/`contains`/`find`, `std.bytes.Bytes`, `char_count` |
| `06-closures-traits.blood` | brace closures, `A -> B`, `sort_by`, zero-arg closures, generics, `requires`/`ensures`, `@derive` |
| `07-services-json.blood` | `service`/`layer`, `needs`/`provide`, `@derive(std.Json)`, `encode`/`decode`, `std.sys.Clock.Fixed` |
| `08-concurrency.blood` | structured concurrency: `scope`, `fork`, `all`, `race`, `par_map`, `Tasks.Deterministic` |
| `09-control-flow.blood` | `if`/`else if`, `for`/`else`, `while`, `match` guards, `is`-patterns, FizzBuzz, word count |
| `10-files-defer.blood` | `std.sys.Fs` over `MemFs`, `std.sys.write_text`, `defer`, `std.path.join` |
| `11-traits-generics.blood` | `trait`/`impl`, generic bounds (`T: std.Clone`), a mini todo list, `sort_by` |
| `12-std-extras.blood` | `parse_u64`, hex encode/decode, `min`/`clamp`, `Ordering`, `Duration`, bit rotation/swap/reverse |
| `13-cli-log.blood` | `@derive(cli.Command)`, `cli.parse`, `std.Log` (`info`/`warn`/`Field`), `std.log.Field` |
| `pkg-demo/` | a real package: `package.blood` + `namespace`d multi-file source, checked with `check.mjs` |

## What Blood is (the deep picture)

**Pre-alpha, store-backed, compiles to native + WASM.** `.blood` files are
backed by a store directory (`--db DIR`). No back-compat before 1.0.

**Syntax rules that bite:**
- One statement per line; **no trailing `;`**; only `//` and `///` comments
  (`/* */` is refused); `{}` is an empty block.
- `let` is **mutable by default** — `let mut` is removed (old syntax). `mut`
  is for parameters and call sites only.
- `pub`/`priv` on exported/hidden items and struct fields; bare items parse as
  public.
- No `as` casts — write `x.to_u64()`, `x.to_i8()`, etc.
- Character literals take their slot's integer type (`let c: u8 = ','`); there
  is no `b'x'`.
- `test "name"` shares the `fn` namespace — a test named `add` collides with
  `fn add`.

**Ownership — zero-RC, no GC, no lifetimes.** On 64-bit, `buf<T>`/`Vec<T>`/`str`
are 24-byte `{ptr,len,cap}` values (`str` stores ≤23 bytes inline); `Box<T>` is
8 bytes. A parameter is a **read borrow** unless it says `mut` (exclusive) or
`move` (owns). To return an owner from a borrowed heap parameter, `move` it or
`.clone()` it; return `view T` to lend it. `@derive(Copy)` types copy bitwise;
`linear struct`/`linear enum` must be consumed once; everything else is affine
(move or `.clone()`). Views don't keep buffers alive — own a `view T` with
`.to_owned()`, a `[T]` with `.to_vec()`. `v[i]` traps `bounds_check`; `v.get(i)?`
fails `NotFound`; `get_view`/`get_cloned` are the borrowing/owned lookups.

**Failures — explicit, typed.** A function declares what it propagates in
`fails { E }`. `fail E {}` (struct) or `fail .V` (enum) raises; `?` propagates;
`??` turns any failure (or `.None`) into a default. `try { f()? } catch { E { .. } => ... }`
handles; `try f()` yields a `Result` (one failure type only). Struct errors need
`@derive(Show)` to print. `catch` must cover every raised failure.

**Effects — services and layers.** Anything outside the program is a **service**
named in `needs { S }`; a **layer** supplies it via `provide { L } { ... }`.
`pub service S { fn op(..); }` + `pub layer S.Impl: S { fn op(..) { .. } }`.
Single-service layers are written bare (`provide { std.sys.Clock.Fixed }`);
composite layers group several. Tests provide deterministic layers
(`std.sys.MemFs`, `std.sys.Clock.Fixed`, `std.tasks.Tasks.Deterministic`,
`http.Loopback.Memory`). A `main` with `needs { S }` auto-wires the default
layer.

**Structured concurrency.** `scope { ... }` joins on exit; `fork { expr }` ->
linear `Task<T,E>`; `all { a(), b() }` runs both and returns a tuple (a failure
cancels siblings); `race { a(), b() }` returns the first result; `race_ok`
returns the first success; `with_timeout(d) { ... }` fails `Timeout`. Provide
`std.tasks.Tasks.Live` (OS threads) or `Tasks.Deterministic` (fibers, virtual
time). `par_map(items, f)` maps in parallel preserving order.

**Types.** `struct`/`enum`/`trait`/`service`/`layer`. `@derive(Copy, Eq, Ord,
Hash, Show, Default, std.Json, std.JsonSchema, cli.Command, abi.C, ...)`. `==`/`!=`
dispatch through `std.Eq`, `< <= > >=` through `std.Ord` — the only operator
traits; arithmetic is non-overloadable. `where` refines a type (`type Percent =
u64 where self <= 100`) and traps at the constructor. `requires cond` /
`ensures { r => cond }` are runtime contracts on free functions.

**Collections.** `Vec<T>` (`push`, `pop`, `get`, `get_view`, `get_cloned`,
`slice`, `sort`, `sort_by`, `filter`, `map`, `len`), `Map<K,V>`/`Set<T>`
(`insert`, `remove`, `get`, `lookup`, `get_view`, `len`; insertion-ordered
until `.remove`), `OrderedMap` (keeps order), `std.SecureMap` for untrusted
keys (unseeded `Map`/`Set` are HashDoS-vulnerable). `[]` builds an empty typed
`Vec`/`Map`/`Set`.

**Text and bytes.** `str` is UTF-8; build with `push`, `push_u64`, and `"$x"` /
`"${expr}"` interpolation (`$$` is a literal dollar). `s[a..b]` is a `str`
slice (traps `utf8_boundary`); `s.byte(i)` is a `u8`; `s.chars()` walks chars.
`std.bytes.Bytes` is the growable byte buffer (`push_byte`, `push_str`,
`push_u64`, `to_str`, `into_vec`). No `+` on strings.

**CLI.** `blood new/guide/show/map/load/check/lint/test/build/run/bench/
profile/pkg/cache/toolchain/update/lsp/rewrite`. Inner loop: `blood test`;
finish: `blood check` + `blood lint` + `blood build`.

**Packages.** A `package.blood` manifest (`Package { name, src, entry, deps }`)
defines a package; `namespace` is dotted and applies to the rest of the file;
there are no imports — reference public definitions by qualified path.
`Dep { name: "..." }` adds dependencies; `blood pkg add/search/info/lock` manage
them.
