import type * as core from "../core/index.js";
import type * as JSONSchema from "../core/json-schema.js";
import { idnEmail } from "../core/regexes.js";
import { type $ZodRegistry, globalRegistry } from "../core/registries.js";
import { cloneJSON } from "../core/to-json-schema.js";
import { assignProp, defineLazy, initShape, isPlainObject } from "../core/util.js";
import * as _checks from "./checks.js";
import * as _iso from "./iso.js";
import * as _schemas from "./schemas.js";
import type { ZodType } from "./schemas.js";

// explicit factory table avoids barrel spreads pulling unused schemas like templateLiteral/template-nfa
const z = {
  any: _schemas.any,
  array: _schemas.array,
  base64: _schemas.base64,
  base64url: _schemas.base64url,
  boolean: _schemas.boolean,
  cidrv4: _schemas.cidrv4,
  cidrv6: _schemas.cidrv6,
  creditCard: _schemas.creditCard,
  cuid: _schemas.cuid,
  cuid2: _schemas.cuid2,
  e164: _schemas.e164,
  email: _schemas.email,
  emoji: _schemas.emoji,
  enum: _schemas.enum,
  hostname: _schemas.hostname,
  iban: _schemas.iban,
  intersection: _schemas.intersection,
  ipv4: _schemas.ipv4,
  ipv6: _schemas.ipv6,
  iso: {
    date: _iso.date,
    datetime: _iso.datetime,
    duration: _iso.duration,
    time: _iso.time,
  },
  jwt: _schemas.jwt,
  ksuid: _schemas.ksuid,
  lazy: _schemas.lazy,
  literal: _schemas.literal,
  looseRecord: _schemas.looseRecord,
  mac: _schemas.mac,
  maxLength: _checks.maxLength,
  minLength: _checks.minLength,
  nanoid: _schemas.nanoid,
  never: _schemas.never,
  null: _schemas.null,
  nullable: _schemas.nullable,
  number: _schemas.number,
  object: _schemas.object,
  readonly: _schemas.readonly,
  regex: _checks.regex,
  string: _schemas.string,
  transform: _schemas.transform,
  tuple: _schemas.tuple,
  ulid: _schemas.ulid,
  union: _schemas.union,
  url: _schemas.url,
  uuid: _schemas.uuid,
  xid: _schemas.xid,
  xor: _schemas.xor,
};

type JSONSchemaVersion = "draft-2020-12" | "draft-7" | "draft-4" | "openapi-3.0";

interface FromJSONSchemaParams {
  defaultTarget?: JSONSchemaVersion;
  registry?: $ZodRegistry<any>;
}

interface ConversionContext {
  version: JSONSchemaVersion;
  refs: Map<string, ZodType> | undefined;
  processing: Set<string> | undefined;
  rootSchema: JSONSchema.JSONSchema;
  registry: $ZodRegistry<any>;
  cleanProto: boolean;
}

// recognized keywords that are not copied into annotation metadata (excludes core/content metadata keys so one loop captures both)
const NON_METADATA_KEYS = /*@__PURE__*/ new Set([
  // Schema identification
  "$schema",
  "$ref",
  "$defs",
  "definitions",
  // Type
  "type",
  "enum",
  "const",
  // Composition
  "anyOf",
  "oneOf",
  "allOf",
  "not",
  // Object
  "properties",
  "required",
  "additionalProperties",
  "patternProperties",
  "propertyNames",
  "minProperties",
  "maxProperties",
  // Array
  "items",
  "prefixItems",
  "additionalItems",
  "minItems",
  "maxItems",
  "uniqueItems",
  "contains",
  "minContains",
  "maxContains",
  // String
  "minLength",
  "maxLength",
  "pattern",
  "format",
  // Number
  "minimum",
  "maximum",
  "exclusiveMinimum",
  "exclusiveMaximum",
  "multipleOf",
  // Already handled metadata
  "description",
  "default",
  // Unsupported (error-throwing)
  "unevaluatedItems",
  "unevaluatedProperties",
  "if",
  "then",
  "else",
  "dependentSchemas",
  "dependentRequired",
  // OpenAPI
  "nullable",
  "readOnly",
]);

const BUILTIN_OP_KEYS = /*@__PURE__*/ new Set([
  "constructor",
  "__defineGetter__",
  "__defineSetter__",
  "hasOwnProperty",
  "__lookupGetter__",
  "__lookupSetter__",
  "isPrototypeOf",
  "propertyIsEnumerable",
  "toString",
  "valueOf",
  "__proto__",
  "toLocaleString",
]);
const _EMPTY_OBJ = {};

// true when Object.prototype carries only non-enumerable built-ins (none are JSON Schema keywords)
function isCleanObjectProto(): boolean {
  for (const _ in _EMPTY_OBJ) return false;
  const names = Object.getOwnPropertyNames(Object.prototype);
  for (let i = 0; i < names.length; i++) {
    if (!BUILTIN_OP_KEYS.has(names[i]!)) return false;
  }
  return true;
}

