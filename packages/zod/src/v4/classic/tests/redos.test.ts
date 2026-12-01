import { checkSync } from "recheck";
import { expect, test } from "vitest";
import * as z from "zod/v4";

const { regexes } = z.core;

/** Every pattern `core/regexes.ts` ships, with the parameterized ones materialized across their argument space. */
function allPatterns(): [string, RegExp][] {
  const patterns: [string, RegExp][] = [];
  for (const [name, value] of Object.entries(regexes)) {
    if (value instanceof RegExp) patterns.push([name, value]);
  }

  patterns.push(
    ["emoji()", regexes.emoji()],
    ["mac()", regexes.mac()],
    ["mac('-')", regexes.mac("-")],
    ["uuid()", regexes.uuid()],
    ["string()", regexes.string()],
    ["string({min,max})", regexes.string({ minimum: 1, maximum: 10 })]
  );
  for (const version of [1, 2, 3, 4, 5, 6, 7, 8]) patterns.push([`uuid(${version})`, regexes.uuid(version)]);
  for (const precision of [null, -1, 0, 3, 6]) {
    patterns.push([`time(${precision})`, regexes.time({ precision })]);
    for (const local of [false, true]) {
      for (const offset of [false, true]) {
        patterns.push([`datetime(${precision},${local},${offset})`, regexes.datetime({ precision, local, offset })]);
      }
    }
  }
  return patterns;
}

test("no built-in pattern is ReDoS-vulnerable", () => {
  const patterns = allPatterns();
  // Guards against the reflection above silently going empty if the module layout changes.
  expect(patterns.length).toBeGreaterThan(80);

  const vulnerable: string[] = [];
  for (const [name, pattern] of patterns) {
    // Flags are load-bearing. Without "u" the checker reads `\p{...}` as a literal `p{...}` and reports an exponential pattern as safe.
    const result = checkSync(pattern.source, pattern.flags);
    // "unknown" means the checker gave up, not that the pattern is vulnerable.
    if (result.status !== "vulnerable") continue;
    // The fuzz checker derives "vulnerable" from how long an attack string runs, so CPU contention from parallel test files can flip a safe pattern. Confirm with a budget large enough that only real backtracking can exhaust it.
    const confirmed = checkSync(pattern.source, pattern.flags, { attackTimeout: 10_000 });
    if (confirmed.status === "vulnerable") vulnerable.push(`${name}: ${pattern.source}`);
  }
  expect(vulnerable).toEqual([]);
}, 60000);

test("emoji rejects a backtracking payload in linear time", () => {
  // U+1F9B0-U+1F9B3 are the only code points in both \p{Extended_Pictographic} and \p{Emoji_Component}. A failing match over them used to backtrack exponentially: 26 of them took ~1.9s, and each additional character roughly doubled it.
  const schema = z.emoji();
  const payload = `${"🦰".repeat(26)} `;

  // Warm up first, then take the best of three: a cold first call is dominated by JIT and can cost hundreds of times the steady-state match on a loaded machine.
  expect(schema.safeParse(payload).success).toBe(false);
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i < 3; i++) {
    const start = performance.now();
    schema.safeParse(payload);
    best = Math.min(best, performance.now() - start);
  }

  // The linear pattern matches in well under a millisecond, so this budget leaves three orders of magnitude of headroom for CPU contention while still catching the exponential regression.
  expect(best).toBeLessThan(500);
});

