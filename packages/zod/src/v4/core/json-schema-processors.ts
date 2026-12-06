import type * as checks from "./checks.js";
import type * as JSONSchema from "./json-schema.js";
import * as regexes from "./regexes.js";
import type { $ZodRegistry } from "./registries.js";
import { base64Charset, base64urlCharset } from "./schemas.js";
import type * as schemas from "./schemas.js";
import {
  BUILTIN_PROC,
  NOOP_OVERRIDE,
  type ProcessParams,
  type Processor,
  type RegistryToJSONSchemaParams,
  type Seen,
  type ToJSONSchemaContext,
  type ToJSONSchemaParams,
  type ZodStandardJSONSchemaPayload,
  extractDefs,
  finalize,
  handleUnrepresentable,
  initializeContext,
  processChild,
  processSchema,
} from "./to-json-schema.js";
import { BIGINT_FORMAT_RANGES, NUMBER_FORMAT_RANGES, assignProp, getEnumValues } from "./util.js";

// mark built-in processors so processSchema can skip path cloning and redundant JSON round-trips on clean one-shot trees
const builtin = <T extends schemas.$ZodType>(fn: Processor<T>): Processor<T> => {
  (fn as { [BUILTIN_PROC]?: 1 })[BUILTIN_PROC] = 1;
  return fn;
};

type ProcessorCtx = ToJSONSchemaContext & {
  _hasAnyOf?: boolean | undefined;
  _needsClone?: boolean | undefined;
};

function checkJsonNum(ctx: ToJSONSchemaContext, v: number): void {
  if (!Number.isFinite(v) || Object.is(v, -0)) (ctx as ProcessorCtx)._needsClone = true;
}

// ==================== CHECK AGGREGATION ====================

// constraint metadata comes from folding `def.checks` here, not from trusting `_zod.bag`: the bag is written by each check's own `onattach` in chain order, which has repeatedly produced order-dependent and lossy values (#6550). runtime checks are a conjunction, so every merge below is the conjunction's — tightest bound wins, patterns union, divisors collect, mime lists intersect
type Bound = number | bigint | Date;

interface CheckAggregate<N extends Bound = Bound> {
  minimum?: N;
  maximum?: N;
  exclusiveMinimum?: N;
  exclusiveMaximum?: N;
  multipleOf?: number[];
  format?: string;
  formatPattern?: RegExp | undefined;
  // ORed across formats: any integer format keeps the conjunction integer, whatever format lands last
  isInt?: boolean;
  patterns?: Set<RegExp>;
  mime?: string[];
  contentEncoding?: string;
  // a datetime that drops the offset or the seconds accepts what `date-time` forbids, so the keyword is withheld
  laxFormat?: boolean;
}

const narrowMin = (agg: CheckAggregate, key: "minimum" | "exclusiveMinimum", value: Bound): void => {
  if (agg[key] === undefined || value > agg[key]) agg[key] = value;
};
const narrowMax = (agg: CheckAggregate, key: "maximum" | "exclusiveMaximum", value: Bound): void => {
  if (agg[key] === undefined || value < agg[key]) agg[key] = value;
};
const narrowBoth = (agg: CheckAggregate, value: number): void => {
  narrowMin(agg, "minimum", value);
  narrowMax(agg, "maximum", value);
};
const addDivisor = (agg: CheckAggregate, value: number): void => {
  if (!agg.multipleOf) agg.multipleOf = [];
  if (!agg.multipleOf.includes(value)) agg.multipleOf.push(value);
};
const addPattern = (agg: CheckAggregate, pattern: RegExp): void => {
  if (!agg.patterns) agg.patterns = new Set();
  agg.patterns.add(pattern);
};
const intersectMime = (agg: CheckAggregate, mime: string[]): void => {
  agg.mime = agg.mime ? agg.mime.filter((m) => mime.includes(m)) : [...mime];
};
// last-wins, matching the bag's historical write order; the flag keeps an integer format from being lost to a later float one
const setFormat = (agg: CheckAggregate, format: string, pattern?: RegExp): void => {
  agg.format = format;
  agg.formatPattern = pattern;
  agg.laxFormat = false;
  if (format.includes("int")) agg.isInt = true;
};

function applyLengthCheck(agg: CheckAggregate, chDef: any): boolean {
  switch (chDef.check) {
    case "min_length":
    case "min_size":
      narrowMin(agg, "minimum", chDef.minimum);
      return true;
    case "max_length":
    case "max_size":
      narrowMax(agg, "maximum", chDef.maximum);
      return true;
    case "length_equals":
      narrowBoth(agg, chDef.length);
      return true;
    case "size_equals":
      narrowBoth(agg, chDef.size);
      return true;
    default:
      return false;
  }
}

function applyStringCheck(agg: CheckAggregate, chDef: any, ch: checks.$ZodCheck): boolean {
  if (chDef.check === "string_format") {
    // includes/starts_with/ends_with carry only a pattern
    if ((ch._zod as any).traits.has("$ZodCheckStringFormat")) setFormat(agg, chDef.format, chDef.pattern);
    if (chDef.pattern) addPattern(agg, chDef.pattern);
    if (chDef.format === "base64" || chDef.format === "base64url") agg.contentEncoding = chDef.format;
    if (chDef.local || chDef.precision === -1) agg.laxFormat = true;
    return true;
  }
  return applyLengthCheck(agg, chDef);
}

function applyCheck(agg: CheckAggregate, chDef: any, ch: checks.$ZodCheck): boolean {
  switch (chDef.check) {
    case "greater_than":
      narrowMin(agg, chDef.inclusive ? "minimum" : "exclusiveMinimum", chDef.value);
      break;
    case "less_than":
      narrowMax(agg, chDef.inclusive ? "maximum" : "exclusiveMaximum", chDef.value);
      break;
    case "multiple_of":
      addDivisor(agg, chDef.value);
      break;
    case "number_format":
    case "bigint_format": {
      setFormat(agg, chDef.format);
      const ranges: Record<string, [Bound, Bound]> =
        chDef.check === "number_format" ? NUMBER_FORMAT_RANGES : BIGINT_FORMAT_RANGES;
      const [minimum, maximum] = ranges[chDef.format]!;
      narrowMin(agg, "minimum", minimum);
      narrowMax(agg, "maximum", maximum);
      break;
    }
    case "mime_type":
      intersectMime(agg, chDef.mime);
      break;
    default:
      return applyStringCheck(agg, chDef, ch);
  }
  return true;
}

