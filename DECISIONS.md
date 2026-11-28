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

## 2026-11-27 17:03 — [HUMAN ARCHITECTURE GUIDANCE — REAL-WORLD STARTUP + V8 OBJECT SHAPES + PARALLEL REDOS]
- **Realistic Startup Benchmark**: Beyond single-schema microbenchmarks, build `lab-benchmarks/startup-realworld.ts` simulating a medium-large backend API layer (tRPC / Next.js full-stack style: ~350–450 schemas with nested objects, `.pick`/`.omit`/`.extend`/`.partial`, unions, discriminated unions, optionals, defaults, refinements, transforms, `.describe()`, `.meta()`), measuring **cold import-to-all-schemas-constructed total time + retained heap memory**.
- **V8 Hidden-Class & Object-Shape Discipline**:
  - Keep field initialization order consistent in constructors;
  - Never `delete` properties on hot objects;
  - Lazy-initialize rarely used fields;
  - Avoid `Object.defineProperty` wherever possible (`z.literal` dictionary-mode root cause);
  - Verify with `--trace-deopt` and `%HasFastProperties` (`--allow-natives-syntax`) and prove gains with data.
- **Strict Invariants**: `.clone()`, `.describe()`, `.meta()` chaining semantics 100% unchanged; **0 B bundle growth**.
- **Parallel `templateLiteral` $O(n^3)$ ReDoS Track**: Dedicated read-only `research` subagent spawned in parallel to design & verify exact UTF-16 Thompson NFA against every existing `template-literal.test.ts` edge case so PR 4 lands rapidly with zero conflicts.
- **Resource Lock**: Still strictly **1 heavy task at a time** (`--maxWorkers=2`, serialized test/build/bench).

---

## 2026-11-27 17:33 — [HUMAN DIRECTIVE — TEMPLATE NFA DIFF-FUZZ + STARTUP IN COMMITS + GITHUB FORK PUSH]
- **`templateLiteral` Linear-Time NFA Approved**: Implement PR 4 linear-time Thompson NFA (0 bundle growth on `zod-mini-*`). **Mandatory gate**: massive randomized differential fuzzing (empty strings, boundaries, long strings, Unicode/surrogates) asserting 100% identical accept/reject verdict vs `inst._zod.pattern.test(s)` — ZERO divergence allowed.
- **`startup-realworld` Metrics Required in Commits & Briefs**: Record real before/after `startup-realworld.ts` cold-start & warm-tree + retained-heap numbers in both the PR commit message and `HOURLY_BRIEF.md`.
- **Fork Push Policy (`github` remote = `hezhaoqian1/zod`)**:
  - Push `ai-lab/zod-perf-hardening` to `github` after every clean commit (`git push github ai-lab/zod-perf-hardening`).
  - **STRICTLY FORBIDDEN**: `--no-verify`, `--force` / `--force-with-lease`, or pushing anything to upstream `origin` (`colinhacks/zod`).

---

