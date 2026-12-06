import { Validator } from "@seriousme/openapi-schema-validator";
import { describe, expect, test, vi } from "vitest";
import * as z from "zod";
// import * as zCore from "zod/v4/core";

const openAPI30Validator = new Validator();
/** @see https://github.com/colinhacks/zod/issues/5147 */
const validateOpenAPI30Schema = async (zodJSONSchema: Record<string, unknown>): Promise<true> => {
  const res = await openAPI30Validator.validate({
    openapi: "3.0.0",
    info: {
      title: "SampleApi",
      description: "Sample backend service",
      version: "1.0.0",
    },
    components: { schemas: { test: zodJSONSchema } },
    paths: {},
  });

  if (!res.valid) {
    // `console.error` should make `vitest` trow an unhandled error printing the validation messages in consoles
    console.error(
      `OpenAPI schema is not valid against ${openAPI30Validator.version}`,
      JSON.stringify(res.errors, null, 2)
    );
  }

  return true;
};

// null under OpenAPI 3.0.3: `nullable` widens only an explicit `type`, every other keyword still applies
const openAPI30AdmitsNull = (s: any, root: any): boolean => {
  if (s.$ref)
    return openAPI30AdmitsNull(
      s.$ref
        .split("/")
        .slice(1)
        .reduce((o: any, k: string) => o[k], root),
      root
    );
  if (s.type !== undefined && !s.nullable) return false;
  if (s.enum && !s.enum.includes(null)) return false;
  if (s.allOf && !s.allOf.every((m: any) => openAPI30AdmitsNull(m, root))) return false;
  if (s.anyOf && !s.anyOf.some((m: any) => openAPI30AdmitsNull(m, root))) return false;
  if (s.oneOf && s.oneOf.filter((m: any) => openAPI30AdmitsNull(m, root)).length !== 1) return false;
  return !(s.not && openAPI30AdmitsNull(s.not, root));
};

