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

  // throwing error map rejects instead of escaping validate synchronously
  const throwingRes = adultSchema["~standard"].validate(
    { age: 3 },
    {
      libraryOptions: {
        error: () => {
          throw new Error("map-boom");
        },
      },
    }
  );
  expect(throwingRes).toBeInstanceOf(Promise);
  await expect(throwingRes as Promise<unknown>).rejects.toThrow("map-boom");
});
