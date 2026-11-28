import { describe, expect, test } from "vitest";
import * as z from "zod";
import * as zm from "zod/mini";

function makeRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 0x100000000;
  };
}

function randInt(rng: () => number, maxExclusive: number): number {
  return Math.floor(rng() * maxExclusive);
}

function pick<T>(rng: () => number, list: readonly T[]): T {
  return list[randInt(rng, list.length)]!;
}

function buildRandomString(rng: () => number, alphabet: readonly string[], minLen: number, maxLen: number): string {
  const len = minLen + randInt(rng, maxLen - minLen + 1);
  let out = "";
  for (let i = 0; i < len; i++) out += pick(rng, alphabet);
  return out;
}

const WHITESPACE_CHARS = [
  " ",
  "\t",
  "\n",
  "\r",
  "\v",
  "\f",
  "\u00a0",
  "\u1680",
  "\u2000",
  "\u2001",
  "\u2002",
  "\u2003",
  "\u2004",
  "\u2005",
  "\u2006",
  "\u2007",
  "\u2008",
  "\u2009",
  "\u200a",
  "\u2028",
  "\u2029",
  "\u202f",
  "\u205f",
  "\u3000",
  "\ufeff",
] as const;

// non-\s tricky characters: \u180E removed from \s in ES2017, \u0085 NEL, \u200B ZWSP, \x00 NUL, \x08 BS
const TRICKY_CTRL_CHARS = ["\u180e", "\u0085", "\u200b", "\x00", "\x08"] as const;

const UNICODE_TOKENS = [
  "é",
  "ß",
  "İ",
  "中",
  "文",
  "日",
  "م",
  "р",
  "😀",
  "🚀",
  "👨‍👩‍👧‍👦",
  "\uD800",
  "\uDC00",
  "a\uD800b",
  "\uDC00\uD800",
] as const;

const META_CHARS = ["[", "]", "\\", "$", "^", "{", "}", "(", ")", "|", "*", "+", "?", ".", "-", "_", ":", "!"] as const;

const ALPHABETS: readonly (readonly string[])[] = [
  ["0", "1", "2", "9", "-", ".", "Z", "n", " ", "\n"],
  ["0", "1", "a", "f", "A", "F", "g", "Z", "x"],
  ["a", "b", "z", "A", "B", "Z", "-", "_", "!", "0", "9"],
  ["A", "B", "a", "0", "+", "/", "=", "-", "_", "!"],
  ["0", "9", "a", "f", "A", "F", ":", "!"],
  [...META_CHARS, "a", "b", "2", "x", ","],
  [...WHITESPACE_CHARS, ...TRICKY_CTRL_CHARS, "a", "A", "0", "-", "!"],
  [...UNICODE_TOKENS, ...TRICKY_CTRL_CHARS, "a", "A", "0", "-", "!", "Z", "\n"],
  ["foo", "bar", "baz", "a", "b", "-", "_", "!", "\n", "😀", "\x08", " "],
];