describe("toJSONSchema", () => {
  test("primitive types", () => {
    expect(z.toJSONSchema(z.string())).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "type": "string",
      }
    `);
    expect(z.toJSONSchema(z.number())).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "type": "number",
      }
    `);
    expect(z.toJSONSchema(z.boolean())).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "type": "boolean",
      }
    `);
    expect(z.toJSONSchema(z.null())).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "type": "null",
      }
    `);
    expect(z.toJSONSchema(z.undefined(), { unrepresentable: "any" })).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
      }
    `);
    expect(z.toJSONSchema(z.any())).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
      }
    `);
    expect(z.toJSONSchema(z.unknown())).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
      }
    `);
    expect(z.toJSONSchema(z.never())).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "not": {},
      }
    `);
    expect(z.toJSONSchema(z.email())).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "format": "email",
        "pattern": "^(?:[A-Za-z0-9_'+\\-]+\\.)*[A-Za-z0-9_'+\\-]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9][A-Za-z0-9\\-]*\\.)+[A-Za-z]{2,}$",
        "type": "string",
      }
    `);
    expect(z.toJSONSchema(z.iso.datetime())).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "format": "date-time",
        "pattern": "^(?:(?:\\d\\d[2468][048]|\\d\\d[13579][26]|\\d\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\\d|30)|(?:02)-(?:0[1-9]|1\\d|2[0-8])))T(?:(?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d(?:\\.\\d+)?(?:Z))$",
        "type": "string",
      }
    `);
    expect(z.toJSONSchema(z.iso.date())).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "format": "date",
        "pattern": "^(?:(?:\\d\\d[2468][048]|\\d\\d[13579][26]|\\d\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\\d|30)|(?:02)-(?:0[1-9]|1\\d|2[0-8])))$",
        "type": "string",
      }
    `);
    // only shapes keeping both an offset and seconds may advertise `date-time`, composed onto a string as well as constructed
    expect(z.toJSONSchema(z.iso.datetime()).format).toEqual("date-time");
    expect(z.toJSONSchema(z.iso.datetime({ offset: true })).format).toEqual("date-time");
    expect(z.toJSONSchema(z.iso.datetime({ precision: 0 })).format).toEqual("date-time");
    expect(z.toJSONSchema(z.iso.datetime({ local: true })).format).toEqual(undefined);
    expect(z.toJSONSchema(z.iso.datetime({ precision: -1 })).format).toEqual(undefined);
    expect(z.toJSONSchema(z.string().check(z.iso.datetime({ local: true }))).format).toEqual(undefined);
    expect(z.toJSONSchema(z.string().check(z.iso.datetime())).format).toEqual("date-time");
    // the pattern still describes what the schema accepts
    expect(z.toJSONSchema(z.iso.datetime({ local: true })).pattern).toBeDefined();

    expect(z.toJSONSchema(z.iso.time())).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "pattern": "^(?:[01]\\d|2[0-3]):[0-5]\\d(?::[0-5]\\d(?:\\.\\d+)?)?$",
        "type": "string",
      }
    `);
    expect(z.toJSONSchema(z.iso.time({ precision: -1 }))).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "pattern": "^(?:[01]\\d|2[0-3]):[0-5]\\d$",
        "type": "string",
      }
    `);
    expect(z.toJSONSchema(z.iso.time({ precision: 0 }))).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "pattern": "^(?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d$",
        "type": "string",
      }
    `);
    expect(z.toJSONSchema(z.iso.time({ precision: 3 }))).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "pattern": "^(?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d\\.\\d{3}$",
        "type": "string",
      }
    `);
    expect(z.toJSONSchema(z.iso.duration())).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "format": "duration",
        "pattern": "^P(?:(\\d+W)|(?!.*W)(?=\\d|T\\d)(\\d+Y)?(\\d+M)?(\\d+D)?(T(?=\\d)(\\d+H)?(\\d+M)?(\\d+([.,]\\d+)?S)?)?)$",
        "type": "string",
      }
    `);
    expect(z.toJSONSchema(z.ipv4())).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "format": "ipv4",
        "pattern": "^(?:(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\\.){3}(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])$",
        "type": "string",
      }
    `);
    expect(z.toJSONSchema(z.ipv6())).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "format": "ipv6",
        "pattern": "^(([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:))$",
        "type": "string",
      }
    `);
    expect(z.toJSONSchema(z.mac())).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "format": "mac",
        "pattern": "^(?:[0-9A-F]{2}:){5}[0-9A-F]{2}$|^(?:[0-9a-f]{2}:){5}[0-9a-f]{2}$",
        "type": "string",
      }
    `);
    expect(z.toJSONSchema(z.mac({ delimiter: ":" }))).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "format": "mac",
        "pattern": "^(?:[0-9A-F]{2}:){5}[0-9A-F]{2}$|^(?:[0-9a-f]{2}:){5}[0-9a-f]{2}$",
        "type": "string",
      }
    `);
    expect(z.toJSONSchema(z.mac({ delimiter: "-" }))).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "format": "mac",
        "pattern": "^(?:[0-9A-F]{2}-){5}[0-9A-F]{2}$|^(?:[0-9a-f]{2}-){5}[0-9a-f]{2}$",
        "type": "string",
      }
    `);
    expect(z.toJSONSchema(z.uuid())).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "format": "uuid",
        "pattern": "^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$",
        "type": "string",
      }
    `);
    expect(z.toJSONSchema(z.guid())).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "format": "uuid",
        "pattern": "^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})$",
        "type": "string",
      }
    `);
    expect(z.toJSONSchema(z.url())).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "format": "uri",
        "type": "string",
      }
    `);
    expect(z.toJSONSchema(z.base64())).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "contentEncoding": "base64",
        "format": "base64",
        "pattern": "^$|^(?:[0-9a-zA-Z+/]{4})*(?:(?:[0-9a-zA-Z+/]{2}==)|(?:[0-9a-zA-Z+/]{3}=))?$",
        "type": "string",
      }
    `);
    expect(z.toJSONSchema(z.base64url())).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "contentEncoding": "base64url",
        "format": "base64url",
        "pattern": "^(?:[A-Za-z0-9_-]{4})*(?:[A-Za-z0-9_-]{2,3})?$",
        "type": "string",
      }
    `);
    expect(z.toJSONSchema(z.cuid())).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "format": "cuid",
        "pattern": "^[cC][0-9a-z]{6,}$",
        "type": "string",
      }
    `);
    // expect(z.toJSONSchema(z.regex(/asdf/))).toMatchInlineSnapshot();
    expect(z.toJSONSchema(z.emoji())).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "format": "emoji",
        "pattern": "^(?=[\\s\\S]*[\\p{Extended_Pictographic}\\p{Regional_Indicator}\\u20E3])[\\p{Extended_Pictographic}\\p{Emoji_Component}]+$",
        "type": "string",
      }
    `);
    expect(z.toJSONSchema(z.nanoid())).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "format": "nanoid",
        "pattern": "^[a-zA-Z0-9_-]{21}$",
        "type": "string",
      }
    `);
    expect(z.toJSONSchema(z.nanoid({ length: 64 }))).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "format": "nanoid",
        "pattern": "^[a-zA-Z0-9_-]{64}$",
        "type": "string",
      }
    `);
    expect(z.toJSONSchema(z.cuid2())).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "format": "cuid2",
        "pattern": "^[0-9a-z]+$",
        "type": "string",
      }
    `);
    expect(z.toJSONSchema(z.ulid())).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "format": "ulid",
        "pattern": "^[0-7][0-9A-HJKMNP-TV-Za-hjkmnp-tv-z]{25}$",
        "type": "string",
      }
    `);
    // expect(z.toJSONSchema(z.cidr())).toMatchInlineSnapshot();
    expect(z.toJSONSchema(z.number())).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "type": "number",
      }
    `);
    expect(z.toJSONSchema(z.int())).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "maximum": 9007199254740991,
        "minimum": -9007199254740991,
        "type": "integer",
      }
    `);
    expect(z.toJSONSchema(z.int32())).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "maximum": 2147483647,
        "minimum": -2147483648,
        "type": "integer",
      }
    `);
    expect(z.toJSONSchema(z.float32())).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "maximum": 3.4028234663852886e+38,
        "minimum": -3.4028234663852886e+38,
        "type": "number",
      }
    `);
    expect(z.toJSONSchema(z.float64())).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "maximum": 1.7976931348623157e+308,
        "minimum": -1.7976931348623157e+308,
        "type": "number",
      }
    `);
    expect(z.toJSONSchema(z.jwt())).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "format": "jwt",
        "type": "string",
      }
    `);
  });

  test("unsupported schema types", () => {
    expect(() => z.toJSONSchema(z.bigint())).toThrow("BigInt cannot be represented in JSON Schema");
    expect(() => z.toJSONSchema(z.int64())).toThrow("BigInt cannot be represented in JSON Schema");
    expect(() => z.toJSONSchema(z.symbol())).toThrow("Symbols cannot be represented in JSON Schema");
    expect(() => z.toJSONSchema(z.void())).toThrow("Void cannot be represented in JSON Schema");
    expect(() => z.toJSONSchema(z.undefined())).toThrow("Undefined cannot be represented in JSON Schema");
    expect(() => z.toJSONSchema(z.date())).toThrow("Date cannot be represented in JSON Schema");
    expect(() => z.toJSONSchema(z.map(z.string(), z.number()))).toThrow("Map cannot be represented in JSON Schema");
    expect(() => z.toJSONSchema(z.set(z.string()))).toThrow("Set cannot be represented in JSON Schema");
    expect(() => z.toJSONSchema(z.custom(() => true))).toThrow("Custom types cannot be represented in JSON Schema");

    // Transform
    const transformSchema = z.string().transform((val) => Number.parseInt(val));
    expect(() => z.toJSONSchema(transformSchema)).toThrow("Transforms cannot be represented in JSON Schema");

    // Static catch values
    const staticCatchSchema = z.string().catch(() => "sup");
    expect(z.toJSONSchema(staticCatchSchema)).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "default": "sup",
        "type": "string",
      }
    `);

    // Dynamic catch values
    const dynamicCatchSchema = z.string().catch((ctx) => `${ctx.issues.length}`);
    expect(() => z.toJSONSchema(dynamicCatchSchema)).toThrow("Dynamic catch values are not supported in JSON Schema");
    expect(z.toJSONSchema(dynamicCatchSchema, { unrepresentable: "any" })).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "type": "string",
      }
    `);
  });

  test("string formats", () => {
    expect(z.toJSONSchema(z.string().email())).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "format": "email",
        "pattern": "^(?:[A-Za-z0-9_'+\\-]+\\.)*[A-Za-z0-9_'+\\-]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9][A-Za-z0-9\\-]*\\.)+[A-Za-z]{2,}$",
        "type": "string",
      }
    `);
    expect(z.toJSONSchema(z.string().uuid())).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "format": "uuid",
        "pattern": "^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$",
        "type": "string",
      }
    `);
    expect(z.toJSONSchema(z.iso.datetime())).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "format": "date-time",
        "pattern": "^(?:(?:\\d\\d[2468][048]|\\d\\d[13579][26]|\\d\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\\d|30)|(?:02)-(?:0[1-9]|1\\d|2[0-8])))T(?:(?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d(?:\\.\\d+)?(?:Z))$",
        "type": "string",
      }
    `);

    expect(z.toJSONSchema(z.iso.date())).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "format": "date",
        "pattern": "^(?:(?:\\d\\d[2468][048]|\\d\\d[13579][26]|\\d\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\\d|30)|(?:02)-(?:0[1-9]|1\\d|2[0-8])))$",
        "type": "string",
      }
    `);
    expect(z.toJSONSchema(z.iso.time())).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "pattern": "^(?:[01]\\d|2[0-3]):[0-5]\\d(?::[0-5]\\d(?:\\.\\d+)?)?$",
        "type": "string",
      }
    `);
    expect(z.toJSONSchema(z.iso.duration())).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "format": "duration",
        "pattern": "^P(?:(\\d+W)|(?!.*W)(?=\\d|T\\d)(\\d+Y)?(\\d+M)?(\\d+D)?(T(?=\\d)(\\d+H)?(\\d+M)?(\\d+([.,]\\d+)?S)?)?)$",
        "type": "string",
      }
    `);
    // expect(z.toJSONSchema(z.string().ip())).toMatchInlineSnapshot(`
    //   {
    //     "pattern": /\\(\\^\\(\\?:\\(\\?:25\\[0-5\\]\\|2\\[0-4\\]\\[0-9\\]\\|1\\[0-9\\]\\[0-9\\]\\|\\[1-9\\]\\[0-9\\]\\|\\[0-9\\]\\)\\\\\\.\\)\\{3\\}\\(\\?:25\\[0-5\\]\\|2\\[0-4\\]\\[0-9\\]\\|1\\[0-9\\]\\[0-9\\]\\|\\[1-9\\]\\[0-9\\]\\|\\[0-9\\]\\)\\$\\)\\|\\(\\^\\(\\(\\[a-fA-F0-9\\]\\{1,4\\}:\\)\\{7\\}\\|::\\(\\[a-fA-F0-9\\]\\{1,4\\}:\\)\\{0,6\\}\\|\\(\\[a-fA-F0-9\\]\\{1,4\\}:\\)\\{1\\}:\\(\\[a-fA-F0-9\\]\\{1,4\\}:\\)\\{0,5\\}\\|\\(\\[a-fA-F0-9\\]\\{1,4\\}:\\)\\{2\\}:\\(\\[a-fA-F0-9\\]\\{1,4\\}:\\)\\{0,4\\}\\|\\(\\[a-fA-F0-9\\]\\{1,4\\}:\\)\\{3\\}:\\(\\[a-fA-F0-9\\]\\{1,4\\}:\\)\\{0,3\\}\\|\\(\\[a-fA-F0-9\\]\\{1,4\\}:\\)\\{4\\}:\\(\\[a-fA-F0-9\\]\\{1,4\\}:\\)\\{0,2\\}\\|\\(\\[a-fA-F0-9\\]\\{1,4\\}:\\)\\{5\\}:\\(\\[a-fA-F0-9\\]\\{1,4\\}:\\)\\{0,1\\}\\)\\(\\[a-fA-F0-9\\]\\{1,4\\}\\|\\(\\(\\(25\\[0-5\\]\\)\\|\\(2\\[0-4\\]\\[0-9\\]\\)\\|\\(1\\[0-9\\]\\{2\\}\\)\\|\\(\\[0-9\\]\\{1,2\\}\\)\\)\\\\\\.\\)\\{3\\}\\(\\(25\\[0-5\\]\\)\\|\\(2\\[0-4\\]\\[0-9\\]\\)\\|\\(1\\[0-9\\]\\{2\\}\\)\\|\\(\\[0-9\\]\\{1,2\\}\\)\\)\\)\\$\\)/,
    //     "type": "string",
    //   }
    // `);
    expect(z.toJSONSchema(z.ipv4())).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "format": "ipv4",
        "pattern": "^(?:(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\\.){3}(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])$",
        "type": "string",
      }
    `);

    expect(z.toJSONSchema(z.ipv6())).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "format": "ipv6",
        "pattern": "^(([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:))$",
        "type": "string",
      }
    `);

    expect(z.toJSONSchema(z.mac())).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "format": "mac",
        "pattern": "^(?:[0-9A-F]{2}:){5}[0-9A-F]{2}$|^(?:[0-9a-f]{2}:){5}[0-9a-f]{2}$",
        "type": "string",
      }
    `);
    expect(z.toJSONSchema(z.mac({ delimiter: ":" }))).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "format": "mac",
        "pattern": "^(?:[0-9A-F]{2}:){5}[0-9A-F]{2}$|^(?:[0-9a-f]{2}:){5}[0-9a-f]{2}$",
        "type": "string",
      }
    `);
    expect(z.toJSONSchema(z.mac({ delimiter: "-" }))).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "format": "mac",
        "pattern": "^(?:[0-9A-F]{2}-){5}[0-9A-F]{2}$|^(?:[0-9a-f]{2}-){5}[0-9a-f]{2}$",
        "type": "string",
      }
    `);

    expect(z.toJSONSchema(z.base64())).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "contentEncoding": "base64",
        "format": "base64",
        "pattern": "^$|^(?:[0-9a-zA-Z+/]{4})*(?:(?:[0-9a-zA-Z+/]{2}==)|(?:[0-9a-zA-Z+/]{3}=))?$",
        "type": "string",
      }
    `);
    expect(z.toJSONSchema(z.url())).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "format": "uri",
        "type": "string",
      }
    `);
    expect(z.toJSONSchema(z.guid())).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "format": "uuid",
        "pattern": "^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})$",
        "type": "string",
      }
    `);
    expect(z.toJSONSchema(z.string().regex(/asdf/))).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "pattern": "asdf",
        "type": "string",
      }
    `);
  });

  test("base64url pattern agrees with parse", () => {
    const schema = z.base64url();
    const pattern = new RegExp(z.toJSONSchema(schema).pattern!);
    // lengths 1 (mod 4) carry no whole byte; the emitted pattern must reject them like parse does
    for (const s of ["", "A", "AA", "AAA", "AAAA", "AAAAA"]) {
      expect(pattern.test(s)).toBe(schema.safeParse(s).success);
    }
  });

  test("base64 pattern agrees with parse", () => {
    const schema = z.base64();
    const pattern = new RegExp(z.toJSONSchema(schema).pattern!);
    // the runtime def.pattern is lax; the emitted pattern must still carry the block structure parse enforces
    for (const s of ["", "A", "AA", "AAA", "AAAA", "AAAAA", "AA==", "AAA=", "A===", "=", "AAAA=="]) {
      expect(pattern.test(s)).toBe(schema.safeParse(s).success);
    }
  });

  test("looseRecord with a format key emits the exact pattern", () => {
    // recordProcessor reads bag.patterns directly; it must apply the same lax-to-exact swap as stringProcessor
    const json = z.toJSONSchema(z.looseRecord(z.base64url(), z.number()));
    expect(Object.keys(json.patternProperties!)).toEqual([z.regexes.base64url.source]);
  });

  test("string patterns", () => {
    expect(
      z.toJSONSchema(
        z
          .string()
          .startsWith("hello")
          .includes("cruel")
          .includes("dark", { position: 10 })
          .endsWith("world")
          .regex(/stuff/)
      )
    ).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "allOf": [
          {
            "pattern": "^hello.*",
          },
          {
            "pattern": "cruel",
          },
          {
            "pattern": "^.{10,}dark",
          },
          {
            "pattern": ".*world$",
          },
          {
            "pattern": "stuff",
          },
        ],
        "type": "string",
      }
    `);

    expect(
      z.toJSONSchema(
        z
          .string()
          .startsWith("hello")
          .includes("cruel")
          .includes("dark", { position: 10 })
          .endsWith("world")
          .regex(/stuff/),
        {
          target: "draft-7",
        }
      )
    ).toMatchInlineSnapshot(`
      {
        "$schema": "http://json-schema.org/draft-07/schema#",
        "allOf": [
          {
            "pattern": "^hello.*",
            "type": "string",
          },
          {
            "pattern": "cruel",
            "type": "string",
          },
          {
            "pattern": "^.{10,}dark",
            "type": "string",
          },
          {
            "pattern": ".*world$",
            "type": "string",
          },
          {
            "pattern": "stuff",
            "type": "string",
          },
        ],
        "type": "string",
      }
    `);
  });

  test("includes, startsWith and endsWith emit only a pattern, not a format", () => {
    expect(z.toJSONSchema(z.string().includes("x"))).toEqual({
      $schema: "https://json-schema.org/draft/2020-12/schema",
      type: "string",
      pattern: "x",
    });
    expect(z.toJSONSchema(z.string().startsWith("x"))).toEqual({
      $schema: "https://json-schema.org/draft/2020-12/schema",
      type: "string",
      pattern: "^x.*",
    });
    expect(z.toJSONSchema(z.string().endsWith("x"))).toEqual({
      $schema: "https://json-schema.org/draft/2020-12/schema",
      type: "string",
      pattern: ".*x$",
    });

    // a real format survives these checks in either chain order, on every target
    for (const target of ["draft-2020-12", "draft-7", "openapi-3.0"] as const) {
      for (const [format, base, sub] of [
        ["uri", z.url(), z.string()],
        ["email", z.email(), z.string()],
      ] as const) {
        for (const check of ["includes", "startsWith", "endsWith"] as const) {
          expect(z.toJSONSchema(base[check]("x"), { target })).toMatchObject({ format });
          expect(z.toJSONSchema(sub[check]("x")[format === "uri" ? "url" : "email"](), { target })).toMatchObject({
            format,
          });
        }
      }
    }

    // lowercase and uppercase still emit their own format
    expect(z.toJSONSchema(z.string().lowercase())).toMatchObject({ format: "lowercase" });
    expect(z.toJSONSchema(z.string().uppercase())).toMatchObject({ format: "uppercase" });
  });

  test("includes with position emits a pattern matching runtime semantics", () => {
    // String.prototype.includes(sub, position) matches `sub` at `position` OR
    // LATER, so the JSON Schema pattern must allow >= position leading chars.
    const schema = z.string().includes("foo", { position: 2 });
    const json = z.toJSONSchema(schema) as { pattern?: string };
    expect(json.pattern).toBe("^.{2,}foo");

    const re = new RegExp(json.pattern!);
    for (const input of ["xxfoo", "xxxfoo", "xfoo", "ab"]) {
      expect(re.test(input)).toBe(schema.safeParse(input).success);
    }
  });

  test("number constraints", () => {
    expect(z.toJSONSchema(z.number().min(5).max(10))).toMatchInlineSnapshot(
      `
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "maximum": 10,
        "minimum": 5,
        "type": "number",
      }
    `
    );

    expect(z.toJSONSchema(z.number().gt(5).gt(10))).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "exclusiveMinimum": 10,
        "type": "number",
      }
    `);

    expect(z.toJSONSchema(z.number().gt(5).gte(10))).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "minimum": 10,
        "type": "number",
      }
    `);

    expect(z.toJSONSchema(z.number().lt(5).lt(3))).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "exclusiveMaximum": 3,
        "type": "number",
      }
    `);

    expect(z.toJSONSchema(z.number().lt(5).lt(3).lte(2))).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "maximum": 2,
        "type": "number",
      }
    `);

    expect(z.toJSONSchema(z.number().lt(5).lte(3))).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "maximum": 3,
        "type": "number",
      }
    `);

    expect(z.toJSONSchema(z.number().gt(5).lt(10))).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "exclusiveMaximum": 10,
        "exclusiveMinimum": 5,
        "type": "number",
      }
    `);
    expect(z.toJSONSchema(z.number().gte(5).lte(10))).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "maximum": 10,
        "minimum": 5,
        "type": "number",
      }
    `);
    expect(z.toJSONSchema(z.number().positive())).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "exclusiveMinimum": 0,
        "type": "number",
      }
    `);
    expect(z.toJSONSchema(z.number().negative())).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "exclusiveMaximum": 0,
        "type": "number",
      }
    `);
    expect(z.toJSONSchema(z.number().nonpositive())).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "maximum": 0,
        "type": "number",
      }
    `);
    expect(z.toJSONSchema(z.number().nonnegative())).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "minimum": 0,
        "type": "number",
      }
    `);
  });

  test("number constraints draft-4", () => {
    expect(z.toJSONSchema(z.number().gt(5).lt(10), { target: "draft-4" })).toMatchInlineSnapshot(`
      {
        "$schema": "http://json-schema.org/draft-04/schema#",
        "exclusiveMaximum": true,
        "exclusiveMinimum": true,
        "maximum": 10,
        "minimum": 5,
        "type": "number",
      }
    `);
  });

  test("number constraints intersection draft-04", () => {
    // When both minimum (from .int()) and exclusiveMinimum (from .positive()) exist, the more restrictive constraint should be used
    expect(z.toJSONSchema(z.number().int().positive().lte(65535), { target: "draft-04" })).toMatchInlineSnapshot(`
      {
        "$schema": "http://json-schema.org/draft-04/schema#",
        "exclusiveMinimum": true,
        "maximum": 65535,
        "minimum": 0,
        "type": "integer",
      }
    `);
    // Same for openapi-3.0
    expect(z.toJSONSchema(z.number().int().positive().lte(65535), { target: "openapi-3.0" })).toMatchInlineSnapshot(`
      {
        "exclusiveMinimum": true,
        "maximum": 65535,
        "minimum": 0,
        "type": "integer",
      }
    `);
    // When inclusive minimum is more restrictive than exclusive minimum
    expect(z.toJSONSchema(z.number().gt(3).gte(10), { target: "draft-04" })).toMatchInlineSnapshot(`
      {
        "$schema": "http://json-schema.org/draft-04/schema#",
        "minimum": 10,
        "type": "number",
      }
    `);
    // Same logic for maximum constraints
    expect(z.toJSONSchema(z.number().int().negative(), { target: "draft-04" })).toMatchInlineSnapshot(`
      {
        "$schema": "http://json-schema.org/draft-04/schema#",
        "exclusiveMaximum": true,
        "maximum": 0,
        "minimum": -9007199254740991,
        "type": "integer",
      }
    `);
  });

  test("number constraints order independence with int()", () => {
    // .int() applied last should not overwrite the tighter bounds .min()/.max() already stored
    expect(z.toJSONSchema(z.number().int().min(0).max(23))).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "maximum": 23,
        "minimum": 0,
        "type": "integer",
      }
    `);
    expect(z.toJSONSchema(z.number().min(0).max(23).int())).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "maximum": 23,
        "minimum": 0,
        "type": "integer",
      }
    `);
  });

  test("chained multipleOf divisors emit the whole conjunction", () => {
    // runtime rejects 4 (not a multiple of 3), so the emitted schema must too
    expect(z.toJSONSchema(z.number().multipleOf(2).multipleOf(3))).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "allOf": [
          {
            "multipleOf": 3,
          },
        ],
        "multipleOf": 2,
        "type": "number",
      }
    `);
  });

  test("length() does not overwrite a tighter earlier bound", () => {
    // min(8) + length(5) matches nothing at runtime; the emitted bounds stay honest about that
    expect(z.toJSONSchema(z.string().min(8).length(5))).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "maxLength": 5,
        "minLength": 8,
        "type": "string",
      }
    `);
  });

  test("an integer format keeps the emitted type integer whatever format lands last", () => {
    // runtime rejects 1.5 in both orders, so both must emit type integer
    const after = z.number().int().check(z.float32());
    expect(after.safeParse(1.5).success).toBe(false);
    expect(z.toJSONSchema(after).type).toBe("integer");
    expect(z.toJSONSchema(z.number().check(z.float32()).int()).type).toBe("integer");
  });

  test("disjoint mime checks emit a false schema, not an unconstrained file", () => {
    const file = z.file().mime("image/png").mime("text/plain");
    expect(z.toJSONSchema(file)).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "contentEncoding": "binary",
        "format": "binary",
        "not": {},
        "type": "string",
      }
    `);
  });

  test("a custom mime narrowing via onattach intersects with built-in mime checks", () => {
    const check = {
      _zod: {
        def: { check: "custom_mime" },
        onattach: [
          (inst: any) => {
            inst._zod.bag.mime = ["text/plain"];
          },
        ],
        check: () => {},
      },
    };
    const file = z
      .file()
      .mime(["image/png", "text/plain"])
      .check(check as any);
    expect(z.toJSONSchema(file).contentMediaType).toBe("text/plain");
  });

  test("a custom check contributing via onattach still lands", () => {
    // third-party checks have no converter handler; their bag writes are merged in as a fallback
    const check = {
      _zod: {
        def: { check: "custom_range" },
        onattach: [
          (inst: any) => {
            const bag = inst._zod.bag;
            if (bag.minimum === undefined || 5 > bag.minimum) bag.minimum = 5;
          },
        ],
        check: () => {},
      },
    };
    expect(z.toJSONSchema(z.number().check(check as any))).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "minimum": 5,
        "type": "number",
      }
    `);
  });

  test("target normalization draft-04 and draft-07", () => {
    // Test that both old (draft-4, draft-7) and new (draft-04, draft-07) target formats work

    // Test draft-04 / draft-4
    expect(z.toJSONSchema(z.number().gt(5), { target: "draft-04" })).toMatchInlineSnapshot(`
      {
        "$schema": "http://json-schema.org/draft-04/schema#",
        "exclusiveMinimum": true,
        "minimum": 5,
        "type": "number",
      }
    `);
    expect(z.toJSONSchema(z.number().gt(5), { target: "draft-4" })).toMatchInlineSnapshot(`
      {
        "$schema": "http://json-schema.org/draft-04/schema#",
        "exclusiveMinimum": true,
        "minimum": 5,
        "type": "number",
      }
    `);
    // Test draft-07 / draft-7
    expect(z.toJSONSchema(z.number().gt(5), { target: "draft-07" })).toMatchInlineSnapshot(`
      {
        "$schema": "http://json-schema.org/draft-07/schema#",
        "exclusiveMinimum": 5,
        "type": "number",
      }
    `);
    expect(z.toJSONSchema(z.number().gt(5), { target: "draft-7" })).toMatchInlineSnapshot(`
      {
        "$schema": "http://json-schema.org/draft-07/schema#",
        "exclusiveMinimum": 5,
        "type": "number",
      }
    `);
  });

  test("nullable openapi-3.0", () => {
    const schema = z.string().nullable();
    const jsonSchema = z.toJSONSchema(schema, { target: "openapi-3.0" });
    validateOpenAPI30Schema(jsonSchema);
    expect(jsonSchema).toMatchInlineSnapshot(`
      {
        "nullable": true,
        "type": "string",
      }
    `);
  });

  test("nullable openapi-3.0 enums and null literals admit null", () => {
    const cases = {
      enum: z.enum(["active", "banned"]).nullable(),
      describedEnum: z.enum(["a"]).describe("d").nullable(),
      literal: z.literal("a").nullable(),
      literals: z.literal(["a", 1]).nullable(),
      nullLiteral: z.literal(null),
      nested: z.enum(["a"]).nullable().nullable(),
      null: z.null().nullable(),
    };
    for (const [key, schema] of Object.entries(cases)) {
      const json = z.toJSONSchema(schema, { target: "openapi-3.0" });
      validateOpenAPI30Schema(json);
      expect([key, openAPI30AdmitsNull(json, json)]).toEqual([key, true]);
    }

    // a nullable ref keeps the `allOf` + `nullable` shape client generators read as a nullable ref
    const User = z.object({ name: z.string() }).meta({ id: "User" });
    const Team = z.object({ manager: User.nullable(), status: z.enum(["active", "banned"]).nullable() });
    expect(z.toJSONSchema(Team, { target: "openapi-3.0" }).properties).toMatchInlineSnapshot(`
      {
        "manager": {
          "allOf": [
            {
              "$ref": "#/definitions/User",
            },
          ],
          "nullable": true,
        },
        "status": {
          "enum": [
            "active",
            "banned",
            null,
          ],
          "nullable": true,
          "type": "string",
        },
      }
    `);
    expect(z.toJSONSchema(z.literal(null), { target: "openapi-3.0" })).toEqual({
      type: "string",
      nullable: true,
      enum: [null],
    });
  });

  test("union with null openapi-3.0", () => {
    const schema = z.union([z.string(), z.null()]);
    const jsonSchema = z.toJSONSchema(schema, { target: "openapi-3.0" });
    validateOpenAPI30Schema(jsonSchema);
    expect(jsonSchema).toMatchInlineSnapshot(`
      {
        "anyOf": [
          {
            "type": "string",
          },
          {
            "enum": [
              null,
            ],
            "nullable": true,
            "type": "string",
          },
        ],
      }
    `);
  });

  test("number with exclusive min-max openapi-3.0", () => {
    const schema = z.number().lt(100).gt(1);
    const jsonSchema = z.toJSONSchema(schema, { target: "openapi-3.0" });
    validateOpenAPI30Schema(jsonSchema);
    expect(jsonSchema).toMatchInlineSnapshot(`
      {
        "exclusiveMaximum": true,
        "exclusiveMinimum": true,
        "maximum": 100,
        "minimum": 1,
        "type": "number",
      }
    `);
  });

  test("arrays", () => {
    expect(z.toJSONSchema(z.array(z.string()))).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "items": {
          "type": "string",
        },
        "type": "array",
      }
    `);
  });

  test("unions", () => {
    const schema = z.union([z.string(), z.number()]);
    expect(z.toJSONSchema(schema)).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "type": [
          "string",
          "number",
        ],
      }
    `);
  });

  test("nullable compacts to a type array", () => {
    expect(z.toJSONSchema(z.string().nullable())).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "type": [
          "string",
          "null",
        ],
      }
    `);

    // a nested union folds into the outer type array rather than leaving a mixed shape
    expect(z.toJSONSchema(z.union([z.string(), z.number()]).nullable())).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "type": [
          "string",
          "number",
          "null",
        ],
      }
    `);

    // the null branch is bare but the object branch is not, so this stays an anyOf
    expect(z.toJSONSchema(z.object({ a: z.string() }).nullable())).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "anyOf": [
          {
            "additionalProperties": false,
            "properties": {
              "a": {
                "type": "string",
              },
            },
            "required": [
              "a",
            ],
            "type": "object",
          },
          {
            "type": "null",
          },
        ],
      }
    `);
  });

  test("duplicate branches dedupe, single branch stays a bare type", () => {
    // a `type` array must have unique members, so two branches that erase to the same bare type collapse
    const refined = z.union([z.string().refine((s) => s.length > 2), z.string().refine((s) => s.length < 9)]);
    expect(z.toJSONSchema(refined)).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "type": "string",
      }
    `);
    expect(z.toJSONSchema(z.union([z.string()]))).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "type": "string",
      }
    `);
  });

  test("compaction runs after overrides and ref extraction", () => {
    // an override decorates the string branch, so it is no longer a bare type and must survive in anyOf
    const decorated = z.toJSONSchema(z.union([z.string(), z.number()]), {
      override(ctx) {
        if (ctx.zodSchema._zod.def.type === "string") ctx.jsonSchema.whatever = "sup";
      },
    });
    expect(decorated).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "anyOf": [
          {
            "type": "string",
            "whatever": "sup",
          },
          {
            "type": "number",
          },
        ],
      }
    `);

    // a branch extracted into $defs is a $ref, not a bare type, so `reused` is not silently bypassed
    const shared = z.string();
    expect(
      z.toJSONSchema(z.object({ a: shared, b: z.union([shared, z.null()]) }), { reused: "ref" })
    ).toMatchInlineSnapshot(`
      {
        "$defs": {
          "__schema0": {
            "type": "string",
          },
        },
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "additionalProperties": false,
        "properties": {
          "a": {
            "$ref": "#/$defs/__schema0",
          },
          "b": {
            "anyOf": [
              {
                "$ref": "#/$defs/__schema0",
              },
              {
                "type": "null",
              },
            ],
          },
        },
        "required": [
          "a",
          "b",
        ],
        "type": "object",
      }
    `);
  });

  test("openapi-3.0 keeps a single-string type", () => {
    // OpenAPI 3.0 has no type arrays; nullability is spelled with `nullable`
    expect(z.toJSONSchema(z.string().nullable(), { target: "openapi-3.0" })).toMatchInlineSnapshot(`
      {
        "nullable": true,
        "type": "string",
      }
    `);
  });

  test("union with constrained branch is not compacted", () => {
    const schema = z.union([z.string().min(1), z.number()]);
    expect(z.toJSONSchema(schema)).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "anyOf": [
          {
            "minLength": 1,
            "type": "string",
          },
          {
            "type": "number",
          },
        ],
      }
    `);
  });

  test("union of literals is not compacted", () => {
    const schema = z.union([z.literal("a"), z.literal("b")]);
    expect(z.toJSONSchema(schema)).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "anyOf": [
          {
            "const": "a",
            "type": "string",
          },
          {
            "const": "b",
            "type": "string",
          },
        ],
      }
    `);
  });

  test("discriminated unions", () => {
    const schema = z.discriminatedUnion("type", [
      z.object({ type: z.literal("success"), data: z.string() }),
      z.object({ type: z.literal("error"), message: z.string() }),
    ]);
    expect(z.toJSONSchema(schema)).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "oneOf": [
          {
            "additionalProperties": false,
            "properties": {
              "data": {
                "type": "string",
              },
              "type": {
                "const": "success",
                "type": "string",
              },
            },
            "required": [
              "type",
              "data",
            ],
            "type": "object",
          },
          {
            "additionalProperties": false,
            "properties": {
              "message": {
                "type": "string",
              },
              "type": {
                "const": "error",
                "type": "string",
              },
            },
            "required": [
              "type",
              "message",
            ],
            "type": "object",
          },
        ],
      }
    `);
  });

  test("intersections", () => {
    const schema = z.intersection(z.object({ name: z.string() }), z.object({ age: z.number() }));

    expect(z.toJSONSchema(schema)).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "additionalProperties": false,
        "properties": {
          "age": {
            "type": "number",
          },
          "name": {
            "type": "string",
          },
        },
        "required": [
          "name",
          "age",
        ],
        "type": "object",
      }
    `);
  });

  test("record", () => {
    const schema = z.record(z.string(), z.boolean());
    expect(z.toJSONSchema(schema)).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "additionalProperties": {
          "type": "boolean",
        },
        "propertyNames": {
          "type": "string",
        },
        "type": "object",
      }
    `);
  });

  test("record openapi-3.0", () => {
    const schema = z.record(z.string(), z.boolean());
    const jsonSchema = z.toJSONSchema(schema, { target: "openapi-3.0" });
    validateOpenAPI30Schema(jsonSchema);
    expect(jsonSchema).toMatchInlineSnapshot(`
      {
        "additionalProperties": {
          "type": "boolean",
        },
        "type": "object",
      }
    `);
  });

  test("record with enum keys adds required", () => {
    const schema = z.record(z.enum(["key1", "key2"]), z.number());

    expect(z.toJSONSchema(schema)).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "additionalProperties": {
          "type": "number",
        },
        "propertyNames": {
          "enum": [
            "key1",
            "key2",
          ],
          "type": "string",
        },
        "required": [
          "key1",
          "key2",
        ],
        "type": "object",
      }
    `);
  });

  test("record with enum keys drops required for an optional-in value under io: input", () => {
    const schema = z.record(z.enum(["key1", "key2"]), z.number().default(0));

    expect(z.toJSONSchema(schema, { io: "input" }).required).toBeUndefined();
    expect(z.toJSONSchema(schema).required).toEqual(["key1", "key2"]);
    expect(z.toJSONSchema(z.record(z.enum(["key1", "key2"]), z.number()), { io: "input" }).required).toEqual([
      "key1",
      "key2",
    ]);
    // A caught value keeps required, matching the input type and z.object().
    expect(z.toJSONSchema(z.record(z.enum(["key1", "key2"]), z.number().catch(0)), { io: "input" }).required).toEqual([
      "key1",
      "key2",
    ]);
  });

  test("record stringifies numeric enum keys for propertyNames and required", () => {
    enum NumberEnum {
      Zero = 0,
      One = 1,
    }
    const schema = z.record(z.enum(NumberEnum), z.string());

    expect(z.toJSONSchema(schema)).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "additionalProperties": {
          "type": "string",
        },
        "propertyNames": {
          "enum": [
            "0",
            "1",
          ],
          "type": "string",
        },
        "required": [
          "0",
          "1",
        ],
        "type": "object",
      }
    `);
  });

  test("record with a numeric key emits propertyNames over the numeric-string form", () => {
    expect(z.toJSONSchema(z.record(z.number(), z.boolean())).propertyNames).toEqual({
      type: "string",
      pattern: "^-?\\d+(?:\\.\\d+)?$",
    });
    // range checks can't apply to a key, so only the integer shape survives
    expect(z.toJSONSchema(z.record(z.int32(), z.boolean())).propertyNames).toEqual({
      type: "string",
      pattern: "^-?\\d+$",
    });
    expect(z.toJSONSchema(z.record(z.literal([1, 2]), z.boolean()))).toMatchObject({
      propertyNames: { type: "string", enum: ["1", "2"] },
      required: ["1", "2"],
    });
    expect(z.toJSONSchema(z.record(z.literal(1), z.boolean())).propertyNames).toEqual({
      type: "string",
      const: "1",
    });
  });

  test("record key rewrite reaches through wrappers and union branches", () => {
    const numericString = { type: "string", pattern: "^-?\\d+(?:\\.\\d+)?$" };
    // a wrapper only carries its inner type once the refs are flattened, so this is decided after the record itself is emitted
    expect(
      z.toJSONSchema(
        z.record(
          z.lazy(() => z.number()),
          z.boolean()
        )
      ).propertyNames
    ).toEqual(numericString);
    expect(z.toJSONSchema(z.record(z.number().pipe(z.number()), z.boolean())).propertyNames).toEqual(numericString);
    expect(z.toJSONSchema(z.record(z.number().readonly(), z.boolean())).propertyNames).toMatchObject(numericString);
    expect(z.toJSONSchema(z.record(z.union([z.literal("Tuna"), z.literal(21)]), z.string()))).toMatchObject({
      propertyNames: {
        anyOf: [
          { type: "string", const: "Tuna" },
          { type: "string", const: "21" },
        ],
      },
      required: ["Tuna", "21"],
    });
  });

  test("record with a numeric key inlines an extracted key, and leaves a string one referenced", () => {
    expect(z.toJSONSchema(z.record(z.number().meta({ id: "Num" }), z.boolean())).propertyNames).toEqual({
      type: "string",
      pattern: "^-?\\d+(?:\\.\\d+)?$",
    });
    expect(z.toJSONSchema(z.record(z.string().meta({ id: "Str" }), z.boolean())).propertyNames).toEqual({
      $ref: "#/$defs/Str",
    });
    // the value position still wants the number form, so the two cannot share one def
    const key = z.number().meta({ id: "Shared" });
    expect(z.toJSONSchema(z.object({ a: key, b: z.record(key, z.string()) }))).toMatchObject({
      properties: { a: { $ref: "#/$defs/Shared" }, b: { propertyNames: { type: "string" } } },
      $defs: { Shared: { type: "number" } },
    });
  });

  test("record key rewrite reaches a wrapped record", () => {
    // the flatten copies a record's properties onto its wrapper by reference, so the rewrite has to find every copy
    expect(z.toJSONSchema(z.record(z.number(), z.boolean()).optional()).propertyNames).toEqual({
      type: "string",
      pattern: "^-?\\d+(?:\\.\\d+)?$",
    });
    expect(z.toJSONSchema(z.object({ a: z.record(z.literal([1, 2]), z.boolean()).optional() }))).toMatchObject({
      properties: { a: { propertyNames: { type: "string", enum: ["1", "2"] }, required: ["1", "2"] } },
    });
  });

  test("record with a recursive key converts without looping", () => {
    const numeric: any = z.lazy(() => z.union([z.number(), numeric]));
    expect(z.toJSONSchema(z.record(numeric, z.boolean())).propertyNames).toMatchObject({
      anyOf: [{ type: "string", pattern: "^-?\\d+(?:\\.\\d+)?$" }, { $ref: "#/$defs/__schema0" }],
    });
    // a key with nothing to re-express keeps the reference it had
    const stringy: any = z.lazy(() => z.union([z.string(), stringy]));
    expect(z.toJSONSchema(z.record(stringy, z.boolean())).propertyNames).toEqual({ $ref: "#/$defs/__schema0" });
    expect(
      z.toJSONSchema(z.record(z.union([z.literal("a"), z.literal("b")]).meta({ id: "Keys" }), z.boolean()))
        .propertyNames
    ).toEqual({ $ref: "#/$defs/Keys" });
  });

  test("record with a heterogeneous key stringifies only its numeric members", () => {
    // a mixed key carries no `type`, so the numeric members are caught by value rather than by type
    expect(z.toJSONSchema(z.record(z.literal(["a", 1]), z.boolean()))).toMatchObject({
      propertyNames: { enum: ["a", "1"] },
      required: ["a", "1"],
    });
    // a member no key can spell is left as it was, since the parser only ever retries a key as a number
    expect(z.toJSONSchema(z.record(z.literal(["a", true]) as any, z.boolean())).propertyNames).toEqual({
      enum: ["a", true],
    });
  });

  test("record stringifies required for every target", () => {
    const schema = z.record(z.literal([1, 2]), z.boolean());
    for (const target of ["draft-2020-12", "draft-7", "draft-4", "openapi-3.0"] as const) {
      expect(z.toJSONSchema(schema, { target }).required).toEqual(["1", "2"]);
    }
  });

  test("strict record with regex key uses propertyNames", () => {
    const schema = z.record(z.string().regex(/^label:[a-z]{2}$/), z.string());

    expect(z.toJSONSchema(schema)).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "additionalProperties": {
          "type": "string",
        },
        "propertyNames": {
          "pattern": "^label:[a-z]{2}$",
          "type": "string",
        },
        "type": "object",
      }
    `);
  });

  test("looseRecord with regex key uses patternProperties", () => {
    const schema = z.looseRecord(z.string().regex(/^label:[a-z]{2}$/), z.string());

    expect(z.toJSONSchema(schema)).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "patternProperties": {
          "^label:[a-z]{2}$": {
            "type": "string",
          },
        },
        "type": "object",
      }
    `);
  });

  test("looseRecord with multiple regex patterns uses patternProperties", () => {
    const schema = z.looseRecord(
      z
        .string()
        .regex(/^prefix_/)
        .regex(/_suffix$/),
      z.number()
    );

    expect(z.toJSONSchema(schema)).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "patternProperties": {
          "^prefix_": {
            "type": "number",
          },
          "_suffix$": {
            "type": "number",
          },
        },
        "type": "object",
      }
    `);
  });

  test("looseRecord without regex key uses propertyNames", () => {
    // looseRecord with plain string key should still use propertyNames
    const schema = z.looseRecord(z.string(), z.boolean());

    expect(z.toJSONSchema(schema)).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "additionalProperties": {
          "type": "boolean",
        },
        "propertyNames": {
          "type": "string",
        },
        "type": "object",
      }
    `);
  });

  test("intersection of object with looseRecord uses patternProperties", () => {
    const zLabeled = z.object({ label: z.string() });
    const zLocalizedLabeled = z.looseRecord(z.string().regex(/^label:[a-z]{2}$/), z.string());
    const schema = zLabeled.and(zLocalizedLabeled);

    expect(z.toJSONSchema(schema)).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "allOf": [
          {
            "properties": {
              "label": {
                "type": "string",
              },
            },
            "required": [
              "label",
            ],
            "type": "object",
          },
          {
            "patternProperties": {
              "^label:[a-z]{2}$": {
                "type": "string",
              },
            },
            "type": "object",
          },
        ],
      }
    `);
  });

  test("tuple", () => {
    const schema = z.tuple([z.string(), z.number()]);
    expect(z.toJSONSchema(schema)).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "items": false,
        "maxItems": 2,
        "minItems": 2,
        "prefixItems": [
          {
            "type": "string",
          },
          {
            "type": "number",
          },
        ],
        "type": "array",
      }
    `);
  });

  test("tuple with rest", () => {
    const schema = z.tuple([z.string(), z.number()]).rest(z.boolean());
    expect(z.toJSONSchema(schema)).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "items": {
          "type": "boolean",
        },
        "minItems": 2,
        "prefixItems": [
          {
            "type": "string",
          },
          {
            "type": "number",
          },
        ],
        "type": "array",
      }
    `);
  });

  test("tuple openapi-3.0", () => {
    const schema = z.tuple([z.string(), z.number()]);
    const jsonSchema = z.toJSONSchema(schema, { target: "openapi-3.0" });
    validateOpenAPI30Schema(jsonSchema);
    expect(jsonSchema).toMatchInlineSnapshot(`
      {
        "items": {
          "anyOf": [
            {
              "type": "string",
            },
            {
              "type": "number",
            },
          ],
        },
        "maxItems": 2,
        "minItems": 2,
        "type": "array",
      }
    `);
  });

  test("tuple with rest openapi-3.0", () => {
    const schema = z.tuple([z.string(), z.number()]).rest(z.boolean());
    const jsonSchema = z.toJSONSchema(schema, { target: "openapi-3.0" });
    validateOpenAPI30Schema(jsonSchema);
    expect(jsonSchema).toMatchInlineSnapshot(`
      {
        "items": {
          "anyOf": [
            {
              "type": "string",
            },
            {
              "type": "number",
            },
            {
              "type": "boolean",
            },
          ],
        },
        "minItems": 2,
        "type": "array",
      }
    `);
  });

  test("tuple with null openapi-3.0", () => {
    const schema = z.tuple([z.string(), z.number(), z.null()]);
    const jsonSchema = z.toJSONSchema(schema, { target: "openapi-3.0" });
    validateOpenAPI30Schema(jsonSchema);
    expect(jsonSchema).toMatchInlineSnapshot(`
      {
        "items": {
          "anyOf": [
            {
              "type": "string",
            },
            {
              "type": "number",
            },
            {
              "enum": [
                null,
              ],
              "nullable": true,
              "type": "string",
            },
          ],
        },
        "maxItems": 3,
        "minItems": 3,
        "type": "array",
      }
    `);
  });

  test("tuple draft-7", () => {
    const schema = z.tuple([z.string(), z.number()]);
    expect(z.toJSONSchema(schema, { target: "draft-7", io: "input" })).toMatchInlineSnapshot(`
      {
        "$schema": "http://json-schema.org/draft-07/schema#",
        "additionalItems": false,
        "items": [
          {
            "type": "string",
          },
          {
            "type": "number",
          },
        ],
        "maxItems": 2,
        "minItems": 2,
        "type": "array",
      }
    `);
  });

  test("tuple with rest draft-7", () => {
    const schema = z.tuple([z.string(), z.number()]).rest(z.boolean());
    expect(z.toJSONSchema(schema, { target: "draft-7", io: "input" })).toMatchInlineSnapshot(`
      {
        "$schema": "http://json-schema.org/draft-07/schema#",
        "additionalItems": {
          "type": "boolean",
        },
        "items": [
          {
            "type": "string",
          },
          {
            "type": "number",
          },
        ],
        "minItems": 2,
        "type": "array",
      }
    `);
  });

  test("tuple with rest draft-7 - issue #5151 regression test", () => {
    // This test addresses issue #5151: tuple with rest elements and ids in draft-7 had incorrect internal path handling affecting complex scenarios
    const primarySchema = z.string().meta({ id: "primary" });
    const restSchema = z.number().meta({ id: "rest" });
    const testSchema = z.tuple([primarySchema], restSchema);

    // Test both final output structure AND internal path handling
    const capturedPaths: string[] = [];
    const result = z.toJSONSchema(testSchema, {
      target: "draft-7",
      override: (ctx) => capturedPaths.push(ctx.path.join("/")),
    });

    // Verify correct draft-7 structure with metadata extraction
    expect(result).toMatchInlineSnapshot(`
      {
        "$schema": "http://json-schema.org/draft-07/schema#",
        "additionalItems": {
          "$ref": "#/definitions/rest",
        },
        "definitions": {
          "primary": {
            "type": "string",
          },
          "rest": {
            "type": "number",
          },
        },
        "items": [
          {
            "$ref": "#/definitions/primary",
          },
        ],
        "minItems": 1,
        "type": "array",
      }
    `);

    // Verify internal paths are correct (this was the actual bug)
    expect(capturedPaths).toContain("items/0"); // prefix items should use "items" path
    expect(capturedPaths).toContain("additionalItems"); // rest should use "additionalItems" path
    expect(capturedPaths).not.toContain("prefixItems/0"); // should not use draft-2020-12 paths

    // Structural validations
    expect(Array.isArray(result.items)).toBe(true);
    expect(result.additionalItems).toBeDefined();
  });

  test("closed tuple length constraints - issue #6193", () => {
    const schema = z.tuple([z.string(), z.string(), z.object({ lang: z.string() })]);

    expect(schema.safeParse(["a", "b", { lang: "en" }, "extra"]).success).toBe(false);

    const draft2020 = z.toJSONSchema(schema, { target: "draft-2020-12" });
    expect(draft2020.items).toBe(false);
    expect(draft2020.minItems).toBe(3);
    expect(draft2020.maxItems).toBe(3);

    const draft7 = z.toJSONSchema(schema, { target: "draft-7", io: "input" });
    expect(draft7.additionalItems).toBe(false);
    expect(draft7.minItems).toBe(3);
    expect(draft7.maxItems).toBe(3);

    const openapi = z.toJSONSchema(schema, { target: "openapi-3.0" });
    validateOpenAPI30Schema(openapi);
    expect(openapi.minItems).toBe(3);
    expect(openapi.maxItems).toBe(3);
  });

  test("closed tuple with optional trailing items", () => {
    const schema = z.tuple([z.string(), z.number().optional()]);

    const draft2020 = z.toJSONSchema(schema, { target: "draft-2020-12" });
    expect(draft2020.items).toBe(false);
    expect(draft2020.minItems).toBe(1);
    expect(draft2020.maxItems).toBe(2);

    const draft7 = z.toJSONSchema(schema, { target: "draft-7", io: "input" });
    expect(draft7.additionalItems).toBe(false);
    expect(draft7.minItems).toBe(1);
    expect(draft7.maxItems).toBe(2);
  });

  test("empty closed tuple rejects extra elements", () => {
    const schema = z.tuple([]);

    const draft2020 = z.toJSONSchema(schema, { target: "draft-2020-12" });
    expect(draft2020).not.toHaveProperty("prefixItems");
    expect(draft2020.items).toBe(false);
    expect(draft2020.maxItems).toBe(0);

    const draft7 = z.toJSONSchema(schema, { target: "draft-7", io: "input" });
    expect(draft7).not.toHaveProperty("items");
    expect(draft7).not.toHaveProperty("additionalItems");
    expect(draft7.maxItems).toBe(0);

    const draft4 = z.toJSONSchema(schema, { target: "draft-4" });
    expect(draft4).not.toHaveProperty("items");
    expect(draft4).not.toHaveProperty("additionalItems");
    expect(draft4.maxItems).toBe(0);

    const openapi = z.toJSONSchema(schema, { target: "openapi-3.0" });
    validateOpenAPI30Schema(openapi);
    expect(openapi.items).toEqual({});
    expect(openapi.maxItems).toBe(0);
  });

  test("empty tuple with rest applies its schema to every item", () => {
    const schema = z.tuple([]).rest(z.boolean());

    const draft2020 = z.toJSONSchema(schema, { target: "draft-2020-12" });
    expect(draft2020).not.toHaveProperty("prefixItems");
    expect(draft2020.items).toEqual({ type: "boolean" });

    for (const target of ["draft-7", "draft-4"] as const) {
      const result = z.toJSONSchema(schema, { target });
      expect(result.items).toEqual({ type: "boolean" });
      expect(result).not.toHaveProperty("additionalItems");
    }

    const openapi = z.toJSONSchema(schema, { target: "openapi-3.0" });
    validateOpenAPI30Schema(openapi);
    expect(openapi.items).toEqual({ type: "boolean" });
  });

  test("empty tuple with rest uses the emitted items path", () => {
    const schema = z.tuple([]).rest(z.string());

    for (const target of ["draft-2020-12", "draft-7", "draft-4", "openapi-3.0"] as const) {
      const paths: string[] = [];
      z.toJSONSchema(schema, {
        target,
        override: (ctx) => paths.push(ctx.path.join("/")),
      });
      expect(paths).toContain("items");
      expect(paths).not.toContain("additionalItems");
      expect(paths).not.toContain("items/0");
    }
  });

  test("closed tuple length respects io direction with defaults", () => {
    const schema = z.tuple([z.string(), z.string().default("x")]);

    const input = z.toJSONSchema(schema, { target: "draft-2020-12", io: "input" });
    expect(input.items).toBe(false);
    expect(input.minItems).toBe(1);
    expect(input.maxItems).toBe(2);

    const output = z.toJSONSchema(schema, { target: "draft-2020-12", io: "output" });
    expect(output.items).toBe(false);
    expect(output.minItems).toBe(2);
    expect(output.maxItems).toBe(2);
  });

  test("closed tuple length resolves input optionality past transform and catch", () => {
    const minItems = (schema: z.core.$ZodType, io: "input" | "output") =>
      z.toJSONSchema(schema, { target: "draft-2020-12", io }).minItems;

    // Both let the parser observe an absent slot, but declare a required input.
    const pre = z.tuple([z.string(), z.preprocess((v) => v, z.string())]);
    expect(minItems(pre, "input")).toBe(2);
    expect(minItems(pre, "output")).toBe(2);

    const caught = z.tuple([z.string(), z.string().catch("x")]);
    expect(minItems(caught, "input")).toBe(2);
    expect(minItems(caught, "output")).toBe(2);

    // Resolution passes through the wrapper rather than stopping at it.
    expect(minItems(z.tuple([z.string(), z.string().optional().catch("x")]), "input")).toBe(1);
  });

  test("promise", () => {
    const schema = z.promise(z.string());
    expect(z.toJSONSchema(schema)).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "type": "string",
      }
    `);
  });

  test("lazy", () => {
    const schema = z.lazy(() => z.string());
    expect(z.toJSONSchema(schema)).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "type": "string",
      }
    `);
  });

  // enum
  test("enum", () => {
    const a = z.enum(["a", "b", "c"]);
    expect(z.toJSONSchema(a)).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "enum": [
          "a",
          "b",
          "c",
        ],
        "type": "string",
      }
    `);

    enum B {
      A = 0,
      B = 1,
      C = 2,
    }

    const b = z.enum(B);
    expect(z.toJSONSchema(b)).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "enum": [
          0,
          1,
          2,
        ],
        "type": "number",
      }
    `);
  });

  // literal
  test("literal", () => {
    const a = z.literal("hello");
    expect(z.toJSONSchema(a)).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "const": "hello",
        "type": "string",
      }
    `);

    const b = z.literal(7);
    expect(z.toJSONSchema(b)).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "const": 7,
        "type": "number",
      }
    `);

    const c = z.literal(["hello", undefined, null, 5, BigInt(1324)]);
    expect(() => z.toJSONSchema(c)).toThrow();

    const d = z.literal(["hello", null, 5]);
    expect(z.toJSONSchema(d)).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "enum": [
          "hello",
          null,
          5,
        ],
      }
    `);

    const e = z.literal(["hello", "zod", "v4"]);
    expect(z.toJSONSchema(e)).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "enum": [
          "hello",
          "zod",
          "v4",
        ],
        "type": "string",
      }
    `);
  });

  test("literal draft-4", () => {
    const a = z.literal("hello");
    expect(z.toJSONSchema(a, { target: "draft-4" })).toMatchInlineSnapshot(`
      {
        "$schema": "http://json-schema.org/draft-04/schema#",
        "enum": [
          "hello",
        ],
        "type": "string",
      }
    `);
  });

  // pipe
  test("pipe", () => {
    const schema = z
      .string()
      .transform((val) => Number.parseInt(val))
      .pipe(z.number());
    expect(z.toJSONSchema(schema)).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "type": "number",
      }
    `);
  });

  test("simple objects", () => {
    const schema = z.object({
      name: z.string(),
      age: z.number(),
    });

    expect(z.toJSONSchema(schema)).toMatchInlineSnapshot(
      `
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "additionalProperties": false,
        "properties": {
          "age": {
            "type": "number",
          },
          "name": {
            "type": "string",
          },
        },
        "required": [
          "name",
          "age",
        ],
        "type": "object",
      }
    `
    );
  });

  test("additionalproperties in z.object", () => {
    const a = z.object({
      name: z.string(),
    });
    expect(z.toJSONSchema(a)).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "additionalProperties": false,
        "properties": {
          "name": {
            "type": "string",
          },
        },
        "required": [
          "name",
        ],
        "type": "object",
      }
    `);
    expect(z.toJSONSchema(a, { io: "input" })).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "properties": {
          "name": {
            "type": "string",
          },
        },
        "required": [
          "name",
        ],
        "type": "object",
      }
    `);
    expect(
      z.toJSONSchema(a, {
        io: "input",
        override(ctx) {
          const def = ctx.zodSchema._zod.def;
          if (def.type === "object" && !def.catchall) {
            (ctx.jsonSchema as z.core.JSONSchema.ObjectSchema).additionalProperties = false;
          }
        },
      })
    ).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "additionalProperties": false,
        "properties": {
          "name": {
            "type": "string",
          },
        },
        "required": [
          "name",
        ],
        "type": "object",
      }
    `);
  });

  test("catchall objects", () => {
    const a = z.strictObject({
      name: z.string(),
      age: z.number(),
    });

    expect(z.toJSONSchema(a)).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "additionalProperties": false,
        "properties": {
          "age": {
            "type": "number",
          },
          "name": {
            "type": "string",
          },
        },
        "required": [
          "name",
          "age",
        ],
        "type": "object",
      }
    `);

    const b = z
      .object({
        name: z.string(),
      })
      .catchall(z.string());

    expect(z.toJSONSchema(b)).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "additionalProperties": {
          "type": "string",
        },
        "properties": {
          "name": {
            "type": "string",
          },
        },
        "required": [
          "name",
        ],
        "type": "object",
      }
    `);

    const c = z.looseObject({
      name: z.string(),
    });

    expect(z.toJSONSchema(c)).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "additionalProperties": {},
        "properties": {
          "name": {
            "type": "string",
          },
        },
        "required": [
          "name",
        ],
        "type": "object",
      }
    `);
  });

  test("optional fields - object", () => {
    const schema = z.object({
      required: z.string(),
      optional: z.string().optional(),
      nonoptional: z.string().optional().nonoptional(),
    });

    const result = z.toJSONSchema(schema);

    expect(result).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "additionalProperties": false,
        "properties": {
          "nonoptional": {
            "type": "string",
          },
          "optional": {
            "type": "string",
          },
          "required": {
            "type": "string",
          },
        },
        "required": [
          "required",
          "nonoptional",
        ],
        "type": "object",
      }
    `);
  });

  test("recursive object", () => {
    interface Category {
      name: string;
      subcategories: Category[];
    }

    const categorySchema: z.ZodType<Category> = z.object({
      name: z.string(),
      subcategories: z.array(z.lazy(() => categorySchema)),
    });

    const result = z.toJSONSchema(categorySchema);
    expect(result).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "additionalProperties": false,
        "properties": {
          "name": {
            "type": "string",
          },
          "subcategories": {
            "items": {
              "$ref": "#",
            },
            "type": "array",
          },
        },
        "required": [
          "name",
          "subcategories",
        ],
        "type": "object",
      }
    `);
  });

  test("simple interface", () => {
    const userSchema = z.object({
      name: z.string(),
      age: z.number().optional(),
    });

    const result = z.toJSONSchema(userSchema);
    expect(result).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "additionalProperties": false,
        "properties": {
          "age": {
            "type": "number",
          },
          "name": {
            "type": "string",
          },
        },
        "required": [
          "name",
        ],
        "type": "object",
      }
    `);
  });

  test("catchall interface", () => {
    const a = z.strictObject({
      name: z.string(),
      age: z.number(),
    });

    expect(z.toJSONSchema(a)).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "additionalProperties": false,
        "properties": {
          "age": {
            "type": "number",
          },
          "name": {
            "type": "string",
          },
        },
        "required": [
          "name",
          "age",
        ],
        "type": "object",
      }
    `);

    const b = z
      .object({
        name: z.string(),
      })
      .catchall(z.string());

    expect(z.toJSONSchema(b)).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "additionalProperties": {
          "type": "string",
        },
        "properties": {
          "name": {
            "type": "string",
          },
        },
        "required": [
          "name",
        ],
        "type": "object",
      }
    `);

    const c = z.looseObject({
      name: z.string(),
    });

    expect(z.toJSONSchema(c)).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "additionalProperties": {},
        "properties": {
          "name": {
            "type": "string",
          },
        },
        "required": [
          "name",
        ],
        "type": "object",
      }
    `);
  });

  test("recursive interface schemas", () => {
    const TreeNodeSchema = z.object({
      id: z.string(),
      get children() {
        return TreeNodeSchema;
      },
    });

    const result = z.toJSONSchema(TreeNodeSchema);

    // Should have definitions for recursive schema
    expect(JSON.stringify(result, null, 2)).toMatchInlineSnapshot(
      `
      "{
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "type": "object",
        "properties": {
          "id": {
            "type": "string"
          },
          "children": {
            "$ref": "#"
          }
        },
        "required": [
          "id",
          "children"
        ],
        "additionalProperties": false
      }"
    `
    );
  });

  test("mutually recursive interface schemas", () => {
    const FolderSchema = z.object({
      name: z.string(),
      get files() {
        return z.array(FileSchema);
      },
    });

    const FileSchema = z.object({
      name: z.string(),
      get parent() {
        return FolderSchema;
      },
    });

    const result = z.toJSONSchema(FolderSchema);

    // Should have definitions for both schemas
    expect(JSON.stringify(result, null, 2)).toMatchInlineSnapshot(
      `
      "{
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "type": "object",
        "properties": {
          "name": {
            "type": "string"
          },
          "files": {
            "type": "array",
            "items": {
              "type": "object",
              "properties": {
                "name": {
                  "type": "string"
                },
                "parent": {
                  "$ref": "#"
                }
              },
              "required": [
                "name",
                "parent"
              ],
              "additionalProperties": false
            }
          }
        },
        "required": [
          "name",
          "files"
        ],
        "additionalProperties": false
      }"
    `
    );
  });
});

