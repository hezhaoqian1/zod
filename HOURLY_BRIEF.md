# HOURLY BRIEF — Zod v4 Lab (Huge-Input Hardening -> Multi-Param Tuple Type Inference)

- **Updated**: 2026-11-29 02:04 +08:00 | **Branch**: `ai-lab/zod-perf-hardening` (base `d40c329`, `zod@4.6.7`)
- **Push Status**: 11 clean local commits (`c1628e5..HEAD`) awaiting local GitHub keyring refresh (`gh auth refresh -h github.com`).

## 1. Latest Commits Landed
| Commit | Scope | Key Verified Impact |
| :--- | :--- | :--- |
| `(HEAD)` | **Huge-Input Union & `addIssues` Hardening (`core/schemas.ts`, `classic/errors.ts`)**: loop-push `shared` & `addIssues` (fixing 150k `RangeError` stack overflows), per-call Symbol-ID bucketing + single-pass `hits` + option-0 bucket skip in `pushUnionIssues` | Fixes 2 real `RangeError` crashes at 150k issues (`union150k` `492ms CRASH → 407ms OK`, `addIssues150k` `CRASH → 103ms OK`); 2k distinct `Symbol("k")` union records **`1,035ms → 12.4ms` (`83.5×`)**; `mini-bool`/`mini-record` **`+0 B`** (`mini-union +151 B gz`); 7 test files / 233 tests green |
| `01ebb1c` | **Huge-Error Formatting (`core/errors.ts`, `-38` net LOC)**: `setOwn`, unwrapped `processError` + `joinPath`, single-pass `toDotPath` (`i > 0`) | Polymorphic 100k `formatError` **`-45.5%..-51.4%`**, `treeifyError` **`-41.4%..-48.4%`**, `prettifyError` **`-6.2%..-17.3%`** (`-39%..-70%` alloc); `mini-errors-all` **`-252 B min`**, `classic-rec` **`-57 B min / -3 B gz`** |
| `a4069d2` | **Huge-Input `$ZodRecord` Runtime (`core/schemas.ts`)** | `enum50k` **`-29.6%` cold / `-29.0%` warm** (`-64%` alloc), `enum3` **`-30.8%`**, `recStr 50k` `-7.0%..-7.6%`, `mini-bool +0 B` |
| `46341fe` | **Huge-Input `$ZodRecord` AOT (`core/compile.ts`)** | Fixed `looseRecord` Symbol bug, `assertOnly` across all record branches, `compile.enum4k` **`-99.3%`**, `loose.sym20k` **`-50.7%`**, `validate.str50k` **`-32.0%`**, `parse.enum3` **`-12.9%`**, `zod-mini-* +0 B` |
| `2404ed0` | **Huge-Input `$ZodTuple` (`core/schemas.ts`, `core/compile.ts`)** | Oversized `maxLength` 150k rest **293× rt / 1,156× cmp**, wide opt-tail `W=500` **32× rt / 3.2× cmp** & absent-refine parity, 150k rest **1.8–2.0×** (`validate` **4.3–5.5×**, `-99.8%` alloc) |

## 2. Current Focus (One Point Per Round)
- **Active**: Profile and optimize TypeScript inference cost of multi-parameter `z.tuple(...)` (`$InferTupleInputType`, `$InferTupleOutputType`, `TupleInput`, `TupleOutput`, `.rest()`, `.partial()`, classic & mini overloads) under full type-equality + variance locks, reporting both `@zod/source` and consumer `--built` (`.d.ts`) metrics.
