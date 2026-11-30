import { expect, test } from "vitest";
import type { StandardSchemaWithJSON } from "../../core/standard-schema.js";
import * as z from "../index.js";

function acceptSchema(schema: StandardSchemaWithJSON) {
  return schema;
}

test("Zod Mini schemas are NOT assignable to StandardJSONSchema", () => {
  const schema = z.string();

  // @ts-expect-error
  const _standard: StandardSchemaWithJSON["~standard"] = schema;

  // @ts-expect-error
  acceptSchema(schema);
});

test("toJSONSchema result ~standard.jsonSchema works with objects", () => {
  const schema = z.object({
    firstName: z.string(),
    lastName: z.string(),
  });

  const jsonSchema = z.toJSONSchema(schema);

  // Call ~standard.jsonSchema.input - this should not throw
  const inputSchema = jsonSchema["~standard"].jsonSchema.input({ target: "draft-07" });

  expect(inputSchema).toMatchObject({
    type: "object",
    properties: {
      firstName: { type: "string" },
      lastName: { type: "string" },
    },
    required: ["firstName", "lastName"],
  });

  // Call ~standard.jsonSchema.output - this should not throw
  const outputSchema = jsonSchema["~standard"].jsonSchema.output({ target: "draft-07" });

  expect(outputSchema).toMatchObject({
    type: "object",
    properties: {
      firstName: { type: "string" },
      lastName: { type: "string" },
    },
    required: ["firstName", "lastName"],
  });
});

test("mini ~standard.validate forwards options.libraryOptions (#6775)", async () => {
  const schema = z.object({ age: z.number().check(z.gte(18)) });
  const libraryOptions = { error: () => "mini-adult", reportInput: true, async: true };
  const syncRes = schema["~standard"].validate({ age: 5 }, { libraryOptions }) as {
    issues?: Array<{ message: string; input?: unknown }>;
  };
  expect(syncRes).not.toBeInstanceOf(Promise);
  expect(syncRes.issues?.[0]?.message).toBe("mini-adult");
  expect(syncRes.issues?.[0]?.input).toBe(5);

  const jsonStd = z.toJSONSchema(schema);
  expect((jsonStd["~standard"].validate({ age: 5 }, { libraryOptions }) as any).issues[0].message).toBe("mini-adult");

  const asyncSchema = z.string().check(z.refine(async (v) => v.length > 3));
  const asyncRes = (await asyncSchema["~standard"].validate("a", {
    libraryOptions: { error: () => "mini-async", reportInput: true },
  })) as { issues?: Array<{ message: string; input?: unknown }> };
  expect(asyncRes.issues?.[0]?.message).toBe("mini-async");
  expect(asyncRes.issues?.[0]?.input).toBe("a");
});