const EMPTY_AGG: CheckAggregate<any> = /*@__PURE__*/ Object.freeze({});

type BagInput = (Omit<CheckAggregate, "multipleOf"> & { multipleOf?: number }) | undefined;

function reconcileBounds(agg: CheckAggregate, bag: BagInput): void {
  if (!bag) return;
  if (bag.minimum !== undefined) narrowMin(agg, "minimum", bag.minimum);
  if (bag.maximum !== undefined) narrowMax(agg, "maximum", bag.maximum);
}

function reconcileStringBag(agg: CheckAggregate, bag: BagInput): void {
  if (!bag) return;
  reconcileBounds(agg, bag);
  if (bag.format !== undefined) {
    if (agg.format === undefined) agg.format = bag.format;
    if (bag.format.includes("int")) agg.isInt = true;
  }
  if (bag.patterns) {
    for (const pattern of bag.patterns) addPattern(agg, pattern);
  }
}

function reconcileBag(agg: CheckAggregate, bag: BagInput): void {
  if (!bag) return;
  reconcileStringBag(agg, bag);
  if (bag.exclusiveMinimum !== undefined) narrowMin(agg, "exclusiveMinimum", bag.exclusiveMinimum);
  if (bag.exclusiveMaximum !== undefined) narrowMax(agg, "exclusiveMaximum", bag.exclusiveMaximum);
  if (bag.multipleOf !== undefined) addDivisor(agg, bag.multipleOf);
  if (bag.mime) intersectMime(agg, bag.mime);
}

function foldChecks<N extends Bound>(
  schema: schemas.$ZodType,
  io: "input" | "output" | undefined,
  apply: (agg: CheckAggregate, chDef: any, ch: checks.$ZodCheck) => boolean,
  reconcile: (agg: CheckAggregate, bag: BagInput) => void
): CheckAggregate<N> {
  const zod = schema._zod;
  const def = zod.def;
  const isCheck = zod.traits.has("$ZodCheck");
  const checks = def.checks;
  const checkLen = checks ? checks.length : 0;
  const hasBag = Object.prototype.hasOwnProperty.call(zod, "bag");
  if (!isCheck && checkLen === 0 && !hasBag) return EMPTY_AGG;

  let agg: CheckAggregate = {};
  let overwriteIdx = -1;
  // a format schema is its own first check, same rule as $ZodType init
  if (isCheck) {
    if (io && (def as any).check === "overwrite") {
      overwriteIdx = 0;
    } else {
      apply(agg, def, schema as unknown as checks.$ZodCheck);
    }
  }
  if (overwriteIdx === -1) {
    for (let i = 0; i < checkLen; i++) {
      const ch = checks![i]!;
      const chDef = ch._zod.def;
      if (io && chDef.check === "overwrite") {
        overwriteIdx = isCheck ? i + 1 : i;
        break;
      }
      apply(agg, chDef, ch);
    }
  }

  if (overwriteIdx !== -1) {
    // isolate third-party onattach writes to the active side of the overwrite so inactive checks in schema._zod.bag cannot leak back
    const list: checks.$ZodCheck[] = isCheck
      ? [schema as unknown as checks.$ZodCheck, ...(checks ?? [])]
      : (checks ?? []);
    let last = overwriteIdx;
    for (let i = overwriteIdx + 1; i < list.length; i++) {
      if (list[i]!._zod.def.check === "overwrite") last = i;
    }
    const active = io === "input" ? list.slice(0, overwriteIdx) : list.slice(last + 1);
    agg = {};
    let stub: { _zod: { def: typeof def; traits: typeof zod.traits; bag: Record<string, any> } } | undefined;
    for (let i = 0; i < active.length; i++) {
      const ch = active[i]!;
      if (!apply(agg, ch._zod.def, ch) && ch._zod.onattach?.length) {
        if (!stub) stub = { _zod: { def, traits: zod.traits, bag: {} } };
        for (const hook of ch._zod.onattach) hook(stub as any);
      }
    }
    reconcile(agg, stub?._zod.bag);
    return agg as CheckAggregate<N>;
  }

  // reconcile with the bag so third-party onattach contributions still land; first-party residue is never tighter than the fold, so merging it back is idempotent for one and additive for the other
  if (hasBag) reconcile(agg, zod.bag as BagInput);
  return agg as CheckAggregate<N>;
}

// length/size-only fold keeps number/bigint/string/mime aggregation tree-shakable from minimal classic bundles
function aggregateBounds(schema: schemas.$ZodType, io?: "input" | "output"): CheckAggregate<number> {
  return foldChecks(schema, io, applyLengthCheck, reconcileBounds);
}

// string-only fold keeps number/bigint/mime aggregation tree-shakable from minimal classic string bundles
export function aggregateStringChecks(schema: schemas.$ZodType, io?: "input" | "output"): CheckAggregate<number> {
  return foldChecks(schema, io, applyStringCheck, reconcileStringBag);
}

export function aggregateChecks<N extends Bound = Bound>(
  schema: schemas.$ZodType,
  io?: "input" | "output"
): CheckAggregate<N> {
  return foldChecks(schema, io, applyCheck, reconcileBag);
}

const formatMap: Partial<Record<checks.$ZodStringFormats, string | undefined>> = /*@__PURE__*/ Object.assign(
  /*@__PURE__*/ Object.create(null),
  {
    guid: "uuid",
    url: "uri",
    datetime: "date-time",
    json_string: "json-string",
    regex: "", // do not set
  }
);

// ==================== SIMPLE TYPE PROCESSORS ====================

// the runtime patterns are lax so parse paths never overflow the regex stack; the emitted schema swaps in the exact block forms, which zod itself never executes
const exactPatterns: Map<RegExp, RegExp> = /*@__PURE__*/ (() =>
  new Map([
    [base64Charset, regexes.base64],
    [base64urlCharset, regexes.base64url],
  ]))();
const exactPattern = (p: RegExp): RegExp => exactPatterns.get(p) ?? p;

