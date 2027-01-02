# Implementation Plan: Blood MCP servers for Blender & Godot

Goal: two **separate** Blood MCP servers (`blender-mcp`, `godot-mcp`) that let
**Claude, Antigravity, and Gemini CLI** fully drive every tool of Blender and
Godot. Both are **stdio** servers (the common denominator for all three agents).

Status: research complete. This document is the plan + resource map to build
and improve on pre-built Blood MCP infrastructure.

---

## 1. Why this is feasible

- **Blood has a first-party MCP stack** (`pkg/mcp`, `pkg/mcp/stdio`,
  `pkg/mcp/http`, `pkg/mcp/process`). The core is **sans-I/O**: `mcp.Session`
  answers protocol requests and yields typed `mcp.Event` values; you build a
  `mcp.Catalog` of tools and drive it with `mcp.stdio.Runner`. No protocol
  code to write.
- **All three agents speak stdio MCP**: they launch the server binary as a
  child process and speak JSON-RPC over stdin/stdout. Blood's
  `mcp.stdio.Runner` produces exactly this. Same binary works for Claude,
  Antigravity, and Gemini CLI — only the config snippet differs.
- **Both engines are headless-drivable**:
  - **Blender**: `blender --background --python script.py` runs `bpy` with no
    GUI, deterministic, JSON out. This is the reliable agent boundary.
  - **Godot**: `godot --headless --path . ...` runs scenes/scripts/imports/
    exports with no window; `.tscn`/`.tres`/`project.godot` are human-readable
    text the agent can edit directly. Godot has no editor REST API, so the
    CLI + file editing is the canonical path.

---

## 2. Architecture (both servers)

```
 AI agent (Claude/Antigravity/Gemini CLI)
        │  stdio: JSON-RPC 2.0 (newline-delimited)
        ▼
 ┌─────────────────────────────────────────────┐
 │ Blood MCP server (binary)                    │
 │  mcp.stdio.Runner → mcp.Session → Catalog    │
 │  each tool handler:                          │
 │    decode args (typed struct, deny_unknown)  │
 │    spawn engine via std.sys.Process          │
 │    capture stdout/exit → structured result   │
 │    session.reply_tool(id, result)            │
 └─────────────────────────────────────────────┘
        │  std.sys.Process (needs { .Process })
        ▼
  blender --background --python ...   |    godot --headless --path . ...
```

- **Transport**: stdio (`mcp.stdio`). `caps: [.Process, .Fs, .Stdio, .Clock]` —
  `.Process` to spawn the engine, `.Fs` to read/write scene/script files,
  `.Stdio` for the MCP loop itself, `.Clock` for timeouts.
- **Each tool** = one catalog entry with a JSON Schema. Handlers run the
  engine headless, parse its JSON output, and return a `mcp.Tool.Result`.
- **Universal escape hatch** in both: a `*_execute_python` / `*_run_script`
  tool that runs arbitrary engine code (bpy / GDScript) — covers "every
  single tool" by falling back to raw engine API when no typed tool exists.
- **Two modes per server** (mirrors proven designs):
  - **Headless (default)**: fresh process per call, deterministic, agent-safe.
  - **Live (optional, Blender only)**: connect to a running Blender addon
    over a localhost TCP socket for viewport/screenshot/undo. (Godot live
    needs Godot 4.6+ + a daemon; treat as v2.)

---

## 3. Blender MCP server (`blender-mcp`)

### Control mechanism
- **Primary**: `blender --background --python <script>` — runs `bpy` headless,
  prints one clean JSON result on stdout (Blender's stdout is noisy; extract
  the JSON between markers).
- **Tools**: generate a small Python wrapper per tool that does the work and
  `print(json.dumps(result))`, then run it headless. This is the proven
  `blender-cli` pattern: *"your agent writes the bpy, the CLI runs it
  deterministically and reports scene state back."*
- **Live mode (v2)**: a Blender addon opens a TCP socket (port 9334/9876);
  the Blood server forwards tool calls to it via `std.sys.Net`. For viewport
  screenshots and undo (which need the GUI).