function isSchemaObject(value: unknown): value is JSONSchema.JSONSchema {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function addCheck<T>(list: core.$ZodCheck<T>[] | undefined, ch: core.$ZodCheck<T>): core.$ZodCheck<T>[] {
  if (list) {
    list.push(ch);
    return list;
  }
  return [ch];
}

function putMeta(meta: Record<string, unknown> | undefined, key: string, value: unknown): Record<string, unknown> {
  if (!meta) meta = {};
  assignProp(meta, key, value);
  return meta;
}

// shallow copy with a null prototype so keyword reads ignore Object.prototype pollution
function nullCopy<T extends object>(obj: T): T {
  const out = Object.create(null);
  for (const key of Object.keys(obj)) out[key] = (obj as any)[key];
  return out;
}

function detectVersion(schema: JSONSchema.JSONSchema, defaultTarget?: JSONSchemaVersion): JSONSchemaVersion {
  const $schema = schema.$schema;

  if ($schema === "https://json-schema.org/draft/2020-12/schema") {
    return "draft-2020-12";
  }
  if ($schema === "http://json-schema.org/draft-07/schema#") {
    return "draft-7";
  }
  if ($schema === "http://json-schema.org/draft-04/schema#") {
    return "draft-4";
  }

  // Use defaultTarget if provided, otherwise default to draft-2020-12
  return defaultTarget ?? "draft-2020-12";
}

// Positional schemas constrain the elements that are present; only minItems makes them required.
function applyMinItems(items: ZodType[], minItems: number): ZodType[] {
  return items.map((item, index) => (index < minItems ? item : _schemas.optional(item)));
}

// Inverse of the encoding applied to $ref pointer segments in to-json-schema.ts. Per RFC 6901 the `~1` replacement must run before `~0`.
function decodeJSONPointerSegment(segment: string): string {
  return segment.replace(/~1/g, "/").replace(/~0/g, "~");
}

function resolveRef(ref: string, ctx: ConversionContext): JSONSchema.JSONSchema | boolean {
  if (!ref.startsWith("#")) {
    throw new Error("External $ref is not supported, only local refs (#/...) are allowed");
  }

  const pointer = ref.slice(1);
  // a plain-name fragment ("#foo") is an anchor, not a JSON Pointer
  if (pointer !== "" && !pointer.startsWith("/")) {
    throw new Error(`Reference not found: ${ref}`);
  }

  // walk every segment, so a pointer into a definition reaches the subschema it names rather than the definition
  let target: unknown = ctx.rootSchema;
  for (const segment of pointer.split("/").filter(Boolean)) {
    const key = decodeJSONPointerSegment(segment);
    if (typeof target !== "object" || target === null || !Object.prototype.hasOwnProperty.call(target, key)) {
      throw new Error(`Reference not found: ${ref}`);
    }
    target = (target as Record<string, unknown>)[key];
  }

  if (typeof target === "boolean" || (typeof target === "object" && target !== null && !Array.isArray(target))) {
    return target as JSONSchema.JSONSchema | boolean;
  }
  throw new Error(`Reference not found: ${ref}`);
}

function checkExtraRequired(value: unknown, issues: any[], keys: string[]): void {
  for (const key of keys) {
    if (!Object.prototype.hasOwnProperty.call(value, key)) {
      issues.push({
        code: "custom",
        message: `Required property "${key}" is missing`,
        input: value,
        path: [key],
        continue: true,
      });
    }
  }
}

/**
 * Enforces the keywords that constrain an object's own keys — `propertyNames`,
 * `minProperties`, `maxProperties`, and raw-input `required` keys — before `objectSchema` runs.
 * The guard has to see the raw input: an object parse drops `__proto__`, strips unrecognized keys,
 * and can add keys from a property `default`, so its output is not the set of names the instance
 * actually carried.
 */
function checkObjectGuards(
  objectSchema: ZodType,
  guards: {
    keySchema?: ZodType | undefined;
    minProperties?: number | undefined;
    maxProperties?: number | undefined;
    extraRequired?: string[] | undefined;
  }
): ZodType {
  // An identity transform, not z.any(), so `toJSONSchema` reports the object on both the input and the output side of the pipe.
  const guard = z
    .transform((value: unknown) => value)
    .check((payload) => {
      const value = payload.value;
      if (typeof value !== "object" || value === null || Array.isArray(value)) return;
      const keys = Object.getOwnPropertyNames(value);
      if (guards.extraRequired) {
        checkExtraRequired(value, payload.issues, guards.extraRequired);
      }
      if (guards.minProperties !== undefined && keys.length < guards.minProperties) {
        payload.issues.push({
          origin: "object",
          code: "too_small",
          minimum: guards.minProperties,
          inclusive: true,
          message: `Too small: expected object to have >=${guards.minProperties} properties`,
          input: value,
          inst: objectSchema,
          continue: true,
        });
      }
      if (guards.maxProperties !== undefined && keys.length > guards.maxProperties) {
        payload.issues.push({
          origin: "object",
          code: "too_big",
          maximum: guards.maxProperties,
          inclusive: true,
          message: `Too big: expected object to have <=${guards.maxProperties} properties`,
          input: value,
          inst: objectSchema,
          continue: true,
        });
      }
      if (guards.keySchema) {
        for (const key of keys) {
          const result = guards.keySchema.safeParse(key);
          if (result.success) continue;
          payload.issues.push({
            code: "invalid_key",
            origin: "record",
            issues: result.error.issues,
            input: key,
            path: [key],
            continue: true,
          });
        }
      }
    });
  return guard.pipe(objectSchema);
}

function internKey(intern: Map<string, number>, key: string): number {
  let id = intern.get(key);
  if (id === undefined) {
    id = intern.size;
    intern.set(key, id);
  }
  return id;
}

/**
 * Hash-consed structural equality ID for `uniqueItems`: interns each node's shallow descriptor so
 * shared-reference DAGs resolve in O(V+E) time and memory. `null` means "never equal to anything"
 * — a cycle or a NaN, neither of which JSON can express.
 */
function canonicalId(
  value: unknown,
  seen: Set<object>,
  intern: Map<string, number>,
  memo: Map<unknown, number | null>
): number | null {
  if (value === null) return internKey(intern, "z");
  const type = typeof value;
  if (type === "symbol" || type === "function") {
    let id = memo.get(value);
    if (id === undefined) {
      id = internKey(intern, `y${memo.size}`);
      memo.set(value, id);
    }
    return id;
  }
  if (type !== "object") {
    if (type === "number" && Number.isNaN(value)) return null;
    const raw = String(value);
    return internKey(intern, `${type[0]}${raw.length}:${raw}`);
  }
  const obj = value as object;
  if (memo.has(obj)) return memo.get(obj)!;
  if (seen.has(obj)) return null;
  seen.add(obj);
  let id: number | null = null;
  try {
    if (Array.isArray(obj)) {
      const parts: number[] = [];
      for (const item of obj) {
        const child = canonicalId(item, seen, intern, memo);
        if (child === null) {
          memo.set(obj, null);
          return null;
        }
        parts.push(child);
      }
      id = internKey(intern, `a${parts.length}:[${parts.join(",")}]`);
    } else {
      const keys = Object.keys(obj).sort();
      const parts: string[] = [];
      for (const k of keys) {
        const child = canonicalId((obj as any)[k], seen, intern, memo);
        if (child === null) {
          memo.set(obj, null);
          return null;
        }
        parts.push(`${k.length}:${k}=${child}`);
      }
      id = internKey(intern, `o${parts.length}:{${parts.join(",")}}`);
    }
    memo.set(obj, id);
    return id;
  } finally {
    seen.delete(obj);
  }
}

// keywords whose value is a schema or an array of them
const SCHEMA_KEYWORDS = /*@__PURE__*/ new Set([
  "items",
  "prefixItems",
  "additionalItems",
  "additionalProperties",
  "contains",
  "propertyNames",
  "not",
  "if",
  "then",
  "else",
  "allOf",
  "anyOf",
  "oneOf",
  "unevaluatedItems",
  "unevaluatedProperties",
  "contentSchema",
]);

// keywords whose value maps names to schemas. draft-7 `dependencies` also allows an array of property names, which holds no schema to walk
const SCHEMA_MAP_KEYWORDS = /*@__PURE__*/ new Set([
  "properties",
  "patternProperties",
  "dependentSchemas",
  "dependencies",
  "$defs",
  "definitions",
]);

/**
 * True when a subschema holds a `$ref` anywhere a schema can appear. Only those positions are
 * walked: `$ref` under `default` or an `x-` annotation is instance data with an ordinary key, and
 * reading it as a reference would drop a constraint that resolves perfectly well.
 */
function containsRef(value: unknown): boolean {
  if (typeof value !== "object" || value === null) return false;
  if (Array.isArray(value)) return value.some(containsRef);
  if (Object.prototype.hasOwnProperty.call(value, "$ref") && typeof (value as any).$ref === "string") return true;
  return Object.entries(value).some(([key, sub]) => {
    if (SCHEMA_KEYWORDS.has(key)) return containsRef(sub);
    if (!SCHEMA_MAP_KEYWORDS.has(key) || typeof sub !== "object" || sub === null) return false;
    return Object.values(sub).some(containsRef);
  });
}

function plural(n: number): string {
  return n === 1 ? "element" : "elements";
}

/**
 * Enforces `uniqueItems` and the `contains` family before `arraySchema` runs, for the same reason
 * `checkObjectGuards` runs pre-pipe: an item parse can apply a nested `default`, so the parsed
 * array is not the instance the keywords are defined over. A guard issue aborts the pipe, so
 * `minItems`/`maxItems` are not also reported on the same parse — instance correctness is worth
 * more than co-reporting two issues.
 */
function checkArrayGuards(
  arraySchema: ZodType,
  guards: {
    uniqueItems?: boolean | undefined;
    containsSchema?: ZodType | undefined;
    minContains?: number | undefined;
    maxContains?: number | undefined;
  }
): ZodType {
  // An identity transform, not z.any(), so `toJSONSchema` reports the array on both the input and the output side of the pipe.
  const guard = z
    .transform((value: unknown) => value)
    .check((payload) => {
      const items = payload.value;
      if (!Array.isArray(items)) return;
      if (guards.uniqueItems === true) {
        const firstSeen = new Map<number, number>();
        const intern = new Map<string, number>();
        const memo = new Map<unknown, number | null>();
        const seen = new Set<object>();
        for (let i = 0; i < items.length; i++) {
          const id = canonicalId(items[i], seen, intern, memo);
          if (id === null) continue;
          const first = firstSeen.get(id);
          if (first === undefined) {
            firstSeen.set(id, i);
            continue;
          }
          payload.issues.push({
            code: "custom",
            message: `Array items must be unique: element at index ${i} duplicates the one at index ${first}`,
            input: items,
            path: [i],
            continue: true,
          });
        }
      }
      if (guards.containsSchema) {
        const minContains = guards.minContains ?? 1;
        // one past the ceiling already proves the failure, and nothing above it changes the verdict
        const ceiling = guards.maxContains !== undefined ? guards.maxContains + 1 : Number.POSITIVE_INFINITY;
        let matches = 0;
        for (const item of items) {
          if (guards.containsSchema.safeParse(item).success && ++matches >= ceiling) break;
        }
        if (matches < minContains) {
          // the scan ran to the end, so this count is exact
          payload.issues.push({
            code: "custom",
            message: `Array must contain at least ${minContains} matching ${plural(minContains)}; found ${matches}`,
            input: items,
            continue: true,
          });
        }
        if (guards.maxContains !== undefined && matches > guards.maxContains) {
          payload.issues.push({
            code: "custom",
            message: `Array must contain at most ${guards.maxContains} matching ${plural(guards.maxContains)}`,
            input: items,
            continue: true,
          });
        }
      }
    });
  return guard.pipe(arraySchema);
}

function getTupleRest(restSchema: JSONSchema._JSONSchema | undefined, ctx: ConversionContext): ZodType | undefined {
  if (restSchema === false) {
    return undefined;
  }
  if (restSchema === undefined || restSchema === true) {
    return z.any();
  }
  return convertSchema(restSchema, ctx);
}

// the RFC 3339 full-time keyword, narrower than `z.iso.time()`; local because sharing it via `timeSource` pins that builder into every bundle (+139 B gzipped on a mini `z.boolean()`)
const fullTime = /^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;

// prefer Unicode mode for \p{...} and astral ranges, falling back to flagless for Annex B patterns
function compilePattern(pattern: string): RegExp {
  try {
    return new RegExp(pattern, "u");
  } catch {
    return new RegExp(pattern);
  }
}

const STRING_ASSERTION_KEYS = ["minLength", "maxLength", "pattern", "format"] as const;
const NUMBER_ASSERTION_KEYS = ["minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum", "multipleOf"] as const;
const OBJECT_ASSERTION_KEYS = [
  "properties",
  "required",
  "patternProperties",
  "propertyNames",
  "minProperties",
  "maxProperties",
] as const;
const ARRAY_ASSERTION_KEYS = ["items", "prefixItems", "additionalItems", "minItems", "maxItems", "contains"] as const;

function hasAnyKey(schema: JSONSchema.JSONSchema, keys: readonly string[]): boolean {
  for (let i = 0; i < keys.length; i++) {
    if (schema[keys[i]!] !== undefined) return true;
  }
  return false;
}

function guardDomain(
  base: ZodType,
  matchesType: (value: unknown) => boolean,
  domainSchema: ZodType,
  applyOutput = false
): ZodType {
  // identity transform pipe keeps io:input pointing to base while delegating optin preserves requiredness and target defaults
  const guard = z
    .transform((value: unknown) => value)
    .check((payload) => {
      if (!matchesType(payload.value)) return;
      const result = domainSchema.safeParse(payload.value);
      if (result.success) {
        if (applyOutput) payload.value = result.data;
      } else {
        for (const iss of result.error.issues) {
          payload.issues.push({ ...iss, continue: true } as any);
        }
      }
    });
  let resolvingOptin = false;
  // override on guard._zod so clones of the outer pipe (.describe/.meta/.refine) keep delegating optin to base
  defineLazy(guard._zod, "optin", () => {
    if (resolvingOptin) return undefined;
    resolvingOptin = true;
    try {
      return base._zod.optin;
    } finally {
      resolvingOptin = false;
    }
  });
  return guard.pipe(base);
}

function resolveRefSchema(refPath: string, ctx: ConversionContext): ZodType {
  if (ctx.refs?.has(refPath)) {
    return ctx.refs.get(refPath)!;
  }
  if (ctx.processing?.has(refPath)) {
    return z.lazy(() => {
      if (!ctx.refs?.has(refPath)) {
        throw new Error(`Circular reference not resolved: ${refPath}`);
      }
      return ctx.refs.get(refPath)!;
    });
  }
  let processing = ctx.processing;
  if (!processing) {
    processing = new Set();
    ctx.processing = processing;
  }
  processing.add(refPath);
  const resolved = resolveRef(refPath, ctx);
  const refSchema = convertSchema(resolved, ctx);
  let refs = ctx.refs;
  if (!refs) {
    refs = new Map();
    ctx.refs = refs;
  }
  refs.set(refPath, refSchema);
  processing.delete(refPath);
  return refSchema;
}

const TYPE_CHECKS: Record<string, (value: unknown) => boolean> = {
  string: (v) => typeof v === "string",
  number: (v) => typeof v === "number",
  integer: (v) => typeof v === "number" && Number.isInteger(v),
  boolean: (v) => typeof v === "boolean",
  null: (v) => v === null,
  array: (v) => Array.isArray(v),
  object: (v) => typeof v === "object" && v !== null && !Array.isArray(v),
};

function isJsonPrimitive(value: unknown): value is string | number | boolean | null {
  return value === null || typeof value !== "object";
}

function jsonEquals(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || a === null || typeof b !== "object" || b === null) return false;
  if (Array.isArray(b)) {
    if (!Array.isArray(a) || a.length !== b.length) return false;
    for (let i = 0; i < b.length; i++) {
      if (!jsonEquals(a[i], b[i])) return false;
    }
    return true;
  }
  if (Array.isArray(a)) return false;
  const proto = Object.getPrototypeOf(a);
  if (proto !== null && Object.getPrototypeOf(proto) !== null) return false;
  const keysB = Object.keys(b);
  const keysA = Object.keys(a);
  if (keysA.length !== keysB.length) return false;
  for (const k of keysB) {
    if (!Object.prototype.propertyIsEnumerable.call(a, k) || !jsonEquals((a as any)[k], (b as any)[k])) return false;
  }
  return true;
}

