import { describe, expect, test } from "vitest";
import * as z from "zod";
import * as zm from "zod/mini";

describe("PR 1 (S1): stringFormat async, stateful regex, and compiled validate parity", () => {
  test("async stringFormat rejects in parseAsync/safeParseAsync and throws $ZodAsyncError in sync APIs", async () => {
    const classic = z.stringFormat("tok", async () => false);
    const compiled = z.compile(classic);
    const mini = zm.stringFormat("tok", async () => false);
    const miniCompiled = zm.compile(mini);

    for (const schema of [classic, compiled, mini, miniCompiled]) {
      await expect(schema.parseAsync("anything")).rejects.toThrow();
      const res = await schema.safeParseAsync("anything");
      expect(res.success).toBe(false);
      if (!res.success) {
        expect(res.error.issues).toHaveLength(1);
        const issue = res.error.issues[0]!;
        expect(issue.code).toBe("invalid_format");
        if (issue.code === "invalid_format") {
          expect(issue.format).toBe("tok");
        }
      }
      expect(await z.validateAsync(schema, "anything")).toBe(false);

      expect(() => schema.parse("anything")).toThrow(z.core.$ZodAsyncError);
      expect(() => schema.safeParse("anything")).toThrow(z.core.$ZodAsyncError);
      expect(() => z.validate(schema, "anything")).toThrow(z.core.$ZodAsyncError);
    }
  });

  test("async stringFormat predicate accepts matching values and rejects non-matching values", async () => {
    const classic = z.stringFormat("tok", async (v) => v.startsWith("ok"));
    const compiled = z.compile(classic);
    const mini = zm.stringFormat("tok", async (v) => v.startsWith("ok"));
    const miniCompiled = zm.compile(mini);

    for (const schema of [classic, compiled, mini, miniCompiled]) {
      expect(await schema.parseAsync("ok_1")).toBe("ok_1");
      const okRes = await schema.safeParseAsync("ok_1");
      expect(okRes.success).toBe(true);
      if (okRes.success) expect(okRes.data).toBe("ok_1");
      expect(await z.validateAsync(schema, "ok_1")).toBe(true);

      await expect(schema.parseAsync("bad")).rejects.toThrow();
      const badRes = await schema.safeParseAsync("bad");
      expect(badRes.success).toBe(false);
      if (!badRes.success) {
        expect(badRes.error.issues[0]!.code).toBe("invalid_format");
      }
      expect(await z.validateAsync(schema, "bad")).toBe(false);
    }
  });

  test("non-async-keyword function returning Promise works identically in runtime, compiled, and mini", async () => {
    const classic = z.stringFormat("tok", (v) => Promise.resolve(v === "yes"));
    const compiled = z.compile(classic);
    const mini = zm.stringFormat("tok", (v) => Promise.resolve(v === "yes"));
    const miniCompiled = zm.compile(mini);

    for (const schema of [classic, compiled, mini, miniCompiled]) {
      expect(await schema.parseAsync("yes")).toBe("yes");
      const ok = await schema.safeParseAsync("yes");
      expect(ok.success).toBe(true);

      await expect(schema.parseAsync("no")).rejects.toThrow();
      const bad = await schema.safeParseAsync("no");
      expect(bad.success).toBe(false);
      if (!bad.success) {
        const issue = bad.error.issues[0]!;
        expect(issue.code).toBe("invalid_format");
        if (issue.code === "invalid_format") expect(issue.format).toBe("tok");
      }

      // Promise<false> must never silently pass in sync mode either
      expect(() => schema.parse("no")).toThrow(z.core.$ZodAsyncError);
      expect(() => schema.safeParse("no")).toThrow(z.core.$ZodAsyncError);
      expect(() => z.validate(schema, "no")).toThrow(z.core.$ZodAsyncError);
    }

    // nested inside a compiled object must not treat Promise<false> as truthy
    const obj = z.object({ tok: z.stringFormat("tok", () => Promise.resolve(false)) });
    const compiledObj = z.compile(obj);
    for (const schema of [obj, compiledObj]) {
      expect((await schema.safeParseAsync({ tok: "x" })).success).toBe(false);
      expect(() => schema.safeParse({ tok: "x" })).toThrow(z.core.$ZodAsyncError);
      expect(() => z.validate(schema, { tok: "x" })).toThrow(z.core.$ZodAsyncError);
    }
  });

  test("strict z.compile rejects async stringFormat with ZodCompileAsyncError", () => {
    expect(() =>
      z.compile(
        z.stringFormat("tok", async () => true),
        { strict: true }
      )
    ).toThrow(z.ZodCompileAsyncError);
    expect(() =>
      zm.compile(
        zm.stringFormat("tok", async () => true),
        { strict: true }
      )
    ).toThrow(zm.ZodCompileAsyncError);
  });

  test("stateful /g and /y RegExp in stringFormat stay deterministic across repeated calls", () => {
    const schemas = [
      z.stringFormat("re_g", /^abc$/g),
      z.compile(z.stringFormat("re_g", /^abc$/g)),
      z.stringFormat("re_y", /^abc$/y),
      z.compile(z.stringFormat("re_y", /^abc$/y)),
      zm.stringFormat("re_g", /^abc$/g),
      zm.compile(zm.stringFormat("re_g", /^abc$/g)),
      zm.stringFormat("re_y", /^abc$/y),
      zm.compile(zm.stringFormat("re_y", /^abc$/y)),
    ];

    for (const schema of schemas) {
      for (let i = 0; i < 5; i++) {
        expect(schema.parse("abc")).toBe("abc");
        expect(schema.safeParse("abc").success).toBe(true);
        expect(z.validate(schema, "abc")).toBe(true);
        expect(schema.safeParse("xyz").success).toBe(false);
        expect(z.validate(schema, "xyz")).toBe(false);
      }
    }
  });

  test("z.validate on compiled throwing overwrite and stringFormat matches runtime exception semantics", () => {
    const throwingOverwrite = z
      .string()
      .min(1)
      .overwrite(() => {
        throw new Error("boom");
      });
    const compiledOverwrite = z.compile(throwingOverwrite);
    expect(() => z.validate(throwingOverwrite, "ok")).toThrow("boom");
    expect(() => z.validate(compiledOverwrite, "ok")).toThrow("boom");

    const throwingFormat = z.stringFormat("boom", () => {
      throw new Error("boom");
    });
    const compiledFormat = z.compile(throwingFormat);
    expect(() => z.validate(throwingFormat, "ok")).toThrow("boom");
    expect(() => z.validate(compiledFormat, "ok")).toThrow("boom");

    const miniThrowingOverwrite = zm.string().check(
      zm.minLength(1),
      zm.overwrite(() => {
        throw new Error("boom");
      })
    );
    const miniThrowingFormat = zm.stringFormat("boom", () => {
      throw new Error("boom");
    });
    expect(() => zm.validate(miniThrowingOverwrite, "ok")).toThrow("boom");
    expect(() => zm.validate(zm.compile(miniThrowingOverwrite), "ok")).toThrow("boom");
    expect(() => zm.validate(miniThrowingFormat, "ok")).toThrow("boom");
    expect(() => zm.validate(zm.compile(miniThrowingFormat), "ok")).toThrow("boom");
  });

  test("z.validate compiled matches runtime when an earlier check fails before a throwing overwrite", () => {
    // non-aborting min(5) still runs later overwrite in runtime, so compiled validate must throw too
    const nonAborting = z
      .string()
      .min(5)
      .overwrite(() => {
        throw new Error("boom");
      });
    const compiledNonAborting = z.compile(nonAborting);
    expect(() => z.validate(nonAborting, "ab")).toThrow("boom");
    expect(() => z.validate(compiledNonAborting, "ab")).toThrow("boom");

    // aborting min(5) stops before overwrite runs, so both runtime and compiled return false
    const aborting = z
      .string()
      .min(5, { abort: true })
      .overwrite(() => {
        throw new Error("boom");
      });
    const compiledAborting = z.compile(aborting);
    expect(z.validate(aborting, "ab")).toBe(false);
    expect(z.validate(compiledAborting, "ab")).toBe(false);

    const miniNonAborting = zm.string().check(
      zm.minLength(5),
      zm.overwrite(() => {
        throw new Error("boom");
      })
    );
    expect(() => zm.validate(miniNonAborting, "ab")).toThrow("boom");
    expect(() => zm.validate(zm.compile(miniNonAborting), "ab")).toThrow("boom");

    const miniAborting = zm.string().check(
      zm.minLength(5, { abort: true }),
      zm.overwrite(() => {
        throw new Error("boom");
      })
    );
    expect(zm.validate(miniAborting, "ab")).toBe(false);
    expect(zm.validate(zm.compile(miniAborting), "ab")).toBe(false);
  });

  test("compiled union propagates sync async-format error, custom url format uses custom regex, and regex formats stay definite", () => {
    const asyncUnion = z.compile(z.union([z.stringFormat("tok", () => Promise.resolve(false)), z.string()]));
    expect(() => asyncUnion.safeParse("x")).toThrow(z.core.$ZodAsyncError);

    const customUrl = z.compile(z.stringFormat("url", /^custom:\/\//));
    expect(customUrl.safeParse("custom://ok").success).toBe(true);
    expect(customUrl.safeParse("https://example.com").success).toBe(false);

    const compiledHex = z.compile(z.hex());
    const compiledStateful = z.compile(z.stringFormat("re", /^abc$/g));
    expect((compiledHex._zod.bag as { validator?: { definite?: boolean } }).validator?.definite).toBe(true);
    expect((compiledStateful._zod.bag as { validator?: { definite?: boolean } }).validator?.definite).toBe(true);
  });

  test("rejecting async stringFormat on sync safeParse produces no UnhandledPromiseRejection", async () => {
    const proc = (
      globalThis as {
        process?: {
          on: (ev: string, fn: (reason: unknown) => void) => void;
          off: (ev: string, fn: (reason: unknown) => void) => void;
        };
      }
    ).process;
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => {
      unhandled.push(reason);
    };
    proc?.on("unhandledRejection", onUnhandled);
    try {
      const classicAsync = z.stringFormat("tok", async () => {
        throw new Error("boom");
      });
      const classicPromise = z.stringFormat("tok", () => Promise.reject(new Error("boom")));
      const miniAsync = zm.stringFormat("tok", async () => {
        throw new Error("boom");
      });
      const miniPromise = zm.stringFormat("tok", () => Promise.reject(new Error("boom")));
      for (const schema of [
        classicAsync,
        z.compile(classicAsync),
        classicPromise,
        z.compile(classicPromise),
        miniAsync,
        zm.compile(miniAsync),
        miniPromise,
        zm.compile(miniPromise),
      ]) {
        expect(() => schema.safeParse("x")).toThrow(z.core.$ZodAsyncError);
      }
      // flush microtasks and a macrotask turn so any detached rejection surfaces before asserting
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      expect(unhandled).toEqual([]);
    } finally {
      proc?.off("unhandledRejection", onUnhandled);
    }
  });
});
