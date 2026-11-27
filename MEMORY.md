# MEMORY — Zod Lab Persistent State & Subagent Registry

- **Workspace**: `D:\oss-labs\zod`
- **Branch**: `ai-lab/zod-perf-hardening` (from `main` @ `d40c329`, `zod@4.6.7`)
- **Session Start**: 2026-11-27 12:17 +08:00
- **Heartbeat Task**: `f610c870-b28f-479c-aac5-a545efc3477e/task-3` (`*/5 * * * *`, `IsDaemon: true`)

---

## Persistent Subagent Roster (NEVER recreate unless hard limit; ALWAYS reuse via `send_message`)

| Slot | TypeName | Conversation ID | Permissions | Current Assignment |
| :--- | :--- | :--- | :--- | :--- |
| **Slot 1** | `zod-core-agent` | `877bf4ea-a613-4a43-a034-742ddcddc234` | Write (`packages/` only) | Finishing 6-line PR 4 red-team fix (`template-nfa.ts` `grpAlt` + `branches >= 8`); next: PR 5b TypeScript `tsc` speed (`ZodType.refine` + `out` variance) |
| **Slot 2** | `zod-fuzz-bench-agent` | `890b167f-e83c-4bc2-b6da-850283410a77` | Write (`lab-tests/`, `lab-benchmarks/` only) | Completed `tsc-realworld` (`--built` + `extend-depth.ts`, `APPROVE`) & 179-lock `tsc-type-equality-lock.test.ts` (`APPROVE`) |
| **Slot 3** | `reviewer-agent` | `80248b9e-211b-41b9-85c4-28f1cedcd676` | **READ-ONLY** | Completed PR 5 deep `tsc-trace-built` audit (`ZodType.refine` depth-8 + 498ms `getVariancesWorker`) & PR 4 audit (caught 2 `needsLinearMatcher` bypasses); next: final PR 4 sign-off |

---

## Critical Environment & Engineering Facts

1. **Nub Toolchain**: `nub v0.8.3` installed at `D:\oss-labs\.nub\bin\nub.exe` with `%USERPROFILE%\.local\bin\nub.cmd` shim on PATH.
2. **Windows PowerShell 5.1**: Use `;` (never `&&`). For circular check, invoke `node node_modules/madge/bin/cli.js --circular --extensions ts --exclude "(v4/core|v3)" packages/zod/src` directly so `cmd.exe` does not split on `|`.
3. **Line Endings (`core.autocrlf = true`)**: Never run `biome check --write .` on the whole repo (rewrites 463 untouched files CRLF->LF). Run `nub exec --node biome check <touched-files>` instead, and `nub run lint:check` + `nub run check:comments` repo-wide.
4. **Native Bundle Ceilings (`packages/treeshake/bundle-size.test.ts`, built gzip9)**:
   - `zod-mini-boolean`: baseline **3,056 B** / ceiling **3,062 B** (+6 B headroom!)
   - `zod-mini-string`: baseline **3,449 B** / ceiling **3,466 B** (+17 B headroom!)
   - `zod-mini-object`: baseline **4,661 B** / ceiling **4,682 B** (+21 B headroom!)
   - `MUST_NOT_APPEAR`: `["canParse", "constantCatch"]`
