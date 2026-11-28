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

function assertCleanProto(value: unknown): void {
  expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  expect(({} as Record<string, unknown>).polluted2).toBeUndefined();
  if (value !== null && typeof value === "object") {
    const proto = Object.getPrototypeOf(value);
    expect(proto === Object.prototype || proto === Array.prototype || proto === null).toBe(true);
    expect((value as Record<string, unknown>).polluted).toBeUndefined();
  }
}

describe("prototype pollution hardening", () => {
  const protoPayloads = () => [
    JSON.parse('{"__proto__":{"polluted":true},"a":"ok","b":1,"kind":"a"}'),
    JSON.parse(
      '{"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted2":true}},"prototype":{"polluted":true},"a":"ok","b":1,"kind":"b"}'
    ),
    Object.assign(Object.create(null), {
      a: "ok",
      b: 1,
      kind: "a",
      ["__proto__"]: { polluted: true },
      constructor: { prototype: { polluted2: true } },
    }),
    Object.defineProperty({ a: "ok", b: 1, kind: "b" }, "__proto__", {
      value: { polluted: true },
      enumerable: true,
      configurable: true,
      writable: true,
    }),
  ];

  test("object, strictObject, looseObject resist prototype pollution across classic, compiled, and mini", () => {
    const classicObj = z.object({ a: z.string() });
    const classicStrict = z.strictObject({ a: z.string() });
    const classicLoose = z.looseObject({ a: z.string() });
    const miniObj = zm.object({ a: zm.string() });
    const miniStrict = zm.strictObject({ a: zm.string() });
    const miniLoose = zm.looseObject({ a: zm.string() });

    // strip and loose objects must succeed on matching payloads while keeping prototype clean and dropping __proto__
    for (const schema of [
      classicObj,
      z.compile(classicObj),
      miniObj,
      classicLoose,
      z.compile(classicLoose),
      miniLoose,
    ]) {
      for (const payload of protoPayloads()) {
        const res = schema.safeParse(payload);
        expect(res.success).toBe(true);
        if (res.success) {
          assertCleanProto(res.data);
          expect(Object.getPrototypeOf(res.data)).toBe(Object.prototype);
          expect(Object.hasOwn(res.data, "__proto__")).toBe(false);
        }
        assertCleanProto({});
      }
    }

    // strictObject must reject minimal payload whose only unrecognized key is __proto__
    for (const schema of [classicStrict, z.compile(classicStrict), miniStrict]) {
      const minimal = JSON.parse('{"a":"ok","__proto__":{"polluted":true}}');
      const res = schema.safeParse(minimal);
      expect(res.success).toBe(false);
      if (!res.success) expect(res.error.issues[0]!.code).toBe("unrecognized_keys");
      assertCleanProto({});
    }
  });

  test("record, looseRecord, intersection, discriminatedUnion, and fromJSONSchema resist prototype pollution", () => {
    const recAny = z.record(z.string(), z.unknown());
    const recStr = z.record(z.string(), z.string());
    const looseRec = z.looseRecord(z.string(), z.unknown());
    const inter = z.intersection(z.object({ a: z.string() }), z.looseObject({ b: z.number() }));
    const disc = z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("a"), a: z.string() }),
      z.looseObject({ kind: z.literal("b"), b: z.number() }),
    ]);
    const fromJsLoose = z.fromJSONSchema({
      type: "object",
      properties: { a: { type: "string" } },
      additionalProperties: true,
    });
    const fromJsStrict = z.fromJSONSchema({
      type: "object",
      properties: { a: { type: "string" } },
      additionalProperties: false,
    });
    const fromJsRec = z.fromJSONSchema({
      type: "object",
      additionalProperties: { type: "string" },
    });

    // containers accepting matching payloads must succeed without leaking __proto__ or polluting prototypes
    for (const schema of [
      recAny,
      z.compile(recAny),
      looseRec,
      inter,
      z.compile(inter),
      disc,
      z.compile(disc),
      fromJsLoose,
      zm.record(zm.string(), zm.unknown()),
      zm.looseRecord(zm.string(), zm.unknown()),
    ]) {
      for (const payload of protoPayloads()) {
        const res = schema.safeParse(payload);
        expect(res.success).toBe(true);
        if (res.success) {
          assertCleanProto(res.data);
          expect(Object.getPrototypeOf(res.data)).toBe(Object.prototype);
          expect(Object.hasOwn(res.data as object, "__proto__")).toBe(false);
        }
        assertCleanProto({});
      }
    }

    // string-valued records must execute their success path on string-valued __proto__ payload
    for (const schema of [recStr, z.compile(recStr), zm.record(zm.string(), zm.string()), fromJsRec]) {
      const res = schema.safeParse(JSON.parse('{"__proto__":"evil","a":"ok"}'));
      expect(res.success).toBe(true);
      if (res.success) {
        assertCleanProto(res.data);
        expect(Object.getPrototypeOf(res.data)).toBe(Object.prototype);
        expect(Object.hasOwn(res.data as object, "__proto__")).toBe(false);
        expect((res.data as Record<string, unknown>).a).toBe("ok");
      }
      assertCleanProto({});
    }

    // fromJSONSchema strict object rejects minimal __proto__-only extra key
    const strictRes = fromJsStrict.safeParse(JSON.parse('{"a":"ok","__proto__":{"polluted":true}}'));
    expect(strictRes.success).toBe(false);
    assertCleanProto({});
  });

  test("nested and null-prototype inputs never leak polluted prototypes", () => {
    const schema = z.object({
      outer: z.looseObject({ inner: z.record(z.string(), z.unknown()) }),
    });
    const payload = JSON.parse(
      '{"outer":{"__proto__":{"polluted":true},"inner":{"__proto__":{"polluted":true},"k":1}}}'
    );
    const res = schema.safeParse(payload);
    expect(res.success).toBe(true);
    if (res.success) {
      assertCleanProto(res.data);
      assertCleanProto(res.data.outer);
      assertCleanProto(res.data.outer.inner);
    }
  });
});