## 2026-11-27 21:20 — [HUMAN DIRECTIVE — SMALL ATOMIC COMMITS + IMMEDIATE GITHUB PUSH + C1/EMPTY DECISIONS]
- **Small Atomic Commits & Push Every Commit**: Stop holding large multi-hour PRs. Split cleanly into independently reviewable small commits (`endsWith` ReDoS gets its own standalone commit!), commit all lab files cleanly so `.husky/pre-push` sees zero untracked files, run `git push github ai-lab/zod-perf-hardening` through the real hook (**zero `--no-verify`**), and push after every single commit going forward.
- **Windows Pre-Push Unblock (No Assertion Weakening)**: `polyfill-collision.test.ts:26` and `treeshake.test.ts:17` failed on Windows only due to unescaped `\` in `ENTRY.replace("%ENTRY%", entrypoint)`. Escaping with `entrypoint.replace(/\\/g, "/")` lets the exact same esbuild assertions run green on Windows (`attw.test.ts` 2/2 and `check:semver` already green).
- **PR 2 Architectural Tradeoffs Logged**:
  - **Dropped C1 (`zodProto.traits` sharing)**: Delivered `-54%` single-schema construction and `-38%` heap, but irreducible `instance-footprint.test.ts` guards (nested `init`, direct `Ctor.init`, copy-on-write) cost `+143 B` gzip on `zod-mini-boolean`, breaking `bundle-size.test.ts` and the `≤ 0 B` rule.
  - **Dropped `EMPTY` singleton in `normalizeParams`**: `reviewer-agent` flagged mutability hazard on exported `util.normalizeParams(undefined)`; freezing `EMPTY` added `+2..+6 B` gzip across `zod-mini-full`/classic. Reverting `EMPTY` achieved **8/8 fixtures strictly smaller (`-2` to `-22 B` gzip, `-194` to `-338 B` min)** with zero singleton risk.
- **Next Sequence (Push Each Commit)**: PR 2a (lab files + Windows test path fix) → PR 2b (PR 2 core 4 files) → `git push github` → Standalone `endsWith`/`startsWith`/`includes` ReDoS + lazy `def.pattern` → `z.templateLiteral` linear UTF-16 Thompson NFA (0 diff-fuzz divergence; log any old-engine bug as upstream candidate) → Classic/Object/Literal/Wrapper `-50%` startup sprint.

---

## 2026-11-27 21:50 — [HUMAN STRATEGIC PIVOT — STOP GRINDING CONSTRUCTION; NEXT TARGET: TYPESCRIPT `tsc` SPEED & INSTANTIATION DEPTH]
- **PR 2 Takeaway Accepted**: Microbench construction sped up +20%–45%, while realistic cold startup only moved +3%–5% — proving real-world app cold startup is dominated by module import/parse rather than Zod's constructor. Document this finding clearly and **do NOT over-optimize construction further** (defer PR 3b construction sprint).
- **Immediate Two Security PRs (Push After Each Commit)**:
  1. **PR 3a** (Standalone `endsWith`/`startsWith`/`includes` ReDoS + lazy `def.pattern`): record BEFORE/AFTER ReDoS timings in the commit message → push to `github`.
  2. **PR 4** (`z.templateLiteral` Linear UTF-16 Thompson NFA): zero diff-fuzz divergence across 37 shapes + record 17-class `template-literal-redos-probe.ts` BEFORE/AFTER timings in the commit message → push to `github`.
- **New #1 Track After PR 3a & PR 4 — TypeScript `tsc` Type-Checking Performance & `TS2589` Instantiation Reduction**:
  - Build a realistic large-scale TS type benchmark (`lab-benchmarks/tsc-realworld/`): hundreds of schemas, deep nesting, heavy `.extend`/`.merge`/`.pick`/`.omit`/`.partial`, `discriminatedUnion`, pervasive `z.infer`/`z.input`/`z.output`.
  - Measure via `tsc --extendedDiagnostics` (Instantiations, Types, Check time, Memory) & `tsc --generateTrace` to pinpoint the single most expensive type definitions in Zod v4.
  - Optimize the top type-instantiation hotspots while preserving **100% identical public TypeScript type behavior** (verified by full `vitest --typecheck` + `expectTypeOf` + `attw.test.ts` + zero runtime/bundle regression).

---

## 2026-11-27 22:20 — [HUMAN HARD GATE — EXACT `Equal<A, B>` TYPE LOCK BEFORE PR 5 + DUAL SOURCE/BUILT REPORTING]
- **Mandatory Pre-PR 5 Safety Net (`lab-tests/tsc-type-equality-lock.test.ts`)**: Before modifying ANY type definition in Zod, lock exact `Equal<A, B>` assertions (`(<T>() => T extends X ? 1 : 2) extends (<T>() => T extends Y ? 1 : 2) ? true : false` — NOT mutual assignability!) for `z.infer`, `z.input`, and `z.output` across the `tsc-realworld` schema suite plus `.extend`/`.merge`/`.pick`/`.omit`/`.partial`/`.required`/`.strict`/`.catchall`/`discriminatedUnion`/`codec`/`pipe`/`transform`/`lazy`/`zod/mini` combinations on the **current unmodified types**. Commit & push the lock test BEFORE any PR 5 type edit!
- **Mandatory Dual Reporting**: Every PR 5 `tsc` measurement must report BOTH `@zod/source` mode AND `--built` consumer `.d.ts` mode (`skipLibCheck: true`, representing real npm user experience).
- **Parallel Execution**: PR 4 (`z.templateLiteral` linear NFA) proceeds on schedule; push to `github` after every clean commit.

---

## 2026-11-28 02:52 — [HUMAN HARD GATE — ASSIGNABILITY & VARIANCE LOCK (`@ts-expect-error` + ECOSYSTEM) BEFORE PR 5b]
- **Why**: `Equal<z.infer<S>, Expected>` proves inferred value types didn't drift, but ~100 explicit `out` variance annotations change **schema-to-schema subtyping / assignability**.
- **Mandatory Lock (`lab-tests/tsc-variance-assignability-lock.test.ts`)**: Must lock (1) positive assignability across `ZodType` / all wrappers / `ZodError` / `ZodSafeParseResult` / `zod/mini`, (2) negative assignability via `// @ts-expect-error` (so loosening variance falsely triggers TS2578), and (3) real-world ecosystem signatures (generic helpers, tRPC procedure builder, react-hook-form `zodResolver`, Standard Schema V1).
- **Procedure**: Verify **0 errors on unmodified `44b5e8a` FIRST**, commit & push the assignability lock BEFORE PR 5b, then verify PR 5b passes BOTH `@zod/source` and `--built` `.d.ts` lock suites and include dual-mode (`@zod/source` + `--built`) Instantiations & Check time deltas in PR 5b's commit message!