5. **Running `packages/bench/*.ts` on Windows**: Invoke directly (`nub --conditions @zod/source packages/bench/<name>.ts`), not via `packages/bench/index.ts` (which prepends `/` to `D:` via `URL.pathname`).
6. **Commit Counter**: 7 commits pushed to `github` (`a5ccb68` PR 0, `b4c44a5` PR 1, `bc220ca` PR 2a, `0886034` PR 2b, `6dea4ee` attw timeout, `92cf648` ReDoS probe + tsc-realworld, `88350c0` PR 3a compiled endsWith ReDoS 28,298x). Landing PR 5a (179 `Equal` locks) & PR 4 (`template-nfa.ts` linear NFA, +0 B across 8/8 bundles) next. Last `HOURLY_BRIEF.md` update: 2026-11-28 02:02 +08:00.
7. **CRITICAL RESOURCE LOCK (2026-11-27 13:06 Human Directive)**: Host at ~93% RAM / 100% CPU. ALWAYS pass `--maxWorkers=2` to Vitest; NEVER run >1 `tsc`/`biome`/`zshy` at once; ONLY 1 heavy task (full test / benchmark / build) at a time, serialized by Director; keep benchmarks lightweight/compact; no watch/dev/browser processes.
8. **HOURLY HUMAN DIRECTIVE (2026-11-27 13:29)**: Zero external deps, minimal bundle, 100% `issue.path` compatibility. **HARD PERF GATE**: perf optimizations require verified speedup AND ≤0 B bundle delta.
9. **STRATEGIC PIVOT (2026-11-27 21:50 Human Directive)**: PR 2 proved realworld cold startup is import-dominated (+3–5% vs +20–45% microbench), so pause PR 3b construction grind. Execute: (1) **PR 3a** (`endsWith`/`startsWith`/`includes` ReDoS + before/after timings in commit) → push; (2) **PR 4** (`z.templateLiteral` linear UTF-16 Thompson NFA + 0 diff-fuzz divergence + 17-class before/after timings in commit) → push; (3) **NEW #1 TRACK (PR 5): TypeScript `tsc` Type-Check Speed & Instantiation Reduction** — build realistic 250–300 schema TS benchmark (`lab-benchmarks/tsc-realworld/`), profile with `tsc --extendedDiagnostics` & `--generateTrace` (`@typescript/analyze-trace`), and cut instantiations/check-time/memory/TS2589 with 100% unchanged public types!
10. **GIT PUSH PROTOCOL (2026-11-27 17:33)**: After every clean commit, push via `git push github ai-lab/zod-perf-hardening` (`github` = `hezhaoqian1/zod` fork). NEVER `--no-verify`, NEVER force push, NEVER push to `origin` (`colinhacks/zod`). Keep strict single heavy-task lock (`--maxWorkers=2`).

---

## Audit Finding Index (from `reviewer-agent` Round 1 & 1B)
- **Performance**: `P1` (`normalizeDef` dedup + dead `optionalKeys` + lazy `keySet`), `P2` (`$ZodRecord` regex order/`Reflect.ownKeys`, lazy `proms`/`results`, `handlePipeResult`/`handleIntersectionResults`/`$ZodTuple`), `P3` (`ZodLiteral` dict-mode + duplicate Set, wrapper proto migration, `core.ts` `deferred` removal), `P4` (`parse` `{callee}` hoist, double-async removal, `_safeEncode`/`_safeDecode` hoist), `P5` (`compile.ts` IIFE/`switch`/string methods/$O(1)$ `addConstant`), `P6` (`$ZodError` prototype `message`, `finalizeIssue`, `pushPrefixed`), `P7` (lazy `def.pattern`, `isLuhnAlgo`, `Number.isNaN`, `getEnumValues`).
- **Security & Correctness**: `S1` (`stringFormat` async bypass + `/g` + `compile.ts` `addUserConstant`), `S2` (`endsWith`/`includes` $O(N^2)$ ReDoS & compile divergence), `S3` (`compile.ts` `generatePropertyCheck` TOCTOU & `generateLazyCheck` async crash), `S4` (`zod/mini` `check()` getter corruption), `S5` (`treeifyError` & `stringifyPrimitive` Symbol crashes), `S6` (`isValidJWT` base64url/`alg` type), `S7` (`fromJSONSchema`/`toJSONSchema` drops & crashes), `S8` (`mergeValues` NaN/Symbol, `$ZodCodec` memoizer guard, `normalizeParams`, `getEnumValues`, `parsedType`).
- **Type & Diagnostics (Round 1B)**: `T1` (`$ZodIntersection` runtime `optin`/`optout`), `T2` (`$ZodTuple` `rest` `optinStart`), `T3` (`$ZodLazy` `values` + `$ZodRecord` `exactOptional`), `T4` (`getDiscriminatedOption` input vs output), `T5` (`MakeReadonly` empty/optional tuples), `T6` (mini `z.custom`, `nonoptional(default)`), `E1` (cyclic `reportInput` `error.message` crash + Symbol path `[null]`), `E2` (`toDotPath` `""`/`null`, `divisor: number | bigint`), `E3` (locale Symbol crash + `Infinity`/`exact`/`invalid_union` parity).
