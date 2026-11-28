# HOURLY BRIEF — Zod v4 Lab (Large-Key Record -> `zod/mini` vs `zod/v4/core` Benchmark)

- **Updated**: 2026-11-29 05:37 +08:00 | **Branch**: `ai-lab/zod-perf-hardening` (base `d40c329`, `zod@4.6.7`)
- **Push Status**: 15 clean local commits (`c1628e5..HEAD`) awaiting local GitHub keyring refresh (`gh auth refresh -h github.com`).

## 1. Latest Commits Landed
| Commit | Scope | Key Verified Impact |
| :--- | :--- | :--- |
| `32c07da` | **Large-Key `$ZodRecord`/`$ZodMap` Lazy Sub-Issue Finalization (`core/util.ts`, `core/parse.ts`, `core/schemas.ts`)** | Fixes `validate()` & reconciled `intersection()` error-map violations (`3 → 0`, `2 → 0`); 50k bad `validate` **`-49.7%`**, `safeParse.okOnly` **`-37.2%`** (`-34.9%` alloc), `readErr` **`-15.9%`**, valid 50k `intersection` **`-48.9%` / `-69.2%` validate**, `union` fallback **`-57.9%`**; `mini-record` **`-34 B min`**, built `bundle-size` 5/5 green |
| `7a2fa50` | **Multi-Param `$ZodTuple` Type Inference (`core/schemas.ts`, `lab-tests/tsc-type-equality-lock.test.ts`)** | Lifts `TS2589` past `N=60` (`--built` & `@zod/source`); `opt40x25` **`-53.5%` / `-54.6%`**, `partial40x25` **`-48.0%` / `-49.0%`**, `mixDef_35x25` **`-33.9%` / `-35.4%`**; `+0 B` bundle & memory |
| `cc34642` | **Huge-Input Union & `addIssues` Hardening (`core/schemas.ts`, `classic/errors.ts`)** | Fixes 2 real 150k `RangeError` stack overflows (`union150k`, `addIssues150k`); 2k distinct `Symbol("k")` union records **`83.5×`**; `mini-bool`/`mini-record` **`+0 B`** |
| `01ebb1c` | **Huge-Error Formatting (`core/errors.ts`, `-38` net LOC)** | Polymorphic 100k `formatError` **`-45.5%..-51.4%`**, `treeifyError` **`-41.4%..-48.4%`**, `prettifyError` **`-6.2%..-17.3%`**; `mini-errors-all` **`-252 B min`** |

## 2. `zod/mini` vs `zod/v4/core` Three-Axes Benchmark (3 Interleaved Separate-Process Rounds, `classic` Reference)
- **Runtime (parse / validate)**:
  - Large containers (`arr50k`, `tupRest50k`, `recStr20k`, `recEnum20k`, `arrCap150k`, `tupCap150k`, `validate.recEmail20k`) and interpreted objects (`obj3`, `obj10`, `discUnion`): **`mini` matches `core` within `±5%`** (e.g. `obj3`×200k `20.46` vs `19.46 ms`, `obj10`×50k `31.55` vs `31.74 ms`, `recStr20k` `4.38` vs `4.64 ms`).
  - **Key gaps**: (1) `ZodMiniObject` uses interpreted `$ZodObject` rather than `$ZodObjectJIT` (`core.$ZodObjectJIT` `3.95 ms` / `classic` `5.21 ms` vs `mini` `20.46 ms`, **4–5×**); (2) ultra-hot leaf `s.parse(x)` allocates `{ callee: this.parse }` (`2.57 ms` vs `core.parse` `0.17 ms` / `zm.parse` `0.34 ms` per 200k); (3) construction×20k: `mini` vs `core` is `2.1×` on `string` (`8.64` vs `4.12 ms`), **`3.2×`** on `.check(minLength, maxLength)` (`69.70` vs `21.99 ms`, descriptor-clone overhead), **`3.8×`** on `enum(3)` (`42.00` vs `11.11 ms`, `Object.fromEntries(values.map)`), `2.7×` on `record` (`13.57` vs `5.11 ms`).
- **Memory & V8 mode (5×10k median retained/inst)**: all `core`/`mini`/`classic` schemas stay V8 `fast` (`fast(1)` vs `fast(3..4)` own props); `mini` adds `+16..112 B/inst` over `core` (`string` `456 → 496 B`, `obj3` `945 → 961 B`, `record` `472 → 496 B`, `enum3` `816 → 928 B`), except `.check()` cloning (`1,712 → 2,488 B`, `+776 B`).
- **Bundle size (built ESM, esbuild `--minify` + `gzip -9`)**: `mini` adds a fixed **`+491..645 B gz`** (`+1.8–2.5 KB min`) over `core` (`boolean` `2,557 → 3,054 B`, `string-minmax` `3,009 → 3,500 B`, `object(3)` `3,928 → 4,573 B`, `record` `3,496 → 4,061 B`), vs `classic` at `19.6–27.8 KB gz`.

## 3. Next Single-Point Candidates
- Ready on go-ahead: (a) `zod/mini` `.check()` construction & memory overhead (`3.2×` slower, `+776 B/inst`), (b) `util.getEnumValues` $O(K^2)$ numeric TS enum + `z.enum` multi-pass construction (`3.8×` slower in `mini`, `115 ms` at `50k` keys), or (c) `mini` `s.parse()` `{ callee }` allocation on hot leaves.
