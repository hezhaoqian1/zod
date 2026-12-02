import { File as WebFile } from "@web-std/file";

import { afterEach, beforeEach, expect, expectTypeOf, test } from "vitest";

import * as z from "zod/v4";

const minCheck = z.file().min(5);
const maxCheck = z.file().max(8);
const mimeCheck = z.file().mime(["text/plain", "application/json"]);

const originalFile = global.File;
beforeEach(async () => {
  if (!globalThis.File) globalThis.File = WebFile;
});
afterEach(() => {
  if (globalThis.File !== originalFile) {
    globalThis.File = originalFile;
  }
});

test("passing validations", () => {
  minCheck.safeParse(new File(["12345"], "test.txt"));
  maxCheck.safeParse(new File(["12345678"], "test.txt"));
  mimeCheck.safeParse(new File([""], "test.csv", { type: "text/plain" }));
  expect(() => mimeCheck.parse(new File([""], "test.txt"))).toThrow();
  expect(() => mimeCheck.parse(new File([""], "test.txt", { type: "text/csv" }))).toThrow();
});

test("types", () => {
  expectTypeOf(z.file().parse(new File([], "test.txt"))).toEqualTypeOf(new File([], "test.txt"));
});

test("failing validations", () => {
  expect(minCheck.safeParse(new File(["1234"], "test.txt"))).toMatchInlineSnapshot(`
    {
      "error": [ZodError: [
      {
        "origin": "file",
        "code": "too_small",
        "minimum": 5,
        "inclusive": true,
        "path": [],
        "message": "Too small: expected file to have >=5 bytes"
      }
    ]],
      "success": false,
    }
  `);
  expect(maxCheck.safeParse(new File(["123456789"], "test.txt"))).toMatchInlineSnapshot(`
    {
      "error": [ZodError: [
      {
        "origin": "file",
        "code": "too_big",
        "maximum": 8,
        "inclusive": true,
        "path": [],
        "message": "Too big: expected file to have <=8 bytes"
      }
    ]],
      "success": false,
    }
  `);
  expect(mimeCheck.safeParse(new File([""], "test.csv"))).toMatchInlineSnapshot(`
    {
      "error": [ZodError: [
      {
        "code": "invalid_value",
        "values": [
          "text/plain",
          "application/json"
        ],
        "path": [],
        "message": "Invalid option: expected one of \\"text/plain\\"|\\"application/json\\""
      }
    ]],
      "success": false,
    }
  `);
  expect(mimeCheck.safeParse(new File([""], "test.csv", { type: "text/csv" }))).toMatchInlineSnapshot(`
    {
      "error": [ZodError: [
      {
        "code": "invalid_value",
        "values": [
          "text/plain",
          "application/json"
        ],
        "path": [],
        "message": "Invalid option: expected one of \\"text/plain\\"|\\"application/json\\""
      }
    ]],
      "success": false,
    }
  `);
});

test("File-less environments reject cleanly without ReferenceError in runtime, compile, and size checks", () => {
  const prev = (globalThis as any).File;
  const compiledFile = z.compile(z.file());
  const maxSized = z.any().check(z.maxSize(2));
  const minSized = z.any().check(z.minSize(10));
  const exactSized = z.any().check(z.size(3));
  delete (globalThis as any).File;
  try {
    for (const bad of ["nope", { name: "a.txt", size: 1 }]) {
      const r1 = z.file().safeParse(bad);
      expect(r1.success).toBe(false);
      if (!r1.success) expect(r1.error.issues[0]).toMatchObject({ code: "invalid_type", expected: "file" });

      const r2 = compiledFile.safeParse(bad);
      expect(r2.success).toBe(false);
      if (!r2.success) expect(r2.error.issues[0]).toMatchObject({ code: "invalid_type", expected: "file" });
      expect(z.validate(compiledFile, bad)).toBe(false);
    }

    for (const [schema, code] of [
      [maxSized, "too_big"],
      [minSized, "too_small"],
      [exactSized, "too_big"],
    ] as const) {
      const r = schema.safeParse({ size: 5 });
      expect(r.success).toBe(false);
      if (!r.success) expect(r.error.issues[0]).toMatchObject({ code, origin: "unknown" });
    }

    const setFail = z
      .set(z.string())
      .max(1)
      .safeParse(new Set(["a", "b"]));
    expect(setFail.success).toBe(false);
    if (!setFail.success) expect(setFail.error.issues[0]).toMatchObject({ code: "too_big", origin: "set" });
  } finally {
    (globalThis as any).File = prev;
  }
});

test("mime fast paths handle 0, 1, 2, and 3+ types with caller snapshot isolation", () => {
  const png = new File(["a"], "a.png", { type: "image/png" });
  const jpg = new File(["a"], "a.jpg", { type: "image/jpeg" });
  const gif = new File(["a"], "a.gif", { type: "image/gif" });

  expect(z.file().mime([]).safeParse(png).success).toBe(false);
  const oneList: any = ["image/png"];
  const s1 = z.file().mime(oneList);
  oneList[0] = "image/gif";
  expect(s1.safeParse(png).success).toBe(true);
  expect(s1.safeParse(gif).success).toBe(false);

  const twoList: any = ["image/png", "image/jpeg"];
  const s2 = z.file().mime(twoList);
  twoList[1] = "image/gif";
  expect(s2.safeParse(png).success).toBe(true);
  expect(s2.safeParse(jpg).success).toBe(true);
  expect(s2.safeParse(gif).success).toBe(false);

  const s3 = z.file().mime(["image/png", "image/jpeg", "image/gif"]);
  expect(s3.safeParse(gif).success).toBe(true);
  expect(s3.safeParse(new File(["a"], "a.txt", { type: "text/plain" })).success).toBe(false);
});