export const stringProcessor: Processor<schemas.$ZodString> = /*@__PURE__*/ builtin((schema, ctx, _json, _params) => {
  const json = _json as JSONSchema.StringSchema;
  json.type = "string";
  const agg = aggregateStringChecks(schema, ctx.io);
  if (agg === EMPTY_AGG) return;
  const { minimum, maximum, format, formatPattern, patterns, contentEncoding, laxFormat } = agg;
  if (typeof minimum === "number") {
    json.minLength = minimum;
    checkJsonNum(ctx, minimum);
  }
  if (typeof maximum === "number") {
    json.maxLength = maximum;
    checkJsonNum(ctx, maximum);
  }
  // custom pattern overrides format; `z.iso.time()` is never full-time, and `laxFormat` carries datetime shapes that accept what the keyword forbids
  if (format && format !== "time" && !laxFormat) {
    const mapped =
      format === "email" && formatPattern === regexes.idnEmail
        ? "idn-email"
        : (formatMap[format as checks.$ZodStringFormats] ?? format);
    if (mapped !== "") json.format = mapped;
  }
  if (contentEncoding) json.contentEncoding = contentEncoding;
  if (patterns && patterns.size > 0) {
    if (patterns.size === 1) {
      json.pattern = exactPattern(patterns.values().next().value!).source;
    } else {
      const legacy = ctx.target === "draft-07" || ctx.target === "draft-04" || ctx.target === "openapi-3.0";
      const allOf: JSONSchema.BaseSchema[] = [];
      for (const regex of patterns) {
        const src = exactPattern(regex).source;
        allOf.push(legacy ? { type: "string", pattern: src } : { pattern: src });
      }
      json.allOf = allOf;
    }
  }
});

export const numberProcessor: Processor<schemas.$ZodNumber> = /*@__PURE__*/ builtin((schema, ctx, _json, params) => {
  const json = _json as JSONSchema.NumberSchema | JSONSchema.IntegerSchema;
  const agg = aggregateChecks<number>(schema, ctx.io);
  if (agg === EMPTY_AGG) {
    json.type = "number";
    return;
  }
  const { minimum, maximum, multipleOf, exclusiveMaximum, exclusiveMinimum, isInt } = agg;
  json.type = isInt ? "integer" : "number";

  // when both minimum and exclusiveMinimum exist, pick the more restrictive one
  const exMin = typeof exclusiveMinimum === "number" && exclusiveMinimum >= (minimum ?? Number.NEGATIVE_INFINITY);
  const exMax = typeof exclusiveMaximum === "number" && exclusiveMaximum <= (maximum ?? Number.POSITIVE_INFINITY);
  const legacy = ctx.target === "draft-04" || ctx.target === "openapi-3.0";

  if (exMin) {
    checkJsonNum(ctx, exclusiveMinimum);
    if (legacy) {
      json.minimum = exclusiveMinimum;
      json.exclusiveMinimum = true;
    } else {
      json.exclusiveMinimum = exclusiveMinimum;
    }
  } else if (typeof minimum === "number") {
    checkJsonNum(ctx, minimum);
    json.minimum = minimum;
  }

  if (exMax) {
    checkJsonNum(ctx, exclusiveMaximum);
    if (legacy) {
      json.maximum = exclusiveMaximum;
      json.exclusiveMaximum = true;
    } else {
      json.exclusiveMaximum = exclusiveMaximum;
    }
  } else if (typeof maximum === "number") {
    checkJsonNum(ctx, maximum);
    json.maximum = maximum;
  }

  if (multipleOf) {
    // JSON Schema requires a divisor strictly greater than zero, and a non-finite one does not survive JSON at all. A negative divisor accepts exactly what its absolute value accepts, so it still maps; zero, NaN and Infinity have no keyword form.
    const divisors = new Set<number>();
    for (const divisor of multipleOf) {
      if (Number.isFinite(divisor) && divisor !== 0) divisors.add(Math.abs(divisor));
      else
        handleUnrepresentable(
          schema,
          ctx,
          json,
          params,
          `A multipleOf divisor of ${divisor} cannot be represented in JSON Schema`
        );
    }
    // chained divisors are a conjunction the keyword cannot carry alone, so extras ride an allOf, same as stacked patterns
    const [first, ...rest] = divisors;
    if (first !== undefined) json.multipleOf = first;
    if (rest.length) json.allOf = [...(json.allOf ?? []), ...rest.map((m) => ({ multipleOf: m }))];
  }
});

export const booleanProcessor: Processor<schemas.$ZodBoolean> = /*@__PURE__*/ builtin(
  (_schema, _ctx, json, _params) => {
    (json as JSONSchema.BooleanSchema).type = "boolean";
  }
);

export const bigintProcessor: Processor<schemas.$ZodBigInt> = /*@__PURE__*/ builtin((schema, ctx, json, params) => {
  handleUnrepresentable(schema, ctx, json, params, "BigInt cannot be represented in JSON Schema");
});

export const symbolProcessor: Processor<schemas.$ZodSymbol> = /*@__PURE__*/ builtin((schema, ctx, json, params) => {
  handleUnrepresentable(schema, ctx, json, params, "Symbols cannot be represented in JSON Schema");
});

export const nullProcessor: Processor<schemas.$ZodNull> = /*@__PURE__*/ builtin((_schema, ctx, json, _params) => {
  if (ctx.target === "openapi-3.0") {
    json.type = "string";
    json.nullable = true;
    json.enum = [null];
  } else {
    json.type = "null";
  }
});

export const undefinedProcessor: Processor<schemas.$ZodUndefined> = /*@__PURE__*/ builtin(
  (schema, ctx, json, params) => {
    handleUnrepresentable(schema, ctx, json, params, "Undefined cannot be represented in JSON Schema");
  }
);

export const voidProcessor: Processor<schemas.$ZodVoid> = /*@__PURE__*/ builtin((schema, ctx, json, params) => {
  handleUnrepresentable(schema, ctx, json, params, "Void cannot be represented in JSON Schema");
});

export const neverProcessor: Processor<schemas.$ZodNever> = /*@__PURE__*/ builtin((_schema, _ctx, json, _params) => {
  json.not = {};
});

export const anyProcessor: Processor<schemas.$ZodAny> = /*@__PURE__*/ builtin((_schema, _ctx, _json, _params) => {
  // empty schema accepts anything
});

export const unknownProcessor: Processor<schemas.$ZodUnknown> = /*@__PURE__*/ builtin(
  (_schema, _ctx, _json, _params) => {
    // empty schema accepts anything
  }
);

export const dateProcessor: Processor<schemas.$ZodDate> = /*@__PURE__*/ builtin((schema, ctx, json, params) => {
  handleUnrepresentable(schema, ctx, json, params, "Date cannot be represented in JSON Schema");
});