---

## 2026-11-28 03:52 — [HUMAN DIRECTIVE — ADD REAL VS CODE `tsserver` HOVER & AUTOCOMPLETE LATENCY METRICS]
- **Why**: Developers experience Zod's TypeScript performance most acutely via VS Code hover (`quickinfo`) and autocomplete (`completionInfo`) latency rather than batch `tsc` runs alone.
- **Requirement (`lab-benchmarks/tsc-realworld/tsserver-bench.ts`)**: Spawn real `tsserver` protocol over stdio against the heaviest `tsc-realworld` files (`api-router.ts`, `extend-depth.ts`, `events.ts`, `users.ts`, `common.ts`) in both `--built` and `@zod/source` modes, measuring real `quickinfo` (hover) and `completionInfo` (autocomplete) latency before and after optimization, and include those numbers directly in PR 5c / PR 5d commit messages!
- **Next Optimization Queue**: PR 5c (object single-pass `pick`/`omit`/`Extend` + `$ZodObjectInternals` dedup + empty `Extra` + direct `["_zod"]["output"|"input"]`) → PR 5d (`ZodType.refine` `unknown extends R` default-constraint short-circuit eliminating 329ms `api-router` + 43.6ms `z.lazy` `refine` re-entry). Push after every commit!

---

## 2026-11-28 04:52 & 05:22 — [HUMAN RED-TEAM SPOT-CHECK + HOURLY STEERING DIRECTIVE]
- **Outage Note**: API region blip (`FAILED_PRECONDITION 400`) paused execution from `04:16` to `05:41` (+08:00); resumed cleanly at `05:41` with all 3 persistent subagent slots intact.
- **04:52 Mandatory Red-Team Audit & Fix-First Gate**:
  1. Surface the 2 most critical recent diffs (`44b5e8a` `templateLiteral` NFA + `a0ef7c6` surgical `out` variance) with exact `Equal<A, B>` / variance lock coverage and benchmark deltas.
  2. Dispatch `reviewer-agent` to audit ALL recent commits + PR 5c WIP and surface **≥3 real, reproducible bugs** with exact `file:line` (TS generic widening, `__proto__`/circular-ref/Symbol gaps, ReDoS, `issue.path`/code shifts, benchmark anti-DCE flaws).
  3. **Pause new features** until those ≥3 real bugs have regression tests, complete fixes, fresh `reviewer-agent` `VERDICT: APPROVE`, and are pushed cleanly to `github`.
- **05:22 Next-Hour Steering & Retention Gate**:
  - **Hard Invariants**: Zero external dependencies, minimal bundle size (`≤ 0 B` bloat across all 8/8 classic + `zod/mini` fixtures), 100% `issue.path` & error structure compatibility.
  - **Next-Hour Focus** (immediately after closing the ≥3 red-team bugs + PR 5c/5d with `tsserver` hover/autocomplete numbers):
    1. Large Array / Deep Object / Discriminated Union hot-path allocation reduction & speedup (**≥10% verified speedup AND ≤ 0 B bundle growth** required to keep); AND/OR
    2. Complex `transform`/`pipe`/`lazy` runtime-vs-static type consistency + JSON Schema round-trip tests & fixes.
  - **GitHub Fork Push Discipline**: Push `ai-lab/zod-perf-hardening` to `github` (`hezhaoqian1/zod`) after every single commit via real `.husky/pre-push` (**never `--no-verify`, never force-push, never push to `origin`**).
  - **Synced**: Broadcast to all 3 persistent subagents (`zod-core-agent`, `zod-fuzz-bench-agent`, `reviewer-agent`).

