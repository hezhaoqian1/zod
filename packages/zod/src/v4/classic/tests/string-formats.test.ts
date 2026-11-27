import { expect, test } from "vitest";

import * as z from "zod/v4";

test("string format methods", () => {
  const a = z.email().min(10);
  const b = z.email().max(10);
  const c = z.email().length(10);
  const d = z.email().uppercase();
  const e = z.email().lowercase();

  // Positive and negative cases for `a`
  expect(a.safeParse("longemail@example.com").success).toBe(true); // Positive
  expect(a.safeParse("ort@e.co").success).toBe(false); // Negative

  // Positive and negative cases for `b`
  expect(b.safeParse("sho@e.co").success).toBe(true); // Positive
  expect(b.safeParse("longemail@example.com").success).toBe(false); // Negative

  // Positive and negative cases for `c`
  expect(c.safeParse("56780@e.co").success).toBe(true); // Positive
  expect(c.safeParse("shoasdfasdfrt@e.co").success).toBe(false); // Negative

  // Positive and negative cases for `d`
  expect(d.safeParse("EMAIL@EXAMPLE.COM").success).toBe(true); // Positive
  expect(d.safeParse("email@example.com").success).toBe(false); // Negative

  // Positive and negative cases for `e`
  expect(e.safeParse("email@example.com").success).toBe(true); // Positive
  expect(e.safeParse("EMAIL@EXAMPLE.COM").success).toBe(false); // Negative
});

test("z.stringFormat", () => {
  const ccRegex = /^(?:\d{14,19}|\d{4}(?: \d{3,6}){2,4}|\d{4}(?:-\d{3,6}){2,4})$/u;

  const a = z
    .stringFormat("creditCard", (val) => ccRegex.test(val), {
      error: `Invalid credit card number`,
    })
    .refine((_) => false, "Also bad");

  expect(a.safeParse("asdf")).toMatchInlineSnapshot(`
    {
      "error": [ZodError: [
      {
        "code": "invalid_format",
        "format": "creditCard",
        "path": [],
        "message": "Invalid credit card number"
      },
      {
        "code": "custom",
        "path": [],
        "message": "Also bad"
      }
    ]],
      "success": false,
    }
  `);
  expect(a.safeParse("1234-5678-9012-3456")).toMatchInlineSnapshot(`
    {
      "error": [ZodError: [
      {
        "code": "custom",
        "path": [],
        "message": "Also bad"
      }
    ]],
      "success": false,
    }
  `);
  expect(a.def.pattern).toMatchInlineSnapshot(`undefined`);

  const b = z
    .stringFormat("creditCard", ccRegex, {
      abort: true,
      error: `Invalid credit card number`,
    })
    .refine((_) => false, "Also bad");

  expect(b.safeParse("asdf")).toMatchInlineSnapshot(`
    {
      "error": [ZodError: [
      {
        "code": "invalid_format",
        "format": "creditCard",
        "path": [],
        "message": "Invalid credit card number"
      }
    ]],
      "success": false,
    }
  `);
  expect(b.safeParse("1234-5678-9012-3456")).toMatchInlineSnapshot(`
    {
      "error": [ZodError: [
      {
        "code": "custom",
        "path": [],
        "message": "Also bad"
      }
    ]],
      "success": false,
    }
  `);
  expect(b.def.pattern).toMatchInlineSnapshot(
    `/\\^\\(\\?:\\\\d\\{14,19\\}\\|\\\\d\\{4\\}\\(\\?: \\\\d\\{3,6\\}\\)\\{2,4\\}\\|\\\\d\\{4\\}\\(\\?:-\\\\d\\{3,6\\}\\)\\{2,4\\}\\)\\$/u`
  );
});

test("z.hex", () => {
  const hexSchema = z.hex();

  // Valid hex strings
  expect(hexSchema.safeParse("").success).toBe(true); // Empty string is valid hex
  expect(hexSchema.safeParse("123abc").success).toBe(true);
  expect(hexSchema.safeParse("DEADBEEF").success).toBe(true);
  expect(hexSchema.safeParse("0123456789abcdefABCDEF").success).toBe(true);

  // Invalid hex strings
  expect(hexSchema.safeParse("xyz").success).toBe(false);
  expect(hexSchema.safeParse("123g").success).toBe(false);
  expect(hexSchema.safeParse("hello world").success).toBe(false);
  expect(hexSchema.safeParse("123-abc").success).toBe(false);
});

