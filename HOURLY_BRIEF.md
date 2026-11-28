# HOURLY BRIEF — Zod v4 Lab (Large-Key Record Lazy Finalization -> Next Single Point)

- **Updated**: 2026-11-29 04:31 +08:00 | **Branch**: `ai-lab/zod-perf-hardening` (base `d40c329`, `zod@4.6.7`)
- **Push Status**: 14 clean local commits (`c1628e5..HEAD`) awaiting local GitHub keyring refresh (`gh auth refresh -h github.com`).

## 1. Latest Commits Landed
| Commit | Scope | Key Verified Impact |
| :--- | :--- | :--- |
| `(HEAD)` | **Large-Key `$ZodRecord`/`$ZodMap` Lazy Sub-Issue Finalization (`core/util.ts`, `core/parse.ts`, `core/schemas.ts`)**: defer `invalid_key`/`invalid_element` sub-issues via `_issues` (non-mutating copy preserving key order & memoizer replay), hoist `globalConfig` via `util.finalizeIssues()` | Fixes `validate()` & reconciled `intersection()` error-map violations (`3 → 0`, `2 → 0`); 50k bad `validate` **`-49.7%`** (`54.3 → 27.3ms`), `safeParse.okOnly` **`-37.2%`** (`-34.9%` alloc), `readErr` **`-15.9%`**, valid 50k `intersection` **`-48.9%` / `-69.2%` validate**, `union` fallback **`-57.9%`**, `map` 10k **`-33.2%..-40.8%`**; `mini-record` **`-34 B min`** (`+7 B gz`), `mini-bool` **`+1 B min / +20 B gz`** (all 5/5 built `bundle-size` ceilings green); `0 B` schema memory, 10/10 `dict-mode` fast |
| `7a2fa50` | **Multi-Param `$ZodTuple` Type Inference (`core/schemas.ts`, `lab-tests/tsc-type-equality-lock.test.ts`)** | Lifts `TS2589` past `N=60` (`--built` & `@zod/source`); `opt40x25` **`-53.5%` / `-54.6%`**, `partial40x25` **`-48.0%` / `-49.0%`**, `mixDef_35x25` **`-33.9%` / `-35.4%`**, `req30x25` **`-10.4%`**; `+0 B` bundle & memory; 300+ locks green |
| `cc34642` | **Huge-Input Union & `addIssues` Hardening (`core/schemas.ts`, `classic/errors.ts`)** | Fixes 2 real 150k `RangeError` stack overflows (`union150k`, `addIssues150k`); 2k distinct `Symbol("k")` union records **`83.5×`**; `mini-bool`/`mini-record` **`+0 B`** |
| `01ebb1c` | **Huge-Error Formatting (`core/errors.ts`, `-38` net LOC)** | Polymorphic 100k `formatError` **`-45.5%..-51.4%`**, `treeifyError` **`-41.4%..-48.4%`**, `prettifyError` **`-6.2%..-17.3%`**; `mini-errors-all` **`-252 B min`** |
| `a4069d2` | **Huge-Input `$ZodRecord` Runtime (`core/schemas.ts`)** | `enum50k` **`-29.6%` cold / `-29.0%` warm** (`-64%` alloc), `enum3` **`-30.8%`**, `recStr 50k` `-7.0%..-7.6%`, `mini-bool +0 B` |

## 2. Current Focus (One Point Per Round)
- **Active**: Profile and optimize `getEnumValues` ($O(K^2)$ on numeric TS enums) and large-key `z.enum(K)` construction feeding `z.record(z.enum(K), ...)` (`core/util.ts`, `classic/schemas.ts`, `mini/schemas.ts`), keeping `+0 B` on `zod-mini-{boolean,string,object}` and full V8 fast-mode parity.