---

## 2026-11-28 18:39 — [HUMAN WORKFLOW UPDATE — 15-MIN SILENT HEARTBEAT + EPHEMERAL `DeepCoder`/`DeepInvestigator`]
- **Heartbeat**: Replaced 5-minute cron with 15-minute daemon cron (`*/15 * * * *`, `task-1808`). On idle heartbeats with nothing actionable, end the turn silently with zero tool calls and zero progress repetition. Update `HOURLY_BRIEF.md` ONLY on commits, milestones, or new decisions.
- **Ephemeral Task-Scoped Subagents**: Retired the 3 long-lived subagent sessions (progress archived in `MEMORY.md`). Spawn fresh task-scoped `DeepCoder` (implementation) and `DeepInvestigator` (read-only research & pre-commit diff review requiring `VERDICT: APPROVE`) with `Model: "inherit"` per task; fan out independent work in parallel.
- **Immediate Queue**: Trim & land the completed Red-Team fixes (Bugs #2–#6 + approved `tsserver-bench.ts` + 283 type locks) → capture clean BEFORE-PR-5c `tsserver` hover/autocomplete + `tsc` baselines → fix Bug #1 & land PR 5c with full BEFORE/AFTER `tsc` + `tsserver` numbers → PR 5d (`ZodType.refine` + `pipe`) → push every commit to `github`.

---

## 2026-11-28 22:09 — [4-AXIS RED-TEAM SPOT-CHECK — PR 5d ABANDONED + 3 `template-nfa.ts` ReDoS ESCAPES PRIORITIZED]
- **PR 5d (`ZodType.refine` `unknown extends R`) REJECTED BEFORE COMMIT**: Read-only 4-axis red-team audit (`b51be9b5`) proved `unknown extends R` stays deferred for ALL generic type parameters `<T>` (even constrained `<T extends string>` / `<T extends object>`), breaking not just explicit `: z.ZodType<T>` returns but also `z.unknown().refine(g).parse(v): T` (`TS2322`)! Reverted working tree cleanly back to `58d1a17`, killed PR 5d worker, and adding `parseGuarded<T>` / `narrowStr<T extends string>` / `narrowObj<T extends object>` / `narrowAny<T>` to `lab-tests/tsc-variance-assignability-lock.test.ts`.
- **PR 5b (`a0ef7c6`) & PR 5c (`58d1a17`) Verified Clean**: 0 assignability regressions across all 17 `out`-annotated types under both `exactOptionalPropertyTypes: false` & `true`; `+0 B` across all 8/8 bundles.
- **3 `MAJOR` ReDoS Escapes Found in `packages/zod/src/v4/core/template-nfa.ts` (Fix First Before Moving On)**:
  1. `needsLinearMatcher` (`:219-221`) counts at most 1 branch per group → 7× 20-alt `z.enum` (`branches=7 < 8`) took **5,738 ms** on 61 chars.
  2. `parseAtom` (`:352-355`) rejects named capture groups `(?<name>...)` and lookarounds (`z.iban()`, `z.iso.duration()`), disabling NFA for the entire template literal (**645 ms** on 24 chars for `(?<g>a+)+`, **1,726–3,299 ms** for `[z.iban(), z.number()×3, "!"]`, **704 ms** for `[z.iso.duration(), z.number()×3, "!"]`).
  3. Bounded quantifiers `{lo,hi}` / `{lo,}` unroll > `NFA_MAX_STATES = 4096` and fall back to backtracking V8 RegExp (**14,603 ms rt / 28,419 ms cmp** for `[z.string().min(4097), z.number()×3, "!"]`, **1,686 ms** for `3× min(1000).max(2000)`), plus `tryParseBraceQuant` clamping bug (`4097 > 4097 === false`) and $O(N \cdot hi)$ active-state slowdown (`129–640 ms` on `[z.string(), z.string().max(1900), "!"]`).
- **Action**: Dispatched fresh `DeepCoder` to fix all 3 `template-nfa.ts` ReDoS escapes + lock PR 5d generic guards (`+0 B` across all 8/8 non-`templateLiteral` bundles, 0 diff-fuzz divergences).