test("z.stringFormat async predicates and union parity", async () => {
  const rejectAsync = z.stringFormat("tok", async () => false);
  const acceptAsync = z.stringFormat("tok", async () => true);

  await expect(acceptAsync.parseAsync("ok")).resolves.toBe("ok");
  const bad = await rejectAsync.safeParseAsync("bad");
  expect(bad.success).toBe(false);
  if (!bad.success) {
    expect(bad.error.issues[0]).toMatchObject({ code: "invalid_format", format: "tok" });
  }
  await expect(rejectAsync.parseAsync("bad")).rejects.toThrow();
  expect(() => rejectAsync.parse("bad")).toThrow(z.core.$ZodAsyncError);
  expect(() => rejectAsync.safeParse("bad")).toThrow(z.core.$ZodAsyncError);
  expect(() => z.compile(rejectAsync, { strict: true })).toThrow(z.core.ZodCompileAsyncError);
  expect(() => z.compile(z.object({ t: rejectAsync }), { strict: true })).toThrow(z.core.ZodCompileAsyncError);

  const promiseFn = z.stringFormat("tok", () => Promise.resolve(false));
  const compiledPromiseFn = z.compile(promiseFn, { strict: true });
  expect(() => promiseFn.parse("x")).toThrow(z.core.$ZodAsyncError);
  expect(() => compiledPromiseFn.parse("x")).toThrow(z.core.$ZodAsyncError);
  expect((await compiledPromiseFn.safeParseAsync("x")).success).toBe(false);

  const union = z.union([promiseFn, z.string()]);
  const compiledUnion = z.compile(union, { strict: true });
  expect(() => union.parse("x")).toThrow(z.core.$ZodAsyncError);
  expect(() => compiledUnion.parse("x")).toThrow(z.core.$ZodAsyncError);

  const rejectingAsync = z.stringFormat("tok", async () => {
    throw new Error("boom");
  });
  expect(() => rejectingAsync.safeParse("x")).toThrow(z.core.$ZodAsyncError);
  await expect(rejectingAsync.parseAsync("x")).rejects.toThrow("boom");
  const rejectingPromiseFn = z.stringFormat("tok", () => Promise.reject(new Error("boom2")));
  const compiledRejecting = z.compile(rejectingPromiseFn, { strict: true });
  expect(() => rejectingPromiseFn.safeParse("x")).toThrow(z.core.$ZodAsyncError);
  expect(() => compiledRejecting.safeParse("x")).toThrow(z.core.$ZodAsyncError);
  // yield a tick so any orphaned rejection would surface as UnhandledPromiseRejection
  await new Promise((r) => setTimeout(r, 0));
});

test("z.stringFormat stateful regex and built-in format name collisions", () => {
  for (const re of [/abc/g, /abc/y]) {
    const schema = z.stringFormat("re", re);
    const compiled = z.compile(schema, { strict: true });
    for (let i = 0; i < 3; i++) {
      expect(schema.safeParse("abc").success).toBe(true);
      expect(compiled.safeParse("abc").success).toBe(true);
    }
    expect(schema.safeParse("xyz").success).toBe(false);
    expect(compiled.safeParse("xyz").success).toBe(false);
  }

  const customUrl = z.stringFormat("url", /^custom:\/\//);
  const compiledUrl = z.compile(customUrl, { strict: true });
  expect(customUrl.safeParse("https://example.com").success).toBe(false);
  expect(compiledUrl.safeParse("https://example.com").success).toBe(false);
  expect(customUrl.safeParse("custom://ok").success).toBe(true);
  expect(compiledUrl.safeParse("custom://ok").success).toBe(true);

  const customEmail = z.stringFormat("email", (s) => s === "special");
  const compiledEmail = z.compile(customEmail, { strict: true });
  expect(customEmail.safeParse("a@b.com").success).toBe(false);
  expect(compiledEmail.safeParse("a@b.com").success).toBe(false);
  expect(customEmail.safeParse("special").success).toBe(true);
  expect(compiledEmail.safeParse("special").success).toBe(true);
});
