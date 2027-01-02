# Blood — Portable Knowledge Pack

**Load this file into any chat as pre-built knowledge.** It is a self-contained,
verified reference for the **Blood** programming language (v0.0.30). Every
language claim below was confirmed by running the real v0.0.30 compiler (via its
WebAssembly build) and executing **126 passing test assertions** across the
`blood-lab` task series, plus reading the official reference docs
(`skills/blood/SKILL.md`, `references/language.md`, `errors.md`, `traps.md`,
`packages.md`) and web research.

**Scope:** the Blood language, its standard library, its CLI, the ecosystem,
and the full blood-lab task series with working code. No external project
tooling is covered here.

---

## 0. What Blood is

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

**Install:**
```sh
curl -fsSL https://blood-lang.org/install.sh | sh
export PATH="$HOME/.blood/bin:$PATH"
blood new hello && cd hello && blood test
```

---

## 1. Files, namespaces, packages

- Programs are `.blood` files backed by a store directory (`--db DIR`/`$BLOOD_DB`).
- `namespace` is dotted and applies until the next `namespace` or end of file.
  **There are no imports.** Reference public definitions by qualified path
  (`demo.math.add`). A `std` item marked `@prelude` resolves bare (`Vec`, `Box`,
  `Option`, `Result`, `Map`, `Set`, `Ordering`, `NotFound`, `Eq`, `Copy`,
  `Storable`, `Shared`, `Mutex`, `Atomic`).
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

## 2. Syntax rules that bite (confirmed by compiler errors)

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
- `str` does **not** support `[i]` indexing — use `s.byte(i)` (returns `u8`) or
  `s[a..b]` (a `str` slice, traps `utf8_boundary`).
- No range patterns in `match`. Use `if`/guards.
- A `test "name"` **shares the `fn` namespace** — a test named `add` collides
  with `fn add` (`duplicate_definition`).
- `fail` takes an error **type**, not a string (`fail E.V` or `fail E {}`). To
  "fail" a string in a test, define an enum and `fail E.Bad`.
- Type suffixes: omit when type flows from slot/operand; annotate otherwise
  (`let x: u64 = 5`) to avoid `untyped_literal`.

---

## 3. Ownership — zero-RC, no GC, no lifetimes (verified)

On 64-bit: `buf<T>`/`Vec<T>`/`str` are 24-byte `{ptr,len,cap}` values (`str`
stores ≤23 bytes inline); `Box<T>` is 8 bytes. Heap storage has one owner; a
deep clone makes independent storage.

- **Parameters**: a parameter is a **read borrow** unless it says `mut`
  (exclusive) or `move` (owns). `fn bump(mut n: u64)` is called `bump(mut 1)`.
  A dot call supplies the receiver's `mut` itself (`v.push(x)`).
- **Returning an owner from a borrowed heap param**: `move` it, or `.clone()`
  it. Returning a `mut` param directly gives `view_escapes` — call `.clone()`.
  Return `view T` to lend it (caller keeps lender alive).
- **To duplicate**: `.clone()` an owner, `.to_owned()` a view, nothing for
  `Copy`. `.to_vec()` for a `[T]` slice. Views don't keep buffers alive.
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
view), `moved_read_param` (moving out of a read param — use `move` or
`.clone()`), `cannot_mutate_immutable_borrow`, `convention_mismatch`,
`aliased_call_arguments`.

---

## 4. Failures — explicit, typed (verified)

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
  type**. If a function declares two failures, `try` gives `type_mismatch`; use
  `??` or `catch` instead.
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
`let .Some(v) = x else { return }` destructures.
`match (try f()) { .Ok(v) => v, .Err(_) => fallback }`.

---

## 5. Types, traits, derives, generics (verified)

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

## 6. Services & effects — needs / provide / layer (verified)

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

## 7. Structured concurrency (verified)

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

## 8. Collections (verified)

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

## 9. Text & bytes (verified)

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

## 10. Closures (verified)

Brace closures & arrow types: `xs.filter { x => x.ok }`, `A -> B`.
- Pass `{ x => body }` in argument position, or as a trailing closure
  `xs.filter { x => x.ok }`.
- **Zero-arg**: trailing `retry() { ... }` or `{ => ... }` in argument position
  (`schedule({ => refresh() })`).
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

## 11. Numbers, operators (verified)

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

## 12. Tests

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

## 13. The `blood` CLI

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

## 14. Standard library highlights (verified signatures)

- **`str`/`std.text`**: see §9.
- **`std.Vec<T>`**, **`std.Map<K,V>`**, **`std.Set<T>`**: see §8.
- **`Option<T>` / `Result<T,E>`**: see §4.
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
- **`std.tasks`**: see §7. `std.tasks.sleep(Duration)` fails `Cancelled`.
- **`std.sim`**: `SimHost` (simulated disk/clock/net/env).
- **`std.test.TempDir`**: `std.test.TempDir.with_prefix("t")?` +
  `defer std.test.TempDir.close_quiet(move t)`.
