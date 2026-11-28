# HOURLY BRIEF — Zod v4 Lab (Huge-Input Hardening: Tuple, Record & Errors)

- **Updated**: 2026-11-29 01:52 +08:00 | **Branch**: `ai-lab/zod-perf-hardening` (base `d40c329`, `zod@4.6.7`)
- **Push Status**: 10 clean local commits (`c1628e5..HEAD`) awaiting local GitHub keyring refresh (`gh auth refresh -h github.com`).

## 1. Latest Commits Landed
| Commit | Scope | Key Verified Impact |
| :--- | :--- | :--- |
| `(HEAD)` | **Huge-Error Formatting (`core/errors.ts`, `-38` net LOC)**: replace `node()`/unconditional `defineProperty` with `setOwn`, unwrap `processError(issues, path)` + `joinPath`, single-pass `toDotPath` (`i > 0`) & zero-alloc `prettifyError` sort | Polymorphic 100k `formatError` **`-45.5%..-51.4%`**, `treeifyError` **`-41.4%..-48.4%`**, `prettifyError` **`-6.2%..-17.3%`** (`-39%..-70%` alloc), `flattenError` `-5.5%`; `mini-errors-all` **`-252 B min`**, `classic-rec` **`-57 B min / -3 B gz`**, `mini-bool +0 B`; 10 test files / 263 tests green |
| `a4069d2` | **Huge-Input `$ZodRecord` Runtime (`core/schemas.ts`)**: cache exhaustive `recordKeys` (reusing `values` directly when non-numeric), short-circuit `regexes.number.test`, lazy `proms` | `enum50k` **`-29.6%` cold / `-29.0%` warm** (`-64%` alloc), `enum3` **`-30.8%`**, `recStr 50k` `-7.0%..-7.6%`, `mini-bool +0 B` (`+26 B gz` `mini-record`) |
| `46341fe` | **Huge-Input `$ZodRecord` AOT (`core/compile.ts`)**: fix `looseRecord` Symbol bug, `assertOnly` across all record branches, $O(1)$ `addConstant` w/ rollback, hybrid `≤16` unroll / `>16` loop exhaustive enums | `compile.enum4k` **`-99.3%`** (`164ms → 1.21ms`), `loose.sym20k.parse` **`-50.7%`**, `validate.str50k` **`-32.0%`**, `validate.num50k` **`-17.0%`**, `parse.enum3` **`-12.9%`**, **`+0 B`** on all `zod-mini-*` |
| `2404ed0` | **Huge-Input `$ZodTuple`** (`core/schemas.ts`, `core/compile.ts`) | Oversized `maxLength` 150k rest **293× rt / 1,156× cmp**, wide opt-tail `W=500` **32× rt / 3.2× cmp** & absent-refine parity, 150k rest **1.8–2.0×** (`validate` **4.3–5.5×**, `-99.8%` alloc) |

## 2. Current Focus (One Point Per Round)
- **Next Round**: Fix two 150k-issue `RangeError` stack-overflow crashes (`schemas.ts:2509` `pushUnionIssues` & `classic/errors.ts:65` `ZodError.addIssues`) and the $O(N^2)$ Symbol-key bucketing hang in `pushUnionIssues` (`union([record, record])` with `Symbol()` keys: `N=2,000` `1,887ms → ~6ms`).