### Tool taxonomy — mirror `kleer001/blender-mcp` (175 tools / 25 domains),
simplified to the core domains an agent needs. Each = typed tool +
`blender_execute_python` escape hatch:

| Domain | Tools (examples) |
|---|---|
| Scene | `blender_ping`, `blender_scene_info`, `blender_load_file`, `blender_save_file`, `blender_set_frame`, `blender_set_frame_range` |
| Objects | `blender_list_objects`, `blender_get_object_info`, `blender_create_object`, `blender_delete_object`, `blender_set_transform`, `blender_duplicate_object`, `blender_rename_object`, `blender_set_parent`, `blender_select_objects` |
| Materials | `blender_list_materials`, `blender_create_material`, `blender_assign_material`, `blender_set_material_pbr` (base color, metallic, roughness, emission) |
| Animation | `blender_list_actions`, `blender_set_keyframe`, `blender_get_animation_info` |
| Rigging | `blender_create_armature`, `blender_list_armatures` |
| Modifiers / Shaders / Geometry Nodes | `blender_add_modifier`, `blender_list_modifiers`, `blender_create_node_group` |
| Physics | `blender_add_physics`, `blender_set_physics` |
| Rendering | `blender_set_render_settings`, `blender_render_thumbnail`, `blender_render_viewport` |
| Import/Export | `blender_import_asset`, `blender_export_gltf`, `blender_export_obj`, `blender_export_fbx` |
| Selection / Hierarchy | `blender_get_hierarchy`, `blender_select_by_name` |
| **Escape hatch** | `blender_execute_python` (arbitrary bpy — covers everything else) |

### Headless JSON contract
- Blood writes a Python file (or passes `--python-expr`) to a temp file, runs
  `blender --background --factory-startup --python tmp.py`, captures stdout.
- The Python wrapper prints `__BLOOD_JSON__<json>`; Blood extracts and parses.
- On Blender error (traceback in stderr), return `mcp.Tool.Result.error(...)`
  with the message.

---

## 4. Godot MCP server (`godot-mcp`)

### Control mechanism
- **Primary**: `godot --headless --path <project> ...` one-shot processes.
  No daemon or editor plugin needed for the full headless surface.
- **Files are the API**: `.tscn`, `.tres`, `project.godot`, `export_presets.cfg`
  are text — Blood can create/edit them directly (`std.sys.Fs.write_text`),
  then run `godot --headless` to validate/boot/export.
- **Headless still renders**: can capture a frame via a small GDScript autoload
  that saves a PNG (`--shot <name>` flag). Good for "the agent can see it."

### Tool taxonomy — mirror `gda` (Godot CLI for AI agents):

| Domain | Tools (examples) |
|---|---|
| Project | `godot_info`, `godot_project_set` (set a project.godot key), `godot_import` (`--headless --import`) |
| Scene | `godot_scene_create`, `godot_scene_get`, `godot_scene_list`, `godot_scene_validate`, `godot_scene_preflight` |
| Nodes | `godot_node_add`, `godot_node_set_property`, `godot_node_remove`, `godot_node_get_property` |
| Scripts | `godot_script_check` (`--check-only`), `godot_script_write`, `godot_run_script` (`--script runner.gd`) |
| Run | `godot_run` (`--quit-after N res://scene.tscn`), `godot_run_log` (capture SCRIPT ERROR) |
| Export | `godot_export` (`--export-release "Linux" out`), `godot_export_pack` |
| Capture | `godot_screenshot` (headless frame capture) |
| **Escape hatch** | `godot_run_gdscript` (write+run arbitrary GDScript via `--script`) |

### Headless contract & gotchas
- **Always `godot --headless --path . --import` first** on a fresh checkout —
  without `.godot/` cache, `class_name` types don't resolve and scripts fail.
- **Godot's exit code does NOT report script errors** — a run that hit a
  script error still exits 0. Blood must scan stdout/stderr for
  `SCRIPT ERROR` / `Parse Error` and surface them (return `isError: true`).
