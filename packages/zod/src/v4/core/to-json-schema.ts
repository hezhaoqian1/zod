import type * as core from "../core/index.js";
import type * as JSONSchema from "./json-schema.js";
import { type $ZodRegistry, globalRegistry } from "./registries.js";
import type * as schemas from "./schemas.js";
import type { StandardJSONSchemaV1, StandardSchemaWithJSONProps } from "./standard-schema.js";
import { assignProp, defProp } from "./util.js";

function hasOwn(obj: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function own(obj: object, key: PropertyKey): any {
  return hasOwn(obj, key) ? (obj as Record<PropertyKey, any>)[key] : undefined;
}

function assignProps<T extends object>(target: T, source: object): T {
  for (const key of Object.keys(source))
    assignProp(target, key as any, (source as Record<string, unknown>)[key] as any);
  return target;
}

/** @internal */
export const NOOP_OVERRIDE = () => {};
const CLONE_FALLBACK = {};
/** @internal */
export const BUILTIN_PROC: unique symbol = /*@__PURE__*/ Symbol();
const MUT_PATH: unique symbol = /*@__PURE__*/ Symbol();
const REF_NODES: unique symbol = /*@__PURE__*/ Symbol();

function cloneNonObj(val: unknown): unknown {
  if (typeof val === "number") return Number.isFinite(val) ? val || 0 : null;
  if (
    typeof val === "bigint" ||
    (typeof val === "function" && typeof (val as { toJSON?: unknown }).toJSON === "function")
  ) {
    throw CLONE_FALLBACK;
  }
  return undefined;
}

// direct JSON-equivalent clone for plain objects/arrays; bails to native JSON round-trip for toJSON/exotics/bigint
function _cloneJSON(val: unknown, visiting?: Set<object>): unknown {
  if (val === null || typeof val === "string" || typeof val === "boolean") return val;
  if (typeof val !== "object") return cloneNonObj(val);
  if (visiting?.has(val)) throw new TypeError();
  if (typeof (val as { toJSON?: unknown }).toJSON === "function") throw CLONE_FALLBACK;
  let added = false;
  if (Array.isArray(val)) {
    const len = val.length;
    const out = new Array(len);
    for (let i = 0; i < len; i++) {
      const item = val[i];
      if (item === null || typeof item === "string" || typeof item === "boolean") {
        out[i] = item;
      } else if (typeof item !== "object") {
        const v = cloneNonObj(item);
        out[i] = v === undefined ? null : v;
      } else {
        if (!added) {
          if (!visiting) visiting = new Set();
          visiting.add(val);
          added = true;
        }
        const v = _cloneJSON(item, visiting);
        out[i] = v === undefined ? null : v;
      }
    }
    if (added) visiting!.delete(val);
    return out;
  }
  const proto = Object.getPrototypeOf(val);
  if (proto !== Object.prototype && proto !== null) throw CLONE_FALLBACK;
  const out: Record<string, unknown> = {};
  for (const k in val) {
    if (proto !== null && !hasOwn(val, k)) continue;
    const raw = (val as Record<string, unknown>)[k];
    if (raw === undefined) continue;
    let v: unknown;
    if (raw === null || typeof raw === "string" || typeof raw === "boolean") {
      v = raw;
    } else if (typeof raw !== "object") {
      v = cloneNonObj(raw);
      if (v === undefined) continue;
    } else {
      if (!added) {
        if (!visiting) visiting = new Set();
        visiting.add(val);
        added = true;
      }
      v = _cloneJSON(raw, visiting);
      if (v === undefined) continue;
    }
    assignProp(out, k, v);
  }
  if (added) visiting!.delete(val);
  return out;
}

/** @internal */
export function cloneJSON(val: unknown): unknown {
  try {
    return _cloneJSON(val);
  } catch (err) {
    if (err !== CLONE_FALLBACK) throw err;
    return JSON.parse(JSON.stringify(val));
  }
}

export type Processor<T extends schemas.$ZodType = schemas.$ZodType> = (
  schema: T,
  ctx: ToJSONSchemaContext,
  json: JSONSchema.BaseSchema,
  params: ProcessParams
) => void;

/**
 * Called for each schema that has no JSON Schema equivalent. Return a JSON Schema to use in its
 * place, `"any"` to fall back to the `unrepresentable: "any"` behavior, or `"throw"`/`undefined` to
 * throw the default error. Throwing from the handler propagates, so custom errors work too.
 */
export type UnrepresentableHandler<T extends schemas.$ZodType = schemas.$ZodType> = (ctx: {
  zodSchema: T;
  path: (string | number)[];
  /** The error Zod would throw. Distinguishes sites that share a `zodSchema`, e.g. an `undefined`
   *  vs a `bigint` member of the same literal. */
  message: string;
}) => JSONSchema.BaseSchema | "throw" | "any" | undefined;

export interface JSONSchemaGeneratorParams {
  processors: Record<string, Processor>;
  /** A registry used to look up metadata for each schema. Any schema with an `id` property will be extracted as a $def.
   *  @default globalRegistry */
  metadata?: $ZodRegistry<Record<string, any>>;
  /** The JSON Schema version to target.
   * - `"draft-2020-12"` — Default. JSON Schema Draft 2020-12
   * - `"draft-07"` — JSON Schema Draft 7
   * - `"draft-04"` — JSON Schema Draft 4
   * - `"openapi-3.0"` — OpenAPI 3.0 Schema Object */
  target?: "draft-04" | "draft-07" | "draft-2020-12" | "openapi-3.0" | ({} & string) | undefined;
  /** How to handle unrepresentable types.
   * - `"throw"` — Default. Unrepresentable types throw an error
   * - `"any"` — Unrepresentable types become `{}`
   * - A function — called once per unrepresentable schema; see {@link UnrepresentableHandler}. */
  unrepresentable?: "throw" | "any" | UnrepresentableHandler<schemas.$ZodTypes>;
  /** Arbitrary custom logic that can be used to modify the generated JSON Schema. */
  override?: (ctx: {
    zodSchema: schemas.$ZodTypes;
    jsonSchema: JSONSchema.BaseSchema;
    path: (string | number)[];
  }) => void;
  /** Whether to extract the `"input"` or `"output"` type. Relevant to transforms, defaults, coerced primitives, etc.
   * - `"output"` — Default. Convert the output schema.
   * - `"input"` — Convert the input schema. */
  io?: "input" | "output";
  cycles?: "ref" | "throw";
  reused?: "ref" | "inline";
  external?:
    | {
        registry: $ZodRegistry<{ id?: string | undefined }>;
        uri?: ((id: string) => string) | undefined;
        defs: Record<string, JSONSchema.BaseSchema>;
      }
    | undefined;
}

/**
 * Parameters for the toJSONSchema function.
 */
export type ToJSONSchemaParams = Omit<JSONSchemaGeneratorParams, "processors" | "external">;

/**
 * Parameters for the toJSONSchema function when passing a registry.
 */
export interface RegistryToJSONSchemaParams extends ToJSONSchemaParams {
  uri?: (id: string) => string;
}

export interface ProcessParams {
  schemaPath: schemas.$ZodType[];
  path: (string | number)[];
}

export interface Seen {
  /** JSON Schema result for this Zod schema */
  schema: JSONSchema.BaseSchema;
  /** A cached version of the schema that doesn't get overwritten during ref resolution */
  def?: JSONSchema.BaseSchema;
  defId?: string | undefined;
  /** Number of times this schema was encountered during traversal */
  count: number;
  /** Cycle path */
  cycle?: (string | number)[] | undefined;
  isParent?: boolean | undefined;
  isOverride?: boolean | undefined;
  /** Schema to inherit JSON Schema properties from (set by processor for wrappers) */
  ref?: schemas.$ZodType | null;
  /** Maps the flattened `ref` schema to what this schema inherits in its place */
  inherit?: ((ref: JSONSchema.BaseSchema) => JSONSchema.BaseSchema) | undefined;
  /** JSON Schema property path for this schema */
  path?: (string | number)[] | undefined;
}

export interface ToJSONSchemaContext {
  processors: Record<string, Processor>;
  metadataRegistry: $ZodRegistry<Record<string, any>>;
  target: "draft-04" | "draft-07" | "draft-2020-12" | "openapi-3.0" | ({} & string);
  // must be schemas.$ZodType to prevent recursive type resolution error
  unrepresentable: "throw" | "any" | UnrepresentableHandler;
  override: (ctx: {
    // must be schemas.$ZodType to prevent recursive type resolution error
    zodSchema: schemas.$ZodType;
    jsonSchema: JSONSchema.BaseSchema;
    path: (string | number)[];
  }) => void;
  io: "input" | "output";
  counter: number;
  seen: Map<schemas.$ZodType, Seen>;
  /** Registry conversions share one `seen` map across every emitted schema. These hold the
   * `external` the whole-map passes below last ran for, so the passes are not repeated once per
   * schema — and still re-run if the map grows or `external` is swapped. `sharedEmitDoneFor`
   * covers both passes in `finalize`: the ref flattening and the `$defs` build.
   *
   * The passes are valid only while nothing they read has changed, so both are cleared in
   * `processSchema()` when the map grows, and in `JSONSchemaGenerator.emit()`, which can also change
   * the `cycles` and `reused` they branch on.
   *
   * One case is deliberately not covered: an `override` callback that writes to
   * `metadataRegistry` mid-conversion. It runs inside `finalize`, so a registry conversion has
   * nowhere left to clear the guards, and later schemas keep the ids the first pass saw. That
   * output was never coherent — before this, whether a shared subschema was inlined or extracted
   * depended on which registry entry happened to be emitted when the callback fired. */
  sharedDefsExtractedFor?: ToJSONSchemaContext["external"];
  sharedEmitDoneFor?: ToJSONSchemaContext["external"];
  cycles: "ref" | "throw";
  reused: "ref" | "inline";
  /** The `allOf` array of each intersection encountered during traversal, innermost first. `finalize` folds every emitted object holding one; see `foldIntersection`. */
  intersections: JSONSchema.BaseSchema[][];
  /** Rewrites a processor deferred to `finalize`, where the flatten has resolved every ref and the union branches are in place. */
  deferred: (() => void)[];
  extraDefs?: Map<string, JSONSchema.BaseSchema>;
  external?:
    | {
        registry: $ZodRegistry<{ id?: string | undefined }>;
        uri?: ((id: string) => string) | undefined;
        defs: Record<string, JSONSchema.BaseSchema>;
      }
    | undefined;
}

// function initializeContext<T extends schemas.$ZodType>(inputs: JSONSchemaGeneratorParams<T>): ToJSONSchemaContext<T> {
//   return {
//     processor: inputs.processor,
//     metadataRegistry: inputs.metadata ?? globalRegistry,
//     target: inputs.target ?? "draft-2020-12",
//     unrepresentable: inputs.unrepresentable ?? "throw",
//   };
// }

export function initializeContext(params: JSONSchemaGeneratorParams): ToJSONSchemaContext {
  // Normalize target: convert old non-hyphenated versions to hyphenated versions
  let target: ToJSONSchemaContext["target"] = params?.target ?? "draft-2020-12";
  if (target === "draft-4") target = "draft-04";
  if (target === "draft-7") target = "draft-07";

  return {
    processors: params.processors ?? {},
    metadataRegistry: params?.metadata ?? globalRegistry,
    target,
    unrepresentable: (params?.unrepresentable as ToJSONSchemaContext["unrepresentable"]) ?? "throw",
    override: (params?.override as any) ?? NOOP_OVERRIDE,
    io: params?.io ?? "output",
    counter: 0,
    seen: new Map(),
    sharedDefsExtractedFor: undefined,
    sharedEmitDoneFor: undefined,
    cycles: params?.cycles ?? "ref",
    reused: params?.reused ?? "inline",
    intersections: [],
    deferred: [],
    extraDefs: undefined as any,
    external: params?.external ?? undefined,
  };
}

/**
 * Applies the `unrepresentable` setting at a site that has no JSON Schema equivalent. Throws
 * `message` unless the setting (or the handler's return value) says otherwise. Returns `true` if a
 * custom JSON Schema was written into `json`, in which case the caller must not write its own.
 */
export function handleUnrepresentable(
  schema: schemas.$ZodType,
  ctx: ToJSONSchemaContext,
  json: JSONSchema.BaseSchema,
  params: ProcessParams,
  message: string
): boolean {
  let result: JSONSchema.BaseSchema | "throw" | "any" | undefined;
  if (typeof ctx.unrepresentable === "function") {
    (ctx as InternalContext)._needsClone = true;
    result = ctx.unrepresentable({
      zodSchema: schema,
      path: (params as MutProcessParams)[MUT_PATH] ? params.path.slice() : params.path,
      message,
    });
  } else {
    result = ctx.unrepresentable;
  }
  if (result === "any") return false;
  if (result === undefined || result === "throw") throw new Error(message);
  if (result && typeof result === "object") assignProps(json, result);
  return true;
}

function countOverwrites(schema: schemas.$ZodType): number {
  const checks = schema._zod.def.checks;
  if (!checks) return 0;
  let n = 0;
  for (let i = 0; i < checks.length; i++) {
    if (checks[i]!._zod.def.check === "overwrite") n++;
  }
  return n;
}

// on output, a parent before a new overwrite describes the pre-overwrite value and would leak stale allOf/$ref or throws
function canInheritParent(schema: schemas.$ZodType, parent: schemas.$ZodType, ctx: ToJSONSchemaContext): boolean {
  return ctx.io !== "output" || countOverwrites(schema) === countOverwrites(parent);
}

// internal bookkeeping attached only to one-shot contexts so JSONSchemaGenerator and registry modes keep full scans
type InternalContext = ToJSONSchemaContext & {
  _oneShot?: boolean | undefined;
  _hasMetaId?: boolean | undefined;
  _hasCycle?: boolean | undefined;
  _hasDefs?: boolean | undefined;
  _hasAnyOf?: boolean | undefined;
  _needsClone?: boolean | undefined;
  [REF_NODES]?: schemas.$ZodType[] | undefined;
};

type MutProcessParams = ProcessParams & { [MUT_PATH]?: boolean | undefined };

// push/pop onto the shared traversal path when processSchema owns _params so nested fields allocate neither path copies nor wrapper objects
/** @internal */
export function processChild(
  schema: schemas.$ZodType,
  ctx: ToJSONSchemaContext,
  params: ProcessParams,
  seg1: string | number,
  seg2?: string | number
): JSONSchema.BaseSchema {
  if ((params as MutProcessParams)[MUT_PATH]) {
    const path = params.path;
    const prevLen = path.length;
    path.push(seg1);
    if (seg2 !== undefined) path.push(seg2);
    try {
      return processSchema(schema, ctx, params);
    } finally {
      path.length = prevLen;
    }
  }
  return processSchema(schema, ctx, {
    schemaPath: params.schemaPath,
    path: seg2 !== undefined ? [...params.path, seg1, seg2] : [...params.path, seg1],
  });
}

// skip ancestor chain walks in one-shot inline mode when no ancestor can contribute metadata, $ref, or custom emission
function needsParentWalk(parent: schemas.$ZodType, child: schemas.$ZodType, ctx: InternalContext): boolean {
  if (
    !ctx._oneShot ||
    ctx.override !== NOOP_OVERRIDE ||
    ctx.reused === "ref" ||
    ctx.external ||
    typeof ctx.unrepresentable === "function"
  ) {
    return canInheritParent(child, parent, ctx);
  }
  const checkOw = ctx.io === "output";
  let prevOw = checkOw ? countOverwrites(child) : 0;
  let p: schemas.$ZodType | undefined = parent;
  let prev: schemas.$ZodType = child;
  let hops = 0;
  while (p) {
    if (checkOw) {
      const nextOw = countOverwrites(p);
      if (prevOw !== nextOw) return false;
      prevOw = nextOw;
    }
    if (
      ++hops > 64 ||
      ctx.seen.has(p) ||
      ctx.metadataRegistry.get(p) !== undefined ||
      p._zod.toJSONSchema !== undefined ||
      (p._zod.processJSONSchema !== undefined && hasOwn(p._zod, "processJSONSchema")) ||
      p._zod._processJSONSchema !== prev._zod._processJSONSchema ||
      p._zod.def.type !== prev._zod.def.type
    ) {
      return true;
    }
    prev = p;
    p = p._zod.parent;
  }
  return false;
}

// never rename this back to `process`: bundler polyfills inject a top-level `const process` that a lexical declaration of the same name collides with (#6397)
export function processSchema<T extends schemas.$ZodType>(
  schema: T,
  ctx: ToJSONSchemaContext,
  _params?: ProcessParams
): JSONSchema.BaseSchema {
  const params: MutProcessParams = _params ?? { path: [], schemaPath: [], [MUT_PATH]: true };
  const zod = schema._zod;
  const def = zod.def as schemas.$ZodTypes["_zod"]["def"];
  const ictx = ctx as InternalContext;

  // check for schema in seens
  const seen = ctx.seen.get(schema);

  if (seen) {
    seen.count++;
    ictx._needsClone = true;

    // check if cycle
    const isCycle = params.schemaPath.includes(schema);
    if (isCycle) {
      seen.cycle = params[MUT_PATH] ? params.path.slice() : params.path;
      ictx._hasCycle = true;
    }

    return seen.schema;
  }

  // initialize all Seen fields as own properties for one monomorphic shape and Object.prototype pollution resistance
  const result: Seen = {
    schema: {},
    def: undefined as any,
    defId: undefined,
    count: 1,
    cycle: undefined,
    isParent: undefined,
    isOverride: undefined,
    ref: undefined as any,
    inherit: undefined,
    path:
      !ictx._oneShot || ctx.override !== NOOP_OVERRIDE
        ? params[MUT_PATH]
          ? params.path.slice()
          : params.path
        : undefined,
  };
  ctx.seen.set(schema, result);
  ctx.sharedDefsExtractedFor = undefined;
  ctx.sharedEmitDoneFor = undefined;

  let ownProc: ((ctx: ToJSONSchemaContext, json: JSONSchema.BaseSchema, params: ProcessParams) => void) | undefined;
  let customProc = false;
  // custom method overrides default behavior
  const overrideSchema = zod.toJSONSchema?.();
  if (overrideSchema) {
    result.schema = overrideSchema as any;
    result.isOverride = true;
    ictx._needsClone = true;
  } else {
    const schemaPath = params.schemaPath;
    schemaPath.push(schema);
    try {
      ownProc =
        zod.processJSONSchema !== undefined && hasOwn(zod, "processJSONSchema") ? zod.processJSONSchema : undefined;
      let protoProc: Processor | undefined;
      if (!ownProc && zod._processJSONSchema !== undefined) {
        if (!("_processJSONSchema" in Object.prototype)) {
          protoProc = zod._processJSONSchema;
        } else if (hasOwn(zod, "_processJSONSchema")) {
          protoProc = zod._processJSONSchema;
        } else {
          const zodProto = Object.getPrototypeOf(zod);
          if (zodProto && zodProto !== Object.prototype && hasOwn(zodProto, "_processJSONSchema")) {
            protoProc = zodProto._processJSONSchema;
          }
        }
      }
      if (ownProc) {
        customProc = true;
        ictx._needsClone = true;
        ownProc(ctx, result.schema, params[MUT_PATH] ? { schemaPath, path: params.path.slice() } : params);
      } else {
        const proc = protoProc ?? ctx.processors[def.type];
        if (!proc) {
          throw new Error(`[toJSONSchema]: Non-representable type encountered: ${def.type}`);
        }
        if ((proc as { [BUILTIN_PROC]?: 1 })[BUILTIN_PROC] === 1) {
          proc(schema, ctx, result.schema, params);
        } else {
          customProc = true;
          ictx._needsClone = true;
          proc(schema, ctx, result.schema, params[MUT_PATH] ? { schemaPath, path: params.path.slice() } : params);
        }
      }

      const parent = zod.parent as T;

      if (parent && (ownProc ? canInheritParent(schema, parent, ctx) : needsParentWalk(parent, schema, ictx))) {
        // Also set ref if processor didn't (for inheritance)
        if (!result.ref) result.ref = parent;
        processSchema(parent, ctx, params);
        ctx.seen.get(parent)!.isParent = true;
      }
      if (result.ref) {
        if (!ictx[REF_NODES]) ictx[REF_NODES] = [];
        ictx[REF_NODES].push(schema);
      }
    } finally {
      schemaPath.pop();
    }
  }

  // metadata
  const meta = ctx.metadataRegistry.get(schema);
  if (meta) {
    ictx._needsClone = true;
    if (meta.id !== undefined) ictx._hasMetaId = true;
    assignProps(result.schema, meta);
  }

  if (
    ctx.io === "input" &&
    (hasOwn(result.schema, "examples") || hasOwn(result.schema, "default")) &&
    isTransforming(schema)
  ) {
    // examples/defaults only apply to output type of pipe
    delete result.schema.examples;
    delete result.schema.default;
  }

  // set prefault as default
  if (hasOwn(result.schema, "_prefault")) {
    if (ctx.io === "input" && result.schema.default === undefined) result.schema.default = result.schema._prefault;
    delete result.schema._prefault;
  }

  // pulling fresh from ctx.seen only when custom code could have overwritten the entry
  return customProc ? ctx.seen.get(schema)!.schema : result.schema;
}

/** @deprecated Renamed to `processSchema`. An export alias declares no binding, so it is safe to keep. */
export { processSchema as process };

// Escape a reference token for use in a JSON Pointer fragment (RFC 6901): `~` becomes `~0` and `/` becomes `~1`. The `~` replacement must run first.
function encodeJSONPointerSegment(segment: string): string {
  return segment.replace(/~/g, "~0").replace(/\//g, "~1");
}

export function extractDefs<T extends schemas.$ZodType>(
  ctx: ToJSONSchemaContext,
  schema: T
  // params: EmitParams
): void {
  // iterate over seen map;
  const root = ctx.seen.get(schema);

  if (!root) throw new Error("Unprocessed schema. This is a bug in Zod.");

  // With `external` set, every registered schema resolves through the external branch of `makeURI`, so the root branch below produces the same ref the external branch would — this pass is identical whichever schema it is called with, and only needs to run once.
  if (ctx.external && ctx.sharedDefsExtractedFor === ctx.external) return;

  const ictx = ctx as InternalContext;
  const defsSegment = ctx.target === "draft-2020-12" ? "$defs" : "definitions";

  // returns a ref to the schema defId will be empty if the ref points to an external schema (or #)
  const makeURI = (s: schemas.$ZodType, seen: Seen): { ref: string; defId?: string } => {
    // comparing the seen objects because sometimes multiple schemas map to the same seen object. e.g. lazy

    // external is configured
    if (ctx.external) {
      const externalId = ctx.external.registry.get(s)?.id; // ?? "__shared";// `__schema${ctx.counter++}`;

      // check if schema is in the external registry
      const uriGenerator = ctx.external.uri ?? ((id: string) => id);
      if (externalId) {
        return { ref: uriGenerator(externalId) };
      }

      // otherwise, add to __shared
      const id: string = seen.defId ?? (own(seen.schema, "id") as string) ?? `schema${ctx.counter++}`;
      seen.defId = id; // set defId so it will be reused if needed
      return { defId: id, ref: `${uriGenerator("__shared")}#/${defsSegment}/${encodeJSONPointerSegment(id)}` };
    }

    const uriPrefix = `#`;
    const defUriPrefix = `${uriPrefix}/${defsSegment}/`;
    const schemaId = own(seen.schema, "id") as string | undefined;

    // an id-less root has nowhere to be extracted to, so it stays inline and self-references as `#`
    if (seen === root && !schemaId) {
      return { ref: uriPrefix };
    }

    // self-contained schema
    const defId = schemaId ?? `__schema${ctx.counter++}`;
    return { defId, ref: defUriPrefix + encodeJSONPointerSegment(defId) };
  };

  // stored cached version in `def` property remove all properties, set $ref
  const extractToDef = (s: schemas.$ZodType, seen: Seen): void => {
    // if the schema is already a reference, do not extract it
    if (own(seen.schema, "$ref")) {
      return;
    }
    const { ref, defId } = makeURI(s, seen);

    seen.def = { ...seen.schema };
    // defId won't be set if the schema is a reference to an external schema or if the schema is the root schema
    if (defId) {
      seen.defId = defId;
      ictx._hasDefs = true;
    }
    // wipe away all properties except $ref
    const targetSchema = seen.schema;
    for (const key of Object.keys(targetSchema)) {
      delete targetSchema[key];
    }
    targetSchema.$ref = ref;
  };

  // one-shot inline conversion with no ids, cycles, or external registry keeps root.schema in place without extracting
  if (
    ictx._oneShot &&
    !ctx.external &&
    !ictx._hasMetaId &&
    !ictx._hasCycle &&
    ctx.reused !== "ref" &&
    !own(root.schema, "id")
  ) {
    return;
  }

  // Track ids to detect duplicates across different schemas
  let idToSchema: Map<string, schemas.$ZodType> | undefined;
  let idSchemas: Set<schemas.$ZodType> | undefined;
  if (!ictx._oneShot || ictx._hasMetaId) {
    for (const s of ctx.seen.keys()) {
      const id = ctx.metadataRegistry.get(s)?.id;
      if (id) {
        if (!idToSchema) {
          idToSchema = new Map();
          idSchemas = new Set();
        }
        const existing = idToSchema.get(id);
        if (existing && existing !== s) {
          throw new Error(
            `Duplicate schema id "${id}" detected during JSON Schema conversion. Two different schemas cannot share the same id when converted together.`
          );
        }
        idToSchema.set(id, s);
        idSchemas!.add(s);
      }
    }
  }

  // throw on cycles

  // break cycles
  if (ctx.cycles === "throw" && (!ictx._oneShot || ictx._hasCycle)) {
    for (const seen of ctx.seen.values()) {
      if (seen.cycle) {
        throw new Error(
          "Cycle detected: " +
            `#/${seen.cycle?.join("/")}/<root>` +
            '\n\nSet the `cycles` parameter to `"ref"` to resolve cyclical schemas with defs.'
        );
      }
    }
  }

  // extract schemas into $defs
  ctx.seen.forEach((seen, s) => {
    // convert root schema to # $ref
    if (schema === s) {
      extractToDef(s, seen); // this has special handling for the root schema
      return;
    }

    // extract schemas that are in the external registry
    if (ctx.external) {
      const ext = ctx.external.registry.get(s)?.id;
      if (ext) {
        extractToDef(s, seen);
        return;
      }
    }

    // extract schemas with `id` meta
    if (idSchemas?.has(s)) {
      extractToDef(s, seen);
      return;
    }

    // break cycles
    if (seen.cycle) {
      // any
      extractToDef(s, seen);
      return;
    }

    // extract reused schemas
    if (seen.count > 1 && ctx.reused === "ref") {
      extractToDef(s, seen);
    }
  });

  if (ctx.external) ctx.sharedDefsExtractedFor = ctx.external;
}

// splices bare nested `anyOf` branches into the parent `anyOf` (#6673)
function flattenAnyOf(schema: JSONSchema.BaseSchema, visiting?: Set<JSONSchema.BaseSchema>): void {
  const options = hasOwn(schema, "anyOf") ? schema.anyOf : undefined;
  if (!Array.isArray(options) || !options.length) return;

  let seen = visiting;
  let flat: JSONSchema.JSONSchema[] | undefined;
  for (let i = 0; i < options.length; i++) {
    const opt = options[i]!;
    if (opt && typeof opt === "object" && hasOwn(opt, "anyOf") && Array.isArray((opt as JSONSchema.BaseSchema).anyOf)) {
      const inner = opt as JSONSchema.BaseSchema;
      if (!seen) seen = new Set([schema]);
      if (!seen.has(inner)) {
        seen.add(inner);
        flattenAnyOf(inner, seen);
        seen.delete(inner);
        const keys = Object.keys(inner);
        if (keys.length === 1 && keys[0] === "anyOf") {
          if (!flat) flat = options.slice(0, i);
          const nested = inner.anyOf!;
          for (let j = 0; j < nested.length; j++) flat.push(nested[j]!);
          continue;
        }
      }
    }
    if (flat) flat.push(opt);
  }
  if (flat) schema.anyOf = flat;
}

function flattenAllAnyOf(ctx: ToJSONSchemaContext, compact?: boolean): void {
  const isOA30 = ctx.target === "openapi-3.0";
  let targets: JSONSchema.BaseSchema[] | undefined;
  for (const seen of ctx.seen.values()) {
    const target = seen.def ?? seen.schema;
    if (hasOwn(target, "anyOf")) {
      flattenAnyOf(target);
      if (compact && !isOA30) {
        if (!targets) targets = [];
        targets.push(target);
      }
    }
    if (
      isOA30 &&
      hasOwn(target, "items") &&
      target.items &&
      typeof target.items === "object" &&
      !Array.isArray(target.items)
    ) {
      flattenAnyOf(target.items as JSONSchema.BaseSchema);
    }
  }
  if (targets) {
    for (let i = 0; i < targets.length; i++) compactTypeUnion(targets[i]!);
  }
}

/** Rewrites `anyOf: [{type: "a"}, {type: "b"}]` to `type: ["a", "b"]`, which every JSON Schema draft treats as equivalent and most consumers render far better for the nullable case. Only branches that are a bare type assertion qualify — anything carrying a constraint, `$ref`, `const` or metadata is left alone. Runs after `flattenRef`, so a branch an override decorated or `$defs` extraction turned into a `$ref` is no longer bare and correctly stays in `anyOf`. `oneOf` is excluded: `integer` and `number` overlap, so "exactly one" and "at least one" are not the same there. OpenAPI 3.0 is excluded: its `type` must be a single string. */
function compactTypeUnion(schema: JSONSchema.BaseSchema, visiting?: Set<JSONSchema.BaseSchema>): void {
  const options = hasOwn(schema, "anyOf") ? schema.anyOf : undefined;
  if (!Array.isArray(options) || options.length === 0 || (hasOwn(schema, "type") && schema.type !== undefined)) return;

  let seen = visiting;
  const types: JSONSchema.SchemaType[] = [];
  for (const option of options) {
    if (!option || typeof option !== "object") return;
    // A branch that is itself a compactible union folds into this one — nested `anyOf` and a flat `type` array say the same thing. Compacting it first also makes the result independent of the order this pass walks the seen map in.
    if (hasOwn(option, "anyOf")) {
      if (!seen) seen = new Set([schema]);
      if (seen.has(option as JSONSchema.BaseSchema)) return;
      seen.add(option as JSONSchema.BaseSchema);
      compactTypeUnion(option as JSONSchema.BaseSchema, seen);
      seen.delete(option as JSONSchema.BaseSchema);
    }
    const keys = Object.keys(option);
    if (keys.length !== 1 || keys[0] !== "type") return;
    const type = (option as JSONSchema.BaseSchema).type;
    for (const member of Array.isArray(type) ? type : [type]) {
      if (typeof member !== "string") return;
      if (!types.includes(member)) types.push(member);
    }
  }

  delete schema.anyOf;
  // A `type` array must be non-empty and unique (metaschema); a single member is spelled as a bare string.
  schema.type = types.length === 1 ? types[0] : types;
}

/** Keywords `foldIntersection` knows how to combine. Anything else — `$ref`, `patternProperties`,
 * an annotation like `description` — makes a member unfoldable, so a constraint this does not
 * understand leaves the `allOf` alone instead of being silently dropped or misattributed. */
const FOLDABLE_KEYS = /*@__PURE__*/ new Set(["type", "properties", "required", "additionalProperties"]);
const UNION_KEYS = ["oneOf", "anyOf"] as const;

function pushUniqueJson<T>(list: T[], item: T): void {
  const s = JSON.stringify(item);
  for (let i = 0; i < list.length; i++) {
    if (JSON.stringify(list[i]) === s) return;
  }
  list.push(item);
}

/** A member's constraint on a key it does not declare itself. A `catchall` states one; `false`, an absent `additionalProperties`, and the empty schema a loose object emits state nothing. */
function undeclaredConstraint(member: JSONSchema.ObjectSchema): JSONSchema.BaseSchema | null {
  const extra = own(member, "additionalProperties");
  if (extra === undefined || extra === false || typeof extra !== "object" || extra === null) return null;
  return Object.keys(extra).length ? (extra as JSONSchema.BaseSchema) : null;
}

type DeclinedEntry = [JSONSchema.BaseSchema[], JSONSchema.BaseSchema[]];

/** Combines object members into the single object they describe together, or returns `null` if any of them carries a keyword outside {@link FOLDABLE_KEYS}. */
function foldObjects(members: JSONSchema._JSONSchema[], declined: DeclinedEntry[]): JSONSchema.ObjectSchema | null {
  const objects: JSONSchema.ObjectSchema[] = [];
  for (const member of members) {
    // A boolean subschema is legal JSON Schema and carries no keywords to fold.
    if (!member || typeof member !== "object" || own(member, "type") !== "object") return null;
    for (const key of Object.keys(member)) {
      if (!FOLDABLE_KEYS.has(key)) return null;
    }
    objects.push(member as JSONSchema.ObjectSchema);
  }

  const nested: DeclinedEntry[] = [];
  const properties: Record<string, JSONSchema._JSONSchema> = {};
  const required = new Set<string>();
  for (const object of objects) {
    const objProps = own(object, "properties");
    if (objProps) {
      for (const key of Object.keys(objProps)) {
        // `in` would report a `__proto__` key as already present via the prototype chain and skip it.
        if (hasOwn(properties, key)) continue;
        // Every member constrains this key: the ones that declare it say how, and a `catchall` member constrains it too even though it does not name it. The key has to satisfy all of them, which is the same intersection one level down.
        const parts: JSONSchema._JSONSchema[] = [];
        for (const other of objects) {
          const otherProps = own(other, "properties");
          const part = (otherProps && own(otherProps, key)) ?? undeclaredConstraint(other);
          if (part === null || part === undefined) continue;
          pushUniqueJson(parts, part);
        }
        let merged: JSONSchema._JSONSchema;
        if (parts.length === 1) {
          merged = parts[0]!;
        } else {
          const sub = foldObjects(parts, nested);
          if (sub) {
            merged = sub;
          } else {
            const fallback: JSONSchema.BaseSchema = { allOf: parts as JSONSchema.BaseSchema[] };
            nested.push([parts as JSONSchema.BaseSchema[], [fallback]]);
            merged = fallback;
          }
        }
        assignProp(properties, key, merged);
      }
    }
    for (const key of own(object, "required") ?? []) required.add(key);
  }

  const folded: JSONSchema.ObjectSchema = { type: "object", properties };
  if (required.size) folded.required = [...required];
  // A key no member declares is rejected only when every member rejects it, so the fold is closed only when every member is. Otherwise it carries whatever the `catchall` members demand of such a key.
  if (objects.every((object) => own(object, "additionalProperties") === false)) {
    folded.additionalProperties = false;
  } else {
    const constraints: JSONSchema.BaseSchema[] = [];
    for (const object of objects) {
      const constraint = undeclaredConstraint(object);
      if (constraint) pushUniqueJson(constraints, constraint);
    }
    if (constraints.length === 1) folded.additionalProperties = constraints[0]!;
    else if (constraints.length > 1) {
      const extra: JSONSchema.BaseSchema = { allOf: constraints };
      nested.push([constraints, [extra]]);
      folded.additionalProperties = extra;
    }
  }
  declined.push(...nested);
  return folded;
}

/** `additionalProperties` in an `allOf` member sees only that member's own `properties`, so two
 * closed object members reject each other's keys and the schema validates nothing. Zod's parser
 * pools the key sets instead — `handleIntersectionResults` reports a key as unrecognized only when
 * *every* side rejects it — so the emitted schema has to pool them too, and folding the members
 * into one object is the encoding that says so on every target.
 *
 * This runs from `finalize`, after `extractDefs`, which is what keeps it clear of the `$ref`
 * machinery: a member extracted into `$defs` is already a `$ref` by now and declines to fold, so it
 * keeps its reference and its own closedness rather than being inlined as a stale copy. */
function foldIntersection(json: JSONSchema.BaseSchema, declined: DeclinedEntry[]): boolean {
  const allOf = own(json, "allOf");
  if (!Array.isArray(allOf) || allOf.length < 2) return true;
  // an override runs before this pass and may have written object keywords onto the intersection itself
  for (const key of FOLDABLE_KEYS) if (hasOwn(json, key)) return true;
  if (hasOwn(json, "unevaluatedProperties")) return true;

  // An intersection distributes over a union: `A & (X | Y)` is `(A & X) | (A & Y)`. Only the first union is distributed over; a second one stays among the members every branch folds against, where it fails the object check and declines the whole intersection rather than multiplying out.
  const unions = allOf.filter((m) => m && typeof m === "object" && UNION_KEYS.some((k) => Array.isArray(own(m, k))));

  let folded: JSONSchema.BaseSchema | null = null;
  if (!unions.length) {
    folded = foldObjects(allOf, declined);
  } else {
    const union = unions[0]!;
    const keyword = UNION_KEYS.find((k) => Array.isArray(own(union, k)))!;
    if (Object.keys(union).length !== 1) return false;
    const rest = allOf.filter((m) => m !== union);
    const branchDeclined: DeclinedEntry[] = [];
    const branches = (union[keyword] as JSONSchema._JSONSchema[]).map((branch) =>
      foldObjects([...rest, branch], branchDeclined)
    );
    if (branches.some((b) => !b)) return false;
    declined.push(...branchDeclined);
    folded = { [keyword]: branches } as JSONSchema.BaseSchema;
  }
  if (!folded) return false;

  delete json.allOf;
  assignProps(json, folded);
  return true;
}

function openDeclinedIntersections(ctx: ToJSONSchemaContext, root: Seen, declined: DeclinedEntry[]): void {
  const byRef = new Map<string, Seen>();
  for (const seen of ctx.seen.values()) {
    const ref = own(seen.schema, "$ref");
    if (seen.def && typeof ref === "string" && !byRef.has(ref)) {
      byRef.set(ref, seen);
    }
  }
  const supportsUnevaluated = ctx.target === "draft-2020-12" || ctx.target === "draft-2019-09";
  const defsSegment = ctx.target === "draft-2020-12" ? "$defs" : "definitions";
  const openedDefs = new Set<Seen>();
  const partialOpenDefs = new Map<Seen, string>();
  const intersectionRefs = new Set<JSONSchema.BaseSchema>();
  const seenClassify = new Set<object>();
  const classifyCache = new Map<object, number>();
  const seenOpen = new Set<object>();
  const openCache = new Map<object, JSONSchema._JSONSchema>();
  let classifyCycle = false;
  let openCycle = false;
  let usedIds: Set<string> | undefined;

  const allocDefId = () => {
    if (!usedIds) {
      usedIds = new Set();
      for (const s of ctx.seen.values()) if (s.defId) usedIds.add(s.defId);
      if (ctx.extraDefs) for (const id of ctx.extraDefs.keys()) usedIds.add(id);
    }
    let defId = `__schema${ctx.counter++}`;
    while (usedIds.has(defId)) defId = `__schema${ctx.counter++}`;
    usedIds.add(defId);
    return defId;
  };
  const makeDefRef = (defId: string) =>
    ctx.external
      ? `${(ctx.external.uri ?? ((id: string) => id))("__shared")}#/${defsSegment}/${defId}`
      : `#/${defsSegment}/${defId}`;

  // promote an id-less cyclic root into $defs so standalone root stays closed via $ref + unevaluatedProperties
  const promoteRoot = () => {
    if (root.defId || ctx.external || !supportsUnevaluated) return;
    const defId = allocDefId();
    root.defId = defId;
    (ctx as InternalContext)._hasDefs = true;
    const newRef = makeDefRef(defId);
    byRef.delete("#");
    byRef.set(newRef, root);
    const rewrite = (obj: JSONSchema.BaseSchema | undefined) => {
      if (obj && own(obj, "$ref") === "#") obj.$ref = newRef;
    };
    for (const s of ctx.seen.values()) {
      rewrite(s.schema);
      rewrite(s.def);
    }
    for (const r of intersectionRefs) rewrite(r);
  };

  // returns -1 if node cannot match an object, else bitmask: bit 1 = has closed constraint, bit 2 = closes every accepted object
  const classify = (node: JSONSchema._JSONSchema): number => {
    if (typeof node !== "object" || !node) return node === true ? 0 : -1;
    const cached = classifyCache.get(node);
    if (cached !== undefined) return cached;
    if (seenClassify.has(node)) {
      classifyCycle = true;
      return 0;
    }
    const notVal = own(node, "not");
    const typeVal = own(node, "type");
    const constVal = own(node, "const");
    const enumVal = own(node, "enum");
    const isObjVal = (v: unknown) => !!v && typeof v === "object" && !Array.isArray(v);
    if (
      (notVal && typeof notVal === "object" && !Object.keys(notVal).length) ||
      (typeVal !== undefined && !(Array.isArray(typeVal) ? typeVal.includes("object") : typeVal === "object")) ||
      (constVal !== undefined && !isObjVal(constVal)) ||
      (Array.isArray(enumVal) && !enumVal.some(isObjVal))
    ) {
      classifyCache.set(node, -1);
      return -1;
    }
    const prevCycle = classifyCycle;
    classifyCycle = false;
    seenClassify.add(node);
    let bits = own(node, "additionalProperties") === false || own(node, "unevaluatedProperties") === false ? 3 : 0;
    const ref = own(node, "$ref");
    if (typeof ref === "string") {
      const target = byRef.get(ref);
      if (target) {
        if (openedDefs.has(target)) bits |= 3;
        else if (target.def) {
          const sub = classify(target.def);
          if (sub < 0) bits = -1;
          else bits |= sub;
        }
      }
    }
    const allOf = own(node, "allOf");
    if (bits >= 0 && Array.isArray(allOf)) {
      for (const m of allOf) {
        const sub = classify(m);
        if (sub < 0) {
          bits = -1;
          break;
        }
        bits |= sub;
      }
    }
    if (bits >= 0) {
      for (const k of UNION_KEYS) {
        const bs = own(node, k);
        if (!Array.isArray(bs)) continue;
        let anyObj = false;
        let allClosed = true;
        for (const b of bs) {
          const sub = classify(b);
          if (sub < 0) continue;
          anyObj = true;
          bits |= sub & 1;
          if (!(sub & 2)) allClosed = false;
        }
        if (!anyObj) {
          bits = -1;
          break;
        }
        if (allClosed) bits |= 3;
      }
    }
    seenClassify.delete(node);
    const hadCycle = classifyCycle;
    classifyCycle = prevCycle || hadCycle;
    if (!hadCycle) classifyCache.set(node, bits);
    return bits;
  };

  const openMember = (node: JSONSchema._JSONSchema): JSONSchema._JSONSchema => {
    if (typeof node !== "object" || !node) return node;
    const ref = own(node, "$ref");
    if (typeof ref !== "string") {
      const cached = openCache.get(node);
      if (cached !== undefined) return cached;
    }
    if (seenOpen.has(node)) {
      openCycle = true;
      return node;
    }
    const prevCycle = openCycle;
    openCycle = false;
    seenOpen.add(node);
    let copy: JSONSchema.BaseSchema | undefined;
    const clone = () => {
      if (!copy) copy = { ...node };
      return copy;
    };
    if (own(node, "additionalProperties") === false) delete clone().additionalProperties;
    if (own(node, "unevaluatedProperties") === false) delete clone().unevaluatedProperties;
    if (typeof ref === "string") {
      const target = byRef.get(ref);
      // external top-level registered documents are standalone contracts and must keep their own closedness
      if (target?.def && !(ctx.external && !target.defId)) {
        if (openedDefs.has(target)) {
          intersectionRefs.add(clone());
        } else {
          const bits = classify(target.def);
          if (bits === 3) {
            if (target === root && !target.defId) {
              promoteRoot();
              const rootRef = own(root.schema, "$ref");
              if (copy && own(copy, "$ref") === "#" && typeof rootRef === "string") copy.$ref = rootRef;
            }
            openedDefs.add(target);
            classifyCache.delete(target.def);
            const opened = openMember(target.def) as JSONSchema.BaseSchema;
            if (opened !== target.def) {
              for (const k of Object.keys(target.def)) delete target.def[k];
              assignProps(target.def, opened);
            }
            intersectionRefs.add(clone());
          } else if (bits > 0) {
            // partially-closed def (e.g. mixed union): extract an open $defs variant so cycles stay acyclic and standalone uses stay closed
            let openRef = partialOpenDefs.get(target);
            if (!openRef) {
              const defId = allocDefId();
              openRef = makeDefRef(defId);
              partialOpenDefs.set(target, openRef);
              const openDef: JSONSchema.BaseSchema = {};
              if (!ctx.extraDefs) ctx.extraDefs = new Map();
              ctx.extraDefs.set(defId, openDef);
              const opened = openMember(target.def) as JSONSchema.BaseSchema;
              assignProps(openDef, opened);
              if (target.defId && own(openDef, "id") === target.defId) delete openDef.id;
            }
            clone().$ref = openRef;
          }
        }
      }
    }
    const allOf = own(node, "allOf");
    if (Array.isArray(allOf)) {
      const mapped = allOf.map(openMember);
      if (mapped.some((m, i) => m !== allOf[i])) clone().allOf = mapped as JSONSchema.BaseSchema[];
    }
    for (const k of UNION_KEYS) {
      const bs = own(node, k);
      if (!Array.isArray(bs)) continue;
      const mapped = bs.map((b) => (classify(b) >= 0 ? openMember(b) : b));
      if (mapped.some((b, i) => b !== bs[i])) clone()[k] = mapped as JSONSchema.BaseSchema[];
    }
    seenOpen.delete(node);
    const res = copy ?? node;
    const hadCycle = openCycle;
    openCycle = prevCycle || hadCycle;
    if (!hadCycle && typeof ref !== "string") openCache.set(node, res);
    return res;
  };

  for (const [allOf, targets] of declined) {
    let objCount = 0;
    let anyClosed = false;
    let allClosed = true;
    const mask = allOf.map((m) => {
      const bits = classify(m);
      if (bits >= 0) {
        objCount++;
        if (bits & 1) anyClosed = true;
        if (!(bits & 2)) allClosed = false;
      }
      return bits;
    });
    if (objCount < 2 || !anyClosed) continue;
    const opened = allOf.map((m, i) => (mask[i]! >= 0 ? openMember(m) : m)) as JSONSchema.BaseSchema[];
    for (const json of targets) {
      json.allOf = opened;
      if (allClosed && supportsUnevaluated) json.unevaluatedProperties = false;
    }
  }

  if (supportsUnevaluated && openedDefs.size) {
    const closedRefs = new Set<string>();
    for (const seen of openedDefs) {
      const ref = own(seen.schema, "$ref");
      if (typeof ref === "string") closedRefs.add(ref);
    }
    if (closedRefs.size) {
      const closeRef = (node: JSONSchema.BaseSchema | undefined) => {
        const ref = node && own(node, "$ref");
        if (
          node &&
          typeof ref === "string" &&
          closedRefs.has(ref) &&
          !intersectionRefs.has(node) &&
          own(node, "unevaluatedProperties") === undefined &&
          own(node, "additionalProperties") === undefined
        ) {
          node.unevaluatedProperties = false;
        }
      };
      for (const seen of ctx.seen.values()) {
        closeRef(seen.schema);
        if (!openedDefs.has(seen)) closeRef(seen.def);
      }
    }
  }
}

export function finalize<T extends schemas.$ZodType>(
  ctx: ToJSONSchemaContext,
  schema: T
): ZodStandardJSONSchemaPayload<T> {
  const root = ctx.seen.get(schema);
  if (!root) throw new Error("Unprocessed schema. This is a bug in Zod.");

  const dedupAgainstDef = (target: JSONSchema.BaseSchema, def: JSONSchema.BaseSchema) => {
    for (const key of Object.keys(target)) {
      if (key === "$ref" || key === "allOf") continue;
      if (hasOwn(def, key) && JSON.stringify(target[key]) === JSON.stringify(def[key])) {
        delete target[key];
      }
    }
  };

  // flatten refs - inherit properties from parent schemas
  const hasOverride = ctx.override !== NOOP_OVERRIDE;
  const legacyRef = ctx.target === "draft-07" || ctx.target === "draft-04" || ctx.target === "openapi-3.0";
  const flattenRef = (zodSchema: schemas.$ZodType) => {
    const seen = ctx.seen.get(zodSchema);

    // already processed or skipped by a custom toJSONSchema override
    if (!seen || seen.ref === null) return;

    const schema = seen.def ?? seen.schema;
    const ref = seen.ref;
    seen.ref = null; // prevent infinite recursion

    if (ref) {
      flattenRef(ref);

      const refSeen = ctx.seen.get(ref)!;
      const refSchema = refSeen.schema;
      const inherited = seen.inherit ? seen.inherit(refSchema) : refSchema;
      const isParentRef = zodSchema._zod.parent === ref;

      // merge referenced schema into current without overwriting child keys
      if (own(inherited, "$ref") && legacyRef) {
        // older drafts can't combine $ref with other properties
        const allOf = own(schema, "allOf") ?? [];
        allOf.push(inherited);
        schema.allOf = allOf;
      } else if (isParentRef) {
        // for parent chains only $ref and allOf survive onto the refined child
        if (hasOwn(inherited, "$ref") && !hasOwn(schema, "$ref")) (schema as any).$ref = inherited.$ref;
        if (hasOwn(inherited, "allOf") && !hasOwn(schema, "allOf")) (schema as any).allOf = inherited.allOf;
      } else {
        for (const key of Object.keys(inherited)) {
          if (!hasOwn(schema, key)) assignProp(schema, key, (inherited as Record<string, unknown>)[key]);
        }
      }

      // When ref was extracted to $defs, remove properties that match the definition
      if (own(refSchema, "$ref") && refSeen.def) dedupAgainstDef(schema, refSeen.def);
    }

    // If parent was extracted (has $ref), propagate $ref to this schema. This handles cases like: readonly().meta({id}).describe() where processor sets ref to innerType but parent should be referenced
    const parent = seen.isOverride ? undefined : zodSchema._zod.parent;
    if (parent && parent !== ref && canInheritParent(zodSchema, parent, ctx) && ctx.seen.has(parent)) {
      // Ensure parent is processed first so its def has inherited properties
      flattenRef(parent);
      const parentSeen = ctx.seen.get(parent);
      const parentRef = parentSeen && own(parentSeen.schema, "$ref");
      if (parentRef) {
        schema.$ref = parentRef;
        // De-duplicate with parent's definition
        if (parentSeen.def) dedupAgainstDef(schema, parentSeen.def);
      }
    }

    // execute overrides
    if (hasOverride) {
      ctx.override({
        zodSchema: zodSchema as schemas.$ZodTypes,
        jsonSchema: schema,
        path: seen.path ?? [],
      });
    }
  };

  const ictx = ctx as InternalContext;
  const cleanOneShot = !!(
    ictx._oneShot &&
    !ctx.external &&
    !hasOverride &&
    !ictx._needsClone &&
    !ictx._hasDefs &&
    !ictx._hasCycle &&
    !ictx._hasMetaId &&
    ctx.reused !== "ref"
  );
  // Flattening walks the whole map and clears each `ref` as it goes, so a second call over the same map is a no-op scan. Skip it outright once it has run for a registry conversion.
  if (!ctx.external || ctx.sharedEmitDoneFor !== ctx.external) {
    if (cleanOneShot) {
      const refNodes = ictx[REF_NODES];
      if (refNodes) {
        for (let i = 0; i < refNodes.length; i++) flattenRef(refNodes[i]!);
      }
    } else {
      const seenKeys = Array.from(ctx.seen.keys());
      for (let i = seenKeys.length - 1; i >= 0; i--) {
        flattenRef(seenKeys[i]!);
      }
    }

    if (!cleanOneShot || ictx._hasAnyOf) flattenAllAnyOf(ctx, true);

    for (const rewrite of ctx.deferred) rewrite();

    // After flattening, every member that was extracted is a `$ref`, so the fold sees the final shape. A schema that inherits an intersection — through `z.lazy`, or any `ref` chain — holds the same `allOf` array, so fold by array identity to catch every copy.
    if (ctx.intersections.length) {
      const carriers = new Map<JSONSchema.BaseSchema[], JSONSchema.BaseSchema[]>();
      for (const seen of ctx.seen.values()) {
        for (const json of [seen.schema, seen.def]) {
          const allOf = json?.allOf as JSONSchema.BaseSchema[] | undefined;
          if (!Array.isArray(allOf)) continue;
          const existing = carriers.get(allOf);
          if (existing) existing.push(json!);
          else carriers.set(allOf, [json!]);
        }
      }
      const declined: DeclinedEntry[] = [];
      let folded = false;
      for (const allOf of ctx.intersections) {
        const targets = carriers.get(allOf);
        if (!targets) continue;
        const openTargets: JSONSchema.BaseSchema[] = [];
        for (const json of targets) {
          if (foldIntersection(json, declined)) folded = true;
          else openTargets.push(json);
        }
        if (openTargets.length) declined.push([allOf, openTargets]);
      }
      if (declined.length) openDeclinedIntersections(ctx, root, declined);
      if (folded) flattenAllAnyOf(ctx);
    }
  }

  const result: JSONSchema.BaseSchema = {};
  if (ctx.target === "draft-2020-12") {
    result.$schema = "https://json-schema.org/draft/2020-12/schema";
  } else if (ctx.target === "draft-07") {
    result.$schema = "http://json-schema.org/draft-07/schema#";
  } else if (ctx.target === "draft-04") {
    result.$schema = "http://json-schema.org/draft-04/schema#";
  } else if (ctx.target === "openapi-3.0") {
    // OpenAPI 3.0 schema objects should not include a $schema property
  } else {
    // Arbitrary string values are allowed but won't have a $schema property set
  }

  if (ctx.external?.uri) {
    const id = ctx.external.registry.get(schema)?.id;
    if (!id) throw new Error("Schema is missing an `id` property");
    result.$id = ctx.external.uri(id);
  }

  // when the root was extracted into $defs, `root.schema` is the `$ref` wrapper and `root.def` is the body that now lives under $defs
  assignProps(result, root.defId ? root.schema : (root.def ?? root.schema));

  // The `id` in `.meta()` is a Zod-specific registration tag used to extract schemas into $defs — it is not user-facing JSON Schema metadata. Strip it from the output body where it would otherwise leak. The id is preserved implicitly via the $defs key (and via $ref paths).
  if (!ictx._oneShot || ictx._hasMetaId) {
    const rootMetaId = ctx.metadataRegistry.get(schema)?.id;
    if (rootMetaId !== undefined && result.id === rootMetaId) delete result.id;
  }

  // build defs object. With `external`, `defs` is the shared object every schema writes into, so the same entries are reassigned on every call. Without it, `defs` is fresh per call and must be rebuilt.
  let defs: JSONSchema.BaseSchema["$defs"] | undefined = ctx.external?.defs;
  let hasDefs = false;
  if ((!ctx.external || ctx.sharedEmitDoneFor !== ctx.external) && (!ictx._oneShot || ictx._hasDefs || ctx.extraDefs)) {
    if (!defs) defs = {};
    for (const seen of ctx.seen.values()) {
      if (seen.def && seen.defId) {
        if (seen.def.id === seen.defId) delete seen.def.id;
        assignProp(defs, seen.defId, seen.def);
        hasDefs = true;
      }
    }
    if (ctx.extraDefs) {
      for (const [defId, def] of ctx.extraDefs) {
        assignProp(defs, defId, def);
        hasDefs = true;
      }
    }
  }
  if (ctx.external) ctx.sharedEmitDoneFor = ctx.external;

  // set definitions in result
  if (!ctx.external && hasDefs && defs) {
    if (ctx.target === "draft-2020-12") {
      result.$defs = defs;
    } else {
      result.definitions = defs;
    }
  }

  try {
    // skip redundant deep clone in clean one-shot inline conversions where every node is fresh, unshared, and pure JSON
    const finalized = (
      cleanOneShot && !ctx.intersections.length ? result : cloneJSON(result)
    ) as ZodStandardJSONSchemaPayload<T>;
    defProp(finalized, "~standard", {
      value: {
        ...schema["~standard"],
        jsonSchema: {
          input: createStandardJSONSchemaMethod(schema, "input", ctx.processors),
          output: createStandardJSONSchemaMethod(schema, "output", ctx.processors),
        },
      },
      enumerable: false,
      writable: false,
    });

    return finalized;
  } catch (_err) {
    throw new Error("Error converting schema to JSON.");
  }
}

function isTransforming(_schema: schemas.$ZodType, seen: Set<schemas.$ZodType> = new Set()): boolean {
  if (seen.has(_schema)) return false;
  seen.add(_schema);

  const def = (_schema as schemas.$ZodTypes)._zod.def;
  switch (def.type) {
    case "transform":
      return true;
    case "array":
      return isTransforming(def.element, seen);
    case "set":
      return isTransforming(def.valueType, seen);
    case "lazy":
      return isTransforming(def.getter(), seen);
    case "promise":
    case "optional":
    case "nonoptional":
    case "nullable":
    case "readonly":
    case "default":
    case "prefault":
    case "catch":
      return isTransforming(def.innerType, seen);
    case "intersection":
      return isTransforming(def.left, seen) || isTransforming(def.right, seen);
    case "record":
    case "map":
      return isTransforming(def.keyType, seen) || isTransforming(def.valueType, seen);
    case "pipe":
      return _schema._zod.traits.has("$ZodCodec") || isTransforming(def.in, seen) || isTransforming(def.out, seen);
    case "object": {
      for (const key of Object.keys(def.shape)) {
        if (isTransforming(def.shape[key]!, seen)) return true;
      }
      return Boolean(def.catchall && isTransforming(def.catchall, seen));
    }
    case "union": {
      for (const option of def.options) {
        if (isTransforming(option, seen)) return true;
      }
      return false;
    }
    case "tuple": {
      for (const item of def.items) {
        if (isTransforming(item, seen)) return true;
      }
      return Boolean(def.rest && isTransforming(def.rest, seen));
    }
    default:
      return false;
  }
}

function execOneShot<T extends schemas.$ZodType>(schema: T, ctx: ToJSONSchemaContext): ZodStandardJSONSchemaPayload<T> {
  (ctx as InternalContext)._oneShot = true;
  processSchema(schema, ctx);
  extractDefs(ctx, schema);
  return finalize(ctx, schema);
}

export type ZodStandardSchemaWithJSON<T> = StandardSchemaWithJSONProps<core.input<T>, core.output<T>>;
export interface ZodStandardJSONSchemaPayload<T> extends JSONSchema.BaseSchema {
  "~standard": ZodStandardSchemaWithJSON<T>;
}

/**
 * Creates a toJSONSchema method for a schema instance.
 * This encapsulates the logic of initializing context, processing, extracting defs, and finalizing.
 */
export const createToJSONSchemaMethod =
  <T extends schemas.$ZodType>(schema: T, processors: Record<string, Processor> = {}) =>
  (params?: ToJSONSchemaParams): ZodStandardJSONSchemaPayload<T> =>
    execOneShot(schema, initializeContext({ ...params, processors }));

/**
 * Creates a toJSONSchema method for a schema instance.
 * This encapsulates the logic of initializing context, processing, extracting defs, and finalizing.
 */
type StandardJSONSchemaMethodParams = Parameters<StandardJSONSchemaV1["~standard"]["jsonSchema"]["input"]>[0];
export const createStandardJSONSchemaMethod =
  <T extends schemas.$ZodType>(schema: T, io: "input" | "output", processors: Record<string, Processor> = {}) =>
  (params?: StandardJSONSchemaMethodParams): JSONSchema.BaseSchema => {
    const { libraryOptions, target } = params ?? {};
    if (target === null) throw new Error("Unsupported target: null");
    const ctx = initializeContext({ ...(libraryOptions ?? {}), target, io, processors });
    const resolved = ctx.target;
    if (
      resolved !== "draft-2020-12" &&
      resolved !== "draft-07" &&
      resolved !== "draft-04" &&
      resolved !== "openapi-3.0"
    ) {
      throw new Error(`Unsupported target: ${String(resolved)}`);
    }
    return execOneShot(schema, ctx);
  };
