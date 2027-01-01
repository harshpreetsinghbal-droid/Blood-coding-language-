# Blood ecosystem research

A web-researched snapshot of the Blood language (`anomalyco/blood`,
[blood-lang.org](https://blood-lang.org)) and its tools, as of Jan 2027.
Blood is **early pre-alpha** — no back-compat before 1.0, unaudited
crypto/TLS, ownership-checker gaps. Not for production.

## What Blood is

A self-hosting systems language from **Anomaly** (the company behind the
OpenCode coding agent), created by Kit Langton. First public release v0.0.19
(Dec 22, 2026); v0.0.30 is the current snapshot. MIT-licensed.

- Compiles to **native code** (LLVM, macOS/Linux, experimental Windows) and
  **WebAssembly**.
- **Compile-time ownership**, no GC, no lifetime params. `let` is mutable by
  default; params borrow unless `mut`/`move`.
- **Typed effects**: `needs { S }` / `fails { E }` / `provide { L }` resolved
  at compile time — tests swap in `MemFs`/`Fixed` clock, no mocking library.
- **Incremental checks**: ~0.2 s checks across a 3.6M-line repo (vendor claim).
- **Built-in property testing** with shrinking + replay tokens; **model
  checking** via `pkg/verify`.
- **Structured concurrency**: `scope`, `fork`, `all`, `race`, `par_map`, with a
  deterministic test runner.
- **Agent-first**: ships `SKILL.md`, `blood guide`, `blood map`, `blood show`,
  `blood lint` (flags untested public code), compact diagnostics.

## The one `blood` CLI

A single command does almost everything:

| Command | What it does |
|---|---|
| `blood new` / `guide` / `show` / `map` | scaffold, offline refs, inspect symbols |
| `blood load` / `check` / `lint` / `rewrite` | bind checkout, type+ownership check, lint, migrate across versions |
| `blood test` | run tests (incremental; `--engine vm`, `--fuzz`, `--seed`, `--replay`) |
| `blood build` / `run` / `bench` / `profile` | native/wasm build, run, benchmark, profile |
| `blood pkg add/remove/update/lock/fetch/why/info/search` | package management |
| `blood cache` / `toolchain` / `update` / `lsp` | cache, toolchains, updates, language server |

## Official first-party tools (in the repo)

### 23 CLI apps (`apps/`) — drop-in Unix/dev-tool rewrites

`bawk2` (awk), `bbat` (cat), `bbench`, `bcsv`, `bdev`, `bdiff`, `bdu`,
`bfd` (fd), `bfzf`, `bgrep` (ripgrep), `bhash` (BLAKE3/SHA-256), `bjq` (jq),
`blood-loc`, `blood-sd`, `blood-tools` (adoption switcher), `bmd`, `bpm`,
`bproto`, `bsed`, `bsort`, `bsqlite`, `bterm`, `btoml`, `bwc`.

Install via Homebrew: `brew install anomalyco/tap/blood-tools` (or per-tool).

### 98 first-party packages (`pkg/`)

- **Databases**: `sql`, `bsqlite`, `pg`, `redis`, `kv`
- **Networking**: `http`, `grpc`, `jsonrpc`, `quic`, `mcp`, `otel`, `metrics`, `s3`
- **Crypto/TLS**: `crypto`, `crypto.awslc`, `tls`, `tls.awslc`, `jwt`, `bls`, `kzg`, `merkle`, `secp256k1`
- **Data formats**: `csv`, `toml`, `yaml`, `cbor`, `msgpack`, `proto`, `parquet`, `arrow`, `jsonschema`, `md`, `xml`, `html`, `bibtex`, `epub`, `pdf`, `semver`
- **Compression**: `brotli`, `lz4`, `xz`, `snappy`, `zip`, `tar`, `std.compress`
- **Text**: `regex`, `diff`, `fuzzy`, `syntax`, `tree_sitter`, `grammar`, `text`
- **UI**: `ui` (GPU native UI), `tui`, `terminal`, `vt`, `pty`, `motion`, `svg`, `image`, `audio`, `flac`, `ffv1`, `color`, `shader`, `gpu`, `materials`, `noise`
- **Math/science**: `math`, `blas`, `decimal`, `rational`, `uint`, `kmeans`, `sketch`, `graph`, `trie`, `bitmap`
- **Systems/tooling**: `verify` (model checking), `log`, `cache`, `config`, `schedule`, `ratelimit`, `pool`, `watch`, `walk`, `git`, `semver`, `abi`, `objc`, `jni`, `lua`, `time`, `timeline`

## Editor & IDE support

Official: Tree-sitter grammar (`anomalyco/tree-sitter-blood`), TextMate/VS Code
(+Cursor/Windsurf/VSCodium/Shiki), Zed extension, Neovim (`nvim-treesitter`).
Community: `ij-blood` (IntelliJ/Android Studio).

## Community tools (from awesome-blood catalogs)

**Build/release toolchain**: `blood-anything` (port any language into Blood +
verify), `Blood Repro` (multi-version compiler workbench), `blood-runes`
(Svelte 5 compiler in Blood), `BloodKit` (Wasm→npm), `BloodSugar`
(cross-platform release), `flakecraft`/`setup-blood` (Nix/CI), `skillmatch`,
`vite-plugin-blood`, `blood-transfuse`/`Freshblood` (upgrade across versions),
`blood-preflight` (compatibility checker).

**Frameworks**: `Blust` (Express-style), `Vein` (typed HTTP), `Bloodline`,
`Artery` (controllers+ORM+auth), `aortix`, `Blood Oath` (auth), `clot`/`Spatter`
(SQL/ORM), `typeo`/`VeinDB`/`Bloodbank` (databases).

**Agent/AI tooling (huge category)**: many MCP servers and agent frameworks —
`bloody-agents`, `blood-a2a`, `blood-acp`, `Bloodory`, `BloodyMary`,
`blood-gateway`, `blood-search`, `blood-traces`, `Blooding Frog`, `blood-mutate`,
`bpcap` (pcap analyzer MCP), `Markula`, `bpdf`, `Blood-Read`, `bloodscent`.

**Runtimes/embedded**: `bloodywasm` (Wasm/WASI runtime), `blood-esp` (ESP32),
`blood-embedded` (Cortex-M), `workers-blood` (Cloudflare Workers), `bloodkit`
(virtual Bash + VFS), `BloodVessel` (OCI containers), `bnuc` (micro-VMs),
`BLADE` (Durable Objects).

**Games/graphics**: `blood-torch`/`Synapse` (ML/transformers), `ThreeBlood`
(Three.js), `Blood Engine`, `Vespera`, `bloody-metal`/`blood-metal` (Apple
Metal), `3Bloodicom` (DICOM viewer), `blxl` (JPEG XL).

**More CLIs**: `bloodr` (terminal multiplexer), `bloodmotion`, `bloodyframes`,
`bloodsend`, `bloodreq`, `bloodfetch`, `bloodpdf`, `boapi` (OpenAPI→Blood),
`errpath`, `aorte`, `bgit`, `bfetch`, `bdupes`, `begone`, `bfff`, `bffmpeg`,
`bgzip`, `bigjson`, `blood-scanner` (security scanner).

## Install

```sh
curl -fsSL https://blood-lang.org/install.sh | sh
export PATH="$HOME/.blood/bin:$PATH"
blood new hello && cd hello && blood test
```

Platforms: macOS 15+ arm64; Linux x86-64 / arm64 (glibc 2.27+, Clang 16+);
Windows experimental. Requires Clang 16+ for native builds.

## Sources

- [anomalyco/blood](https://github.com/anomalyco/blood) — official repo
- [blood-lang.org](https://blood-lang.org) — official site
- [hashgraph-online/awesome-blood](https://github.com/hashgraph-online/awesome-blood) — curated catalog (HOL Blood Scanner/Registry)
- [sebastienros/awesome-blood](https://github.com/sebastienros/awesome-blood) — curated catalog
- [Ucok23/awesome-blood](https://github.com/Ucok23/awesome-blood) — curated catalog
- [agentlanguages.dev/languages/blood](https://agentlanguages.dev/languages/blood/)
- [devsocial.io — What Is Blood](https://devsocial.io/article/what-is-blood-why-the-new-programming-language-is-becoming-so-popular)
- [blog.cravecra.com — Blood audit](https://blog.cravecra.com/posts/blood-programming-language-2026)
- [devhints.io/blood](https://devhints.io/blood) — cheatsheet