test("override", () => {
  const schema = z.toJSONSchema(z.string(), {
    override: (ctx) => {
      ctx.zodSchema;
      ctx.jsonSchema;
      ctx.jsonSchema.whatever = "sup";
    },
  });
  expect(schema).toMatchInlineSnapshot(`
    {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "type": "string",
      "whatever": "sup",
    }
  `);
});

test("override: do not run on references", () => {
  let overrideCount = 0;
  const schema = z
    .union([z.string().date(), z.string().datetime(), z.string().datetime({ local: true })])
    .meta({ a: true })
    .transform((str) => new Date(str))
    .meta({ b: true })
    .pipe(z.date())
    .meta({ c: true })
    .brand("dateIn");
  z.toJSONSchema(schema, {
    unrepresentable: "any",
    io: "input",
    override(_) {
      overrideCount++;
    },
  });

  expect(overrideCount).toBe(12);
});

test("override with refs", () => {
  const a = z.string().optional();
  const result = z.toJSONSchema(a, {
    override(ctx) {
      if (ctx.zodSchema._zod.def.type === "string") {
        ctx.jsonSchema.type = "STRING" as "string";
      }
    },
  });

  expect(result).toMatchInlineSnapshot(`
    {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "type": "STRING",
    }
  `);
});

test("override execution order", () => {
  const schema = z.union([z.string(), z.number()]);
  let unionSchema!: any;
  z.toJSONSchema(schema, {
    override(ctx) {
      if (ctx.zodSchema._zod.def.type === "union") {
        unionSchema = ctx.jsonSchema;
      }
    },
  });

  expect(unionSchema).toMatchInlineSnapshot(`
    {
      "type": [
        "string",
        "number",
      ],
    }
  `);
});

test("override with path", () => {
  const userSchema = z.object({
    name: z.string(),
    age: z.number(),
  });

  const capturedPaths: (string | number)[][] = [];

  z.toJSONSchema(userSchema, {
    override(ctx) {
      capturedPaths.push(ctx.path);
    },
  });

  expect(capturedPaths).toMatchInlineSnapshot(`
    [
      [
        "properties",
        "age",
      ],
      [
        "properties",
        "name",
      ],
      [],
    ]
  `);
});

test("pipe", () => {
  const mySchema = z
    .string()
    .transform((val) => val.length)
    .pipe(z.number());
  // ZodPipe

  const a = z.toJSONSchema(mySchema);
  expect(a).toMatchInlineSnapshot(`
    {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "type": "number",
    }
  `);
  // => { type: "number" }

  const b = z.toJSONSchema(mySchema, { io: "input" });
  expect(b).toMatchInlineSnapshot(`
    {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "type": "string",
    }
  `);
  // => { type: "string" }
});

test("passthrough schemas", () => {
  const Internal = z.object({
    num: z.number(),
    str: z.string(),
  });
  //.meta({ id: "Internal" });

  const External = z.object({
    a: Internal,
    b: Internal.optional(),
    c: z.lazy(() => Internal),
    d: z.promise(Internal),
    e: z.pipe(Internal, Internal),
  });

  const result = z.toJSONSchema(External, {
    reused: "ref",
  });
  expect(result).toMatchInlineSnapshot(`
    {
      "$defs": {
        "__schema0": {
          "additionalProperties": false,
          "properties": {
            "num": {
              "type": "number",
            },
            "str": {
              "type": "string",
            },
          },
          "required": [
            "num",
            "str",
          ],
          "type": "object",
        },
      },
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "additionalProperties": false,
      "properties": {
        "a": {
          "$ref": "#/$defs/__schema0",
        },
        "b": {
          "$ref": "#/$defs/__schema0",
        },
        "c": {
          "$ref": "#/$defs/__schema0",
        },
        "d": {
          "$ref": "#/$defs/__schema0",
        },
        "e": {
          "$ref": "#/$defs/__schema0",
        },
      },
      "required": [
        "a",
        "c",
        "d",
        "e",
      ],
      "type": "object",
    }
  `);
});

test("extract schemas with id", () => {
  const name = z.string().meta({ id: "name" });
  const result = z.toJSONSchema(
    z.object({
      first_name: name,
      last_name: name.nullable(),
      middle_name: name.optional(),
      age: z.number().meta({ id: "age" }),
    })
  );
  expect(result).toMatchInlineSnapshot(`
    {
      "$defs": {
        "age": {
          "type": "number",
        },
        "name": {
          "type": "string",
        },
      },
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "additionalProperties": false,
      "properties": {
        "age": {
          "$ref": "#/$defs/age",
        },
        "first_name": {
          "$ref": "#/$defs/name",
        },
        "last_name": {
          "anyOf": [
            {
              "$ref": "#/$defs/name",
            },
            {
              "type": "null",
            },
          ],
        },
        "middle_name": {
          "$ref": "#/$defs/name",
        },
      },
      "required": [
        "first_name",
        "last_name",
        "age",
      ],
      "type": "object",
    }
  `);
});

test("escapes JSON Pointer reserved characters in $ref but not in $defs key", () => {
  const User = z.object({ name: z.string() }).meta({ id: "Shared/User~" });
  const result = z.toJSONSchema(z.object({ User }));
  // the $ref pointer escapes `/` -> `~1` and `~` -> `~0` (RFC 6901),
  // while the $defs key keeps the original id
  expect((result.properties!.User as any).$ref).toBe("#/$defs/Shared~1User~0");
  expect(Object.keys(result.$defs!)).toEqual(["Shared/User~"]);
});

test("escapes JSON Pointer reserved characters in the root $ref", () => {
  const User = z.object({ name: z.string() }).meta({ id: "Shared/User~" });
  const result = z.toJSONSchema(User);
  expect(result.$ref).toBe("#/$defs/Shared~1User~0");
  expect(Object.keys(result.$defs!)).toEqual(["Shared/User~"]);
});

