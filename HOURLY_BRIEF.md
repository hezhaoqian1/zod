# HOURLY BRIEF — Zod v4 Lab (Hour 1 Report)

- **Updated**: 2026-11-27 13:30 +08:00 | **Branch**: `ai-lab/zod-perf-hardening` (base `d40c329`, `zod@4.6.7`)
- **Commits Landed (Hour 1)**: **0 committed** (PR 0 lab harness in red-team review; PR 1 core fix `+56/-26` across 3 files ready for bundle trim + review).

## 1. Diff & Verification Status
- **Working Tree**: `packages/zod/src/v4/core/{api,compile,schemas}.ts` (`+56/-26` for PR 1); new `lab-benchmarks/{hot-paths,three-axes}.ts`, `lab-tests/{security-fuzz,type-runtime-consistency,error-jsonschema-roundtrip}.test.ts` + `tsconfig.json`.
- **Tests**: Native suite **8,475 passed / 0 Type Errors** (compile-mode + tsc); new `lab-tests/` **50/50 passed / 0 Type Errors** (Biome 0 errors, `check:comments` 0 errors, `madge` 0 cycles).
- **Baseline Benchmarks (`hot-paths.ts`, 59 cases, `gc=true`)**:
  - `deepObject.parse`: 296.9 ns runtime / 77.3 ns compiled (mini: 1.16 µs)
  - `array.objects1k`: 14.82 µs runtime / 5.41 µs compiled; `array.primitives10k`: 100.84 µs / 14.01 µs
  - `discUnion10`: 52–100 ns runtime / 7.4–9.7 ns compiled; `union5` last: 573 ns runtime
  - `record.stringNumber50`: 6.03 µs runtime / 4.62 µs compiled; `stringCheck.creditCard`: 495 ns
  - `construct`: `z.string().endsWith("x")` 5.40 µs (2,580 B); `z.literal("a")` 1,640 B (V8 dict-mode!)
- **Bundle Size (`@zod/source` gzip9)**: `zod-mini-boolean` 3,009 B (built 3,056 B vs ceiling 3,062 B), `zod-mini-string` 3,378 B, `zod-mini-object` 4,618 B, `zod-object` 27,375 B.

## 2. Red-Team & Fuzzer Catches (Hour 1)
- **Bundle Bloat Blocked Pre-Commit**: `three-axes.ts` caught `+11 B` gzip on `zod-mini-boolean` from `_.catch(() => {})` in `$ZodType` (`schemas.ts:255`) — trimming before PR 1 review to hold 0 B delta!
- **Security & ReDoS**: `S1` `z.stringFormat` async `Promise<false>` silent bypass + `/g` `lastIndex` + `compile.ts` `definite` bug (**PR 1**); `S2` compiled `endsWith` $O(N^2)$ ReDoS & `includes({position})` `\n` divergence (**PR 2**); `S3` `compile.ts` property getter TOCTOU bypass & `lazy` async crash; `S4` `zod/mini` `.check()` getter leak; `F3` `z.templateLiteral` adjacent `z.number()` $O(n^3)$ ReDoS (271ms on 500 chars); `S5/E1` Symbol & cyclic `reportInput` crashes.
- **Type-Runtime & JSON Schema Bugs**: `T1` `$ZodIntersection` missing runtime `optin`/`optout`; `T2` `$ZodTuple` `rest` skips `optinStart`; `T3` `$ZodLazy` omits `values` (breaks exhaustive `record`); `T4` `getDiscriminatedOption` reads `output` vs `input`; `T5` `MakeReadonly` breaks empty/optional tuples; `F1` `fromJSONSchema` drops typeless `allOf` constraints; `F2` `fromJSONSchema` drops `required` on `record(enum)`.
- **Prototype Pollution**: 0 leaks found across all 8 schema families (`object`, `strictObject`, `looseObject`, `record`, `looseRecord`, `intersection`, `discriminatedUnion`, `fromJSONSchema`, classic + compiled + mini).

## 3. Hour 2 Execution Plan (Aligned With Human Directive)
- **Hard Gate**: Perf PRs MUST prove **≥10% speedup** on target workload AND **≤0 B bundle delta**; 100% `issue.path` compatibility; `--maxWorkers=2` & single heavy-task lock.
- **Immediate Sequence**: Land **PR 0** (lab harness) & **PR 1** (S1 security, 0 B mini delta) → **PR 2** (compiled `endsWith`/`includes`/`startsWith` ReDoS fix + ≥5× speedup) → **PR 3** (Object/Array/Record/Union/Intersection/Pipe/Tuple hot-path alloc cuts + memory & bundle shrink) → **PR 4** (`T1–T5` type-runtime + `F1–F2`/`S4–S5` JSON Schema & fuzz fixes).
