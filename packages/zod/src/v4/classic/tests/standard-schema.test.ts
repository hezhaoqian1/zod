import { expect, test } from "vitest";

import * as z from "zod/v4";

test("length checks", async () => {
  const schema = z.string();
  const result = await schema["~standard"].validate(12);
  expect(result).toMatchInlineSnapshot(`
    {
      "issues": [
        {
          "code": "invalid_type",
          "expected": "string",
          "message": "Invalid input: expected string, received number",
          "path": [],
        },
      ],
    }
  `);
});

test("length checks", async () => {
  const schema = z.string();
  const result = await schema["~standard"].validate("asdf");
  expect(result).toMatchInlineSnapshot(`
    {
      "value": "asdf",
    }
  `);
});

test("length checks", async () => {
  const schema = z.string().refine(async (val) => val.length > 5);
  const result = await schema["~standard"].validate(12);
  expect(result).toMatchInlineSnapshot(`
    {
      "issues": [
        {
          "code": "invalid_type",
          "expected": "string",
          "message": "Invalid input: expected string, received number",
          "path": [],
        },
      ],
    }
  `);
});

test("length checks", async () => {
  const schema = z.string().refine(async (val) => val.length > 5);
  const result = await schema["~standard"].validate("234134134");
  expect(result).toMatchInlineSnapshot(`
    {
      "value": "234134134",
    }
  `);
});

test("schemas conform to StandardJSONSchemaV1", async () => {
  const schema = z.codec(z.string(), z.number(), {
    decode: (str) => Number.parseFloat(str),
    encode: (num) => num.toString(),
  });
  expect(schema["~standard"].validate).toBeTypeOf("function");
  expect(await schema["~standard"].validate("42")).toMatchInlineSnapshot(`
		{
		  "value": 42,
		}
	`);
  expect(schema["~standard"].jsonSchema.input({ target: "draft-2020-12" })).toMatchInlineSnapshot(`
		{
		  "$schema": "https://json-schema.org/draft/2020-12/schema",
		  "type": "string",
		}
	`);
  expect(schema["~standard"].jsonSchema.output({ target: "draft-2020-12" })).toMatchInlineSnapshot(`
		{
		  "$schema": "https://json-schema.org/draft/2020-12/schema",
		  "type": "number",
		}
	`);
});

test(".toJSONSchema() returns StandardJSONSchemaV1", async () => {
  const codec = z.codec(z.string(), z.number(), {
    decode: (str) => Number.parseFloat(str),
    encode: (num) => num.toString(),
  });
  const result = codec.toJSONSchema();
  expect(result["~standard"].validate).toBeTypeOf("function");
  expect(await result["~standard"].validate("42")).toMatchInlineSnapshot(`
		{
		  "value": 42,
		}
	`);
  expect(result["~standard"].jsonSchema.input({ target: "draft-2020-12" })).toMatchInlineSnapshot(`
		{
		  "$schema": "https://json-schema.org/draft/2020-12/schema",
		  "type": "string",
		}
	`);
  expect(result["~standard"].jsonSchema.output({ target: "draft-2020-12" })).toMatchInlineSnapshot(`
		{
		  "$schema": "https://json-schema.org/draft/2020-12/schema",
		  "type": "number",
		}
	`);
});

test("z.toJSONSchema() returns StandardJSONSchemaV1", async () => {
  const codec = z.codec(z.string(), z.number(), {
    decode: (str) => Number.parseFloat(str),
    encode: (num) => num.toString(),
  });
  const result = z.toJSONSchema(codec);
  expect(result["~standard"].validate).toBeTypeOf("function");
  expect(await result["~standard"].validate("42")).toMatchInlineSnapshot(`
		{
		  "value": 42,
		}
	`);
  expect(result["~standard"].jsonSchema.input({ target: "draft-2020-12" })).toMatchInlineSnapshot(`
		{
		  "$schema": "https://json-schema.org/draft/2020-12/schema",
		  "type": "string",
		}
	`);
  expect(result["~standard"].jsonSchema.output({ target: "draft-2020-12" })).toMatchInlineSnapshot(`
		{
		  "$schema": "https://json-schema.org/draft/2020-12/schema",
		  "type": "number",
		}
	`);
});