- **`--` separates engine args from script args**: `godot --headless --path .
  --script x.gd -- --shot dusk` → `OS.get_cmdline_user_args()`.
- Test runners must `quit(1 if failed else 0)` — bare `assert()` in debug
  stops `_initialize()` before `quit()`, hanging the process.

---

## 5. Pre-built resources to use & improve

### Blood MCP infrastructure (modify/extend)
| Resource | What to take from it |
|---|---|
| **`pkg/mcp` + `pkg/mcp/stdio`** (official, in `anomalyco/blood`) | The sans-I/O core: `mcp.Session`, `mcp.Catalog`, `mcp.Tool`, `mcp.Schema`, `mcp.stdio.Runner`. **This is the base — do not write the protocol yourself.** |
| **Official `pkg/mcp/README.md` minimal example** | The canonical skeleton: `Schema.parse` → `Catalog.new(tools: [...])` → `Session.new` → `Runner.next` loop → `reply_tool`. Start here. |
| **`@derive(mcp.Api)`** + `mcp.stdio.run` | High-level derive to cut boilerplate for tool definitions (modeled on `http.Api`). |
| **`pkg/mcp/process`** | Stdio child-process client runner — useful if you later add a client mode or proxy. |
| **`pkg/mcp/http`** | Streamable HTTP core + `pkg/http` server adapter — for a remote/web variant later (v2). |
| **`AlexandreZanata/blood-mcp`** (⭐ best template) | A **complete, working Blood MCP server** (stdio, bsqlite index, compiler bridges). Copy its structure: package.blood caps, `main` with `try/catch` + `mcp.Error`/`mcp.stdio.Error` handling, tool-handler pattern, config/env vars, `serve` default. This shows the real-world pattern end-to-end. |
| **`TheCoderMage/blood-mcp`** | Minimal MCP stdio SDK — good for protocol-level reference (JSON-RPC parsing, response builders). |
| **`BloodApps/BloodCode` issue #334** | Notes that the official `mcp`/`mcp.stdio` packages answer `initialize` + `server/discover` and connect to Claude Code 2.1.358 — confirms compatibility. |

### Tool taxonomy references (mirror, then improve quality)
| Resource | Use for |
|---|---|
| **`kleer001/blender-mcp`** (175 tools / 25 domains, tested on Blender 4.2.5 LTS) | Blender tool list + domain breakdown + the addon TCP-socket live mode design. |
| **`renezander030/blender-cli`** | The headless `blender --background` JSON-in/JSON-out boundary pattern — directly reusable for the Blood server's tool execution. |
| **`minihellboy/claude-blender`** | Scene-diff reporting (every execute reports what changed) — a quality improvement to adopt. |
| **`ricky-yosh/blender-mcp`** | Godot-specific Blender export (GLB Y-up, custom properties) if you need the Blender→Godot pipeline. |
| **`gda` (PyPI, Godot CLI for AI agents)** (⭐ Godot reference) | Godot tool taxonomy (scene/node/script/run/export), headless vs live daemon split, `--import` requirement, exit-code gotcha. Mirror its command surface. |
| **Blender Python API docs** (`docs.blender.org/api`) | `bpy` reference for the generated Python wrappers. |
| **Godot CLI docs + Voyager "Godot and AI" + NaNLives headless screenshots** | Godot headless commands, `.tscn` editing, frame capture, the `--` arg split. |

---

## 6. Agent registration (stdio — same server, three configs)

The **same Blood binary** works for all three. Each agent launches it as a
stdio child process. Config snippets:

**Claude (Code/Desktop):**
```json
// .mcp.json (project) or user scope
{ "mcpServers": { "blender": { "command": "/abs/path/to/blender-mcp" } } }
```
or CLI: `claude mcp add blender -- /abs/path/to/blender-mcp`

