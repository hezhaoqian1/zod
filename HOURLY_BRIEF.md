# HOURLY BRIEF — Zod v4 Lab (Huge-Input Hardening: Tuple, Record & Errors)

- **Updated**: 2026-11-29 01:45 +08:00 | **Branch**: `ai-lab/zod-perf-hardening` (base `d40c329`, `zod@4.6.7`)
- **Push Status**: 9 clean local commits (`c1628e5..HEAD`) awaiting local GitHub keyring refresh (`gh auth refresh -h github.com`).

## 1. Latest Commits Landed
| Commit | Scope | Key Verified Impact |
| :--- | :--- | :--- |
| `(HEAD)` | **Huge-Input `$ZodRecord` Runtime (`core/schemas.ts`)**: lazily cache exhaustive `recordKeys` Set (reusing `values` directly when non-numeric), short-circuit `regexes.number.test(key)` on passing keys, lazy `proms` | `enum50k.cold` **`-29.6%`**, `enum50k.warm` **`-29.0%`** (`-64%` alloc), `enum3.x20k` **`-30.8%`**, `recStr.str50k/numStr50k` **`-7.0%..-7.6%`**, `z.record()` RAM `+8.1 B/inst`, **`+0 B`** on `zod-mini-{boolean,string,object}` (`+26 B gz` / `+64 B min` `mini-record`), 13 test files / 636 tests green |
| `46341fe` | **Huge-Input `$ZodRecord` AOT (`core/compile.ts`)**: fix `looseRecord` Symbol bug, `assertOnly` across all record branches, $O(1)$ `addConstant` w/ rollback, hybrid `≤16` unroll / `>16` loop exhaustive enums | `compile.enum4k` **`-99.3%`** (`164ms → 1.21ms`), `loose.sym20k.parse` **`-50.7%`**, `validate.str50k` **`-32.0%`**, `validate.num50k` **`-17.0%`**, `parse.enum3` **`-12.9%`**, **`+0 B`** on all `zod-mini-*` |
| `2404ed0` | **Huge-Input `$ZodTuple`** (`core/schemas.ts`, `core/compile.ts`) | Oversized `maxLength` 150k rest **293× rt / 1,156× cmp**, wide opt-tail `W=500` **32× rt / 3.2× cmp** & absent-refine parity, 150k rest **1.8–2.0×** (`validate` **4.3–5.5×**, `-99.8%` alloc), **`+0 B`** on `zod-mini-{boolean,string,object,full}` & `classic-obj` |

## 2. Current Focus (One Point Per Round)
- **Next Round**: `core/errors.ts` huge-error formatting (`formatError`, `treeifyError`, `flattenError`, `toDotPath`, `prettifyError`): eliminate polymorphic `node(obj, key, make)` closure + wrapper `{ issues }` allocations + path copies, and single-pass `toDotPath` (`i > 0`) — projected **`-42%..-49%`** polymorphic `formatError`, **`-20%..-31%`** `treeifyError`/`prettifyError`, **`-37%..-59%`** alloc, **`-27 B gz`** negative bundle delta.
- **Queued Single-Point Round**: `pushUnionIssues` Symbol-key $O(N^2)$ hang (`1,887ms → 6.53ms`) + `schemas.ts:2509` & `classic/errors.ts:65` 150k stack-overflow loops.