describe("seeded deterministic adversarial fuzzer", () => {
  const targetSchema = z.object({
    id: z.number().int().min(0).optional(),
    name: z.string().min(1).max(64).default("anon"),
    tags: z.array(z.string()).max(10).optional(),
    meta: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])).optional(),
    payload: z
      .discriminatedUnion("t", [
        z.object({ t: z.literal("a"), v: z.number() }),
        z.object({ t: z.literal("b"), v: z.string() }),
      ])
      .optional(),
  });
  const compiledTarget = z.compile(targetSchema);
  const miniTarget = zm.object({
    id: zm.optional(zm.number()),
    name: zm._default(zm.string(), "anon"),
    tags: zm.optional(zm.array(zm.string())),
    meta: zm.optional(zm.record(zm.string(), zm.union([zm.string(), zm.number(), zm.boolean(), zm.null()]))),
  });

  function makeDeepObject(depth: number): Record<string, unknown> {
    let cur: Record<string, unknown> = { leaf: "end" };
    for (let i = 0; i < depth; i++) cur = { next: cur, level: i };
    return cur;
  }

  function makeDeepArray(depth: number): unknown[] {
    let cur: unknown[] = [1];
    for (let i = 0; i < depth; i++) cur = [cur];
    return cur;
  }

  function genValue(rng: () => number, depth: number): unknown {
    const weirdPrimitives: unknown[] = [
      undefined,
      null,
      true,
      false,
      0,
      -0,
      1,
      -1,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      Number.MAX_SAFE_INTEGER + 2,
      BigInt(12345678901234567890n),
      Symbol("fuzz"),
      "",
      "\0",
      "\uD800",
      "\uDC00",
      "hi\uD800there",
      "normal",
      new Date(Number.NaN),
      new Date(0),
      new Map([["k", 1]]),
      new Set([1, 2]),
      new Uint8Array([1, 2, 3]),
      () => 42,
    ];
    if (depth <= 0 || rng() < 0.45) {
      return weirdPrimitives[Math.floor(rng() * weirdPrimitives.length)];
    }
    const kind = Math.floor(rng() * 6);
    if (kind === 0) {
      const len = Math.floor(rng() * 5);
      const arr: unknown[] = [];
      for (let i = 0; i < len; i++) arr.push(genValue(rng, depth - 1));
      return arr;
    }
    if (kind === 1) {
      // sparse array
      const arr = new Array(4);
      arr[1] = genValue(rng, depth - 1);
      return arr;
    }
    if (kind === 2) {
      // null-prototype object
      const obj = Object.create(null) as Record<string, unknown>;
      obj.id = genValue(rng, depth - 1);
      obj.name = genValue(rng, depth - 1);
      return obj;
    }
    if (kind === 3) {
      return new Proxy(
        { id: 1, name: "proxied", tags: ["x"] },
        {
          get(target, prop, receiver) {
            return Reflect.get(target, prop, receiver);
          },
        }
      );
    }
    const keys = ["id", "name", "tags", "meta", "payload", "t", "v", "constructor", "toString", "__proto__"];
    const obj: Record<string, unknown> = {};
    const count = 1 + Math.floor(rng() * 4);
    for (let i = 0; i < count; i++) {
      const k = keys[Math.floor(rng() * keys.length)]!;
      Object.defineProperty(obj, k, {
        value: genValue(rng, depth - 1),
        enumerable: true,
        configurable: true,
        writable: true,
      });
    }
    return obj;
  }

  test("600+ seeded adversarial payloads never throw or pollute across classic, compiled, and mini", () => {
    const rng = makeRng(0x12345678);
    const payloads: unknown[] = [
      makeDeepObject(200),
      makeDeepArray(200),
      { id: 1, name: "valid", tags: ["a", "b"], meta: { x: 1, y: null }, payload: { t: "a", v: 42 } },
      { name: "minimal", payload: { t: "b", v: "hi" } },
      {},
    ];
    for (let i = 0; i < 600; i++) {
      payloads.push(genValue(rng, 4));
    }

    let passCount = 0;
    let failCount = 0;
    for (const input of payloads) {
      const r1 = targetSchema.safeParse(input);
      const r2 = compiledTarget.safeParse(input);
      const r3 = miniTarget.safeParse(input);
      expect(typeof r1.success).toBe("boolean");
      expect(r2.success).toBe(r1.success);
      expect(typeof r3.success).toBe("boolean");
      if (r1.success && r2.success) {
        passCount++;
        expect(r2.data).toEqual(r1.data);
        assertCleanProto(r1.data);
        assertCleanProto(r2.data);
      } else {
        failCount++;
      }
      if (r3.success) assertCleanProto(r3.data);
    }
    expect(passCount).toBeGreaterThan(0);
    expect(failCount).toBeGreaterThan(0);
  });

  test("deeply nested recursive structures up to depth 200 parse safely", () => {
    type TreeNode = { n: number; child?: TreeNode | undefined };
    const Tree: z.ZodType<TreeNode> = z.object({
      n: z.number(),
      get child() {
        return Tree.optional();
      },
    });
    let deepValid: TreeNode = { n: 0 };
    for (let i = 1; i <= 200; i++) deepValid = { n: i, child: deepValid };

    const ok = Tree.safeParse(deepValid);
    expect(ok.success).toBe(true);
    if (ok.success) expect(ok.data.n).toBe(200);

    let deepInvalid: Record<string, unknown> = { n: "bad" };
    for (let i = 1; i <= 200; i++) deepInvalid = { n: i, child: deepInvalid };
    const bad = Tree.safeParse(deepInvalid);
    expect(bad.success).toBe(false);
    if (!bad.success) expect(bad.error.issues[0]!.path.length).toBe(201);
  });

  test("cyclic object and array graphs parse safely with memoizer in classic and mini", () => {
    const prevMemoizer = z.config().memoizer;
    z.config({ memoizer: z.memoizer() });
    try {
      interface CycleNode {
        id: number;
        next?: CycleNode | undefined;
        children: CycleNode[];
      }
      const ClassicNode: z.ZodType<CycleNode> = z.object({
        id: z.number(),
        get next() {
          return ClassicNode.optional();
        },
        get children() {
          return z.array(ClassicNode);
        },
      });
      const cycObj: Record<string, unknown> = { id: 1, children: [] };
      cycObj.next = cycObj;
      (cycObj.children as unknown[]).push(cycObj);

      const res = ClassicNode.safeParse(cycObj);
      expect(res.success).toBe(true);
      if (res.success) {
        expect(res.data.next).toBe(res.data);
        expect(res.data.children[0]).toBe(res.data);
      }

      const MiniNode: zm.ZodMiniType = zm.object({
        id: zm.number(),
        get next() {
          return zm.optional(MiniNode);
        },
        get children() {
          return zm.array(MiniNode);
        },
      });
      const miniRes = MiniNode.safeParse(cycObj);
      expect(miniRes.success).toBe(true);

      const badCyc: Record<string, unknown> = { id: "oops", children: [] };
      badCyc.next = badCyc;
      (badCyc.children as unknown[]).push(badCyc);
      expect(ClassicNode.safeParse(badCyc).success).toBe(false);
      expect(MiniNode.safeParse(badCyc).success).toBe(false);
    } finally {
      z.config({ memoizer: prevMemoizer });
    }
  });
});