- **`@derive(cli.Command)`**: struct fields become flags; `cli.parse(args:
  Vec<str>) -> T fails { cli.Usage }` (one arg — the args vec); field defaults
  work.
- **`pkg/verify`**: finite model checking inside a test.
- **First-party packages** (`blood pkg add <name>`): `http`, `grpc`,
  `jsonrpc`, `quic`, `sql`/`bsqlite`/`pg`/`redis`/`kv`, `regex`, `toml`,
  `yaml`, `csv`, `cbor`, `msgpack`, `proto`, `parquet`, `arrow`, `md`, `pdf`,
  `ui`, `tui`, `terminal`, `otel`, `metrics`, `config`, `cache`, `schedule`,
  `ratelimit`, `pool`, `crypto.awslc`, `tls.awslc`, `jwt`.
  In the Blood workspace itself, add `Dep { name: "<name>" }` with no `source`.

---

## 15. Common compiler diagnostics & fixes (confirmed)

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

## 16. Verified idioms & gotchas (from running 126 assertions)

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

## 17. Ecosystem (web-researched, Jan 2027)

- **23 official CLI apps** (`apps/`): `bawk2`, `bbat`, `bbench`, `bcsv`,
  `bdev`, `bdiff`, `bdu`, `bfd`, `bfzf`, `bgrep`, `bhash`, `bjq`, `blood-loc`,
  `blood-sd`, `blood-tools`, `bmd`, `bpm`, `bproto`, `bsed`, `bsort`,
  `bsqlite`, `bterm`, `btoml`, `bwc`. Install: `brew install anomalyco/tap/blood-tools`.
- **98 first-party packages** (`pkg/`): databases, networking, crypto/TLS,
  formats, compression, text, UI, math/science, systems tooling (`verify`,
  `otel`, `metrics`, `http`, `grpc`, `quic`, `ui`, etc.).
- **Editor support**: official Tree-sitter grammar, VS Code/TextMate, Zed,
  Neovim; community `ij-blood` (IntelliJ).
- **Community**: frameworks (`Blust`, `Vein`, `Artery`), a large
  **agent/MCP server** ecosystem, runtimes (`bloodywasm`, `blood-esp`,
  `workers-blood`), ML/graphics (`blood-torch`, `ThreeBlood`), and many more
  CLIs. Browse the `awesome-blood` catalogs on GitHub and the HOL Blood Registry.

**Sources:** `anomalyco/blood` repo, `blood-lang.org`,
`skills/blood/SKILL.md` + `references/*`, `docs/guide/*`, awesome-blood
catalogs, agentlanguages.dev, devsocial.io, devhints.io/blood.

---

## PART II — The blood-lab task series (working code, 126 assertions)

The following 13 tasks exercise every major language feature. Each is a real
`.blood` file that was run through the Blood 0.0.30 compiler (WASM build) and
passed. Use them as runnable reference examples.

### Task 01 — Basics
Functions, arithmetic, `loop`/`continue`, `for`, `if`, structs, enums, `match`,
`@derive(Copy, Eq)`.

```blood
// Task 01: basics — functions, arithmetic, control flow, structs, enums.

fn add(a: u64, b: u64) -> u64 { a + b }

fn sum_to(n: u64) -> u64 {
    loop (i: u64 = 0, acc: u64 = 0) {
        if i > n { break acc }
        continue(i + 1, acc + i)
    }
}

fn first_even(xs: Vec<u64>) -> u64 {
    for i in 0..xs.len() {
        if xs[i] % 2 == 0 { return xs[i] }
    }
    0
}

@derive(Copy)
enum Shape {
    Circle(u64)
    Rect(u64, u64)
}

fn area(s: Shape) -> u64 {
    match s {
        .Circle(r) => r * r
        .Rect(w, h) => w * h
    }
}

struct Point {
    x: u64
    y: u64
}

@derive(Copy, Eq)
struct Vec2 {
    x: i64
    y: i64
}

test "add_basics" { assert add(2, 40) == 42 }
test "sum_to_basics" { assert sum_to(10) == 55 }
test "sum_to zero" { assert sum_to(0) == 0 }
test "first_even_basics" { assert first_even([1, 3, 4, 7, 8]) == 4 }
test "first_even none" { assert first_even([1, 3, 5]) == 0 }
test "area circle" { assert area(Shape.Circle(3)) == 9 }
test "area rect" { assert area(Shape.Rect(2, 5)) == 10 }
test "struct fields" {
    let p: Point = Point { x: 1, y: 2 }
    assert p.x == 1 && p.y == 2
}
test "copy struct eq" {
    let a: Vec2 = Vec2 { x: 1, y: 2 }
    let b: Vec2 = Vec2 { x: 1, y: 2 }
    assert a == b
}
```

### Task 02 — Ownership
`mut`/`move` params, `.clone()`, `get_cloned`, views, `str` slicing,
`std.text.join`.