export const enumProcessor: Processor<schemas.$ZodEnum> = /*@__PURE__*/ builtin((schema, ctx, json, _params) => {
  const def = schema._zod.def as schemas.$ZodEnumDef;
  const values = getEnumValues(def.entries);

  // an empty enum accepts nothing, same as z.never()
  if (values.length === 0) {
    json.not = {};
    return;
  }

  // Number enums can have both string and number values
  let allNum = true;
  let allStr = true;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (typeof v === "number") {
      allStr = false;
      checkJsonNum(ctx, v);
    } else if (typeof v === "string") {
      allNum = false;
    } else {
      allNum = false;
      allStr = false;
      (ctx as ProcessorCtx)._needsClone = true;
    }
  }
  if (allNum) json.type = "number";
  else if (allStr) json.type = "string";
  json.enum = values;
});

export const literalProcessor: Processor<schemas.$ZodLiteral> = /*@__PURE__*/ builtin((schema, ctx, json, params) => {
  const def = schema._zod.def as schemas.$ZodLiteralDef<any>;

  // a literal with no values accepts nothing, same as z.never()
  if (def.values.length === 0) {
    json.not = {};
    return;
  }

  const vals: (string | number | boolean | null)[] = [];
  for (let i = 0; i < def.values.length; i++) {
    const val = def.values[i];
    if (val === undefined) {
      // a custom schema replaces the whole literal, so there is nothing left to accumulate
      if (handleUnrepresentable(schema, ctx, json, params, "Literal `undefined` cannot be represented in JSON Schema"))
        return;
      // otherwise do not add to vals
    } else if (typeof val === "bigint") {
      if (handleUnrepresentable(schema, ctx, json, params, "BigInt literals cannot be represented in JSON Schema"))
        return;
      const num = Number(val);
      if (Number.isSafeInteger(num)) vals.push(num);
    } else {
      if (typeof val === "number") checkJsonNum(ctx, val);
      else if (val !== null && typeof val !== "string" && typeof val !== "boolean")
        (ctx as ProcessorCtx)._needsClone = true;
      vals.push(val);
    }
  }
  if (vals.length === 0) {
    // do nothing (unrepresentable literals were stripped)
  } else if (vals.length === 1) {
    const val = vals[0]!;
    // OpenAPI 3.0 has no null type
    if (val === null && ctx.target === "openapi-3.0") return nullProcessor(schema as any, ctx, json, params);
    json.type = val === null ? ("null" as const) : (typeof val as any);
    if (ctx.target === "draft-04" || ctx.target === "openapi-3.0") {
      json.enum = [val];
    } else {
      json.const = val;
    }
  } else {
    const first = vals[0];
    const kind = first === null ? "null" : typeof first;
    let same = kind === "number" || kind === "string" || kind === "boolean" || kind === "null";
    if (same) {
      for (let i = 1; i < vals.length; i++) {
        const v = vals[i];
        if ((v === null ? "null" : typeof v) !== kind) {
          same = false;
          break;
        }
      }
      if (same) json.type = kind as any;
    }
    json.enum = vals;
  }
});

export const nanProcessor: Processor<schemas.$ZodNaN> = /*@__PURE__*/ builtin((schema, ctx, json, params) => {
  handleUnrepresentable(schema, ctx, json, params, "NaN cannot be represented in JSON Schema");
});

export const templateLiteralProcessor: Processor<schemas.$ZodTemplateLiteral> = /*@__PURE__*/ builtin(
  (schema, _ctx, json, _params) => {
    const _json = json as JSONSchema.StringSchema;
    const pattern = schema._zod.pattern;
    if (!pattern) throw new Error("Pattern not found in template literal");
    _json.type = "string";
    _json.pattern = pattern.source;
  }
);

export const fileProcessor: Processor<schemas.$ZodFile> = /*@__PURE__*/ builtin((schema, ctx, json, _params) => {
  const _json = json as JSONSchema.StringSchema;
  _json.type = "string";
  _json.format = "binary";
  _json.contentEncoding = "binary";

  const { minimum, maximum, mime } = aggregateChecks<number>(schema, ctx.io);
  if (minimum !== undefined) {
    _json.minLength = minimum;
    checkJsonNum(ctx, minimum);
  }
  if (maximum !== undefined) {
    _json.maxLength = maximum;
    checkJsonNum(ctx, maximum);
  }
  if (!mime) return;
  // an empty intersection means the mime checks share no value, so nothing passes at runtime; `anyOf` must be non-empty, so the false schema is `not: {}`
  if (mime.length === 0) _json.not = {};
  else if (mime.length === 1) _json.contentMediaType = mime[0]!;
  // only contentMediaType differs, so the shared props stay at the root
  else {
    _json.anyOf = mime.map((m) => ({ contentMediaType: m }));
    (ctx as ProcessorCtx)._hasAnyOf = true;
  }
});

export const successProcessor: Processor<schemas.$ZodSuccess> = /*@__PURE__*/ builtin(
  (_schema, _ctx, json, _params) => {
    (json as JSONSchema.BooleanSchema).type = "boolean";
  }
);

export const customProcessor: Processor<schemas.$ZodCustom> = /*@__PURE__*/ builtin((schema, ctx, json, params) => {
  handleUnrepresentable(schema, ctx, json, params, "Custom types cannot be represented in JSON Schema");
});

export const functionProcessor: Processor<schemas.$ZodFunction> = /*@__PURE__*/ builtin((schema, ctx, json, params) => {
  handleUnrepresentable(schema, ctx, json, params, "Function types cannot be represented in JSON Schema");
});

export const transformProcessor: Processor<schemas.$ZodTransform> = /*@__PURE__*/ builtin(
  (schema, ctx, json, params) => {
    handleUnrepresentable(schema, ctx, json, params, "Transforms cannot be represented in JSON Schema");
  }
);

export const mapProcessor: Processor<schemas.$ZodMap> = /*@__PURE__*/ builtin((schema, ctx, json, params) => {
  handleUnrepresentable(schema, ctx, json, params, "Map cannot be represented in JSON Schema");
});

export const setProcessor: Processor<schemas.$ZodSet> = /*@__PURE__*/ builtin((schema, ctx, json, params) => {
  handleUnrepresentable(schema, ctx, json, params, "Set cannot be represented in JSON Schema");
});