test("a multipleOf divisor JSON Schema cannot express goes through `unrepresentable`", () => {
  // the keyword must be strictly greater than zero, and NaN/Infinity do not survive JSON at all
  for (const divisor of [0, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    expect(() => z.toJSONSchema(z.number().multipleOf(divisor))).toThrow(/cannot be represented in JSON Schema/);
    expect(z.toJSONSchema(z.number().multipleOf(divisor), { unrepresentable: "any" })).toMatchObject({
      type: "number",
    });
    expect(z.toJSONSchema(z.number().multipleOf(divisor), { unrepresentable: "any" })).not.toHaveProperty("multipleOf");
  }

  // a negative divisor accepts exactly what its absolute value accepts, so it still maps
  expect(z.number().multipleOf(-5).safeParse(10).success).toEqual(true);
  expect(z.number().multipleOf(-5).safeParse(13).success).toEqual(false);
  expect(z.toJSONSchema(z.number().multipleOf(-5))).toMatchObject({ multipleOf: 5 });
  expect(z.toJSONSchema(z.number().multipleOf(0.1))).toMatchObject({ multipleOf: 0.1 });
});

test("unrepresentable default values go through `unrepresentable`", () => {
  // a bigint default has no reliable JSON encoding, so it is dropped rather than approximated
  expect(z.toJSONSchema(z.bigint().default(0n), { unrepresentable: "any" })).toMatchInlineSnapshot(`
    {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
    }
  `);
  expect(z.toJSONSchema(z.bigint().prefault(2n), { io: "input", unrepresentable: "any" })).toMatchInlineSnapshot(`
    {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
    }
  `);
  // including when nested inside an otherwise representable default
  expect(
    z.toJSONSchema(z.object({ a: z.bigint() }).default({ a: 1n }), { unrepresentable: "any" })
  ).toMatchInlineSnapshot(`
    {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "additionalProperties": false,
      "properties": {
        "a": {},
      },
      "required": [
        "a",
      ],
      "type": "object",
    }
  `);

  // under the default strict mode the inner type throws first; a representable inner type surfaces the default's own error rather than a raw `JSON.stringify` TypeError
  expect(() => z.toJSONSchema(z.bigint().default(0n))).toThrow("BigInt cannot be represented in JSON Schema");
  expect(() => z.toJSONSchema(z.unknown().default(1n))).toThrow("BigInt defaults cannot be represented in JSON Schema");

  // representable defaults are untouched
  expect(z.toJSONSchema(z.object({ a: z.number() }).default({ a: 2 }))).toMatchInlineSnapshot(`
    {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "additionalProperties": false,
      "default": {
        "a": 2,
      },
      "properties": {
        "a": {
          "type": "number",
        },
      },
      "required": [
        "a",
      ],
      "type": "object",
    }
  `);
});

test("an `unrepresentable` handler can represent a bigint default", () => {
  // one handler covers both the type and its default, so no `unrepresentable: "any"` is needed and every other unrepresentable type still throws
  expect(
    z.toJSONSchema(z.object({ startAt: z.coerce.bigint().optional().default(0n) }), {
      io: "input",
      unrepresentable: ({ zodSchema }) => {
        const def = zodSchema._zod.def;
        if (def.type === "bigint") return { type: "integer", format: "int64" };
        if (def.type === "default") return { default: String(def.defaultValue) };
        return "throw";
      },
    })
  ).toMatchInlineSnapshot(`
    {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "properties": {
        "startAt": {
          "default": "0",
          "format": "int64",
          "type": "integer",
        },
      },
      "type": "object",
    }
  `);

  // a handler may also drop just the default while still representing the type
  expect(
    z.toJSONSchema(z.bigint().default(0n), {
      unrepresentable: ({ zodSchema }) =>
        zodSchema._zod.def.type === "bigint" ? { type: "integer", format: "int64" } : "any",
    })
  ).toMatchInlineSnapshot(`
    {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "format": "int64",
      "type": "integer",
    }
  `);
});

test("unrepresentable literal values are ignored", () => {
  const a = z.toJSONSchema(z.literal(["hello", null, 5, BigInt(1324), undefined]), { unrepresentable: "any" });
  expect(a).toMatchInlineSnapshot(`
    {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "enum": [
        "hello",
        null,
        5,
        1324,
      ],
    }
  `);

  const b = z.toJSONSchema(z.literal([undefined, null, 5, BigInt(1324)]), {
    unrepresentable: "any",
  });
  expect(b).toMatchInlineSnapshot(`
    {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "enum": [
        null,
        5,
        1324,
      ],
    }
  `);

  const c = z.toJSONSchema(z.literal([undefined]), {
    unrepresentable: "any",
  });
  expect(c).toMatchInlineSnapshot(`
    {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
    }
  `);
});

test("describe with id", () => {
  const jobId = z.string().meta({ id: "jobId" });

  const a = z.toJSONSchema(
    z.object({
      current: jobId.describe("Current job"),
      previous: jobId.describe("Previous job"),
    })
  );
  expect(a).toMatchInlineSnapshot(`
    {
      "$defs": {
        "jobId": {
          "type": "string",
        },
      },
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "additionalProperties": false,
      "properties": {
        "current": {
          "$ref": "#/$defs/jobId",
          "description": "Current job",
        },
        "previous": {
          "$ref": "#/$defs/jobId",
          "description": "Previous job",
        },
      },
      "required": [
        "current",
        "previous",
      ],
      "type": "object",
    }
  `);
});

test("id is stripped from $defs entries (draft-2020-12)", () => {
  // The `id` in `.meta()` is a registration tag — it determines the $defs key but should not leak into the definition body, where it is redundant.
  const inner = z.string().meta({ id: "Inner" });
  const result = z.toJSONSchema(z.object({ a: inner, b: inner }));
  expect(result.$defs?.Inner).toEqual({ type: "string" });
  expect((result.$defs?.Inner as any).id).toBeUndefined();
});

test("id is stripped from definitions entries (draft-04)", () => {
  // In draft-04, `id` is a reserved keyword that sets a base URI for the subschema. Leaking Zod's registration tag here is semantically wrong, so ensure it is stripped.
  const inner = z.string().meta({ id: "Inner" });
  const result = z.toJSONSchema(z.object({ a: inner, b: inner }), { target: "draft-04" }) as any;
  expect(result.definitions?.Inner).toEqual({ type: "string" });
  expect(result.definitions?.Inner?.id).toBeUndefined();
});

test("id is stripped from root schema", () => {
  // The registration tag should not appear on the root either.
  const A = z.object({ name: z.string() }).meta({ id: "A" });
  const result = z.toJSONSchema(A);
  expect((result as any).id).toBeUndefined();
});

test("root schema with id is hoisted into $defs", () => {
  const A = z.object({ name: z.string() }).meta({ id: "A" });
  const result = z.toJSONSchema(A);

  expect(result).toEqual({
    $schema: "https://json-schema.org/draft/2020-12/schema",
    $ref: "#/$defs/A",
    $defs: {
      A: {
        type: "object",
        properties: {
          name: {
            type: "string",
          },
        },
        required: ["name"],
        additionalProperties: false,
      },
    },
  });
});

test("root schema with id uses definitions on legacy targets", () => {
  const A = z.object({ name: z.string() }).meta({ id: "A" });
  const result = z.toJSONSchema(A, { target: "draft-07" });

  expect(result).toEqual({
    $schema: "http://json-schema.org/draft-07/schema#",
    $ref: "#/definitions/A",
    definitions: {
      A: {
        type: "object",
        properties: {
          name: {
            type: "string",
          },
        },
        required: ["name"],
        additionalProperties: false,
      },
    },
  });
});

test("id is observable in override callback", () => {
  // The strip happens after override callbacks run, so userland override code can still read `jsonSchema.id` if it wants to.
  const inner = z.string().meta({ id: "Inner" });
  const seenIds: Array<string | undefined> = [];
  z.toJSONSchema(z.object({ a: inner }), {
    override: ({ jsonSchema }) => {
      if (jsonSchema.id !== undefined) seenIds.push(jsonSchema.id as string);
    },
  });
  expect(seenIds).toContain("Inner");
});

test("describe with id on wrapper", () => {
  // Test that $ref propagation works when processor sets a different ref (readonly -> innerType) but parent was extracted due to having an id
  const roJobId = z.string().readonly().meta({ id: "roJobId" });

  const a = z.toJSONSchema(
    z.object({
      current: roJobId.describe("Current readonly job"),
      previous: roJobId.describe("Previous readonly job"),
    })
  );
  expect(a).toMatchInlineSnapshot(`
    {
      "$defs": {
        "roJobId": {
          "readOnly": true,
          "type": "string",
        },
      },
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "additionalProperties": false,
      "properties": {
        "current": {
          "$ref": "#/$defs/roJobId",
          "description": "Current readonly job",
        },
        "previous": {
          "$ref": "#/$defs/roJobId",
          "description": "Previous readonly job",
        },
      },
      "required": [
        "current",
        "previous",
      ],
      "type": "object",
    }
  `);
});

test("overwrite id", () => {
  const jobId = z.string().meta({ id: "aaa" });

  const a = z.toJSONSchema(
    z.object({
      current: jobId,
      previous: jobId.meta({ id: "bbb" }),
    })
  );
  expect(a).toMatchInlineSnapshot(`
    {
      "$defs": {
        "aaa": {
          "type": "string",
        },
        "bbb": {
          "$ref": "#/$defs/aaa",
        },
      },
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "additionalProperties": false,
      "properties": {
        "current": {
          "$ref": "#/$defs/aaa",
        },
        "previous": {
          "$ref": "#/$defs/bbb",
        },
      },
      "required": [
        "current",
        "previous",
      ],
      "type": "object",
    }
  `);

  const b = z.toJSONSchema(
    z.object({
      current: jobId,
      previous: jobId.meta({ id: "ccc" }),
    }),
    {
      reused: "ref",
    }
  );
  expect(b).toMatchInlineSnapshot(`
    {
      "$defs": {
        "aaa": {
          "type": "string",
        },
        "ccc": {
          "$ref": "#/$defs/aaa",
        },
      },
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "additionalProperties": false,
      "properties": {
        "current": {
          "$ref": "#/$defs/aaa",
        },
        "previous": {
          "$ref": "#/$defs/ccc",
        },
      },
      "required": [
        "current",
        "previous",
      ],
      "type": "object",
    }
  `);
});

test("overwrite descriptions", () => {
  const field = z.string().describe("a").describe("b").describe("c");

  const a = z.toJSONSchema(
    z.object({
      d: field.describe("d"),
      e: field.describe("e"),
    })
  );
  expect(a).toMatchInlineSnapshot(`
    {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "additionalProperties": false,
      "properties": {
        "d": {
          "description": "d",
          "type": "string",
        },
        "e": {
          "description": "e",
          "type": "string",
        },
      },
      "required": [
        "d",
        "e",
      ],
      "type": "object",
    }
  `);

  const b = z.toJSONSchema(
    z.object({
      d: field.describe("d"),
      e: field.describe("e"),
    }),
    {
      reused: "ref",
    }
  );
  expect(b).toMatchInlineSnapshot(`
    {
      "$defs": {
        "__schema0": {
          "description": "c",
          "type": "string",
        },
      },
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "additionalProperties": false,
      "properties": {
        "d": {
          "$ref": "#/$defs/__schema0",
          "description": "d",
        },
        "e": {
          "$ref": "#/$defs/__schema0",
          "description": "e",
        },
      },
      "required": [
        "d",
        "e",
      ],
      "type": "object",
    }
  `);
});

test("top-level readonly", () => {
  const A = z
    .object({
      name: z.string(),
      get b() {
        return B;
      },
    })
    .readonly()
    .meta({ id: "A" });
  // z.globalRegistry.add(A, { id: "A" });
  // .meta({ id: "A" });

  const B = z
    .object({
      name: z.string(),
      get a() {
        return A;
      },
    })
    .readonly()
    .meta({ id: "B" });
  // z.globalRegistry.add(B, { id: "B" });
  // .meta({ id: "B" });

  const result = z.toJSONSchema(A);
  expect(result).toEqual({
    $schema: "https://json-schema.org/draft/2020-12/schema",
    $ref: "#/$defs/A",
    $defs: {
      A: {
        additionalProperties: false,
        properties: {
          b: {
            $ref: "#/$defs/B",
          },
          name: {
            type: "string",
          },
        },
        readOnly: true,
        required: ["name", "b"],
        type: "object",
      },
      B: {
        additionalProperties: false,
        properties: {
          a: {
            $ref: "#/$defs/A",
          },
          name: {
            type: "string",
          },
        },
        readOnly: true,
        required: ["name", "a"],
        type: "object",
      },
    },
  });
});

test("basic registry", () => {
  const myRegistry = z.registry<{ id: string }>();
  const User = z.object({
    name: z.string(),
    get posts() {
      return z.array(Post);
    },
  });

  const Post = z.object({
    title: z.string(),
    content: z.string(),
    get author() {
      return User;
    },
  });

  myRegistry.add(User, { id: "User" });
  myRegistry.add(Post, { id: "Post" });

  const result = z.toJSONSchema(myRegistry, {
    uri: (id) => `https://example.com/${id}.json`,
  });
  expect(result).toMatchInlineSnapshot(`
    {
      "schemas": {
        "Post": {
          "$id": "https://example.com/Post.json",
          "$schema": "https://json-schema.org/draft/2020-12/schema",
          "additionalProperties": false,
          "properties": {
            "author": {
              "$ref": "https://example.com/User.json",
            },
            "content": {
              "type": "string",
            },
            "title": {
              "type": "string",
            },
          },
          "required": [
            "title",
            "content",
            "author",
          ],
          "type": "object",
        },
        "User": {
          "$id": "https://example.com/User.json",
          "$schema": "https://json-schema.org/draft/2020-12/schema",
          "additionalProperties": false,
          "properties": {
            "name": {
              "type": "string",
            },
            "posts": {
              "items": {
                "$ref": "https://example.com/Post.json",
              },
              "type": "array",
            },
          },
          "required": [
            "name",
            "posts",
          ],
          "type": "object",
        },
      },
    }
  `);
});

function countMapScanWork<T>(convert: () => T): { result: T; work: number } {
  const entries = Map.prototype.entries;
  const values = Map.prototype.values;
  let work = 0;
  const entriesSpy = vi.spyOn(Map.prototype, "entries").mockImplementation(function (this: Map<unknown, unknown>) {
    work += this.size;
    return entries.call(this);
  } as typeof Map.prototype.entries);
  const valuesSpy = vi.spyOn(Map.prototype, "values").mockImplementation(function (this: Map<unknown, unknown>) {
    work += this.size;
    return values.call(this);
  } as typeof Map.prototype.values);
  try {
    return { result: convert(), work };
  } finally {
    entriesSpy.mockRestore();
    valuesSpy.mockRestore();
  }
}

test("large registry conversion performs linear map-scan work", () => {
  const count = 64;
  const convert = (size: number, withIntersection: boolean) => {
    const registry = z.registry<{ id: string }>();
    for (let i = 0; i < size; i++) {
      registry.add(
        z.object({ id: z.string(), name: z.string(), count: z.number(), nested: z.object({ a: z.boolean() }) }),
        { id: `Type${i}` }
      );
    }
    if (withIntersection) registry.add(z.object({ a: z.string() }).and(z.object({ b: z.string() })), { id: "Inter" });

    return countMapScanWork(() => z.toJSONSchema(registry, { uri: (id) => `https://example.com/${id}.json` }));
  };

  const plain = convert(count, false);
  const plainDouble = convert(count * 2, false);
  expect(Object.keys(plain.result.schemas)).toHaveLength(count);
  expect(plain.result.schemas.Type0).toMatchObject({
    $id: "https://example.com/Type0.json",
    type: "object",
    properties: { nested: { type: "object" } },
  });
  expect(plain.result.schemas[`Type${count - 1}`]!.$id).toBe(`https://example.com/Type${count - 1}.json`);
  expect(plain.work).toBeGreaterThan(0);
  expect(plainDouble.work).toBeLessThanOrEqual(plain.work * 2);

  const folded = convert(count, true);
  const foldedDouble = convert(count * 2, true);
  expect(folded.result.schemas.Inter).toMatchObject({ type: "object", properties: { a: {}, b: {} } });
  expect(folded.work).toBeGreaterThan(0);
  expect(foldedDouble.work).toBeLessThanOrEqual(folded.work * 2);
});

test("a registry of records with numeric keys performs linear map-scan work", () => {
  const count = 64;
  const convert = (size: number, key: (i: number) => z.core.$ZodType) => {
    const registry = z.registry<{ id: string }>();
    for (let i = 0; i < size; i++) {
      registry.add(z.object({ m: z.record(key(i) as z.core.$ZodRecordKey, z.boolean()) }), { id: `Type${i}` });
    }
    return countMapScanWork(() => z.toJSONSchema(registry, { uri: (id) => `https://example.com/${id}.json` }));
  };

  const numeric = convert(count, () => z.number());
  const numericDouble = convert(count * 2, () => z.number());
  expect(numeric.result.schemas.Type0).toMatchObject({
    properties: { m: { propertyNames: { type: "string", pattern: "^-?\\d+(?:\\.\\d+)?$" } } },
  });
  expect(numeric.work).toBeGreaterThan(0);
  expect(numericDouble.work).toBeLessThanOrEqual(numeric.work * 2);

  const extracted = convert(count, (i) => z.number().meta({ id: `Key${i}` }));
  const extractedDouble = convert(count * 2, (i) => z.number().meta({ id: `Key${i}` }));
  expect(extracted.result.schemas.Type0).toMatchObject({
    properties: { m: { propertyNames: { type: "string", pattern: "^-?\\d+(?:\\.\\d+)?$" } } },
  });
  expect(extracted.work).toBeGreaterThan(0);
  expect(extractedDouble.work).toBeLessThanOrEqual(extracted.work * 2);
});

test("registry extracts unregistered subschemas into __shared", () => {
  const registry = z.registry<{ id: string }>();
  const address = z.object({ street: z.string() }).meta({ id: "Address" });
  registry.add(z.object({ home: address, work: address }), { id: "Person" });
  registry.add(z.object({ hq: address }), { id: "Company" });

  const { schemas } = z.toJSONSchema(registry, { uri: (id) => `https://example.com/${id}.json` });

  expect(schemas.__shared).toMatchInlineSnapshot(`
    {
      "$defs": {
        "Address": {
          "additionalProperties": false,
          "properties": {
            "street": {
              "type": "string",
            },
          },
          "required": [
            "street",
          ],
          "type": "object",
        },
      },
    }
  `);
  expect(schemas.Person).toMatchInlineSnapshot(`
    {
      "$id": "https://example.com/Person.json",
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "additionalProperties": false,
      "properties": {
        "home": {
          "$ref": "https://example.com/__shared.json#/$defs/Address",
        },
        "work": {
          "$ref": "https://example.com/__shared.json#/$defs/Address",
        },
      },
      "required": [
        "home",
        "work",
      ],
      "type": "object",
    }
  `);
  // Company is emitted after Person, so it only resolves if the shared $defs built on the first finalize are still reachable — the pass that writes them no longer runs per schema.
  expect(schemas.Company!.properties!.hq).toEqual({
    $ref: "https://example.com/__shared.json#/$defs/Address",
  });
});

test("registry extracts reused subschemas into __shared without an id", () => {
  const registry = z.registry<{ id: string }>();
  const shared = z.object({ q: z.string() });
  registry.add(z.object({ a: shared, b: shared }), { id: "First" });
  registry.add(z.object({ c: shared }), { id: "Second" });

  const { schemas } = z.toJSONSchema(registry, { uri: (id) => `${id}.json`, reused: "ref" });

  // The id is counter-generated, so this pins that ctx.counter is consumed exactly once.
  expect(Object.keys(schemas.__shared!.$defs!)).toEqual(["schema0"]);
  expect(schemas.First!.properties!.a).toEqual({ $ref: "__shared.json#/$defs/schema0" });
  expect(schemas.Second!.properties!.c).toEqual({ $ref: "__shared.json#/$defs/schema0" });
});

test("JSONSchemaGenerator re-runs shared passes when emit params change", () => {
  const shared = z.object({ s: z.string() });
  const a = z.object({ x: shared, y: shared });
  const registry = z.registry<{ id: string }>();
  registry.add(a, { id: "A" });

  const gen = new z.core.JSONSchemaGenerator({ target: "draft-2020-12" });
  gen.process(a);
  const defs: Record<string, any> = {};
  const external = { registry, uri: (id: string) => `${id}.json`, defs };

  gen.emit(a, { external, reused: "inline" });
  // Same `external`, different `reused` — the second emit must still extract `shared`.
  const second: any = gen.emit(a, { external, reused: "ref" });

  expect(Object.keys(defs)).toEqual(["schema0"]);
  expect(second.properties.x).toEqual({ $ref: "__shared.json#/$defs/schema0" });
  expect(second.properties.y).toEqual({ $ref: "__shared.json#/$defs/schema0" });
});

test("JSONSchemaGenerator still throws on cycles when a later emit asks for it", () => {
  const Node: any = z.object({
    v: z.string(),
    get next() {
      return Node;
    },
  });
  const registry = z.registry<{ id: string }>();
  registry.add(Node, { id: "Node" });

  const gen = new z.core.JSONSchemaGenerator({ target: "draft-2020-12" });
  gen.process(Node);
  const external = { registry, uri: (id: string) => `${id}.json`, defs: {} };

  gen.emit(Node, { external, cycles: "ref" });
  expect(() => gen.emit(Node, { external, cycles: "throw" })).toThrow(/Cycle detected/);
});

test("JSONSchemaGenerator re-runs shared passes on a no-params emit", () => {
  const shared = z.object({ s: z.string() });
  const a = z.object({ x: shared });
  const registry = z.registry<{ id: string }>();
  registry.add(a, { id: "A" });

  const gen = new z.core.JSONSchemaGenerator({ target: "draft-2020-12" });
  gen.process(a);
  const defs: Record<string, any> = {};
  gen.emit(a, { external: { registry, uri: (id: string) => `${id}.json`, defs }, reused: "ref" });

  // Re-processing an already-seen schema bumps `seen.count`, which `extractDefs` branches on under `reused: "ref"` — and it returns early, so it cannot clear the guards itself.
  gen.process(shared);
  const second: any = gen.emit(a);

  expect(Object.keys(defs)).toEqual(["schema0"]);
  expect(second.properties.x).toEqual({ $ref: "__shared.json#/$defs/schema0" });
});

test("_ref", () => {
  // const a = z.promise(z.string().describe("a"));
  const a = z.toJSONSchema(z.promise(z.string().describe("a")));
  expect(a).toMatchInlineSnapshot(`
    {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "description": "a",
      "type": "string",
    }
  `);

  const b = z.toJSONSchema(z.lazy(() => z.string().describe("a")));
  expect(b).toMatchInlineSnapshot(`
    {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "description": "a",
      "type": "string",
    }
  `);

  const c = z.toJSONSchema(z.optional(z.string().describe("a")));
  expect(c).toMatchInlineSnapshot(`
    {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "description": "a",
      "type": "string",
    }
  `);

  const d = z.toJSONSchema(z.string().meta({ id: "foo" }).describe("bar").optional());
  expect(d).toMatchInlineSnapshot(`
    {
      "$defs": {
        "foo": {
          "type": "string",
        },
      },
      "$ref": "#/$defs/foo",
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "description": "bar",
    }
  `);
});

test("defaults/prefaults", () => {
  const a = z
    .string()
    .transform((val) => val.length)
    .pipe(z.number());
  const b = a.prefault("hello");
  const c = a.default(1234);

  // a
  expect(z.toJSONSchema(a)).toMatchInlineSnapshot(`
    {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "type": "number",
    }
  `);
  expect(z.toJSONSchema(a, { io: "input" })).toMatchInlineSnapshot(`
    {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "type": "string",
    }
  `);

  // b
  expect(z.toJSONSchema(b)).toMatchInlineSnapshot(`
    {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "type": "number",
    }
  `);
  expect(z.toJSONSchema(b, { io: "input" })).toMatchInlineSnapshot(`
    {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "default": "hello",
      "type": "string",
    }
  `);
  // c
  expect(z.toJSONSchema(c)).toMatchInlineSnapshot(`
    {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "default": 1234,
      "type": "number",
    }
  `);
  expect(z.toJSONSchema(c, { io: "input" })).toMatchInlineSnapshot(`
    {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "type": "string",
    }
  `);
});

test("catch on a transforming schema", () => {
  const a = z
    .string()
    .transform((val) => val.length)
    .pipe(z.number())
    .catch(0);

  expect(z.toJSONSchema(a)).toMatchInlineSnapshot(`
    {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "default": 0,
      "type": "number",
    }
  `);
  // catch values are output-typed, so they are not valid input
  expect(z.toJSONSchema(a, { io: "input" })).toMatchInlineSnapshot(`
    {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "type": "string",
    }
  `);

  // the catch no longer hides the inner transform from ancestors, so their output-typed metadata is stripped too — matching a bare nested transform
  expect(z.toJSONSchema(z.object({ a }).meta({ examples: [{ a: 1 }] }), { io: "input" })).toMatchInlineSnapshot(`
    {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "properties": {
        "a": {
          "type": "string",
        },
      },
      "required": [
        "a",
      ],
      "type": "object",
    }
  `);
});

test("falsy prefaults (false, 0, empty string)", () => {
  // boolean prefault false
  const a = z.boolean().prefault(false);
  expect(z.toJSONSchema(a, { io: "input" })).toMatchInlineSnapshot(`
    {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "default": false,
      "type": "boolean",
    }
  `);

  // number prefault 0
  const b = z.number().prefault(0);
  expect(z.toJSONSchema(b, { io: "input" })).toMatchInlineSnapshot(`
    {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "default": 0,
      "type": "number",
    }
  `);

  // string prefault empty string
  const c = z.string().prefault("");
  expect(z.toJSONSchema(c, { io: "input" })).toMatchInlineSnapshot(`
    {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "default": "",
      "type": "string",
    }
  `);
});

test("input type", () => {
  const schema = z.object({
    a: z.string(),
    b: z.string().optional(),
    c: z.string().default("hello"),
    d: z.string().nullable(),
    e: z.string().prefault("hello"),
    f: z.string().catch("hello"),
    g: z.never(),
    h: z.union([z.string(), z.number().default(2)]),
    i: z.union([z.string(), z.string().optional()]),
  });
  expect(z.toJSONSchema(schema, { io: "input" })).toMatchInlineSnapshot(`
    {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "properties": {
        "a": {
          "type": "string",
        },
        "b": {
          "type": "string",
        },
        "c": {
          "default": "hello",
          "type": "string",
        },
        "d": {
          "type": [
            "string",
            "null",
          ],
        },
        "e": {
          "default": "hello",
          "type": "string",
        },
        "f": {
          "default": "hello",
          "type": "string",
        },
        "g": {
          "not": {},
        },
        "h": {
          "anyOf": [
            {
              "type": "string",
            },
            {
              "default": 2,
              "type": "number",
            },
          ],
        },
        "i": {
          "type": "string",
        },
      },
      "required": [
        "a",
        "d",
        "f",
        "g",
      ],
      "type": "object",
    }
  `);
  expect(z.toJSONSchema(schema, { io: "output" })).toMatchInlineSnapshot(`
    {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "additionalProperties": false,
      "properties": {
        "a": {
          "type": "string",
        },
        "b": {
          "type": "string",
        },
        "c": {
          "default": "hello",
          "type": "string",
        },
        "d": {
          "type": [
            "string",
            "null",
          ],
        },
        "e": {
          "type": "string",
        },
        "f": {
          "default": "hello",
          "type": "string",
        },
        "g": {
          "not": {},
        },
        "h": {
          "anyOf": [
            {
              "type": "string",
            },
            {
              "default": 2,
              "type": "number",
            },
          ],
        },
        "i": {
          "type": "string",
        },
      },
      "required": [
        "a",
        "c",
        "d",
        "e",
        "f",
        "g",
        "h",
      ],
      "type": "object",
    }
  `);
});

test("examples on pipe", () => {
  const schema = z
    .string()
    .meta({ examples: ["test"] })
    .transform(Number)
    // .pipe(z.transform(Number).meta({ examples: [4] }))
    .meta({ examples: [4] });

  const i = z.toJSONSchema(schema, { io: "input", unrepresentable: "any" });
  expect(i).toMatchInlineSnapshot(`
    {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "examples": [
        "test",
      ],
      "type": "string",
    }
  `);
  const o = z.toJSONSchema(schema, { io: "output", unrepresentable: "any" });
  expect(o).toMatchInlineSnapshot(`
    {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "examples": [
        4,
      ],
    }
  `);
});

// test("number checks", () => {
//   expect(z.toJSONSchema(z.number().int())).toMatchInlineSnapshot(`
//     {
//       "maximum": 9007199254740991,
//       "minimum": -9007199254740991,
//       "type": "integer",
//     }
//   `);
//   expect(z.toJSONSchema(z.int())).toMatchInlineSnapshot(`
//     {
//       "maximum": 9007199254740991,
//       "minimum": -9007199254740991,
//       "type": "integer",
//     }
//   `);
//   expect(z.toJSONSchema(z.int().positive())).toMatchInlineSnapshot(`
//     {
//       "exclusiveMinimum": 0,
//       "maximum": 9007199254740991,
//       "minimum": -9007199254740991,
//       "type": "integer",
//     }
//   `);
//   expect(z.toJSONSchema(z.int().nonnegative())).toMatchInlineSnapshot(`
//     {
//       "maximum": 9007199254740991,
//       "minimum": 0,
//       "type": "integer",
//     }
//   `);
//   expect(z.toJSONSchema(z.int().gt(0))).toMatchInlineSnapshot(`
//     {
//       "exclusiveMinimum": 0,
//       "maximum": 9007199254740991,
//       "minimum": -9007199254740991,
//       "type": "integer",
//     }
//   `);
//   expect(z.toJSONSchema(z.int().gte(0))).toMatchInlineSnapshot(`
//     {
//       "maximum": 9007199254740991,
//       "minimum": 0,
//       "type": "integer",
//     }
//   `);

// });

test("use output type for preprocess", () => {
  const a = z.preprocess((val) => String(val), z.string());

  expect(z.toJSONSchema(a, { io: "input" })).toMatchInlineSnapshot(`
    {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "type": "string",
    }
  `);
});

test("object property with preprocess stays required in input JSON schema", () => {
  const schema = z.object({
    noPreprocess: z.string(),
    withPreprocess: z.preprocess((v) => v, z.string()),
    optionalPreprocess: z.preprocess((v) => v, z.string().optional()),
  });

  // A preprocessed property is only optional when its inner schema is — the
  // transform wrapper must not make a required property optional in the input
  // JSON schema (matches runtime: `schema.parse({})` rejects `withPreprocess`).
  expect(z.toJSONSchema(schema, { io: "input" })).toMatchInlineSnapshot(`
    {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "properties": {
        "noPreprocess": {
          "type": "string",
        },
        "optionalPreprocess": {
          "type": "string",
        },
        "withPreprocess": {
          "type": "string",
        },
      },
      "required": [
        "noPreprocess",
        "withPreprocess",
      ],
      "type": "object",
    }
  `);
});

test("input JSON schema resolves requiredness past transform and catch wrappers", () => {
  const required = (schema: z.ZodObject) =>
    (z.toJSONSchema(schema, { io: "input" }) as z.core.JSONSchema.ObjectSchema).required;
  const id = (v: unknown) => v;

  // catch observes an absent key at runtime, but its declared input type stays required (#5003)
  expect(required(z.object({ a: z.string().catch("x") }))).toEqual(["a"]);
  expect(required(z.object({ a: z.string().optional().catch("x") }))).toBeUndefined();
  // nested preprocess and the legacy transform-pipe form both resolve through to the inner schema
  expect(required(z.object({ a: z.preprocess(id, z.preprocess(id, z.string())) }))).toEqual(["a"]);
  expect(required(z.object({ a: z.transform((v: unknown) => String(v)).pipe(z.string()) }))).toEqual(["a"]);
});

test("object required keys preserve shape order and direction", () => {
  const symbol = Symbol("symbol");
  const shape: z.ZodRawShape = {
    10: z.string(),
    2: z.string().optional(),
    plain: z.string(),
    optional: z.string().optional(),
    defaulted: z.string().default("x"),
    caught: z.string().catch("x"),
    [symbol]: z.string(),
  };
  Object.defineProperty(shape, "__proto__", { value: z.string(), enumerable: true });
  Object.defineProperty(shape, "hidden", { value: z.string(), enumerable: false });

  const input = z.toJSONSchema(z.object(shape), { io: "input", unrepresentable: "any" });
  const output = z.toJSONSchema(z.object(shape), { io: "output", unrepresentable: "any" });

  expect(Object.keys(input.properties!)).toEqual(["2", "10", "plain", "optional", "defaulted", "caught", "__proto__"]);
  expect(input.required).toEqual(["10", "plain", "caught", "__proto__"]);
  expect(output.required).toEqual(["10", "plain", "defaulted", "caught", "__proto__"]);
  expect(Object.prototype.hasOwnProperty.call(input.properties!, "__proto__")).toBe(true);
  expect(input.properties).not.toHaveProperty("hidden");
  expect(Object.getOwnPropertySymbols(input.properties!)).toEqual([]);
});

test("strip output-side examples from input JSON schema for codec", () => {
  const codec = z
    .codec(z.string(), z.number(), { decode: (s) => Number(s), encode: (n) => String(n) })
    .meta({ examples: [42] });

  expect(z.toJSONSchema(codec, { io: "input" })).toMatchInlineSnapshot(`
    {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "type": "string",
    }
  `);
  expect(z.toJSONSchema(codec, { io: "output" })).toMatchInlineSnapshot(`
    {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "examples": [
        42,
      ],
      "type": "number",
    }
  `);
});

// test("isTransforming", () => {
//   const tx = z.core.isTransforming;
//   expect(tx(z.string())).toEqual(false);
//   expect(tx(z.string().transform((val) => val))).toEqual(true);
//   expect(tx(z.string().pipe(z.string()))).toEqual(false);
//   expect(
//     tx(
//       z
//         .string()
//         .transform((val) => val)
//         .pipe(z.string())
//     )
//   ).toEqual(true);

//   const a = z.transform((val) => val);
//   expect(tx(z.transform((val) => val))).toEqual(true);
//   expect(tx(a.optional())).toEqual(true);

//   const b = z.string().optional();
//   expect(tx(b)).toEqual(false);

//   const c = z.string().prefault("hello");
//   expect(tx(c)).toEqual(false);

//   const d = z.string().default("hello");
//   expect(tx(d)).toEqual(false);
// });

test("flatten simple intersections", () => {
  const FirstSchema = z.object({
    testNum: z.number(),
  });

  const SecondSchema = z.object({
    testStr: z.string(),
  });

  const ThirdSchema = z.object({
    testBool: z.boolean(),
  });

  const HelloSchema = FirstSchema.and(SecondSchema).and(ThirdSchema).describe("123");

  // Zod 3
  // console.log(JSON.stringify(zodToJsonSchema(HelloSchema), null, 2));

  // Zod 4
  const result = z.toJSONSchema(HelloSchema, { target: "draft-7" });
  expect(result).toMatchInlineSnapshot(`
    {
      "$schema": "http://json-schema.org/draft-07/schema#",
      "additionalProperties": false,
      "description": "123",
      "properties": {
        "testBool": {
          "type": "boolean",
        },
        "testNum": {
          "type": "number",
        },
        "testStr": {
          "type": "string",
        },
      },
      "required": [
        "testNum",
        "testStr",
        "testBool",
      ],
      "type": "object",
    }
  `);
});

test("z.file()", () => {
  const a = z.file();
  expect(z.toJSONSchema(a)).toMatchInlineSnapshot(`
    {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "contentEncoding": "binary",
      "format": "binary",
      "type": "string",
    }
  `);

  const b = z.file().mime("image/png").min(1000).max(10000);
  expect(z.toJSONSchema(b)).toMatchInlineSnapshot(`
    {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "contentEncoding": "binary",
      "contentMediaType": "image/png",
      "format": "binary",
      "maxLength": 10000,
      "minLength": 1000,
      "type": "string",
    }
  `);

  const c = z.file().mime(["image/png", "image/jpg"]).min(1000).max(10000);
  expect(z.toJSONSchema(c)).toMatchInlineSnapshot(`
    {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "anyOf": [
        {
          "contentMediaType": "image/png",
        },
        {
          "contentMediaType": "image/jpg",
        },
      ],
      "contentEncoding": "binary",
      "format": "binary",
      "maxLength": 10000,
      "minLength": 1000,
      "type": "string",
    }
  `);
});

test("custom toJSONSchema", () => {
  const schema = z.instanceof(Date);
  schema._zod.toJSONSchema = () => ({
    type: "string",
    format: "date-time",
  });

  expect(z.toJSONSchema(schema)).toMatchInlineSnapshot(`
    {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "format": "date-time",
      "type": "string",
    }
  `);

  // refined schema with _zod.toJSONSchema override does not crash on unprocessed parent
  const refined = z.string().min(1);
  refined._zod.toJSONSchema = () => ({ type: "string", title: "x" });
  expect(z.toJSONSchema(refined)).toEqual({
    $schema: "https://json-schema.org/draft/2020-12/schema",
    type: "string",
    title: "x",
  });

  // overridden refined child does not inherit sibling parent's $ref and still runs ctx.override
  const reg = z.registry<z.core.GlobalMeta>();
  const base = z.string().register(reg, { id: "BaseStr" });
  const child = base.min(1);
  child._zod.toJSONSchema = () => ({ type: "number", title: "custom" });
  let overrideRan = false;
  const combined = z.toJSONSchema(z.object({ a: base, b: child }), {
    metadata: reg,
    override: ({ zodSchema, jsonSchema }) => {
      if (zodSchema === child) {
        overrideRan = true;
        jsonSchema.description = "touched";
      }
    },
  });
  expect(overrideRan).toBe(true);
  expect((combined.properties as any).a).toEqual({ $ref: "#/$defs/BaseStr" });
  expect((combined.properties as any).b).toEqual({ type: "number", title: "custom", description: "touched" });

  // refinement built on top of an overridden refined parent does not crash
  const overriddenParent = z.string().min(1);
  overriddenParent._zod.toJSONSchema = () => ({ type: "string", title: "p" });
  expect(z.toJSONSchema(overriddenParent.refine((s) => s.length < 5))).toEqual({
    $schema: "https://json-schema.org/draft/2020-12/schema",
    type: "string",
    minLength: 1,
  });
});

test("cycle detection - root", () => {
  const schema = z.object({
    name: z.string(),
    get subcategories() {
      return z.array(schema);
    },
  });

  expect(() => z.toJSONSchema(schema, { cycles: "throw" })).toThrowErrorMatchingInlineSnapshot(`
    [Error: Cycle detected: #/properties/subcategories/items/<root>

    Set the \`cycles\` parameter to \`"ref"\` to resolve cyclical schemas with defs.]
  `);
});

test("cycle detection - mutual recursion", () => {
  const A = z.object({
    name: z.string(),
    get subcategories() {
      return z.array(B);
    },
  });

  const B = z.object({
    name: z.string(),
    get subcategories() {
      return z.array(A);
    },
  });

  expect(() => z.toJSONSchema(A, { cycles: "throw" })).toThrowErrorMatchingInlineSnapshot(`
    [Error: Cycle detected: #/properties/subcategories/items/properties/subcategories/items/<root>

    Set the \`cycles\` parameter to \`"ref"\` to resolve cyclical schemas with defs.]
  `);
});

test("recursive lazy with describe does not stack overflow", () => {
  const NodeSchema: z.ZodType = z.lazy(() =>
    z
      .object({
        value: z.string().describe("node value"),
        children: z.array(NodeSchema.describe("child node")).optional().describe("child list"),
      })
      .describe("tree node")
  );

  const result = z.toJSONSchema(NodeSchema, { cycles: "ref", reused: "ref" });
  expect(result).toBeDefined();
  expect(result.$defs).toBeDefined();
});

test("__proto__ shape key is emitted as an own property", () => {
  const schema = z.object({ ["__proto__"]: z.literal("admin"), role: z.string() });
  const result = z.toJSONSchema(schema, { io: "input" });

  expect(result.required).toEqual(["__proto__", "role"]);
  // every required key needs a matching entry in properties
  for (const key of result.required!) {
    expect(Object.prototype.hasOwnProperty.call(result.properties, key)).toBe(true);
  }
  expect(JSON.parse(JSON.stringify(result)).properties.__proto__).toEqual({ type: "string", const: "admin" });
});

test("__proto__ registry id is emitted as an own entry", () => {
  const myRegistry = z.registry<{ id: string }>();
  myRegistry.add(z.object({ a: z.string() }), { id: "__proto__" });
  myRegistry.add(z.object({ b: z.string() }), { id: "normal" });

  expect(Object.keys(z.toJSONSchema(myRegistry).schemas)).toEqual(["__proto__", "normal"]);
});

test("__proto__ def id emits a resolvable $ref", () => {
  const myRegistry = z.registry<{ id: string }>();
  const Inner = z.object({ x: z.string() });
  myRegistry.add(Inner, { id: "__proto__" });

  const json = JSON.parse(JSON.stringify(z.toJSONSchema(z.object({ a: Inner, b: Inner }), { metadata: myRegistry })));
  expect(json.properties.a.$ref).toBe("#/$defs/__proto__");
  expect(json.$defs.__proto__).toBeDefined();
});

test("__proto__ patternProperties key is emitted as an own property", () => {
  const result = z.toJSONSchema(z.looseRecord(z.string().regex(/__proto__/), z.string()));

  expect(Object.getPrototypeOf(result.patternProperties)).toBe(Object.prototype);
  expect(Object.prototype.hasOwnProperty.call(result.patternProperties, "__proto__")).toBe(true);
  expect(result.patternProperties?.__proto__).toEqual({ type: "string" });
});

test("__proto__ metadata survives direct and wrapper metadata merges", () => {
  for (const schema of [z.string(), z.readonly(z.string())]) {
    const registry = z.registry<Record<string, unknown>>();
    registry.add(schema, Object.fromEntries([["__proto__", { marker: true }]]));

    const result: any = z.toJSONSchema(schema, { metadata: registry });
    expect(Object.getPrototypeOf(result)).toBe(Object.prototype);
    expect(Object.prototype.hasOwnProperty.call(result, "__proto__")).toBe(true);
    expect(result.__proto__).toEqual({ marker: true });
    expect(JSON.parse(JSON.stringify(result)).__proto__).toEqual({ marker: true });
  }
});

test("partialRecord does not require finite keys", () => {
  const result = z.toJSONSchema(z.partialRecord(z.enum(["__proto__", "b"]), z.string()));

  expect(result.required).toBeUndefined();
  expect(result.propertyNames).toEqual({ type: "string", enum: ["__proto__", "b"] });
  expect(result.additionalProperties).toEqual({ type: "string" });
});

describe("unrepresentable callback", () => {
  test("is consulted for every unrepresentable type", () => {
    const seen: string[] = [];
    const collect: z.core.UnrepresentableHandler<z.core.$ZodTypes> = ({ zodSchema }) => {
      seen.push(zodSchema._zod.def.type);
      return "any";
    };

    const schemas = [
      z.bigint(),
      z.symbol(),
      z.undefined(),
      z.void(),
      z.date(),
      z.nan(),
      z.custom<string>(),
      z.map(z.string(), z.string()),
      z.set(z.string()),
      z.transform((x: unknown) => x),
      z.literal([undefined]),
      z.literal([1n]),
      z.string().catch(() => {
        throw new Error("dynamic");
      }),
      // z.function() is not a ZodType, but its processor is reachable through the same path
      z.function() as unknown as z.ZodType,
    ];
    for (const schema of schemas) z.toJSONSchema(schema, { unrepresentable: collect });

    expect(seen).toEqual([
      "bigint",
      "symbol",
      "undefined",
      "void",
      "date",
      "nan",
      "custom",
      "map",
      "set",
      "transform",
      "literal",
      "literal",
      "catch",
      "function",
    ]);
  });

  test("returned JSON Schema replaces the unrepresentable node", () => {
    // the motivating case: represent dates, keep throwing for everything else
    const params: z.core.ToJSONSchemaParams = {
      unrepresentable: ({ zodSchema }) =>
        zodSchema._zod.def.type === "date" ? { type: "string", format: "date-time" } : "throw",
    };
    expect(z.toJSONSchema(z.object({ when: z.date() }), params)).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "additionalProperties": false,
        "properties": {
          "when": {
            "format": "date-time",
            "type": "string",
          },
        },
        "required": [
          "when",
        ],
        "type": "object",
      }
    `);
    expect(() => z.toJSONSchema(z.object({ id: z.bigint() }), params)).toThrow(
      "BigInt cannot be represented in JSON Schema"
    );
  });

  test("`throw` and `undefined` returns produce the default error", () => {
    expect(() => z.toJSONSchema(z.date(), { unrepresentable: () => "throw" })).toThrow(
      "Date cannot be represented in JSON Schema"
    );
    expect(() => z.toJSONSchema(z.date(), { unrepresentable: () => undefined })).toThrow(
      "Date cannot be represented in JSON Schema"
    );
  });

  test("`any` return matches the string option", () => {
    expect(z.toJSONSchema(z.date(), { unrepresentable: () => "any" })).toEqual(
      z.toJSONSchema(z.date(), { unrepresentable: "any" })
    );
  });

  test("`message` distinguishes sites that share a schema", () => {
    const seen: string[] = [];
    expect(
      z.toJSONSchema(z.literal([undefined, 1n, "a"]), {
        unrepresentable: ({ zodSchema, message }) => {
          seen.push(`${zodSchema._zod.def.type}: ${message}`);
          return "any";
        },
      })
    ).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "enum": [
          1,
          "a",
        ],
      }
    `);
    // same `zodSchema`, different message -- the only way to tell the two literal sites apart
    expect(seen).toEqual([
      "literal: Literal `undefined` cannot be represented in JSON Schema",
      "literal: BigInt literals cannot be represented in JSON Schema",
    ]);
  });

  test("errors thrown by the callback propagate", () => {
    expect(() =>
      z.toJSONSchema(z.object({ when: z.date() }), {
        unrepresentable: ({ zodSchema, path }) => {
          throw new Error(`${zodSchema._zod.def.type} at /${path.join("/")}`);
        },
      })
    ).toThrow("date at /properties/when");
  });

  test("runs before `override`", () => {
    const order: string[] = [];
    expect(
      z.toJSONSchema(z.date(), {
        unrepresentable: () => {
          order.push("unrepresentable");
          return { type: "string" };
        },
        override: (ctx) => {
          order.push("override");
          if (ctx.jsonSchema.type === "string") ctx.jsonSchema.format = "date-time";
        },
      })
    ).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "format": "date-time",
        "type": "string",
      }
    `);
    expect(order).toEqual(["unrepresentable", "override"]);
  });

  test("a returned schema replaces the whole literal", () => {
    expect(
      z.toJSONSchema(z.literal(["a", 1n]), {
        unrepresentable: () => ({ type: "string", pattern: "^\\d+$" }),
      })
    ).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "pattern": "^\\d+$",
        "type": "string",
      }
    `);

    // "any" keeps the existing per-value behavior: undefined dropped, bigint coerced
    expect(z.toJSONSchema(z.literal(["a", 1n, undefined]), { unrepresentable: () => "any" })).toEqual(
      z.toJSONSchema(z.literal(["a", 1n, undefined]), { unrepresentable: "any" })
    );
  });

  const dateToString: z.core.ToJSONSchemaParams["unrepresentable"] = ({ zodSchema }) =>
    zodSchema._zod.def.type === "date" ? { type: "string", format: "date-time" } : "throw";

  test("emits a valid OpenAPI 3.0 schema", async () => {
    const jsonSchema = z.toJSONSchema(z.object({ start: z.date() }), {
      target: "openapi-3.0",
      unrepresentable: dateToString,
    });
    expect(jsonSchema).toMatchInlineSnapshot(`
      {
        "additionalProperties": false,
        "properties": {
          "start": {
            "format": "date-time",
            "type": "string",
          },
        },
        "required": [
          "start",
        ],
        "type": "object",
      }
    `);
    await expect(validateOpenAPI30Schema(jsonSchema)).resolves.toBe(true);
  });

  test("the returned schema survives extraction into $defs", () => {
    const When = z.date().meta({ id: "When" });
    expect(
      z.toJSONSchema(z.object({ start: When, end: When }), { unrepresentable: dateToString })
    ).toMatchInlineSnapshot(`
      {
        "$defs": {
          "When": {
            "format": "date-time",
            "type": "string",
          },
        },
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "additionalProperties": false,
        "properties": {
          "end": {
            "$ref": "#/$defs/When",
          },
          "start": {
            "$ref": "#/$defs/When",
          },
        },
        "required": [
          "start",
          "end",
        ],
        "type": "object",
      }
    `);
  });

  test("applies to dynamic catch values", () => {
    const schema = z.string().catch(() => {
      throw new Error("dynamic");
    });
    expect(
      z.toJSONSchema(schema, {
        unrepresentable: () => ({ default: "fallback" }),
      })
    ).toMatchInlineSnapshot(`
      {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "default": "fallback",
        "type": "string",
      }
    `);
  });
});