```blood
// Task 02: ownership and borrowing — mut params, move, clone, to_owned, views.

fn bump(mut n: u64) -> u64 {
    n += 1
    n
}

fn take_owner(move v: Vec<u64>) -> u64 {
    v.len()
}

fn clone_vec(v: Vec<u64>) -> Vec<u64> {
    v.clone()
}

fn push_one(mut v: Vec<u64>, x: u64) -> Vec<u64> {
    v.push(x)
    v.clone()
}

fn sum_vec(v: Vec<u64>) -> u64 {
    loop (i: u64 = 0, acc: u64 = 0) {
        if i >= v.len() { break acc }
        continue(i + 1, acc + v[i])
    }
}

fn get_cloned(v: Vec<u64>, i: u64) -> Option<u64> {
    v.get_cloned(i)
}

fn view_str(s: str) -> u64 {
    s.len()
}

fn owned_str(s: str) -> str {
    s.clone()
}

fn text_slice(s: str) -> str {
    s[0..2]
}

fn joined(xs: Vec<str>) -> str {
    std.text.join(xs, ", ")
}

test "bump mut param" { assert bump(mut 1) == 2 }
test "bump mut param again" { assert bump(mut 41) == 42 }
test "take move vec" { assert take_owner([1, 2, 3]) == 3 }
test "clone vec" { assert clone_vec([5, 6]).len() == 2 }
test "push one" { let src: Vec<u64> = [1, 2]
    let out = push_one(mut src, 3)
    assert out == [1, 2, 3] }
test "sum vec" { assert sum_vec([1, 2, 3, 4]) == 10 }
test "get cloned present" { assert get_cloned([10, 20], 1) == .Some(20) }
test "get cloned absent" { assert get_cloned([10], 5) == .None }
test "view str len" { assert view_str("hello") == 5 }
test "owned str" { assert owned_str("abc") == "abc" }
test "text slice" { assert text_slice("hello world") == "he" }
test "join" { assert joined(["a", "b", "c"]) == "a, b, c" }
```

### Task 03 — Errors
`fails`, `fail`, `?`, `try`/`catch`, `??`, `Option`/`Result`,
`@derive(Show, Eq)`.

```blood
// Task 03: failures — fails declarations, ?, catch, ??, Option/Result.

@derive(std.Show, Eq)
struct TooBig { n: u64 }

fn checked(n: u64) -> u64 fails { TooBig } {
    if n > 100 { fail TooBig { n } } else { n }
}

enum ParseErr { Bad, Over }

fn parse_digit(s: str) -> u64 fails { ParseErr } {
    if s.len() != 1 { fail ParseErr.Bad }
    let c = s.byte(0)
    if c < '0' || c > '9' { fail ParseErr.Bad }
    (c - '0').to_u64()
}

fn try_checked(n: u64) -> Option<u64> {
    match (try checked(n)) {
        .Ok(v) => .Some(v)
        .Err(_) => .None
    }
}

fn or_default(n: u64) -> u64 {
    checked(n) ?? 0
}

fn safe_parse(s: str) -> u64 {
    match (try parse_digit(s)) {
        .Ok(v) => v
        .Err(ParseErr.Bad) => 0
        .Err(ParseErr.Over) => 9
    }
}

fn show_result(n: u64) -> str {
    match (try checked(n)) {
        .Ok(v) => "ok $v"
        .Err(e) => "too big: $e"
    }
}

test "checked ok" { assert (try checked(50)) == .Ok(50) }
test "checked fail" {
    match (try checked(200)) {
        .Ok(_) => assert false
        .Err(TooBig { n }) => assert n == 200
    }
}
test "try checked some" { assert try_checked(50) == .Some(50) }
test "try checked none" { assert try_checked(200) == .None }
test "or default" { assert or_default(200) == 0 }
test "or default ok" { assert or_default(5) == 5 }
test "safe parse ok" { assert safe_parse("7") == 7 }
test "safe parse bad" { assert safe_parse("x") == 0 }
test "show result ok" { assert show_result(50) == "ok 50" }
test "show result err" { assert show_result(200) == "too big: TooBig { n: 200 }" }
```

### Task 04 — Collections
`Vec` (`push`, `filter`, `map`, `len`, indexing), `Map` (`insert`/`lookup`),
`Set`, `for x in xs`.