function allMatchJsonType(values: unknown[], type: string | string[]): boolean {
  if (!Array.isArray(type)) {
    if (!Object.prototype.hasOwnProperty.call(TYPE_CHECKS, type)) return false;
    const check = TYPE_CHECKS[type]!;
    for (let i = 0; i < values.length; i++) {
      if (!check(values[i])) return false;
    }
    return true;
  }
  if (type.length === 0) return false;
  for (let i = 0; i < type.length; i++) {
    if (!Object.prototype.hasOwnProperty.call(TYPE_CHECKS, type[i]!)) return false;
  }
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    let matched = false;
    for (let j = 0; j < type.length; j++) {
      if (TYPE_CHECKS[type[j]!]!(v)) {
        matched = true;
        break;
      }
    }
    if (!matched) return false;
  }
  return true;
}

function hasAssertionKeywords(schema: JSONSchema.JSONSchema): boolean {
  return (
    hasAnyKey(schema, STRING_ASSERTION_KEYS) ||
    hasAnyKey(schema, NUMBER_ASSERTION_KEYS) ||
    hasAnyKey(schema, OBJECT_ASSERTION_KEYS) ||
    (schema.additionalProperties !== undefined && schema.additionalProperties !== true) ||
    hasAnyKey(schema, ARRAY_ASSERTION_KEYS) ||
    schema.uniqueItems === true
  );
}

