# ROADMAP — Zod v4 Construction Performance & Security Hardening Lab

Branch: `ai-lab/zod-perf-hardening` (base commit: `d40c329`, Zod `4.6.7`)

Governed by the **Three Axes** (Runtime/Construction performance, Memory footprint / V8 fast mode, Bundle size ≤ 0 B delta on `zod/mini` ceilings), **Single Heavy-Task Lock** (`--maxWorkers=2`), and **Red-Team Gate** (`reviewer-agent` `APPROVE`).

## Reprioritized Execution Queue (2026-11-27 16:33 Human Pivot)

| PR | Status | Track | Scope & Target Metrics |
| :--- | :--- | :--- | :--- |
| **PR 0** | `APPROVED` (committing now) | Lab Harness | Approved benchmark & security/type/JSON-Schema harness (`lab-benchmarks/`, `lab-tests/`, tracking docs). Tooling frozen — no further polish. |
| **PR 1** | `FINALIZING` (committing next) | Critical Security (`S1`) | Fix `z.stringFormat()` async `Promise<false>` bypass, `/g`/`/y` `lastIndex`, `compile.ts` `definite` soundness (`REGEX_FORMAT` + `PURE_OVERWRITE`), Node 24 unhandled rejection silencing — strictly **≤ 0 B** on `zod-mini-*`. |
| **PR 2** | `PRIORITY #1A` | **Schema Construction -50% (Core & Checks)** | Attack `$constructor` / `$ZodType` / `clone` / `mergeDefs` / `$ZodCheckIncludes`/`StartsWith`/`EndsWith` lazy pattern / `memoizer.attach` deferred overhead / `$ZodObject` double `normalizeDef` & dead `optionalKeys` Set. Target: **≥50% faster** `z.string().endsWith("x")`, `.min().max()`, `z.string()`, `z.object()`, `mini` schemas with **≤ 0 B** bundle delta! |
| **PR 3** | `PRIORITY #1B` | **Schema Construction -50% & V8 Fast Mode (Classic Surface)** | Fix `ZodLiteral` V8 dictionary mode (`1,640 B` → `~700 B`, `fast` on 2nd inst) & duplicate `Set`; migrate own-property closures (`unwrap`, `removeDefault`, `removeCatch`, `min`, `max`, `mime`, `extract`, `exclude`) across wrappers/collections/`ZodEnum` to prototype; verify via `surface-diff.ts` + `dict-mode.ts` + `schema-footprint.ts` + realistic startup construction bench (**≥50% total construction reduction**, **≤ 0 B** bundle!). |
| **PR 4** | `PRIORITY #2` | **ReDoS Elimination (`templateLiteral` $O(n^3)$ + compiled `endsWith`/`includes`)** | Fix `z.templateLiteral` $O(n^3)$ / $O(n^2)$ ReDoS on adjacent numeric / overlapping parts (`core/schemas.ts:4829-4876`) AND eliminate compiled `endsWith` $O(N^2)$ ReDoS + `includes({position})` `\n` divergence (`core/compile.ts:766-920`, native `.startsWith()`/`.endsWith()`/`.includes()`). |
| **PR 5** | `QUEUED` | Hot-Path Parse Alloc Cuts | `$ZodRecord` regex ordering & `getOwnPropertyNames`+`Symbols`, lazy `proms` across containers, lazy `results` in `$ZodUnion`, fast-path `handleIntersectionResults`/`handlePipeResult`, cached `$ZodTuple` `optinStart`/`optoutStart`, `isLuhnAlgo` & redundant `Number.isNaN` cleanup (retain ONLY changes ≥10% faster with ≤0 B bundle). |
| **PR 6** | `QUEUED` | Type-Runtime Consistency & Fuzz Hardening | `S4` (`zod/mini` `.check()` getter leak), `S5/E1` (Symbol & cyclic `error.message` crashes), `T1–T5` (`$ZodIntersection` runtime `optin`/`optout`, `$ZodTuple` `rest` `optinStart`, `$ZodLazy` `values`, `getDiscriminatedOption` input, `MakeReadonly` tuples), `S3` (`compile.ts` property TOCTOU + `lazy` async crash). |
| **PR 7** | `QUEUED` | JSON Schema Round-Trip & JWT Hardening | `F1` (typeless `allOf` constraints), `F2` (`record(enum)` `required`), `S7` (`fromJSONSchema` array bounds, `patternProperties`+`additionalProperties`, cyclic `$ref`, `toJSONSchema` unserializable defaults), `S6` (`isValidJWT`). |