// ==================== COMPOSITE TYPE PROCESSORS ====================

export const arrayProcessor: Processor<schemas.$ZodArray> = /*@__PURE__*/ builtin((schema, ctx, _json, params) => {
  const json = _json as JSONSchema.ArraySchema;
  const def = schema._zod.def as schemas.$ZodArrayDef;
  const { minimum, maximum } = aggregateBounds(schema, ctx.io);
  if (typeof minimum === "number") {
    json.minItems = minimum;
    checkJsonNum(ctx, minimum);
  }
  if (typeof maximum === "number") {
    json.maxItems = maximum;
    checkJsonNum(ctx, maximum);
  }

  json.type = "array";
  json.items = processChild(def.element, ctx as any, params, "items");
});

// Transform and catch set `optin = "optional"` at runtime so the parser lets them observe an
// absent key, but their declared input type stays required. An input JSON Schema describes the
// declared type, so resolve past them to the schema that actually carries the optionality.
// Used by both `objectProcessor` (for `required`) and `tupleProcessor` (for `minItems`); see
// wiki/optionality.md, "The JSON Schema emitter reads the *static* value".
function inputOptin(schema: schemas.$ZodType): "optional" | "defaulted" | undefined {
  const def = schema._zod.def;
  if (def.type === "pipe" && (def as schemas.$ZodPipeDef).in._zod.traits.has("$ZodTransform")) {
    return inputOptin((def as schemas.$ZodPipeDef).out);
  }
  if (def.type === "catch") {
    return inputOptin((def as schemas.$ZodCatchDef).innerType);
  }
  return schema._zod.optin;
}

export const objectProcessor: Processor<schemas.$ZodObject> = /*@__PURE__*/ builtin((schema, ctx, _json, params) => {
  const json = _json as JSONSchema.ObjectSchema;
  const def = schema._zod.def as schemas.$ZodObjectDef;
  const shape = def.shape;

  // dropping it while still emitting `additionalProperties: false` would emit a schema that rejects data this one requires
  const symbolKeys = Object.getOwnPropertySymbols(shape);
  if (
    symbolKeys.length &&
    handleUnrepresentable(schema, ctx, json, params, "Symbol keys cannot be represented in JSON Schema")
  ) {
    return;
  }

  json.type = "object";
  const props: Record<string, JSONSchema.BaseSchema> = {};
  json.properties = props;

  const keys = Object.keys(shape);
  const isInput = ctx.io === "input";
  const requiredKeys: string[] = [];
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i]!;
    const field = shape[key]!;
    const fieldSchema = processChild(field, ctx as any, params, "properties", key);
    assignProp(props, key, fieldSchema);
    if (isInput ? inputOptin(field) === undefined : field._zod.optout === undefined) {
      requiredKeys.push(key);
    }
  }

  if (requiredKeys.length > 0) {
    json.required = requiredKeys;
  }

  // catchall
  if (def.catchall?._zod.def.type === "never") {
    // strict
    json.additionalProperties = false;
  } else if (!def.catchall) {
    // regular
    if (ctx.io === "output") json.additionalProperties = false;
  } else if (def.catchall) {
    json.additionalProperties = processChild(def.catchall, ctx as any, params, "additionalProperties");
  }
});

export const unionProcessor: Processor<schemas.$ZodUnion> = /*@__PURE__*/ builtin((schema, ctx, json, params) => {
  const def = schema._zod.def as schemas.$ZodUnionDef;
  // Exclusive unions (inclusive === false) use oneOf (exactly one match) instead of anyOf (one or more matches). This includes both z.xor() and discriminated unions
  const isExclusive = def.inclusive === false;
  const branchKey = isExclusive ? "oneOf" : "anyOf";
  const opts = def.options;
  const options = new Array<JSONSchema.BaseSchema>(opts.length);
  for (let i = 0; i < opts.length; i++) {
    options[i] = processChild(opts[i]!, ctx as any, params, branchKey, i);
  }
  if (isExclusive) {
    json.oneOf = options;
  } else {
    json.anyOf = options;
    (ctx as ProcessorCtx)._hasAnyOf = true;
  }
});

export const intersectionProcessor: Processor<schemas.$ZodIntersection> = /*@__PURE__*/ builtin(
  (schema, ctx, json, params) => {
    const def = schema._zod.def as schemas.$ZodIntersectionDef;
    const a = processChild(def.left, ctx as any, params, "allOf", 0);
    const b = processChild(def.right, ctx as any, params, "allOf", 1);

    const isSimpleIntersection = (val: any) =>
      Object.prototype.hasOwnProperty.call(val, "allOf") && Array.isArray(val.allOf) && Object.keys(val).length === 1;
    const allOf = [
      ...(isSimpleIntersection(a) ? (a.allOf as any[]) : [a]),
      ...(isSimpleIntersection(b) ? (b.allOf as any[]) : [b]),
    ];
    json.allOf = allOf;
    // Recorded innermost first, so a nested intersection has already folded by the time this one is considered. The array is the handle rather than the schema, because a wrapper that inherits this schema shares the same array; `finalize` folds every object holding it. See `foldIntersection`.
    if (!def.independentKeys) ctx.intersections.push(allOf);
  }
);