function isOpenAPI30NullEnum(schema: JSONSchema.JSONSchema, ctx: ConversionContext): boolean {
  return (
    ctx.version === "openapi-3.0" &&
    schema.nullable === true &&
    schema.const === undefined &&
    Array.isArray(schema.enum) &&
    schema.enum.length === 1 &&
    schema.enum[0] === null &&
    !hasAssertionKeywords(schema)
  );
}

function convertConst(value: unknown): ZodType {
  if (isJsonPrimitive(value)) {
    return z.literal(value);
  }
  return z.any().check((payload) => {
    if (!jsonEquals(payload.value, value)) {
      payload.issues.push({
        code: "custom",
        message: `Invalid input: expected ${JSON.stringify(value)}`,
        input: payload.value,
      });
    }
  });
}

function convertEnum(enumValues: unknown[]): ZodType {
  if (enumValues.length === 0) {
    return z.never();
  }
  if (enumValues.length === 1) {
    return convertConst(enumValues[0]!);
  }
  let allStrings = true;
  let hasNonPrimitive = false;
  for (let i = 0; i < enumValues.length; i++) {
    const v = enumValues[i];
    if (typeof v !== "string") {
      allStrings = false;
      if (!isJsonPrimitive(v)) {
        hasNonPrimitive = true;
        break;
      }
    }
  }
  if (hasNonPrimitive) {
    return z.any().check((payload) => {
      if (!enumValues.some((v) => jsonEquals(payload.value, v))) {
        payload.issues.push({
          code: "custom",
          message: `Invalid option: expected one of ${enumValues.map((v) => JSON.stringify(v)).join(" | ")}`,
          input: payload.value,
        });
      }
    });
  }
  if (allStrings) {
    return z.enum(enumValues as [string, ...string[]]);
  }
  const literalSchemas = enumValues.map((v) => z.literal(v as string | number | boolean | null));
  return z.union(literalSchemas as unknown as [ZodType, ZodType, ...ZodType[]]);
}

function applyTypelessAssertions(
  base: ZodType,
  schema: JSONSchema.JSONSchema,
  ctx: ConversionContext,
  applyOutput = false
): ZodType {
  const hasStr = hasAnyKey(schema, STRING_ASSERTION_KEYS);
  const hasNum = hasAnyKey(schema, NUMBER_ASSERTION_KEYS);
  const hasObj =
    hasAnyKey(schema, OBJECT_ASSERTION_KEYS) ||
    (schema.additionalProperties !== undefined && schema.additionalProperties !== true);
  const hasArr = hasAnyKey(schema, ARRAY_ASSERTION_KEYS) || schema.uniqueItems === true;
  if (!hasStr && !hasNum && !hasObj && !hasArr) {
    return base;
  }

  const siblingBase: JSONSchema.JSONSchema = nullCopy(schema);
  delete siblingBase.$ref;
  delete siblingBase.not;
  delete siblingBase.enum;
  delete siblingBase.const;

  let result = base;
  // typeless assertions only constrain values of their own JSON type
  if (hasStr)
    result = guardDomain(
      result,
      TYPE_CHECKS.string!,
      convertBaseSchema(Object.assign(nullCopy(siblingBase), { type: "string" }), ctx),
      applyOutput
    );
  if (hasNum)
    result = guardDomain(
      result,
      TYPE_CHECKS.number!,
      convertBaseSchema(Object.assign(nullCopy(siblingBase), { type: "number" }), ctx),
      applyOutput
    );
  if (hasObj)
    result = guardDomain(
      result,
      TYPE_CHECKS.object!,
      convertBaseSchema(Object.assign(nullCopy(siblingBase), { type: "object" }), ctx),
      applyOutput
    );
  if (hasArr)
    result = guardDomain(
      result,
      TYPE_CHECKS.array!,
      convertBaseSchema(Object.assign(nullCopy(siblingBase), { type: "array" }), ctx),
      applyOutput
    );
  return result;
}

function applyRefSiblings(refSchema: ZodType, schema: JSONSchema.JSONSchema, ctx: ConversionContext): ZodType {
  let result = refSchema;
  if (schema.enum !== undefined) {
    result = guardDomain(result, () => true, convertEnum(schema.enum));
  }
  if (schema.const !== undefined) {
    result = guardDomain(result, () => true, convertConst(schema.const));
  }
  if (schema.type !== undefined) {
    const typed: JSONSchema.JSONSchema = nullCopy(schema);
    delete typed.$ref;
    delete typed.not;
    delete typed.enum;
    delete typed.const;
    return guardDomain(result, () => true, convertBaseSchema(typed, ctx));
  }
  return applyTypelessAssertions(result, schema, ctx);
}

