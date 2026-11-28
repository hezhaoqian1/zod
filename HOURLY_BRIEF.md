# HOURLY BRIEF — Zod v4 Lab (Hour 5 Report)

- **Updated**: 2026-11-28 05:43 +08:00 | **Branch**: `ai-lab/zod-perf-hardening` (base `d40c329`, `zod@4.6.7`)
- **Remote Push Target**: `github` (`https://github.com/hezhaoqian1/zod.git`), **never** `origin`, **never** `--no-verify`, **never** force-push. Every pushed commit passed full real `.husky/pre-push` (**599/599 files, 8,495/8,495 tests, 0 Type Errors**).
- **Note**: A transient API region error (`FAILED_PRECONDITION 400`) paused execution from `04:16` to `05:41` (+08:00); resumed cleanly at `05:41`.

## 1. Commits Landed & Pushed to `github` (11 Total; Latest 4 Highlighted)
| Commit | Scope | Key Verified Impact |
| :--- | :--- | :--- |
| `50f76ed` | **PR 5a**: `lab-tests/tsc-type-equality-lock.test.ts` + `tsc-realworld --built` | Locked **179 strict `Equal<A, B>`** invariants across 306 schemas; added consumer `--built` `.d.ts` (`skipLibCheck: true`) benchmark (`6 files, +1022/-3`) |
| `44b5e8a` | **PR 4**: `z.templateLiteral` linear UTF-16 Thompson NFA (`core/template-nfa.ts`) | **All 8/8 bundles exact `+0 B`**, 38/38 diff-fuzz **0 divergences**, 17-class ReDoS: `adj.number3` **1,218× rt / 1,284× cmp**, `exp.nestedQuantifier` **63,616× rt / 181,864× cmp**, total **36.3× rt / 57.0× cmp** (`5 files, +836/-51`) |
| `44597d3` | **PR 5a+**: `lab-tests/tsc-variance-assignability-lock.test.ts` + `tsconfig.built.json` | Locked **68 assignability/variance assertions** (38 positive + 30 `@ts-expect-error` negative + 14 ecosystem: tRPC, `zodResolver`, Standard Schema V1) in BOTH `@zod/source` & built `.d.ts` (`4 files, +473/-2`) |
| `a0ef7c6` | **PR 5b**: Surgical hot-cascade `out` variance annotations (`4 files, +21/-19`) | Consumer `--built` `.d.ts` (3-run median): Instantiations `291,654 → 209,991` (**-28.0%**), Types `72,001 → 43,748` (**-39.2%**), RAM `224.4 → 168.2 MB` (**-25.0%**), Check `1.32s → 1.02s` (**-22.7%**; `common.ts` `866 → 312.6ms` **-64%**, `extend-depth.ts` `93.4 → 52.0ms` **-44%**); **0/247 lock changes**; **all 8/8 bundles `+0 B`** |

*(Earlier pushed commits: `a5ccb68` PR 0 harness, `b4c44a5` PR 1 `stringFormat` security `-2..-9 B`, `bc220ca` startup bench/diff-fuzzer/Win path fix, `0886034` PR 2 construction `-2..-22 B` + V8 fast mode, `6dea4ee` `attw` probe timeout, `92cf648` ReDoS probe + `tsc-realworld`, `88350c0` PR 3a compiled `endsWith` ReDoS **28,298×** at `+0 B`.)*

## 2. Red-Team & Fuzzer Interceptions
- **Unablated 150-interface `out` + `$ZodNarrowed` draft (blocked before merge)**: Caught by `reviewer-agent` + `_n21` `@ts-expect-error` lock — unsound `ZodRecord<out Key>` & `ZodMiniTuple<out T>`, tripled `DepthLimit` hits (`87 → 273`), and regressed `@zod/source` check time `+42.4%`. Abandoned in favor of surgical 4-file PR 5b (`a0ef7c6`).
- **`templateLiteral` `needsLinearMatcher` bypasses (closed in `44b5e8a`)**: `reviewer-agent` caught nested group alternation (`((a|aa))+!`) and 25× chained `z.union([z.literal("a"), z.literal("aa")])` $O(2^K)$ bypasses — fixed + regression-tested with **38/38 diff-fuzz 0 divergences**.
- **`tsserver-bench.ts` IDE benchmark methodology (approved after 4 fixes)**: `reviewer-agent` caught tautological `AppRouterInputs`/`AppRouterOutputs` hovers, explicit-annotation `JsonValueSchema` hover, pre-warmed `ordersCreate.input.` completion, and `Zod*<any` guard — all 4 fixed & approved (`VERDICT: APPROVE`), ready to commit.
- **Confirmed live bugs on HEAD (queued for immediate fix-first pass)**: `S4` (`mini/schemas.ts:75-89` `.check()` eager getter freeze via `{ ...def }`), `S5/E1` (4 crashes: circular `$ZodError.message`, `stringifyPrimitive(Symbol)`, `locales/en.ts:117` Symbol union option, `treeifyError` Symbol path on Array), `S3` (`compile.ts:657-665` `generatePropertyCheck` uncached TOCTOU + `== null` + Symbol key).

## 3. Bundle Size Invariant (All 8/8 Fixtures Strictly Below Baseline `d40c329`)
- `zod-mini-{boolean,string,object,full}`: `2,983 / 3,354 / 4,598 / 4,596 B` gz9 (**-19 to -26 B** vs `d40c329`, **+0 B** across PR 3a/4/5b)
- `zod-{boolean,string,object,full}`: `19,237 / 23,288 / 27,452 / 27,450 B` gz9 (**-13 to -22 B** vs `d40c329`, **+0 B** across PR 3a/4/5b)

## 4. Next-Hour Execution Plan (Post 04:52 Audit & 05:22 Steering)
1. **Immediate Fix-First Gate (04:52 Directive)**: Complete `reviewer-agent`'s mandatory deep audit across all recent commits + PR 5c WIP (`≥3` real bugs with exact `file:line`), write minimal dense regression tests, fix all findings cleanly, re-pass `reviewer-agent` `VERDICT: APPROVE`, and push to `github`.
2. **Finish TypeScript + IDE `tsserver` Track (PR 5c / PR 5d)**: Commit approved `tsserver-bench.ts`, capture clean BEFORE/AFTER `quickinfo` (hover) & `completionInfo` (autocomplete) + dual-mode `tsc` numbers (`@zod/source` & `--built`), land only high-ROI ablated wins (including PR 5d `ZodType.refine` `unknown extends R` short-circuit targeting `329ms` `api-router` + `43.6ms` `z.lazy`), push after every commit.
3. **Next-Hour Core Track (05:22 Directive — Hard Gate: ≥10% Verified Speedup & ≤0 B Bundle Bloat, 100% `issue.path` Compat)**:
   - **Track A (Runtime Hot-Path Allocation Reduction)**: Large Array / Deep Object / Discriminated Union parse & AOT hot-path allocation cuts (`hot-paths.ts` ≥10% speedup, `≤ 0 B` gzip).
   - **Track B (Type-Runtime Consistency & JSON Schema Round-Trip)**: Complex `transform`/`pipe`/`lazy` static-vs-runtime parity (`T1–T5`) + `toJSONSchema`↔`fromJSONSchema` round-trip hardening (`F1–F2`, `S7`) + `S3/S4/S5` runtime hardening.