export const tupleProcessor: Processor<schemas.$ZodTuple> = /*@__PURE__*/ builtin((schema, ctx, _json, params) => {
  const json = _json as JSONSchema.ArraySchema;
  const def = schema._zod.def as schemas.$ZodTupleDef;
  json.type = "array";

  const prefixPath = ctx.target === "draft-2020-12" ? "prefixItems" : "items";
  const restPath =
    ctx.target === "draft-2020-12" || ctx.target === "openapi-3.0" || def.items.length === 0
      ? "items"
      : "additionalItems";

  const items = def.items;
  const prefixItems = new Array<JSONSchema.BaseSchema>(items.length);
  for (let i = 0; i < items.length; i++) {
    prefixItems[i] = processChild(items[i]!, ctx as any, params, prefixPath, i);
  }
  const rest = def.rest
    ? processChild(
        def.rest,
        ctx as any,
        params,
        restPath,
        ctx.target === "openapi-3.0" && items.length ? items.length : undefined
      )
    : null;

  let minItems = items.length;
  while (minItems > 0) {
    const item = items[minItems - 1] as schemas.$ZodType;
    const optional = ctx.io === "input" ? inputOptin(item) !== undefined : item._zod.optout === "optional";
    if (!optional) break;
    minItems--;
  }
  const maxItems = items.length;
  const isClosed = !def.rest;

  if (ctx.target === "draft-2020-12") {
    if (prefixItems.length) json.prefixItems = prefixItems;
    if (isClosed) {
      json.items = false;
    } else if (rest) {
      json.items = rest;
    }
    if (minItems > 0) json.minItems = minItems;
    if (isClosed) json.maxItems = maxItems;
  } else if (ctx.target === "openapi-3.0") {
    if (prefixItems.length) {
      json.items = { anyOf: prefixItems };
      if (rest) json.items.anyOf!.push(rest);
      (ctx as ProcessorCtx)._hasAnyOf = true;
    } else {
      json.items = rest ?? {};
    }
    if (minItems > 0) json.minItems = minItems;
    if (isClosed) json.maxItems = maxItems;
  } else {
    if (prefixItems.length) {
      json.items = prefixItems;
      if (isClosed) {
        json.additionalItems = false;
      } else if (rest) {
        json.additionalItems = rest;
      }
    } else if (rest) {
      json.items = rest;
    }
    if (minItems > 0) json.minItems = minItems;
    if (isClosed) json.maxItems = maxItems;
  }

  // explicit user-defined length checks take precedence
  const { minimum, maximum } = aggregateBounds(schema, ctx.io);
  if (typeof minimum === "number") {
    json.minItems = minimum;
    checkJsonNum(ctx, minimum);
  }
  if (typeof maximum === "number") {
    json.maxItems = maximum;
    checkJsonNum(ctx, maximum);
  }
});

/** JSON object keys are always strings, so a numeric record key schema is re-expressed over the
 * numeric-string form the record parser matches. Deferred to `finalize`, after the flatten: a key
 * behind a wrapper only carries its own `type` before then, and a union key only has its branches.
 *
 * A numeric bound cannot apply to a property name, so `minimum` and its siblings are dropped rather
 * than carried over: keeping them beside `type: "string"` reproduces the match-nothing schema this
 * exists to fix. A key that carries one therefore emits wider than the record parses — `z.record(z.number().min(5), V)`
 * accepts `"3"` — which is the deliberate trade, since throwing on it would reject an ordinary schema
 * outright. */
function stringifyKeyNames(
  bySchema: Map<JSONSchema.BaseSchema, Seen>,
  json: JSONSchema.BaseSchema,
  visited: Set<JSONSchema.BaseSchema>
): JSONSchema.BaseSchema {
  // an extracted key that rewrites cannot go on sharing its definition — the string form a key position needs is not the number form every other reference wants — so it inlines. One that does not rewrite keeps the `$ref`.
  if (json.$ref) {
    // a recursive key holds its own reference inside its definition, so a node already on the path is left alone rather than resolved again
    if (visited.has(json)) return json;
    visited.add(json);
    const def = bySchema.get(json)?.def;
    if (!def) return json;
    const inlined = stringifyKeyNames(bySchema, def, visited);
    return inlined === def ? json : inlined;
  }

  for (const keyword of ["anyOf", "oneOf"] as const) {
    const branches = json[keyword];
    if (!Array.isArray(branches)) continue;
    const mapped = branches.map((branch) => stringifyKeyNames(bySchema, branch, visited));
    // rebuilding regardless would detach a key that had nothing to re-express, dropping its `$ref` and leaking the internal `id`
    if (mapped.some((branch, i) => branch !== branches[i])) json = { ...json, [keyword]: mapped };
  }

  // a member that already admits a string leaves the key unconstrained, so the node's own type re-expresses only when every member is numeric
  const types = Array.isArray(json.type) ? json.type : [json.type];
  const numericType = !types.includes("string") && types.some((t) => t === "number" || t === "integer");
  // a heterogeneous key carries no type at all, so its numeric members are caught here instead
  const values = json.enum ?? (json.const !== undefined ? [json.const] : undefined);
  if (!numericType && !values?.some((v) => typeof v === "number")) return json;

  const { minimum, maximum, exclusiveMinimum, exclusiveMaximum, multipleOf, format, id, ...rest } = json;
  if (rest.enum) rest.enum = rest.enum.map((v) => (typeof v === "number" ? String(v) : v));
  else if (typeof rest.const === "number") rest.const = String(rest.const);
  // a heterogeneous key keeps its absent type: the stringified members already say what a key may be
  if (!numericType) return rest;
  rest.type = "string";
  if (!values) rest.pattern = (types.includes("number") ? regexes.number : regexes.integer).source;
  return rest;
}

/** Every record of one conversion, so the carriers are found in a single pass rather than once per record. */
const pendingRecords = /*@__PURE__*/ new WeakMap<ToJSONSchemaContext, schemas.$ZodType[]>();

function rewriteKeyNames(ctx: ToJSONSchemaContext): void {
  // an extracted key is resolved by the object `extractToDef` left in its place, so the map is built once rather than searched per reference. `_zod.toJSONSchema` can hand the same object to two schemas, so the first entry carrying a body wins, as a search would have found it.
  const bySchema = new Map<JSONSchema.BaseSchema, Seen>();
  for (const entry of ctx.seen.values()) {
    if (entry.def && !bySchema.has(entry.schema)) bySchema.set(entry.schema, entry);
  }

  const rewrites = new Map<JSONSchema.BaseSchema, JSONSchema.BaseSchema>();
  for (const record of pendingRecords.get(ctx) ?? []) {
    const seen = ctx.seen.get(record);
    const names = (seen?.def ?? seen?.schema)?.propertyNames;
    if (!names || names === true || rewrites.has(names)) continue;
    const rewritten = stringifyKeyNames(bySchema, names, new Set());
    if (rewritten !== names) rewrites.set(names, rewritten);
  }
  if (!rewrites.size) return;

  // the flatten has already copied each record's own properties onto every wrapper by reference, and an extracted body is another such copy, so every carrier holding a rewritten key is updated together
  for (const entry of ctx.seen.values()) {
    for (const carrier of [entry.schema, entry.def]) {
      const rewritten = carrier && rewrites.get(carrier.propertyNames as JSONSchema.BaseSchema);
      if (rewritten) carrier!.propertyNames = rewritten;
    }
  }
}