function convertBaseSchema(schema: JSONSchema.JSONSchema, ctx: ConversionContext): ZodType {
  // pre-2019-09 drafts ignore every sibling keyword alongside $ref
  if (schema.$ref && ctx.version !== "draft-2020-12") {
    return resolveRefSchema(schema.$ref, ctx);
  }

  const required = schema.required;
  if (required !== undefined) {
    if (!Array.isArray(required)) {
      throw new Error("required must be an array of strings");
    }
    for (let i = 0; i < required.length; i++) {
      if (typeof required[i] !== "string") {
        throw new Error("required must be an array of strings");
      }
    }
  }
  if (schema.enum !== undefined && !Array.isArray(schema.enum)) {
    throw new Error("enum must be an array");
  }

  // Handle unsupported features
  if (
    ctx.version === "draft-2020-12" &&
    Object.prototype.hasOwnProperty.call(schema, "$dynamicRef") &&
    schema.$dynamicRef !== undefined
  ) {
    throw new Error("$dynamicRef is not supported");
  }
  if (schema.not !== undefined) {
    // Special case: { not: {} } represents never
    if (isSchemaObject(schema.not) && Object.keys(schema.not).length === 0) {
      return z.never();
    }
    throw new Error("not is not supported in Zod (except { not: {} } for never)");
  }
  if (schema.unevaluatedItems !== undefined) {
    throw new Error("unevaluatedItems is not supported");
  }
  if (schema.unevaluatedProperties !== undefined) {
    throw new Error("unevaluatedProperties is not supported");
  }
  if (schema.if !== undefined || schema.then !== undefined || schema.else !== undefined) {
    throw new Error("Conditional schemas (if/then/else) are not supported");
  }
  if (schema.dependentSchemas !== undefined || schema.dependentRequired !== undefined) {
    throw new Error("dependentSchemas and dependentRequired are not supported");
  }

  // Handle $ref
  if (schema.$ref) {
    return applyRefSiblings(resolveRefSchema(schema.$ref, ctx), schema, ctx);
  }

  // Handle enum and const alongside any sibling type or assertion keywords
  if (schema.enum !== undefined || schema.const !== undefined) {
    if (isOpenAPI30NullEnum(schema, ctx)) {
      return z.null();
    }

    let candidates: unknown[];
    let valueSchema: ZodType;
    if (schema.const !== undefined) {
      if (schema.enum !== undefined && !schema.enum.some((v) => jsonEquals(schema.const, v))) {
        if (schema.type !== undefined) {
          const typed: JSONSchema.JSONSchema = nullCopy(schema);
          delete typed.enum;
          delete typed.const;
          convertBaseSchema(typed, ctx);
        } else if (hasAssertionKeywords(schema)) {
          applyTypelessAssertions(z.never(), schema, ctx);
        }
        return z.never();
      }
      candidates = [schema.const];
      valueSchema = convertConst(schema.const);
    } else {
      candidates = schema.enum!;
      valueSchema = convertEnum(candidates);
    }

    const hasExtra = hasAssertionKeywords(schema);
    if (schema.type !== undefined) {
      if (!hasExtra && allMatchJsonType(candidates, schema.type)) {
        return valueSchema;
      }
      const sibling: JSONSchema.JSONSchema = nullCopy(schema);
      delete sibling.enum;
      delete sibling.const;
      const siblingSchema = convertBaseSchema(sibling, ctx);
      return candidates.length === 0 ? z.never() : guardDomain(siblingSchema, () => true, valueSchema);
    }
    return hasExtra ? applyTypelessAssertions(valueSchema, schema, ctx) : valueSchema;
  }

  // Handle type
  const type = schema.type;

  if (Array.isArray(type)) {
    // Expand type array into anyOf union
    const typeSchemas = type.map((t) => {
      const typeSchema: JSONSchema.JSONSchema = Object.assign(nullCopy(schema), { type: t });
      return convertBaseSchema(typeSchema, ctx);
    });
    if (typeSchemas.length === 0) {
      return z.never();
    }
    if (typeSchemas.length === 1) {
      return typeSchemas[0]!;
    }
    return z.union(typeSchemas as [ZodType, ZodType, ...ZodType[]]);
  }

  if (type === undefined) {
    return applyTypelessAssertions(z.any(), schema, ctx, true);
  }

  let zodSchema: ZodType;

  switch (type) {
    case "string": {
      let fmt: core.$ZodCheck<string> | undefined;

      // Apply format using Zod format checks
      if (schema.format) {
        switch (schema.format) {
          case "email":
            fmt = z.email();
            break;
          case "idn-email":
            fmt = z.email({ pattern: idnEmail });
            break;
          case "uri":
          case "uri-reference":
            fmt = z.url();
            break;
          case "uuid":
          case "guid":
            fmt = z.uuid();
            break;
          case "date-time":
            fmt = z.iso.datetime({ offset: true });
            break;
          case "date":
            fmt = z.iso.date();
            break;
          case "time":
            fmt = z.regex(fullTime);
            break;
          case "duration":
            fmt = z.iso.duration();
            break;
          case "hostname":
            fmt = z.hostname();
            break;
          case "ipv4":
            fmt = z.ipv4();
            break;
          case "ipv6":
            fmt = z.ipv6();
            break;
          case "mac":
            fmt = z.mac();
            break;
          case "cidr":
            fmt = z.cidrv4();
            break;
          case "cidr-v6":
            fmt = z.cidrv6();
            break;
          case "base64":
            fmt = z.base64();
            break;
          case "base64url":
            fmt = z.base64url();
            break;
          case "e164":
            fmt = z.e164();
            break;
          case "credit_card":
            fmt = z.creditCard();
            break;
          case "iban":
            fmt = z.iban();
            break;
          case "jwt":
            fmt = z.jwt();
            break;
          case "emoji":
            fmt = z.emoji();
            break;
          case "nanoid":
            fmt = z.nanoid();
            break;
          case "cuid":
            fmt = z.cuid();
            break;
          case "cuid2":
            fmt = z.cuid2();
            break;
          case "ulid":
            fmt = z.ulid();
            break;
          case "xid":
            fmt = z.xid();
            break;
          case "ksuid":
            fmt = z.ksuid();
            break;
        }
        // Note: json-string format is not currently supported by Zod; custom formats are ignored
      }

      let checks: core.$ZodCheck<string>[] | undefined = fmt ? [fmt] : undefined;

      // Apply constraints
      if (typeof schema.minLength === "number") {
        checks = addCheck(checks, z.minLength(schema.minLength));
      }
      if (typeof schema.maxLength === "number") {
        checks = addCheck(checks, z.maxLength(schema.maxLength));
      }
      if (schema.pattern) {
        // JSON Schema patterns are not implicitly anchored (match anywhere in string)
        checks = addCheck(checks, z.regex(compilePattern(schema.pattern)));
      }

      zodSchema = checks ? new _schemas.ZodString({ type: "string", checks }) : z.string();
      break;
    }

    case "number":
    case "integer": {
      let checks: core.$ZodCheck<number>[] | undefined;
      if (type === "integer") checks = [_schemas.int()];

      // In draft-04, `exclusiveMinimum: true` makes the sibling `minimum` exclusive rather than an independent bound, so the inclusive `.min()` is skipped; emitting it too would be dominated by the exclusive check and report a second, weaker issue.
      if (typeof schema.minimum === "number" && schema.exclusiveMinimum !== true) {
        checks = addCheck(checks, _checks.gte(schema.minimum));
      }
      if (typeof schema.maximum === "number" && schema.exclusiveMaximum !== true) {
        checks = addCheck(checks, _checks.lte(schema.maximum));
      }
      if (typeof schema.exclusiveMinimum === "number") {
        checks = addCheck(checks, _checks.gt(schema.exclusiveMinimum));
      } else if (schema.exclusiveMinimum === true && typeof schema.minimum === "number") {
        checks = addCheck(checks, _checks.gt(schema.minimum));
      }
      if (typeof schema.exclusiveMaximum === "number") {
        checks = addCheck(checks, _checks.lt(schema.exclusiveMaximum));
      } else if (schema.exclusiveMaximum === true && typeof schema.maximum === "number") {
        checks = addCheck(checks, _checks.lt(schema.maximum));
      }
      if (typeof schema.multipleOf === "number") {
        checks = addCheck(checks, _checks.multipleOf(schema.multipleOf));
      }

      zodSchema = checks ? new _schemas.ZodNumber({ type: "number", checks }) : z.number();
      break;
    }

    case "boolean": {
      zodSchema = z.boolean();
      break;
    }

    case "null": {
      zodSchema = z.null();
      break;
    }

    case "object": {
      const shape: Record<string, ZodType> = {};
      const properties = schema.properties;
      const requiredSet = schema.required?.length ? new Set(schema.required) : undefined;

      const additionalSchema = isSchemaObject(schema.additionalProperties)
        ? convertSchema(schema.additionalProperties, ctx)
        : undefined;

      let shapeCount = 0;
      // Convert properties - mark optional ones
      if (properties) {
        const checkOwn = !ctx.cleanProto || !isSchemaObject(properties);
        for (const key in properties) {
          if (checkOwn && !Object.prototype.hasOwnProperty.call(properties, key)) continue;
          const propZodSchema = convertSchema(properties[key] as JSONSchema.JSONSchema, ctx);
          // If not in required array, make it optional. assignProp so a __proto__ key becomes an own property instead of hitting the inherited setter
          assignProp(shape, key, requiredSet?.has(key) ? propZodSchema : _schemas.optional(propZodSchema));
          shapeCount++;
        }
      }

      // Handle patternProperties
      const patternProps = schema.patternProperties;
      const patternKeys = patternProps ? Object.keys(patternProps) : undefined;
      if (patternKeys && patternKeys.length > 0) {
        // patternProperties: keys matching pattern must satisfy corresponding schema. Use loose records so non-matching keys pass through
        const looseRecords: ZodType[] = [];
        const patterns: RegExp[] = [];

        for (const pattern of patternKeys) {
          const patternValue = convertSchema(patternProps![pattern] as JSONSchema.JSONSchema, ctx);
          const regex = compilePattern(pattern);
          patterns.push(regex);
          const keySchema = new _schemas.ZodString({ type: "string", checks: [z.regex(regex)] });
          looseRecords.push(z.looseRecord(keySchema, patternValue));
        }

        // Build intersection: object schema + all pattern property records
        const schemasToIntersect: ZodType[] = [];
        if (shapeCount > 0) {
          // Use looseObject so patternProperties can validate additional keys
          schemasToIntersect.push(_schemas.looseObject(shape));
        }
        schemasToIntersect.push(...looseRecords);

        if (schemasToIntersect.length === 1) {
          zodSchema = schemasToIntersect[0]!;
        } else {
          // Chain intersections: (A & B) & C & D ...
          let result = z.intersection(schemasToIntersect[0]!, schemasToIntersect[1]!);
          for (let i = 2; i < schemasToIntersect.length; i++) {
            result = z.intersection(result, schemasToIntersect[i]!);
          }
          zodSchema = result;
        }

        // reject or validate keys neither declared in properties nor matched by patternProperties
        if (schema.additionalProperties === false || additionalSchema) {
          const propertyKeys = new Set(Object.keys(shape));
          const basePatternSchema = zodSchema;
          zodSchema = zodSchema.check((payload) => {
            if (!isPlainObject(payload.value)) return;
            const obj = payload.value as Record<string, unknown>;
            const unrecognized: string[] = [];
            for (const key of Object.keys(obj)) {
              if (propertyKeys.has(key)) continue;
              if (patterns.some((regex) => regex.test(key))) continue;
              if (additionalSchema) {
                const res = additionalSchema.safeParse(obj[key]);
                if (res.success) {
                  assignProp(obj, key, res.data);
                } else {
                  for (const iss of res.error.issues) {
                    payload.issues.push({ ...iss, path: [key, ...iss.path], continue: true } as any);
                  }
                }
              } else {
                unrecognized.push(key);
              }
            }
            if (unrecognized.length) {
              payload.issues.push({
                code: "unrecognized_keys",
                keys: unrecognized,
                input: payload.value,
                inst: basePatternSchema,
              });
            }
          });
        }
      } else {
        // Handle additionalProperties. In JSON Schema, additionalProperties defaults to true (allow any extra properties). In Zod, objects strip unknown keys by default, so construct strict/catchall/loose directly
        if (schema.additionalProperties === false) {
          zodSchema = _schemas.strictObject(shape);
        } else if (additionalSchema) {
          zodSchema = new _schemas.ZodObject(initShape({ type: "object", catchall: additionalSchema }, shape) as any);
        } else {
          zodSchema = _schemas.looseObject(shape);
        }
      }

      // propertyNames constrains key *names* only, and says nothing about which keys are required or how their values validate. Layering it on top of the result keeps properties/patternProperties/additionalProperties composing underneath. `true` allows every name, so it needs no guard.
      const propertyNamesObj = isSchemaObject(schema.propertyNames) ? schema.propertyNames : undefined;
      const hasKeyGuard = schema.propertyNames === false || propertyNamesObj !== undefined;
      const minProperties = typeof schema.minProperties === "number" ? schema.minProperties : undefined;
      const maxProperties = typeof schema.maxProperties === "number" ? schema.maxProperties : undefined;
      let extraRequired: string[] | undefined;
      if (requiredSet) {
        for (const k of requiredSet) {
          if (!properties || !Object.prototype.hasOwnProperty.call(properties, k)) {
            if (!extraRequired) extraRequired = [k];
            else extraRequired.push(k);
          }
        }
      }
      // strict mode strips extra keys and object parse strips `__proto__`, so only those cases need the pre-pipe raw-input guard
      const needsPrePipeGuard =
        hasKeyGuard ||
        minProperties !== undefined ||
        maxProperties !== undefined ||
        (extraRequired !== undefined && (schema.additionalProperties === false || extraRequired.includes("__proto__")));
      if (needsPrePipeGuard) {
        let keySchema: ZodType | undefined;
        if (hasKeyGuard) {
          // Keys are always strings, so a propertyNames subschema that omits `type` still constrains them — without this it would convert to z.any().
          const keyJSONSchema =
            propertyNamesObj && !Object.prototype.hasOwnProperty.call(propertyNamesObj, "type")
              ? { type: "string", ...propertyNamesObj }
              : schema.propertyNames;
          keySchema = convertSchema(keyJSONSchema as JSONSchema.JSONSchema, ctx);
        }
        zodSchema = checkObjectGuards(zodSchema, {
          keySchema,
          minProperties,
          maxProperties,
          extraRequired,
        });
      } else if (extraRequired !== undefined) {
        const missing = extraRequired;
        zodSchema = zodSchema.check((payload) => {
          if (typeof payload.value !== "object" || payload.value === null || Array.isArray(payload.value)) return;
          checkExtraRequired(payload.value, payload.issues, missing);
        });
      }
      break;
    }

    case "array": {
      // Check if this is a tuple (prefixItems or items as array)
      const prefixItems = schema.prefixItems;
      const items = schema.items;
      let lengthChecks: core.$ZodCheck<unknown[]>[] | undefined;
      if (typeof schema.minItems === "number") lengthChecks = [z.minLength(schema.minItems)];
      if (typeof schema.maxItems === "number") {
        if (!lengthChecks) lengthChecks = [z.maxLength(schema.maxItems)];
        else lengthChecks.push(z.maxLength(schema.maxItems));
      }

      if (prefixItems && Array.isArray(prefixItems)) {
        // Tuple with prefixItems (draft-2020-12)
        const minItems = typeof schema.minItems === "number" ? schema.minItems : 0;
        const tupleItems = prefixItems.map((item) => convertSchema(item as JSONSchema.JSONSchema, ctx));
        const positionalItems = applyMinItems(tupleItems, minItems);
        const rest = !Array.isArray(items) ? getTupleRest(items, ctx) : undefined;
        zodSchema = new _schemas.ZodTuple(
          lengthChecks
            ? {
                type: "tuple",
                items: positionalItems as [ZodType, ...ZodType[]],
                rest: rest ?? null,
                checks: lengthChecks,
              }
            : { type: "tuple", items: positionalItems as [ZodType, ...ZodType[]], rest: rest ?? null }
        );
      } else if (Array.isArray(items)) {
        // Tuple with items array (draft-7)
        const minItems = typeof schema.minItems === "number" ? schema.minItems : 0;
        const tupleItems = items.map((item) => convertSchema(item as JSONSchema.JSONSchema, ctx));
        const positionalItems = applyMinItems(tupleItems, minItems);
        const rest = getTupleRest(schema.additionalItems, ctx);
        zodSchema = new _schemas.ZodTuple(
          lengthChecks
            ? {
                type: "tuple",
                items: positionalItems as [ZodType, ...ZodType[]],
                rest: rest ?? null,
                checks: lengthChecks,
              }
            : { type: "tuple", items: positionalItems as [ZodType, ...ZodType[]], rest: rest ?? null }
        );
      } else {
        const element = items !== undefined ? convertSchema(items as JSONSchema.JSONSchema, ctx) : z.any();
        zodSchema = lengthChecks
          ? new _schemas.ZodArray({ type: "array", element, checks: lengthChecks })
          : z.array(element);
      }

      // minContains/maxContains only constrain anything when `contains` itself is present
      if (schema.uniqueItems === true || schema.contains !== undefined) {
        zodSchema = checkArrayGuards(zodSchema, {
          uniqueItems: schema.uniqueItems === true,
          containsSchema:
            schema.contains !== undefined ? convertSchema(schema.contains as JSONSchema.JSONSchema, ctx) : undefined,
          minContains: typeof schema.minContains === "number" ? schema.minContains : undefined,
          maxContains: typeof schema.maxContains === "number" ? schema.maxContains : undefined,
        });
      }

      break;
    }

    default:
      throw new Error(`Unsupported type: ${type}`);
  }

  return zodSchema;
}

