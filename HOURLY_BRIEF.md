# HOURLY BRIEF — Zod v4 Lab (Multi-Param Tuple Inference -> Large-Key Record Overhead)

- **Updated**: 2026-11-29 03:03 +08:00 | **Branch**: `ai-lab/zod-perf-hardening` (base `d40c329`, `zod@4.6.7`)
- **Push Status**: 12 clean local commits (`c1628e5..HEAD`) awaiting local GitHub keyring refresh (`gh auth refresh -h github.com`).

## 1. Latest Commits Landed
| Commit | Scope | Key Verified Impact |
| :--- | :--- | :--- |
| `(HEAD)` | **Multi-Param `$ZodTuple` Type Inference (`core/schemas.ts`, `lab-tests/tsc-type-equality-lock.test.ts`)**: skip null-rest spread, covariant naked-`T` O(1) all-required & all-optional fast paths, 4-way chunked tail recursion | Lifts `TS2589` ceiling past `N=60` (`opt60x1`/`partial60x1`: `TS2589 → OK` in both `--built` and `@zod/source`); `opt40x25` **`-53.5%` inst** (`--built`) / **`-54.6%`** (`@zod/source`); `partial40x25` **`-48.0%`** / **`-49.0%`**; `mixDef_35x25` **`-33.9%`** / **`-35.4%`**; `mixH_40x25` **`-30.1%`** / **`-31.6%`**; `req30x25` **`-10.4%`**; tradeoff: `mix2_30x25` `+27.9%` / `+24.8%`; `+0 B` runtime bundle & memory; 300+ locks green in both modes |
| `cc34642` | **Huge-Input Union & `addIssues` Hardening (`core/schemas.ts`, `classic/errors.ts`)** | Fixes 2 real `RangeError` crashes at 150k issues (`union150k` `492ms CRASH → 407ms OK`, `addIssues150k` `CRASH → 103ms OK`); 2k distinct `Symbol("k")` union records **`1,035ms → 12.4ms` (`83.5×`)**; `mini-bool`/`mini-record` **`+0 B`** |
| `01ebb1c` | **Huge-Error Formatting (`core/errors.ts`, `-38` net LOC)** | Polymorphic 100k `formatError` **`-45.5%..-51.4%`**, `treeifyError` **`-41.4%..-48.4%`**, `prettifyError` **`-6.2%..-17.3%`** (`-39%..-70%` alloc); `mini-errors-all` **`-252 B min`** |
| `a4069d2` | **Huge-Input `$ZodRecord` Runtime (`core/schemas.ts`)** | `enum50k` **`-29.6%` cold / `-29.0%` warm** (`-64%` alloc), `enum3` **`-30.8%`**, `recStr 50k` `-7.0%..-7.6%`, `mini-bool +0 B` |
| `46341fe` | **Huge-Input `$ZodRecord` AOT (`core/compile.ts`)** | Fixed `looseRecord` Symbol bug, `assertOnly` across all record branches, `compile.enum4k` **`-99.3%`**, `loose.sym20k` **`-50.7%`**, `validate.str50k` **`-32.0%`**, `parse.enum3` **`-12.9%`**, `zod-mini-* +0 B` |

## 2. Current Focus (One Point Per Round)
- **Active**: Profile and optimize `z.record` (`record`, `partialRecord`, `looseRecord`) overhead under large key counts (TypeScript type inference across `K = 100..2,000` enum/literal/union keys in both `@zod/source` and `--built` `.d.ts`, plus runtime key-count bottlenecks), picking one clean high-impact win for this round.