export const recordProcessor: Processor<schemas.$ZodRecord> = /*@__PURE__*/ builtin((schema, ctx, _json, params) => {
  const json = _json as JSONSchema.ObjectSchema;
  const def = schema._zod.def as schemas.$ZodRecordDef;
  json.type = "object";

  // For looseRecord with regex patterns, use patternProperties. This correctly represents "only validate keys matching the pattern" semantics and composes well with allOf (intersections)
  const keyType = def.keyType as schemas.$ZodTypes;
  const patterns = aggregateChecks(keyType, ctx.io).patterns;

  if (def.mode === "loose" && patterns && patterns.size > 0) {
    // Use patternProperties for looseRecord with regex patterns
    const valueSchema = processChild(def.valueType, ctx as any, params, "patternProperties", "*");
    json.patternProperties = {};
    if (patterns.size > 1) (ctx as ProcessorCtx)._needsClone = true;
    for (const pattern of patterns) {
      assignProp(json.patternProperties, exactPattern(pattern).source, valueSchema);
    }
  } else if (def.mode === "loose" && aggregateChecks(keyType).patterns?.size) {
    // key pattern was dropped across an overwrite; stay open rather than constraining passthrough keys
    return;
  } else {
    // Default behavior: use propertyNames + additionalProperties
    if (ctx.target === "draft-07" || ctx.target === "draft-2020-12") {
      const keyJson = processChild(def.keyType, ctx as any, params, "propertyNames");
      json.propertyNames = keyJson;
      const keySeen = ctx.seen.get(def.keyType);
      // plain string keys without refs, unions, or discrete values never need numeric key stringification
      if (
        ctx.override !== NOOP_OVERRIDE ||
        !Object.prototype.hasOwnProperty.call(keyJson, "type") ||
        keyJson.type !== "string" ||
        keySeen?.ref ||
        keyJson.$ref ||
        keyJson.anyOf ||
        keyJson.oneOf ||
        keyJson.enum ||
        keyJson.const !== undefined
      ) {
        let pending = pendingRecords.get(ctx);
        if (!pending) {
          pending = [];
          pendingRecords.set(ctx, pending);
          ctx.deferred.push(() => rewriteKeyNames(ctx));
        }
        pending.push(schema);
      }
    }
    json.additionalProperties = processChild(def.valueType, ctx as any, params, "additionalProperties");
  }

  // Add required for keys with discrete values (enum, literal, etc.)
  const keyValues = keyType._zod.values;
  // Every key shares one value schema, so an optional-in value makes the whole key set omittable on input. Output keeps them: the exhaustive branch assigns every key, even one whose value came back undefined.
  const omittableOnInput = ctx.io === "input" && inputOptin(def.valueType as schemas.$ZodType) !== undefined;
  if (keyValues && !def.partial && !omittableOnInput) {
    const validKeyValues = [...keyValues].filter(
      (v): v is string | number => typeof v === "string" || typeof v === "number"
    );

    if (validKeyValues.length > 0) {
      json.required = validKeyValues.map(String);
    }
  }
});

export const nullableProcessor: Processor<schemas.$ZodNullable> = /*@__PURE__*/ builtin((schema, ctx, json, params) => {
  const def = schema._zod.def as schemas.$ZodNullableDef;
  const inner = processSchema(def.innerType, ctx as any, params);
  const seen = ctx.seen.get(schema)!;
  if (ctx.target === "openapi-3.0") {
    seen.ref = def.innerType;
    seen.inherit = openapiNullable;
    json.nullable = true;
  } else {
    json.anyOf = [inner, { type: "null" }];
    (ctx as ProcessorCtx)._hasAnyOf = true;
  }
});

// `nullable` widens only `type`, so an `enum` has to list null itself
const openapiNullable = (inner: JSONSchema.BaseSchema): JSONSchema.BaseSchema =>
  inner.enum && !inner.enum.includes(null) ? { ...inner, enum: [...inner.enum, null] } : inner;

export const nonoptionalProcessor: Processor<schemas.$ZodNonOptional> = /*@__PURE__*/ builtin(
  (schema, ctx, _json, params) => {
    const def = schema._zod.def as schemas.$ZodNonOptionalDef;
    processSchema(def.innerType, ctx as any, params);
    const seen = ctx.seen.get(schema)!;
    seen.ref = def.innerType;
  }
);

/** Round-trips a default value through JSON so the emitted schema is guaranteed to be valid JSON.
 * A BigInt has no reliable encoding, so it goes through `unrepresentable` like any other
 * unrepresentable value. Returns a sentinel when the caller must not write a default of its own. */