function convertSchema(rawSchema: JSONSchema.JSONSchema | boolean, ctx: ConversionContext): ZodType {
  if (typeof rawSchema === "boolean") {
    return rawSchema ? z.any() : z.never();
  }
  if (!isSchemaObject(rawSchema)) {
    throw new Error("Invalid JSON Schema: expected a boolean or object");
  }
  const schema = ctx.cleanProto ? rawSchema : nullCopy(rawSchema);

  // Convert base schema first (ignoring composition keywords)
  let baseSchema = convertBaseSchema(schema, ctx);
  const baseIsNever = baseSchema._zod.def.type === "never";
  // pre-2019-09 drafts ignore every sibling keyword alongside $ref
  if (schema.$ref && ctx.version !== "draft-2020-12") {
    return baseSchema;
  }

  // Process composition keywords LAST (they can appear together)
  if (schema.anyOf !== undefined || schema.oneOf !== undefined || schema.allOf !== undefined) {
    let hasConstraint = Boolean(
      schema.type !== undefined ||
        schema.enum !== undefined ||
        schema.const !== undefined ||
        schema.$ref ||
        schema.not !== undefined ||
        hasAssertionKeywords(schema)
    );
    const combine = (next: ZodType) => {
      if (hasConstraint) {
        // JSON Schema composition evaluates each branch's key restrictions independently rather than reconciling them
        baseSchema = new _schemas.ZodIntersection({
          type: "intersection",
          left: baseSchema,
          right: next,
          independentKeys: true,
        }) as ZodType;
      } else {
        baseSchema = next;
        hasConstraint = true;
      }
    };

    // Handle anyOf - wrap base schema with union
    if (Array.isArray(schema.anyOf)) {
      const options = schema.anyOf.map((s) => convertSchema(s, ctx));
      combine(z.union(options as [ZodType, ZodType, ...ZodType[]]));
    }

    // Handle oneOf - exclusive union (exactly one must match)
    if (Array.isArray(schema.oneOf)) {
      const options = schema.oneOf.map((s) => convertSchema(s, ctx));
      combine(z.xor(options as [ZodType, ZodType, ...ZodType[]]));
    }

    // Handle allOf - wrap base schema with intersection
    if (Array.isArray(schema.allOf)) {
      for (let i = 0; i < schema.allOf.length; i++) {
        combine(convertSchema(schema.allOf[i]!, ctx));
      }
    }
  }

  let carriedMeta: { const?: unknown; enum?: unknown[] } | undefined;
  if (
    (schema.const !== undefined || schema.enum !== undefined) &&
    schema.$ref === undefined &&
    !baseIsNever &&
    !isOpenAPI30NullEnum(schema, ctx)
  ) {
    if (schema.const !== undefined) {
      const hasExtra = hasAssertionKeywords(schema);
      if (
        !isJsonPrimitive(schema.const) ||
        (schema.type !== undefined && (hasExtra || !allMatchJsonType([schema.const], schema.type)))
      ) {
        carriedMeta = { const: cloneJSON(schema.const) };
      }
    } else if (schema.enum !== undefined) {
      const hasExtra = hasAssertionKeywords(schema);
      let hasNonPrim = false;
      for (let i = 0; i < schema.enum.length; i++) {
        if (!isJsonPrimitive(schema.enum[i])) {
          hasNonPrim = true;
          break;
        }
      }
      if (hasNonPrim || (schema.type !== undefined && (hasExtra || !allMatchJsonType(schema.enum, schema.type)))) {
        carriedMeta = { enum: cloneJSON(schema.enum) as unknown[] };
      }
    }
  }

  // Handle nullable (OpenAPI 3.0)
  if (schema.nullable === true && ctx.version === "openapi-3.0") {
    // attach carried const/enum before nullable so nullableProcessor and openapiNullable keep null valid
    if (carriedMeta) {
      ctx.registry.add(baseSchema, carriedMeta);
      carriedMeta = undefined;
    }
    baseSchema = z.nullable(baseSchema);
  }

  // Handle readOnly
  if (schema.readOnly === true) {
    baseSchema = z.readonly(baseSchema);
  }

  // Apply `default` so it wraps the fully-composed schema. This ensures `parse(undefined) -> default` works regardless of which branch of `convertBaseSchema` produced the inner schema (enum/const/not/typed/etc.).
  if (schema.default !== undefined) {
    baseSchema = _schemas._default(baseSchema, schema.default as any);
  }

  // collect non-description annotation metadata in one pass over own enumerable keys
  let extraMeta: Record<string, unknown> | undefined;
  for (const key in schema) {
    if (NON_METADATA_KEYS.has(key)) continue;
    extraMeta = putMeta(extraMeta, key, (schema as any)[key]);
  }

  // `propertyNames` and `contains` are enforced by a guard, which `toJSONSchema` cannot infer, so the original keyword is carried as metadata to keep the round-trip lossless. Only where it was actually applied: on any other type it is inert, and on a `$ref` the metadata would land on the target every reference shares. A carried subschema is copied verbatim while the root `$defs` stay behind, so one holding a `$ref` is dropped rather than emitted as a dangling reference.
  if (schema.type === "object" && schema.$ref === undefined) {
    if (
      (typeof schema.propertyNames === "boolean" || isSchemaObject(schema.propertyNames)) &&
      !containsRef(schema.propertyNames)
    ) {
      extraMeta = putMeta(extraMeta, "propertyNames", schema.propertyNames);
    }
    if (schema.minProperties !== undefined) extraMeta = putMeta(extraMeta, "minProperties", schema.minProperties);
    if (schema.maxProperties !== undefined) extraMeta = putMeta(extraMeta, "maxProperties", schema.maxProperties);
    const req = schema.required;
    if (Array.isArray(req) && req.length > 0) {
      const props = schema.properties;
      let hasExtraReq = !props;
      if (!hasExtraReq) {
        for (let i = 0; i < req.length; i++) {
          if (!Object.prototype.hasOwnProperty.call(props, req[i]!)) {
            hasExtraReq = true;
            break;
          }
        }
      }
      if (hasExtraReq) extraMeta = putMeta(extraMeta, "required", [...new Set(req)]);
    }
  } else if (schema.type === "array" && schema.$ref === undefined) {
    if (schema.contains !== undefined && !containsRef(schema.contains)) {
      extraMeta = putMeta(extraMeta, "contains", schema.contains);
    }
    if (schema.uniqueItems !== undefined) extraMeta = putMeta(extraMeta, "uniqueItems", schema.uniqueItems);
    if (schema.minContains !== undefined) extraMeta = putMeta(extraMeta, "minContains", schema.minContains);
    if (schema.maxContains !== undefined) extraMeta = putMeta(extraMeta, "maxContains", schema.maxContains);
  }
  if (carriedMeta) {
    if (!extraMeta) {
      extraMeta = carriedMeta;
    } else {
      if (Object.prototype.hasOwnProperty.call(carriedMeta, "const")) {
        assignProp(extraMeta, "const", carriedMeta.const);
      }
      if (Object.prototype.hasOwnProperty.call(carriedMeta, "enum")) {
        assignProp(extraMeta, "enum", carriedMeta.enum);
      }
    }
  }

  if (extraMeta) {
    ctx.registry.add(baseSchema, extraMeta);
  }

  // Apply description last. `.describe()` clones the schema and sets `_zod.parent` on the clone, so registry lookups on the returned reference still resolve `extraMeta` via parent inheritance.
  if (schema.description) {
    baseSchema = baseSchema.describe(schema.description);
  }

  return baseSchema;
}

