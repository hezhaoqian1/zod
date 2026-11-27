# ROADMAP — Zod v4 Construction Performance & Security Hardening Lab

Branch: `ai-lab/zod-perf-hardening` (base commit: `d40c329`, Zod `4.6.7`) | Push target: `github` (`hezhaoqian1/zod`, never `origin`, never `--no-verify`).

Governed by the **Three Axes** (Runtime/Construction performance, Memory footprint / V8 fast mode, Bundle size ≤ 0 B delta on `zod/mini` ceilings), **Single Heavy-Task Lock** (`--maxWorkers=2`), **Small Atomic Commits** (push after every commit), and **Red-Team Gate** (`reviewer-agent` `APPROVE`).

## Execution Queue (Updated 2026-11-27 21:25)

| PR | Status | Track | Scope & Target Metrics |
| :--- | :--- | :--- | :--- |
| **PR 0** | `LANDED` (`a5ccb68`) | Lab Harness | Benchmark & security/type/JSON-Schema harness (`lab-benchmarks/`, `lab-tests/`, tracking docs). |
| **PR 1** | `LANDED` (`b4c44a5`) | Critical Security (`S1`) | Fix `z.stringFormat()` async `Promise<false>` bypass, `/g`/`/y` `lastIndex`, `compile.ts` `definite` soundness, Node 24 unhandled rejections (`-2` to `-9 B` gzip on `zod-mini-*`). |
| **PR 2a** | `LANDING NOW` | Lab Suite + Win Tests | `lab-benchmarks/startup-realworld.ts` (351 nodes), `lab-tests/construction-invariants.test.ts`, `lab-tests/template-literal-diff-fuzz.test.ts` (37 shapes), + 2-line Windows path-escaping fix in `polyfill-collision.test.ts` & `treeshake.test.ts` so `.husky/pre-push` passes natively. |
| **PR 2b** | `LANDING NOW` | Core Construction & V8 Fast Mode | Shared `zodProto.version`, check-less `$ZodType` zero-alloc `deferred`/`checks`, `defineLazyInternal` `lazyStack` V8 `fast`-mode fix, `errors.ts` `/*@__PURE__*/`. **8/8 bundles smaller (`-2` to `-22 B` gzip)**, `startup-realworld` `-5.3 KB` heap & `+3.5%` coldBuild, `construct-bench` 17/26 `PASS_GATE` (`+23.7%` 50-schema startup). |
| **PR 3a** | `NEXT (STANDALONE)` | **`endsWith`/`startsWith`/`includes` ReDoS + Lazy `def.pattern`** | Eliminate compiled $O(N^2)$ ReDoS (`S2`), fix latent `compile.ts:917,927` (`includes` `position` & `endsWith("")` `slice(-0)` bugs), prototype-lazy `def.pattern` for massive `z.string().endsWith("x")` construction speedup at ≤ 0 B bundle. |
| **PR 4** | `NEXT` | **`z.templateLiteral` Linear UTF-16 Thompson NFA** | 2-stage linear NFA (`MAX_STATES` cap, zero-alloc scratch buffers, +0 B on all 4 `zod-mini-*` fixtures, `compile.ts` shared `matcher`). **0 divergences** across all 37 diff-fuzz shapes + 17-class ReDoS `<100ms` timing tests (record any old-engine bug as upstream PR candidate). |
| **PR 3b** | `QUEUED` | **Classic/Object/Literal/Wrapper `-50%` Startup Sprint** | `processJSONSchema` closure elimination (`-350 B` classic gzip!), `ZodLiteral` V8 `fast` mode + 1-val fast path, `$ZodObject` `fast`-mode `def.shape` + dedup `normalizeDef` + drop dead `optionalKeys`, `$ZodLazy`/`ZodDefault`/`ZodEnum` proto & fast `.check()`. Target: **≥50% total construction reduction** on `startup-realworld` & `construct-bench` at **≤ 0 B** bundle. |
| **PR 5** | `QUEUED` | Hot-Path Parse Alloc Cuts | `$ZodRecord` regex ordering & `getOwnPropertyNames`+`Symbols`, lazy `proms`/`results`, fast-path `handleIntersectionResults`/`handlePipeResult`, cached `$ZodTuple` `optinStart`, `isLuhnAlgo` & redundant `Number.isNaN` (retain ONLY ≥10% faster with ≤0 B bundle). |
| **PR 6** | `QUEUED` | Type-Runtime Consistency & Fuzz Hardening | `S4` (`zod/mini` `.check()` getter leak), `S5/E1` (Symbol & cyclic `error.message`), `T1–T5`, `S3` (`compile.ts` property TOCTOU + `lazy` async crash). |
| **PR 7** | `QUEUED` | JSON Schema Round-Trip & JWT Hardening | `F1` (`allOf`), `F2` (`record(enum)` `required`), `S7` (`fromJSONSchema`/`toJSONSchema`), `S6` (`isValidJWT`). |