function buildGlobalCorpus(): { shortCorpus: string[]; longCorpus: string[] } {
  const rng = makeRng(0x5eed2026);
  const shortSet = new Set<string>([
    "",
    "a",
    "A",
    "0",
    "-",
    ".",
    "_",
    ":",
    "!",
    "Z",
    "n",
    "true",
    "false",
    "null",
    "undefined",
    "NaN",
    "Infinity",
    "-0",
    "-0.0",
    "0.5",
    ".5",
    "5.",
    "1e5",
    "0x10",
    "123n",
    "-42n",
    "true:null:undefined",
    "false:null:undefined",
    "TRUE:NULL:UNDEFINED",
    "foo",
    "bar",
    "foobar",
    "xfoo",
    "foox",
    "xbar",
    "barx",
    "a]",
    "a$",
    "a$tail",
    "a[sS]",
    "a[",
    "a[]]]",
    "a{2,x}",
    "aa:bb:cc:dd:ee:ff!",
    "AA:BB:CC:DD:EE:FF",
    "AA:BB:CC:DD:EE:FF!",
    "aa:bb:cc:dd:ee:ff",
    "\x08xfoo",
    "\x08x foo",
    "\x08x foo ",
    "ab",
    "aab",
    "aaab",
    "b",
    "aa",
    "a{,3}",
    "aaa",
    "\x00",
    "\x08",
    ...WHITESPACE_CHARS,
    ...TRICKY_CTRL_CHARS,
    ...UNICODE_TOKENS,
    ...META_CHARS,
  ]);

  // embed whitespace, non-\s control chars, and unicode tokens into short boundary strings
  for (const ws of WHITESPACE_CHARS) {
    shortSet.add(`a${ws}b`);
    shortSet.add(`${ws}x`);
    shortSet.add(`${ws}!`);
    shortSet.add(`${ws}-a!`);
    shortSet.add(`-${ws}!`);
  }
  for (const ch of TRICKY_CTRL_CHARS) {
    shortSet.add(`${ch}x`);
    shortSet.add(`${ch}!`);
    shortSet.add(` ${ch}`);
    shortSet.add(`${ch} `);
  }
  for (const u of UNICODE_TOKENS) {
    shortSet.add(`${u}-${u}!`);
    shortSet.add(`${u}-${u}A`);
    shortSet.add(`${u}-${u}a`);
  }

  // deterministic random short strings (lengths 0-14) across all alphabet pools
  for (let i = 0; shortSet.size < 2_500; i++) {
    const alpha = ALPHABETS[i % ALPHABETS.length]!;
    shortSet.add(buildRandomString(rng, alpha, 0, 14));
  }

  // long strings (200-2,000 chars) for non-backtracking shapes
  const longSet = new Set<string>();
  const longTemplates: Array<() => string> = [
    () => `${"a".repeat(1_000)}-${"b".repeat(998)}!`,
    () => `${"a".repeat(1_000)}-${"b".repeat(998)}A`,
    () => `${"A".repeat(1_000)}-${"B".repeat(998)}a`,
    () => `${"a".repeat(1_000)}-${"B".repeat(998)}A`,
    () => `${"A".repeat(1_000)}-${"b".repeat(998)}a`,
    () => `${"x".repeat(1_990)}-42!`,
    () => `${"x".repeat(1_990)}123.45!`,
    () => `${"x".repeat(1_990)}!`,
    () => `foo${"x".repeat(1_997)}`,
    () => `${"x".repeat(1_997)}bar`,
    () => `${"😀".repeat(500)}-${"中".repeat(500)}!`,
    () => `${"a\n".repeat(900)}-${"b\u2028".repeat(100)}!`,
    () => `${"\uD800".repeat(800)}-${"\uDC00".repeat(800)}!`,
    () => `a$${"x".repeat(1_998)}`,
    () => `a[ ${"]".repeat(1_997)}`,
    () => `${"0".repeat(2_000)}`,
    () => `${"1".repeat(1_999)}Z`,
  ];
  for (const fn of longTemplates) longSet.add(fn());
  for (let i = 0; i < 120; i++) {
    const len = 200 + randInt(rng, 1_801);
    const pool = pick(rng, [
      ["a", "b", "-", "!", "0", "9"],
      ["A", "B", "-", "a", "0", "9"],
      ["a", "😀", "\n", "\u2028", "\uD800", "-", "!"],
      ["foo", "bar", "x", "y", "z"],
    ] as const);
    let s = "";
    while (s.length < len) s += pick(rng, pool);
    longSet.add(s.slice(0, len));
  }

  return { shortCorpus: [...shortSet], longCorpus: [...longSet] };
}

function mutateNearMiss(rng: () => number, valid: string): string {
  const mode = randInt(rng, 5);
  if (mode === 0 && valid.length > 0) {
    const idx = randInt(rng, valid.length);
    return valid.slice(0, idx) + valid.slice(idx + 1);
  }
  if (mode === 1) {
    const idx = randInt(rng, valid.length + 1);
    const ch = pick(rng, ["!", "?", "\n", "A", "a", "-", ".", "Z", "😀", "\uD800"]);
    return valid.slice(0, idx) + ch + valid.slice(idx);
  }
  if (mode === 2 && valid.length > 0) {
    const idx = randInt(rng, valid.length);
    const ch = valid[idx]!;
    const flipped = ch === ch.toLowerCase() ? ch.toUpperCase() : ch.toLowerCase();
    return valid.slice(0, idx) + (flipped === ch ? "#" : flipped) + valid.slice(idx + 1);
  }
  if (mode === 3) return `${valid}\n`;
  return ` ${valid}`;
}