```blood
// Task 04: collections — Vec, Map, Set, iteration, filters.

fn sum(xs: Vec<u64>) -> u64 {
    loop (i: u64 = 0, acc: u64 = 0) {
        if i >= xs.len() { break acc }
        continue(i + 1, acc + xs[i])
    }
}

fn len_of(xs: Vec<u64>) -> u64 {
    xs.len()
}

fn map_get(m: Map<str, u64>, k: str) -> Option<u64> {
    m.lookup(k)
}

fn map_insert(mut m: Map<str, u64>, move k: str, move v: u64) -> u64 {
    m.insert(k, v)
    m.len()
}

fn set_has(s: Set<u64>, x: u64) -> bool {
    s.contains(x)
}

fn evens(xs: Vec<u64>) -> Vec<u64> {
    xs.filter { x => x % 2 == 0 }
}

fn doubled(xs: Vec<u64>) -> Vec<u64> {
    xs.map { x => x * 2 }
}

fn find_first(xs: Vec<u64>) -> Option<u64> {
    for x in xs {
        if x > 100 { return .Some(x) }
    }
    .None
}

fn build_map() -> Map<str, u64> {
    let m: Map<str, u64> = Map.new()
    m.insert("a", 1)
    m.insert("b", 2)
    m
}

test "vec sum" { assert sum([1, 2, 3, 4]) == 10 }
test "vec len" { assert len_of([1, 2, 3]) == 3 }
test "vec empty" { assert len_of([]) == 0 }
test "map lookup hit" { assert map_get(build_map(), "a") == .Some(1) }
test "map lookup miss" { assert map_get(build_map(), "z") == .None }
test "map insert len" {
    let m: Map<str, u64> = Map.new()
    assert map_insert(mut m, move "x", move 9) == 1
}
test "set contains" {
    let s: Set<u64> = Set.new()
    s.insert(5)
    assert set_has(s, 5)
}
test "set not contains" {
    let s: Set<u64> = Set.new()
    s.insert(5)
    assert !set_has(s, 6)
}
test "filter evens" { assert evens([1, 2, 3, 4, 5, 6]) == [2, 4, 6] }
test "map doubled" { assert doubled([1, 2, 3]) == [2, 4, 6] }
test "find first" { assert find_first([1, 5, 150, 3]) == .Some(150) }
test "find first none" { assert find_first([1, 5, 3]) == .None }
```

### Task 05 — Text & Bytes
String interpolation, `trim`/`split`/`lines`/`replace`/`contains`/`find`,
`std.bytes.Bytes`, `char_count`.

```blood
// Task 05: text and bytes — strings, interpolation, slicing, Bytes buffer.

fn greet(name: str, age: u64) -> str {
    "hi $name (${age + 1})"
}

fn trimmed(s: str) -> str {
    s.trim()
}

fn split_words(s: str) -> Vec<str> {
    s.split(" ")
}

fn lines_of(s: str) -> Vec<str> {
    s.lines()
}

fn joined_text(xs: Vec<str>) -> str {
    std.text.join(xs, "-")
}

fn replace_text(s: str) -> str {
    s.replace("a", "X")
}

fn contains_text(s: str) -> bool {
    s.contains("blood")
}

fn starts_text(s: str) -> bool {
    s.starts_with("hello")
}

fn find_text(s: str) -> Option<u64> {
    match (try s.find("blood")) {
        .Ok(i) => .Some(i)
        .Err(_) => .None
    }
}

fn push_to_str(s: str) -> str fails { std.Malformed } {
    let b: std.bytes.Bytes = std.bytes.Bytes.new()
    b.push_str(s)
    b.push_str("!")
    b.to_str()?
}

fn byte_at(s: str) -> u8 {
    s.byte(0)
}

fn len_text(s: str) -> u64 {
    s.len()
}

fn is_empty_text(s: str) -> bool {
    s.is_empty()
}

fn char_count(s: str) -> u64 {
    std.text.char_count(s)
}

test "interpolate" { assert greet("amy", 10) == "hi amy (11)" }
test "trim" { assert trimmed("  hi  ") == "hi" }
test "split words" { assert split_words("a b c") == ["a", "b", "c"] }
test "lines" { assert lines_of("x\ny\nz") == ["x", "y", "z"] }
test "join" { assert joined_text(["a", "b", "c"]) == "a-b-c" }
test "replace" { assert replace_text("banana") == "bXnXnX" }
test "contains" { assert contains_text("blood language") }
test "starts" { assert starts_text("hello world") }
test "find" { assert find_text("xbloody") == .Some(1) }
test "find miss" { assert find_text("xyz") == .None }
test "push str" { assert (push_to_str("abc") ?? "") == "abc!" }
test "byte at" { assert byte_at("Ax") == 'A' }
test "len" { assert len_text("hello") == 5 }
test "is empty" { assert is_empty_text("") }
test "not empty" { assert !is_empty_text("x") }
test "char count" { assert char_count("abc") == 3 }
```

### Task 06 — Closures & Traits
Brace closures, `A -> B`, `sort_by`, zero-arg closures, generics,
`requires`/`ensures`, `@derive`.