test("a failing validate reports the same issues as safeParse, without a ZodError", async () => {
  const schema = z.object({ name: z.string().min(3), age: z.number().refine(async (n) => n > 0) });
  const input = { name: "ab", age: -1 };
  const result = (await schema["~standard"].validate(input)) as { issues: unknown[] };
  expect(result.issues).toEqual((await schema.safeParseAsync(input)).error!.issues);
  expect(result).not.toHaveProperty("error");
  const sync = z.string().min(3)["~standard"].validate("ab") as { issues: unknown[] };
  expect(sync.issues).toEqual(z.string().min(3).safeParse("ab").error!.issues);
});

test("a synchronously throwing check rejects through ~standard instead of throwing", async () => {
  const schema = z.string().refine(() => {
    throw new Error("boom");
  });
  const result = schema["~standard"].validate("abc");
  expect(result).toBeInstanceOf(Promise);
  await expect(result as Promise<unknown>).rejects.toThrow("boom");
});

test("~standard.validate forwards options.libraryOptions (#6775)", async () => {
  // #6775 reporter repro: sync error map matches safeParse and respects precedence (schema > libraryOptions > config)
  const adultSchema = z.object({ age: z.number().min(18) });
  const libraryOptions = { error: () => "Must be an adult" };
  const viaSafeParse = adultSchema.safeParse({ age: 3 }, libraryOptions);
  const viaStandard = adultSchema["~standard"].validate({ age: 3 }, { libraryOptions }) as {
    issues?: Array<{ message: string; input?: unknown }>;
  };
  expect(viaStandard).not.toBeInstanceOf(Promise);
  expect(viaStandard.issues?.[0]?.message).toBe(viaSafeParse.error?.issues[0]?.message);
  expect(viaStandard.issues?.[0]?.message).toBe("Must be an adult");

  // precedence: schema error > libraryOptions.error > global customError
  const prevConfig = z.config().customError;
  try {
    z.config({ customError: () => "global" });
    const withSchemaErr = z.number({ error: () => "schema" });
    expect(
      (withSchemaErr["~standard"].validate("x", { libraryOptions: { error: () => "per-call" } }) as any).issues[0]
        .message
    ).toBe("schema");
    expect(
      (z.number()["~standard"].validate("x", { libraryOptions: { error: () => "per-call" } }) as any).issues[0].message
    ).toBe("per-call");
    expect((z.number()["~standard"].validate("x", {}) as any).issues[0].message).toBe("global");
    expect((z.number()["~standard"].validate("x", { libraryOptions: undefined }) as any).issues[0].message).toBe(
      "global"
    );
  } finally {
    z.config({ customError: prevConfig });
  }

  // reportInput, jitless, single-call error invocation, and async: true spoofing guard
  let syncCalls = 0;
  const objRes = z.object({ a: z.string() })["~standard"].validate(
    { a: 123 },
    {
      libraryOptions: {
        error: () => {
          syncCalls++;
          return "bad-a";
        },
        reportInput: true,
        jitless: true,
        async: true,
      },
    }
  ) as { issues?: Array<{ message: string; input?: unknown }> };
  expect(objRes).not.toBeInstanceOf(Promise);
  expect(syncCalls).toBe(1);
  expect(objRes.issues?.[0]?.message).toBe("bad-a");
  expect(objRes.issues?.[0]?.input).toBe(123);

  // async schema forwards libraryOptions and calls error map once
  let asyncCalls = 0;
  const asyncSchema = z.string().refine(async (v) => v.length > 5);
  const asyncRes = (await asyncSchema["~standard"].validate("abc", {
    libraryOptions: {
      error: () => {
        asyncCalls++;
        return "too-short-async";
      },
      reportInput: true,
      async: false,
    },
  })) as { issues?: Array<{ message: string; input?: unknown }> };
  expect(asyncCalls).toBe(1);
  expect(asyncRes.issues?.[0]?.message).toBe("too-short-async");
  expect(asyncRes.issues?.[0]?.input).toBe("abc");

  // toJSONSchema() and z.compile() surfaces forward libraryOptions too
  const jsonSchemaStd = z.toJSONSchema(adultSchema);
  expect((jsonSchemaStd["~standard"].validate({ age: 3 }, { libraryOptions }) as any).issues[0].message).toBe(
    "Must be an adult"
  );
  const compiled = z.compile(adultSchema);
  const frozenOpts = Object.freeze({ ...libraryOptions, reportInput: true });
  expect((compiled["~standard"].validate({ age: 3 }, { libraryOptions: frozenOpts }) as any).issues[0]).toMatchObject({
    message: "Must be an adult",
    input: 3,
  });

  // throwing error map rejects instead of escaping validate synchronously, without re-executing schema or error map
  let baseRefineCalls = 0;
  z.string()
    .refine(() => {
      baseRefineCalls++;
      return false;
    })
    .safeParse("hi");
  let refineCalls = 0;
  let throwErrCalls = 0;
  const sideEffectSchema = z.string().refine(() => {
    refineCalls++;
    return false;
  });
  const throwingRes = sideEffectSchema["~standard"].validate("hi", {
    libraryOptions: {
      error: () => {
        throwErrCalls++;
        throw new Error("map-boom");
      },
    },
  });
  expect(throwingRes).toBeInstanceOf(Promise);
  await expect(throwingRes as Promise<unknown>).rejects.toThrow("map-boom");
  expect(refineCalls).toBe(baseRefineCalls);
  expect(throwErrCalls).toBe(1);

  // transient first-call throw must reject instead of silently recovering on a second pass
  let transientCalls = 0;
  const transientRes = z.number()["~standard"].validate("bad", {
    libraryOptions: {
      error: () => {
        if (++transientCalls === 1) throw new Error("first-boom");
        return "recovered";
      },
    },
  });
  await expect(transientRes as Promise<unknown>).rejects.toThrow("first-boom");
  expect(transientCalls).toBe(1);

  // throwing sync check before async check runs once
  let preAsyncCalls = 0;
  const syncBeforeAsync = z
    .string()
    .refine(() => {
      preAsyncCalls++;
      throw new Error("sync-before-async");
    })
    .refine(async () => true);
  await expect(
    syncBeforeAsync["~standard"].validate("hi", { libraryOptions: { error: () => "e" } }) as Promise<unknown>
  ).rejects.toThrow("sync-before-async");
  expect(preAsyncCalls).toBe(1);

  // throwing option getters reject instead of throwing synchronously, and async paths read getters once
  const optGetterRes = z.string()["~standard"].validate("a", {
    get libraryOptions(): Record<string, unknown> {
      throw new Error("opt-getter-boom");
    },
  });
  expect(optGetterRes).toBeInstanceOf(Promise);
  await expect(optGetterRes as Promise<unknown>).rejects.toThrow("opt-getter-boom");

  const libGetterRes = z.string()["~standard"].validate("a", {
    libraryOptions: {
      get error() {
        throw new Error("lib-getter-boom");
      },
    },
  });
  expect(libGetterRes).toBeInstanceOf(Promise);
  await expect(libGetterRes as Promise<unknown>).rejects.toThrow("lib-getter-boom");

  let getterReads = 0;
  await asyncSchema["~standard"].validate("abc", {
    libraryOptions: {
      get error() {
        getterReads++;
        return () => "once";
      },
    },
  });
  expect(getterReads).toBe(1);

  // internal ParseContextInternal flags cannot be smuggled through untyped libraryOptions
  const skipRes = z
    .string()
    .min(10)
    ["~standard"].validate("a", { libraryOptions: { skipChecks: true } }) as {
    issues?: unknown[];
  };
  expect(skipRes.issues?.length).toBeGreaterThan(0);

  const codec = z.codec(z.string(), z.number(), {
    decode: (s) => Number(s),
    encode: (n) => String(n),
  });
  const codecRes = codec["~standard"].validate(42, { libraryOptions: { direction: "backward" } }) as {
    issues?: unknown[];
  };
  expect(codecRes.issues?.length).toBeGreaterThan(0);

  const tfRes = z
    .string()
    .transform((s) => s.length)
    ["~standard"].validate(42, { libraryOptions: { direction: "backward" } }) as { issues?: unknown[] };
  expect(tfRes).not.toBeInstanceOf(Promise);
  expect(tfRes.issues?.length).toBeGreaterThan(0);

  const multiRes = z
    .object({ a: z.string(), b: z.number() })
    ["~standard"].validate({ a: 1, b: "x" }, { libraryOptions: { abortEarly: true } }) as { issues?: unknown[] };
  expect(multiRes.issues?.length).toBe(2);
});