interface TemplateCase {
  name: string;
  schema: z.ZodTemplateLiteral<string>;
  mini?: zm.ZodMiniTemplateLiteral<string>;
  maxLen?: number;
  allowLong?: boolean;
  expectAccept: boolean;
  makeValid?: (rng: () => number) => string;
}

function randNumStr(rng: () => number): string {
  const neg = rng() < 0.35 ? "-" : "";
  const intPart = buildRandomString(rng, ["0", "1", "2", "3", "7", "9"], 1, 3);
  const frac = rng() < 0.4 ? `.${buildRandomString(rng, ["0", "5", "9"], 1, 2)}` : "";
  return `${neg}${intPart}${frac}`;
}

function randIntStr(rng: () => number): string {
  const neg = rng() < 0.35 ? "-" : "";
  return `${neg}${buildRandomString(rng, ["0", "1", "4", "8", "9"], 1, 4)}`;
}

const re = (src: string): RegExp => new RegExp(src);

const TEMPLATE_CASES: TemplateCase[] = [
  {
    name: "num+num+Z",
    schema: z.templateLiteral([z.number(), z.number(), "Z"]),
    mini: zm.templateLiteral([zm.number(), zm.number(), "Z"]),
    maxLen: 16,
    expectAccept: true,
    makeValid: (r) => `${randNumStr(r)}${randNumStr(r)}Z`,
  },
  {
    name: "num+num+num+Z",
    schema: z.templateLiteral([z.number(), z.number(), z.number(), "Z"]),
    mini: zm.templateLiteral([zm.number(), zm.number(), zm.number(), "Z"]),
    maxLen: 14,
    expectAccept: true,
    makeValid: (r) => `${randNumStr(r)}${randNumStr(r)}${randNumStr(r)}Z`,
  },
  {
    name: "int+int+Z",
    schema: z.templateLiteral([z.int(), z.int(), "Z"]),
    mini: zm.templateLiteral([zm.int(), zm.int(), "Z"]),
    maxLen: 16,
    expectAccept: true,
    makeValid: (r) => `${randIntStr(r)}${randIntStr(r)}Z`,
  },
  {
    name: "bigint+bigint+Z",
    schema: z.templateLiteral([z.bigint(), z.bigint(), "Z"]),
    mini: zm.templateLiteral([zm.bigint(), zm.bigint(), "Z"]),
    maxLen: 16,
    expectAccept: true,
    makeValid: (r) => `${randIntStr(r)}${r() < 0.5 ? "n" : ""}${randIntStr(r)}${r() < 0.5 ? "n" : ""}Z`,
  },
  {
    name: "hex+a+hex+Z",
    schema: z.templateLiteral([z.hex(), "a", z.hex(), "Z"]),
    maxLen: 16,
    expectAccept: true,
    makeValid: (r) =>
      `${buildRandomString(r, ["0", "9", "a", "f", "A", "F"], 0, 5)}a${buildRandomString(r, ["0", "9", "a", "f", "A", "F"], 0, 5)}Z`,
  },
  {
    name: "cuid2+cuid2+Z",
    schema: z.templateLiteral([z.cuid2(), z.cuid2(), "Z"]),
    maxLen: 16,
    expectAccept: true,
    makeValid: (r) =>
      `${buildRandomString(r, ["a", "z", "0", "9"], 1, 5)}${buildRandomString(r, ["a", "z", "0", "9"], 1, 5)}Z`,
  },
  {
    name: "lowercase-lowercase+A",
    schema: z.templateLiteral([z.string().lowercase(), "-", z.string().lowercase(), "A"]),
    allowLong: true,
    expectAccept: true,
    makeValid: (r) =>
      `${buildRandomString(r, ["a", "z", "0", "_", "😀", "\n", " "], 0, 6)}-${buildRandomString(r, ["a", "z", "0", "中", "\u2028"], 0, 6)}A`,
  },
  {
    name: "uppercase-uppercase+a",
    schema: z.templateLiteral([z.string().uppercase(), "-", z.string().uppercase(), "a"]),
    allowLong: true,
    expectAccept: true,
    makeValid: (r) =>
      `${buildRandomString(r, ["A", "Z", "0", "_", "😀", "\n", " "], 0, 6)}-${buildRandomString(r, ["A", "Z", "0", "中"], 0, 6)}a`,
  },
  {
    name: "base64url-base64url+!",
    schema: z.templateLiteral([z.base64url(), "-", z.base64url(), "!"]),
    maxLen: 20,
    expectAccept: true,
    makeValid: (r) => {
      const b = () => pick(r, ["", "ab", "abc", "abcd", "ab_c-d", "A0_-"]);
      return `${b()}-${b()}!`;
    },
  },
  {
    name: "base64+base64+!",
    schema: z.templateLiteral([z.base64(), z.base64(), "!"]),
    maxLen: 20,
    expectAccept: true,
    makeValid: (r) => {
      const b = () => pick(r, ["", "AA==", "AAA=", "AAAA", "ab+/", "abcdEF=="]);
      return `${b()}${b()}!`;
    },
  },
  {
    name: "optionalStr-optionalStr+!",
    schema: z.templateLiteral([z.string().optional(), "-", z.string().optional(), "!"]),
    mini: zm.templateLiteral([zm.optional(zm.string()), "-", zm.optional(zm.string()), "!"]),
    allowLong: true,
    expectAccept: true,
    makeValid: (r) =>
      `${r() < 0.3 ? "" : buildRandomString(r, ["a", "Z", "-", "\n", "😀", "\uD800"], 0, 6)}-${r() < 0.3 ? "" : buildRandomString(r, ["b", "0", "-", "\u2029"], 0, 6)}!`,
  },
  {
    name: "nullableStr-nullableStr+!",
    schema: z.templateLiteral([z.string().nullable(), "-", z.string().nullable(), "!"]),
    mini: zm.templateLiteral([zm.nullable(zm.string()), "-", zm.nullable(zm.string()), "!"]),
    allowLong: true,
    expectAccept: true,
    makeValid: (r) =>
      `${r() < 0.4 ? "null" : buildRandomString(r, ["a", "Z", "\n", "😀"], 0, 5)}-${r() < 0.4 ? "null" : buildRandomString(r, ["b", "0", "\t"], 0, 5)}!`,
  },
  {
    name: "str+literalDash+str+!",
    schema: z.templateLiteral([z.string(), z.literal("-"), z.string(), "!"]),
    mini: zm.templateLiteral([zm.string(), zm.literal("-"), zm.string(), "!"]),
    allowLong: true,
    expectAccept: true,
    makeValid: (r) =>
      `${buildRandomString(r, ["a", "-", "\n", "😀", "\uD800"], 0, 8)}-${buildRandomString(r, ["b", "-", "\r", "中"], 0, 8)}!`,
  },
  {
    name: "strMax4-strMax4+!",
    schema: z.templateLiteral([z.string().max(4), "-", z.string().max(4), "!"]),
    allowLong: true,
    expectAccept: true,
    makeValid: (r) =>
      `${buildRandomString(r, ["a", "B", "-", "\n", "😀"], 0, 3)}-${buildRandomString(r, ["x", "0", "\t"], 0, 4)}!`,
  },
  {
    name: "str+num+!",
    schema: z.templateLiteral([z.string(), z.number(), "!"]),
    mini: zm.templateLiteral([zm.string(), zm.number(), "!"]),
    allowLong: true,
    expectAccept: true,
    makeValid: (r) => `${buildRandomString(r, ["a", "-", "0", "\n", "😀"], 0, 8)}${randNumStr(r)}!`,
  },
  {
    name: "unionNumOrStr1to3+unionSep+int",
    schema: z.templateLiteral([
      z.union([z.number(), z.string().min(1).max(3)]),
      z.union([z.literal("-"), z.literal("_")]),
      z.int(),
    ]),
    allowLong: true,
    expectAccept: true,
    makeValid: (r) => {
      const left = r() < 0.5 ? randNumStr(r) : buildRandomString(r, ["a", "Z", "x", "😀"], 1, 2);
      const sep = r() < 0.5 ? "-" : "_";
      return `${left}${sep}${randIntStr(r)}`;
    },
  },
  {
    name: "mac+!",
    schema: z.templateLiteral([z.mac(), "!"]),
    allowLong: true,
    expectAccept: true,
    makeValid: (r) => {
      const upper = r() < 0.5;
      const chars = upper ? ["0", "9", "A", "F"] : ["0", "9", "a", "f"];
      const octets = Array.from({ length: 6 }, () => `${pick(r, chars)}${pick(r, chars)}`).join(":");
      return upper ? octets : `${octets}!`;
    },
  },
  {
    name: "regex(foo|bar)",
    schema: z.templateLiteral([z.string().regex(/foo|bar/)]),
    allowLong: true,
    expectAccept: true,
    makeValid: (r) =>
      r() < 0.5
        ? `foo${buildRandomString(r, ["a", "b", "\n", "😀"], 0, 6)}`
        : `${buildRandomString(r, ["a", "b", "\n", "😀"], 0, 6)}bar`,
  },
  {
    name: "regex(annexB-literal-brace)",
    schema: z.templateLiteral([z.string().regex(/(?:a)(?:{2,x})/)]),
    allowLong: true,
    expectAccept: true,
    makeValid: () => "a{2,x}",
  },
  {
    name: "regex(annexB-unmatched-bracket)",
    schema: z.templateLiteral([z.string().regex(/a]/)]),
    allowLong: true,
    expectAccept: true,
    makeValid: () => "a]",
  },
  {
    name: "regex(escaped-dollar)",
    schema: z.templateLiteral([z.string().regex(/a\$/)]),
    allowLong: true,
    expectAccept: true,
    makeValid: (r) => `a$${buildRandomString(r, ["x", "0", "\n", "😀"], 0, 6)}`,
  },
  {
    name: "regex(escaped-dollar)+str",
    schema: z.templateLiteral([z.string().regex(/a\$/), z.string()]),
    allowLong: true,
    expectAccept: true,
    makeValid: (r) => `a[${pick(r, [" ", "\t", "x", "0", "😀"])}${"]".repeat(randInt(r, 5))}`,
  },
  {
    name: "impossibleRange+num",
    schema: z.templateLiteral([z.string().min(8).length(5), z.number()]),
    allowLong: true,
    expectAccept: false,
  },
  {
    name: "emptyEnum+num",
    schema: z.templateLiteral([z.enum({}), z.number()]),
    allowLong: true,
    expectAccept: false,
  },
  {
    name: "bool:null:undefined",
    schema: z.templateLiteral([z.boolean(), ":", z.null(), ":", z.undefined()]),
    mini: zm.templateLiteral([zm.boolean(), ":", zm.null(), ":", zm.undefined()]),
    allowLong: true,
    expectAccept: true,
    makeValid: (r) => `${r() < 0.5 ? "true" : "false"}:null:undefined`,
  },
  {
    name: "regex(dot-plus)+!",
    schema: z.templateLiteral([z.string().regex(/.+/), "!"]),
    mini: zm.templateLiteral([zm.string().check(zm.regex(/.+/)), "!"]),
    allowLong: true,
    expectAccept: true,
    makeValid: (r) => `${buildRandomString(r, ["a", "Z", "0", "😀", "\uD800", "\t", "\u180e", "\x00"], 1, 8)}!`,
  },
  {
    name: "regex(ws-plus)+regex(nonws-plus)",
    schema: z.templateLiteral([z.string().regex(/\s+/), z.string().regex(/\S+/)]),
    mini: zm.templateLiteral([zm.string().check(zm.regex(/\s+/)), zm.string().check(zm.regex(/\S+/))]),
    allowLong: true,
    expectAccept: true,
    makeValid: (r) =>
      `${buildRandomString(r, WHITESPACE_CHARS, 1, 4)}${buildRandomString(r, ["a", "0", "😀", "\u180e", "\u0085", "\u200b", "\x00"], 1, 4)}`,
  },
  {
    name: "regex(bs-class-x)+regex(word-boundary-foo)",
    schema: z.templateLiteral([z.string().regex(/[\b]x/), z.string().regex(/\bfoo\b/)]),
    mini: zm.templateLiteral([zm.string().check(zm.regex(/[\b]x/)), zm.string().check(zm.regex(/\bfoo\b/))]),
    allowLong: true,
    expectAccept: false,
  },
  {
    name: "regex(bs-class-x)+space+regex(word-boundary-foo)",
    schema: z.templateLiteral([z.string().regex(/[\b]x/), " ", z.string().regex(/\bfoo\b/)]),
    mini: zm.templateLiteral([zm.string().check(zm.regex(/[\b]x/)), " ", zm.string().check(zm.regex(/\bfoo\b/))]),
    allowLong: true,
    expectAccept: true,
    makeValid: () => "\x08x foo",
  },
  {
    name: "regex(empty-class)",
    schema: z.templateLiteral([z.string().regex(re("[]"))]),
    mini: zm.templateLiteral([zm.string().check(zm.regex(re("[]")))]),
    allowLong: true,
    expectAccept: false,
  },
  {
    name: "regex(inverted-empty-class-plus)",
    schema: z.templateLiteral([z.string().regex(re("[^]+"))]),
    mini: zm.templateLiteral([zm.string().check(zm.regex(re("[^]+")))]),
    allowLong: true,
    expectAccept: true,
    makeValid: (r) => buildRandomString(r, ["a", "\n", "\r", "\u2028", "\u2029", "😀", "\uD800", "\x00"], 1, 8),
  },
  {
    name: "regex(nullable-kleene-loop)",
    schema: z.templateLiteral([z.string().regex(/(?:a*)*b/)]),
    mini: zm.templateLiteral([zm.string().check(zm.regex(/(?:a*)*b/))]),
    maxLen: 12,
    expectAccept: true,
    makeValid: (r) => `${"a".repeat(randInt(r, 8))}b`,
  },
  {
    name: "regex(lazy-quantifier)",
    schema: z.templateLiteral([z.string().regex(/a+?b/)]),
    mini: zm.templateLiteral([zm.string().check(zm.regex(/a+?b/))]),
    maxLen: 12,
    expectAccept: true,
    makeValid: (r) => `${"a".repeat(1 + randInt(r, 7))}b`,
  },
  {
    name: "regex(lookahead)",
    schema: z.templateLiteral([z.string().regex(/(?=a)ab/)]),
    mini: zm.templateLiteral([zm.string().check(zm.regex(/(?=a)ab/))]),
    allowLong: true,
    expectAccept: true,
    makeValid: () => "ab",
  },
  {
    name: "regex(backreference)",
    schema: z.templateLiteral([z.string().regex(/(a)\1/)]),
    mini: zm.templateLiteral([zm.string().check(zm.regex(/(a)\1/))]),
    allowLong: true,
    expectAccept: true,
    makeValid: () => "aa",
  },
  {
    name: "regex(annexB-empty-min-brace)",
    schema: z.templateLiteral([z.string().regex(/a{,3}/)]),
    mini: zm.templateLiteral([zm.string().check(zm.regex(/a{,3}/))]),
    allowLong: true,
    expectAccept: true,
    makeValid: () => "a{,3}",
  },
  {
    name: "regex(control-hex-class)",
    schema: z.templateLiteral([z.string().regex(re("[\\x00\\t\\v\\f]"))]),
    mini: zm.templateLiteral([zm.string().check(zm.regex(re("[\\x00\\t\\v\\f]")))]),
    allowLong: true,
    expectAccept: true,
    makeValid: (r) => pick(r, ["\x00", "\t", "\v", "\f"]),
  },
  {
    name: "multi-enum-4x+!",
    schema: z.templateLiteral([
      z.enum(["a", "aa", "aaa", "ab"]),
      z.enum(["a", "aa", "b"]),
      z.enum(["a", "b", "bb"]),
      z.enum(["a", "aa"]),
      "!",
    ]),
    mini: zm.templateLiteral([
      zm.enum(["a", "aa", "aaa", "ab"]),
      zm.enum(["a", "aa", "b"]),
      zm.enum(["a", "b", "bb"]),
      zm.enum(["a", "aa"]),
      "!",
    ]),
    maxLen: 14,
    expectAccept: true,
    makeValid: (r) =>
      `${pick(r, ["a", "aa", "aaa", "ab"])}${pick(r, ["a", "aa", "b"])}${pick(r, ["a", "b", "bb"])}${pick(r, ["a", "aa"])}!`,
  },
  {
    name: "named-capture-nested-quant+!",
    schema: z.templateLiteral([z.string().regex(/(?<g>a+)+/), "!"]),
    mini: zm.templateLiteral([zm.string().check(zm.regex(/(?<g>a+)+/)), "!"]),
    maxLen: 12,
    expectAccept: true,
    makeValid: (r) => `${"a".repeat(1 + randInt(r, 8))}!`,
  },
  {
    name: "named-capture-unicode-and-dup",
    schema: z.templateLiteral([z.string().regex(re("(?<\\u0061>a|aa)(?:(?<x>b)|(?<x>c))+")), "!"]),
    maxLen: 14,
    expectAccept: true,
    makeValid: (r) => `${pick(r, ["a", "aa"])}${buildRandomString(r, ["b", "c"], 1, 5)}!`,
  },
  {
    name: "lookbehind-fallback-parity",
    schema: z.templateLiteral([z.string().regex(/a(?<=a)b+/), z.string().regex(/b+/)]),
    maxLen: 14,
    expectAccept: true,
    makeValid: (r) => `a${"b".repeat(2 + randInt(r, 6))}`,
  },
  {
    name: "repeat-atom-chained-bounds",
    schema: z.templateLiteral([z.string().min(2).max(4), z.string().min(2).max(4), "!"]),
    mini: zm.templateLiteral([
      zm.string().check(zm.minLength(2), zm.maxLength(4)),
      zm.string().check(zm.minLength(2), zm.maxLength(4)),
      "!",
    ]),
    allowLong: true,
    expectAccept: true,
    makeValid: (r) => `${buildRandomString(r, ["a", "B", "\n", "😀", "\u2028"], 4, 8)}!`,
  },
  {
    name: "repeat-atom-dot-chained",
    schema: z.templateLiteral([z.string().regex(/.{2,5}/), z.string().regex(/.{2,5}/)]),
    allowLong: true,
    expectAccept: true,
    makeValid: (r) => buildRandomString(r, ["a", "0", "😀", "\t", " "], 4, 10),
  },
  {
    name: "repeat-atom-large-range+!",
    schema: z.templateLiteral([z.string().min(200).max(600), z.string().min(200).max(600), "!"]),
    allowLong: true,
    expectAccept: true,
    makeValid: (r) => `${"a".repeat(400 + randInt(r, 801))}!`,
  },
  {
    name: "repeat-atom-str+strMax500+!",
    schema: z.templateLiteral([z.string(), z.string().max(500), "!"]),
    allowLong: true,
    expectAccept: true,
    makeValid: (r) => `${"x".repeat(randInt(r, 900))}!`,
  },
  {
    name: "repeat-atom-parity-loop",
    schema: z.templateLiteral([z.string().regex(/(?:aa)*a{2,6}/), "!"]),
    maxLen: 14,
    expectAccept: true,
    makeValid: (r) => `${"a".repeat(2 + randInt(r, 10))}!`,
  },
  {
    name: "repeat-atom-nested-loop",
    schema: z.templateLiteral([z.string().regex(/(?:a{2,3})+/), "!"]),
    maxLen: 12,
    expectAccept: true,
    makeValid: (r) => `${"a".repeat(2 + randInt(r, 8))}!`,
  },
  {
    name: "lookahead-iban+num+!",
    schema: z.templateLiteral([z.iban(), z.number(), "!"]),
    mini: zm.templateLiteral([zm.iban(), zm.number(), "!"]),
    maxLen: 40,
    expectAccept: true,
    makeValid: (r) => {
      const cc = pick(r, ["DE", "GB", "FR", "NL"]);
      const cd = pick(r, ["44", "82", "14", "02", "98"]);
      const bban = buildRandomString(r, ["0", "9", "A", "Z"], 11, 18);
      return `${cc}${cd}${bban}${randNumStr(r)}!`;
    },
  },
  {
    name: "lookahead-iso-duration+num+!",
    schema: z.templateLiteral([z.iso.duration(), z.number(), "!"]),
    mini: zm.templateLiteral([zm.iso.duration(), zm.number(), "!"]),
    maxLen: 20,
    expectAccept: true,
    makeValid: (r) => {
      const d = pick(r, ["P1Y", "P2W", "P1Y2M3D", "PT1H", "P1DT2H3M4.5S", "PT0,5S"]);
      return `${d}${randNumStr(r)}!`;
    },
  },
  {
    name: "lookahead-unanchored-iso-duration",
    schema: z.templateLiteral([z.string(), z.iso.duration(), "!"]),
    allowLong: true,
    expectAccept: true,
    makeValid: (r) => {
      const pre = buildRandomString(r, ["P", "a", "W", "1", "\n"], 0, 80);
      const d = pick(r, ["P1Y", "P2W", "PT1H", "P3M4D"]);
      return `${pre}${d}!`;
    },
  },
  {
    name: "lookahead-nested-backward",
    schema: z.templateLiteral([z.string(), z.string().regex(/(?=a(?=b)bc)[abc]+/), "!"]),
    allowLong: true,
    expectAccept: true,
    makeValid: (r) =>
      `${buildRandomString(r, ["a", "b", "c"], 0, 80)}abc${buildRandomString(r, ["a", "b", "c"], 0, 4)}!`,
  },
  {
    name: "lookahead-hostname+!",
    schema: z.templateLiteral([z.string(), z.hostname(), "!"]),
    allowLong: true,
    expectAccept: true,
    makeValid: (r) => `${buildRandomString(r, ["a", ".", "x", "-"], 0, 40)}a.com!`,
  },
];

