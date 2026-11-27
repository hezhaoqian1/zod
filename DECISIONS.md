# DECISIONS — Human & Director Architectural Decision Log

Records all human maintainer guidance (highest priority) and architectural decisions made during the lab session.

---

## 2026-11-27 12:18 — Round 0 Bootstrap Decisions (Director)
- **Branch policy**: All work isolated on `ai-lab/zod-perf-hardening` branched from `main` (`d40c329`). `main` is strictly untouched.
- **Toolchain on Windows**: Installed repo-pinned `nub v0.8.3` (`D:\oss-labs\.nub\bin\nub.exe` + `%USERPROFILE%\.local\bin\nub.cmd` shim) per `AGENTS.md`. Used `npmmirror` registry with `--frozen-lockfile` so `pnpm-lock.yaml` stays 100% unmodified.
- **Line endings hygiene**: Local `git config core.autocrlf = true` causes root `biome check --write .` (invoked by `packages/zod` postbuild) to rewrite CRLF->LF across all 459 files. Policy: run Biome checks/formatting specifically on modified & newly added files (`lab-tests/`, `lab-benchmarks/`, and touched `packages/zod/src/...` files), keeping git diffs surgical and noise-free.
- **Bundle-size ceiling policy**: `packages/treeshake/bundle-size.test.ts` enforces strict gzip9 ceilings (`zod-mini-boolean <= 3062 B`, `zod-mini-string <= 3466 B`, `zod-mini-object <= 4682 B`, currently only 6–21 B below ceiling). We MUST NOT inflate `zod/mini` past ceilings; size-reducing cleanups (`P1`, `P3`, `P7`) will keep all ceilings comfortably green.
- **Native test integrity**: Zero weakening, skipping, or deletion of native tests. Pre-existing Windows-only test path issues (`polyfill-collision.test.ts`, `treeshake.test.ts`, `attw.test.ts`) are documented in `BASELINE.md` and not altered.

---

## 2026-11-27 13:06 — [HIGH PRIORITY HUMAN DIRECTIVE] Host Resource & Concurrency Constraints
- **Background**: Host machine is running 10 concurrent projects (~93% committed RAM, 100% CPU); uncontrolled parallelism risks OOM kills.
- **Mandatory Rules (Enforced Immediately & Throughout Session)**:
  1. **Worker Cap**: Every Vitest invocation MUST pass `--maxWorkers=2` (e.g. `nub exec --node vitest run --maxWorkers=2 ...`). Never run more than 1 `tsc`, `biome`, or `zshy` process at a time.
  2. **Single Heavy-Task Lock (Director-Serialized)**: At most **1 heavy task** (full test suite / benchmark / build) may execute at any moment in this repo. Subagents must NOT run full repo tests, builds, or heavy benchmarks on their own — they run only minimal targeted single-file checks (`--maxWorkers=2`) and queue full tests/builds/benchmarks through the Director.
  3. **No Background Bloat & Compact Benchmarks**: Never leave dev servers, watch modes, or browser instances running. Keep benchmark sample counts / heap sizes compact & low-memory first (e.g., smaller `N` and fewer rounds) so runs finish quickly without spiking RAM.
  4. **Synced**: Broadcast via `send_message` to all 3 persistent subagents (`zod-core-agent`, `zod-fuzz-bench-agent`, `reviewer-agent`).

---

## 2026-11-27 13:29 — [HOURLY HUMAN STEERING DIRECTIVE] Next-Hour Priorities & Hard Perf Gate
- **Invariants**: Zero external dependencies, minimal bundle size (no bundle bloat, strictly hold `zod/mini` ceilings), 100% backward compatibility on `issue.path` and error structure.
- **Next-Hour Dual Focus**:
  1. **Hot-Path Allocation Reduction & Speedup**: Large Array, Deep Object, Discriminated Union, Record, Intersection, Pipe, and AOT compiler (`PR 2` ReDoS+string AOT, `PR 3` hot-path zero-alloc, `PR 5` AOT switch/IIFE/TOCTOU, `PR 6` memory/construction).
  2. **Static-vs-Runtime Type Consistency & JSON Schema Round-Trip**: `transform`/`pipe`/`lazy`/`intersection`/`tuple` type-runtime parity (`T1–T5`) and `toJSONSchema`↔`fromJSONSchema` fidelity (`F1–F2`, `S7`) (`PR 4`, `PR 7`).