const UNREPRESENTABLE_DEFAULT = /*@__PURE__*/ Symbol();
function serializeDefaultValue(
  value: unknown,
  schema: schemas.$ZodType,
  ctx: ToJSONSchemaContext,
  json: JSONSchema.BaseSchema,
  params: ProcessParams
): any {
  if (value === null || typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value || 0 : null;
  if (value === undefined || typeof value === "symbol" || typeof value === "function") return UNREPRESENTABLE_DEFAULT;
  let unrepresentable = false;
  const serialized = JSON.stringify(value, (_, val) => {
    if (typeof val !== "bigint") return val;
    unrepresentable = true;
    return null;
  });
  if (unrepresentable) {
    handleUnrepresentable(schema, ctx, json, params, "BigInt defaults cannot be represented in JSON Schema");
    return UNREPRESENTABLE_DEFAULT;
  }
  return serialized === undefined ? UNREPRESENTABLE_DEFAULT : JSON.parse(serialized);
}

export const defaultProcessor: Processor<schemas.$ZodDefault> = /*@__PURE__*/ builtin((schema, ctx, json, params) => {
  const def = schema._zod.def as schemas.$ZodDefaultDef;
  processSchema(def.innerType, ctx as any, params);
  const seen = ctx.seen.get(schema)!;
  seen.ref = def.innerType;
  const value = serializeDefaultValue(def.defaultValue, schema, ctx as ToJSONSchemaContext, json, params);
  if (value !== UNREPRESENTABLE_DEFAULT) json.default = value;
});

export const prefaultProcessor: Processor<schemas.$ZodPrefault> = /*@__PURE__*/ builtin((schema, ctx, json, params) => {
  const def = schema._zod.def as schemas.$ZodPrefaultDef;
  processSchema(def.innerType, ctx as any, params);
  const seen = ctx.seen.get(schema)!;
  seen.ref = def.innerType;
  if (ctx.io !== "input") return;
  const value = serializeDefaultValue(def.defaultValue, schema, ctx as ToJSONSchemaContext, json, params);
  if (value !== UNREPRESENTABLE_DEFAULT) json._prefault = value;
});

export const catchProcessor: Processor<schemas.$ZodCatch> = /*@__PURE__*/ builtin((schema, ctx, json, params) => {
  const def = schema._zod.def as schemas.$ZodCatchDef;
  processSchema(def.innerType, ctx as any, params);
  const seen = ctx.seen.get(schema)!;
  seen.ref = def.innerType;
  let catchValue: any;
  try {
    catchValue = def.catchValue(undefined as any);
  } catch {
    handleUnrepresentable(schema, ctx, json, params, "Dynamic catch values are not supported in JSON Schema");
    return;
  }
  const value = serializeDefaultValue(catchValue, schema, ctx as ToJSONSchemaContext, json, params);
  if (value !== UNREPRESENTABLE_DEFAULT) json.default = value;
});

export const pipeProcessor: Processor<schemas.$ZodPipe> = /*@__PURE__*/ builtin((schema, ctx, _json, params) => {
  const def = schema._zod.def as schemas.$ZodPipeDef;
  const inIsTransform = def.in._zod.traits.has("$ZodTransform");
  const innerType = ctx.io === "input" ? (inIsTransform ? def.out : def.in) : def.out;
  processSchema(innerType, ctx as any, params);
  const seen = ctx.seen.get(schema)!;
  seen.ref = innerType;
});

export const readonlyProcessor: Processor<schemas.$ZodReadonly> = /*@__PURE__*/ builtin((schema, ctx, json, params) => {
  const def = schema._zod.def as schemas.$ZodReadonlyDef;
  processSchema(def.innerType, ctx as any, params);
  const seen = ctx.seen.get(schema)!;
  seen.ref = def.innerType;
  json.readOnly = true;
});

export const promiseProcessor: Processor<schemas.$ZodPromise> = /*@__PURE__*/ builtin((schema, ctx, _json, params) => {
  const def = schema._zod.def as schemas.$ZodPromiseDef;
  processSchema(def.innerType, ctx as any, params);
  const seen = ctx.seen.get(schema)!;
  seen.ref = def.innerType;
});

export const optionalProcessor: Processor<schemas.$ZodOptional> = /*@__PURE__*/ builtin(
  (schema, ctx, _json, params) => {
    const def = schema._zod.def as schemas.$ZodOptionalDef;
    processSchema(def.innerType, ctx as any, params);
    const seen = ctx.seen.get(schema)!;
    seen.ref = def.innerType;
  }
);

export const lazyProcessor: Processor<schemas.$ZodLazy> = /*@__PURE__*/ builtin((schema, ctx, _json, params) => {
  const innerType = (schema as schemas.$ZodLazy)._zod.innerType;
  processSchema(innerType, ctx as any, params);
  const seen = ctx.seen.get(schema)!;
  seen.ref = innerType;
});

// ==================== ALL PROCESSORS ====================

export const allProcessors: Record<string, Processor<any>> = {
  string: stringProcessor,
  number: numberProcessor,
  boolean: booleanProcessor,
  bigint: bigintProcessor,
  symbol: symbolProcessor,
  null: nullProcessor,
  undefined: undefinedProcessor,
  void: voidProcessor,
  never: neverProcessor,
  any: anyProcessor,
  unknown: unknownProcessor,
  date: dateProcessor,
  enum: enumProcessor,
  literal: literalProcessor,
  nan: nanProcessor,
  template_literal: templateLiteralProcessor,
  file: fileProcessor,
  success: successProcessor,
  custom: customProcessor,
  function: functionProcessor,
  transform: transformProcessor,
  map: mapProcessor,
  set: setProcessor,
  array: arrayProcessor,
  object: objectProcessor,
  union: unionProcessor,
  intersection: intersectionProcessor,
  tuple: tupleProcessor,
  record: recordProcessor,
  nullable: nullableProcessor,
  nonoptional: nonoptionalProcessor,
  default: defaultProcessor,
  prefault: prefaultProcessor,
  catch: catchProcessor,
  pipe: pipeProcessor,
  readonly: readonlyProcessor,
  promise: promiseProcessor,
  optional: optionalProcessor,
  lazy: lazyProcessor,
};

// ==================== TOP-LEVEL toJSONSchema ====================

export function toJSONSchema<T extends schemas.$ZodType>(
  schema: T,
  params?: ToJSONSchemaParams
): ZodStandardJSONSchemaPayload<T>;
export function toJSONSchema(
  registry: $ZodRegistry<{ id?: string | undefined }>,
  params?: RegistryToJSONSchemaParams
): { schemas: Record<string, ZodStandardJSONSchemaPayload<schemas.$ZodType>> };
export function toJSONSchema(
  input: schemas.$ZodType | $ZodRegistry<{ id?: string | undefined }>,
  params?: ToJSONSchemaParams | RegistryToJSONSchemaParams
): any {
  if ("_idmap" in input) {
    // Registry case
    const registry = input as $ZodRegistry<{ id?: string | undefined }>;
    const ctx = initializeContext({ ...params, processors: allProcessors });
    const defs: any = {};

    // First pass: process all schemas to build the seen map
    for (const entry of registry._idmap.entries()) {
      const [_, schema] = entry;
      processSchema(schema, ctx as any);
    }

    const schemas: Record<string, JSONSchema.BaseSchema> = {};
    const external = {
      registry,
      uri: (params as RegistryToJSONSchemaParams)?.uri,
      defs,
    };

    // Update the context with external configuration
    ctx.external = external;

    // Second pass: emit each schema
    for (const entry of registry._idmap.entries()) {
      const [key, schema] = entry;
      extractDefs(ctx as any, schema);
      assignProp(schemas, key, finalize(ctx as any, schema));
    }

    if (Object.keys(defs).length > 0) {
      const defsSegment = ctx.target === "draft-2020-12" ? "$defs" : "definitions";
      schemas.__shared = {
        [defsSegment]: defs,
      };
    }

    return { schemas };
  }

  // Single schema case
  const ctx = initializeContext({ ...params, processors: allProcessors });
  (ctx as { _oneShot?: boolean })._oneShot = true;
  processSchema(input, ctx as any);
  extractDefs(ctx as any, input);
  return finalize(ctx as any, input);
}