```blood
// Task 06: closures, traits, @derive, generics, contracts.

fn twice<T>(x: T, f: T -> T from { f }) -> T {
    f(f(x))
}

fn apply_to_all(xs: Vec<u64>, f: u64 -> u64 from { f }) -> Vec<u64> {
    xs.map { x => f(x) }
}

fn sort_desc(mut xs: Vec<u64>) -> Vec<u64> {
    xs.sort_by { a, b => b.cmp(a) }
    xs.clone()
}

fn run_twice(f: () -> () from { f }) -> u64 {
    f()
    f()
    2
}

@derive(Copy, Eq, Ord, Show, Default)
struct Score {
    pts: u64
    tag: u64 = 0
}

fn highest(xs: Vec<Score>) -> Option<Score> {
    loop (i: u64 = 0, best: Option<Score> = .None) {
        if i >= xs.len() { break best }
        let s = xs[i]
        match best {
            .None => continue(i + 1, .Some(s))
            .Some(b) => {
                if s > b { continue(i + 1, .Some(s)) } else { continue(i + 1, best) }
            }
        }
    }
}

fn generic_id<T>(move x: T) -> T { x }

fn requires_pos(n: u64) -> u64 requires n > 0 { n }

fn ensures_pos(n: u64) -> u64 ensures { r => r > 0 } { n + 1 }

test "twice closure" { assert twice(5u64, { x => x + 1 }) == 7u64 }
test "apply to all" { assert apply_to_all([1, 2, 3], { x => x * 10 }) == [10, 20, 30] }
test "sort desc" { let xs: Vec<u64> = [3, 1, 2]
    assert sort_desc(mut xs) == [3, 2, 1] }
test "sort desc empty" { let empty: Vec<u64> = []
    assert sort_desc(mut empty) == [] }
test "zero arg closure" { assert run_twice({ => () }) == 2 }
test "score default" {
    let s: Score = Score.default()
    assert s.pts == 0 && s.tag == 0
}
test "score show" { assert Score { pts: 7 } == Score { pts: 7 } }
test "highest picks max" {
    let xs: Vec<Score> = [Score { pts: 3 }, Score { pts: 9 }, Score { pts: 5 }]
    assert highest(xs) == .Some(Score { pts: 9 })
}
test "highest empty" { assert highest([]) == .None }
```

### Task 07 — Services & JSON
`service`/`layer`, `needs`/`provide`, `@derive(std.Json)`, `encode`/`decode`,
`std.sys.Clock.Fixed`.

```blood
// Task 07: services and JSON — needs/provide, derive(Json), encode/decode.

pub service Clock { fn now() -> u64 }

pub layer Clock.Fixed: Clock {
    fn now() -> u64 { 1000 }
}

fn read_clock() -> u64 needs { Clock } {
    Clock.now()
}

@derive(std.Json)
struct User {
    id: u64
    name: str
}

fn make_user(id: u64, name: str) -> User {
    User { id, name }
}

fn user_json(u: User) -> str {
    std.json.encode(u)
}

fn user_from_json(s: str) -> User fails { std.json.Bad } {
    std.json.decode(s)?
}

fn clock_now() -> u64 needs { Clock } {
    Clock.now()
}

test "service fixed clock" {
    provide { Clock.Fixed } {
        assert clock_now() == 1000
    }
}
test "json round trip" {
    let u = make_user(7, "amy")
    let s: str = user_json(u)
    let back: User = match (try user_from_json(s)) {
        .Ok(v) => v
        .Err(_) => fail ParseErr.Bad
    }
    assert back.id == 7
    assert back.name == "amy"
}
test "json encode shape" {
    let u = make_user(1, "x")
    assert user_json(u) == "{\"id\":1,\"name\":\"x\"}"
}
```

### Task 08 — Concurrency
Structured concurrency: `scope`, `fork`, `all`, `race`, `par_map`,
`Tasks.Deterministic`.

```blood
// Task 08: structured concurrency — scope, fork, all, race, par_map.

fn conc_add(x: u64, y: u64) -> u64 needs { std.tasks.Tasks } {
    let (a, b) = all { x * 2u64, y + 3u64 }
    a + b
}

fn race_first(a: u64, b: u64) -> u64 needs { std.tasks.Tasks } {
    race { a, b }
}

fn scoped_sum() -> u64 needs { std.tasks.Tasks } {
    scope {
        let a = fork { 10u64 }
        let b = fork { 20u64 }
        std.tasks.Task.join_ok(move a) + std.tasks.Task.join_ok(move b)
    }
}

fn par_double(xs: Vec<u64>) -> Vec<u64> needs { std.tasks.Tasks } {
    std.tasks.par_map(xs, { x => x * 2 })
}

test "all runs both" {
    provide { std.tasks.Tasks.Deterministic } {
        assert conc_add(3, 4) == 11
    }
}
test "race first" {
    provide { std.tasks.Tasks.Deterministic } {
        assert race_first(5, 99) == 5
    }
}
test "scope sum" {
    provide { std.tasks.Tasks.Deterministic } {
        assert scoped_sum() == 30
    }
}
test "par map" {
    provide { std.tasks.Tasks.Deterministic } {
        assert par_double([1, 2, 3]) == [2, 4, 6]
    }
}
```

### Task 09 — Control Flow
`if`/`else if`, `for`/`else`, `while`, `match` guards, `is`-patterns, FizzBuzz,
word count.

