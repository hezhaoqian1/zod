# HOURLY BRIEF — Zod v4 Lab (Huge-Input Hardening: Tuple & Record)

- **Updated**: 2026-11-29 01:08 +08:00 | **Branch**: `ai-lab/zod-perf-hardening` (base `d40c329`, `zod@4.6.7`)
- **Push Status**: 7 clean local commits (`c1628e5..HEAD`) awaiting local GitHub keyring refresh (`gh auth refresh -h github.com`).

## 1. Latest Commits Landed
| Commit | Scope | Key Verified Impact |
| :--- | :--- | :--- |
| `(HEAD)` | **Huge-Input `$ZodTuple`**: runtime `capSize` / `itemEnd` opt-tail parity / pre-sized rest / lazy `optinStart`/`optoutStart`/`proms` + `compile.ts` `generateSizeGate`, labeled tail block, `buildsValue=false` (`core/schemas.ts`, `core/compile.ts`) | Oversized `maxLength` 150k rest tuple **293× rt / 1,156× cmp** (`6.22ms → 0.0054ms`), wide optional-tail `W=500` **32× rt / 3.2× cmp** & parity fix (absent optional refine `1 → 0`), 150k rest **1.8–2.0×** (`validate` **4.3–5.5×**, `-99.8%` alloc), **`+0 B`** on all `zod-mini-{boolean,string,object,full}` & `classic-obj` (`+15–21 B/inst` tuple closure slots, `+290 B gz` standalone `mini-tuple` from `capSize`), 18 test files / 1,037 tests green |
| `3c3a015` | **PR 6a-1**: `$ZodObject` / `$ZodObjectJIT` / `normalizeDef` (`core/schemas.ts`, `-35` net LOC) | `zod-mini-object` **`-117 B gz`**, `z.object()` RAM `-199..200 B/inst`, `deepObject` `+55–74%`, `discUnion10` `+46–57%`, `array.objects1k` min `+18.7%`, 16/16 test files (1,089 tests) green, `dict-mode` 100% `fast` |
| `953cc98` | **FlatPick Depth Guard**: `core/util.ts` invariant comment + `tsc-type-equality-lock.test.ts` `N=52` guards | Proved `FlatPick` raises `TS2589` chain depth **5.4×** (`17 → 92` classic / `95` mini), locked with 15 guards, 0 errors, `+0 B` |

## 2. Current Focus (One Point Per Round)
- **Next Round**: `$ZodRecord` huge-input AOT compilation (`core/compile.ts`, **`+0 B` mini**): fix `looseRecord(z.string(), ...)` Symbol-key parse/validate correctness bug, thread `buildsValue` (`assertOnly`) through `generateRecordCheck` (`-15%..-29%` time, `-65%` alloc on 50k keys), and eliminate $O(K^2)$ `addConstant` / stack-overflow in exhaustive enum records (`K=4k: 248ms → <2ms`, rollback-safe reverse map + loop codegen).
- **Queued Single-Point Rounds**: (1) `core/errors.ts` huge-error formatting (`-42%..-49%` polymorphic `formatError`, `-20%..-31%` `treeifyError`/`prettifyError`, **`-27 B gz`**); (2) `pushUnionIssues` Symbol-key $O(N^2)$ hang (`1,887ms → 6.53ms`) + `schemas.ts:2509` & `classic/errors.ts:65` 150k stack-overflow loops; (3) `$ZodRecord` runtime huge-input (`schemas.ts:3383` `-1 B` regex short-circuit + cached `recordKeys` Set `-20%` on 50k enum + skip eager `finalizeIssue` under `abortEarly`).