test("emoji rejects long non-emoji and component-only payloads without lookahead overhead (#6711)", () => {
  const schema = z.emoji();
  const chained = z.string().emoji();
  const cloned = schema.describe("icon");
  const compiled = z.compile(schema);
  const longNonEmoji = "Ā".repeat(200_000);
  const longComponentOnly = "\u200D".repeat(200_000);

  for (const s of [schema, chained, cloned, compiled]) {
    expect(s.safeParse(longNonEmoji).success).toBe(false);
    expect(s.safeParse(longComponentOnly).success).toBe(false);
    expect(s.safeParse("1️⃣").success).toBe(true);
    expect(s.safeParse("🇺🇸").success).toBe(true);
    expect(s.safeParse("👨‍👩‍👧‍👦").success).toBe(true);
    expect(s.safeParse("🏴󠁧󠁢󠁥󠁮󠁧󠁿").success).toBe(true);
    expect(s.safeParse("123").success).toBe(false);
    expect(s.safeParse("").success).toBe(false);
  }

  const fail = schema.safeParse("123");
  expect(fail.success).toBe(false);
  if (!fail.success) {
    expect(fail.error.issues[0]).toMatchObject({
      origin: "string",
      code: "invalid_format",
      format: "emoji",
      pattern: regexes.emoji().toString(),
    });
  }

  // warm up then verify O(1) rejection on 200k non-emoji chars (avoids Safari O(n^2) lookahead freeze)
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i < 3; i++) {
    const t0 = performance.now();
    schema.safeParse(longNonEmoji);
    best = Math.min(best, performance.now() - t0);
  }
  expect(best).toBeLessThan(10);

  // custom pattern override on $ZodEmoji still runs its own pattern in runtime and compile
  const custom = new z.core.$ZodEmoji({ type: "string", format: "emoji", check: "string_format", pattern: /^OK$/ });
  expect(z.safeParse(custom, "OK").success).toBe(true);
  expect(z.safeParse(custom, "😀").success).toBe(false);
  const compiledCustom = z.compile(custom);
  expect(z.safeParse(compiledCustom, "OK").success).toBe(true);
  expect(z.safeParse(compiledCustom, "😀").success).toBe(false);

  // mutating def.pattern post-construction stays consistent across runtime, validate, and compile
  const mutated = z.emoji();
  mutated._zod.def.pattern = /^OK$/g;
  expect(mutated.safeParse("OK").success).toBe(true);
  expect(mutated.safeParse("OK").success).toBe(true);
  const mutatedFail = mutated.safeParse("😀");
  expect(mutatedFail.success).toBe(false);
  if (!mutatedFail.success) {
    expect(mutatedFail.error.issues[0]).toMatchObject({ pattern: "/^OK$/g" });
  }
  const compiledMutated = z.compile(mutated);
  expect(compiledMutated.safeParse("OK").success).toBe(true);
  expect(z.validate(compiledMutated, "😀")).toBe(false);
  expect(compiledMutated.safeParse("😀").success).toBe(false);

  // clearing def.pattern post-construction falls back to no-op in runtime and compile
  const cleared = z.emoji();
  cleared._zod.def.pattern = undefined;
  expect(cleared.safeParse("hello").success).toBe(true);
  expect(z.compile(cleared).safeParse("hello").success).toBe(true);

  // accessor-backed def.pattern is read live in runtime mode
  const prevPost = z.core.globalConfig.postProcessor;
  z.core.globalConfig.postProcessor = undefined;
  try {
    const live = z.emoji();
    let useOk = true;
    Object.defineProperty(live._zod.def, "pattern", {
      get: () => (useOk ? /^OK$/ : /^NO$/),
      configurable: true,
    });
    expect(live.safeParse("OK").success).toBe(true);
    expect(live.safeParse("NO").success).toBe(false);
    useOk = false;
    expect(live.safeParse("NO").success).toBe(true);
    expect(live.safeParse("OK").success).toBe(false);
  } finally {
    z.core.globalConfig.postProcessor = prevPost;
  }

  // patternless string_format:"emoji" check stays a no-op in runtime, validate, compile, and unions
  const patternless = z.string().check(new z.core.$ZodCheckStringFormat({ check: "string_format", format: "emoji" }));
  const compiledPatternless = z.compile(patternless);
  expect(z.validate(patternless, "hello")).toBe(true);
  expect(z.validate(compiledPatternless, "hello")).toBe(true);
  const compiledUnion = z.compile(z.union([patternless, z.literal("hello").transform(() => "wrong")]));
  expect(compiledUnion.parse("hello")).toBe("hello");
});
