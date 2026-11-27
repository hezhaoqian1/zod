# BASELINE — Zod v4 Unmodified Repository Baseline

- **Date**: 2026-11-27
- **Base Commit**: `d40c329` (`fix(v4): unwind the memoizer's stack when a parse throws (#6765)`)
- **Working Branch**: `ai-lab/zod-perf-hardening`
- **Package Version**: `zod@4.6.7` (unchanged — never bumped)
- **Runtime**: Node.js `v24.19.0`, Nub `v0.8.3`, Windows 11 x64

---

## 1. Native Verification Suite Baseline

| Check | Command | Baseline Result | Notes |
| :--- | :--- | :--- | :--- |
| **Build** | `nub run build` | **PASS** (exit 0) | Built `zod` (ESM + CJS + d.ts + 64 locales) and `@zod/mini` via `zshy`. |
| **Full Test Suite** | `nub run test` | **593/599 files passed**, **8,475/8,486 tests passed** (2 skipped, 9 pre-existing Windows-only failures) | Includes `zod`, `@zod/mini`, `@zod/treeshaking`, `@zod/resolution`, and `compile-mode` (`vitest.compile.config.ts`). |
| **TypeScript Typecheck** | `vitest --typecheck` (`tsc` ~5.5.4) | **0 Type Errors** | Passed across all test files. |
| **Biome Lint** | `nub run lint:check` | **PASS** (459 files, 0 errors) | Clean baseline. |
| **Comment Discipline** | `nub run check:comments` | **PASS** (`No stacked comment lines`) | Clean baseline. |
| **Circular Dependencies** | `node node_modules/madge/bin/cli.js --circular --extensions ts --exclude "(v4/core\|v3)" packages/zod/src` | **PASS** (204 files, 0 circular deps) | Direct node invocation avoids `cmd.exe` pipe parsing of `\|`. |
| **Bundle Size Guard** | `nub exec --node vitest run packages/treeshake/bundle-size.test.ts` | **PASS** (5/5 tests) | All mini gzip ceilings and `MUST_NOT_APPEAR` guards green. |

### Pre-Existing Windows-Only Failures in Native Suite (Documented, Untouched)
1. `packages/zod/src/v4/core/tests/polyfill-collision.test.ts` & `treeshake.test.ts` (4 tests × 2 projects = 8): unescaped `\` in Windows path passed to esbuild stdin (`D:oss-labszodpackageszodsrcindex.ts`).
2. `packages/resolution/attw.test.ts` (1 test): `attw` invokes `console.warn("attw not available, skipping test")` which triggers `scripts/fail-on-console.ts`.
3. `packages/treeshake/default-locale.test.ts`: tripped only when `packages/zod postbuild` runs `biome check --write .` converting CRLF->LF on `src/` after `zshy` emits `v4/index.js`.

---

## 2. Axis 1 — Runtime Performance Baseline

### Native Benchmarks (`packages/bench/`)
| Benchmark | Metric (zod4 current) | Comparison |
| :--- | :--- | :--- |
| `packages/bench/object-moltar.ts` (`z.object()` safeParse) | **5.00k ops/sec** (200 µs/op, ±1.13%) | 8.355× faster than zod3 (598 ops/sec) |
| `packages/bench/discriminated-union.ts` (`z.discriminatedUnion().parse`) | **91.1k ops/sec** (11.0 µs/op, ±1.28%) | 6.374× faster than zod3 (14.3k ops/sec) |

### Lab High-Precision Microbenchmarks (`lab-benchmarks/hot-paths.ts`)
*(Populated automatically as soon as `zod-fuzz-bench-agent` finishes Round 1 baseline capture.)*

---

## 3. Axis 2 — Memory Footprint & V8 Dictionary Mode Baseline

### V8 Fast Properties (`packages/bench/memory/dict-mode.ts`)
| Schema | `inst fast?` | `2nd inst` | `inst props` | `_zod fast?` | `_zod props` | `def fast?` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `z.string()` | fast | fast | 3 | fast | 10 | fast |
| `z.number()` | fast | fast | 4 | fast | 10 | fast |
| `z.boolean()` | fast | fast | 3 | fast | 10 | fast |
| `z.bigint()` | fast | fast | 3 | fast | 10 | fast |
| `z.object({a})` | fast | fast | 3 | fast | 9 | DICT |
| `z.array(str)` | fast | fast | 4 | fast | 9 | fast |
| `z.string().min(1)` | fast | fast | 3 | fast | 10 | fast |
| `z.string().optional()` | fast | fast | 4 | fast | 10 | fast |
| `z.email()` | fast | fast | 3 | fast | 11 | fast |
| `z.enum(['a'])` | fast | fast | 7 | fast | 10 | fast |

### Per-Instance Retained Heap (`packages/bench/memory/schema-footprint.ts`, `--expose-gc`, `n=20,000`)
| Schema | Retained Bytes / Instance |
| :--- | ---: |
| `z.string()` | 672 B |
| `z.number()` | 643 B |
| `z.boolean()` | 594 B |
| `z.literal('a')` | **1,640 B** *(dict mode + duplicate Set!)* |
| `z.string().min(1)` | 2,494 B |
| `z.string().min(1).max(5)` | 4,336 B |
| `z.string().optional()` | 1,419 B |
| `z.email()` | 1,324 B |
| `z.uuid()` | 1,379 B |
| `z.iso.datetime()` | 1,668 B |
| `z.array(z.string())` | 1,467 B |
| `z.enum(['a','b','c'])` | 1,432 B |
| `z.object({})` empty | 1,776 B |
| `z.object()` 3 keys | 3,699 B |
| `z.object()` 10 keys | 8,640 B |
| `z.object()` 10 keys (shared leaf) | 1,840 B |
| `z.union([str,num])` | 2,000 B |
| `z.discriminatedUnion` 2 | 9,136 B |
| `z.record(str, num)` | 2,129 B |
| `z.tuple([str,num])` | 2,185 B |
| `z.lazy(() => str)` | 1,336 B |
| `z.string().refine(fn)` | 3,222 B |
| `z.string().transform(fn)` | 2,122 B |
| `z.string().default('x')` | 1,785 B |
| `z.string().brand<'x'>()` | 760 B |
| `z.string().nullable()` | 1,410 B |
| `z.pipe(str, num-ish)` | 2,049 B |
| `mini z.string()` | 489 B |
| `mini z.object()` 3 keys | 2,776 B |

---

## 4. Axis 3 — Bundle Size Baseline (esbuild `--bundle --minify --format=esm`, `gzipSync` level 9)

| Fixture | `@zod/source` Raw | `@zod/source` Gzip9 | Built Raw | Built Gzip9 | Native Ceiling | Headroom |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| `zod-mini-boolean` | 8,159 B | 3,009 B | 8,267 B | **3,056 B** | 3,062 B | +6 B |
| `zod-mini-string` | 9,069 B | 3,378 B | 9,226 B | **3,449 B** | 3,466 B | +17 B |
| `zod-mini-object` | 13,272 B | 4,618 B | 13,402 B | **4,661 B** | 4,682 B | +21 B |
| `zod-mini-full` | 13,270 B | 4,615 B | 13,400 B | 4,659 B | — | — |
| `zod-boolean` | 61,755 B | 19,180 B | 62,245 B | 19,347 B | — | — |
| `zod-string` | 78,088 B | 23,210 B | 78,899 B | 23,426 B | — | — |
| `zod-object` | 92,996 B | 27,375 B | 93,810 B | 27,579 B | — | — |
| `zod-full` | 92,994 B | 27,373 B | 93,808 B | 27,572 B | — | — |