test("~standard.jsonSchema throws for unsupported targets while z.toJSONSchema keeps custom targets (#6709)", () => {
  const schema = z.object({ title: z.string() });
  const jsonPayload = z.toJSONSchema(schema);

  for (const target of ["draft-2020-12", "draft-07", "draft-04", "openapi-3.0", "draft-7", "draft-4"] as const) {
    expect(schema["~standard"].jsonSchema.input({ target })).toHaveProperty("type", "object");
    expect(schema["~standard"].jsonSchema.output({ target })).toHaveProperty("type", "object");
    expect(jsonPayload["~standard"].jsonSchema.input({ target })).toHaveProperty("type", "object");
    expect(jsonPayload["~standard"].jsonSchema.output({ target })).toHaveProperty("type", "object");
  }
  expect(schema["~standard"].jsonSchema.input({ target: "draft-2020-12" }).$schema).toBe(
    "https://json-schema.org/draft/2020-12/schema"
  );
  expect((schema["~standard"].jsonSchema.input as any)().$schema).toBe("https://json-schema.org/draft/2020-12/schema");
  expect(schema["~standard"].jsonSchema.input({ target: undefined as any }).$schema).toBe(
    "https://json-schema.org/draft/2020-12/schema"
  );
  expect(schema["~standard"].jsonSchema.input({ target: "openapi-3.0" }).$schema).toBeUndefined();

  let overrideRan = false;
  for (const bad of [
    "draft-03",
    "draft-06",
    "draft-2019-09",
    "openapi-3.1",
    "nonsense",
    "",
    "toString",
    null as any,
    Symbol("bad") as any,
  ]) {
    const opts = {
      target: bad,
      libraryOptions: {
        override: () => {
          overrideRan = true;
        },
      },
    };
    expect(() => schema["~standard"].jsonSchema.input(opts)).toThrow(/Unsupported target/);
    expect(() => schema["~standard"].jsonSchema.output(opts)).toThrow(/Unsupported target/);
    expect(() => jsonPayload["~standard"].jsonSchema.input(opts)).toThrow(/Unsupported target/);
    expect(() => jsonPayload["~standard"].jsonSchema.output(opts)).toThrow(/Unsupported target/);
  }
  expect(overrideRan).toBe(false);

  // direct z.toJSONSchema() and schema.toJSONSchema() continue accepting arbitrary target strings
  expect(z.toJSONSchema(schema, { target: "openapi-3.1" }).$schema).toBeUndefined();
  expect(schema.toJSONSchema({ target: "openapi-3.1" }).$schema).toBeUndefined();
});