/**
 * Converts a JSON Schema to a Zod schema. This function should be considered semi-experimental. It's behavior is liable to change. */
export function fromJSONSchema(schema: JSONSchema.JSONSchema | boolean, params?: FromJSONSchemaParams): ZodType {
  // Handle boolean schemas
  if (typeof schema === "boolean") {
    return schema ? z.any() : z.never();
  }

  // Normalize input via a JSON-equivalent clone. This guarantees the converter walks a plain, finite, JSON-valid object graph: cyclic inputs fail here, getter/Proxy-based properties are materialized into static values, and class instances collapse to plain objects.
  let normalized: JSONSchema.JSONSchema;
  try {
    const cloned = cloneJSON(schema);
    if (cloned === undefined) throw new TypeError();
    normalized = cloned as JSONSchema.JSONSchema;
  } catch {
    throw new Error("fromJSONSchema input is not valid JSON (possibly cyclic); use $defs/$ref for recursive schemas");
  }

  if (!isSchemaObject(normalized)) {
    throw new Error("Invalid JSON Schema: expected a boolean or object");
  }

  const cleanProto = !params?.registry && isCleanObjectProto();
  const version = detectVersion(cleanProto ? normalized : nullCopy(normalized), params?.defaultTarget);

  const ctx: ConversionContext = {
    version,
    refs: undefined,
    processing: undefined,
    rootSchema: normalized,
    registry: params?.registry ?? globalRegistry,
    cleanProto,
  };

  return convertSchema(normalized, ctx);
}
