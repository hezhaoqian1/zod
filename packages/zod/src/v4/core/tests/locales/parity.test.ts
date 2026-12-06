import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { z } from "../../../../index.js";

// Every locale must carry an entry for each key `en` translates. Four keys have drifted this way already — `credit_card` (#5931), `mac` (#5440), `Sizable.map` (#5316) and Hebrew's `uuidv4`/`uuidv6`/`template_literal` — each shipped in `en` and left the rest behind, so the gap only surfaced as a raw key in a user's error message.
//
// The key lists are read out of `en.ts` rather than hardcoded, so adding a format to `en` extends this test automatically. That is the whole point: a hand-maintained list here would miss the next one exactly the way the last four were missed.

const localesDir = fileURLToPath(new URL("../../../locales/", import.meta.url));
const sources = Object.fromEntries(readdirSync(localesDir).map((f) => [f, readFileSync(localesDir + f, "utf8")]));

function keysOf(source: string, block: string): string[] {
  const body = source.match(new RegExp(`const ${block}[^=]*= \\{([\\s\\S]*?)\\n  \\};`))?.[1];
  if (!body) throw new Error(`could not read ${block}`);
  return [...body.matchAll(/^\s{4}([a-z_0-9]+):/gm)].map((m) => m[1]!);
}

const locales = z.locales as unknown as Record<string, () => { localeError: z.core.$ZodErrorMap }>;
const names = Object.keys(locales).filter((k) => typeof locales[k] === "function");
const SENTINEL = "zzsentinelzz";

/** True when the locale has no entry for `format`: the message is what the sentinel produces. */
function fallsThrough(locale: string, format: string): boolean {
  const map = locales[locale]!().localeError as (iss: unknown) => string | undefined;
  const build = (k: string) => ({ code: "invalid_format", format: k, input: "x", path: [] });
  const real = String(map(build(format)) ?? "");
  const sentinel = String(map(build(SENTINEL)) ?? "");
  return real === sentinel.split(SENTINEL).join(format);
}

test("every locale translates each FormatDictionary key that en translates", () => {
  // A key `en` maps to its own name (emoji, nanoid, cuid, cuid2) renders identically whether or not a locale defines it, so omitting it is not drift.
  const required = keysOf(sources["en.ts"]!, "FormatDictionary").filter((k) => !fallsThrough("en", k));
  const gaps = required.flatMap((k) => names.filter((n) => fallsThrough(n, k)).map((n) => `${n}.${k}`));

  expect(gaps).toEqual([]);
});

// read from source: a size fallback names the origin in the locale's own words ("mapa", "valeur"), which no sentinel can stand in for
test("every locale sizes each origin en sizes", () => {
  const required = keysOf(sources["en.ts"]!, "Sizable");
  const gaps = Object.entries(sources)
    .filter(([, source]) => source.includes("const Sizable"))
    .flatMap(([file, source]) => {
      const keys = keysOf(source, "Sizable");
      return required.filter((k) => !keys.includes(k)).map((k) => `${file.slice(0, -3)}.${k}`);
    });

  expect(gaps).toEqual([]);
});

test("no locale leaks undefined into a size message for an unsized origin", () => {
  const leaks = names.flatMap((n) => {
    const map = locales[n]!().localeError as (iss: unknown) => string | undefined;
    return ["number", "bigint", "date"].flatMap((origin) =>
      [
        { code: "too_big", origin, maximum: 5, inclusive: true },
        { code: "too_small", origin, minimum: 5, inclusive: false },
      ]
        .filter((iss) => String(map({ ...iss, input: 9, path: [] })).includes("undefined"))
        .map((iss) => `${n}.${iss.code}.${origin}`)
    );
  });

  expect(leaks).toEqual([]);
});

test("every locale preserves Infinity and -Infinity in invalid_type messages (#6621)", () => {
  // util.parsedType stays "number" for non-finite non-NaN numbers so existing callers are unaffected
  expect(z.core.util.parsedType(Number.POSITIVE_INFINITY)).toBe("number");
  expect(z.core.util.parsedType(Number.NEGATIVE_INFINITY)).toBe("number");

  const misses = names.flatMap((n) => {
    const map = locales[n]!().localeError as (iss: unknown) => string | undefined;
    const out: string[] = [];
    for (const expected of ["string", "number"] as const) {
      const pos = String(map({ code: "invalid_type", expected, input: Number.POSITIVE_INFINITY, path: [] }));
      const neg = String(map({ code: "invalid_type", expected, input: Number.NEGATIVE_INFINITY, path: [] }));
      const nan = String(map({ code: "invalid_type", expected, input: Number.NaN, path: [] }));
      if (!pos.includes("Infinity") || pos.includes("-Infinity")) out.push(`${n}.${expected}.Infinity:${pos}`);
      if (!neg.includes("-Infinity")) out.push(`${n}.${expected}.-Infinity:${neg}`);
      if (!nan.includes("NaN")) out.push(`${n}.${expected}.NaN:${nan}`);
    }
    return out;
  });

  expect(misses).toEqual([]);

  // ckb skips Kurdish suffixes for both Infinity and -Infinity
  const ckb = locales.ckb!().localeError as (iss: unknown) => string | undefined;
  expect(String(ckb({ code: "invalid_type", expected: "string", input: Number.POSITIVE_INFINITY, path: [] }))).toMatch(
    / Infinity$/
  );
  expect(String(ckb({ code: "invalid_type", expected: "string", input: Number.NEGATIVE_INFINITY, path: [] }))).toMatch(
    / -Infinity$/
  );
});