describe("z.templateLiteral deterministic differential fuzzer", () => {
  const { shortCorpus, longCorpus } = buildGlobalCorpus();

  test("corpus covers >= 2,500 distinct edge, Unicode, and long strings", () => {
    expect(shortCorpus.length + longCorpus.length).toBeGreaterThanOrEqual(2_500);
    expect(longCorpus.some((s) => s.length >= 1_900)).toBe(true);
  });

  for (const tc of TEMPLATE_CASES) {
    test(`differential parity: ${tc.name}`, () => {
      const rng = makeRng(0x9e3779b9 ^ tc.name.length);
      const compiled = z.compile(tc.schema, { strict: true });
      const oracle = new RegExp(tc.schema._zod.pattern.source, tc.schema._zod.pattern.flags);

      const candidates: string[] = [];
      for (const s of shortCorpus) {
        if (tc.maxLen === undefined || s.length <= tc.maxLen) candidates.push(s);
      }
      if (tc.allowLong) {
        for (const s of longCorpus) candidates.push(s);
      }
      if (tc.makeValid) {
        for (let i = 0; i < 40; i++) {
          const v = tc.makeValid(rng);
          candidates.push(v);
          candidates.push(mutateNearMiss(rng, v));
        }
      }

      let acceptCount = 0;
      let rejectCount = 0;

      for (const input of candidates) {
        const expected = oracle.test(input);
        const runtime = tc.schema.safeParse(input).success;
        const aot = compiled.safeParse(input).success;
        expect(runtime, `${tc.name} runtime mismatch on ${JSON.stringify(input.slice(0, 80))}`).toBe(expected);
        expect(aot, `${tc.name} compiled mismatch on ${JSON.stringify(input.slice(0, 80))}`).toBe(runtime);
        if (tc.mini) {
          const miniRes = tc.mini.safeParse(input).success;
          expect(miniRes, `${tc.name} mini mismatch on ${JSON.stringify(input.slice(0, 80))}`).toBe(runtime);
        }
        if (expected) acceptCount++;
        else rejectCount++;
      }

      expect(rejectCount, `${tc.name}: expected rejections`).toBeGreaterThan(0);
      if (tc.expectAccept) {
        expect(acceptCount, `${tc.name}: expected acceptances`).toBeGreaterThan(0);
      } else {
        expect(acceptCount, `${tc.name}: impossible template must accept 0 inputs`).toBe(0);
      }
    });
  }
});