describe("intersection folding", () => {
  const TARGETS = ["draft-2020-12", "draft-07", "draft-04", "openapi-3.0"] as const;
  const body = (schema: z.ZodType, params?: Parameters<typeof z.toJSONSchema>[1]) => {
    const { $schema, ...rest } = z.toJSONSchema(schema, params) as Record<string, unknown>;
    return rest;
  };

  test("two objects become one object", () => {
    expect(body(z.object({ name: z.string() }).and(z.object({ age: z.number() })))).toMatchInlineSnapshot(`
      {
        "additionalProperties": false,
        "properties": {
          "age": {
            "type": "number",
          },
          "name": {
            "type": "string",
          },
        },
        "required": [
          "name",
          "age",
        ],
        "type": "object",
      }
    `);
  });

  test("the folded shape is identical on every target", () => {
    const schema = z.object({ name: z.string() }).and(z.object({ age: z.number() }));
    const bodies = TARGETS.map((target) => body(schema, { target }));
    for (const emitted of bodies) expect(emitted).toEqual(bodies[0]);
  });

  test("closed only when every member is closed", () => {
    expect(body(z.strictObject({ a: z.string() }).and(z.strictObject({ b: z.number() })))).toMatchObject({
      additionalProperties: false,
    });
    // A loose member keeps the intersection open, which is what the parser does: it merges both results, so the loose side's extra keys survive.
    expect(body(z.looseObject({ a: z.string() }).and(z.object({ b: z.number() })))).not.toHaveProperty(
      "additionalProperties"
    );
  });

  test("chained and nested intersections fold flat", () => {
    const chained = z
      .object({ a: z.string() })
      .and(z.object({ b: z.string() }))
      .and(z.object({ c: z.string() }));
    expect(body(chained)).toMatchObject({ properties: { a: {}, b: {}, c: {} }, required: ["a", "b", "c"] });
    const nested = z.object({ a: z.string() }).and(z.object({ b: z.string() }).and(z.object({ c: z.string() })));
    expect(body(nested)).toEqual(body(chained));
  });

  test("required is the union, and an optional key stays optional", () => {
    expect(body(z.object({ a: z.string().optional() }).and(z.object({ b: z.string() })))).toMatchObject({
      properties: { a: { type: "string" }, b: { type: "string" } },
      required: ["b"],
    });
  });

  test("a key both members declare has to satisfy both", () => {
    // identical declarations collapse
    expect(body(z.object({ k: z.string() }).and(z.object({ k: z.string() })))).toMatchObject({
      properties: { k: { type: "string" } },
    });
    // object declarations fold, matching the parser's deep merge
    expect(
      body(z.object({ k: z.object({ a: z.string() }) }).and(z.object({ k: z.object({ b: z.string() }) })))
    ).toMatchObject({
      properties: { k: { type: "object", properties: { a: {}, b: {} }, required: ["a", "b"] } },
    });
    // anything else stays an intersection one level down
    expect(body(z.object({ k: z.string() }).and(z.object({ k: z.number() })))).toMatchObject({
      properties: { k: { allOf: [{ type: "string" }, { type: "number" }] } },
    });
  });

  test("an intersection distributes over a union", () => {
    const schema = z
      .object({ name: z.string() })
      .and(
        z.discriminatedUnion("type", [
          z.object({ type: z.literal("a"), value: z.string() }),
          z.object({ type: z.literal("b"), count: z.number() }),
        ])
      );
    expect(body(schema)).toMatchObject({
      oneOf: [
        { type: "object", properties: { name: {}, type: {}, value: {} }, additionalProperties: false },
        { type: "object", properties: { name: {}, type: {}, count: {} }, additionalProperties: false },
      ],
    });
    const inclusive = z
      .object({ name: z.string() })
      .and(z.union([z.object({ v: z.string() }), z.object({ c: z.number() })]));
    expect(body(inclusive)).toMatchObject({
      anyOf: [{ properties: { name: {}, v: {} } }, { properties: { name: {}, c: {} } }],
    });
  });

  test("input conversion has nothing to close", () => {
    expect(body(z.object({ a: z.string() }).and(z.object({ b: z.string() })), { io: "input" })).toEqual({
      type: "object",
      properties: { a: { type: "string" }, b: { type: "string" } },
      required: ["a", "b"],
    });
  });

  test("folds through a property and through z.lazy", () => {
    expect(body(z.object({ inner: z.object({ a: z.string() }).and(z.object({ b: z.string() })) }))).toMatchObject({
      properties: { inner: { type: "object", properties: { a: {}, b: {} } } },
    });
    const self: z.ZodType = z.lazy(() => z.object({ a: z.string() }).and(z.object({ next: z.optional(self) })));
    expect(body(self)).toMatchObject({ type: "object", properties: { a: {}, next: { $ref: "#" } } });
  });

  test("metadata on the intersection itself survives", () => {
    expect(
      body(
        z
          .object({ a: z.string() })
          .and(z.object({ b: z.string() }))
          .meta({ title: "T" })
      )
    ).toMatchObject({
      title: "T",
      type: "object",
      properties: { a: {}, b: {} },
    });
  });

  test("a catchall constrains the sibling's keys too", () => {
    // The catchall member does not declare `b`, so its `additionalProperties` is what it demands of `b`. Folding `b` into `properties` has to carry that demand across, or the key would escape it.
    const schema = z
      .object({ a: z.string() })
      .catchall(z.number())
      .and(z.object({ b: z.string() }));
    expect(body(schema)).toEqual({
      type: "object",
      properties: { a: { type: "string" }, b: { allOf: [{ type: "number" }, { type: "string" }] } },
      required: ["a", "b"],
      additionalProperties: { type: "number" },
    });
  });

  test("two catchalls both constrain the keys neither declares", () => {
    const schema = z
      .object({})
      .catchall(z.number())
      .and(z.object({}).catchall(z.number().min(0)));
    expect(body(schema)).toEqual({
      type: "object",
      properties: {},
      additionalProperties: { allOf: [{ type: "number" }, { type: "number", minimum: 0 }] },
    });
    expect(schema.safeParse({ zz: 5 }).success).toBe(true);
    expect(schema.safeParse({ zz: -1 }).success).toBe(false);
  });

  test("the emitted openness agrees with the parser for every pair of object modes", () => {
    const modes = {
      strip: (shape: z.ZodRawShape) => z.object(shape),
      strict: (shape: z.ZodRawShape) => z.strictObject(shape),
      loose: (shape: z.ZodRawShape) => z.looseObject(shape),
      catchall: (shape: z.ZodRawShape) => z.object(shape).catchall(z.number()),
    };
    const grid: Record<string, unknown> = {};
    for (const [leftName, left] of Object.entries(modes)) {
      for (const [rightName, right] of Object.entries(modes)) {
        const schema = left({ a: z.string() }).and(right({ b: z.number() }));
        const emitted = body(schema) as { additionalProperties?: unknown };
        grid[`${leftName} & ${rightName}`] = emitted.additionalProperties ?? "open";

        // Whatever the emitted keyword says, it has to agree with what the parser does with a key neither member declares.
        const parsed = schema.safeParse({ a: "s", b: 1, zz: 7 });
        const keepsUnknown = parsed.success && Object.prototype.hasOwnProperty.call(parsed.data, "zz");
        if (keepsUnknown) expect(emitted.additionalProperties).not.toBe(false);
      }
    }
    expect(grid).toMatchInlineSnapshot(`
      {
        "catchall & catchall": {
          "type": "number",
        },
        "catchall & loose": {
          "type": "number",
        },
        "catchall & strict": {
          "type": "number",
        },
        "catchall & strip": {
          "type": "number",
        },
        "loose & catchall": {
          "type": "number",
        },
        "loose & loose": "open",
        "loose & strict": "open",
        "loose & strip": "open",
        "strict & catchall": {
          "type": "number",
        },
        "strict & loose": "open",
        "strict & strict": false,
        "strict & strip": false,
        "strip & catchall": {
          "type": "number",
        },
        "strip & loose": "open",
        "strip & strict": false,
        "strip & strip": false,
      }
    `);
  });

  test("a __proto__ key stays an own property", () => {
    const folded = body(z.object({ ["__proto__"]: z.string() }).and(z.object({ b: z.number() }))) as any;
    expect(Object.prototype.hasOwnProperty.call(folded.properties, "__proto__")).toBe(true);
    expect(folded.required).toEqual(["__proto__", "b"]);
  });

  test("prototype-named keys do not read Object.prototype during folding", () => {
    const own = (obj: object, key: string) => Object.getOwnPropertyDescriptor(obj, key)?.value;
    const plain = body(
      z
        .object({ toString: z.string(), constructor: z.number(), ["__proto__"]: z.boolean() })
        .and(z.object({ a: z.number() }))
    ) as any;
    expect(plain.properties.toString).toEqual({ type: "string" });
    expect(plain.properties.constructor).toEqual({ type: "number" });
    expect(own(plain.properties, "__proto__")).toEqual({ type: "boolean" });

    // sibling catchall must still constrain prototype-named keys it does not declare itself
    const withCatchall = body(
      z
        .object({ toString: z.string(), ["__proto__"]: z.string() })
        .and(z.object({ a: z.number() }).catchall(z.string().min(3)))
    ) as any;
    expect(withCatchall.properties.toString).toEqual({ allOf: [{ type: "string" }, { type: "string", minLength: 3 }] });
    expect(own(withCatchall.properties, "__proto__")).toEqual({
      allOf: [{ type: "string" }, { type: "string", minLength: 3 }],
    });

    // both sides declaring the same prototype-named key intersects both own schemas
    const bothDeclared = body(
      z.object({ ["__proto__"]: z.string().min(1) }).and(z.object({ ["__proto__"]: z.string().max(5) }))
    ) as any;
    expect(own(bothDeclared.properties, "__proto__")).toEqual({
      allOf: [
        { type: "string", minLength: 1 },
        { type: "string", maxLength: 5 },
      ],
    });

    // distribution over a union preserves clean prototype-named properties on every branch
    const overUnion = body(
      z.object({ constructor: z.number() }).and(z.union([z.object({ a: z.string() }), z.object({ b: z.boolean() })]))
    ) as any;
    expect(overUnion.anyOf[0].properties.constructor).toEqual({ type: "number" });
    expect(overUnion.anyOf[1].properties.constructor).toEqual({ type: "number" });
  });
});

