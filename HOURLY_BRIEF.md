# HOURLY BRIEF — Zod v4 Lab (Hour 2+ Report)

- **Updated**: 2026-11-27 21:25 +08:00 | **Branch**: `ai-lab/zod-perf-hardening` (base `d40c329`, `zod@4.6.7`)
- **Remote Push Target**: `github` (`https://github.com/hezhaoqian1/zod.git`), **never** `origin`, **never** `--no-verify`, **never** force-push.
- **Commits**: `a5ccb68` (PR 0 lab harness), `b4c44a5` (PR 1 `stringFormat` security & `compile.ts` soundness), + landing **PR 2a** (lab realworld startup bench + construction invariants + 37-shape templateLiteral diff-fuzzer + 2-line Windows test path fix) and **PR 2b** (PR 2 Core Construction & V8 Fast-Mode Engine) now, followed by immediate `git push github ai-lab/zod-perf-hardening` through the real `.husky/pre-push` hook.

## 1. PR 1 & PR 2 Verified Three-Axes Deltas
- **PR 1 (`b4c44a5`) — `stringFormat` Async/RegExp Security & `compile.ts` Soundness**:
  - Fixed `$ZodCustomStringFormat` async `Promise<false>` silent bypass, stateful `/g` & `/y` `lastIndex` reset, `util.REGEX_FORMAT`/`util.PURE_OVERWRITE` `definite` soundness, and Node 24 unhandled promise rejections via shared `util.throwAsync`.
  - Bundle delta (`@zod/source` gzip9): `zod-mini-boolean` **-6 B**, `zod-mini-string` **-2 B**, `zod-mini-object` **-9 B**, `zod-mini-full` **-8 B**.
- **PR 2 (`core/{core,errors,schemas,util}.ts`, `-5` net LOC) — Core Construction & V8 Fast-Mode**:
  - Shared `zodProto = { version }` (1 fewer own slot on every `_zod`), eliminated check-less `deferred` closure & empty `checks = []` allocation in `$ZodType`, replaced `defineLazyInternal`'s `breaker` own-accessor + `delete` with `lazyStack` + `hide` (keeping `_zod` in V8 `fast` mode), and added `/*@__PURE__*/` + `util.hide` in `errors.ts`.
  - **Real-World Startup (`lab-benchmarks/startup-realworld.ts`, 8 domains / 42 schemas / 351 nodes, `b4c44a5` → PR 2)**:
    - `coldBuild` (import→build 351 nodes): `13.89 ms → 13.41 ms` median (**+3.5%**; min `13.06 → 12.61 ms`, **+3.5%**)
    - `coldTotal` (cold subprocess import + build): `226.99 ms → 216.15 ms` median (**+4.8%**; min `217.28 → 208.08 ms`, **+4.2%**)
    - `warmTree` (min per 351-node tree): `1.63 ms → 1.57 ms` (**+3.8%**)
    - Retained heap per 351-node tree: `683.7 KB → 678.4 KB` (**-5.3 KB / -0.8%**)
  - **Construction Microbenchmarks (`construct-bench.ts`, interleaved A/B)**: **17/26 `PASS_GATE` (+11.6% to +45.0% med)** — `appStartup.50schemas` `402.5 → 307.2 µs` (**+23.7%**), `construct.object10` **+20.9%**, `construct.discUnion5` **+32.8%**, `mini.object3` **+45.0%**, `mini.object10` **+32.4%**, `mini.string.endsWith` **+34.2%**.
  - **Memory & V8 Shape (`three-axes.ts` + `dict-mode.ts`)**: `z.object() 10 keys` **-168 B**, `mini z.object() 10 keys` **-168 B**, `z.discriminatedUnion 2` **-97 B**, `z.string()` **-19 B**; `dict-mode.ts` **100% `fast`** (`_zod` own props down to 8).
  - **Bundle Size (`compare.ts --strict`, ALL 8/8 STRICTLY SMALLER vs PR 1, `bloat=0`)**:
    - `zod-mini-boolean`: `3,003 → 2,983 B` gzip (**-20 B** / `-194 B` min; **-26 B** vs `d40c329`)
    - `zod-mini-string`: `3,376 → 3,354 B` gzip (**-22 B** / `-194 B` min; **-24 B** vs `d40c329`)
    - `zod-mini-object`: `4,609 → 4,598 B` gzip (**-11 B** / `-316 B` min; **-20 B** vs `d40c329`)
    - `zod-mini-full`: `4,607 → 4,596 B` gzip (**-11 B** / `-316 B` min; **-19 B** vs `d40c329`)
    - `zod-boolean/string/object/full`: **-6 / -2 / -10 / -9 B** gzip (`-334..-338 B` min).

## 2. Red-Team, Security & Engineering Catches
- **C1 (`zodProto.traits` sharing) Ablation Decision**: Delivered `-54%` single-schema construction and `-38%` heap, but required ~143 B gzip in `core.ts` to preserve `instance-footprint.test.ts` nested/direct-init/COW semantics (violating the `≤ +0 B` `zod-mini` ceiling). Deferred from PR 2; remaining `-50%` construction target will be achieved via zero-mini-cost PR 3 levers.
- **Frozen `EMPTY` Singleton Blocked**: `reviewer-agent` caught global-poisoning risk on exported `util.normalizeParams(undefined)`; freezing `EMPTY` added `+2..+6 B` gzip on `zod-mini-full`/classic, so `EMPTY` was dropped completely to hold `0/8` bundle bloat.
- **Pre-Flight Catches for Next PRs**:
  - `core/compile.ts:917,927`: latent bugs in compiled `includes` (drops `def.position`) and `endsWith("")` (`.slice(-0)` returns entire string) — fixing in standalone `endsWith`/`startsWith`/`includes` ReDoS PR!
  - PR 4 `templateLiteral` NFA pre-flight checklist + **37-shape × 2,630+ string differential fuzzer** (`lab-tests/template-literal-diff-fuzz.test.ts`, 38/38 green, 0 `any`, `{ strict: true }` AOT) ready for zero-divergence verification.
- **Windows Native Test Pre-Push Unblock**: Fixed 2 unescaped `\` path interpolations (`polyfill-collision.test.ts:26`, `treeshake.test.ts:17`); verified `attw.test.ts` (2/2), `check:semver`, `madge` (0 cycles), and `lab-tests` (0 TS errors).

## 3. Next Small Atomic Commits (Push After Every Commit)
1. **PR 3a (Standalone `endsWith`/`startsWith`/`includes` ReDoS + Lazy `def.pattern`)**: Eliminate compiled $O(N^2)$ ReDoS, fix `compile.ts:917,927` (`position` & `endsWith("")`), and make `def.pattern` prototype-lazy (huge speedup on `z.string().endsWith("x")`, ≤0 B bundle).
2. **PR 4 (`z.templateLiteral` Linear-Time UTF-16 Thompson NFA)**: Implement 2-stage linear NFA (`MAX_STATES` cap, zero-alloc scratch buffers, +0 B on all 4 `zod-mini-*` fixtures); verify **0 divergences** across all 37 differential shapes + add 17-class ReDoS `<100ms` timing guards (classify any old-regex divergence as upstream bug candidate).
3. **PR 3b (Classic/Object/Literal/Wrapper V8 Fast-Mode & `-50%` Startup Sprint)**: `processJSONSchema` closure removal (-350 B classic gzip!), `ZodLiteral` V8 `fast` mode + 1-val fast path, `$ZodObject` `fast`-mode `def.shape` + dedup `normalizeDef`, `$ZodLazy`/`ZodDefault`/`ZodEnum` proto & fast `.check()`.