test("~standard.validate runs sync and async transforms/refines once without re-parsing (#6610)", async () => {
  // object (all-required fastpass): sync transform before async refine/transform runs once
  let objSync = 0;
  let objAsync = 0;
  const objSchema = z.object({
    a: z.string().transform((v) => {
      objSync++;
      return v.toUpperCase();
    }),
    b: z.string().refine(async (v) => {
      objAsync++;
      return v.length > 0;
    }),
  });
  expect(await objSchema["~standard"].validate({ a: "hi", b: "ok" })).toEqual({ value: { a: "HI", b: "ok" } });
  expect(objSync).toBe(1);
  expect(objAsync).toBe(1);

  // object with optional/default fields (non-allReq fastpass) + async transform + catchall
  let optSync = 0;
  let optAsync = 0;
  let catchallCalls = 0;
  const optObj = z
    .object({
      a: z.string().optional(),
      b: z
        .string()
        .default("d")
        .transform((v) => {
          optSync++;
          return v;
        }),
      c: z.string().transform(async (v) => {
        optAsync++;
        return `${v}!`;
      }),
    })
    .catchall(
      z.number().refine(async (n) => {
        catchallCalls++;
        return n > 0;
      })
    );
  expect(await optObj["~standard"].validate({ c: "ok", extra: 7 })).toEqual({
    value: { b: "d", c: "ok!", extra: 7 },
  });
  expect(optSync).toBe(1);
  expect(optAsync).toBe(1);
  expect(catchallCalls).toBe(1);

  // string pipe: sync transform before async refine runs once
  let pipeSync = 0;
  let pipeAsync = 0;
  const pipeSchema = z
    .string()
    .transform((v) => {
      pipeSync++;
      return v.trim();
    })
    .refine(async (v) => {
      pipeAsync++;
      return v.length > 1;
    });
  expect(await pipeSchema["~standard"].validate(" ok ")).toEqual({ value: "ok" });
  expect(pipeSync).toBe(1);
  expect(pipeAsync).toBe(1);

  // object with z.promise() and sync-before-async / async-before-sync ordering runs each field once (incl. z.compile)
  let promSync = 0;
  const promObj = z.object({
    p: z.promise(z.string()),
    s: z.string().transform((v) => {
      promSync++;
      return v;
    }),
  });
  expect(await promObj["~standard"].validate({ p: Promise.resolve("v"), s: "x" })).toEqual({
    value: { p: "v", s: "x" },
  });
  expect(promSync).toBe(1);

  let syncBeforeProm = 0;
  const compiledPromObj = z.compile(
    z.object({
      s: z.string().transform((v) => {
        syncBeforeProm++;
        return v;
      }),
      p: z.promise(z.string()),
    })
  );
  expect(await compiledPromObj["~standard"].validate({ s: "x", p: Promise.resolve("v") })).toEqual({
    value: { s: "x", p: "v" },
  });
  expect(syncBeforeProm).toBe(1);

  // islandable constructs (coerce, xor) holding async callbacks do not double-run through z.compile / ~standard.validate
  let coerceSync = 0;
  let coerceAsync = 0;
  const compiledCoerceAsync = z.compile(
    z.object({
      a: z.string().transform((v) => {
        coerceSync++;
        return v;
      }),
      b: z.coerce.string().refine(async (v) => {
        coerceAsync++;
        return v.length > 0;
      }),
    })
  );
  expect(await compiledCoerceAsync["~standard"].validate({ a: "hi", b: 123 })).toEqual({
    value: { a: "hi", b: "123" },
  });
  expect(coerceSync).toBe(1);
  expect(coerceAsync).toBe(1);

  let xorSync = 0;
  let xorAsync = 0;
  const compiledXorAsync = z.compile(
    z.object({
      a: z.string().transform((v) => {
        xorSync++;
        return v;
      }),
      b: z.xor([
        z.string().refine(async (v) => {
          xorAsync++;
          return v === "yes";
        }),
        z.number(),
      ]),
    })
  );
  expect(await compiledXorAsync["~standard"].validate({ a: "hi", b: "yes" })).toEqual({
    value: { a: "hi", b: "yes" },
  });
  expect(xorSync).toBe(1);
  expect(xorAsync).toBe(1);

  // object with missing required key before async key preserves both issues
  const multiIssueObj = z.object({
    a: z.string(),
    b: z.string().refine(async () => false, "bad-b"),
  });
  const multiRes = await multiIssueObj["~standard"].validate({ b: "x" });
  expect("issues" in multiRes && multiRes.issues?.map((i) => i.path)).toEqual([["a"], ["b"]]);

  // strict sync safeParse throws $ZodAsyncError (not TypeError) and silences rejection for custom Promise-returning child
  const customAsync = new z.core.$ZodType({ type: "custom_async_test" } as any);
  (customAsync._zod as any).run = () => Promise.reject(new Error("custom-async-reject"));
  const parentWithCustom = z.object({ a: customAsync as any, b: z.string() });
  expect(() => parentWithCustom.safeParse({ a: "x", b: "y" })).toThrow(z.core.$ZodAsyncError);

  // rejecting async field alongside synchronously throwing sibling rejects cleanly without unhandledRejection
  const syncThrowObj = z.object({
    a: z.string().refine(async () => {
      throw new Error("async-reject");
    }),
    b: z.string().refine(() => {
      throw new Error("sync-throw");
    }),
  });
  await expect(syncThrowObj["~standard"].validate({ a: "x", b: "y" }) as Promise<unknown>).rejects.toThrow(
    "sync-throw"
  );

  // throwing Proxy `has` trap on first async key silences firstProm without unhandledRejection
  const proxyAsyncSchema = z.object({
    a: z.unknown().refine(async () => {
      throw new Error("proxy-async-reject");
    }),
  });
  const hostileProxy = new Proxy(
    {},
    {
      get: () => undefined,
      has: () => {
        throw new Error("has-boom");
      },
    }
  );
  await expect(proxyAsyncSchema["~standard"].validate(hostileProxy) as Promise<unknown>).rejects.toThrow("has-boom");

  // compiled schema with non-async-keyword Promise-returning refine falls back cleanly in ~standard.validate
  const sneakyCompiled = z.compile(z.string().refine((v) => Promise.resolve(v.length > 1) as unknown as boolean));
  expect(await sneakyCompiled["~standard"].validate("ok")).toEqual({ value: "ok" });

  // recursive cyclic object with async refine works via ~standard.validate (memoizer async link)
  type Node = { name: string; next?: Node | undefined };
  const Node: z.ZodType<Node> = z.object({
    name: z.string().refine(async (s) => s.length > 0),
    next: z.lazy(() => Node).optional(),
  });
  const cyclic: any = { name: "root" };
  cyclic.next = cyclic;
  const cycRes = (await Node["~standard"].validate(cyclic)) as { value?: Node };
  expect(cycRes.value?.name).toBe("root");
  expect(cycRes.value?.next).toBe(cycRes.value);
});