- **Hard Optimization Retention Gate**: Any performance optimization MUST deliver **≥10% verified speedup** on its target workload AND **zero bundle bloat** (Δ gzip ≤ 0 B on `zod-mini-*` / classic) to be retained; otherwise revert.
- **Synced**: Broadcast via `send_message` to all 3 persistent subagents (`zod-core-agent`, `zod-fuzz-bench-agent`, `reviewer-agent`).

---

## 2026-11-27 14:04 & 14:44 — [HUMAN SPOT-CHECK + HOURLY CHECK-IN] Anti-Fluff Gate Active
- **Quota Event**: API quota (HTTP 429) paused subagents from `13:56` to `16:00` (+08:00); resumed cleanly at `16:01`.
- **Anti-Fluff Spot-Check Directive (14:04)**:
  1. Surface the 2 most critical validator/optimization diffs + `expectTypeOf` type tests + microbenchmark comparison data.
  2. Dispatch `reviewer-agent` to ruthlessly audit all recent changes & force finding **≥3 real issues** with exact `file:line` (TS generic widening, `__proto__`/cycle gaps, ReDoS, `issue.path`/code shifts, benchmark DCE/bias).
  3. **Pause new features** until those ≥3 real issues have full regression tests, complete fixes, and fresh `APPROVE` from `reviewer-agent`.
- **Hourly Steering Re-Affirmed (14:44)**: Zero external deps, minimal bundle (≤0 B bloat), 100% `issue.path` compatibility; ≥10% verified speedup gate for perf PRs; `--maxWorkers=2` & single heavy-task lock.

---

## 2026-11-27 16:33 — [MAJOR STRATEGIC PIVOT — HUMAN MAINTAINER DIRECTIVE]
- **Stop polishing tooling**: `compare.ts`, `hot-paths.ts`, `three-axes.ts`, `surface-diff.ts` are already fixed & red-team approved — stop spending cycles polishing harness tools and put 100% focus back into **Zod core itself**.
- **Commit PR 1 immediately**: Land PR 0 + PR 1 once PR 1's `zod-mini` bundle stays ≤ +0 B and passes red-team sign-off.
- **New #1 Priority — Schema Construction Performance (-50% Target, ≤0 B Bundle Growth)**:
  - Real apps construct thousands/tens of thousands of schemas at startup (`z.string().endsWith("x")` is 5.4 µs / 2.58 KB; `z.literal("a")` falls into V8 dictionary mode at 1.64 KB; `z.string().min(1).max(5)` is 4.3 KB; `z.object()` runs redundant `normalizeDef` & `defineProperty` dict-mode on `def`).
  - **Goal**: Cut schema construction time by **≥50%** across common schemas & realistic startup schema trees, restore `ZodLiteral` to V8 `fast` mode, and keep bundle size **≤ 0 B** delta (especially `zod-mini-*`).
- **New #2 Priority — Fix `z.templateLiteral` $O(n^3)$ ReDoS** (adjacent numeric parts `[z.number(), z.number(), z.number(), "Z"]` taking ~271ms on 500 chars; plus compiled `endsWith` $O(N^2)$ ReDoS).
- **Concurrency**: Freed to fan out read-only/code investigation across subagents, while strictly enforcing **1 heavy task at a time** (`--maxWorkers=2`, serialized test/build/bench) due to host RAM limits.

---

*(Executing: Land PR 0+1 → Schema Construction -50% sprint → `templateLiteral` ReDoS fix.)*