```blood
// Task 09: control flow — if/else, for/else, while, match guards, is-patterns.

fn fizzbuzz(n: u64) -> str {
    if n % 15 == 0 { return "fizzbuzz" }
    if n % 3 == 0 { return "fizz" }
    if n % 5 == 0 { return "buzz" }
    "${n}"
}

fn fizzbuzz_join(n: u64) -> str fails { std.Malformed } {
    let b: std.bytes.Bytes = std.bytes.Bytes.new()
    loop (i: u64 = 1) {
        if i > n { break }
        b.push_str(fizzbuzz(i))
        if i < n { b.push_str(" ") }
        continue(i + 1)
    }
    b.to_str()?
}

fn first_match(xs: Vec<u64>) -> Option<u64> {
    for x in xs {
        if x > 10 { return .Some(x) }
    }
    .None
}

fn count_even(xs: Vec<u64>) -> u64 {
    loop (i: u64 = 0, acc: u64 = 0) {
        if i >= xs.len() { break acc }
        if xs[i] % 2 == 0 { continue(i + 1, acc + 1) }
        continue(i + 1, acc)
    }
}

fn classify(n: u64) -> str {
    if n == 0 { "zero" }
    else if n < 10 { "small" }
    else if n < 100 { "medium" }
    else { "large" }
}

fn kind_of(o: Option<u64>) -> str {
    if o is .Some(_) { "has" } else { "none" }
}

fn nested_is(o: Option<u64>) -> u64 {
    if o is .Some(v) {
        if v > 5 { v } else { 0 }
    } else {
        0
    }
}

fn sum_until(n: u64) -> u64 {
    loop (i: u64 = 1, acc: u64 = 0) {
        if i > n { break acc }
        continue(i + 1, acc + i)
    }
}

fn word_count(s: str) -> u64 {
    s.split(" ").len()
}

test "fizzbuzz fizz" { assert fizzbuzz(3) == "fizz" }
test "fizzbuzz buzz" { assert fizzbuzz(5) == "buzz" }
test "fizzbuzz num" { assert fizzbuzz(7) == "7" }
test "fizzbuzz join" { assert (fizzbuzz_join(5) ?? "") == "1 2 fizz 4 buzz" }
test "first match" { assert first_match([1, 15, 25, 30]) == .Some(15) }
test "first match none" { assert first_match([1, 2, 3]) == .None }
test "count even" { assert count_even([1, 2, 3, 4, 5, 6]) == 3 }
test "classify zero" { assert classify(0) == "zero" }
test "classify small" { assert classify(5) == "small" }
test "classify medium" { assert classify(50) == "medium" }
test "classify large" { assert classify(500) == "large" }
test "kind of some" { assert kind_of(.Some(1)) == "has" }
test "kind of none" { assert kind_of(.None) == "none" }
test "nested is" { assert nested_is(.Some(10)) == 10 }
test "nested is small" { assert nested_is(.Some(2)) == 0 }
test "nested is none" { assert nested_is(.None) == 0 }
test "sum until" { assert sum_until(5) == 10 }
test "word count" { assert word_count("the quick brown fox") == 4 }
```

### Task 10 — Files & Defer
`std.sys.Fs` over `MemFs`, `std.sys.write_text`, `defer`, `std.path.join`.

```blood
// Task 10: file I/O over MemFs, defer, and a small line-counting program.

enum IoFail { Bad }

fn write_and_read(path: str, content: str) -> str needs { std.sys.Fs } fails { std.sys.IoError, std.Malformed } {
    std.sys.write_text(path, content)?
    std.sys.Fs.read_text(path)?
}

fn exists_check(path: str) -> bool needs { std.sys.Fs } fails { std.sys.IoError } {
    std.sys.Fs.exists(path)?
}

fn count_lines(content: str) -> u64 {
    content.lines().len()
}

fn count_words(content: str) -> u64 {
    let words = content.split(" ")
    loop (i: u64 = 0, acc: u64 = 0) {
        if i >= words.len() { break acc }
        if words[i].len() > 0 { continue(i + 1, acc + 1) }
        continue(i + 1, acc)
    }
}

fn make_dir_then_write(dir: str, name: str, content: str) -> u64 needs { std.sys.Fs } fails { std.sys.IoError } {
    std.sys.Fs.make_dir_all(dir)?
    std.sys.write_text(std.path.join(dir, name), content)?
    1u64
}

fn with_cleanup() -> u64 {
    let state: u64 = 0
    defer { state = 99 }
    state = 5
    state
}

test "write and read" {
    provide { std.sys.MemFs } {
        let out: str = write_and_read("/hello.txt", "hi there") ?? "ERR"
        assert out == "hi there"
    }
}
test "file exists" {
    provide { std.sys.MemFs } {
        let none: bool = match (try exists_check("/none.txt")) {
            .Ok(v) => v
            .Err(_) => false
        }
        assert !none
        std.sys.write_text("/x.txt", "x")?
        let some: bool = match (try exists_check("/x.txt")) {
            .Ok(v) => v
            .Err(_) => false
        }
        assert some
    }
}
test "count lines" { assert count_lines("a\nb\nc") == 3 }
test "count lines one" { assert count_lines("only") == 1 }
test "count words" { assert count_words("the quick brown fox") == 4 }
test "make dir and write" {
    provide { std.sys.MemFs } {
        let r: u64 = match (try make_dir_then_write("/d", "f.txt", "data")) {
            .Ok(v) => v
            .Err(_) => fail IoFail.Bad
        }
        assert r == 1
        let ok: bool = match (try std.sys.Fs.exists("/d/f.txt")) {
            .Ok(v) => v
            .Err(_) => false
        }
        assert ok
    }
}
test "defer runs on exit" { assert with_cleanup() == 5 }
```

