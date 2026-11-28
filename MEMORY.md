# MEMORY — Zod Lab State & Retired Subagent Archive

- **Workspace**: `D:\oss-labs\zod`
- **Branch**: `ai-lab/zod-perf-hardening` (from `main` @ `d40c329`, `zod@4.6.7`)
- **Remote Push Target**: `github` (`https://github.com/hezhaoqian1/zod.git`), **never** `origin`, **never** `--no-verify`, **never** force-push.
- **Heartbeat Task**: `f610c870-b28f-479c-aac5-a545efc3477e/task-1808` (`*/15 * * * *`, `IsDaemon: true`) — silent exit if no actionable work; update `HOURLY_BRIEF.md` only on commits, milestones, or new decisions.
- **Subagent Model (2026-11-28 18:39 Directive)**: Ephemeral task-scoped subagents via `invoke_subagent` with `Model: "inherit"` — `DeepCoder` (implementation/tests/benchmarks) and `DeepInvestigator` (read-only research/profiling/pre-commit diff review requiring `VERDICT: APPROVE`). Do NOT reuse retired long-lived sessions.

---

## Retired Long-Lived Subagent Archive (Final State as of 2026-11-28 06:04)

1. **`zod-core-agent` (`877bf4ea-a613-4a43-a034-742ddcddc234`, RETIRED)**:
   - Landed & pushed PR 1 (`b4c44a5`), PR 2 (`0886034`), PR 3a (`88350c0`), PR 4 (`44b5e8a`, `core/template-nfa.ts`), and PR 5b (`a0ef7c6`, surgical 13-wrapper + Error/SafeParse `out` variance: `--built` `-28.0%` inst / `-39.2%` types / `-25.0%` RAM / `-22.7%` check time, `+0 B`).
   - Built PR 5c ablation WIP (saved in `stash@{0}: wip-pr5c-needs-redteam-fix`, ~`-27.8k` `@zod/source` inst): kept single-pass `pick`/`omit`/`extract`/`exclude`/mini `required(mask)`, `Identity<Extend>` + `Writeable` + `ToEnum`, empty-`Extra` `$InferObject*`, function-only `_zod` indexing in `in-out.ts`; proved & reverted regressions (`this["_zod"]["output"]` `+28k` inst, `export type input/output` `+3.5k` inst, `T[keyof T]` breaking `recursive-types.test.ts:501-502`, `Flatten` vs `Prettify` neutral).
   - Completed Bugs #2–#5 fixes + unit tests in working tree (`core/errors.ts`, `mini/schemas.ts`, `locales/en.ts`, `core/util.ts`, `classic/schemas.ts`, `core/compile.ts` — `compile.test.ts` typecheck fixed by Director; needs bundle-byte trim check before commit).
2. **`zod-fuzz-bench-agent` (`890b167f-e83c-4bc2-b6da-850283410a77`, RETIRED)**:
   - Built & verified `lab-benchmarks/{hot-paths,three-axes,surface-diff,construct-bench,compare,startup-realworld,template-literal-redos-probe}.ts`, `lab-benchmarks/tsc-realworld/{run.ts,tsserver-bench.ts,src/extend-depth.ts}`, and all `lab-tests/` suites including 191 strict `Equal<A, B>` locks + 92 variance/assignability/refine/pipe locks (= **283 total type locks**, 0 errors on unmodified `a0ef7c6` in built `.d.ts` & source).
   - Fixed all 3 Bug #6 benchmark flaws (`tsc-realworld/run.ts` post-timing trace, `startup-realworld.ts` post-`memAfter` element liveness, `template-literal-redos-probe.ts` warmup + alternating 3-round medians) and added Bug #2–#5 regression tests in `lab-tests/security-fuzz.test.ts` (all 11/11 pass).
3. **`reviewer-agent` (`80248b9e-211b-41b9-85c4-28f1cedcd676`, RETIRED)**:
   - Approved PR 1–PR 5b, `tsserver-bench.ts` (`VERDICT: APPROVE` after 4 methodological fixes), and all 6 Bug #6 + Bug #1–#5/PR 5d test/lock files (`VERDICT: APPROVE`).
   - Audited all recent commits (`b4c44a5`–`a0ef7c6`, full 757-line `template-nfa.ts`, PR 5b 13 `out` annotations — zero bugs found in PR 4 or PR 5b) and uncovered 6 concrete bugs: Bug #1 (BLOCKER in stashed PR 5c `Extend` index-signature & generic helper + `$InferObject*` optional/loose shape), Bugs #2–#5 (fixed in working tree), Bug #6 (fixed & approved).
   - Proved PR 5d bottleneck from `pr5b-leverA-built-trace`: `ZodType.refine` default constraint `infer R := unknown` causes 329.4ms in `api-router.ts` + 43.6ms in `z.lazy` (`RefineUnknownGuard.min(1)` lock requires preserving `this` methods when `R = unknown`).

---

## Saved Baselines (`D:\oss-labs\.tmp\`)
- `pr5-before-{source,built}.json` (pure `44b5e8a` 3-run clean medians: `--built` `291,654` inst / `72,001` types / `224.4 MB` / `1.32s` check; `@zod/source` `632,232` inst / `178,945` types / `403.5 MB` / `4.90s` check)
- `pr5b-leverA-{source,built}.json` (`a0ef7c6` 3-run medians: `--built` `209,991` inst / `43,748` types / `168.2 MB` / `1.02s` check; `@zod/source` `633,863` inst / `179,608` types / `5.45s` check)
- `pr5b-leverA-built-trace/` (post-PR-5b `--built` trace)

---

## Critical Environment & Engineering Facts
1. **Nub Toolchain**: `nub v0.8.3`; Windows PowerShell 5.1 uses `;` (not `&&`) and `@'...'@ | node` for inline JS; invoke `madge` directly via `node node_modules/madge/bin/cli.js --circular --extensions ts --exclude "(v4/core|v3)" packages/zod/src`.
2. **Line Endings (`core.autocrlf = true`)**: Only run `biome check --write` on touched files, never repo-wide `.`.
3. **Dist Rebuild Before Push**: Whenever `packages/zod/src/` changes, run `cd packages/zod; nub exec --node zshy --project tsconfig.build.json; git checkout -- packages/zod/package.json packages/zod/jsr.json` AFTER committing (so `default-locale.test.ts` mtime check passes in `.husky/pre-push`).
4. **Bundle Ceilings (`bundle-size.test.ts`, built gzip9)**: `zod-mini-boolean <= 3062 B` (`a0ef7c6` source: `2,983 B`), `zod-mini-string <= 3466 B` (`3,354 B`), `zod-mini-object <= 4682 B` (`4,598 B`), `MUST_NOT_APPEAR: ["canParse", "constantCatch"]`.
5. **Host Resource Lock**: ALWAYS pass `--maxWorkers=2` to manual Vitest; max 1 heavy task (`zshy`, full suite, multi-run bench) at a time serialized by Director.
6. **Pushed Commits (`11` total on `github/ai-lab/zod-perf-hardening`)**: `a5ccb68`, `b4c44a5`, `bc220ca`, `0886034`, `6dea4ee`, `92cf648`, `88350c0`, `50f76ed`, `44b5e8a`, `44597d3`, `a0ef7c6`.