describe("ReDoS time-bounded fuzzing", () => {
  const MAX_MS = 100;

  function assertFast(label: string, schema: z.ZodType, inputs: string[]): void {
    // warmup one tiny call before timing adversarial payloads
    schema.safeParse("a");
    for (const input of inputs) {
      const start = performance.now();
      const res = schema.safeParse(input);
      const elapsed = performance.now() - start;
      expect(typeof res.success).toBe("boolean");
      expect(elapsed, `${label} took ${elapsed.toFixed(1)}ms on len=${input.length}`).toBeLessThan(MAX_MS);
    }
  }

  test("all built-in string format validators stay under 100ms on 10k-50k adversarial inputs", () => {
    const N = 20_000;
    const cases: Array<[string, z.ZodType, string[]]> = [
      [
        "email",
        z.email(),
        [
          `${"a.".repeat(N)}@example.com!`,
          `${"a".repeat(N)}@${"a-".repeat(N)}.com!`,
          `${"a".repeat(N)}@${"a.".repeat(N)}a`,
          `a@${"b".repeat(50_000)}`,
        ],
      ],
      [
        "email(html5)",
        z.email({ pattern: z.regexes.html5Email }),
        [`${"a".repeat(N)}@${"a-".repeat(N)}!`, `${"a.".repeat(N)}@${"a.".repeat(N)}!`],
      ],
      [
        "email(rfc5322)",
        z.email({ pattern: z.regexes.rfc5322Email }),
        [`"${"a".repeat(N)}@${"a.".repeat(N)}!`, `${"a.".repeat(N)}@${"a.".repeat(N)}!`],
      ],
      ["email(unicode)", z.email({ pattern: z.regexes.unicodeEmail }), [`${"a".repeat(50_000)}@${"b".repeat(50_000)}`]],
      ["url", z.url(), [`https://${"a.".repeat(N)}com/${"p/".repeat(N)}`, `http://${"a".repeat(50_000)}@bad`]],
      ["httpUrl", z.httpUrl(), [`https://${"a.".repeat(N)}com/${"p/".repeat(N)}`, `https://${"a-".repeat(N)}.com`]],
      ["uuid", z.uuid(), [`${"a".repeat(50_000)}-0000-4000-8000-000000000000`, "0".repeat(50_000)]],
      [
        "iso.datetime",
        z.iso.datetime({ offset: true, local: true }),
        [`2026-01-01T00:00:00.${"0".repeat(50_000)}!`, `2026-02-29T${"0".repeat(50_000)}`],
      ],
      ["iso.date", z.iso.date(), [`${"2".repeat(50_000)}-02-29`, `2026-01-${"0".repeat(50_000)}`]],
      ["iso.time", z.iso.time(), [`12:34:56.${"9".repeat(50_000)}!`, "0".repeat(50_000)]],
      [
        "iso.duration",
        z.iso.duration(),
        [`P${"1".repeat(50_000)}Y`, `P${"0".repeat(50_000)}W!`, `P1Y2M3DT${"9".repeat(50_000)}S!`],
      ],
      [
        "extendedDuration",
        z.string().regex(z.regexes.extendedDuration),
        [`P${"1".repeat(50_000)}Y!`, `+P${"0".repeat(25_000)}T${"0".repeat(25_000)}!`],
      ],
      ["ipv4", z.ipv4(), [`${"255.".repeat(N)}255`, `${"1".repeat(50_000)}.1.1.1`]],
      ["ipv6", z.ipv6(), [`${"a:".repeat(N)}a`, `${":".repeat(50_000)}1`, `${"0000:".repeat(10_000)}!`]],
      ["cidrv4", z.cidrv4(), [`${"255.".repeat(N)}255/32`, `1.1.1.1/${"1".repeat(50_000)}`]],
      ["cidrv6", z.cidrv6(), [`${"a:".repeat(N)}a/64`, `${":".repeat(50_000)}/128`]],
      ["base64", z.base64(), [`${"AAAA".repeat(12_500)}!`, `${"=".repeat(50_000)}`]],
      ["base64url", z.base64url(), [`${"AAAA".repeat(12_500)}!`, `${"-".repeat(50_000)}!`]],
      ["hostname", z.hostname(), [`${"a-".repeat(N)}a.com!`, `${"a.".repeat(N)}!`]],
      ["domain", z.stringFormat("domain", z.regexes.domain), [`${"a-".repeat(N)}.com!`, `${"a.".repeat(N)}com!`]],
      ["e164", z.e164(), [`+${"1".repeat(50_000)}!`, "9".repeat(50_000)]],
      ["creditCard", z.creditCard(), [`${"4 ".repeat(25_000)}!`, `${"4-".repeat(25_000)}4`, "4".repeat(50_000)]],
      ["iban", z.iban(), [`DE89${"A".repeat(50_000)}`, `DE00${"0".repeat(50_000)}`]],
      ["emoji", z.emoji(), [`${"0".repeat(50_000)}!`, `${"😀".repeat(25_000)}!`, `${"\u200D".repeat(50_000)}`]],
      [
        "templateLiteral(prefix-num-suffix)",
        z.templateLiteral(["user_", z.number(), "_role_", z.enum(["admin", "member"])]),
        [`user_${"1".repeat(50_000)}_role_guest`, `${"user_1_".repeat(10_000)}`],
      ],
    ];

    for (const [label, schema, inputs] of cases) {
      assertFast(label, schema, inputs);
      assertFast(`${label}[compiled]`, z.compile(schema), inputs);
    }
  });
});