describe("intersection folding declines", () => {
  // Every case here keeps the `allOf` it produces today. The fold only understands the four object keywords, so a member carrying anything else is left alone rather than having a constraint dropped or an annotation re-scoped.
  const allOf = (schema: z.ZodType, params?: Parameters<typeof z.toJSONSchema>[1]) =>
    (z.toJSONSchema(schema, params) as any).allOf;

  test("a member that is a reference keeps its reference", () => {
    const named = z.object({ a: z.string() }).meta({ id: "Named" });
    expect(allOf(named.and(z.object({ b: z.string() })))[0]).toEqual({ $ref: "#/$defs/Named" });

    const shared = z.object({ c: z.string() });
    const reused = z.toJSONSchema(z.object({ x: shared.and(z.object({ d: z.string() })), y: shared }), {
      reused: "ref",
    }) as any;
    expect(reused.properties.x.allOf[0]).toEqual({ $ref: "#/$defs/__schema0" });

    const cyclic: any = z.object({
      get next() {
        return z.optional(cyclic);
      },
      n: z.string(),
    });
    expect(allOf(cyclic.and(z.object({ m: z.string() })))[0].$ref).toBe("#/$defs/__schema0");
  });

  test("an annotated member keeps its place", () => {
    expect(
      allOf(
        z
          .object({ a: z.string() })
          .describe("A")
          .and(z.object({ b: z.string() }))
      )[0]
    ).toMatchObject({
      description: "A",
    });
  });

  test("members that are not plain objects are left alone", () => {
    expect(allOf(z.intersection(z.string().min(2), z.string().max(5)))).toHaveLength(2);
    expect(allOf(z.object({ a: z.string() }).and(z.nullable(z.object({ b: z.string() }))))).toHaveLength(2);
    expect(
      allOf(z.object({ label: z.string() }).and(z.looseRecord(z.string().regex(/^label:[a-z]{2}$/), z.string())))
    ).toHaveLength(2);
  });

  test("a shared member is never rewritten for its other uses", () => {
    const shared = z.object({ c: z.string() });
    const result = z.toJSONSchema(z.object({ x: shared.and(z.object({ d: z.string() })), y: shared })) as any;
    expect(result.properties.x).toMatchObject({ properties: { c: {}, d: {} }, additionalProperties: false });
    // `y` is the same Zod schema, emitted separately, and keeps the closedness it had on its own.
    expect(result.properties.y).toEqual({
      type: "object",
      properties: { c: { type: "string" } },
      required: ["c"],
      additionalProperties: false,
    });
  });

  test("registry conversion keeps its cross-references", () => {
    const registry = z.registry<{ id: string }>();
    const left = z.object({ p: z.string() });
    const right = z.object({ q: z.string() });
    registry.add(left, { id: "P" });
    registry.add(right, { id: "Q" });
    registry.add(left.and(right), { id: "PQ" });
    expect((z.toJSONSchema(registry) as any).schemas.PQ.allOf).toEqual([{ $ref: "P" }, { $ref: "Q" }]);
  });

  test("override still runs, and sees the intersection before it folds", () => {
    const schema = z.object({ a: z.string() }).and(z.object({ b: z.string() }));
    const result = z.toJSONSchema(schema, {
      override(ctx) {
        if ((ctx.jsonSchema as any).allOf) (ctx.jsonSchema as any).title = "intersection";
      },
    }) as any;
    expect(result).toMatchObject({ title: "intersection", type: "object", properties: { a: {}, b: {} } });
  });

  test("an override that writes object keywords wins over the fold", () => {
    // The override runs first, so anything it puts on the intersection is deliberate. Folding would overwrite it silently, so the fold stands down instead.
    const result = z.toJSONSchema(z.object({ a: z.string() }).and(z.object({ b: z.string() })), {
      override(ctx) {
        if ((ctx.jsonSchema as any).allOf) (ctx.jsonSchema as any).additionalProperties = true;
      },
    }) as any;
    expect(result.additionalProperties).toBe(true);
    expect(result.allOf).toHaveLength(2);
  });

  test("more than one union member is left alone rather than multiplied out", () => {
    // The second union lands among the members the first is distributed across, and a union is not an object, so every branch fails to fold and the whole intersection stands down.
    const schema = z
      .object({ a: z.string() })
      .and(z.union([z.object({ v: z.string() }), z.object({ w: z.string() })]))
      .and(z.union([z.object({ x: z.string() }), z.object({ y: z.string() })]));
    expect(allOf(schema)).toHaveLength(3);
  });

  test("null member injected into allOf declines cleanly", () => {
    const schema = z.object({ a: z.string() }).and(z.object({ b: z.string() }));
    const result = z.toJSONSchema(schema, {
      override(ctx) {
        if (Array.isArray((ctx.jsonSchema as any).allOf)) (ctx.jsonSchema as any).allOf.push(null);
      },
    }) as any;
    expect(result.allOf).toHaveLength(3);
    expect(result.allOf[2]).toBeNull();
  });

  test("unfolded allOf opens closed members and closes with unevaluatedProperties (#6777)", async () => {
    const A = z.object({ a: z.string() });
    const B = z.object({ b: z.string() });

    // inline titled member: draft-2020-12 and draft-2019-09 close at the allOf; older drafts stay open
    const titled = z.intersection(A.meta({ title: "A" }), B);
    const titled2020 = z.toJSONSchema(titled) as any;
    expect(titled2020).toEqual({
      $schema: "https://json-schema.org/draft/2020-12/schema",
      allOf: [
        { type: "object", properties: { a: { type: "string" } }, required: ["a"], title: "A" },
        { type: "object", properties: { b: { type: "string" } }, required: ["b"] },
      ],
      unevaluatedProperties: false,
    });
    expect((z.toJSONSchema(titled, { target: "draft-2019-09" }) as any).unevaluatedProperties).toBe(false);
    for (const target of ["draft-07", "draft-04", "openapi-3.0"] as const) {
      const legacy = z.toJSONSchema(titled, { target }) as any;
      if (target === "openapi-3.0") await validateOpenAPI30Schema(legacy);
      expect(legacy.unevaluatedProperties).toBeUndefined();
      expect(legacy.allOf[0].additionalProperties).toBeUndefined();
      expect(legacy.allOf[1].additionalProperties).toBeUndefined();
    }

    // referenced member ($defs): opens def, preserves $ref, closes allOf; standalone uses stay closed
    const named = z.object({ a: z.string() }).meta({ id: "NamedOpen" });
    const withRef = z.toJSONSchema(named.and(B)) as any;
    expect(withRef.allOf[0]).toEqual({ $ref: "#/$defs/NamedOpen" });
    expect(withRef.allOf[1].additionalProperties).toBeUndefined();
    expect(withRef.$defs.NamedOpen.additionalProperties).toBeUndefined();
    expect(withRef.unevaluatedProperties).toBe(false);

    // shared inline and shared $ref keep standalone closedness untouched
    const sharedDesc = z.object({ c: z.string() }).describe("S");
    const inlineShared = z.toJSONSchema(z.object({ x: sharedDesc.and(B), y: sharedDesc })) as any;
    expect(inlineShared.properties.x.allOf[0].additionalProperties).toBeUndefined();
    expect(inlineShared.properties.x.unevaluatedProperties).toBe(false);
    expect(inlineShared.properties.y.additionalProperties).toBe(false);

    const sharedRef = z.object({ c: z.string() }).meta({ id: "SharedRef" });
    const refShared = z.toJSONSchema(
      z.object({ x: sharedRef.and(B), y: sharedRef.and(z.object({ d: z.number() })), z: sharedRef })
    ) as any;
    expect(refShared.$defs.SharedRef.additionalProperties).toBeUndefined();
    expect(refShared.properties.x).toMatchObject({
      allOf: [{ $ref: "#/$defs/SharedRef" }, { properties: { b: {} } }],
      unevaluatedProperties: false,
    });
    expect(refShared.properties.y).toMatchObject({
      allOf: [{ $ref: "#/$defs/SharedRef" }, { properties: { d: {} } }],
      unevaluatedProperties: false,
    });
    expect(refShared.properties.z).toEqual({ $ref: "#/$defs/SharedRef", unevaluatedProperties: false });

    // cyclic $ref keeps self-reference closed inside the def while opening the def for the intersection
    const cyclic: any = z.object({
      get next() {
        return z.optional(cyclic);
      },
      n: z.string(),
    });
    const cycJson = z.toJSONSchema(cyclic.and(z.object({ m: z.string() }))) as any;
    expect(cycJson.unevaluatedProperties).toBe(false);
    expect(cycJson.allOf[0]).toEqual({ $ref: "#/$defs/__schema0" });
    expect(cycJson.$defs.__schema0.additionalProperties).toBeUndefined();
    expect(cycJson.$defs.__schema0.properties.next).toEqual({
      $ref: "#/$defs/__schema0",
      unevaluatedProperties: false,
    });

    // open or catchall sibling keeps the intersection open (no unevaluatedProperties)
    const withLoose = z.toJSONSchema(A.meta({ title: "A" }).and(z.looseObject({ b: z.string() }))) as any;
    expect(withLoose.allOf[0].additionalProperties).toBeUndefined();
    expect(withLoose.unevaluatedProperties).toBeUndefined();

    const withCatchall = z.toJSONSchema(A.meta({ title: "A" }).and(B.catchall(z.number()))) as any;
    expect(withCatchall.allOf[0].additionalProperties).toBeUndefined();
    expect(withCatchall.allOf[1].additionalProperties).toEqual({ type: "number" });
    expect(withCatchall.unevaluatedProperties).toBeUndefined();

    // nested annotated intersection moves unevaluatedProperties to the outer allOf
    const nested = z.toJSONSchema(titled.meta({ title: "AB" }).and(z.object({ c: z.string() }))) as any;
    expect(nested.unevaluatedProperties).toBe(false);
    expect(nested.allOf[0].unevaluatedProperties).toBeUndefined();
    expect(nested.allOf[1].additionalProperties).toBeUndefined();

    // union and nullable members open their closed object branches
    const withUnion = z.toJSONSchema(
      A.meta({ title: "A" }).and(
        z.discriminatedUnion("k", [
          z.object({ k: z.literal("x"), x: z.string() }),
          z.object({ k: z.literal("y"), y: z.number() }),
        ])
      )
    ) as any;
    expect(withUnion.unevaluatedProperties).toBe(false);
    expect(withUnion.allOf[0].additionalProperties).toBeUndefined();
    expect(withUnion.allOf[1].oneOf[0].additionalProperties).toBeUndefined();
    expect(withUnion.allOf[1].oneOf[1].additionalProperties).toBeUndefined();

    const withNullable = z.toJSONSchema(A.and(z.nullable(B))) as any;
    expect(withNullable.unevaluatedProperties).toBe(false);
    expect(withNullable.allOf[0].additionalProperties).toBeUndefined();
    expect(withNullable.allOf[1].anyOf[0].additionalProperties).toBeUndefined();

    // wrapper sharing the intersection allOf array inherits the opened form and unevaluatedProperties
    const wrapped = z.toJSONSchema(z.object({ v: titled.optional() })) as any;
    expect(wrapped.properties.v.unevaluatedProperties).toBe(false);
    expect(wrapped.properties.v.allOf[0].additionalProperties).toBeUndefined();

    // io: "input" closes only when members themselves are closed (strictObject), not regular objects
    expect((z.toJSONSchema(titled, { io: "input" }) as any).unevaluatedProperties).toBeUndefined();
    const strictTitled = z.toJSONSchema(
      z
        .strictObject({ a: z.string() })
        .meta({ title: "A" })
        .and(z.strictObject({ b: z.string() })),
      { io: "input" }
    ) as any;
    expect(strictTitled.unevaluatedProperties).toBe(false);
    expect(strictTitled.allOf[0].additionalProperties).toBeUndefined();
    expect(strictTitled.allOf[1].additionalProperties).toBeUndefined();

    // folded outer intersection opens synthesized nested property and catchall allOfs
    const innerTitled = z.object({ x: z.string() }).meta({ title: "InnerA" });
    const innerRef = z.object({ x: z.string() }).meta({ id: "InnerRef" });
    const foldedNestedTitled = z.toJSONSchema(
      z.object({ nested: innerTitled }).and(z.object({ nested: z.object({ y: z.string() }) }))
    ) as any;
    expect(foldedNestedTitled.properties.nested.unevaluatedProperties).toBe(false);
    expect(foldedNestedTitled.properties.nested.allOf[0].additionalProperties).toBeUndefined();
    expect(foldedNestedTitled.properties.nested.allOf[1].additionalProperties).toBeUndefined();

    const foldedNestedRef = z.toJSONSchema(
      z.object({ nested: innerRef }).and(z.object({ nested: z.object({ y: z.string() }) }))
    ) as any;
    expect(foldedNestedRef.properties.nested.unevaluatedProperties).toBe(false);
    expect(foldedNestedRef.$defs.InnerRef.additionalProperties).toBeUndefined();
    expect(foldedNestedRef.properties.nested.allOf[1].additionalProperties).toBeUndefined();

    const foldedCatchall = z.toJSONSchema(
      z
        .object({ a: z.string() })
        .catchall(innerTitled)
        .and(z.object({ b: z.string() }).catchall(z.object({ y: z.string() })))
    ) as any;
    expect(foldedCatchall.additionalProperties.unevaluatedProperties).toBe(false);
    expect(foldedCatchall.additionalProperties.allOf[0].additionalProperties).toBeUndefined();
    expect(foldedCatchall.additionalProperties.allOf[1].additionalProperties).toBeUndefined();

    // external registry top-level documents keep their own closedness
    const extReg = z.registry<{ id: string }>();
    const extA = z.strictObject({ a: z.string() });
    extReg.add(extA, { id: "SA" });
    extReg.add(extA.and(z.strictObject({ b: z.string() })), { id: "SAB" });
    const extOut = z.toJSONSchema(extReg, { io: "input", uri: (id) => `https://ex.com/${id}.json` }) as any;
    expect(extOut.schemas.SA.additionalProperties).toBe(false);

    // id-less cyclic root promotes to $defs on draft-2020-12 so root stays closed while child intersection is satisfiable
    const strictRoot: any = z.strictObject({
      a: z.string(),
      get child() {
        return strictRoot.and(z.strictObject({ b: z.string() }));
      },
    });
    const rootOut = z.toJSONSchema(strictRoot, { io: "input" }) as any;
    expect(rootOut.$ref).toBe("#/$defs/__schema0");
    expect(rootOut.unevaluatedProperties).toBe(false);
    expect(rootOut.$defs.__schema0.additionalProperties).toBeUndefined();
    expect(rootOut.$defs.__schema0.properties.child.allOf[0]).toEqual({ $ref: "#/$defs/__schema0" });
    expect(rootOut.$defs.__schema0.properties.child.unevaluatedProperties).toBe(false);

    // standalone mixed-union $ref keeps closedness on its closed branch without leaking internal id
    const strictMember = z.strictObject({ a: z.string() }).meta({ id: "StrictMember" });
    const mixedUnion = z.union([strictMember, z.looseObject({ c: z.string() })]).meta({ id: "MixedUnion" });
    const mixedOut = z.toJSONSchema(z.object({ x: mixedUnion.and(z.strictObject({ b: z.string() })), y: mixedUnion }), {
      io: "input",
    }) as any;
    expect(mixedOut.properties.y).toEqual({ $ref: "#/$defs/MixedUnion" });
    expect(mixedOut.$defs.MixedUnion.anyOf[0]).toEqual({ $ref: "#/$defs/StrictMember", unevaluatedProperties: false });
    const mixedOpenRef = mixedOut.properties.x.allOf[0].$ref as string;
    expect(mixedOpenRef).toMatch(/^#\/\$defs\/__schema\d+$/);
    const mixedOpenDef = mixedOut.$defs[mixedOpenRef.slice("#/$defs/".length)];
    expect(mixedOpenDef.id).toBeUndefined();
    expect(mixedOpenDef.anyOf[0]).toEqual({ $ref: "#/$defs/StrictMember" });
    expect(mixedOut.properties.x.allOf[1].additionalProperties).toBeUndefined();

    // cyclic partially-closed unions (named, id-less root, mutual cycle, direct union cycle) never create circular JSON graphs
    const mixedCyclicOut: any = z
      .union([
        z.object({
          a: z.string(),
          get child() {
            return z.optional(mixedCyclicOut.and(z.object({ b: z.string() })));
          },
        }),
        z.looseObject({ c: z.string() }),
      ])
      .meta({ id: "MixedCyclicOut" });
    const cycMixedJson = z.toJSONSchema(mixedCyclicOut) as any;
    expect(cycMixedJson.$defs.MixedCyclicOut.anyOf[0].additionalProperties).toBe(false);
    const cycMixedOpenRef = cycMixedJson.$defs.MixedCyclicOut.anyOf[0].properties.child.allOf[0].$ref as string;
    expect(cycMixedJson.$defs[cycMixedOpenRef.slice("#/$defs/".length)].anyOf[0].additionalProperties).toBeUndefined();

    const mixedCyclicRoot: any = z.union([
      z.strictObject({
        a: z.string(),
        get child() {
          return z.optional(mixedCyclicRoot.and(z.strictObject({ b: z.string() })));
        },
      }),
      z.looseObject({ c: z.string() }),
    ]);
    const cycRootJson = z.toJSONSchema(mixedCyclicRoot, { io: "input" }) as any;
    expect(cycRootJson.anyOf[0].additionalProperties).toBe(false);
    expect(cycRootJson.anyOf[0].properties.child.allOf[0].$ref).toMatch(/^#\/\$defs\/__schema\d+$/);

    const mutualObjB: any = z.object({
      b: z.string(),
      get ac() {
        return z.optional(mutualMixedA.and(z.object({ c: z.string() })));
      },
    });
    const mutualMixedA: any = z
      .union([
        z.object({
          a: z.string(),
          get b() {
            return z.optional(mutualObjB);
          },
        }),
        z.looseObject({ z: z.string() }),
      ])
      .meta({ id: "MutualMixedA" });
    expect(() => z.toJSONSchema(mutualMixedA)).not.toThrow();

    const directMixed: any = z
      .union([z.lazy(() => directMixed), z.strictObject({ a: z.string() }), z.looseObject({ c: z.string() })])
      .meta({ id: "DirectMixed" });
    const directMixedJson = z.toJSONSchema(directMixed.and(z.strictObject({ b: z.string() })), { io: "input" }) as any;
    const dmRef = directMixedJson.allOf[0].$ref as string;
    const dmDef = directMixedJson.$defs[dmRef.slice("#/$defs/".length)];
    expect(dmDef.anyOf[0]).toEqual({ $ref: dmRef });
    expect(dmDef.anyOf[1].additionalProperties).toBeUndefined();

    // override adding unevaluatedProperties on "#" before promoteRoot still rewrites copy.$ref
    const rootWithOverride = z.toJSONSchema(strictRoot, {
      io: "input",
      override(ctx) {
        if (Array.isArray((ctx.jsonSchema as any).allOf) && (ctx.jsonSchema as any).allOf[0]?.$ref === "#") {
          (ctx.jsonSchema as any).allOf[0] = { $ref: "#", unevaluatedProperties: false };
        }
      },
    }) as any;
    expect(rootWithOverride.$defs.__schema0.properties.child.allOf[0]).toEqual({ $ref: "#/$defs/__schema0" });

    // JSONSchemaGenerator multi-emit with partially-closed $ref never pollutes ctx.seen
    const gen = new z.core.JSONSchemaGenerator({ io: "input" });
    const strictG = z.strictObject({ a: z.string() }).meta({ id: "StrictG" });
    const mixedG = z.union([strictG, z.looseObject({ c: z.string() })]).meta({ id: "MixedG" });
    const s1 = z.object({ x: mixedG.and(z.strictObject({ b: z.string() })), y: mixedG });
    const s2 = z.object({ z: z.string() });
    gen.process(s1);
    const g1 = gen.emit(s1) as any;
    const g1Ref = g1.properties.x.allOf[0].$ref as string;
    expect(g1Ref).toMatch(/^#\/\$defs\/__schema\d+$/);
    expect(g1.$defs[g1Ref.slice("#/$defs/".length)]).toBeDefined();
    gen.process(s2);
    expect(gen.emit(s2)).toMatchObject({ type: "object", properties: { z: { type: "string" } } });

    // $ref diamond DAG stays linear instead of exponential
    let diamond: z.ZodType = z.object({ leaf: z.string() }).meta({ id: "Diamond0" });
    for (let i = 1; i <= 20; i++) diamond = z.union([diamond, diamond]).meta({ id: `Diamond${i}` });
    const t0 = performance.now();
    const diamondOut = z.toJSONSchema(diamond.and(z.object({ top: z.string() }))) as any;
    expect(performance.now() - t0).toBeLessThan(200);
    expect(diamondOut.unevaluatedProperties).toBe(false);
    expect(diamondOut.$defs.Diamond0.additionalProperties).toBeUndefined();
  });
});

test("strip output-side default and examples from input JSON schema when object catchall transforms", () => {
  const strToNum = z.codec(z.string(), z.number(), { decode: (s) => Number(s), encode: (n) => String(n) });
  const schema = z
    .object({ a: z.number() })
    .catchall(strToNum)
    .default({ a: 1, extra: 2 })
    .meta({ examples: [{ a: 1, extra: 2 }] });

  const input = z.toJSONSchema(schema, { io: "input" }) as any;
  expect(input.default).toBeUndefined();
  expect(input.examples).toBeUndefined();
  expect(input.additionalProperties).toEqual({ type: "string" });

  const output = z.toJSONSchema(schema, { io: "output" }) as any;
  expect(output.default).toEqual({ a: 1, extra: 2 });
  expect(output.examples).toEqual([{ a: 1, extra: 2 }]);
  expect(output.additionalProperties).toEqual({ type: "number" });

  // nested inside an outer object, the catchall transform still marks the outer schema transforming
  const outer = z.object({ inner: z.object({ a: z.number() }).catchall(strToNum) }).default({
    inner: { a: 1, extra: 2 },
  });
  expect((z.toJSONSchema(outer, { io: "input" }) as any).default).toBeUndefined();
});

test("flattenRef and unrepresentable use own-property semantics for prototype-named keys", () => {
  const own = (obj: object, key: string) => Object.getOwnPropertyDescriptor(obj, key)?.value;
  // isParentRef: parent-only override keys must be stripped even when named like Object.prototype properties
  const baseOverride = z.string();
  const childOverride = baseOverride.refine((s) => s.length > 0);
  const overrideResult = z.toJSONSchema(childOverride, {
    override(ctx) {
      if (ctx.zodSchema === baseOverride) {
        (ctx.jsonSchema as any).title = "ParentTitle";
        (ctx.jsonSchema as any).toString = "ParentToString";
      }
    },
  }) as any;
  expect(overrideResult.title).toBeUndefined();
  expect(Object.prototype.hasOwnProperty.call(overrideResult, "toString")).toBe(false);

  // refSeen.def: child's own __proto__: {} must not be deduplicated against Object.prototype
  const baseRef = z.string().meta({ id: "RefDefProto" });
  const childRef = baseRef.optional().meta({ ["__proto__"]: {}, customEmpty: {} } as any);
  const refResult = z.toJSONSchema(childRef) as any;
  expect(own(refResult, "__proto__")).toEqual({});
  expect(refResult.customEmpty).toEqual({});

  // parentSeen.def: same own-property check when propagating parent's $ref
  const baseParent = z.string().readonly().meta({ id: "ParentDefProto" });
  const childParent = baseParent.meta({ ["__proto__"]: {}, customEmpty: {} } as any);
  const parentResult = z.toJSONSchema(childParent) as any;
  expect(own(parentResult, "__proto__")).toEqual({});
  expect(parentResult.customEmpty).toEqual({});

  // unrepresentable handler returning own __proto__ preserves it without mutating the prototype
  const customUnrep = z.toJSONSchema(z.bigint(), {
    unrepresentable: () => ({ type: "string", ["__proto__"]: { tag: 1 } }) as any,
  }) as any;
  expect(own(customUnrep, "__proto__")).toEqual({ tag: 1 });
});

test("currency code", () => {
  expect(z.toJSONSchema(z.currencyCode())).toEqual({
    $schema: "https://json-schema.org/draft/2020-12/schema",
    type: "string",
    format: "currency_code",
    pattern: z.regexes.currencyCode.source,
  });
});

test("toJSONSchema scopes checks around overwrite transforms by io direction (#6784)", () => {
  const body = (s: z.ZodType, io: "input" | "output") => {
    const { $schema, ...rest } = z.toJSONSchema(s, { io }) as Record<string, unknown>;
    return rest;
  };

  // checks before overwrite constrain input only; checks after overwrite constrain output only
  const minThenTrim = z.string().min(5).trim();
  expect(body(minThenTrim, "input")).toEqual({ type: "string", minLength: 5 });
  expect(body(minThenTrim, "output")).toEqual({ type: "string" });
  expect(minThenTrim.minLength).toBe(5);

  const upperThenLower = z
    .string()
    .regex(/^[A-Z]+$/)
    .toLowerCase();
  expect(body(upperThenLower, "input")).toEqual({ type: "string", pattern: "^[A-Z]+$" });
  expect(body(upperThenLower, "output")).toEqual({ type: "string" });

  const trimThenMax = z.string().trim().max(3);
  expect(body(trimThenMax, "input")).toEqual({ type: "string" });
  expect(body(trimThenMax, "output")).toEqual({ type: "string", maxLength: 3 });

  const lowerThenRegex = z
    .string()
    .toLowerCase()
    .regex(/^[a-z]+$/);
  expect(body(lowerThenRegex, "input")).toEqual({ type: "string" });
  expect(body(lowerThenRegex, "output")).toEqual({ type: "string", pattern: "^[a-z]+$" });

  const trimThenMin = z.string().trim().min(5);
  expect(body(trimThenMin, "input")).toEqual({ type: "string" });
  expect(body(trimThenMin, "output")).toEqual({ type: "string", minLength: 5 });

  // multiple overwrites drop middle checks on both sides
  const multi = z
    .string()
    .min(5)
    .trim()
    .max(10)
    .toLowerCase()
    .regex(/^[a-z]+$/);
  expect(body(multi, "input")).toEqual({ type: "string", minLength: 5 });
  expect(body(multi, "output")).toEqual({ type: "string", pattern: "^[a-z]+$" });

  // format schema's own check sits before chained overwrites
  const emailLower = z.email().toLowerCase();
  expect(body(emailLower, "input")).toMatchObject({ type: "string", format: "email" });
  expect(body(emailLower, "output")).toEqual({ type: "string" });

  // numeric, integer, and array overwrites
  const numScaled = z
    .number()
    .max(10)
    .overwrite((x) => x * 2);
  expect(body(numScaled, "input")).toEqual({ type: "number", maximum: 10 });
  expect(body(numScaled, "output")).toEqual({ type: "number" });

  const intShifted = z.int().overwrite((x) => x + 0.5);
  expect(body(intShifted, "input")).toMatchObject({ type: "integer" });
  expect(body(intShifted, "output")).toEqual({ type: "number" });

  const arrSliced = z
    .array(z.string())
    .min(2)
    .overwrite((a) => a.slice(0, 1));
  expect(body(arrSliced, "input")).toEqual({ type: "array", items: { type: "string" }, minItems: 2 });
  expect(body(arrSliced, "output")).toEqual({ type: "array", items: { type: "string" } });

  // third-party onattach check only applies on its side of the overwrite
  const customMin = {
    _zod: {
      def: { check: "custom_min" },
      onattach: [
        (inst: any) => {
          inst._zod.bag.minimum = 4;
        },
      ],
      check: () => {},
    },
  };
  const customBefore = z
    .string()
    .check(customMin as any)
    .trim();
  expect(body(customBefore, "input")).toEqual({ type: "string", minLength: 4 });
  expect(body(customBefore, "output")).toEqual({ type: "string" });

  const customAfter = z
    .string()
    .min(2)
    .trim()
    .check(customMin as any);
  expect(body(customAfter, "input")).toEqual({ type: "string", minLength: 2 });
  expect(body(customAfter, "output")).toEqual({ type: "string", minLength: 4 });

  // pre-overwrite parent allOf, $ref, and unrepresentable divisor must not leak into io: "output"
  const startsEndsLower = z.string().startsWith("FOO").endsWith("BAR").toLowerCase();
  expect(body(startsEndsLower, "output")).toEqual({ type: "string" });
  expect(body(startsEndsLower, "input")).toEqual({
    type: "string",
    allOf: [{ pattern: "^FOO.*" }, { pattern: ".*BAR$" }],
  });
  expect(
    body(
      z
        .string()
        .regex(/^A/)
        .regex(/B$/)
        .trim()
        .regex(/^[a-z]+$/),
      "output"
    )
  ).toEqual({ type: "string", pattern: "^[a-z]+$" });
  expect(
    body(
      z
        .email()
        .regex(/@ACME\.COM$/)
        .toLowerCase(),
      "output"
    )
  ).toEqual({ type: "string" });
  const multiDivOverwrite = z
    .number()
    .multipleOf(2)
    .multipleOf(3)
    .overwrite((x) => x + 1);
  expect(body(multiDivOverwrite, "output")).toEqual({ type: "number" });
  expect(body(multiDivOverwrite, "input")).toEqual({ type: "number", multipleOf: 2, allOf: [{ multipleOf: 3 }] });
  expect(
    body(
      z
        .number()
        .multipleOf(0)
        .overwrite((x) => x),
      "output"
    )
  ).toEqual({ type: "number" });

  const preTrim = z.string().min(5).meta({ id: "PreTrim" });
  expect(body(preTrim.trim(), "output")).toEqual({ type: "string" });
  expect(body(preTrim.trim(), "input")).toEqual({
    $ref: "#/$defs/PreTrim",
    $defs: { PreTrim: { type: "string", minLength: 5 } },
  });
  const sharedPreTrim = body(z.object({ raw: preTrim, trimmed: preTrim.trim() }), "output") as any;
  expect(sharedPreTrim.properties.raw).toEqual({ $ref: "#/$defs/PreTrim" });
  expect(sharedPreTrim.properties.trimmed).toEqual({ type: "string" });

  // post-overwrite id is still inherited by refinements after the overwrite
  const postTrim = z.string().min(5).trim().meta({ id: "PostTrim" });
  expect(body(postTrim.max(10), "output")).toEqual({
    $ref: "#/$defs/PostTrim",
    maxLength: 10,
    $defs: { PostTrim: { type: "string" } },
  });

  // looseRecord whose regex key loses its pattern across overwrite stays open for passthrough keys
  const looseKeyOverwrite = z.looseRecord(
    z
      .string()
      .regex(/^LABEL:/)
      .toLowerCase(),
    z.number()
  );
  expect(body(looseKeyOverwrite, "output")).toEqual({ type: "object" });
  expect(body(looseKeyOverwrite, "input")).toEqual({
    type: "object",
    patternProperties: { "^LABEL:": { type: "number" } },
  });
});

test("classic JSON Schema processors live on _zod prototype without per-instance closures (#6788)", () => {
  const e1 = z.enum(["apple", "pear"]);
  const e2 = z.enum(["orange", "lemon"]);
  const s1 = z.string().min(1);
  const s2 = z.string().max(5);
  const o1 = z.object({ a: z.string() });
  const o2 = z.object({ b: z.number() });
  const em1 = z.email();
  const em2 = z.email();
  const x1 = z.xor([z.string(), z.number()]);
  const x2 = z.xor([z.boolean(), z.null()]);

  for (const [a, b] of [
    [e1, e2],
    [s1, s2],
    [o1, o2],
    [em1, em2],
    [x1, x2],
  ] as const) {
    expect(Object.prototype.hasOwnProperty.call(a._zod, "processJSONSchema")).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(a._zod, "_processJSONSchema")).toBe(false);
    expect(a._zod._processJSONSchema).toBeTypeOf("function");
    expect(a._zod._processJSONSchema).toBe(b._zod._processJSONSchema);
  }

  expect(e1.toJSONSchema().enum).toEqual(["apple", "pear"]);
  expect(e2.toJSONSchema().enum).toEqual(["orange", "lemon"]);
  expect(s1.toJSONSchema()).toMatchObject({ type: "string", minLength: 1 });
  expect(s2.toJSONSchema()).toMatchObject({ type: "string", maxLength: 5 });
  expect(Object.keys(o1.toJSONSchema().properties!)).toEqual(["a"]);
  expect(Object.keys(o2.toJSONSchema().properties!)).toEqual(["b"]);
  expect(em1.toJSONSchema().format).toBe("email");
  expect(x1.toJSONSchema().oneOf).toHaveLength(2);
  expect(x2.toJSONSchema().oneOf).toHaveLength(2);

  // per-instance processJSONSchema override still wins without affecting siblings
  const custom = z.string();
  custom._zod.processJSONSchema = (_ctx, json) => {
    json.type = "string";
    json.description = "custom";
  };
  expect(custom.toJSONSchema()).toMatchObject({ type: "string", description: "custom" });
  expect(z.string().toJSONSchema().description).toBeUndefined();

  // plain or null-prototype _zod passed to init does not pollute Object.prototype
  const plain: any = Object.create(z.ZodString.prototype);
  plain._zod = { traits: new Set(), constr: z.ZodString, def: { type: "string" } };
  z.ZodString.init(plain, { type: "string" } as any);
  expect("_processJSONSchema" in Object.prototype).toBe(false);
  expect(plain._zod._processJSONSchema).toBeTypeOf("function");

  const nullProto: any = Object.create(z.ZodString.prototype);
  nullProto._zod = Object.assign(Object.create(null), {
    traits: new Set(),
    constr: z.ZodString,
    def: { type: "string" },
  });
  z.ZodString.init(nullProto, { type: "string" } as any);
  expect(nullProto._zod._processJSONSchema).toBeTypeOf("function");

  // prototype pollution on Object.prototype cannot hijack or suppress _processJSONSchema
  const Fresh = z.core.$constructor<z.ZodString>("Fresh6788", (inst, def) => {
    z.ZodString.init(inst, def);
  });
  (Object.prototype as any)._processJSONSchema = (_s: any, _c: any, json: any) => {
    json.type = "POLLUTED";
  };
  let fresh: z.ZodString;
  let pollutedInternalOut: unknown;
  let pollutedMiniOut: unknown;
  try {
    fresh = new Fresh({ type: "string" } as any);
    pollutedInternalOut = fresh.toJSONSchema().type;
    pollutedMiniOut = z.toJSONSchema(new z.core.$ZodString({ type: "string" })).type;
  } finally {
    delete (Object.prototype as any)._processJSONSchema;
  }
  expect(pollutedInternalOut).toBe("string");
  expect(pollutedMiniOut).toBe("string");
  expect(fresh.toJSONSchema().type).toBe("string");

  (Object.prototype as any).processJSONSchema = (_c: any, json: any) => {
    json.type = "POLLUTED_PUBLIC";
  };
  let pollutedPublicOut: unknown;
  try {
    pollutedPublicOut = z.string().toJSONSchema().type;
  } finally {
    delete (Object.prototype as any).processJSONSchema;
  }
  expect(pollutedPublicOut).toBe("string");

  // multi-init $constructor subclasses keep last-write-wins across 1st and 2nd instances
  const SubMulti = z.core.$constructor<any>("SubMulti6788", (inst, def) => {
    z.ZodString.init(inst, def);
    z.ZodCustom.init(inst as any, def);
  });
  const sm1 = new SubMulti({ type: "string" });
  const sm2 = new SubMulti({ type: "string" });
  expect(sm1._zod._processJSONSchema).toBe(sm2._zod._processJSONSchema);
  expect(() => sm1.toJSONSchema()).toThrow(/Custom types cannot be represented/);
  expect(() => sm2.toJSONSchema()).toThrow(/Custom types cannot be represented/);
});

test("toJSONSchema({ unrepresentable: 'any' }) drops unsafe-integer bigint literals without rounding (#6625)", () => {
  const maxSafe = BigInt(Number.MAX_SAFE_INTEGER);
  const minSafe = BigInt(Number.MIN_SAFE_INTEGER);

  // unsafe-integer and overflowing bigints become {} rather than rounding or emitting Infinity
  for (const unsafe of [maxSafe + 1n, maxSafe + 2n, minSafe - 1n, minSafe - 2n, 2n ** 1024n, -(2n ** 1024n)]) {
    expect(z.toJSONSchema(z.literal(unsafe), { unrepresentable: "any" })).toEqual({
      $schema: "https://json-schema.org/draft/2020-12/schema",
    });
    expect(z.toJSONSchema(z.literal(unsafe), { unrepresentable: () => "any" })).toEqual({
      $schema: "https://json-schema.org/draft/2020-12/schema",
    });
    expect(() => z.toJSONSchema(z.literal(unsafe))).toThrow("BigInt literals cannot be represented in JSON Schema");
  }

  // safe-integer boundaries still coerce losslessly
  expect(z.toJSONSchema(z.literal(maxSafe), { unrepresentable: "any" })).toEqual({
    $schema: "https://json-schema.org/draft/2020-12/schema",
    type: "number",
    const: Number.MAX_SAFE_INTEGER,
  });
  expect(z.toJSONSchema(z.literal(minSafe), { unrepresentable: "any" })).toEqual({
    $schema: "https://json-schema.org/draft/2020-12/schema",
    type: "number",
    const: Number.MIN_SAFE_INTEGER,
  });

  // mixed literals drop only the unsafe bigint members while custom unrepresentable schemas still replace the whole literal
  expect(z.toJSONSchema(z.literal([maxSafe + 2n, "a"]), { unrepresentable: "any" })).toEqual({
    $schema: "https://json-schema.org/draft/2020-12/schema",
    type: "string",
    const: "a",
  });
  expect(z.toJSONSchema(z.literal([maxSafe, maxSafe + 2n]), { unrepresentable: "any" })).toEqual({
    $schema: "https://json-schema.org/draft/2020-12/schema",
    type: "number",
    const: Number.MAX_SAFE_INTEGER,
  });
  expect(z.toJSONSchema(z.literal([maxSafe + 2n, -(2n ** 1024n)]), { unrepresentable: "any" })).toEqual({
    $schema: "https://json-schema.org/draft/2020-12/schema",
  });
  expect(z.toJSONSchema(z.literal(maxSafe + 2n), { unrepresentable: () => ({ type: "string" }) })).toEqual({
    $schema: "https://json-schema.org/draft/2020-12/schema",
    type: "string",
  });
});

test("toJSONSchema flattens bare nested anyOf unions while preserving metadata, $ref, and oneOf (#6673)", () => {
  const Person = z.object({ name: z.string() });
  const Company = z.object({ company: z.string() });
  const Team = z.object({ team: z.string() });

  // union.nullable() and union-of-unions flatten into a single anyOf
  const nullableUnion = z.toJSONSchema(z.union([Person, Company]).nullable());
  expect(nullableUnion.anyOf).toHaveLength(3);
  expect(nullableUnion.anyOf![0]).toMatchObject({ type: "object", required: ["name"] });
  expect(nullableUnion.anyOf![1]).toMatchObject({ type: "object", required: ["company"] });
  expect(nullableUnion.anyOf![2]).toEqual({ type: "null" });

  const nestedUnion = z.toJSONSchema(z.union([z.union([Person, Company]), Team]));
  expect(nestedUnion.anyOf).toHaveLength(3);
  expect(nestedUnion.anyOf!.map((o: any) => o.required?.[0])).toEqual(["name", "company", "team"]);

  // multi-level nesting flattens transitively
  const deep = z.toJSONSchema(z.union([z.union([Person, Company]).nullable(), Team]));
  expect(deep.anyOf).toHaveLength(4);
  expect(deep.anyOf![2]).toEqual({ type: "null" });
  expect(deep.anyOf![3]).toMatchObject({ required: ["team"] });

  // openapi-3.0 flattens bare nested anyOf but preserves inner nullable: true
  const oaFlat = z.toJSONSchema(z.union([z.union([Person, Company]), Team]), { target: "openapi-3.0" });
  expect(oaFlat.anyOf).toHaveLength(3);
  const oaNullable = z.toJSONSchema(z.union([z.union([Person, Company]).nullable(), Team]), { target: "openapi-3.0" });
  expect(oaNullable.anyOf).toHaveLength(2);
  expect(oaNullable.anyOf![0]).toMatchObject({ nullable: true });
  expect((oaNullable.anyOf![0] as any).anyOf).toHaveLength(2);

  // inner metadata or $ref keeps the nested structure intact
  const described = z.toJSONSchema(z.union([Person, Company]).describe("entity").nullable());
  expect(described.anyOf).toHaveLength(2);
  expect(described.anyOf![0]).toMatchObject({ description: "entity" });
  expect((described.anyOf![0] as any).anyOf).toHaveLength(2);

  const idRef = z.toJSONSchema(z.union([Person, Company]).meta({ id: "Entity" }).nullable());
  expect(idRef.anyOf).toEqual([{ $ref: "#/$defs/Entity" }, { type: "null" }]);

  const shared = z.union([Person, Company]);
  const reusedRef = z.toJSONSchema(z.object({ a: shared, b: shared.nullable() }), { reused: "ref" });
  expect((reusedRef.properties!.b as any).anyOf).toEqual([{ $ref: "#/$defs/__schema0" }, { type: "null" }]);

  // oneOf is never flattened because nested exclusive-or is not associative
  const xorNested = z.toJSONSchema(z.xor([z.xor([Person, Company]), Team]));
  expect(xorNested.oneOf).toHaveLength(2);
  expect((xorNested.oneOf![0] as any).oneOf).toHaveLength(2);

  const anyOfWrappingXor = z.toJSONSchema(z.union([z.xor([Person, Company]), Team]));
  expect(anyOfWrappingXor.anyOf).toHaveLength(2);
  expect((anyOfWrappingXor.anyOf![0] as any).oneOf).toHaveLength(2);

  const xorWrappingAnyOf = z.toJSONSchema(z.xor([z.union([Person, Company]), Team]));
  expect(xorWrappingAnyOf.oneOf).toHaveLength(2);
  expect((xorWrappingAnyOf.oneOf![0] as any).anyOf).toHaveLength(2);

  // outer metadata survives while inner bare union still flattens
  const outerDesc = z.toJSONSchema(z.union([Person, Company]).nullable().describe("outer"));
  expect(outerDesc.description).toBe("outer");
  expect(outerDesc.anyOf).toHaveLength(3);

  // primitive inner union flattens associatively when paired with an object branch
  const mixed = z.toJSONSchema(z.union([z.union([z.string(), z.number()]), Person]));
  expect(mixed.anyOf).toHaveLength(3);
  expect(mixed.anyOf![0]).toEqual({ type: "string" });
  expect(mixed.anyOf![1]).toEqual({ type: "number" });

  // inherited Object.prototype.anyOf cannot hijack non-union schemas or empty union options
  (Object.prototype as any).anyOf = [{ type: "boolean" }];
  let anyOut: unknown;
  let unionOut: unknown;
  try {
    anyOut = z.toJSONSchema(z.any());
    unionOut = z.toJSONSchema(z.union([z.any(), z.string()])).anyOf;
  } finally {
    delete (Object.prototype as any).anyOf;
  }
  expect(anyOut).toEqual({ $schema: "https://json-schema.org/draft/2020-12/schema" });
  expect(unionOut).toEqual([{}, { type: "string" }]);

  // distributed intersection unions and openapi-3.0 tuple items also flatten bare nested anyOf
  const A = z.object({ a: z.string() });
  const B = z.object({ b: z.number() });
  const C = z.object({ c: z.boolean() });
  const distNullable = z.toJSONSchema(z.intersection(A, z.union([B, C])).nullable());
  expect(distNullable.anyOf).toHaveLength(3);
  expect(distNullable.anyOf![2]).toEqual({ type: "null" });

  const distUnion = z.toJSONSchema(z.union([z.intersection(A, z.union([B, C])), Team]));
  expect(distUnion.anyOf).toHaveLength(3);

  const oaTuple = z.toJSONSchema(z.tuple([z.union([Person, Company]), Team]), { target: "openapi-3.0" });
  expect((oaTuple.items as any).anyOf).toHaveLength(3);

  // cyclic override anyOf does not stack-overflow in flattenAnyOf or compactTypeUnion
  const cycUnion = z.union([z.string(), z.number()]);
  expect(() =>
    z.toJSONSchema(cycUnion, {
      override({ zodSchema, jsonSchema }) {
        if (zodSchema === cycUnion) jsonSchema.anyOf = [jsonSchema];
      },
    })
  ).toThrow("Error converting schema to JSON.");

  const cyc2 = z.union([z.string(), z.number()]);
  expect(() =>
    z.toJSONSchema(cyc2, {
      override({ zodSchema, jsonSchema }) {
        if (zodSchema === cyc2) {
          const other: Record<string, unknown> = { anyOf: [jsonSchema] };
          jsonSchema.anyOf = [other];
        }
      },
    })
  ).toThrow("Error converting schema to JSON.");
});

test("toJSONSchema objectProcessor, isTransforming, and foldObjects ignore enumerable Object.prototype keys", () => {
  const A = z.object({ a: z.string() });
  const B = z.object({ b: z.number() });
  const expectedAnyInter = z.toJSONSchema(z.any().and(A));
  const expectedDeclined = z.toJSONSchema(z.object({ a: z.string() }).describe("A").and(B));
  const expectedLoose = z.toJSONSchema(z.looseObject({ a: z.string() }).and(z.looseObject({ b: z.number() })));
  const expectedDraft7Ref = z.toJSONSchema(z.string().meta({ id: "Name" }).describe("user name"), {
    target: "draft-07",
  });
  const expectedDraft7NoRef = z.toJSONSchema(z.string().optional().describe("opt"), { target: "draft-07" });

  const protoAllOf: unknown[] = [];
  (Object.prototype as any).__zodPollutedKey = "not-a-schema";
  (Object.prototype as any).anyOf = [{ type: "boolean" }];
  (Object.prototype as any).properties = { polluted: { type: "null" } };
  (Object.prototype as any).allOf = protoAllOf;
  (Object.prototype as any).additionalProperties = false;
  (Object.prototype as any)._prefault = "polluted";
  let objOut: any;
  let foldedOut: any;
  let ioOut: any;
  let strNumInter: any;
  let looseInter: any;
  let declinedInter: any;
  let strInputOut: any;
  let anyInter: any;
  let draft7RefOut: any;
  let draft7NoRefOut: any;
  try {
    objOut = z.toJSONSchema(A);
    foldedOut = z.toJSONSchema(z.intersection(A, B));
    ioOut = z.toJSONSchema(A, { io: "input" });
    strNumInter = z.toJSONSchema(z.intersection(z.string(), z.number()));
    looseInter = z.toJSONSchema(z.looseObject({ a: z.string() }).and(z.looseObject({ b: z.number() })));
    declinedInter = z.toJSONSchema(z.object({ a: z.string() }).describe("A").and(B));
    strInputOut = z.toJSONSchema(z.string(), { io: "input" });
    (Object.prototype as any).type = "object";
    anyInter = z.toJSONSchema(z.any().and(A));
    delete (Object.prototype as any).type;
    draft7RefOut = z.toJSONSchema(z.string().meta({ id: "Name" }).describe("user name"), { target: "draft-07" });
    (Object.prototype as any).$ref = "#/definitions/Polluted";
    draft7NoRefOut = z.toJSONSchema(z.string().optional().describe("opt"), { target: "draft-07" });
  } finally {
    delete (Object.prototype as any).__zodPollutedKey;
    delete (Object.prototype as any).anyOf;
    delete (Object.prototype as any).properties;
    delete (Object.prototype as any).allOf;
    delete (Object.prototype as any).additionalProperties;
    delete (Object.prototype as any)._prefault;
    delete (Object.prototype as any).type;
    delete (Object.prototype as any).$ref;
  }
  expect(Object.keys(objOut.properties)).toEqual(["a"]);
  expect(foldedOut.type).toBe("object");
  expect(Object.keys(foldedOut.properties)).toEqual(["a", "b"]);
  expect(Object.keys(ioOut.properties)).toEqual(["a"]);
  expect(strNumInter.allOf).toEqual([{ type: "string" }, { type: "number" }]);
  expect(looseInter).toEqual(expectedLoose);
  expect(Object.prototype.hasOwnProperty.call(looseInter, "additionalProperties")).toBe(false);
  expect(declinedInter).toEqual(expectedDeclined);
  expect(strInputOut.default).toBeUndefined();
  expect(anyInter).toEqual(expectedAnyInter);
  expect(draft7RefOut).toEqual(expectedDraft7Ref);
  expect(protoAllOf).toEqual([]);
  expect(draft7NoRefOut).toEqual(expectedDraft7NoRef);
});

test("toJSONSchema cloneJSON matches JSON round-trip semantics and isolates DAG/cycles/io:input", () => {
  const shared = { tag: "shared" };
  const selfToJSON: Record<string, unknown> = { ok: true };
  selfToJSON.toJSON = function () {
    return this;
  };
  const withProto = JSON.parse('{"__proto__":{"p":1},"a":1}');
  const fnWithToJSON = Object.assign(() => 1, { toJSON: () => "from-fn" });
  const out = z.toJSONSchema(z.string(), {
    override: ({ jsonSchema }) => {
      jsonSchema.negZero = -0;
      jsonSchema.specialNums = [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -0];
      jsonSchema.dropped = undefined;
      jsonSchema.fn = () => 1;
      jsonSchema.fnToJSON = fnWithToJSON;
      jsonSchema.arr = [1, undefined, () => 2, Symbol("s")];
      jsonSchema.date = new Date("2025-01-02T03:04:05.000Z");
      jsonSchema.selfToJSON = selfToJSON;
      jsonSchema.boxed = [new Number(7), new Number(Number.NaN), new String("hi"), new Boolean(false)];
      jsonSchema.dagA = shared;
      jsonSchema.dagB = shared;
      jsonSchema.withProto = withProto;
    },
  }) as any;

  expect(Object.is(out.negZero, 0)).toBe(true);
  expect(out.specialNums).toEqual([null, null, null, 0]);
  expect(Object.prototype.hasOwnProperty.call(out, "dropped")).toBe(false);
  expect(Object.prototype.hasOwnProperty.call(out, "fn")).toBe(false);
  expect(out.fnToJSON).toBe("from-fn");
  expect(out.arr).toEqual([1, null, null, null]);
  expect(out.date).toBe("2025-01-02T03:04:05.000Z");
  expect(out.selfToJSON).toEqual({ ok: true });
  expect(out.boxed).toEqual([7, null, "hi", false]);
  expect(out.dagA).toEqual({ tag: "shared" });
  expect(out.dagA).not.toBe(out.dagB);
  const protoKey = "__proto__";
  expect(Object.getPrototypeOf(out.withProto)).toBe(Object.prototype);
  expect(Object.prototype.hasOwnProperty.call(out.withProto, protoKey)).toBe(true);
  expect(out.withProto[protoKey]).toEqual({ p: 1 });

  // bigint, boxed BigInt, and cyclic objects throw the standard JSON conversion error
  expect(() =>
    z.toJSONSchema(z.string(), {
      override: ({ jsonSchema }) => {
        jsonSchema.bad = 1n;
      },
    })
  ).toThrow("Error converting schema to JSON.");
  expect(() =>
    z.toJSONSchema(z.string(), {
      override: ({ jsonSchema }) => {
        jsonSchema.bad = Object(1n);
      },
    })
  ).toThrow("Error converting schema to JSON.");

  // io: "input" strips default/examples on transforming objects while keeping non-transforming ones
  const txObj = z
    .object({ a: z.string().transform((s) => s.length) })
    .meta({ default: { a: 1 }, examples: [{ a: 2 }] });
  const txIn = z.toJSONSchema(txObj, { io: "input" });
  expect(txIn.default).toBeUndefined();
  expect(txIn.examples).toBeUndefined();
  const plainObj = z.object({ a: z.string() }).meta({ default: { a: "x" }, examples: [{ a: "y" }] });
  const plainIn = z.toJSONSchema(plainObj, { io: "input" });
  expect(plainIn.default).toEqual({ a: "x" });
  expect(plainIn.examples).toEqual([{ a: "y" }]);

  // processSchema restores caller schemaPath even if conversion throws
  const cyc: z.ZodTypeAny = z.object({ next: z.lazy(() => cyc).optional() });
  const ctx = z.core.initializeContext({ processors: {}, cycles: "throw" });
  const params = { path: [] as (string | number)[], schemaPath: [] as z.core.$ZodType[] };
  expect(() => z.core.processSchema(cyc, ctx, params)).not.toThrow();
  expect(params.schemaPath).toEqual([]);
  const badCtx = z.core.initializeContext({ processors: {}, unrepresentable: "throw" });
  const badParams = { path: [] as (string | number)[], schemaPath: [] as z.core.$ZodType[] };
  expect(() => z.core.processSchema(z.object({ d: z.date() }), badCtx, badParams)).toThrow();
  expect(badParams.schemaPath).toEqual([]);
});

test("one-shot toJSONSchema parent skip, two-phase anyOf compaction, and lazy cloneJSON match full path", () => {
  // deep ancestor id metadata still triggers parent extraction in one-shot mode
  const Base = z.string().min(1).meta({ id: "BaseId" });
  const Derived = Base.max(10).regex(/^[a-z]+$/);
  const derivedOut = z.toJSONSchema(z.object({ x: Derived }));
  expect(derivedOut.$defs?.BaseId).toEqual({ type: "string", minLength: 1 });
  expect((derivedOut.properties as any).x.$ref).toBe("#/$defs/BaseId");

  // cyclic refined parent still inherits $ref in one-shot mode
  const Node: z.ZodTypeAny = z.object({ next: z.lazy(() => Node).optional() });
  const RefinedNode = Node.refine(() => true);
  const cycOut = z.toJSONSchema(RefinedNode);
  expect((cycOut.properties as any).next.$ref).toBe("#/$defs/__schema0");

  // outer non-compactible anyOf flattens inner compactible anyOf before compactTypeUnion runs
  const innerUnion = z.union([z.number(), z.boolean()]);
  const outerUnion = z.union([innerUnion, z.string().min(5)]);
  const unionOut = z.toJSONSchema(outerUnion);
  expect(unionOut.anyOf).toEqual([{ type: "number" }, { type: "boolean" }, { type: "string", minLength: 5 }]);

  // lazy visiting cloneJSON preserves -0, NaN, sparse arrays, and rejects cycles
  const sparse = new Array(3);
  sparse[1] = "mid";
  const cloned = z.toJSONSchema(z.string(), {
    override: ({ jsonSchema }) => {
      jsonSchema.negZero = -0;
      jsonSchema.badNum = Number.NaN;
      jsonSchema.sparse = sparse;
    },
  }) as any;
  expect(Object.is(cloned.negZero, 0)).toBe(true);
  expect(cloned.badNum).toBeNull();
  expect(cloned.sparse).toEqual([null, "mid", null]);
  expect(() =>
    z.toJSONSchema(z.string(), {
      override: ({ jsonSchema }) => {
        const self: any = {};
        self.loop = self;
        jsonSchema.bad = self;
      },
    })
  ).toThrow("Error converting schema to JSON.");

  // empty-string root meta id is stripped identically in one-shot mode
  const emptyId = z.string().meta({ id: "" });
  expect(z.toJSONSchema(emptyId)).not.toHaveProperty("id");

  // unrepresentable callback and own processJSONSchema still walk parent chains in one-shot mode
  const baseDate = z.date();
  const minDate = baseDate.min(new Date(0));
  const seenUnrep: unknown[] = [];
  const unrepOut = z.toJSONSchema(minDate, {
    unrepresentable: ({ zodSchema }) => {
      seenUnrep.push(zodSchema);
      return zodSchema === baseDate ? { allOf: [{ type: "string", format: "date-time" }] } : "any";
    },
  });
  expect(seenUnrep).toEqual([minDate, baseDate]);
  expect(unrepOut.allOf).toEqual([{ type: "string", format: "date-time" }]);

  const stackedRe = z.string().regex(/^a/).regex(/b$/);
  const customChild = stackedRe.min(1);
  customChild._zod.processJSONSchema = (_ctx, json) => {
    json.type = "string";
    json.description = "custom";
  };
  const customOut = z.toJSONSchema(customChild);
  expect(customOut.description).toBe("custom");
  expect(customOut.allOf).toEqual([{ pattern: "^a" }, { pattern: "b$" }]);
});

test("one-shot mutable path, skip-clone safety, primitive defaults, and fused check aggregation", () => {
  // reused subschema and multi-pattern looseRecord stay unaliased after clean one-shot optimization
  const shared = z.object({ a: z.string() });
  const dupOut = z.toJSONSchema(z.object({ x: shared, y: shared })) as any;
  dupOut.properties.x.type = "mutated";
  expect(dupOut.properties.y.type).toBe("object");

  const multiLoose = z.toJSONSchema(
    z.looseRecord(z.string().regex(/^a/).regex(/b$/), z.object({ n: z.number() }))
  ) as any;
  multiLoose.patternProperties["^a"].type = "mutated";
  expect(multiLoose.patternProperties.b$.type).toBe("object");

  // catch values stay isolated from returned JSON Schema
  const catchObj = { k: 1 };
  const catchOut = z.toJSONSchema(z.object({ k: z.number() }).catch(catchObj)) as any;
  catchOut.default.k = 99;
  expect(catchObj.k).toBe(1);

  // -0 and non-finite numbers normalize identically across bounds, literals, enums, and primitive defaults
  const numOut = z.toJSONSchema(
    z.object({
      minNegZero: z.number().min(-0),
      maxInf: z.number().max(Number.POSITIVE_INFINITY),
      litNegZero: z.literal(-0),
      enumNegZero: z.enum({ z: -0, one: 1 } as any),
      defNegZero: z.number().default(-0),
      defNaN: z.number().default(Number.NaN),
      defBool: z.boolean().default(false),
      defNull: z.null().default(null),
      defStr: z.string().default("hi"),
    })
  ) as any;
  expect(Object.is(numOut.properties.minNegZero.minimum, 0)).toBe(true);
  expect(numOut.properties.maxInf.maximum).toBeNull();
  expect(Object.is(numOut.properties.litNegZero.const, 0)).toBe(true);
  expect(Object.is(numOut.properties.enumNegZero.enum[0], 0)).toBe(true);
  expect(Object.is(numOut.properties.defNegZero.default, 0)).toBe(true);
  expect(numOut.properties.defNaN.default).toBeNull();
  expect(numOut.properties.defBool.default).toBe(false);
  expect(numOut.properties.defNull.default).toBeNull();
  expect(numOut.properties.defStr.default).toBe("hi");

  // override, unrepresentable, cycles: "throw", and custom processJSONSchema receive distinct unmutated path snapshots
  const overridePaths: (string | number)[][] = [];
  z.toJSONSchema(
    z.object({
      a: z.array(z.string()),
      b: z.tuple([z.number(), z.boolean()]),
      c: z.union([z.string(), z.number()]),
    }),
    { override: ({ path }) => overridePaths.push(path) }
  );
  expect(overridePaths).toContainEqual(["properties", "a", "items"]);
  expect(overridePaths).toContainEqual(["properties", "b", "prefixItems", 1]);
  expect(overridePaths).toContainEqual(["properties", "c", "anyOf", 0]);

  const unrepPaths: (string | number)[][] = [];
  z.toJSONSchema(z.object({ d: z.date(), arr: z.array(z.bigint()) }), {
    unrepresentable: ({ path }) => {
      unrepPaths.push(path);
      return "any";
    },
  });
  expect(unrepPaths).toEqual([
    ["properties", "d"],
    ["properties", "arr", "items"],
  ]);

  const Cyc: z.ZodTypeAny = z.object({ child: z.lazy(() => Cyc) });
  expect(() => z.toJSONSchema(Cyc, { cycles: "throw" })).toThrow("Cycle detected: #/properties/child/<root>");

  // caller-provided frozen path is never mutated by processChild
  const frozenParams = {
    path: Object.freeze([]) as unknown as (string | number)[],
    schemaPath: [] as z.core.$ZodType[],
  };
  const manualCtx = z.core.initializeContext({ processors: {} });
  z.core.processSchema(z.object({ x: z.array(z.string()) }), manualCtx, frozenParams);
  expect(frozenParams.path).toEqual([]);

  // custom processJSONSchema path snapshot and non-builtin processor cloneJSON safety (even under Object.prototype pollution)
  let savedCustomPath: (string | number)[] = [];
  const customLeaf = z.string();
  customLeaf._zod.processJSONSchema = (_ctx, json, p) => {
    savedCustomPath = p.path;
    json.type = "string";
    (json as any).negZero = -0;
  };
  let pollutedOut: any;
  let protoProcOut: any;
  (Object.prototype as any)._b = 1;
  (Object.prototype as any).type = "string";
  (Object.prototype as any)._processJSONSchema = () => {
    throw new Error("polluted _processJSONSchema");
  };
  try {
    pollutedOut = z.toJSONSchema(z.object({ leaf: customLeaf, rec: z.record(z.number(), z.string()) }));
    protoProcOut = z.toJSONSchema(z.string());
  } finally {
    delete (Object.prototype as any)._b;
    delete (Object.prototype as any).type;
    delete (Object.prototype as any)._processJSONSchema;
  }
  expect(savedCustomPath).toEqual(["properties", "leaf"]);
  expect(Object.is(pollutedOut.properties.leaf.negZero, 0)).toBe(true);
  expect(pollutedOut.properties.rec.propertyNames.type).toBe("string");
  expect(pollutedOut.properties.rec.propertyNames.pattern).toBeDefined();
  expect(protoProcOut.type).toBe("string");

  // format schema + overwrite keeps input/output isolation in fused aggregateChecks
  const fmtOw = z
    .email()
    .overwrite((s) => s.trim())
    .min(3);
  expect(z.toJSONSchema(fmtOw, { io: "input" })).toMatchObject({ type: "string", format: "email" });
  expect(z.toJSONSchema(fmtOw, { io: "input" })).not.toHaveProperty("minLength");
  expect(z.toJSONSchema(fmtOw, { io: "output" })).toMatchObject({ type: "string", minLength: 3 });
  expect(z.toJSONSchema(fmtOw, { io: "output" })).not.toHaveProperty("format");

  // custom format matching Object.prototype names stays string, not inherited Function
  expect(z.toJSONSchema(z.stringFormat("toString", /^a$/))).toMatchObject({
    type: "string",
    format: "toString",
    pattern: "^a$",
  });

  // record override mutating string key to numeric still triggers rewriteKeyNames
  const recOv = z.record(z.string(), z.boolean());
  const recOvOut = z.toJSONSchema(recOv, {
    override: ({ zodSchema, jsonSchema }) => {
      if (zodSchema === recOv._zod.def.keyType) {
        jsonSchema.type = "number";
        jsonSchema.minimum = 0;
      }
    },
  }) as any;
  expect(recOvOut.propertyNames.type).toBe("string");
  expect(recOvOut.propertyNames.pattern).toBeDefined();

  // root schema setting own `id` via _zod.toJSONSchema still extracts into $defs
  const customId = z.string();
  customId._zod.toJSONSchema = () => ({ type: "string", id: "CustomRootId" });
  const customIdOut = z.toJSONSchema(customId) as any;
  expect(customIdOut.$ref).toBe("#/$defs/CustomRootId");
  expect(customIdOut.$defs.CustomRootId).toEqual({ type: "string" });

  // untyped non-primitive literal/enum entries still clone/normalize via cloneJSON
  const objLit = { k: 1 };
  const litOut = z.toJSONSchema(z.literal(objLit as any)) as any;
  litOut.const.k = 99;
  expect(objLit.k).toBe(1);
  expect(() => z.toJSONSchema(z.enum({ a: 1n } as any))).toThrow("Error converting schema to JSON.");

  // Object.prototype._mut and _refNodes pollution do not mutate frozen params or leak across runs
  const sharedArr: unknown[] = [];
  (Object.prototype as any)._mut = true;
  (Object.prototype as any)._refNodes = sharedArr;
  try {
    const manualCtx2 = z.core.initializeContext({ processors: {} });
    z.core.processSchema(z.object({ x: z.string().optional() }), manualCtx2, frozenParams);
    z.toJSONSchema(z.object({ x: z.string().optional() }));
  } finally {
    delete (Object.prototype as any)._mut;
    delete (Object.prototype as any)._refNodes;
  }
  expect(frozenParams.path).toEqual([]);
  expect(sharedArr).toEqual([]);

  // Object.prototype pollution on Seen/context optional fields does not corrupt one-shot or extracted output
  (Object.prototype as any).def = { type: "number" };
  (Object.prototype as any).defId = "PollutedDef";
  (Object.prototype as any).ref = z.boolean();
  (Object.prototype as any).id = "PollutedId";
  (Object.prototype as any).extraDefs = new Map([["bad", { type: "null" }]]);
  let shieldedOneShot: any;
  let shieldedStd: any;
  try {
    shieldedOneShot = z.toJSONSchema(z.string().min(1));
    shieldedStd = (z.string().min(2)["~standard"] as any).jsonSchema.input({ target: "draft-07" });
  } finally {
    delete (Object.prototype as any).def;
    delete (Object.prototype as any).defId;
    delete (Object.prototype as any).ref;
    delete (Object.prototype as any).id;
    delete (Object.prototype as any).extraDefs;
  }
  expect(shieldedOneShot).toEqual({
    $schema: "https://json-schema.org/draft/2020-12/schema",
    type: "string",
    minLength: 1,
  });
  expect(shieldedStd).toEqual({
    $schema: "http://json-schema.org/draft-07/schema#",
    type: "string",
    minLength: 2,
  });

  // Object.prototype.id, .default, and .allOf pollution do not crash metadata extraction, poison registry _idmap, or drop prefault defaults
  const described = z.object({ a: z.string().describe("A"), b: z.number().meta({ title: "B" }) });
  const prefaulted = z.string().prefault("real");
  const pollReg = z.registry<{ title?: string; id?: string }>();
  const regSchema = z.string();
  (Object.prototype as any).id = "PollutedId";
  (Object.prototype as any).default = "polluted";
  (Object.prototype as any).allOf = [{ type: "boolean" }];
  let describedJs: any;
  let prefaultJs: any;
  try {
    pollReg.add(regSchema, { title: "OnlyTitle" });
    describedJs = z.toJSONSchema(described);
    prefaultJs = z.toJSONSchema(prefaulted, { io: "input" });
  } finally {
    delete (Object.prototype as any).id;
    delete (Object.prototype as any).default;
    delete (Object.prototype as any).allOf;
  }
  expect(pollReg._idmap.has("PollutedId")).toBe(false);
  expect(describedJs.$defs).toBeUndefined();
  expect(describedJs.properties.a.description).toBe("A");
  expect(describedJs.properties.b.title).toBe("B");
  expect(Object.prototype.hasOwnProperty.call(prefaultJs, "default")).toBe(true);
  expect(prefaultJs.default).toBe("real");

  // aggregateBounds preserves length/size checks, overwrite isolation, and custom onattach bounds on arrays and tuples
  const customBound = z.check<string[]>(() => {});
  customBound._zod.onattach.push((inst: any) => {
    inst._zod.bag.minimum = 4;
    inst._zod.bag.maximum = 8;
  });
  const arrOver = z
    .array(z.string())
    .min(1)
    .max(10)
    .overwrite((a) => a)
    .check(customBound);
  expect(z.toJSONSchema(arrOver, { io: "input" })).toMatchObject({ type: "array", minItems: 1, maxItems: 10 });
  expect(z.toJSONSchema(arrOver, { io: "output" })).toMatchObject({ type: "array", minItems: 4, maxItems: 8 });
  const tupLen = z.tuple([z.string()]).rest(z.number()).check(z.minLength(2), z.maxLength(5));
  expect(z.toJSONSchema(tupLen)).toMatchObject({ type: "array", minItems: 2, maxItems: 5 });

  // non-JSON default/prefault/catch values omit default instead of throwing SyntaxError
  expect(z.toJSONSchema(z.unknown().default(undefined))).not.toHaveProperty("default");
  expect(z.toJSONSchema(z.string().optional().prefault(undefined), { io: "input" })).not.toHaveProperty("default");
  expect(z.toJSONSchema(z.symbol().default(Symbol("x")), { unrepresentable: "any" })).not.toHaveProperty("default");
  expect(
    z.toJSONSchema(
      z.any().default(() => () => 1),
      { unrepresentable: "any" }
    )
  ).not.toHaveProperty("default");
  expect(z.toJSONSchema(z.any().default({ toJSON: () => undefined }), { unrepresentable: "any" })).not.toHaveProperty(
    "default"
  );
  expect(z.toJSONSchema(z.bigint().catch(1n), { unrepresentable: "any" })).not.toHaveProperty("default");
  expect(() => z.toJSONSchema(z.any().catch(1n))).toThrow(/BigInt defaults/);

  // chained strict format resets laxFormat from an earlier lax datetime check
  expect(z.toJSONSchema(z.iso.datetime({ local: true }).check(z.iso.datetime()))).toMatchObject({
    type: "string",
    format: "date-time",
  });
  expect(z.toJSONSchema(z.iso.datetime({ local: true }).check(z.uuid()))).toMatchObject({
    type: "string",
    format: "uuid",
  });
});
