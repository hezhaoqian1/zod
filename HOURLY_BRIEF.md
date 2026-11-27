# HOURLY BRIEF — Zod v4 Lab (Hour 3+ Report)

- **Updated**: 2026-11-28 02:02 +08:00 | **Branch**: `ai-lab/zod-perf-hardening` (base `d40c329`, `zod@4.6.7`)
- **Remote Push Target**: `github` (`https://github.com/hezhaoqian1/zod.git`), **never** `origin`, **never** `--no-verify`, **never** force-push. Every commit passes full real `.husky/pre-push` (**599/599 files, 8,495/8,495 tests, 0 Type Errors**) and pushes immediately.

## 1. Commits Landed & Pushed to `github`
| Commit | Scope | Key Verified Impact |
| :--- | :--- | :--- |
| `a5ccb68` | PR 0: Lab harness & 3-axes benchmarks | Baseline locked (`d40c329`) |
| `b4c44a5` | PR 1: `stringFormat` async/RegExp security & `compile.ts` soundness | Fixed `Promise<false>` bypass + `/g` `lastIndex`; `zod-mini-*` **-2..-9 B gz** |
| `bc220ca` | Lab startup bench + construction invariants + 37-shape diff-fuzzer + Win path fix | Fixed Windows `polyfill-collision` & `treeshake` esbuild path escaping |
| `0886034` | PR 2: Core construction & V8 `fast` mode (`core/{core,errors,schemas,util}.ts`) | Microbench 17/26 +11–45%, realworld cold startup +3.5–4.8% (import-dominated), **all 8/8 bundles smaller (-2..-22 B gz)** |
| `6dea4ee` | `attw --version` probe timeout 5s → 30s | Unblocked 599/599 green `.husky/pre-push` on Windows |
| `92cf648` | 17-class `templateLiteral` ReDoS probe + 273-schema `tsc-realworld` bench | `@zod/source` `tsc` baseline: `1,031,959` instantiations / `574 MB` / `4.73s` |
| `88350c0` | **PR 3a**: Compiled `endsWith`/`startsWith`/`includes` $O(N^2)$ ReDoS fix | Compiled `endsWith("!")` **N=20k: 297.17→0.39ms (770×)**, **N=50k: 1,839.38→0.065ms (28,298×)**; fixed `endsWith("")`, multiline & `includes(pos)`; **all 8/8 bundles `+0 B`** |
| *Landing now* | **PR 5a**: Exact `Equal<A, B>` type-equality lock (179 locks) + `tsc-realworld --built` | Consumer `.d.ts` baseline: `543,228` instantiations / `263 MB` / `1.96s` (`498ms` `getVariancesWorker` cascade); 179 strict `Equal` locks green before PR 5b |
| *Landing now* | **PR 4**: `z.templateLiteral` linear UTF-16 Thompson NFA (`core/template-nfa.ts`) | **All 8/8 bundles exact `+0 B`**, 38/38 diff-fuzz **0 divergences**, 17-class ReDoS crushed (see below) |

## 2. PR 4 Verified Three-Axes & 17-Class ReDoS Results
- **Architecture**: Dedicated zero-import internal module `packages/zod/src/v4/core/template-nfa.ts` (NOT exported from `core/index.ts`). Simple non-ReDoS patterns (0/1 non-nested quantifier, single `z.enum`) stay on native V8 `RegExp`; ReDoS-risky patterns route to lazy zero-alloc UTF-16 Thompson NFA shared with `compile.ts` (+0 B in `compile.ts`).
- **17-Class ReDoS Probe (`polyN=1000 / expN=26`, `88350c0` → PR 4)**:
  - `adj.number3` ($O(n^3)$, N=1,000): `225.42 ms → 0.185 ms` runtime (**1,218×**), `432.89 ms → 0.337 ms` compiled (**1,284×**)
  - `exp.nestedQuantifier` ($O(2^n)$, N=26): `318.08 ms → 0.005 ms` runtime (**63,616×**), `727.46 ms → 0.004 ms` compiled (**181,864×**)
  - `overlap.optionalStr`: `2.84 → 0.092 ms` (**30.8×**) / `5.55 → 0.163 ms` (**34.0×**); `overlap.union2`: **21.8× / 20.7×**
  - **Total across all 17 classes**: runtime `558.28 ms → 15.36 ms` (**36.3×**), compiled `1,190.21 ms → 20.90 ms` (**57.0×**)
  - **N=5,000 stress (`polyN=5000, expN=5000`)**: `adj.number3` `1.118 ms` rt / `2.207 ms` cmp; `exp.nestedQuantifier` `0.213 ms` rt / `0.490 ms` cmp!
- **Differential Fuzzing**: `lab-tests/template-literal-diff-fuzz.test.ts` **38/38 passed, 0 divergences** across 37 tricky shapes × 2,630+ strings (runtime, strict AOT compiled, `zod/mini`).
- **Red-Team Catches Fixed Before Merge**: `reviewer-agent` caught two $O(2^N)$ classifier bypasses in `needsLinearMatcher` (`((a|aa))+!` missing upward `grpAlt` propagation, and 25× chained `z.union([z.literal("a"), z.literal("aa")])` quantifier-free alternations) — both closed + regression-tested!
- **Bundle Size (`compare.ts --strict`, ALL 8/8 fixtures)**: **exact `+0 B` min / `+0 B` gzip9** across `zod-mini-{boolean,string,object,full}` (`2,983 / 3,354 / 4,598 / 4,596 B`) AND `zod-{boolean,string,object,full}` (`19,237 / 23,288 / 27,452 / 27,450 B`). Opt-in `template-nfa.ts` standalone cost when `templateLiteral` IS used: `3,318 B` gz9.

## 3. Next Priority — PR 5b & PR 5c (TypeScript `tsc` Speed & Instantiation Reduction)
- **Dual Baseline Locked (`tsc-realworld`, 306 schemas, 0 TS errors)**:
  - `@zod/source`: `1,031,959` instantiations / `268,997` types / `574 MB` / `4.73s` check
  - `--built` consumer `.d.ts` (`skipLibCheck: true`): `543,228` instantiations / `121,901` types / `263 MB` / `1.96s` check
- **PR 5b (Phase 1 — Est. -45% to -55% `--built` check time & -45% to -60% instantiations, +0 B runtime/bundle)**:
  1. `ZodType.refine` (`classic/schemas.ts:108-111`): replace self-referential `this & ZodType<R, core.input<this>>` (causing depth-8 recursion & 75–93% of router check time) with method-free `$ZodNarrowed<out R>` (`{ _zod: { output: R }; _output: R }`).
  2. Add explicit `out` variance annotations on covariant classic/core/mini wrappers + `ZodError` / `ZodSafeParseResult` (eliminates `498.3 ms` `getVariancesWorker` cascade; preserves `ZodCodec` lock!).
- **PR 5c (Phase 2)**: Single-pass `pick`/`omit`/`Extend` (drop redundant `util.Flatten`/`Writeable`), dedup `$ZodObjectInternals`, fast-path empty `Extra`, and direct `T["_zod"]["output"|"input"]` on constrained types.
- **Hard Gate**: All **179 `Equal<A, B>` locks** + full `vitest --typecheck` + `attw.test.ts` + both `@zod/source` and `--built` diagnostics reported!