test("ko locale formats options, single values, sized origins, and type names naturally (#6780)", () => {
  const ko = z.locales.ko().localeError;
  const msg = (schema: z.ZodType, input: unknown) => {
    const r = schema.safeParse(input, { error: ko });
    expect(r.success).toBe(false);
    return r.success ? "" : r.error.issues[0]!.message;
  };

  expect(msg(z.enum(["a", "b", "c"]), "d")).toBe('잘못된 옵션: "a", "b", "c" 중 하나여야 합니다');
  expect(msg(z.literal("a"), "b")).toBe('잘못된 입력: "a" 값이어야 합니다');
  expect(msg(z.literal(1), 2)).toBe("잘못된 입력: 1 값이어야 합니다");
  expect(msg(z.string().max(3), "abcd")).toBe("문자열이 너무 깁니다: 3자 이하여야 합니다");
  expect(msg(z.string().min(3), "ab")).toBe("문자열이 너무 짧습니다: 3자 이상이어야 합니다");
  expect(msg(z.number().max(3), 4)).toBe("숫자가 너무 큽니다: 3 이하여야 합니다");
  expect(msg(z.number().gt(3), 3)).toBe("숫자가 너무 작습니다: 3 초과여야 합니다");
  expect(msg(z.array(z.string()).max(2), ["a", "b", "c"])).toBe("배열이 너무 큽니다: 2개 이하여야 합니다");
  expect(msg(z.string(), 42)).toBe("잘못된 입력: 예상 타입은 문자열, 받은 타입은 숫자입니다");
  expect(msg(z.number(), Number.POSITIVE_INFINITY)).toBe("잘못된 입력: 예상 타입은 숫자, 받은 타입은 Infinity입니다");
  expect(msg(z.number(), Number.NEGATIVE_INFINITY)).toBe("잘못된 입력: 예상 타입은 숫자, 받은 타입은 -Infinity입니다");
  expect(msg(z.number(), Number.NaN)).toBe("잘못된 입력: 예상 타입은 숫자, 받은 타입은 NaN입니다");
});

test("bn locale translates types, origins, exact bounds, and xor multi-match (#6776)", () => {
  const bn = z.locales.bn().localeError;
  const msg = (schema: z.ZodType, input: unknown) => {
    const r = schema.safeParse(input, { error: bn });
    expect(r.success).toBe(false);
    return r.success ? "" : r.error.issues[0]!.message;
  };

  expect(msg(z.string(), 42)).toBe("অবৈধ ইনপুট: প্রত্যাশিত স্ট্রিং, প্রাপ্ত নম্বর");
  expect(msg(z.number(), Number.POSITIVE_INFINITY)).toBe("অবৈধ ইনপুট: প্রত্যাশিত নম্বর, প্রাপ্ত Infinity");
  expect(msg(z.number(), Number.NEGATIVE_INFINITY)).toBe("অবৈধ ইনপুট: প্রত্যাশিত নম্বর, প্রাপ্ত -Infinity");
  expect(msg(z.number(), Number.NaN)).toBe("অবৈধ ইনপুট: প্রত্যাশিত নম্বর, প্রাপ্ত NaN");
  expect(msg(z.string().length(3), "ab")).toBe("অনেক ছোট: স্ট্রিং-এ ঠিক 3 অক্ষর থাকতে হবে");
  expect(msg(z.string().length(3), "abcd")).toBe("অনেক বড়: স্ট্রিং-এ ঠিক 3 অক্ষর থাকতে হবে");
  expect(msg(z.string().min(3), "ab")).toBe("অনেক ছোট: স্ট্রিং-এ কমপক্ষে 3 অক্ষর থাকতে হবে");
  expect(msg(z.string().max(3), "abcd")).toBe("অনেক বড়: স্ট্রিং-এ সর্বোচ্চ 3 অক্ষর থাকতে হবে");
  expect(msg(z.number().gt(3), 3)).toBe("অনেক ছোট: নম্বর 3-এর বেশি হতে হবে");
  expect(msg(z.number().lt(3), 3)).toBe("অনেক বড়: নম্বর 3-এর কম হতে হবে");
  expect(msg(z.xor([z.string(), z.string().min(1)]), "abc")).toBe("অবৈধ ইনপুট: একাধিক অপশন মিলে গেছে");
  expect(msg(z.record(z.string().min(2), z.number()), { a: 1 })).toBe("রেকর্ড-এ অবৈধ কী");
  expect(bn({ code: "invalid_union", options: [Symbol("a")], input: "x" } as any)).toBe(
    "অবৈধ ডিসক্রিমিনেটর মান। প্রত্যাশিত 'Symbol(a)'"
  );
});