describe("red-team regression locks (bugs #2-#5)", () => {
  test("bug #2: treeifyError routes symbol paths to properties and $ZodError.init handles null-proto objects", () => {
    const customSym = Symbol("k");
    const symObj = z.object({
      [Symbol.iterator]: z.number(),
      [Symbol.unscopables]: z.number(),
      [customSym]: z.number(),
    });
    const res = symObj.safeParse({
      [Symbol.iterator]: "x",
      [Symbol.unscopables]: "y",
      [customSym]: "z",
    });
    expect(res.success).toBe(false);
    if (!res.success) {
      const tree = z.treeifyError(res.error) as {
        errors: string[];
        items?: unknown[];
        properties?: Record<PropertyKey, { errors: string[] }>;
      };
      expect(tree.items).toBeUndefined();
      expect(tree.properties?.[Symbol.iterator]?.errors.length).toBeGreaterThan(0);
      expect(tree.properties?.[Symbol.unscopables]?.errors.length).toBeGreaterThan(0);
      expect(tree.properties?.[customSym]?.errors.length).toBeGreaterThan(0);
    }

    const arrRes = z.array(z.number()).safeParse([1, "bad"]);
    expect(arrRes.success).toBe(false);
    if (!arrRes.success) {
      const tree = z.treeifyError(arrRes.error);
      expect(tree.items?.[1]?.errors.length).toBeGreaterThan(0);
    }

    const nullProtoErr = Object.create(null) as z.core.$ZodError;
    expect(() => z.core.$ZodError.init(nullProtoErr, [])).not.toThrow();
    expect(nullProtoErr.issues).toEqual([]);
    expect(typeof nullProtoErr.message).toBe("string");
  });

  test("bug #3: ZodMiniType.check preserves lazy shape getters and defaultValue factory getters", () => {
    type MiniNode = { name: string; next?: MiniNode | undefined };
    const MiniNodeSchema: zm.ZodMiniType<MiniNode> = zm
      .object({
        name: zm.string(),
        get next() {
          return zm.optional(MiniNodeSchema);
        },
      })
      .check(zm.refine((v) => v.name.length > 0));
    expect(MiniNodeSchema.parse({ name: "a", next: { name: "b" } })).toEqual({ name: "a", next: { name: "b" } });
    expect(MiniNodeSchema.safeParse({ name: "" }).success).toBe(false);

    let calls = 0;
    const miniDef = zm._default(zm.number(), () => ++calls).check(zm.gt(0));
    expect([miniDef.parse(undefined), miniDef.parse(undefined)]).toEqual([1, 2]);
  });

  test("bug #4: prototype-key error messages, symbol constructor.name, and ZodEnum.extract __proto__", () => {
    for (const fmt of ["toString", "__proto__", "constructor"] as const) {
      const r = z.stringFormat(fmt, /^a$/).safeParse("b");
      expect(r.success).toBe(false);
      if (!r.success) {
        const msg = r.error.issues[0]!.message;
        expect(msg).not.toContain("native code");
        expect(msg).not.toContain("[object Object]");
      }
    }

    const protoNameObj = Object.create({ constructor: { name: "toString" } });
    const rProto = z.string().safeParse(protoNameObj);
    expect(rProto.success).toBe(false);
    if (!rProto.success) {
      expect(rProto.error.issues[0]!.message).not.toContain("native code");
    }

    const symNameObj = Object.create({ constructor: { name: Symbol("x") } });
    const rSym = z.string().safeParse(symNameObj);
    expect(rSym.success).toBe(false);
    if (!rSym.success) {
      expect(typeof rSym.error.issues[0]!.message).toBe("string");
    }

    const protoEnum = z.enum(["__proto__", "a"]).extract(["__proto__"]);
    expect(protoEnum.options).toEqual(["__proto__"]);
    expect(protoEnum.parse("__proto__")).toBe("__proto__");
    expect(protoEnum.safeParse("a").success).toBe(false);
  });

  test("bug #5: compiled z.property reads getters once, islands coercion, supports symbol keys, and matches runtime on nullish/primitives", () => {
    const propSchema = z.any().check(z.property("a", z.string().min(1)));
    const compiledProp = z.compile(propSchema, { strict: true });

    let rtReads = 0;
    const rtObj = {
      get a() {
        rtReads++;
        return "ok";
      },
    };
    let cmpReads = 0;
    const cmpObj = {
      get a() {
        cmpReads++;
        return "ok";
      },
    };
    expect(propSchema.safeParse(rtObj).success).toBe(true);
    expect(compiledProp.safeParse(cmpObj).success).toBe(true);
    expect(rtReads).toBe(1);
    expect(cmpReads).toBe(1);

    let flipReads = 0;
    const flipObj = {
      get a() {
        flipReads++;
        return flipReads === 1 ? "ok" : "";
      },
    };
    expect(compiledProp.safeParse(flipObj).success).toBe(true);
    expect(flipReads).toBe(1);

    const coerceProp = z.any().check(z.property("a", z.coerce.number()));
    const compiledCoerceProp = z.compile(coerceProp, { strict: true });
    expect(compiledCoerceProp.safeParse({ a: "42" }).success).toBe(coerceProp.safeParse({ a: "42" }).success);
    expect(compiledCoerceProp.safeParse({ a: "nope" }).success).toBe(coerceProp.safeParse({ a: "nope" }).success);

    const symKey = Symbol("k");
    const symProp = z.any().check(z.property(symKey as unknown as string, z.string()));
    const compiledSymProp = z.compile(symProp, { strict: true });
    expect(compiledSymProp.safeParse({ [symKey]: "hi" }).success).toBe(symProp.safeParse({ [symKey]: "hi" }).success);
    expect(compiledSymProp.safeParse({ [symKey]: 123 }).success).toBe(symProp.safeParse({ [symKey]: 123 }).success);

    for (const val of [null, undefined, 42, "str", true]) {
      let rtOk = false;
      let rtThrew = false;
      try {
        rtOk = propSchema.safeParse(val).success;
      } catch {
        rtThrew = true;
      }
      let cmpOk = false;
      let cmpThrew = false;
      try {
        cmpOk = compiledProp.safeParse(val).success;
      } catch {
        cmpThrew = true;
      }
      expect(cmpThrew).toBe(rtThrew);
      expect(cmpOk).toBe(rtOk);
    }
  });
});
