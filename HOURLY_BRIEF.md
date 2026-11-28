# HOURLY BRIEF — Zod v4 Lab (Huge-Input Hardening: Tuple & Record)

- **Updated**: 2026-11-29 01:32 +08:00 | **Branch**: `ai-lab/zod-perf-hardening` (base `d40c329`, `zod@4.6.7`)
- **Push Status**: 8 clean local commits (`c1628e5..HEAD`) awaiting local GitHub keyring refresh (`gh auth refresh -h github.com`).

## 1. Latest Commits Landed
| Commit | Scope | Key Verified Impact |
| :--- | :--- | :--- |
| `(HEAD)` | **Huge-Input `$ZodRecord` AOT (`core/compile.ts`)**: fix `looseRecord(z.string(), ...)` Symbol bug, thread `buildsValue` (`assertOnly`) across all record branches, $O(1)$ `addConstant` w/ lockstep `compileChild` rollback, hybrid unroll `≤16` / loop `>16` exhaustive enums | Fixes wrong `validate`/`union` on `looseRecord` symbols (`false → true`); `compile.enum4k` **`-99.3%`** (`164ms → 1.21ms`, `30.2 → 1.17 MB`), `loose.sym20k.parse` **`-50.7%`**, `validate.str50k` **`-32.0%`**, `validate.num50k` **`-17.0%`**, `parse.enum3.x50k` **`-12.9%`** (monomorphic literal ICs preserved), **`+0 B`** on all `zod-mini-*` bundles (`+269 B gz` opt-in `compile`), 13 test files / 964 tests green |
| `2404ed0` | **Huge-Input `$ZodTuple`** (`core/schemas.ts`, `core/compile.ts`) | Oversized `maxLength` 150k rest tuple **293× rt / 1,156× cmp**, wide opt-tail `W=500` **32× rt / 3.2× cmp** & absent-refine parity fix, 150k rest **1.8–2.0×** (`validate` **4.3–5.5×**, `-99.8%` alloc), **`+0 B`** on `zod-mini-{boolean,string,object,full}` & `classic-obj` |
| `3c3a015` | **PR 6a-1**: `$ZodObject` / `$ZodObjectJIT` / `normalizeDef` (`core/schemas.ts`, `-35` net LOC) | `zod-mini-object` **`-117 B gz`**, `z.object()` RAM `-199..200 B/inst`, `deepObject` `+55–74%`, `discUnion10` `+46–57%`, `dict-mode` 100% `fast` |

## 2. Current Focus (One Point Per Round)
- **Next Round**: `$ZodRecord` runtime huge-input hardening (`core/schemas.ts`): short-circuit `regexes.number.test(key)` on passing string keys (`-1 B gz`, `-9.4%` `num50k` / `-4.5%` `str50k`), lazily cache `recordKeys` Set on exhaustive enum records (eliminating ~20% / `13.4ms` per-parse Set rebuild on 50k keys), and skip eager `util.finalizeIssue` on `invalid_key` under `ctx?.abortEarly` (`validate()` contract parity).
- **Queued Single-Point Rounds**: (1) `core/errors.ts` huge-error formatting (`-42%..-49%` polymorphic `formatError`, `-20%..-31%` `treeifyError`/`prettifyError`, **`-27 B gz`**); (2) `pushUnionIssues` Symbol-key $O(N^2)$ hang (`1,887ms → 6.53ms`) + `schemas.ts:2509` & `classic/errors.ts:65` 150k stack-overflow loops.