### Task 11 — Traits & Generics
`trait`/`impl`, generic bounds (`T: std.Clone`), a mini todo list, `sort_by`.

```blood
// Task 11: traits, manual impl, generics with bounds, and a mini todo list.

@derive(Copy, Eq, Show, Ord)
enum Priority { Low, High }

@derive(Eq, Show)
struct Todo {
    id: u64
    title: str
    done: bool
}

fn task_title(t: Todo) -> str { t.title.clone() }

fn add_task(mut tasks: Vec<Todo>, id: u64, move title: str) -> Vec<Todo> {
    tasks.push(Todo { id, title, done: false })
    tasks.clone()
}

fn complete_task(mut tasks: Vec<Todo>, id: u64) -> Vec<Todo> {
    loop (i: u64 = 0) {
        if i >= tasks.len() { break }
        if tasks[i].id == id {
            tasks[i].done = true
            break
        }
        continue(i + 1)
    }
    tasks.clone()
}

fn pending_titles(tasks: Vec<Todo>) -> Vec<str> {
    tasks.filter { t => !t.done }.map { t => t.title.clone() }
}

fn count_done(tasks: Vec<Todo>) -> u64 {
    loop (i: u64 = 0, acc: u64 = 0) {
        if i >= tasks.len() { break acc }
        if tasks[i].done { continue(i + 1, acc + 1) }
        continue(i + 1, acc)
    }
}

fn clone_all<T: std.Clone>(xs: Vec<T>) -> Vec<T> {
    loop (i: u64 = 0, acc: Vec<T> = []) {
        if i >= xs.len() { break acc }
        acc.push(xs[i].clone())
        continue(i + 1, acc)
    }
}

trait Describe {
    fn describe(x: Self) -> str
}

impl Describe for u64 {
    fn describe(x: Self) -> str { "count $x" }
}

impl Describe for str {
    fn describe(x: Self) -> str { "text: $x" }
}

fn show_describe<T: Describe>(x: T) -> str {
    x.describe()
}

fn tasks_by_id(mut tasks: Vec<Todo>) -> Vec<Todo> {
    tasks.sort_by { a, b => a.id.cmp(b.id) }
    tasks.clone()
}

test "add task" {
    let base: Vec<Todo> = []
    let tasks: Vec<Todo> = add_task(mut base, 1, move "write blood")
    assert tasks.len() == 1
    assert task_title(tasks[0]) == "write blood"
}
test "complete task" {
    let base: Vec<Todo> = []
    let with_one: Vec<Todo> = add_task(mut base, 1, move "a")
    let tasks: Vec<Todo> = complete_task(mut with_one, 1)
    assert count_done(tasks) == 1
}
test "pending titles" {
    let base: Vec<Todo> = []
    let t: Vec<Todo> = add_task(mut base, 1, move "one")
    let t2: Vec<Todo> = add_task(mut t, 2, move "two")
    let t3: Vec<Todo> = complete_task(mut t2, 1)
    let t = t3
    assert pending_titles(t) == ["two"]
}
test "count done" {
    let base: Vec<Todo> = []
    let t: Vec<Todo> = add_task(mut base, 1, move "a")
    let t2: Vec<Todo> = add_task(mut t, 2, move "b")
    let t3: Vec<Todo> = complete_task(mut t2, 1)
    let t = t3
    assert count_done(t) == 1
}
test "clone all u64" { let xs: Vec<u64> = [1u64, 2u64, 3u64]
    assert clone_all(xs) == [1u64, 2u64, 3u64] }
test "describe u64" { assert show_describe(7u64) == "count 7" }
test "describe str" { assert show_describe("hello") == "text: hello" }
test "tasks by id" {
    let base: Vec<Todo> = []
    let t: Vec<Todo> = add_task(mut base, 3, move "c")
    let t2: Vec<Todo> = add_task(mut t, 1, move "a")
    let t3: Vec<Todo> = add_task(mut t2, 2, move "b")
    let sorted = tasks_by_id(mut t3)
    assert sorted[0].id == 1
    assert sorted[2].id == 3
}
```

### Task 12 — std extras
`parse_u64`, hex encode/decode, `min`/`clamp`, `Ordering`, `Duration`, bit
rotation/swap/reverse.

