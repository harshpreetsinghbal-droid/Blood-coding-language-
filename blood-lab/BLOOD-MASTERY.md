# Blood — Complete Learning Prompt

You are learning the **Blood** programming language (v0.0.30). This document is
a self-contained, verified reference. Every language claim below was confirmed
by running the real v0.0.30 compiler (via its WebAssembly build) and executing
126 passing test assertions, plus reading the official reference docs
(`skills/blood/SKILL.md`, `references/language.md`, `errors.md`, `traps.md`,
`packages.md`) and web research. Use it to write Blood code that compiles.

---

## 1. What Blood is

Blood is a **self-hosting, general-purpose systems language** from Anomaly
(creators of the OpenCode coding agent), created by Kit Langton. First public
release v0.0.19 (Dec 2026); v0.0.30 is the current snapshot. MIT-licensed.

- Compiles to **native code** (LLVM; macOS 15+ arm64, Linux x86-64/arm64
  glibc 2.27+, Clang 16+) and **WebAssembly** (`--target wasm32-unknown-unknown`
  / `wasm32-wasip1`).
- **Compile-time ownership**: no GC, no lifetime parameters. Each value has one
  owner; the call site says how a value is passed.
- **Typed effects**: functions declare services they use (`needs`) and errors
  they raise (`fails`); tests swap implementations with `provide` — resolved at
  compile time, no mocking library.
- **Incremental tooling**: `blood check` reuses prior results; `blood test`
  skips unaffected tests. Vendor claim: ~0.2 s check across a 3.6M-line repo.
- **Built-in property testing** (shrinking + replay tokens) and **model
  checking** (`pkg/verify`).
- **Structured concurrency**: `scope`, `fork`, `all`, `race`, `par_map`, with a
  deterministic test runner.
- **Agent-first**: ships `SKILL.md`, offline `blood guide`, `blood map`,
  `blood show`, compact diagnostics that name the fix.
- **PRE-ALPHA**: no back-compat before 1.0. Crypto/TLS is **unaudited** — do not
  use in production. The ownership checker has known soundness gaps.

**Platforms:** macOS 15+ arm64; Linux x86-64 & arm64 (Clang 16+); Windows
experimental. WebAssembly builds need `wasm-ld`.

---

## 2. Files, namespaces, packages

- Programs are `.blood` files backed by a store directory (`--db DIR`/`$BLOOD_DB`).
- `namespace` is dotted and applies until the next `namespace` or end of file.
  **There are no imports.** Reference public definitions by qualified path
  (`demo.math.add`). A `std` item marked `@prelude` resolves bare
  (`Vec`, `Box`, `Option`, `Result`, `Map`, `Set`, `Ordering`, `NotFound`,
  `Eq`, `Copy`, `Storable`, `Shared`, `Mutex`, `Atomic`).