**Gemini CLI / Antigravity** (same schema, `mcp_config.json`):
```json
{
  "mcpServers": {
    "blender": { "command": "/abs/path/to/blender-mcp", "args": [] },
    "godot":   { "command": "/abs/path/to/godot-mcp",   "args": [] }
  }
}
```
- **Antigravity global**: `~/.gemini/config/mcp_config.json`
- **Antigravity workspace**: `<project>/.agents/mcp_config.json`
- **Gemini CLI**: `~/.gemini/config/mcp_config.json`
- Antigravity: manage via `/mcp` overlay or `agy mcp add blender -- /path/to/blender-mcp`
- Antigravity default tool-call timeout is 3 min; set `timeoutSeconds` if a
  render/export needs longer.

Env vars the servers should accept (set in `env`):
- `BLENDER_BIN` / `GODOT_BIN` — engine path (auto-detect if omitted)
- `BLENDER_PROJECT` / `GODOT_PROJECT` — project path (for Godot `--path`)

---

## 7. Build & verification plan

1. **Scaffold** two packages: `blood new blender-mcp`, `blood new godot-mcp`.
   `package.blood` deps: `Dep { name: "mcp" }`, `Dep { name: "mcp.stdio" }`;
   `caps: [.Process, .Fs, .Stdio, .Clock]`.
2. **Shared core** (one workspace, two members): a `mcp-common` package with
   the catalog/session setup, JSON extraction from engine stdout, error
   mapping, and the `execute_*` escape-hatch helper. Both servers reuse it.
3. **Blender server**: implement domain tools one-by-one (Scene → Objects →
   Materials → Animation → Render → Export → `execute_python`). Verify each
   with `blood test` using a **mock Blender** (a shell script that echoes
   JSON) so tests run without Blender installed; add one live integration test
   gated on `BLENDER_LIVE=1`.
4. **Godot server**: implement project/scene/node/script/run/export/screenshot
   + `run_gdscript`. Same mock-first pattern (a fake `godot` shim). Gate live
   tests on `GODOT_LIVE=1`.
5. **Quality improvements over the pre-builts**:
   - Typed tools with `deny_unknown_fields` + `Schema.parse` (reject bad args
     at the MCP layer, not inside bpy).
   - **Scene-diff reporting** (from `claude-blender`): every mutating tool
     returns what changed, so the agent can verify.
   - **Deterministic headless mode** + clear error messages naming the fix
     (Blood's diagnostic style).
   - **Timeouts** per engine call (Blender renders can be long); fail with a
     clear MCP error, don't hang the agent.
   - A `*_status` tool (engine path, version, connection) for debugging.
6. **Build**: `blood build --release -o blender-mcp` / `godot-mcp`. Ship the
   two binaries. Register with all three agents using the snippets in §6.
7. **End-to-end**: open each agent, confirm `/mcp` shows the server connected
   and `tools/list` returns the catalog; drive one real Blender scene edit and
   one Godot scene build/run headless.

---

## 8. Risks & caveats

- **Blood is pre-alpha**: no back-compat before 1.0; the `mcp` package is
  marked early and may evolve. Pin to a Blood version and re-verify on
  upgrade (`blood rewrite --to X.Y.Z`).
- **`blender_execute_python` / `godot_run_gdscript` run arbitrary engine
  code** — powerful but can read/write any file the user can. Add a safe-mode
  gate (like `blender-cli --safe`) that blocks `os`/`subprocess`/`socket`
  imports before running agent-authored code.
- **Blender live mode socket has no auth** — keep it on localhost only.
- **Godot headless still links GUI libs** (libX11/libGL) on Linux — ensure
  they're installed in minimal/CI environments.
- **Builds need Clang 16+** for native binaries (the MCP servers are native).

## Sources
- anomalyco/blood `pkg/mcp` + `pkg/mcp/stdio` + README; PR #3597; release v0.0.27
- AlexandreZanata/blood-mcp; TheCoderMage/blood-mcp; BloodApps/BloodCode #334
- kleer001/blender-mcp; renezander030/blender-cli; minihellboy/claude-blender; ricky-yosh/blender-mcp
- Blender Python API docs; Blender as a Python module
- gda (PyPI); Voyager "Godot and AI"; NaNLives headless Godot screenshots; Godot CLI skill docs
- Antigravity MCP docs; Gemini CLI/Antigravity migration docs; Claude MCP docs