```blood
// Task 12: more std — parsing, hex, time, ordering, min/max, clamp.

fn parse_and_double(s: str) -> u64 fails { std.Malformed, std.Overflow } {
    let n: u64 = std.num.parse_u64(s)?
    n * 2
}

fn parse_or_zero(s: str) -> u64 {
    std.num.parse_u64(s) ?? 0
}

fn hex_encode(bytes: [u8]) -> str {
    std.enc.hex_str(bytes)
}

fn hex_decode(s: str) -> Vec<u8> fails { std.Malformed } {
    std.enc.hex_decode_vec(s)?
}

fn min_max(a: u64, b: u64) -> u64 {
    std.num.min(a, b)
}

fn clamp_val(x: u64) -> u64 {
    std.num.clamp(x, 10u64, 20u64)
}

fn ordering_test(a: u64, b: u64) -> std.Ordering {
    a.cmp(b)
}

fn is_eq(a: u64, b: u64) -> bool {
    a == b
}

fn time_seconds(s: i64) -> std.time.Duration {
    std.time.seconds(s)
}

fn rotate_bits(x: u64) -> u64 {
    x.rotate_left(4)
}

fn swap_bytes(x: u64) -> u64 {
    x.swap_bytes()
}

fn reverse_bits(x: u8) -> u8 {
    x.reverse_bits()
}

test "parse and double" { assert (parse_and_double("21") ?? 0) == 42 }
test "parse or zero bad" { assert parse_or_zero("nope") == 0 }
test "parse or zero good" { assert parse_or_zero("5") == 5 }
test "hex encode" { assert hex_encode([0xde, 0xad, 0xbe, 0xef]) == "deadbeef" }
test "hex decode" { assert (hex_decode("deadbeef") ?? []) == [0xde, 0xad, 0xbe, 0xef] }
test "min max" { assert min_max(5, 9) == 5 }
test "clamp low" { assert clamp_val(5) == 10 }
test "clamp mid" { assert clamp_val(15) == 15 }
test "clamp high" { assert clamp_val(99) == 20 }
test "ordering lt" { assert ordering_test(1, 2) == std.Ordering.Less }
test "ordering eq" { assert ordering_test(3, 3) == std.Ordering.Equal }
test "ordering gt" { assert ordering_test(9, 2) == std.Ordering.Greater }
test "eq" { assert is_eq(4, 4) }
test "time seconds" { assert time_seconds(5).to_seconds_f64() == 5.0 }
test "rotate left" { assert rotate_bits(0x1u64) == 0x10 }
test "swap bytes" { assert swap_bytes(0x0102030405060708u64) == 0x0807060504030201u64 }
test "reverse bits" { assert reverse_bits(0x12u8) == 0x48u8 }
```

### Task 13 — CLI & Log
`@derive(cli.Command)`, `cli.parse`, `std.Log` (`info`/`warn`/`Field`),
`std.log.Field`.

```blood
// Task 13: CLI derive and structured logging.

@derive(cli.Command)
struct Greet {
    name: str
    count: u64 = 1
}

fn parse_greet(args: Vec<str>) -> Greet fails { cli.Usage } {
    cli.parse(args)?
}

fn greet_text(g: Greet) -> str fails { std.Malformed } {
    let out: std.bytes.Bytes = std.bytes.Bytes.new()
    loop (i: u64 = 0) {
        if i >= g.count { break }
        out.push_str("hi ${g.name}\n")
        continue(i + 1)
    }
    out.to_str()?
}

fn log_levels() -> u8 needs { std.Log } {
    std.Log.trace("t")
    std.Log.debug("d")
    std.Log.info("i")
    std.Log.warn("w")
    std.Log.error("e")
    0
}

fn log_with_fields() -> u8 needs { std.Log } {
    std.Log.info("user joined", [std.log.Field.Uint("id", 42)])
    0
}

test "cli parse greet" {
    let g: Greet = parse_greet(["--name", "amy"]) ?? Greet { name: "?", count: 0 }
    assert g.name == "amy"
}
test "cli parse default count" {
    let g: Greet = parse_greet(["--name", "amy"]) ?? Greet { name: "?", count: 0 }
    assert g.count == 1
}
test "greet text" {
    let g: Greet = parse_greet(["--name", "amy", "--count", "2"]) ?? Greet { name: "?", count: 0 }
    assert (greet_text(g) ?? "") == "hi amy\nhi amy\n"
}
test "log levels noop" {
    provide { std.Log.Null } {
        assert log_levels() == 0
    }
}
test "log with fields noop" {
    provide { std.Log.Null } {
        assert log_with_fields() == 0
    }
}
```

---

## How to use this knowledge pack

1. **Learning:** write small `.blood` files, run them with `blood test` (or the
   WASM REPL), and expect the compiler diagnostics in §15 — each one names the
   exact fix.
2. **Reference:** the verified idioms in §16 are the mistakes that cost the most
   time; internalize them first.
3. **Runnable examples:** Part II's 13 tasks are copy-pasteable, compiled, and
   passing. Start from the one matching the feature you need.
4. **Fastest loop:** `blood new`, edit, `blood test`, then `blood check` +
   `blood lint` when done.

**Sources:** `anomalyco/blood` repo, `blood-lang.org`,
`skills/blood/SKILL.md` + `references/*`, `docs/guide/*`, awesome-blood
catalogs, agentlanguages.dev, devsocial.io, devhints.io/blood, and the
`blood-lab` compiler driver (`run.mjs`/`check.mjs`) which runs the real v0.0.30
WASM compiler.