- Comments: `//` and `///` (doc above a definition) only. **`/* */` is refused.**
- **One statement per line; no trailing `;`** (it's optional anyway). Empty
  block `{}` parses as `{ () }`.
- A `package.blood` manifest declares a package:
  ```blood
  Package {
      name: "app"
      src: "src"
      entry: "app.main"
      deps: [Dep { name: "regex" }]
  }
  ```
  Official deps use `Dep { name: "...", source: .Blood }`. Capabilities
  (`caps: [.Clock, .Fs, .Net, ...]`) let a package use host services;
  `blood pkg add <name>` prints the exact `Dep`/`Grant` lines to paste.
- Test files live beside the code they cover as `*_tests.blood`.

---

## 3. Syntax rules that bite (confirmed by compiler errors)

| Write | Not | Why |
|---|---|---|
| `pub` exported items/fields; `priv` hidden | bare new items | bare parses as public (planned flip) |
| `let i: u64 = 0`; `i += 1` | `let mut` | **`let mut` is removed** (`old_syntax` error); `let` is mutable until borrowed |
| `loop (i: u64 = 0) { ... continue(i + 1) }` | `recur(..)` | stateful loop passes next state |
| `s.len()`, `v.len()`, `m.len()` | `s.len` | field form still works on text/slices/arrays |
| `get_view`/`get_cloned` | `v.get(i)?` when absence is normal | `get` fails `NotFound`, `[i]` traps `bounds_check` |
| `dbg(expr)` | ad-hoc prints | prints to stderr (native), stripped in release |
| `std.sys.Stdio.write_out(s)?` | `std.os.print` (FFI) | in `Host` |
| `pub fn main() -> u8` (exit code) | `std.os.exit(1)` | bare `return`/`break` yield `()` |
| `std.os.args()[0]` (first arg) | `std.os.args()[1]` | |
| `.Some(x)`, `.None`, `.Ok(x)`, `.Err(e)` | `Option.Some { value: x }` | Rule P′: sole field takes position 0 |
| `f()?`, `f() catch { E { .. } => v }`, `f() ?? v` | `match (try f())` | |
| `f(mut x)`, `f(move x)` | `f(x)` for mut/move | **`mut`/`move` are written at the call site** (`f(mut x)`), never `x: mut` in the arg |
| `fn f(x: T) -> U needs { S } fails { E }` | needs/fails before `-> U` | **must be on the same line** (multi-line signatures are a syntax error) |
| `if x is .Some(v)` | 2-arm `match` | also `let .Some(v) = x else { return }` |
| `std.u64.MAX`, `fail .BadInput`, `Malformed { at: 0 }` | `u64::MAX` | |
| `'\n'`, `x + 1`, `[]`, `Vec.filled(n, 0)`, `Map.new()` | `10u8`, `[0; n]` for Vec | char literals take their slot's integer type; **no `b'x'`** |
| `x.to_u64()`, `"hi $name (${u.age + 1})"`, `s.push(t)` | `as`, `"$u.age"`, `+` on str | **no `as` casts**; `$name` stops at non-name chars → use `${expr}` |
| `for i in 0..n`, `1..=n` | typed binder/range pat | **range patterns (`1..=9`) don't exist** in match — use `if n >= 1 && n <= 9` guards |
| `xs.filter { x => x.ok }`, `A -> B`, `ensures { r => r > 0 }` | `|x|`, `|A| -> B` | brace closures & arrow types; `requires cond` (no braces) |
| `"${g.name}"` | `"$g.name"` | field access in interpolation needs braces, else it tries `Show` on `g` |

**More confirmed rules:**
- `str` does **not** support `[i]` indexing — use `s.byte(i)` (returns `u8`) or `s[a..b]` (a `str` slice, traps `utf8_boundary`).
- No range patterns in `match`. Use `if`/guards.
- A `test "name"` **shares the `fn` namespace** — a test named `add` collides with `fn add` (`duplicate_definition`).
- `fail` takes an error **type**, not a string (`fail E.V` or `fail E {}`). To "fail" a string in a test, define an enum and `fail E.Bad`.
- Type suffixes: omit when type flows from slot/operand; annotate otherwise (`let x: u64 = 5`) to avoid `untyped_literal`.

---

## 4. Ownership — zero-RC, no GC, no lifetimes (verified)

On 64-bit: `buf<T>`/`Vec<T>`/`str` are 24-byte `{ptr,len,cap}` values (`str`
stores ≤23 bytes inline); `Box<T>` is 8 bytes. Heap storage has one owner; a
deep clone makes independent storage.

- **Parameters**: a parameter is a **read borrow** unless it says `mut`
  (exclusive) or `move` (owns). `fn bump(mut n: u64)` is called `bump(mut 1)`.
  A dot call supplies the receiver's `mut` itself (`v.push(x)`).
- **Returning an owner from a borrowed heap param**: `move` it, or `.clone()`
  it. Returning a `mut` param directly gives `view_escapes` — call `.clone()`.
  Return `view T` to lend it (caller keeps lender alive).
- **To duplicate**: `.clone()` an owner, `.to_owned()` a view, nothing for `Copy`.
  `.to_vec()` for a `[T]` slice. Views don't keep buffers alive.
- **`mut` at call sites**: if a function takes `mut xs: Vec<T>`, call it
  `f(mut xs)` — passing a literal/array gives `convention_mismatch`. Bind a
  local first: `let xs: Vec<u64> = [1,2]; f(mut xs)`.
- **`move` at call sites**: if a function takes `move x`, call `f(move x)`.
  `Map.insert` takes `move` args.
- **Ownership is declared once per type**:
  - `@derive(Copy)` → copies bitwise (structs can only `Copy` if all fields
    can copy — a `str`/`Vec`/`buf` field gives `invalid_copy`).
  - `linear struct` / `linear enum` → must be consumed once (sealed
    construction/patterns outside the home namespace).
  - Any other type is **affine** (move or `.clone()`).
  - **`Clone` is never derived** — it's decided structurally. Never write
    `impl std.Clone` (refused `unsupported_type`).
- **`for` over a Vec**: `for x in xs` borrows; `for x in mut xs` edits in
  place (mutating/reassigning/passing `mut xs` inside is `aliased_loop_source`);
  `for x in move xs` consumes a `Vec`.
- **Views**: `[T]`/`view T` borrow. Slicing a `str`/`[T]`/`Vec<T>` takes
  either bound or neither (`a[0..2]`, `a[..2]`, `a[1..]`).

**Common ownership errors (confirmed):** `view_escapes` (returning a borrowed
view), `moved_read_param` (moving out of a read param — use `move` or `.clone()`),
`cannot_mutate_immutable_borrow`, `convention_mismatch`, `aliased_call_arguments`.

---

## 5. Failures — explicit, typed (verified)

A function declares what it propagates in `fails { E }`. Raise with
`fail E {}` (struct error) or `fail .V` (enum error). Handle with `?`,
`try`/`catch`, or `??`.

```blood
@derive(Show, Eq)
struct TooBig { n: u64 }

fn checked(n: u64) -> u64 fails { TooBig } {
    if n > 100 { fail TooBig { n } } else { n }
}
```

- **`?`** propagates a failure up.
- **`??`** turns any failure (or `.None`) into a default: `checked(n) ?? 0`.
- **`try f()`** yields a `Result<T, E>` — but **only wraps exactly one failure
  type**. If a function declares two failures, `try` gives
  `type_mismatch`; use `??` or `catch` instead.
- **`try { f()? } catch { E { .. } => v }`** handles. `catch` must cover every
  raised failure, or end with `_ => ?`/`_ => v`. `|` joins patterns.
- **Struct errors need `@derive(Show)`** to print (`"$e"` in a match arm).
- `?` on a function call inside a test: the test fails with that error (no
  `fails` row needed in tests, but the call must still be handled/`??`-ed).
- A `main` ends in a `try` that prints a real message; an uncaught failure
  prints `blood failure: <Type>`.

**`Option`/`Result`:** `.Some(v)`/`.None`, `.Ok(x)`/`.Err(e)` (bare `Some(x)`
is refused as an expression — prefix `.`). `.is_some()`, `.is_none()`,
`.is_ok()`, `.is_err()`. `o.unwrap_or(default)`, `o.map { x => ... }`.
`let .Some(v) = x else { return }` destructures. `match (try f()) { .Ok(v) => v, .Err(_) => fallback }`.

---

## 6. Types, traits, derives, generics (verified)

**Structs/enums:**
```blood
@derive(Copy, Eq, Ord, Show, Default)
struct Score { pts: u64, tag: u64 = 0 }   // field defaults allowed

@derive(Copy)
enum Shape { Circle(u64), Rect(u64, u64) }  // tuple variants
```
- A struct field may declare a default and be left out; `..old` copies the rest.
- **Rule P (tuple variants):** `Shape.Pt(3, 4)` or `.Pt(3, 4)`; match
  `.Pt(x, y)`.
- **Rule P′ (single-field named variants):** `.Some(x)`, `.Ok(x)`, `.Err(e)`,
  `Status.Paid(ts)`.
- **Multi-field named variants** keep braces: `.Note { tag: "ok", score: 1 }`.
- **Unit variants** take nothing: `.None`, `.Empty`.
- A struct cannot contain itself inline — break the cycle with `Vec`/`Box`.
- `where` refines a type: `type Percent = u64 where self <= 100` (traps at the
  constructor when broken).

**`@derive(...)`** writes impls: `Copy, Eq, Ord, Hash, Show, Default,
std.Json, std.JsonSchema, std.Draw, bind.Pack, cli.Command, abi.C, abi.Metal,
std.SoA`. **Never put `Clone` in `@derive`** (refused `derive_attr`).

**Traits & impls:**
```blood
trait Describe { fn describe(x: Self) -> str }   // receiver is a Self-typed param
impl Describe for u64 { fn describe(x: Self) -> str { "count $x" } }
```
- The receiver is a regular parameter of type `Self` — **not** `self`.
- `==`/`!=` dispatch through `std.Eq`; `< <= > >=` through `std.Ord` — the only
  operator traits. Arithmetic is non-overloadable.
- `is` tests a pattern and binds: `if x is .Some(v) { v } else { 0 }`,
  `if k is .A(v) | .B(v) { v }`. `is` binds tighter than `??`.

**Generics:**
```blood
fn twice<T>(x: T, f: T -> T from { f }) -> T { f(f(x)) }
fn generic_id<T>(move x: T) -> T { x }   // move to return an owned T
fn clone_all<T: std.Clone>(xs: Vec<T>) -> Vec<T> { ... }
```
- Plain `<T>` on `fn`/`impl`/`trait` requires `Discard`; use `?Discard` for
  linear values. Data headers carry no implicit `Discard`.
- Inside generic code, `T` needs a `std.Clone`/`std.Copy` bound to `.clone()`.

**Contracts:** `requires cond` and `ensures { r => cond }` are runtime
entry/exit contracts on free functions (not a proof system). A failing
`requires` traps `RequiresViolation` (blames caller); `ensures` traps
`EnsuresViolation` (blames callee). `requires n > 0` (no braces).

---

## 7. Services & effects — needs / provide / layer (verified)

Anything outside the program is a **service** named in `needs`; a **layer**
supplies it via `provide`.

```blood
pub service Greeter { fn greet(name: str) -> str }

pub layer Greeter.Plain: Greeter {
    fn greet(name: str) -> str { "hi $name" }
}
pub layer Greeter.Shout: Greeter {
    fn greet(name: str) -> str { "HI $name!" }
}

fn use_greeter() -> str needs { Greeter } { Greeter.greet("world") }
```

- **Call a service op directly** via the service name (`Greeter.greet(...)`),
  not by passing the service as a value (a service can't be a parameter type —
  `unsupported_type`).
- A `main` with `needs { S }` auto-wires the default layer. `needs`/`fails`
  **must be on the same line** as the signature.
- Tests provide deterministic layers: `provide { std.sys.MemFs }`,
  `provide { std.sys.Clock.Fixed }`, `provide { std.tasks.Tasks.Deterministic }`,
  `provide { std.Log.Null }`.
- Single-service layers are bare: `provide { std.sys.Clock.Fixed }`. Reserve
  `Service = Layer` for disambiguation. Composite layers group several.
- Forwarding layers: `layer S.Wrap: S needs { S } { fn op(..) { .. } .. }` —
  trailing `..` delegates omitted ops.
- **A layer's `default` must be defined before the service** if the service
  references it (REPL/statement order).

---

## 8. Structured concurrency (verified)

Task code declares `needs { std.tasks.Tasks }`. Provide
`std.tasks.Tasks.Live` (OS threads) or `Tasks.Deterministic` (fibers, virtual
time, reproducible).

```blood
fn conc_add(x: u64, y: u64) -> u64 needs { std.tasks.Tasks } {
    let (a, b) = all { x * 2u64, y + 3u64 }   // runs both, returns tuple
    a + b
}

fn race_first(a: u64, b: u64) -> u64 needs { std.tasks.Tasks } {
    race { a, b }                              // first result wins, cancels sibling
}

fn scoped_sum() -> u64 needs { std.tasks.Tasks } {
    scope {                                    // joins on exit
        let a = fork { 10u64 }               // -> linear Task<T,E>
        let b = fork { 20u64 }
        std.tasks.Task.join_ok(move a) + std.tasks.Task.join_ok(move b)
    }
}

let results: Vec<u64> = std.tasks.par_map(xs, { x => x * 2 })  // parallel, ordered
```

- `scope { ... }` / `scope(max_concurrency = N)` joins on exit.
- `fork { expr }` → linear `Task<T,E>`; `Task.join`/`join_ok`/`cancel`.
- `all { a(), b() }`: failure cancels/joins siblings, propagates.
- `race { }`: first result wins. `race_ok`: first success.
- `with_timeout(d) { ... }` cancels, joins, fails `std.tasks.Timeout`.
- Closures passed to `all`/`race` use `{ () -> u64 => expr }` (with `=>`).
- `std.sync`: `Shared<T>`, `Mutex<T>`, `Atomic<T>`, `Channel<T>`, `WaitFlag`.

---

## 9. Collections (verified)

**`Vec<T>`** (prelude): `[]` builds empty; `Vec.new<T>()`,
`Vec.with_capacity<T>(n)`, `Vec.filled<T>(n, 0)`. Methods: `.len()`,
`.is_empty()`, `.contains(T)`, `.push(move x)`, `.pop()` (fails `NotFound`),
`.clear()`, `.sort()`, `.sort_by { a, b => ... }`, `.get(i)` (fails
`NotFound`), `.get_view(i) -> Option<view T>`, `.get_cloned(i) -> Option<T>`,
`.slice(a,b)`, `.view_of()`, `.filter { x => ... }`, `.map { x => ... }`.
`v[i]` borrows and traps `bounds_check`; `v.get(i)?` fails `NotFound`.

**`Map<K,V>` / `Set<T>`** (prelude; `K/T: Eq+Hash`): `Map.new<K,V>()`,
`.insert(move k, move v)`, `.remove(k) -> Option<V>`, `.len()`, `.contains(k)`,
`.get(k)` (fails `NotFound`), `.lookup(k) -> Option<V>`, `.get_view(k)`,
`.keys_view()`, `.for_each { (k,v) => ... }`. `Map` keeps insertion order
until `.remove`; `OrderedMap` keeps order on `.remove`. **Unseeded
`Map`/`Set`/`OrderedMap` are HashDoS-vulnerable** — use `std.SecureMap` for
untrusted keys.

**`std.sync.SingleFlight<K,V,E>`**: in-flight dedup (`.new`, `.share`,
`.run_shared`, `.run_cloned`).

---

## 10. Text & bytes (verified)

**`str`** is UTF-8 (24 bytes, ≤23 inline). Build with `push`, `push_u64`,
`push_i64`, and `"$x"` / `"${expr}"` interpolation (`$$` is a literal dollar;
`$name` stops at non-name chars). Raw strings `r"..."`/`r#"..."#` are verbatim;
`"""..."""` block strings interpolate. **No `+` on strings.**

Methods: `.len()`, `.byte(i) -> u8`, `.is_empty()`, `.starts_with`,
`.ends_with`, `.contains`, `.find(str)`/`.find_from` (fails `NotFound`),
`.trim()`, `.split(str) -> Vec<str>`, `.lines() -> Vec<str>`,
`.replace(a,b)`, `.chars()`, `.is_char_boundary(i)`, `.push(str)`.
`s[a..b]` is a `str` slice (traps `utf8_boundary`).
`std.text`: `join(Vec<str>, sep)`, `show<T:Show>(T)`, `char_count(s)`,
`from_utf8(Vec<u8>)`, `ascii_lower_str`, `eq_ignore_ascii_case`.

**`std.bytes.Bytes`** — growable byte buffer: `Bytes.new()`,
`Bytes.with_capacity(n)`, `.push_byte(b)`, `.push_str(s)`, `.push_bytes([u8])`,
`.push_u64(n)`, `.clear()`, `.len()`, `.view_of() -> [u8]`, `.to_str()` (fails
`Malformed`), `Bytes.into_vec(move b)`, `Bytes.from_vec(move v)`.

---

## 11. Closures (verified)

Brace closures & arrow types: `xs.filter { x => x.ok }`, `A -> B`.
- Pass `{ x => body }` in argument position, or as a trailing closure
  `xs.filter { x => x.ok }`.
- **Zero-arg**: trailing `retry() { ... }` or `{ => ... }` in argument
  position (`schedule({ => refresh() })`).
- **Binders**: closure params default to read borrows; inherit `mut` when the
  expected binder is `mut`; `move` stays explicit.
- **Closure types**: `A -> B` (one read-borrow param); parenthesize
  zero/multi/tuple/modified: `() -> R`, `(A, B) -> R`, `(mut T) -> R`,
  `(move T) -> R`. `fn(A) -> B` is a function pointer.
- A closure with captures/needs/fails can only be **passed straight to a
  call** whose param is `T -> R`; to store/return it, declare `fn(T) -> R`.
- Inside `if`/`while`/`match`/`for` headers, parenthesize the callback/call.

```blood
fn twice<T>(x: T, f: T -> T from { f }) -> T { f(f(x)) }
v.sort_by { a, b => b.n.cmp(a.n) }
```

---

## 12. Numbers, operators (verified)

- `+ - * / %` and unary `-` are **checked by default** in dev and release
  (trap `integer_overflow`). `@overflow(wrap)` wraps add/sub/mul/neg and masks
  shift counts. `checked_add`/`checked_div` fail; `wrapping_add` wraps.
- `/` truncates toward zero; `%` takes the left operand's sign. Division by
  zero and shift-at/past-width trap.
- **Two implicit widening rules** over unsigned ints: comparisons
  (`== != < <= > >=`) zero-extend the narrower side; shifts (`<< >>`) with an
  unsigned left operand zero-extend a narrower unsigned shift count.
  Arithmetic/bitwise/signed operands do **not** widen implicitly.
- Integer `to_*()` conversions keep low bits when narrowing, preserve the bit
  pattern at equal width, sign-extend signed / zero-extend unsigned when
  widening. Unchecked, never trap.
- `f32`/`f64` `to_i8()..to_i64()`/`to_u8()..to_u64()` truncate toward zero and
  saturate (NaN→0). `to_i32_sat()`/`to_u32_sat()` are explicit.
- Bit ops (`std/bits.blood`): `x.rotate_left(n)`, `x.rotate_right(n)` (count
  mod width, no trap), `x.reverse_bits()`, `x.swap_bytes()` (unsigned only).
- **Precedence** (tightest first, left-associative except right-assoc `??`
  and `=`): `-x !x ~x`, `* / %`, `+ -`, `<< >>`, `&`, `^`, `|`, `< <= > >=`,
  `== !=`, `is`, `&&`, `||`, `??`, `=`.
- `len()` is a method on `str`, `[T]`, `[T;N]`, `Vec`, `Map`, `Set`,
  `std.bytes.Bytes`.

---

## 13. Tests

```blood
fn double(n: u64) -> u64 { n * 2 }

test "double works" { assert double(21) == 42 }
```

- `test "what it checks" { assert <bool> }` beside the code. Every `assert` is
  one check; failures list which failed with concrete value diffs.
- Tests share the `fn` namespace — keep test and `fn` names distinct.
- Tests can `provide { ... }` deterministic layers. `?` inside a test fails the
  test with that error.
- Property tests: `test "..." (seed: u64) { ... }` with `--fuzz`, `--seed`,
  `--seeds N`, `--replay TOKEN`. `blood test` exits 2 on 0 matches.

---

## 14. The `blood` CLI

```
blood new [PATH]            scaffold a project
blood guide [topic|list]    offline reference cards
blood show [--sig] SYM      inspect one definition
blood map [PATH] --sig      signatures / structure
blood load DIR               bind a checkout
blood check [PATH]           type + ownership check (incremental)
blood lint [--fix]          lint
blood test [-k TEXT]        run tests (--engine vm, --fuzz, --seed, --replay, --release)
blood build [ENTRY] -o OUT  build (--target wasm32-..., --emit exe/dylib/cdylib/staticlib/ir)
blood run [FILE.blood]      build and run main
blood bench / profile       measure
blood pkg add|remove|update|lock|fetch|why|info|search
blood cache prune
blood toolchain install|list|default|use
blood update [--check]
blood lsp                   language server
blood rewrite --to VER      migrate across versions
```

**Inner loop:** edit → `blood test`. **Finish:** `blood check` + `blood lint` +
`blood build`. Global flags: `--db`, `--store-branch`, `--json`, `--color`,
`--format=tty|compact|json`, `--frozen`, `--read-only-store`, `--all-errors`.
Single-file std script: `blood run script.blood -- args`.

**Install:** `curl -fsSL https://blood-lang.org/install.sh | sh` then
`export PATH="$HOME/.blood/bin:$PATH"`. Manual: keep `blood` + `std-store`
together under `~/.local/blood`.

---

## 15. Standard library highlights (verified signatures)

- **`str`/`std.text`**: see §10.
- **`std.Vec<T>`**, **`std.Map<K,V>`**, **`std.Set<T>`**: see §9.
- **`Option<T>` / `Result<T,E>`**: see §5.
- **`std.num`**: `parse_u64(str)`, `parse_i64`, `parse_f64` (fail `Malformed`/
  `Overflow`); `min`/`max`/`clamp(x, lo, hi)`; `.to_u64()/.to_i64()/.to_f64()/.to_u8()`.
- **`std.sys.Fs`** (needs `{ std.sys.Fs }`; fails `std.sys.IoError`):
  `read_text(str)`, `read(str) -> Vec<u8>`, `write(str, Vec<u8>)`,
  `std.sys.write_text(str, str)` (free fn, not a method!), `list(str)`,
  `exists(str)` (fails `IoError` — handle with `??`/`try`), `make_dir_all(str)`,
  `open`, `close`. In tests use `provide { std.sys.MemFs }` (root-level paths
  like `/x.txt` — subdirs must be created with `make_dir_all` first).
- **`std.sys.Stdio`** (in Host): `eprintln(str)`, `read_in(mut Bytes) -> u64`
  (0=EOF), `write_out([u8])` (fails `IoError`).
- **`std.sys.Env`**: `var(str) -> Option<str>`, `arg(u64) -> Option<str>`.
  **`std.os`**: `args() -> Vec<str>` (needs `std.sys.Env`), `print`/`eprint`
  (need `std.os.Libc` — not in Host).
- **`std.json`**: `@derive(std.Json)`; `encode<T:Json>(T) -> str`,
  `decode<T:Json>(str) -> T fails { std.json.Bad }` (use `?` inside the fn,
  `??`/`try` at call sites); `format_pretty(str) -> str fails { std.json.Bad }`;
  field `@std.Json(omit_empty)`. `encode` includes all fields including defaults.
- **`std.path`**: `join(dir, name)`, `parent(str)`, `normalize(str)`,
  `relative(base, p)`, `OsPath.from_str`.
- **`std.time`**: `seconds(i64)`/`millis(i64)`/`nanos(u64) -> Duration`;
  `Duration.to_seconds_f64(d)`; `sleep(Duration)` (needs `Tasks`);
  `Timer.start()`, `.elapsed_ns()`.
- **`std.Log`**: `service std.Log default std.Log.Null`; `std.Log.info(msg,
  fields=[])`, `.warn`, `.error`, `.debug`, `.trace` (needs `std.Log`;
  `[std.log.Field.Uint("id", 42)]` — note `std.log.Field`, not `std.Log.Field`).
- **`std.enc`**: `std.enc.hex_str([u8]) -> str`, `std.enc.hex_decode_vec(str)
  -> Vec<u8> fails { Malformed }`, base64, percent.
- **`std.tasks`**: see §8. `std.tasks.sleep(Duration)` fails `Cancelled`.
- **`std.sim`**: `SimHost` (simulated disk/clock/net/env).
- **`std.test.TempDir`**: `std.test.TempDir.with_prefix("t")?` +
  `defer std.test.TempDir.close_quiet(move t)`.
- **`@derive(cli.Command)`**: struct fields become flags; `cli.parse(args:
  Vec<str>) -> T fails { cli.Usage }` (one arg — the args vec); field defaults
  work.
- **`pkg/verify`**: finite model checking inside a test.
- **First-party packages** (`blood pkg add <name>`): `http`, `grpc`,
  `jsonrpc`, `quic`, `mcp` (MCP server core), `sql`/`bsqlite`/`pg`/`redis`/`kv`,
  `regex`, `toml`, `yaml`, `csv`, `cbor`, `msgpack`, `proto`, `parquet`,
  `arrow`, `md`, `pdf`, `ui`, `tui`, `terminal`, `otel`, `metrics`, `config`,
  `cache`, `schedule`, `ratelimit`, `pool`, `crypto.awslc`, `tls.awslc`, `jwt`.
  In the Blood workspace itself, add `Dep { name: "<name>" }` with no `source`.

---

## 16. Common compiler diagnostics & fixes (confirmed)

| Code | Raised when | Fix |
|---|---|---|
| `type_mismatch` | two types disagree | make both one type; give literals a typed slot |
| `untyped_literal` | bare literal, no type from slot | annotate (`let x: u64 = 5`) or `5u64` |
| `unbound_name` | name not declared / private outside home | fix spelling; hint lists near names |
| `dot_call` | `.method()` with no companion/trait | find the owner with `blood map --sig` |
| `view_escapes` | borrowed view returned/stored past its lender | `.clone()`/`.to_owned()`, or `move` |
| `moved_read_param` | moved out of a read param | `move` the param, or `.clone()` |
| `convention_mismatch` | arg convention disagrees | write `mut`/`move` at the call site |
| `cannot_mutate_immutable_borrow` | write through a read borrow | `mut` the param, or copy first |
| `aliased_loop_source` | loop source also written in body | iterate a copy, or index |
| `use_after_move` | value used after moved | move once, or copy before |
| `invalid_copy` | `@derive(Copy)` type has non-copy field (`str`/`Vec`/`buf`) | drop `Copy` or change field |
| `unhandled_failure` / `undeclared_failure` | failure not handled/declared | add to `fails`, or `?`/`catch`/`??` |
| `invalid_error_type` | `fail` of a non-error type (e.g. string) | use a struct/enum error type |
| `duplicate_definition` | name declared twice | rename (e.g. test name colliding with fn) |
| `old_syntax` | `let mut`, `.copy()`, `as` cast, etc. | use the form the message names |
| `syntax_error` | parser couldn't read tokens; `/*` refused; `self` not a name | fix the form at the caret |
| `non_exhaustive_match` | match missing a case | cover it or add `_` |
| `unreachable_catch_arm` | catch arm for an unraisable failure | delete or fix the body |
| `service_wiring` / `missing_provider` / `ambiguous_provider` | provide/needs mismatch | list in `needs`, provide at root |
| `region_escape_return` | slice/view outlived its `provide { std.mem.Arena }` block | build/return an owned value inside |
| `not_copyable` | `.clone()` of a type with no `Clone` bound | add bound, `.clone()` an owner, or `@derive(Copy)` |
| `second_class_closure` | closure param stored/returned | declare `fn(T) -> R` |

**Runtime traps**: `integer_overflow`, `division_by_zero`, `shift_out_of_bounds`,
`bounds_check` (`v[i]` past end), `utf8_boundary`, `assertion_failed`,
`requires_violation`/`ensures_violation`, `empty_read`, `use_after_free`,
`double_free`, `change_under_view`. Native binaries exit 101 on traps.

---

## 17. Verified idioms & gotchas (from running 126 assertions)

- `let` is mutable by default — **never** `let mut`.
- `mut`/`move` are **call-site** keywords: `f(mut x)`, `f(move x)`.
- `needs`/`fails` must be **on the same line** as the signature.
- `Map.insert` takes `move` args: `m.insert(move k, move v)`.
- `str` indexing: `s.byte(i)` (u8) or `s[a..b]`; `str.find` fails `NotFound`.
- `std.sys.write_text` is a **free function**, not a `std.sys.Fs` method.
- `std.sys.Fs.exists` **fails** `IoError` — handle with `??`/`try`.
- `Bytes.to_str()` / `from_utf8` fail `std.Malformed` — declare
  `fails { std.Malformed }` and handle at the call site.
- String interpolation: `"$name"` for a bare name, `"${expr}"` for expressions
  (and for field access: `"${g.name}"`).
- `try f()` wraps **one** failure type; for two, use `??` or `catch`.
- `fail` needs a struct/enum error type; `fail E.V` (enum) or `fail E {}`
  (struct).
- A `mut` param returned directly gives `view_escapes` — `.clone()` it.
- A read param whose value is moved into a result needs `move` or `.clone()`.
- Test names share the `fn` namespace — don't name a test the same as a function.
- Range patterns don't exist in `match` — use `if`/guards.
- `retry()` is **not** a built-in; zero-arg closures use `{ => ... }` in
  argument position or a trailing `f() { ... }`.
- Services are called via the service name (`Svc.op(...)`), not passed as values.
- `Task` is `std.tasks.Task` (not bare) when referring to the type.

---

## 18. Ecosystem (web-researched, Jan 2027)

- **23 official CLI apps** (`apps/`): `bawk2`, `bbat`, `bbench`, `bcsv`,
  `bdev`, `bdiff`, `bdu`, `bfd`, `bfzf`, `bgrep`, `bhash`, `bjq`, `blood-loc`,
  `blood-sd`, `blood-tools`, `bmd`, `bpm`, `bproto`, `bsed`, `bsort`,
  `bsqlite`, `bterm`, `btoml`, `bwc`. Install: `brew install anomalyco/tap/blood-tools`.
- **98 first-party packages** (`pkg/`): databases, networking, crypto/TLS,
  formats, compression, text, UI, math/science, systems tooling (`verify`,
  `mcp`, `otel`, `metrics`, `http`, `grpc`, `quic`, `ui`, etc.).
- **Editor support**: official Tree-sitter grammar, VS Code/TextMate, Zed,
  Neovim; community `ij-blood` (IntelliJ).
- **Community**: frameworks (`Blust`, `Vein`, `Artery`), a large **agent/MCP
  server** ecosystem, runtimes (`bloodywasm`, `blood-esp`, `workers-blood`),
  ML/graphics (`blood-torch`, `ThreeBlood`), and many more CLIs. Browse the
  `awesome-blood` catalogs on GitHub and the HOL Blood Registry.

**Sources:** `anomalyco/blood` repo, `blood-lang.org`,
`skills/blood/SKILL.md` + `references/*`, `docs/guide/*`, awesome-blood
catalogs, agentlanguages.dev, devsocial.io, devhints.io/blood.

---

## How to use this prompt

To learn Blood from this document: write small `.blood` files, run them with
`blood test` (or the WASM REPL), and expect the compiler diagnostics in §16 —
each one names the exact fix. The verified idioms in §17 are the mistakes that
cost the most time; internalize them first. The fastest loop is: `blood new`,
edit, `blood test`, then `blood check` + `blood lint` when done.
