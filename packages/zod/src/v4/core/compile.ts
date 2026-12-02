import type * as checks from "./checks.js";
import * as core from "./core.js";
import { Doc } from "./doc.js";
import { isBackEdge, isRecursiveSchema } from "./memoizer.js";
import * as regexes from "./regexes.js";
import {
  isDefaultEmojiPattern,
  isValidBase64,
  isValidBase64URL,
  isValidCIDRv6,
  isValidCreditCard,
  isValidEmoji,
  isValidIBAN,
  isValidIPv6,
  isValidJWT,
  mergeValues,
  stripTabAndNewline,
  urlHostnameOk,
  urlProtocolOk,
  validateURL,
} from "./schemas.js";
import type { ParseContextInternal, ParsePayload, SomeType } from "./schemas.js";
import * as util from "./util.js";

/** @internal Sentinel the compiled fast path returns when validation fails. */
export const INVALID: unique symbol = Symbol.for("zod.compile.invalid");
/** @internal */
export type INVALID = typeof INVALID;

// Set on the parse ctx when a compiled wrapper falls back to the runtime, so nested compiled wrappers skip their fast paths for the rest of that parse.
const FALLBACK_FLAG: unique symbol = Symbol.for("zod.compile.fallback");
const hasOwn = Object.prototype.hasOwnProperty;

interface CompileFnOptions {
  debug?: boolean | undefined;
  /** Emit a validator instead of a parser: skip building the output value where nothing reads it. */
  assertOnly?: boolean | undefined;
}

type CompiledFn<T> = ((input: unknown) => T | INVALID) & {
  code?: string | undefined;
  /** False when this function's INVALID does not strictly mean "the runtime would reject". */
  definite?: boolean | undefined;
  /** True when this function's INVALID can be a bail-out for input the runtime accepts or throws on. */
  bails?: boolean | undefined;
};

/** Raised when the schema contains async refinements or transforms. Surfaces only under `compile(schema, { strict: true })`. */
export class ZodCompileAsyncError extends Error {
  constructor(message = "z.compile does not support async refinements, transforms, or checks") {
    super(message);
    this.name = "ZodCompileAsyncError";
  }
}

/**
 * Raised when the schema contains a feature whose semantics the fast path
 * can't fully model. Both the shim in `zod/compile` and the default
 * `compile()` fall back to the runtime parser for that schema; only
 * `compile(schema, { strict: true })` lets it surface.
 */
export class ZodCompileUnsupportedError extends Error {
  /** Whether a container may absorb this refusal by running the child through the runtime (see `compileChild`). False when running only that node on the runtime is not equivalent to running the whole parse there — a runtime island gets no parse context, so a node that *consumes* issues rather than propagating them would finalize them against the wrong error map and still succeed. */
  readonly islandable: boolean;

  constructor(feature: string, islandable = true) {
    super(`z.compile does not support ${feature}; this schema must use the runtime parser`);
    this.name = "ZodCompileUnsupportedError";
    this.islandable = islandable;
  }
}

interface CompileContext {
  constants: Map<string, unknown>;
  constantNames: Map<unknown, string>;
  constantCounter: number;
  varCounter: number;
  /** Cleared when a construct can return INVALID for something the interpreter throws on, so `validate` keeps its fallback. */
  definite: boolean;
  /** Set once the subtree can return INVALID for input the interpreter accepts or throws on, which a construct reading INVALID as a miss must pass up instead. */
  bails: boolean;
  /** Statement emitted on validation failure: `return INVALID;` at top level, or `break <label>;` inside an attempt block. */
  fail: string;
}

// Union of all check types we support in AOT compilation
type SupportedCheck =
  | checks.$ZodCheckLessThan
  | checks.$ZodCheckGreaterThan
  | checks.$ZodCheckMultipleOf
  | checks.$ZodCheckNumberFormat
  | checks.$ZodCheckBigIntFormat
  | checks.$ZodCheckMaxSize
  | checks.$ZodCheckMinSize
  | checks.$ZodCheckSizeEquals
  | checks.$ZodCheckMaxLength
  | checks.$ZodCheckMinLength
  | checks.$ZodCheckLengthEquals
  | checks.$ZodCheckStringFormat
  | checks.$ZodCheckProperty
  | checks.$ZodCheckProperties
  | checks.$ZodCheckMimeType
  | checks.$ZodCheckOverwrite
  | { _zod: { def: { check: "custom"; fn?: (value: unknown) => boolean }; check?: (payload: unknown) => unknown } };

/**
 * Build the validator `validate` calls: the same codegen as the parser with the output construction
 * dropped. A schema the flag cannot express reuses the parser, which still answers correctly — it
 * just builds a value nothing reads.
 */
function compileValidator(schema: SomeType, parser: CompiledFn<unknown>): CompiledFn<unknown> {
  try {
    return compileFn(schema, { assertOnly: true }) as CompiledFn<unknown>;
  } catch {
    return parser;
  }
}

export interface CompileOptions {
  /** Throw the refusal instead of returning the schema uncompiled. */
  strict?: boolean | undefined;
}

/**
 * AOT-compile a Zod schema. Returns a clone whose `_zod.run` calls a generated
 * fast path first and falls back to the original runtime parser on failure.
 *
 * - Forward direction only. Backward (encode), async, and `skipChecks` paths
 *   bypass the fast path and use the runtime directly.
 * - Never throws. A schema the fast path can't model is returned unchanged and
 *   keeps using the runtime parser. Pass `{ strict: true }` to get the refusal
 *   as a thrown `ZodCompileUnsupportedError` / `ZodCompileAsyncError` instead.
 * - The original schema is unchanged. The clone shares children by reference.
 */
// plain own data-property wrapper so `_zod.bag` stays in V8 fast mode across N compiled schemas while deferring assert-only codegen until first call
function makeLazyValidator(
  bag: Record<string, unknown>,
  parser: CompiledFn<unknown>,
  make: (() => CompiledFn<unknown>) | undefined
): CompiledFn<unknown> & { __rebind?: (next: Record<string, unknown>) => void } {
  let targetBag: Record<string, unknown> | undefined = bag;
  let built: CompiledFn<unknown> | undefined;
  const lazy: CompiledFn<unknown> & { __rebind?: (next: Record<string, unknown>) => void } = (input: unknown) => {
    if (!built) {
      built = make!();
      make = undefined;
      lazy.definite = built.definite;
      if (built.bails) lazy.bails = true;
    }
    if (targetBag && hasOwn.call(targetBag, "validator") && targetBag.validator === lazy) {
      targetBag.validator = built;
      targetBag = undefined;
    }
    return built(input);
  };
  lazy.definite = parser.definite;
  if (parser.bails) lazy.bails = true;
  lazy.__rebind = (next) => {
    targetBag = next;
  };
  return lazy;
}

export function compile<T extends SomeType>(schema: T, options?: CompileOptions): T {
  try {
    const parser = compileFn(schema);
    return withParserImpl(schema, parser, () => compileValidator(schema, parser as CompiledFn<unknown>), true);
  } catch (err) {
    if (options?.strict) throw err;
    // a schema we can't compile still has to work, so hand it back untouched on the runtime parser — the same silent fallback global mode already does
    return schema;
  }
}

/**
 * Install an already-generated parser as a schema's fast path. Returns a clone; the original is
 * unchanged.
 *
 * The parser takes the input and returns the parsed value, or `INVALID` to hand the parse to the
 * runtime. It must be synchronous and forward-direction, and it must build fresh output rather than
 * return its input — Zod cannot check either, and a wrong *success* is returned to the caller as-is.
 *
 * `compile()` is the ordinary entry point. This is for a build-time or native compiler that produces
 * a parser where `new Function` is unavailable.
 */
export function withParser<T extends SomeType>(schema: T, parser: (input: unknown) => core.output<T> | INVALID): T {
  return withParserImpl(schema, parser);
}

function withParserImpl<T extends SomeType>(
  schema: T,
  parser: (input: unknown) => core.output<T> | INVALID,
  makeValidator?: () => CompiledFn<unknown>,
  skipCycleCheck?: boolean
): T {
  // generated code never receives the parse context, so only the runtime can close a reference cycle; compileFn refuses these too
  if (!skipCycleCheck && isRecursiveSchema(schema as any)) {
    throw new ZodCompileUnsupportedError("a schema whose subtree contains a reference cycle");
  }
  const clone = util.clone(schema as any) as T;

  // Capture the source-of-truth runtime eagerly. If schema._zod.run is itself a shim installed by global-mode (`__originalRun` set), unwrap past it. Otherwise capturing the live property lazily would let a later self- replacement of schema._zod.run feed our wrapper back into itself.
  const liveRun = schema._zod.run as ((p: ParsePayload, c: ParseContextInternal) => any) & {
    __originalRun?: (p: ParsePayload, c: ParseContextInternal) => any;
  };
  const originalRun = liveRun.__originalRun ?? liveRun;

  // Delegate to the *original* schema's run on bypass/fallback, not the clone's. The original closed over its own `inst` at construction time, and issue payloads use that reference to derive things like the class name for `z.instanceof(Test)`; calling the clone's freshly-initialized run would push issues with `inst === clone` and diverge from the original schema's error messages.
  const wrapped = (payload: ParsePayload, ctx: ParseContextInternal): any => {
    if (
      ctx?.async ||
      ctx?.direction === "backward" ||
      ctx?.skipChecks ||
      (ctx as Record<symbol, unknown> | undefined)?.[FALLBACK_FLAG]
    ) {
      return originalRun(payload, ctx);
    }

    // A memoized back-edge: only the runtime can close a reference cycle, and a transform on one must raise $ZodCyclicError from its own parse.
    if (ctx && isBackEdge(ctx, payload.value)) {
      return originalRun(payload, ctx);
    }

    let out: unknown;
    try {
      out = parser(payload.value);
    } catch (err) {
      if (err instanceof core.$ZodAsyncError && ctx?.async !== false) {
        if (ctx) (ctx as Record<symbol, unknown>)[FALLBACK_FLAG] = true;
        return originalRun(payload, ctx);
      }
      throw err;
    }
    if (out !== INVALID) {
      payload.value = out;
      return payload;
    }
    // Mark this parse as runtime-driven: under global mode every nested schema carries its own compiled wrapper, and without the flag the parent's runtime fallback re-enters each child's fast path, running user callbacks a third time on invalid input.
    if (ctx) (ctx as Record<symbol, unknown>)[FALLBACK_FLAG] = true;
    return originalRun(payload, ctx);
  };
  // Let later compiles of (or through) this run unwrap to the true runtime — both the global shim and repeated z.compile calls rely on this. The bag also carries the parser and the validator, so the standalone validate can skip the payload and wrapper on the happy path.
  (wrapped as { __originalRun?: typeof originalRun }).__originalRun = originalRun;
  const bag = clone._zod.bag;
  bag.fallbackRun = originalRun;
  // install a plain own data property (self-replacing lazy wrapper for compile(), supplied parser for withParser()) so bag stays in V8 fast mode
  util.own(
    bag,
    "validator",
    makeValidator
      ? makeLazyValidator(bag, parser as CompiledFn<unknown>, makeValidator)
      : (parser as CompiledFn<unknown>)
  );
  clone._zod.run = wrapped;

  // The fast parse/safeParse closures fall back through the source schema's methods. If the source is shim- or wrapper-managed, those methods route into a compiled run and would execute user callbacks a third time on invalid input — the plain method → wrapper path is exactly 2x, so skip.
  if (!liveRun.__originalRun) installCompiledUserMethods(clone, schema, parser as CompiledFn<core.output<T>>);

  return clone;
}

function withFallbackParams(params: unknown): unknown {
  return params && typeof params === "object"
    ? { ...(params as object), [FALLBACK_FLAG]: true }
    : { [FALLBACK_FLAG]: true };
}

// read a user method without triggering util.members's instance-binding getter on `source`
function extractUserMethod(
  source: Record<string, unknown>,
  key: "safeParse" | "parse"
): ((data: unknown, params?: unknown) => unknown) | undefined {
  for (let obj: any = source; obj; obj = Object.getPrototypeOf(obj)) {
    const desc = Object.getOwnPropertyDescriptor(obj, key);
    if (!desc) continue;
    let fn: unknown;
    if (hasOwn.call(desc, "get")) {
      if (obj !== source && desc.get) {
        try {
          fn = desc.get.call(null);
        } catch {}
      }
      if (typeof fn !== "function") fn = source[key];
    } else {
      fn = desc.value;
    }
    return typeof fn === "function" ? (fn as (data: unknown, params?: unknown) => unknown) : undefined;
  }
  return undefined;
}

function installCompiledUserMethods<T extends SomeType>(
  target: T,
  source: T,
  parser: CompiledFn<core.output<T>>
): void {
  const targetAny = target as any;
  const sourceAny = source as Record<string, unknown>;

  const originalSafeParse = extractUserMethod(sourceAny, "safeParse");
  if (originalSafeParse) {
    targetAny.safeParse = (data: unknown, params?: unknown) => {
      const out = parser(data);
      if (out !== INVALID) {
        return { success: true, data: out };
      }
      return originalSafeParse.call(source, data, withFallbackParams(params));
    };
  }

  const originalParse = extractUserMethod(sourceAny, "parse");
  if (originalParse) {
    targetAny.parse = (data: unknown, params?: unknown) => {
      const out = parser(data);
      if (out !== INVALID) {
        return out;
      }
      return originalParse.call(source, data, withFallbackParams(params));
    };
  }
}

/**
 * @internal Generate the standalone compiled function: a parser by default, a validator under
 * `assertOnly`. Returns the parsed value, `true` where nothing reads the output, or `INVALID`. Consumers use `compile()`.
 */
export function compileFn<T extends SomeType>(schema: T, options?: CompileFnOptions): CompiledFn<core.output<T>> {
  // Cycle-breaking is keyed on the parse context, which generated code never receives. `shape` can be a getter that throws (z.pick() with an unrecognized mask key), so treat "can't tell" as recursive.
  let recursive = true;
  try {
    recursive = isRecursiveSchema(schema as any);
  } catch {}
  if (recursive) {
    throw new ZodCompileUnsupportedError("a schema whose subtree contains a reference cycle");
  }

  const ctx: CompileContext = {
    constants: new Map(),
    constantNames: new Map(),
    constantCounter: 0,
    varCounter: 0,
    definite: true,
    bails: false,
    fail: "return INVALID;",
  };

  const doc = new Doc(["input"]);
  const outputAccessor = generateCheck(doc, ctx, schema, "input", !options?.assertOnly);
  // In assert mode a root that built nothing has already returned INVALID on every failure, so reaching the end means valid.
  doc.write(outputAccessor === null ? `return true;` : `return ${outputAccessor};`);

  // Build the function with hoisted constants Always include INVALID as the first constant
  const constantNames = ["INVALID", ...ctx.constants.keys()];
  const constantValues = [INVALID, ...ctx.constants.values()];

  const code = doc.content.join("\n");
  const fullCode = options?.debug
    ? constantNames.length > 0
      ? `// Constants: ${constantNames.join(", ")}\n${code}`
      : code
    : "";

  const F = Function;
  const factoryCode = `return (input) => {\n${code}\n}`;
  let fn: CompiledFn<core.output<T>>;
  try {
    const factory = new F(...constantNames, factoryCode);
    fn = factory(...constantValues) as CompiledFn<core.output<T>>;
  } catch (err) {
    // Malformed generated code (or a CSP environment rejecting `new Function`) surfaces as a typed error so the global shim falls back to the runtime instead of crashing with a raw SyntaxError/EvalError.
    throw new ZodCompileUnsupportedError(`this schema (generated code failed to evaluate: ${(err as Error).message})`);
  }
  if (options?.debug) {
    fn.code = fullCode;
  }
  fn.definite = ctx.definite;
  if (ctx.bails) fn.bails = true;
  return fn;
}

function addConstant(ctx: CompileContext, value: unknown): string {
  const existing = ctx.constantNames.get(value);
  if (existing !== undefined) return existing;
  const name = `c${ctx.constantCounter++}`;
  ctx.constants.set(name, value);
  ctx.constantNames.set(value, name);
  return name;
}

/** Hoists a user-supplied callback. Anything the schema's author wrote can throw, and generated code can reject an earlier sibling before ever reaching it, so this clears `definite` — a rejection is then no longer proof that the interpreter would have rejected rather than thrown. */
function addUserConstant(ctx: CompileContext, fn: unknown): string {
  ctx.definite = false;
  return addConstant(ctx, fn);
}

function newVar(ctx: CompileContext): string {
  return `v${ctx.varCounter++}`;
}

/** Runs `gen` with `bails` cleared and reports whether that subtree set it, folding the answer back in since a consumer that passes the rejection up bails too. */
function trackBails(ctx: CompileContext, gen: () => void): boolean {
  const outer = ctx.bails;
  ctx.bails = false;
  gen();
  const bails = ctx.bails;
  ctx.bails = outer || bails;
  return bails;
}

/** Emits a labeled attempt block without allocating an IIFE closure, redirecting failure jumps to `break <label>;`. */
function emitAttempt(
  doc: Doc,
  ctx: CompileContext,
  outputVar: string,
  body: (d: Doc) => string | null,
  buildsValue = true,
  prefix = ""
): boolean {
  const label = newVar(ctx);
  const prevFail = ctx.fail;
  ctx.fail = `break ${label};`;
  doc.write(`${prefix}${label}: {`);
  let bails = false;
  try {
    bails = trackBails(ctx, () =>
      doc.indented((d) => {
        const res = body(d);
        d.write(buildsValue ? `${outputVar} = ${res};` : `${outputVar} = true;`);
      })
    );
  } finally {
    ctx.fail = prevFail;
  }
  doc.write(`}`);
  return bails;
}

// runs a child schema synchronously as a black box, throwing $ZodAsyncError on async results
function runtimeRun(schema: SomeType, value: unknown): unknown {
  const result = (schema._zod.run as (p: ParsePayload, c: ParseContextInternal) => any)({ value, issues: [] }, {
    async: false,
    [FALLBACK_FLAG]: true,
  } as ParseContextInternal);
  if (result instanceof Promise) core.throwAsync(result);
  const r = result as { value: unknown; issues: unknown[] };
  return r.issues.length === 0 ? r.value : INVALID;
}

// Try to compile `schema` against `accessor`. If `generateCheck` throws
// `ZodCompileUnsupportedError`, the doc + ctx state is rolled back and a
// runtime island is emitted instead — the child schema is invoked through
// `runtimeRun` at parse time and treated as a black box. Anything else thrown
// propagates (e.g. `ZodCompileAsyncError`).
function compileChild(doc: Doc, ctx: CompileContext, schema: SomeType, accessor: string): string;
function compileChild(
  doc: Doc,
  ctx: CompileContext,
  schema: SomeType,
  accessor: string,
  needsValue: boolean
): string | null;
// `null` means the node built no value because nothing reads it. The overloads keep that case out of the 20-odd callers that always want one, so only a caller passing needsValue has to handle it.
function compileChild(
  doc: Doc,
  ctx: CompileContext,
  schema: SomeType,
  accessor: string,
  needsValue = true
): string | null {
  const contentLen = doc.content.length;
  const constantCount = ctx.constants.size;
  const constantCounter = ctx.constantCounter;
  const varCounter = ctx.varCounter;
  const bails = ctx.bails;
  const fail = ctx.fail;
  try {
    return generateCheck(doc, ctx, schema, accessor, needsValue);
  } catch (err) {
    if (!(err instanceof ZodCompileUnsupportedError) || !err.islandable) throw err;
    doc.content.length = contentLen;
    if (ctx.constants.size > constantCount) {
      const trailing = Array.from(ctx.constants.entries()).slice(constantCount);
      for (const [k, v] of trailing) {
        ctx.constants.delete(k);
        ctx.constantNames.delete(v);
      }
    }
    ctx.constantCounter = constantCounter;
    ctx.varCounter = varCounter;
    // an island answers exactly, so the abandoned attempt's bail-out no longer applies
    ctx.bails = bails;
    ctx.fail = fail;
    // refuse to island subtrees with promises or async callbacks so ~standard.validate never runs them twice
    if (hasAsyncInSubtree(schema)) {
      throw new ZodCompileAsyncError(
        "z.compile: async refinements, transforms, checks, or promises inside runtime islands are not supported"
      );
    }
    return emitRuntimeIsland(doc, ctx, schema, accessor);
  }
}

function hasAsyncInSubtree(schema: SomeType, visited: Set<object> = new Set()): boolean {
  if (!schema || typeof schema !== "object" || visited.has(schema)) return false;
  visited.add(schema);
  const zod = schema._zod as any;
  const def = zod?.def;
  if (!def) return false;
  if (def.type === "promise") return true;
  if (
    isAsyncFunction(def.fn) ||
    isAsyncFunction(def.transform) ||
    isAsyncFunction(def.tx) ||
    isAsyncFunction(zod.check)
  ) {
    return true;
  }
  if (def.checks) {
    for (const ch of def.checks) {
      const cdef = ch?._zod?.def;
      if (!cdef) continue;
      if (isAsyncFunction(cdef.fn) || isAsyncFunction(cdef.tx) || isAsyncFunction(ch._zod.check)) return true;
      if (cdef.schema && hasAsyncInSubtree(cdef.schema, visited)) return true;
      if (cdef.shape) {
        for (const key of Reflect.ownKeys(cdef.shape)) {
          const desc = Object.getOwnPropertyDescriptor(cdef.shape, key);
          if (!desc || hasOwn.call(desc, "get")) continue;
          if (desc.value?._zod && hasAsyncInSubtree(desc.value, visited)) return true;
        }
      }
    }
  }
  if (def.type === "lazy") {
    const inner = def._cachedInner ?? zod.innerType;
    if (inner && hasAsyncInSubtree(inner, visited)) return true;
  }
  if (def.innerType && hasAsyncInSubtree(def.innerType, visited)) return true;
  if (def.element && hasAsyncInSubtree(def.element, visited)) return true;
  if (def.rest && hasAsyncInSubtree(def.rest, visited)) return true;
  if (def.keyType && hasAsyncInSubtree(def.keyType, visited)) return true;
  if (def.valueType && hasAsyncInSubtree(def.valueType, visited)) return true;
  if (def.left && hasAsyncInSubtree(def.left, visited)) return true;
  if (def.right && hasAsyncInSubtree(def.right, visited)) return true;
  if (def.in && hasAsyncInSubtree(def.in, visited)) return true;
  if (def.out && hasAsyncInSubtree(def.out, visited)) return true;
  if (def.catchall && hasAsyncInSubtree(def.catchall, visited)) return true;
  if (def.items) {
    for (const el of def.items) if (hasAsyncInSubtree(el, visited)) return true;
  }
  if (def.options) {
    for (const el of def.options) if (hasAsyncInSubtree(el, visited)) return true;
  }
  if (def.type === "object") {
    const sh = util.rawShape(def) ?? def.shape;
    if (sh) {
      for (const key of Reflect.ownKeys(sh)) {
        const desc = Object.getOwnPropertyDescriptor(sh, key);
        if (!desc || !desc.enumerable || hasOwn.call(desc, "get")) continue;
        if (desc.value?._zod && hasAsyncInSubtree(desc.value, visited)) return true;
      }
    }
  }
  return false;
}

function emitRuntimeIsland(doc: Doc, ctx: CompileContext, schema: SomeType, accessor: string): string {
  // an islanded child answers INVALID for an async run too, which the interpreter throws for
  ctx.definite = false;
  const schemaConst = addConstant(ctx, schema);
  const runConst = addConstant(ctx, runtimeRun);
  const outVar = newVar(ctx);
  doc.write(`const ${outVar} = ${runConst}(${schemaConst}, ${accessor});`);
  doc.write(`if (${outVar} === INVALID) ${ctx.fail}`);
  return outVar;
}

type KnownValueType = "string" | "number" | "bigint" | "date" | "array";

function generateChecks(
  doc: Doc,
  ctx: CompileContext,
  schema: SomeType,
  accessor: string,
  hasLength = false,
  hasSize = false,
  knownType?: KnownValueType
): string {
  const schemaChecks = schema._zod.def.checks as SupportedCheck[] | undefined;
  if (!schemaChecks || schemaChecks.length === 0) return accessor;

  let currentAccessor = accessor;
  const emitGuarded = (guard: boolean, prop: "length" | "size", body: (d: Doc) => void) => {
    if (guard) {
      doc.write(`if (${currentAccessor} != null && ${currentAccessor}.${prop} !== undefined) {`);
      doc.indented(body);
      doc.write("}");
    } else {
      body(doc);
    }
  };

  for (const check of schemaChecks) {
    const def = check._zod.def;
    const when = (def as { when?: unknown }).when;
    const isSize = def.check === "min_size" || def.check === "max_size" || def.check === "size_equals";
    const isLen = def.check === "min_length" || def.check === "max_length" || def.check === "length_equals";
    // only the default size/length guards are compiled; any custom `when` falls back to runtime
    if (when && !(isSize ? when === util.whenHasSize : isLen && when === util.whenHasLength)) {
      throw new ZodCompileUnsupportedError(`check with a custom "when" condition`);
    }
    switch (def.check) {
      case "greater_than":
        generateGreaterThanCheck(doc, ctx, def, currentAccessor, knownType);
        break;
      case "less_than":
        generateLessThanCheck(doc, ctx, def, currentAccessor, knownType);
        break;
      case "multiple_of":
        generateMultipleOfCheck(doc, ctx, def, currentAccessor, knownType);
        break;
      case "number_format":
        generateNumberFormatCheck(doc, ctx, def, currentAccessor, knownType);
        break;
      case "min_length": {
        const min = numericOperand(def.minimum, "min_length");
        const sureMin = Math.ceil(def.minimum) * 2 - 1;
        emitGuarded(!!when && !hasLength, "length", (d) => {
          const len =
            knownType === "array" || sureMin <= Math.ceil(def.minimum)
              ? `${currentAccessor}.length`
              : codePointLengthVar(
                  d,
                  ctx,
                  currentAccessor,
                  `${currentAccessor}.length >= ${min} && ${currentAccessor}.length < ${sureMin}`,
                  knownType === "string"
                );
          d.write(`if (!(${len} >= ${min})) ${ctx.fail}`);
        });
        break;
      }
      case "max_length": {
        const max = numericOperand(def.maximum, "max_length");
        const max2 = Math.floor(def.maximum) * 2;
        emitGuarded(!!when && !hasLength, "length", (d) => {
          const len =
            knownType === "array" || max2 <= def.maximum
              ? `${currentAccessor}.length`
              : codePointLengthVar(
                  d,
                  ctx,
                  currentAccessor,
                  `${currentAccessor}.length > ${max} && ${currentAccessor}.length <= ${max2}`,
                  knownType === "string"
                );
          d.write(`if (!(${len} <= ${max})) ${ctx.fail}`);
        });
        break;
      }
      case "length_equals": {
        const exact = numericOperand(def.length, "length_equals");
        const exact2 = Math.floor(def.length) * 2;
        emitGuarded(!!when && !hasLength, "length", (d) => {
          const len =
            knownType === "array" || exact2 <= def.length
              ? `${currentAccessor}.length`
              : codePointLengthVar(
                  d,
                  ctx,
                  currentAccessor,
                  `${currentAccessor}.length >= ${exact} && ${currentAccessor}.length <= ${exact2}`,
                  knownType === "string"
                );
          d.write(`if (${len} !== ${exact}) ${ctx.fail}`);
        });
        break;
      }
      case "min_size": {
        const min = numericOperand(def.minimum, "min_size");
        emitGuarded(!!when && !hasSize, "size", (d) => {
          d.write(`if (!(${currentAccessor}.size >= ${min})) ${ctx.fail}`);
        });
        break;
      }
      case "max_size": {
        const max = numericOperand(def.maximum, "max_size");
        emitGuarded(!!when && !hasSize, "size", (d) => {
          d.write(`if (!(${currentAccessor}.size <= ${max})) ${ctx.fail}`);
        });
        break;
      }
      case "size_equals": {
        const exact = numericOperand(def.size, "size_equals");
        emitGuarded(!!when && !hasSize, "size", (d) => {
          d.write(`if (${currentAccessor}.size !== ${exact}) ${ctx.fail}`);
        });
        break;
      }
      case "string_format":
        currentAccessor = generateStringFormatCheck(doc, ctx, def, currentAccessor, true, knownType === "string");
        break;
      case "custom": {
        const nextAccessor = generateCustomRefineCheck(doc, ctx, check as CustomCheck, currentAccessor);
        if (nextAccessor !== currentAccessor) {
          currentAccessor = nextAccessor;
          hasLength = false;
          hasSize = false;
          knownType = undefined;
        }
        break;
      }
      case "bigint_format":
        generateBigIntFormatCheck(doc, ctx, def, currentAccessor);
        break;
      case "mime_type":
        generateMimeTypeCheck(doc, ctx, def, currentAccessor);
        break;
      case "property":
        generatePropertyCheck(doc, ctx, def, currentAccessor);
        break;
      case "properties":
        generatePropertiesChecks(doc, ctx, def, currentAccessor);
        break;
      case "overwrite": {
        const newAccessor = newVar(ctx);
        generateOverwriteCheck(doc, ctx, check as checks.$ZodCheckOverwrite, currentAccessor, newAccessor);
        currentAccessor = newAccessor;
        hasLength = false;
        hasSize = false;
        knownType = undefined;
        break;
      }
      default: {
        void (def satisfies never);
        throw new ZodCompileUnsupportedError(`check type ${(def as { check: string }).check}`);
      }
    }
  }

  return currentAccessor;
}

// Emit the length operand for a length check, mirroring `$ZodCheckMinLength` and friends: strings measure in code points, everything else in `.length`. `inDoubt` is the caller's cheap UTF-16 bound test — outside it the unit count already settles the comparison, so the scan is skipped.
function codePointLengthVar(
  doc: Doc,
  ctx: CompileContext,
  accessor: string,
  inDoubt: string,
  knownString = false
): string {
  const cpLen = addConstant(ctx, util.codePointLength);
  const v = newVar(ctx);
  const cond = knownString ? inDoubt : `typeof ${accessor} === "string" && ${inDoubt}`;
  doc.write(`const ${v} = ${cond} ? ${cpLen}(${accessor}) : ${accessor}.length;`);
  return v;
}

/**
 * A count bound reaches generated source verbatim, so a non-number would be
 * emitted as code rather than as a value — `min('0) {} evil(); if (0')` writes an
 * arbitrary statement into the function body. TypeScript types these as `number`
 * and fromJSONSchema guards them, so this is a backstop rather than a live hole,
 * but generated source is the one place a wrong type stops being a type error.
 */
function numericOperand(value: unknown, label: string): string {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new ZodCompileUnsupportedError(`${label} bound of type ${typeof value}`);
  }
  return `${value}`;
}

// inline numbers/bigints and hoist Date bounds via .getTime() so live mutations hold without Date[Symbol.toPrimitive]
function comparisonOperand(ctx: CompileContext, value: number | bigint | Date): string {
  if (typeof value === "bigint") return `${value}n`;
  if (typeof value === "number") {
    if (Number.isNaN(value)) throw new ZodCompileUnsupportedError("comparison check with NaN bound");
    return `${value}`;
  }
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      throw new ZodCompileUnsupportedError("comparison check with Invalid Date bound");
    }
    return `${addConstant(ctx, value)}.getTime()`;
  }
  throw new ZodCompileUnsupportedError(`comparison check bound of type ${typeof value}`);
}

function comparisonAccessor(accessor: string, value: number | bigint | Date, knownType?: KnownValueType): string {
  if (!(value instanceof Date)) return accessor;
  if (knownType === "date") return `${accessor}.getTime()`;
  if (!knownType) return `(${accessor} instanceof Date ? ${accessor}.getTime() : ${accessor})`;
  return accessor;
}

function generateGreaterThanCheck(
  doc: Doc,
  ctx: CompileContext,
  def: checks.$ZodCheckGreaterThanDef,
  accessor: string,
  knownType?: KnownValueType
): void {
  const op = def.inclusive ? ">=" : ">";
  doc.write(
    `if (!(${comparisonAccessor(accessor, def.value, knownType)} ${op} ${comparisonOperand(ctx, def.value)})) ${ctx.fail}`
  );
}

function generateLessThanCheck(
  doc: Doc,
  ctx: CompileContext,
  def: checks.$ZodCheckLessThanDef,
  accessor: string,
  knownType?: KnownValueType
): void {
  const op = def.inclusive ? "<=" : "<";
  doc.write(
    `if (!(${comparisonAccessor(accessor, def.value, knownType)} ${op} ${comparisonOperand(ctx, def.value)})) ${ctx.fail}`
  );
}

function generateMultipleOfCheck(
  doc: Doc,
  ctx: CompileContext,
  def: checks.$ZodCheckMultipleOfDef,
  accessor: string,
  knownType?: KnownValueType
): void {
  if (typeof def.value === "bigint") {
    // a zero divisor has no compiled form: `x % 0n` throws
    if (def.value === BigInt(0)) throw new ZodCompileUnsupportedError("multiple_of check with a zero divisor");
    if (knownType !== "bigint") {
      // runtime throws Error on type mismatch; bail so safeParse, validate, and unions match it instead of throwing TypeError
      ctx.definite = false;
      ctx.bails = true;
      doc.write(`if (typeof ${accessor} !== "bigint") ${ctx.fail}`);
    }
    doc.write(`if (${accessor} % ${def.value}n !== 0n) ${ctx.fail}`);
  } else {
    const step = numericOperand(def.value, "multiple_of");
    if (knownType !== "number") {
      ctx.definite = false;
      ctx.bails = true;
      doc.write(`if (typeof ${accessor} !== "number") ${ctx.fail}`);
    }
    // float `%` has precision drift on sub-integer steps; inline exact `%` for safe-integer steps on safe-range values
    const remainder = addConstant(ctx, util.floatSafeRemainder);
    if (Number.isInteger(def.value) && def.value !== 0 && Math.abs(def.value) <= Number.MAX_SAFE_INTEGER) {
      doc.write(
        `if (Math.abs(${accessor}) <= 9007199254740991 ? ${accessor} % ${step} !== 0 : ${remainder}(${accessor}, ${step}) !== 0) ${ctx.fail}`
      );
    } else {
      doc.write(`if (${remainder}(${accessor}, ${step}) !== 0) ${ctx.fail}`);
    }
  }
}

function generateNumberFormatCheck(
  doc: Doc,
  ctx: CompileContext,
  def: checks.$ZodCheckNumberFormatDef,
  accessor: string,
  knownType?: KnownValueType
): void {
  const format = def.format;
  const numGuard = knownType === "number" ? "" : `typeof ${accessor} !== "number" || `;
  switch (format) {
    case "safeint":
      doc.write(`if (!Number.isSafeInteger(${accessor})) ${ctx.fail}`);
      break;
    case "int32":
      doc.write(`if (${numGuard}(${accessor} | 0) !== ${accessor}) ${ctx.fail}`);
      break;
    case "uint32":
      doc.write(`if (${numGuard}(${accessor} >>> 0) !== ${accessor}) ${ctx.fail}`);
      break;
    case "float32":
      // Float32 range per util.NUMBER_FORMAT_RANGES
      doc.write(
        `if (!Number.isFinite(${accessor}) || ${accessor} < -3.4028234663852886e38 || ${accessor} > 3.4028234663852886e38) ${ctx.fail}`
      );
      break;
    case "float64":
      doc.write(`if (!Number.isFinite(${accessor})) ${ctx.fail}`);
      break;
    default: {
      void (format satisfies never);
      throw new ZodCompileUnsupportedError(`number format ${format}`);
    }
  }
}

function generateBigIntFormatCheck(
  doc: Doc,
  ctx: CompileContext,
  def: checks.$ZodCheckBigIntFormatDef,
  accessor: string
): void {
  const format = def.format;
  if (!format) return; // undefined format means no range check
  switch (format) {
    case "int64":
      doc.write(`if (${accessor} < -9223372036854775808n || ${accessor} > 9223372036854775807n) ${ctx.fail}`);
      break;
    case "uint64":
      doc.write(`if (${accessor} < 0n || ${accessor} > 18446744073709551615n) ${ctx.fail}`);
      break;
    default: {
      void (format satisfies never);
      throw new ZodCompileUnsupportedError(`bigint format ${format}`);
    }
  }
}

function generateMimeTypeCheck(
  doc: Doc,
  ctx: CompileContext,
  def: checks.$ZodCheckMimeTypeDef,
  accessor: string
): void {
  const mimeTypes = def.mime;
  if (!mimeTypes || mimeTypes.length === 0) {
    doc.write(ctx.fail);
    return;
  }
  const typeVar = newVar(ctx);
  doc.write(`const ${typeVar} = ${accessor}.type;`);
  emitValueSetCheck(doc, ctx, mimeTypes, typeVar);
}

// asserts each named property in place; children compile assert-only because z.properties never rebuilds its input
function generatePropertiesChecks(
  doc: Doc,
  ctx: CompileContext,
  def: checks.$ZodCheckPropertiesDef,
  accessor: string
): void {
  // matches the runtime gate: the base schema already typed the value, so only a nullish one is rejected
  doc.write(`if (${accessor} == null) ${ctx.fail}`);
  const shape = def.shape as Record<string | symbol, SomeType>;
  for (const key of Reflect.ownKeys(shape)) {
    // a symbol has no source literal, so it is hoisted as a constant
    const keyExpr = typeof key === "symbol" ? addConstant(ctx, key) : util.esc(key);
    // cache the property read so a getter runs exactly once, matching the runtime
    const inputVar = newVar(ctx);
    doc.write(`const ${inputVar} = ${accessor}[${keyExpr}];`);
    compileChild(doc, ctx, shape[key]!, inputVar, false);
  }
}

function generatePropertyCheck(
  doc: Doc,
  ctx: CompileContext,
  def: checks.$ZodCheckPropertyDef,
  accessor: string
): void {
  // matches the runtime gate: the base schema already typed the value, so only a nullish one is rejected
  doc.write(`if (${accessor} == null) ${ctx.fail}`);
  const key = def.property as string | symbol;
  const keyExpr = typeof key === "symbol" ? addConstant(ctx, key) : util.esc(key);
  // cache the property read so a getter runs once, matching the runtime
  const inputVar = newVar(ctx);
  doc.write(`const ${inputVar} = ${accessor}[${keyExpr}];`);
  compileChild(doc, ctx, def.schema as SomeType, inputVar, false);
}

function generateOverwriteCheck(
  doc: Doc,
  ctx: CompileContext,
  check: checks.$ZodCheckOverwrite,
  currentAccessor: string,
  newAccessor: string
): void {
  const tx = check._zod.def.tx;
  if (!tx) {
    throw new ZodCompileUnsupportedError("overwrite check without a transform function");
  }

  // Check for async transform
  if (isAsyncFunction(tx)) {
    throw new ZodCompileAsyncError("z.compile: async overwrite transforms are not supported");
  }

  // pure built-ins never throw; user callbacks clear `definite`
  const txConst =
    hasOwn.call(tx, util.PURE_OVERWRITE) && (tx as { [util.PURE_OVERWRITE]?: boolean })[util.PURE_OVERWRITE]
      ? addConstant(ctx, tx)
      : addUserConstant(ctx, tx);
  doc.write(`const ${newAccessor} = ${txConst}(${currentAccessor});`);
}

type CustomCheck = {
  _zod: { def: { check: "custom"; fn?: (value: unknown) => boolean }; check?: (payload: unknown) => unknown };
};

/** Shared `addIssue` for the spoofed payloads a refine, check or transform receives. Allocating one per call — a fresh closure plus a `this`-bound method on a fresh literal — pinned every payload-allocating schema at ~2.7M ops/sec against 135M for a plain object literal. It captures nothing per call; it only reaches `this.issues`. */
function pushIssue(this: { issues: unknown[] }, issue: unknown): void {
  this.issues.push(issue);
}

function generateCustomRefineCheck(doc: Doc, ctx: CompileContext, check: CustomCheck, accessor: string): string {
  const def = check._zod.def;

  if (def.fn) {
    // Simple predicate function (from .refine())
    if (isAsyncFunction(def.fn)) {
      throw new ZodCompileAsyncError("z.compile: async .refine() predicates are not supported");
    }
    const fnConst = addUserConstant(ctx, def.fn);
    const throwAsyncConst = addConstant(ctx, core.throwAsync);
    const resVar = newVar(ctx);
    doc.write(`const ${resVar} = ${fnConst}(${accessor});`);
    // A thenable is truthy, so it would otherwise read as a pass. It is not a rejection either: the interpreter throws, and INVALID inside a union would just hand the parse to the next branch.
    doc.write(`if (${resVar} instanceof Promise) ${throwAsyncConst}(${resVar});`);
    doc.write(`if (!${resVar}) ${ctx.fail}`);
    // A `.refine()` predicate only answers yes or no; it cannot rewrite the value.
    return accessor;
  }
  if (check._zod.check) {
    if (isAsyncFunction(check._zod.check)) {
      throw new ZodCompileAsyncError("z.compile: async .superRefine() / check functions are not supported");
    }
    // SuperRefine or other check function - need to spoof context Create a helper that runs the check and returns true if no issues
    const checkFn = check._zod.check;
    // `$RefinementCtx` extends the parse payload, so a check may rewrite
    // `ctx.value` as well as push issues — `.superRefine((v, ctx) => { ctx.value =
    // v.trim() })` is a value transform. Returning only a boolean discarded that
    // write and emitted the untrimmed input. Hand the value back and thread it on.
    const helperFn = (value: unknown): unknown => {
      const fakePayload = { value, issues: [] as unknown[], addIssue: pushIssue };
      const result = checkFn(fakePayload);
      // Throw rather than return INVALID: the interpreter throws here, and a union would read INVALID as a rejected branch.
      if (result instanceof Promise) core.throwAsync(result);
      return fakePayload.issues.length === 0 ? fakePayload.value : INVALID;
    };
    const helperConst = addUserConstant(ctx, helperFn);
    const outVar = newVar(ctx);
    doc.write(`const ${outVar} = ${helperConst}(${accessor});`);
    doc.write(`if (${outVar} === INVALID) ${ctx.fail}`);
    return outVar;
  }
  throw new ZodCompileUnsupportedError("custom check without a predicate or check function");
}

type StringFormatDef =
  | checks.$ZodCheckStringFormatDef
  | checks.$ZodCheckRegexDef
  | checks.$ZodCheckLowerCaseDef
  | checks.$ZodCheckUpperCaseDef
  | checks.$ZodCheckIncludesDef
  | checks.$ZodCheckStartsWithDef
  | checks.$ZodCheckEndsWithDef;

type SupportedStringFormat = "regex" | "lowercase" | "uppercase" | "includes" | "starts_with" | "ends_with";

/**
 * Built-in formats that validate with nothing but `def.pattern`, so compiling
 * the regex reproduces the runtime exactly. Deliberately an allowlist: a format
 * missing from it loses its fast path, while a format wrongly added to it
 * silently accepts input the runtime rejects. Formats that layer extra
 * validation over a shape-only pattern (`credit_card`, `base64`, `ipv6`, …) are
 * handled above by hoisting the runtime validator itself.
 */
const PATTERN_IS_COMPLETE: Set<string> = new Set([
  "cidrv4",
  "cuid",
  "cuid2",
  "date",
  "datetime",
  "duration",
  "e164",
  "email",
  "emoji",
  "guid",
  "ipv4",
  "ksuid",
  "lowercase",
  "mac",
  "nanoid",
  "regex",
  "time",
  "ulid",
  "uppercase",
  "uuid",
  "xid",
]);

const FORMAT_VALIDATORS: Record<string, (val: string) => boolean> = {
  base64: isValidBase64,
  base64url: isValidBase64URL,
  ipv6: isValidIPv6,
  cidrv6: isValidCIDRv6,
  credit_card: isValidCreditCard,
  iban: isValidIBAN,
};

// genuine RegExps have immutable global/sticky flags and ignore lastIndex in RegExp.prototype.test when both are false
function isPlainRegExp(pat: unknown): pat is RegExp {
  return (
    pat instanceof RegExp &&
    Object.getPrototypeOf(pat) === RegExp.prototype &&
    !hasOwn.call(pat, "test") &&
    !hasOwn.call(pat, "global") &&
    !hasOwn.call(pat, "sticky")
  );
}

// Returns the accessor holding the (possibly normalized) value after the check — url/normalize formats produce a new value like overwrite does. Never assigns to the incoming accessor: it may be a `const` or a property expression on user input.
function generateStringFormatCheck(
  doc: Doc,
  ctx: CompileContext,
  def: StringFormatDef,
  accessor: string,
  needsValue?: true,
  knownString?: boolean
): string;
function generateStringFormatCheck(
  doc: Doc,
  ctx: CompileContext,
  def: StringFormatDef,
  accessor: string,
  needsValue: boolean,
  knownString?: boolean
): string | null;
function generateStringFormatCheck(
  doc: Doc,
  ctx: CompileContext,
  def: StringFormatDef,
  accessor: string,
  needsValue = true,
  knownString = false
): string | null {
  const fmt = def.format;
  // custom formats run their own predicate ahead of built-in format names
  const customFn = (def as unknown as { fn?: unknown }).fn;
  if (typeof customFn === "function") {
    const pat = def.pattern;
    if (
      pat instanceof RegExp &&
      hasOwn.call(customFn, util.REGEX_FORMAT) &&
      (customFn as { [util.REGEX_FORMAT]?: boolean })[util.REGEX_FORMAT]
    ) {
      const patternConst = addConstant(ctx, pat);
      doc.write(`${patternConst}.lastIndex = 0;`);
      doc.write(`if (!${patternConst}.test(${accessor})) ${ctx.fail}`);
      return accessor;
    }
    if (isAsyncFunction(customFn)) {
      throw new ZodCompileAsyncError(`z.compile: async string format "${fmt}" is not supported`);
    }
    const fnConst = addUserConstant(ctx, customFn);
    const throwAsyncConst = addConstant(ctx, core.throwAsync);
    const resVar = newVar(ctx);
    doc.write(`const ${resVar} = ${fnConst}(${accessor});`);
    doc.write(`if (${resVar} instanceof Promise) ${throwAsyncConst}(${resVar});`);
    doc.write(`if (!${resVar}) ${ctx.fail}`);
    return accessor;
  }

  // Some string formats do runtime validation beyond their advertised pattern. For cheap pure utility checks, hoist the runtime function and call it so the fast path stays correct without cloning the utility logic into codegen.
  if (hasOwn.call(FORMAT_VALIDATORS, fmt)) {
    const validator = addConstant(ctx, FORMAT_VALIDATORS[fmt]!);
    doc.write(`if (!${validator}(${accessor})) ${ctx.fail}`);
    return accessor;
  }
  if (fmt === "jwt") {
    const validator = addConstant(ctx, isValidJWT);
    const alg = addConstant(ctx, (def as unknown as { alg?: util.JWTAlgorithm }).alg ?? null);
    doc.write(`if (!${validator}(${accessor}, ${alg})) ${ctx.fail}`);
    return accessor;
  }
  if (fmt === "emoji" && isDefaultEmojiPattern(def.pattern)) {
    const validator = addConstant(ctx, isValidEmoji);
    doc.write(`if (!${validator}(${accessor})) ${ctx.fail}`);
    return accessor;
  }
  const formatDef = def as unknown as { normalize?: boolean; hostname?: unknown; protocol?: unknown };
  if (
    fmt === "url" ||
    fmt === "httpurl" ||
    formatDef.normalize ||
    formatDef.hostname !== undefined ||
    formatDef.protocol !== undefined
  ) {
    // Same three predicates the runtime calls, in the same order, so there is no second URL implementation to drift. Which options exist is known now, so the calls the runtime makes conditionally are emitted conditionally instead.
    if (!knownString) {
      // runtime $ZodURL catches non-string errors and runs custom .trim() objects; bail to runtime when value type is unguarded
      ctx.definite = false;
      ctx.bails = true;
      doc.write(`if (typeof ${accessor} !== "string") ${ctx.fail}`);
    }
    const parseConst = addConstant(ctx, validateURL);
    const defConst = addConstant(ctx, def);
    const trimVar = newVar(ctx);
    const urlVar = newVar(ctx);
    doc.write(`const ${trimVar} = ${accessor}.trim();`);
    doc.write(`const ${urlVar} = ${parseConst}(${trimVar}, ${defConst});`);
    doc.write(`if (typeof ${urlVar} === "number") ${ctx.fail}`);
    if (formatDef.hostname !== undefined || formatDef.protocol !== undefined) {
      doc.write(`if (${urlVar} !== true) {`);
      doc.indent++;
      if (formatDef.hostname !== undefined) {
        const hostnameConst = addConstant(ctx, urlHostnameOk);
        doc.write(`if (!${hostnameConst}(${urlVar}, ${defConst}.hostname)) ${ctx.fail}`);
      }
      if (formatDef.protocol !== undefined) {
        const protocolConst = addConstant(ctx, urlProtocolOk);
        doc.write(`if (!${protocolConst}(${urlVar}, ${defConst}.protocol)) ${ctx.fail}`);
      }
      doc.indent--;
      doc.write("}");
    }
    if (!needsValue) return null;
    const outputVar = newVar(ctx);
    const outputExpr = formatDef.normalize ? `${urlVar}.href` : `${addConstant(ctx, stripTabAndNewline)}(${trimVar})`;
    doc.write(`const ${outputVar} = ${outputExpr};`);
    return outputVar;
  }

  // Formats whose `pattern` IS the whole check. An allowlist rather than `if (def.pattern)`, because credit_card, base64 and ipv6 carry a shape-only pattern and validate the rest separately.
  const pat = PATTERN_IS_COMPLETE.has(fmt) ? def.pattern : undefined;
  if (pat) {
    const patternConst = addConstant(ctx, pat);
    if (!isPlainRegExp(pat)) {
      doc.write(`if (${patternConst}.global || ${patternConst}.sticky) ${patternConst}.lastIndex = 0;`);
    } else if (pat.global || pat.sticky) {
      doc.write(`${patternConst}.lastIndex = 0;`);
    }
    doc.write(`if (!${patternConst}.test(${accessor})) ${ctx.fail}`);
    return accessor;
  }

  const format = def.format as SupportedStringFormat;
  switch (format) {
    case "regex":
      // A regex check with a pattern returned above. Reaching here means there is no pattern to test, and accepting unconditionally would pass every input, so hand the schema back to the runtime.
      throw new ZodCompileUnsupportedError("regex format without a pattern");
    case "lowercase":
      doc.write(`if (${accessor} !== ${accessor}.toLowerCase()) ${ctx.fail}`);
      break;
    case "uppercase":
      doc.write(`if (${accessor} !== ${accessor}.toUpperCase()) ${ctx.fail}`);
      break;
    case "includes": {
      const d = def as checks.$ZodCheckIncludesDef;
      doc.write(
        `if (!${accessor}.includes(${util.esc(d.includes)}${d.position === undefined ? "" : `, ${numericOperand(d.position, fmt)}`})) ${ctx.fail}`
      );
      break;
    }
    case "starts_with":
      doc.write(`if (!${accessor}.startsWith(${util.esc((def as checks.$ZodCheckStartsWithDef).prefix)})) ${ctx.fail}`);
      break;
    case "ends_with":
      doc.write(`if (!${accessor}.endsWith(${util.esc((def as checks.$ZodCheckEndsWithDef).suffix)})) ${ctx.fail}`);
      break;
    default: {
      void (format satisfies never);
      throw new ZodCompileUnsupportedError(`string format ${format}`);
    }
  }
  return accessor;
}

// Union of all schema types we support in AOT compilation
type SupportedSchemaType =
  | "string"
  | "number"
  | "boolean"
  | "bigint"
  | "symbol"
  | "undefined"
  | "null"
  | "any"
  | "unknown"
  | "never"
  | "void"
  | "nan"
  | "date"
  | "object"
  | "optional"
  | "nullable"
  | "array"
  | "literal"
  | "enum"
  | "readonly"
  | "success"
  | "default"
  | "prefault"
  | "nonoptional"
  | "tuple"
  | "union"
  | "intersection"
  | "record"
  | "map"
  | "set"
  | "file"
  | "template_literal"
  | "lazy"
  | "pipe"
  | "custom"
  | "transform"
  | "catch";

function generateCheck(doc: Doc, ctx: CompileContext, schema: SomeType, accessor: string): string;
function generateCheck(
  doc: Doc,
  ctx: CompileContext,
  schema: SomeType,
  accessor: string,
  needsValue: boolean
): string | null;
function generateCheck(
  doc: Doc,
  ctx: CompileContext,
  schema: SomeType,
  accessor: string,
  needsValue = true
): string | null {
  const def = schema._zod.def;
  if (def.type === "promise") {
    throw new ZodCompileAsyncError("z.compile: z.promise() is not supported");
  }
  const type = def.type as SupportedSchemaType;

  // A coercing schema would compile to the bare type test and reject what it should convert; inside a union that reads as a rejected branch, so refuse at codegen.
  if ((def as { coerce?: boolean }).coerce) {
    throw new ZodCompileUnsupportedError(`coercion (z.coerce.${type}())`);
  }

  // A node builds its output when its caller reads one, or when it carries checks of its own, since a check reads what was built. One polarity for the whole walk: this is what the node does, and it is what its children are told they need.
  const buildsValue = needsValue || !!def.checks?.length;
  let typeAccessor: string | null;
  let hasLength = false;
  let hasSize = false;
  let knownType: KnownValueType | undefined;

  switch (type) {
    case "string":
      typeAccessor = generateStringCheck(doc, ctx, schema, accessor, buildsValue);
      hasLength = true;
      knownType = "string";
      break;
    case "number":
      typeAccessor = generateNumberCheck(doc, ctx, schema, accessor);
      knownType = "number";
      break;
    case "boolean":
      typeAccessor = generateBooleanCheck(doc, ctx, accessor);
      break;
    case "bigint":
      typeAccessor = generateBigIntCheck(doc, ctx, schema, accessor);
      knownType = "bigint";
      break;
    case "symbol":
      typeAccessor = generateSymbolCheck(doc, ctx, accessor);
      break;
    case "undefined":
      typeAccessor = generateUndefinedCheck(doc, ctx, accessor);
      break;
    case "null":
      typeAccessor = generateNullCheck(doc, ctx, accessor);
      break;
    case "any":
    case "unknown":
      // No check needed - pass through
      typeAccessor = accessor;
      break;
    case "never":
      doc.write(ctx.fail);
      typeAccessor = accessor;
      break;
    case "void":
      typeAccessor = generateVoidCheck(doc, ctx, accessor);
      break;
    case "nan":
      typeAccessor = generateNaNCheck(doc, ctx, accessor);
      knownType = "number";
      break;
    case "date":
      typeAccessor = generateDateCheck(doc, ctx, accessor);
      knownType = "date";
      break;
    case "object":
      typeAccessor = generateObjectCheck(doc, ctx, schema, accessor, buildsValue);
      break;
    case "optional":
      typeAccessor = generateOptionalCheck(doc, ctx, schema, accessor, buildsValue);
      break;
    case "nullable":
      typeAccessor = generateNullableCheck(doc, ctx, schema, accessor, buildsValue);
      break;
    case "array":
      typeAccessor = generateArrayCheck(doc, ctx, schema, accessor, buildsValue);
      hasLength = true;
      knownType = "array";
      break;
    case "literal":
      typeAccessor = generateLiteralCheck(doc, ctx, schema, accessor);
      break;
    case "enum":
      typeAccessor = generateEnumCheck(doc, ctx, schema, accessor);
      break;
    case "readonly": {
      const inner = (schema._zod.def as unknown as { innerType: SomeType }).innerType;
      if (!buildsValue && canSkipFreeze(inner)) {
        generateCheck(doc, ctx, inner, accessor, false);
        typeAccessor = null;
        break;
      }
      const innerOut = generateCheck(doc, ctx, inner, accessor, true);
      // Runtime freezes the parsed value (schemas.ts handleReadonlyResult).
      if (!buildsValue) {
        doc.write(`Object.freeze(${innerOut});`);
        typeAccessor = null;
        break;
      }
      const frozenVar = newVar(ctx);
      doc.write(`const ${frozenVar} = Object.freeze(${innerOut});`);
      typeAccessor = frozenVar;
      break;
    }
    case "success":
      // Runtime output is `issues.length === 0`. The fast path only reaches
      // here when the inner check passed (failure returns INVALID and the
      // runtime fallback reproduces the inner issues), so the output is
      // always `true`.
      generateWrapperCheck(doc, ctx, schema, accessor, false);
      typeAccessor = buildsValue ? "true" : null;
      break;
    case "default":
    case "prefault":
      typeAccessor = generateDefaultCheck(doc, ctx, schema, accessor, buildsValue);
      break;
    case "nonoptional":
      typeAccessor = generateNonOptionalCheck(doc, ctx, schema, accessor);
      break;
    case "tuple":
      typeAccessor = generateTupleCheck(doc, ctx, schema, accessor, buildsValue);
      hasLength = true;
      knownType = "array";
      break;
    case "union":
      typeAccessor = generateUnionCheck(doc, ctx, schema, accessor, buildsValue);
      break;
    case "intersection":
      typeAccessor = generateIntersectionCheck(doc, ctx, schema, accessor, buildsValue);
      break;
    case "record":
      typeAccessor = generateRecordCheck(doc, ctx, schema, accessor, buildsValue);
      break;
    case "map":
      typeAccessor = generateMapCheck(doc, ctx, schema, accessor, buildsValue);
      hasSize = true;
      break;
    case "set":
      typeAccessor = generateSetCheck(doc, ctx, schema, accessor, buildsValue);
      hasSize = true;
      break;
    case "file":
      typeAccessor = generateFileCheck(doc, ctx, accessor);
      break;
    case "template_literal":
      typeAccessor = generateTemplateLiteralCheck(doc, ctx, schema, accessor);
      hasLength = true;
      knownType = "string";
      break;
    case "lazy":
      typeAccessor = generateLazyCheck(doc, ctx, schema, accessor, buildsValue);
      break;
    case "pipe":
      typeAccessor = generatePipeCheck(doc, ctx, schema, accessor);
      break;
    case "custom":
      typeAccessor = generateCustomCheck(doc, ctx, schema, accessor);
      break;
    case "transform":
      typeAccessor = generateTransformCheck(doc, ctx, schema, accessor);
      break;
    case "catch":
      typeAccessor = generateCatchCheck(doc, ctx, schema, accessor);
      break;
    default: {
      void (type satisfies never);
      throw new ZodCompileUnsupportedError(`schema type ${type}`);
    }
  }

  // a node that built nothing has no checks to run: not building requires an empty check list
  if (typeAccessor === null) return null;

  // Generate checks after the type-specific validation (may transform value)
  return generateChecks(doc, ctx, schema, typeAccessor, hasLength, hasSize, knownType);
}

function generateStringCheck(
  doc: Doc,
  ctx: CompileContext,
  schema: SomeType,
  accessor: string,
  needsValue = true
): string | null {
  doc.write(`if (typeof ${accessor} !== "string") ${ctx.fail}`);

  // z.email() carries its format on the def, z.string().email() in def.checks; both route here so the format table has no second copy to drift from.
  const def = schema._zod.def as unknown as StringFormatDef & { format?: string };
  if (def.format === undefined) return accessor;
  return generateStringFormatCheck(doc, ctx, def, accessor, needsValue, true);
}

function generateNumberCheck(doc: Doc, ctx: CompileContext, schema: SomeType, accessor: string): string {
  // Mini factories like z.int(), z.int32(), z.uint32(), z.float32() bake a number_format check into the schema def itself (not into def.checks). Apply the same constraint here.
  const def = schema._zod.def as unknown as { check?: string; format?: string };
  const fmt = def.check === "number_format" ? def.format : undefined;
  if (fmt === "int32" || fmt === "uint32" || fmt === "safeint") {
    // bitwise int32/uint32 and Number.isSafeInteger already reject NaN and ±Infinity
    doc.write(`if (typeof ${accessor} !== "number") ${ctx.fail}`);
    generateNumberFormatCheck(doc, ctx, { format: fmt } as checks.$ZodCheckNumberFormatDef, accessor, "number");
    return accessor;
  }
  // Runtime z.number() rejects NaN and ±Infinity. Number.isFinite covers both.
  doc.write(`if (typeof ${accessor} !== "number" || !Number.isFinite(${accessor})) ${ctx.fail}`);
  if (fmt) {
    generateNumberFormatCheck(doc, ctx, { format: fmt } as checks.$ZodCheckNumberFormatDef, accessor, "number");
  }
  return accessor;
}

function generateBooleanCheck(doc: Doc, ctx: CompileContext, accessor: string): string {
  doc.write(`if (typeof ${accessor} !== "boolean") ${ctx.fail}`);
  return accessor;
}

function generateBigIntCheck(doc: Doc, ctx: CompileContext, schema: SomeType, accessor: string): string {
  doc.write(`if (typeof ${accessor} !== "bigint") ${ctx.fail}`);

  // Handle bigint format (int64, uint64) directly on the schema def
  const def = schema._zod.def as unknown as { format?: string };
  if (def.format) {
    switch (def.format) {
      case "int64":
        doc.write(`if (${accessor} < -9223372036854775808n || ${accessor} > 9223372036854775807n) ${ctx.fail}`);
        break;
      case "uint64":
        doc.write(`if (${accessor} < 0n || ${accessor} > 18446744073709551615n) ${ctx.fail}`);
        break;
    }
  }
  return accessor;
}

function generateSymbolCheck(doc: Doc, ctx: CompileContext, accessor: string): string {
  doc.write(`if (typeof ${accessor} !== "symbol") ${ctx.fail}`);
  return accessor;
}

function generateUndefinedCheck(doc: Doc, ctx: CompileContext, accessor: string): string {
  doc.write(`if (${accessor} !== undefined) ${ctx.fail}`);
  return accessor;
}

function generateNullCheck(doc: Doc, ctx: CompileContext, accessor: string): string {
  doc.write(`if (${accessor} !== null) ${ctx.fail}`);
  return accessor;
}

function generateVoidCheck(doc: Doc, ctx: CompileContext, accessor: string): string {
  doc.write(`if (${accessor} !== undefined) ${ctx.fail}`);
  return accessor;
}

function generateNaNCheck(doc: Doc, ctx: CompileContext, accessor: string): string {
  doc.write(`if (typeof ${accessor} !== "number" || !Number.isNaN(${accessor})) ${ctx.fail}`);
  return accessor;
}

function generateDateCheck(doc: Doc, ctx: CompileContext, accessor: string): string {
  doc.write(`if (!(${accessor} instanceof Date) || Number.isNaN(${accessor}.getTime())) ${ctx.fail}`);
  return accessor;
}

// inline <= 6 known string keys as `===` checks instead of allocating a Set
function emitSkipKnownKeys(doc: Doc, ctx: CompileContext, keys: string[], kVar: string, skipProto = false): void {
  const list = skipProto ? ["__proto__", ...keys] : keys;
  if (list.length === 0) return;
  if (list.length <= 6) {
    doc.write(`if (${list.map((k) => `${kVar} === ${util.esc(k)}`).join(" || ")}) continue;`);
  } else {
    if (skipProto) doc.write(`if (${kVar} === "__proto__") continue;`);
    doc.write(`if (${addConstant(ctx, new Set(keys))}.has(${kVar})) continue;`);
  }
}

function generateObjectCheck(
  doc: Doc,
  ctx: CompileContext,
  schema: SomeType,
  accessor: string,
  buildsValue = true
): string | null {
  const def = schema._zod.def as unknown as { shape: Record<string, SomeType>; catchall?: SomeType };

  // Check that input is a non-null, non-array object
  doc.write(`if (typeof ${accessor} !== "object" || ${accessor} === null || Array.isArray(${accessor})) ${ctx.fail}`);

  const shape = def.shape;
  const keys = Object.keys(shape);
  const symbolKeys = Object.getOwnPropertySymbols(shape);
  // a symbol has no source literal, so it is hoisted as a constant; `keys` stays string-only where the emitted code uses `for...in`
  const allKeys: (string | symbol)[] = symbolKeys.length ? [...keys, ...symbolKeys] : keys;
  const keyExpr = (k: string | symbol) => (typeof k === "symbol" ? addConstant(ctx, k) : util.esc(k));
  const propKey = (k: string | symbol) => (typeof k === "symbol" ? `[${keyExpr(k)}]` : util.esc(k));
  const propShape = shape as Record<string | symbol, SomeType>;

  // `__proto__` as an own shape key can't be expressed in an output object literal (the literal form sets the prototype instead of an own property).
  if (keys.includes("__proto__")) {
    throw new ZodCompileUnsupportedError('object shape key "__proto__"');
  }

  // Map from key to output accessor for that property
  const propOutputs = new Map<string | symbol, string>();
  const presentExprs = new Map<string | symbol, string>();
  const inputVars = new Map<string | symbol, string>();

  // Validate each property and collect output accessors
  for (const key of allKeys) {
    const propSchema = propShape[key]!;
    const kx = keyExpr(key);
    const isProto = typeof key === "string" && hasOwn.call(Object.prototype, key);
    // Always cache the property read: the runtime reads input[key] exactly once, so a getter must not be re-read by checks or output assembly.
    let inputVar: string;
    let presentExpr: string;
    if (isProto) {
      const rawVar = newVar(ctx);
      const presentVar = newVar(ctx);
      inputVar = newVar(ctx);
      doc.write(`const ${rawVar} = ${accessor}[${kx}];`);
      doc.write(
        `const ${presentVar} = ${rawVar} === undefined ? ${kx} in ${accessor} : ${rawVar} !== Object.prototype[${kx}] || Object.prototype.hasOwnProperty.call(${accessor}, ${kx});`
      );
      doc.write(`const ${inputVar} = ${presentVar} ? ${rawVar} : undefined;`);
      presentExpr = presentVar;
    } else {
      inputVar = newVar(ctx);
      doc.write(`const ${inputVar} = ${accessor}[${kx}];`);
      presentExpr = `${kx} in ${accessor}`;
      inputVars.set(key, inputVar);
    }
    presentExprs.set(key, presentExpr);

    if (propSchema._zod.optin !== undefined && needsAbsentFallback(propSchema)) {
      // Any optin rung means the key may be omitted. The runtime runs the property anyway and ignores issues only when the key is genuinely absent, which is what makes exactOptional compositional.
      const outputVar = newVar(ctx);
      doc.write(`let ${outputVar} = INVALID;`);
      const bails = emitAttempt(doc, ctx, outputVar, (d) => compileChild(d, ctx, propSchema, inputVar));

      // the runtime ignores an absent key's issues, not a bail-out
      if (!bails) {
        doc.write(`if (${outputVar} === INVALID) {`);
        doc.indented((d) => {
          d.write(`if (${presentExpr}) ${ctx.fail}`);
          d.write(`${outputVar} = undefined;`);
        });
        doc.write(`}`);
      } else {
        doc.write(`if (${outputVar} === INVALID) ${ctx.fail}`);
      }
      propOutputs.set(key, outputVar);
    } else {
      if (requiresPresenceCheck(propSchema)) {
        doc.write(`if (!(${presentExpr})) ${ctx.fail}`);
      }

      // Generate check and get output accessor
      const outputAccessor = compileChild(doc, ctx, propSchema, inputVar, buildsValue);
      if (outputAccessor !== null) propOutputs.set(key, outputAccessor);
    }
  }

  // Handle catchall
  const catchall = def.catchall;
  let unknownKeysMode: "none" | "passthrough" | "schema" = "none";

  if (catchall) {
    const catchallType = catchall._zod.def.type;

    if (catchallType === "never") {
      // Strict: one `for...in`, as the runtime does, so inherited enumerable keys count. An undeclared `__proto__` is reported here and excluded only from the output (#6221); an own-key count would wrongly reject a class instance.
      const strictGuard =
        keys.length > 8
          ? `!${addConstant(ctx, new Set(keys))}.has(k)`
          : keys.map((k) => `k !== ${util.esc(k)}`).join(" && ") || "true";
      doc.write(`for (const k in ${accessor}) {`);
      doc.indented((d) => {
        d.write(`if (${strictGuard}) ${ctx.fail}`);
      });
      doc.write(`}`);
    } else if ((catchallType === "unknown" || catchallType === "any") && !catchall._zod.def.checks?.length) {
      unknownKeysMode = "passthrough";
    } else {
      unknownKeysMode = "schema";
    }
  }
  // else: strip mode (no catchall) - unknown keys ignored, only include known keys

  // defaulted required outputs keep their keys even when undefined
  const outputVar = newVar(ctx);

  // Assert mode: every declared key is validated above, so the output literal and the unknown-key copy are pure waste. A `never` catchall already emitted its rejection loop; a schema catchall still has to validate the values it would otherwise have stored.
  if (!buildsValue) {
    if (unknownKeysMode === "schema") {
      doc.write(`for (const k in ${accessor}) {`);
      doc.indented((d) => {
        emitSkipKnownKeys(d, ctx, keys, "k", true);
        const valVar = newVar(ctx);
        d.write(`const ${valVar} = ${accessor}[k];`);
        compileChild(d, ctx, catchall!, valVar, false);
      });
      doc.write(`}`);
    }
    return null;
  }

  const firstConditional = allKeys.findIndex((k) => mayOmitUndefined(propShape[k]!) || dropsWhenAbsent(propShape[k]!));
  const headEnd = firstConditional === -1 ? allKeys.length : firstConditional;
  const headLiterals = allKeys
    .slice(0, headEnd)
    .map((k) => `${propKey(k)}: ${propOutputs.get(k)}`)
    .join(", ");
  doc.write(headLiterals ? `const ${outputVar} = { ${headLiterals} };` : `const ${outputVar} = {};`);
  for (let i = headEnd; i < allKeys.length; i++) {
    const k = allKeys[i]!;
    const kx = keyExpr(k);
    const out = propOutputs.get(k);
    const presentExpr = presentExprs.get(k)!;
    if (dropsWhenAbsent(propShape[k]!)) {
      // non-Object.prototype defined values already prove presence, skipping the `in` lookup
      const inVar = inputVars.get(k);
      doc.write(`if (${inVar ? `${inVar} !== undefined || ` : ""}${presentExpr}) ${outputVar}[${kx}] = ${out};`);
    } else if (mayOmitUndefined(propShape[k]!)) {
      doc.write(`if (${out} !== undefined || ${presentExpr}) ${outputVar}[${kx}] = ${out};`);
    } else {
      doc.write(`${outputVar}[${kx}] = ${out};`);
    }
  }

  if (unknownKeysMode !== "none") {
    // Unknown keys are written directly into the output after shape keys — for...in (like the runtime) so inherited enumerables participate.
    doc.write(`for (const k in ${accessor}) {`);
    doc.indented((d) => {
      // Skip __proto__: assigning obj["__proto__"] on a plain {} replaces the prototype via the setter rather than adding an own property. Mirrors the runtime catchall fix (#5898).
      emitSkipKnownKeys(d, ctx, keys, "k", true);
      if (unknownKeysMode === "passthrough") {
        d.write(`${outputVar}[k] = ${accessor}[k];`);
      } else {
        const valVar = newVar(ctx);
        d.write(`const ${valVar} = ${accessor}[k];`);
        const catchallOut = compileChild(d, ctx, catchall!, valVar);
        d.write(`${outputVar}[k] = ${catchallOut};`);
      }
    });
    doc.write(`}`);
  }

  return outputVar;
}

function generateOptionalCheck(
  doc: Doc,
  ctx: CompileContext,
  schema: SomeType,
  accessor: string,
  buildsValue = true
): string | null {
  const def = schema._zod.def as unknown as { innerType: SomeType };
  if (isExactOptional(schema)) {
    return generateCheck(doc, ctx, def.innerType, accessor, buildsValue);
  }

  // Same question $ZodOptional asks: only the top rung of the optin ladder substitutes a value for an absent input, so only it is worth running on `undefined`. Every other rung leaves the value intact, which is the skip branch below.
  if (def.innerType._zod.optin === "defaulted") {
    const outputVar = newVar(ctx);
    const branchVar = newVar(ctx);
    doc.write(`let ${outputVar};`);
    doc.write(`if (${accessor} === undefined) {`);
    doc.indented((d) => {
      d.write(`let ${branchVar} = INVALID;`);
      const bails = emitAttempt(d, ctx, branchVar, (d2) => generateCheck(d2, ctx, def.innerType, accessor));
      // a bail-out is not the failure the runtime turns into undefined
      d.write(
        bails
          ? `if (${branchVar} === INVALID) ${ctx.fail} ${outputVar} = ${branchVar};`
          : `if (${branchVar} !== INVALID) ${outputVar} = ${branchVar};`
      );
    });
    doc.write(`} else {`);
    doc.indented((d) => {
      const innerOutput = generateCheck(d, ctx, def.innerType, accessor);
      d.write(`${outputVar} = ${innerOutput};`);
    });
    doc.write(`}`);
    return outputVar;
  }

  return emitGuardedInner(doc, ctx, def.innerType, accessor, "undefined", buildsValue);
}

// skip the copy variable when a guarded inner schema returns `accessor` unchanged (sentinel already matches `accessor`)
function emitGuardedInner(
  doc: Doc,
  ctx: CompileContext,
  innerType: SomeType,
  accessor: string,
  sentinel: "undefined" | "null",
  buildsValue: boolean
): string | null {
  const declIdx = doc.content.length;
  doc.write(`if (${accessor} !== ${sentinel}) {`);
  let innerOutput: string | null = null;
  doc.indented((d) => {
    innerOutput = generateCheck(d, ctx, innerType, accessor, buildsValue);
  });
  if (!buildsValue || innerOutput === accessor) {
    doc.write(`}`);
    return buildsValue ? accessor : null;
  }
  const outputVar = newVar(ctx);
  doc.content.splice(
    declIdx,
    0,
    " ".repeat(doc.indent * 2) + (sentinel === "null" ? `let ${outputVar} = null;` : `let ${outputVar};`)
  );
  if (innerOutput !== null) doc.indented((d) => d.write(`${outputVar} = ${innerOutput};`));
  doc.write(`}`);
  return outputVar;
}

function isExactOptional(schema: SomeType): boolean {
  return (schema._zod as { traits?: Set<string> }).traits?.has("$ZodExactOptional") === true;
}

function needsAbsentFallback(schema: SomeType): boolean {
  if (schema._zod.optout !== "optional") return false;
  // plain $ZodOptional without wrapper checks never fails on undefined, so absent keys cannot hit the swallow branch
  return schema._zod.def.type !== "optional" || isExactOptional(schema) || !!schema._zod.def.checks?.length;
}

// A value-level fast path reads an absent key as `undefined`, so z.undefined(), z.any() and unions containing undefined would accept a missing property the runtime rejects.
function requiresPresenceCheck(schema: SomeType): boolean {
  return schema._zod.optin === undefined && fastPathAcceptsAbsence(schema);
}

function fastPathAcceptsAbsence(schema: SomeType): boolean {
  // An island is handed `input[key]` and cannot tell absent from explicitly undefined, so report absence-accepting and let the object emit the presence guard (#6405).
  if ((schema._zod.def as { coerce?: boolean }).coerce) return true;

  const def = schema._zod.def as {
    type: string;
    values?: unknown[];
    innerType?: SomeType;
    options?: SomeType[];
    in?: SomeType;
    out?: SomeType;
    left?: SomeType;
    right?: SomeType;
  };

  switch (def.type) {
    case "any":
    case "unknown":
    case "undefined":
    case "void":
    case "default":
    case "prefault":
    case "transform":
    case "custom":
    case "lazy":
      return true;
    case "string":
    case "number":
    case "boolean":
    case "bigint":
    case "symbol":
    case "null":
    case "never":
    case "nan":
    case "date":
    case "object":
    case "array":
    case "tuple":
    case "record":
    case "map":
    case "set":
    case "file":
    case "template_literal":
      return false;
    case "nonoptional":
      // Normally rejects an absent key, but not when something inside supplies a value for it: `.default(v).optional().nonoptional()` accepts absence and yields v. Defer to the inner — over-reporting here only costs a presence check, and a fast path that wrongly rejects still falls back to the runtime.
      return def.innerType ? fastPathAcceptsAbsence(def.innerType) : false;
    case "literal":
      return !!def.values?.includes(undefined);
    case "enum":
      return !!(schema._zod as unknown as { values?: Set<unknown> }).values?.has(undefined);
    case "optional":
      // non-exact optional accepts undefined regardless of inner, so wrappers without optin still need a presence check
      return !isExactOptional(schema) || (def.innerType ? fastPathAcceptsAbsence(def.innerType) : true);
    case "nullable":
    case "readonly":
    case "success":
      return def.innerType ? fastPathAcceptsAbsence(def.innerType) : true;
    case "catch":
      // catch always produces a value (inner may fail → catchValue substitutes), so it accepts an absent key regardless of inner.
      return true;
    case "union":
      return def.options ? def.options.some(fastPathAcceptsAbsence) : true;
    case "intersection":
      if (!def.left || !def.right) return true;
      return fastPathAcceptsAbsence(def.left) && fastPathAcceptsAbsence(def.right);
    case "pipe":
      return def.in ? fastPathAcceptsAbsence(def.in) : true;
    default:
      return true;
  }
}

/** The middle rung permits absence without supplying anything in its place, so an absent key contributes nothing — mirrors the leading gate in `handlePropertyResult`. */
function dropsWhenAbsent(schema: SomeType): boolean {
  return schema._zod.optin === "optional" && schema._zod.optout === "optional";
}

function mayOmitUndefined(schema: SomeType): boolean {
  return (schema._zod.optin !== "defaulted" || schema._zod.optout === "optional") && mayOutputUndefined(schema);
}

function hasValueRewritingCheck(schema: SomeType): boolean {
  const list = schema._zod.def.checks;
  if (!list?.length) return false;
  for (const ch of list) {
    const def = ch._zod.def as { check?: string; tx?: { [util.PURE_OVERWRITE]?: boolean }; fn?: unknown };
    if (
      def.check === "overwrite" &&
      !(def.tx && hasOwn.call(def.tx, util.PURE_OVERWRITE) && def.tx[util.PURE_OVERWRITE])
    ) {
      return true;
    }
    // `.check()` and `.superRefine()` run on a mutable payload and may rewrite `payload.value`
    if (def.check === "custom" && !def.fn) return true;
  }
  return false;
}

// true only when `Object.freeze` cannot throw or observe caller-owned mutation
function canSkipFreeze(schema: SomeType): boolean {
  if (hasValueRewritingCheck(schema)) return false;
  const def = schema._zod.def as {
    type: string;
    values?: unknown[];
    innerType?: SomeType;
    options?: SomeType[];
    out?: SomeType;
  };
  switch (def.type) {
    case "string":
    case "number":
    case "boolean":
    case "bigint":
    case "symbol":
    case "undefined":
    case "null":
    case "void":
    case "nan":
    case "template_literal":
    case "success":
    case "never":
    case "object":
    case "array":
    case "tuple":
    case "record":
    case "map":
    case "set":
      return true;
    case "enum": {
      const vals = (schema._zod as unknown as { values?: Set<unknown> }).values;
      if (!vals) return false;
      for (const v of vals) if (v !== null && (typeof v === "object" || typeof v === "function")) return false;
      return true;
    }
    case "literal":
      return !!def.values?.every((v) => v === null || (typeof v !== "object" && typeof v !== "function"));
    case "optional":
    case "nullable":
    case "readonly":
    case "nonoptional":
    case "prefault":
      return def.innerType ? canSkipFreeze(def.innerType) : false;
    case "union":
      return !!def.options?.every(canSkipFreeze);
    case "pipe":
      return def.out ? canSkipFreeze(def.out) : false;
    default:
      return false;
  }
}

// whether a schema's success-path output can be undefined
function mayOutputUndefined(schema: SomeType): boolean {
  if (hasValueRewritingCheck(schema)) return true;
  const def = schema._zod.def as {
    type: string;
    values?: unknown[];
    innerType?: SomeType;
    options?: SomeType[];
    out?: SomeType;
    left?: SomeType;
    right?: SomeType;
  };
  switch (def.type) {
    case "string":
    case "number":
    case "boolean":
    case "bigint":
    case "symbol":
    case "null":
    case "nan":
    case "date":
    case "object":
    case "array":
    case "tuple":
    case "record":
    case "map":
    case "set":
    case "file":
    case "template_literal":
    case "never":
    case "success":
      return false;
    case "literal":
      return !!def.values?.includes(undefined);
    case "enum":
      return !!(schema._zod as unknown as { values?: Set<unknown> }).values?.has(undefined);
    case "optional":
      return true;
    case "nullable":
    case "readonly":
    case "nonoptional":
      return def.innerType ? mayOutputUndefined(def.innerType) : true;
    case "union":
      return def.options ? def.options.some(mayOutputUndefined) : true;
    case "intersection":
      return !def.left || !def.right || mayOutputUndefined(def.left) || mayOutputUndefined(def.right);
    case "pipe":
      return def.out ? mayOutputUndefined(def.out) : true;
    default:
      // any/unknown/undefined/void/default/prefault/transform/custom/lazy/catch
      return true;
  }
}

function generateNullableCheck(
  doc: Doc,
  ctx: CompileContext,
  schema: SomeType,
  accessor: string,
  buildsValue = true
): string | null {
  const def = schema._zod.def as unknown as { innerType: SomeType };
  return emitGuardedInner(doc, ctx, def.innerType, accessor, "null", buildsValue);
}

function generateSizeGate(
  doc: Doc,
  ctx: CompileContext,
  schema: SomeType,
  accessor: string,
  prop: "length" | "size"
): void {
  for (const [max, check] of util.sizeCaps(schema._zod.def.checks)) {
    const def = check._zod.def as { check: string; when?: unknown };
    const matches =
      prop === "length"
        ? (def.check === "max_length" || def.check === "length_equals") && def.when === util.whenHasLength
        : (def.check === "max_size" || def.check === "size_equals") && def.when === util.whenHasSize;
    if (!matches) continue;
    doc.write(`if (${accessor}.${prop} > ${numericOperand(max, def.check)}) ${ctx.fail}`);
  }
}

function generateArrayCheck(
  doc: Doc,
  ctx: CompileContext,
  schema: SomeType,
  accessor: string,
  buildsValue = true
): string | null {
  const def = schema._zod.def as unknown as { element: SomeType };
  doc.write(`if (!Array.isArray(${accessor})) ${ctx.fail}`);
  generateSizeGate(doc, ctx, schema, accessor, "length");

  // Build a new array with validated/transformed elements.
  const outputVar = buildsValue ? newVar(ctx) : null;
  const iVar = newVar(ctx);
  const elemVar = newVar(ctx);

  if (outputVar) doc.write(`const ${outputVar} = new Array(${accessor}.length);`);
  doc.write(`for (let ${iVar} = 0; ${iVar} < ${accessor}.length; ${iVar}++) {`);
  doc.indented((d) => {
    d.write(`const ${elemVar} = ${accessor}[${iVar}];`);
    const elemOutput = compileChild(d, ctx, def.element, elemVar, buildsValue);
    if (outputVar && elemOutput !== null) d.write(`${outputVar}[${iVar}] = ${elemOutput};`);
  });
  doc.write(`}`);

  return outputVar;
}

// inline small non-NaN primitive sets as direct !== checks to avoid Set allocation and Set.has overhead
function emitValueSetCheck(
  doc: Doc,
  ctx: CompileContext,
  values: Iterable<unknown>,
  accessor: string,
  existingSet?: Set<unknown>
): void {
  const set = existingSet ?? new Set(values);
  if (set.size === 0) {
    doc.write(ctx.fail);
    return;
  }
  if (set.size <= 6) {
    const exprs: string[] = [];
    for (const v of set) {
      const expr = typeof v === "number" && Number.isNaN(v) ? null : primitiveExpr(v);
      if (expr === null) break;
      exprs.push(`${accessor} !== ${expr}`);
    }
    if (exprs.length === set.size) {
      doc.write(`if (${exprs.join(" && ")}) ${ctx.fail}`);
      return;
    }
  }
  const setConst = addConstant(ctx, set);
  doc.write(`if (!${setConst}.has(${accessor})) ${ctx.fail}`);
}

function generateLiteralCheck(doc: Doc, ctx: CompileContext, schema: SomeType, accessor: string): string {
  const def = schema._zod.def as unknown as { values: unknown[] };
  const values = def.values;

  if (
    values.length === 1 &&
    !(typeof values[0] === "number" && Number.isNaN(values[0])) &&
    primitiveExpr(values[0]) === null
  ) {
    throw new ZodCompileUnsupportedError(`literal type ${typeof values[0]}`);
  }
  emitValueSetCheck(doc, ctx, values, accessor);
  return accessor;
}

function generateEnumCheck(doc: Doc, ctx: CompileContext, schema: SomeType, accessor: string): string {
  const values = (schema._zod as unknown as { values?: Set<unknown> }).values;
  // z.partialRecord and friends clear `_zod.values`, leaving no set to test membership against. Throw rather than emit INVALID so a union falls back whole instead of counting a false rejection.
  if (!values) {
    throw new ZodCompileUnsupportedError("enum schema without enumerated values");
  }
  emitValueSetCheck(doc, ctx, values, accessor, values);
  return accessor;
}

function generateWrapperCheck(
  doc: Doc,
  ctx: CompileContext,
  schema: SomeType,
  accessor: string,
  buildsValue = true
): string | null {
  const def = schema._zod.def as unknown as { innerType: SomeType };
  return generateCheck(doc, ctx, def.innerType, accessor, buildsValue);
}

function primitiveExpr(val: unknown): string | null {
  if (typeof val === "string") return util.esc(val);
  if (typeof val === "number") {
    if (Number.isNaN(val)) return "NaN";
    if (!Number.isFinite(val)) return val > 0 ? "Infinity" : "-Infinity";
    return Object.is(val, -0) ? "-0" : String(val);
  }
  if (typeof val === "boolean" || val === null || val === undefined) return String(val);
  if (typeof val === "bigint") return `${val}n`;
  return null;
}

function generateDefaultCheck(
  doc: Doc,
  ctx: CompileContext,
  schema: SomeType,
  accessor: string,
  buildsValue = true
): string | null {
  const def = schema._zod.def as unknown as { innerType: SomeType };

  // `defaultValue` is a plain data property for immutable primitive defaults and programmatically rebuilt defs, and a getter for factories or mutable defaults that shallow-clone per parse
  const descriptor = Object.getOwnPropertyDescriptor(schema._zod.def, "defaultValue");
  const isGetter = Boolean(util.ownGet(descriptor));
  const defaultVal = descriptor && hasOwn.call(descriptor, "value") ? descriptor.value : undefined;
  const defaultExpr = descriptor
    ? isGetter
      ? `${addUserConstant(ctx, () => (schema._zod.def as unknown as { defaultValue: unknown }).defaultValue)}()`
      : (primitiveExpr(defaultVal) ?? addConstant(ctx, defaultVal))
    : undefined;

  // prefault differs from default: undefined-input is first replaced with the prefault value, then run through the inner schema.
  if (schema._zod.def.type === "prefault") {
    if (!defaultExpr) {
      return generateCheck(doc, ctx, def.innerType, accessor, buildsValue);
    }
    const inputVar = newVar(ctx);
    doc.write(`let ${inputVar} = ${accessor};`);
    doc.write(`if (${accessor} === undefined) ${inputVar} = ${defaultExpr};`);
    return generateCheck(doc, ctx, def.innerType, inputVar, buildsValue);
  }

  // Default allows undefined (replaces with default value), otherwise validates inner type
  if (!defaultExpr || (!buildsValue && !isGetter)) {
    // missing default or static assert-only default cannot throw on undefined, so only validate defined inputs
    return emitGuardedInner(doc, ctx, def.innerType, accessor, "undefined", defaultExpr ? false : buildsValue);
  }

  const outputVar = buildsValue ? newVar(ctx) : null;
  const innerMayBeUndef = mayOutputUndefined(def.innerType);
  if (outputVar) doc.write(`let ${outputVar};`);
  doc.write(`if (${accessor} === undefined) {`);
  doc.indented((d) => {
    // static defaults emit inline literals; getter defaults clone/invoke per parse
    d.write(outputVar ? `${outputVar} = ${defaultExpr};` : `${defaultExpr};`);
  });
  doc.write(`} else {`);
  doc.indented((d) => {
    const needInner = Boolean(outputVar) || innerMayBeUndef;
    const innerOutput = generateCheck(d, ctx, def.innerType, accessor, needInner);
    if (outputVar) {
      d.write(
        innerMayBeUndef
          ? `${outputVar} = ${innerOutput} === undefined ? ${defaultExpr} : ${innerOutput};`
          : `${outputVar} = ${innerOutput};`
      );
    } else if (innerMayBeUndef) {
      d.write(`if (${innerOutput} === undefined) ${defaultExpr};`);
    }
  });
  doc.write(`}`);

  return outputVar;
}

function generateNonOptionalCheck(doc: Doc, ctx: CompileContext, schema: SomeType, accessor: string): string {
  const def = schema._zod.def as unknown as { innerType: SomeType };
  // The runtime inspects what the inner produced, not what it was given: a catch can turn a defined input into undefined, a default an absent one into a value.
  const innerOutput = generateCheck(doc, ctx, def.innerType, accessor);
  const outputVar = newVar(ctx);
  doc.write(`const ${outputVar} = ${innerOutput};`);
  doc.write(`if (${outputVar} === undefined) ${ctx.fail}`);
  return outputVar;
}

function generateTupleCheck(
  doc: Doc,
  ctx: CompileContext,
  schema: SomeType,
  accessor: string,
  buildsValue = true
): string | null {
  const def = schema._zod.def as unknown as { items: SomeType[]; rest: SomeType | null };
  const items = def.items;
  const rest = def.rest;

  doc.write(`if (!Array.isArray(${accessor})) ${ctx.fail}`);

  // mirror getTupleOptStart so trailing absent optional slots stay valid while shorter inputs fail
  const optinStart = getTupleOptStart(items, "optin");
  const optoutStart = getTupleOptStart(items, "optout");

  if (rest) {
    doc.write(`if (${accessor}.length < ${optinStart}) ${ctx.fail}`);
    generateSizeGate(doc, ctx, schema, accessor, "length");
  } else if (optinStart === items.length) {
    doc.write(`if (${accessor}.length !== ${items.length}) ${ctx.fail}`);
  } else {
    doc.write(`if (${accessor}.length < ${optinStart} || ${accessor}.length > ${items.length}) ${ctx.fail}`);
  }

  const fixedLiteral = !rest && optoutStart === items.length;
  const outputVar = buildsValue ? newVar(ctx) : null;
  if (outputVar && !fixedLiteral) {
    const init = rest
      ? optoutStart === items.length
        ? `new Array(${accessor}.length)`
        : `${accessor}.length > ${items.length} ? new Array(${accessor}.length) : []`
      : "[]";
    doc.write(`const ${outputVar} = ${init};`);
  }

  const fixedOutputs: string[] | null = outputVar && fixedLiteral ? [] : null;
  for (let i = 0; i < optoutStart; i++) {
    const elemVar = newVar(ctx);
    doc.write(`const ${elemVar} = ${accessor}[${i}];`);
    const elemOutput = compileChild(doc, ctx, items[i]!, elemVar, buildsValue);
    if (outputVar && elemOutput !== null) {
      if (fixedOutputs) fixedOutputs.push(elemOutput);
      else doc.write(`${outputVar}[${i}] = ${elemOutput};`);
    }
  }
  if (fixedOutputs) {
    doc.write(`const ${outputVar} = [${fixedOutputs.join(", ")}];`);
    return outputVar;
  }

  if (optoutStart < items.length) {
    const tailLabel = newVar(ctx);
    doc.write(`${tailLabel}: {`);
    doc.indented((d) => {
      for (let i = optoutStart; i < items.length; i++) {
        const itemSchema = items[i]!;
        d.write(`if (${i} < ${accessor}.length) {`);
        d.indented((d2) => {
          const elemVar = newVar(ctx);
          d2.write(`const ${elemVar} = ${accessor}[${i}];`);
          const elemOutput = compileChild(d2, ctx, itemSchema, elemVar, buildsValue);
          if (outputVar && elemOutput !== null) d2.write(`${outputVar}[${i}] = ${elemOutput};`);
        });
        d.write(`} else {`);
        d.indented((d2) => {
          // middle rung supplies nothing when absent so truncate the rest of the optional tail
          if (dropsWhenAbsent(itemSchema)) {
            d2.write(`break ${tailLabel};`);
            return;
          }
          const elemVar = newVar(ctx);
          const branchVar = newVar(ctx);
          d2.write(`const ${elemVar} = undefined;`);
          d2.write(`let ${branchVar} = INVALID;`);
          const bails = emitAttempt(d2, ctx, branchVar, (d3) => compileChild(d3, ctx, itemSchema, elemVar, true));
          // a bail-out is not the failure an absent slot truncates on
          if (bails) d2.write(`if (${branchVar} === INVALID) ${ctx.fail}`);
          d2.write(`if (${branchVar} === INVALID) break ${tailLabel};`);
          if (outputVar) d2.write(`${outputVar}[${i}] = ${branchVar};`);
        });
        d.write(`}`);
      }
    });
    doc.write(`}`);
    if (outputVar) {
      // trim only trailing absent optional-out undefined slots so required-out prefaults and later defaults survive
      doc.write(
        `while (${outputVar}.length > ${accessor}.length && ${outputVar}.length > ${optoutStart} && ${outputVar}[${outputVar}.length - 1] === undefined) ${outputVar}.pop();`
      );
    }
  }

  if (rest) {
    const iVar = newVar(ctx);
    const elemVar = newVar(ctx);
    doc.write(`for (let ${iVar} = ${items.length}; ${iVar} < ${accessor}.length; ${iVar}++) {`);
    doc.indented((d) => {
      d.write(`const ${elemVar} = ${accessor}[${iVar}];`);
      const elemOutput = compileChild(d, ctx, rest, elemVar, buildsValue);
      if (outputVar && elemOutput !== null) d.write(`${outputVar}[${iVar}] = ${elemOutput};`);
    });
    doc.write(`}`);
  }

  return outputVar;
}

function getTupleOptStart(items: SomeType[], key: "optin" | "optout"): number {
  for (let i = items.length - 1; i >= 0; i--) {
    // Mirrors the runtime: optin is a three-rung ladder so any rung above `undefined` permits an absent slot; optout stays two-valued.
    const omittable = key === "optin" ? items[i]!._zod.optin !== undefined : items[i]!._zod.optout === "optional";
    if (!omittable) return i + 1;
  }
  return 0;
}

function generateUnionCheck(
  doc: Doc,
  ctx: CompileContext,
  schema: SomeType,
  accessor: string,
  buildsValue = true
): string | null {
  const def = schema._zod.def as unknown as {
    options: SomeType[];
    inclusive?: boolean;
    discriminator?: string;
    unionFallback?: boolean;
  };
  const options = def.options;

  if (def.discriminator) {
    return generateDiscriminatedUnionCheck(
      doc,
      ctx,
      def as { options: SomeType[]; discriminator: string; unionFallback?: boolean },
      accessor,
      buildsValue
    );
  }

  // z.xor requires *exactly one* option to match. Match-counting in the fast path is only sound if every branch is exactly as strict as the runtime — any falsely-rejecting branch silently turns a multi-match rejection into an accept. Force the runtime for this rare combinator.
  if (def.inclusive === false) {
    throw new ZodCompileUnsupportedError("exclusive unions (z.xor)");
  }

  if (options.length === 0) {
    doc.write(ctx.fail);
    return buildsValue ? accessor : null;
  }

  if (options.length === 1) {
    return generateCheck(doc, ctx, options[0]!, accessor, buildsValue);
  }

  // Check if all options are bare literals - use Set optimization. A literal option carrying checks (e.g. .refine) must take the general path or the Set would accept values its checks reject.
  const allLiterals = options.every(
    (opt) => opt._zod.def.type === "literal" && !(opt._zod.def.checks as unknown[] | undefined)?.length
  );
  if (allLiterals) {
    const values = options.flatMap((opt) => (opt._zod.def as unknown as { values: unknown[] }).values);
    emitValueSetCheck(doc, ctx, values, accessor);
    return buildsValue ? accessor : null;
  }

  // General case: try each option in a labeled block until one succeeds without allocating IIFE closures
  const outputVar = newVar(ctx);
  doc.write(`let ${outputVar} = INVALID;`);

  for (let i = 0; i < options.length; i++) {
    const opt = options[i]!;
    const bails = emitAttempt(
      doc,
      ctx,
      outputVar,
      (d) => generateCheck(d, ctx, opt, accessor, buildsValue),
      buildsValue,
      i > 0 ? `if (${outputVar} === INVALID) ` : ""
    );
    // a later option must not answer for one the interpreter may have accepted
    if (bails && i < options.length - 1) doc.write(`if (${outputVar} === INVALID) ${ctx.fail}`);
  }

  doc.write(`if (${outputVar} === INVALID) ${ctx.fail}`);
  return buildsValue ? outputVar : null;
}

function generateDiscriminatedUnionCheck(
  doc: Doc,
  ctx: CompileContext,
  def: { options: SomeType[]; discriminator: string; unionFallback?: boolean },
  accessor: string,
  buildsValue = true
): string | null {
  if (def.unionFallback) {
    throw new ZodCompileUnsupportedError("discriminated union with unionFallback");
  }

  if (def.options.length === 0) {
    doc.write(ctx.fail);
    return buildsValue ? accessor : null;
  }

  const discVar = newVar(ctx);
  const outputVar = buildsValue ? newVar(ctx) : null;
  const dk = util.esc(def.discriminator);
  if (hasOwn.call(Object.prototype, def.discriminator)) {
    const rawVar = newVar(ctx);
    doc.write(`const ${rawVar} = ${accessor}?.[${dk}];`);
    doc.write(
      `const ${discVar} = ${rawVar} === undefined || (${rawVar} === Object.prototype[${dk}] && !Object.prototype.hasOwnProperty.call(${accessor}, ${dk})) ? undefined : ${rawVar};`
    );
  } else {
    doc.write(`const ${discVar} = ${accessor}?.[${dk}];`);
  }
  if (outputVar) doc.write(`let ${outputVar};`);

  const claimed = new Set<util.Primitive>();
  const branches: Array<{ option: SomeType; values: util.Primitive[] }> = [];
  let hasNaN = false;
  for (const option of def.options) {
    const values = option._zod.propValues?.[def.discriminator];
    if (!values || values.size === 0) {
      throw new ZodCompileUnsupportedError("discriminated union option without static discriminator values");
    }

    const vals: util.Primitive[] = [];
    // let the interpreter handle collisions instead of compiling first-match dispatch
    for (const value of values) {
      if (claimed.has(value)) {
        throw new ZodCompileUnsupportedError(`duplicate discriminator value ${String(value)}`);
      }
      claimed.add(value);
      if (typeof value === "number" && Number.isNaN(value)) hasNaN = true;
      vals.push(value);
    }
    branches.push({ option, values: vals });
  }

  if (branches.length >= 4 && !hasNaN) {
    // use switch dispatch for larger unions so V8 lowers literal discriminators to a jump/hash table instead of O(N) else-if
    doc.write(`switch (${discVar}) {`);
    doc.indented((d) => {
      for (const { option, values } of branches) {
        for (const value of values) {
          d.write(`case ${discriminatorLiteral(ctx, value)}:`);
        }
        d.write(`{`);
        d.indented((d2) => {
          const branchOutput = generateCheck(d2, ctx, option, accessor, buildsValue);
          if (outputVar && branchOutput !== null) d2.write(`${outputVar} = ${branchOutput};`);
          d2.write(`break;`);
        });
        d.write(`}`);
      }
      d.write(`default: ${ctx.fail}`);
    });
    doc.write(`}`);
    return outputVar;
  }

  let firstBranch = true;
  for (const { option, values } of branches) {
    const conditions = values.map((value) => literalEquality(ctx, discVar, value));
    const prefix = firstBranch ? "if" : "else if";
    doc.write(`${prefix} (${conditions.join(" || ")}) {`);
    doc.indented((d) => {
      const branchOutput = generateCheck(d, ctx, option, accessor, buildsValue);
      if (outputVar && branchOutput !== null) d.write(`${outputVar} = ${branchOutput};`);
    });
    doc.write(`}`);
    firstBranch = false;
  }

  doc.write(`else { ${ctx.fail} }`);
  return outputVar;
}

function discriminatorLiteral(ctx: CompileContext, value: unknown): string {
  const expr = primitiveExpr(value);
  if (expr !== null) return expr;
  if (typeof value === "symbol") return addConstant(ctx, value);
  throw new ZodCompileUnsupportedError(`literal discriminator value ${String(value)}`);
}

function literalEquality(ctx: CompileContext, accessor: string, value: unknown): string {
  if (typeof value === "number" && Number.isNaN(value)) return `Number.isNaN(${accessor})`;
  return `${accessor} === ${discriminatorLiteral(ctx, value)}`;
}

// flattens intersections of plain strip objects with pairwise-disjoint own keys so codegen avoids intermediate objects and runtime mergeValues
function collectDisjointObjectShape(
  schema: SomeType,
  target: Record<PropertyKey, SomeType>,
  seen: Set<PropertyKey>
): boolean {
  const def = schema._zod.def as {
    type: string;
    checks?: unknown[];
    left?: SomeType;
    right?: SomeType;
    shape?: Record<PropertyKey, SomeType>;
    catchall?: SomeType;
  };
  if (def.checks?.length) return false;
  if (def.type === "intersection") {
    return (
      !!def.left &&
      !!def.right &&
      collectDisjointObjectShape(def.left, target, seen) &&
      collectDisjointObjectShape(def.right, target, seen)
    );
  }
  if (def.type !== "object" || def.catchall) return false;
  const shape = def.shape!;
  for (const key of Object.keys(shape)) {
    if (key === "__proto__" || seen.has(key)) return false;
    seen.add(key);
    target[key] = shape[key]!;
  }
  for (const sym of Object.getOwnPropertySymbols(shape)) {
    if (seen.has(sym)) return false;
    seen.add(sym);
    target[sym] = shape[sym]!;
  }
  return true;
}

function generateIntersectionCheck(
  doc: Doc,
  ctx: CompileContext,
  schema: SomeType,
  accessor: string,
  buildsValue = true
): string | null {
  const def = schema._zod.def as unknown as { left: SomeType; right: SomeType };
  const mergedShape: Record<PropertyKey, SomeType> = Object.create(null);
  const seen = new Set<PropertyKey>();
  if (
    collectDisjointObjectShape(def.left, mergedShape, seen) &&
    collectDisjointObjectShape(def.right, mergedShape, seen)
  ) {
    const prevDefinite = ctx.definite;
    ctx.definite = true;
    const out = generateObjectCheck(
      doc,
      ctx,
      { _zod: { def: { type: "object", shape: mergedShape } } } as unknown as SomeType,
      accessor,
      buildsValue
    );
    // if any field carries user code that could throw on the right after a left failure, bail to runtime inside enclosing unions even when an earlier sibling already cleared ctx.definite
    if (!ctx.definite) ctx.bails = true;
    ctx.definite = prevDefinite && ctx.definite;
    return out;
  }

  // the interpreter drops a key issue only one side raises and throws on an unmergeable merge, so INVALID here can be a bail-out
  ctx.definite = false;
  ctx.bails = true;
  const leftOutput = compileChild(doc, ctx, def.left, accessor);
  const rightOutput = compileChild(doc, ctx, def.right, accessor);

  // Hoist the runtime merge helper so recursive object/array merge semantics stay in one place. If the merge is invalid, return INVALID and let the runtime fallback construct canonical errors.
  const mergeConst = addConstant(ctx, mergeValues);
  const mergedVar = newVar(ctx);
  doc.write(`const ${mergedVar} = ${mergeConst}(${leftOutput}, ${rightOutput});`);
  doc.write(`if (!${mergedVar}.valid) ${ctx.fail}`);
  return `${mergedVar}.data`;
}

function generateRecordCheck(
  doc: Doc,
  ctx: CompileContext,
  schema: SomeType,
  accessor: string,
  buildsValue = true
): string | null {
  const def = schema._zod.def as unknown as { keyType: SomeType; valueType: SomeType };

  // use util.isPlainObject to reject Date, Map, Set, and class instances identically to runtime
  const isPlainObjectConst = addConstant(ctx, util.isPlainObject);
  doc.write(`if (!${isPlainObjectConst}(${accessor})) ${ctx.fail}`);

  const outputVar = buildsValue ? newVar(ctx) : null;
  const kVar = newVar(ctx);

  if (outputVar) doc.write(`const ${outputVar} = {};`);

  // exhaustive record gated on `values && !def.partial` to match runtime
  const recordDef = def as unknown as { mode?: string; partial?: boolean };
  const isLoose = recordDef.mode === "loose";
  const keyValues = recordDef.partial ? undefined : (def.keyType._zod as unknown as { values?: Set<unknown> }).values;
  if (keyValues) {
    const rawKeys: Array<string | number | symbol> = [];
    const inputKeys: Array<string | symbol> = [];
    let keysMatch = true;
    for (const key of keyValues) {
      if (!(typeof key === "string" || typeof key === "number" || typeof key === "symbol")) {
        throw new ZodCompileUnsupportedError(`record key value ${String(key)}`);
      }
      const inputKey = typeof key === "number" ? key.toString() : key;
      if (inputKey === "__proto__") {
        // out["__proto__"] = v would hit the prototype setter on the output
        throw new ZodCompileUnsupportedError('record key "__proto__"');
      }
      rawKeys.push(key);
      inputKeys.push(inputKey);
      if (typeof key === "number") keysMatch = false;
    }

    const hasOwnConst = rawKeys.length > 0 ? addConstant(ctx, hasOwn) : "";
    const needsPresence = requiresPresenceCheck(def.valueType);
    const emitEntry = (d: Doc, rawExpr: string, inKeyExpr: string) => {
      const outKey = generateCheck(d, ctx, def.keyType, rawExpr, true);
      const emitValue = (target: Doc, targetKey: string) => {
        // read property once so a getter cannot return a different unchecked value
        const valueVar = newVar(ctx);
        if (needsPresence) {
          target.write(`if (!${hasOwnConst}.call(${accessor}, ${inKeyExpr})) ${ctx.fail}`);
          target.write(`const ${valueVar} = ${accessor}[${inKeyExpr}];`);
        } else {
          target.write(
            `const ${valueVar} = ${hasOwnConst}.call(${accessor}, ${inKeyExpr}) ? ${accessor}[${inKeyExpr}] : undefined;`
          );
        }
        const valOutput = compileChild(target, ctx, def.valueType, valueVar, buildsValue);
        if (outputVar && valOutput !== null) target.write(`${outputVar}[${targetKey}] = ${valOutput};`);
      };
      if (outKey !== rawExpr) {
        // a transformed key can come out as __proto__, which runtime skips before reading value
        const outKeyVar = newVar(ctx);
        d.write(`const ${outKeyVar} = ${addConstant(ctx, util.toPropertyKey)}(${outKey});`);
        d.write(`if (${outKeyVar} !== "__proto__") {`);
        d.indented((d2) => emitValue(d2, outKeyVar));
        d.write(`}`);
      } else {
        emitValue(d, inKeyExpr);
      }
    };

    if (rawKeys.length > 0 && rawKeys.length <= 16) {
      // unroll small key sets to preserve monomorphic literal property ICs
      for (let i = 0; i < rawKeys.length; i++) {
        const inputKey = inputKeys[i]!;
        const inKeyExpr = typeof inputKey === "string" ? util.esc(inputKey) : addConstant(ctx, inputKey);
        emitEntry(doc, addConstant(ctx, rawKeys[i]), inKeyExpr);
      }
    } else if (rawKeys.length > 16) {
      const rawKeysConst = addConstant(ctx, rawKeys);
      const inputKeysConst = keysMatch ? rawKeysConst : addConstant(ctx, inputKeys);
      const idxVar = newVar(ctx);
      const rawKeyVar = newVar(ctx);
      const inKeyVar = keysMatch ? rawKeyVar : newVar(ctx);
      doc.write(`for (let ${idxVar} = 0; ${idxVar} < ${rawKeysConst}.length; ${idxVar}++) {`);
      doc.indented((d) => {
        d.write(`const ${rawKeyVar} = ${rawKeysConst}[${idxVar}];`);
        if (!keysMatch) d.write(`const ${inKeyVar} = ${inputKeysConst}[${idxVar}];`);
        emitEntry(d, rawKeyVar, inKeyVar);
      });
      doc.write(`}`);
    }

    // strict rejects unrecognized keys; loose passes them through only when building output
    if (!isLoose || outputVar) {
      const hasOwnConst = addConstant(ctx, hasOwn);
      const stringKeys = inputKeys.filter((k): k is string => typeof k === "string");
      doc.write(`for (const ${kVar} in ${accessor}) {`);
      doc.indented((d) => {
        d.write(`if (!${hasOwnConst}.call(${accessor}, ${kVar})) continue;`);
        emitSkipKnownKeys(d, ctx, stringKeys, kVar);
        if (isLoose) {
          d.write(`if (${kVar} !== "__proto__") ${outputVar}[${kVar}] = ${accessor}[${kVar}];`);
        } else {
          d.write(ctx.fail);
        }
      });
      doc.write(`}`);
    }
    return outputVar;
  }

  // bare-string shortcut applies only to plain z.string() with no format, coercion, or checks
  const keyDef = def.keyType._zod.def as { type: string; format?: string; coerce?: boolean; checks?: unknown[] };
  const keyIsBareString =
    keyDef.type === "string" && keyDef.format === undefined && !keyDef.coerce && (keyDef.checks?.length ?? 0) === 0;
  const keyIsStrictString = !isLoose && keyDef.type === "string" && !keyDef.coerce;
  const keyIsStrictNumber = !isLoose && keyDef.type === "number" && !keyDef.coerce;
  const emitStore = (d: Doc, targetKey: string) => {
    // read once so an accessor cannot return an unvalidated second value
    const valueVar = newVar(ctx);
    d.write(`const ${valueVar} = ${accessor}[${kVar}];`);
    const valOutput = compileChild(d, ctx, def.valueType, valueVar, buildsValue);
    if (outputVar && valOutput !== null) d.write(`${outputVar}[${targetKey}] = ${valOutput};`);
  };
  const emitNormalizeKey = (d: Doc, targetVar: string) => {
    d.write(
      `if (typeof ${targetVar} === "object" || typeof ${targetVar} === "function") ${targetVar} = ${addConstant(ctx, util.toPropertyKey)}(${targetVar});`
    );
    // never write an input __proto__, even renamed, nor a key normalized into __proto__
    d.write(`if (${kVar} === "__proto__" || ${targetVar} === "__proto__") continue;`);
  };
  const loosePassThrough = outputVar ? `${outputVar}[${kVar}] = ${accessor}[${kVar}];` : null;
  const emitLooseSkip = (d: Doc, cond: string) => {
    d.write(
      outputVar
        ? `if (${cond}) { if (${kVar} !== "__proto__") ${loosePassThrough} continue; }`
        : `if (${cond}) continue;`
    );
  };

  if (keyIsBareString) {
    // plain z.string() keys: strict rejects own enumerable symbols, loose passes them through unchanged
    emitOwnKeys(
      doc,
      ctx,
      accessor,
      kVar,
      (d) => {
        d.write(`if (${kVar} === "__proto__") continue;`);
        emitStore(d, kVar);
      },
      isLoose ? loosePassThrough : ctx.fail
    );
    return outputVar;
  }

  if (keyIsStrictString || keyIsStrictNumber) {
    // inline strict string/number key checks directly into emitOwnKeys instead of calling a nested compiled keyFn per key
    const numericConst = keyIsStrictNumber ? addConstant(ctx, regexes.number) : "";
    emitOwnKeys(
      doc,
      ctx,
      accessor,
      kVar,
      (d) => {
        let keyIn = kVar;
        if (keyIsStrictNumber) {
          d.write(`if (!${numericConst}.test(${kVar})) ${ctx.fail}`);
          keyIn = newVar(ctx);
          d.write(`const ${keyIn} = Number(${kVar});`);
        }
        const outKey = generateCheck(d, ctx, def.keyType, keyIn);
        let targetKey = outKey;
        if (outKey !== keyIn) {
          targetKey = newVar(ctx);
          d.write(`let ${targetKey} = ${outKey};`);
          emitNormalizeKey(d, targetKey);
        } else if (keyIsStrictString) {
          d.write(`if (${kVar} === "__proto__") continue;`);
        }
        emitStore(d, targetKey);
      },
      ctx.fail
    );
    return outputVar;
  }

  // key compiles in its own context so propagate definite/bails flags to parent
  const keyFn = compileFn(def.keyType);
  if (keyFn.definite === false) ctx.definite = false;
  if (keyFn.bails) ctx.bails = true;
  const keyFast = addConstant(ctx, keyFn);
  const keyIsLooseString = isLoose && keyDef.type === "string" && !keyDef.coerce;
  const keyIsLooseNumber = isLoose && keyDef.type === "number" && !keyDef.coerce;
  const numericConst = !keyIsLooseString && !keyFn.bails ? addConstant(ctx, regexes.number) : "";
  const outKeyVar = newVar(ctx);

  // body runs for string keys (and symbol keys unless string/number shortcut handles symbols directly)
  emitOwnKeys(
    doc,
    ctx,
    accessor,
    kVar,
    (d) => {
      if (keyIsLooseNumber && !keyFn.bails) {
        emitLooseSkip(d, `!${numericConst}.test(${kVar})`);
        d.write(`let ${outKeyVar} = ${keyFast}(Number(${kVar}));`);
      } else {
        d.write(`let ${outKeyVar} = ${keyFast}(${kVar});`);
        // numeric retry and loose pass-through read INVALID as a miss, which a bail-out is not
        if (!keyIsLooseString && !keyFn.bails) {
          // retry numeric strings as numbers to mirror runtime numeric key support
          d.write(
            `if (${outKeyVar} === INVALID && typeof ${kVar} === "string" && ${numericConst}.test(${kVar})) ${outKeyVar} = ${keyFast}(Number(${kVar}));`
          );
        }
      }
      if (isLoose && !keyFn.bails) {
        // loose record keeps non-matching keys unchanged except __proto__
        emitLooseSkip(d, `${outKeyVar} === INVALID`);
      } else {
        d.write(`if (${outKeyVar} === INVALID) ${ctx.fail}`);
      }
      emitNormalizeKey(d, outKeyVar);
      emitStore(d, outKeyVar);
    },
    (keyIsLooseString || keyIsLooseNumber) && !keyFn.bails ? loosePassThrough : undefined
  );

  return outputVar;
}

// walks own enumerable keys in Reflect.ownKeys order via getOwnPropertyNames + getOwnPropertySymbols; pass null onSymbol to skip symbols
function emitOwnKeys(
  doc: Doc,
  ctx: CompileContext,
  accessor: string,
  kVar: string,
  body: (d: Doc) => void,
  onSymbol?: string | null
): void {
  const propIsEnumerableConst = addConstant(ctx, Object.prototype.propertyIsEnumerable);
  const symsVar = onSymbol === null ? null : newVar(ctx);
  const keysVar = newVar(ctx);
  const iVar = newVar(ctx);
  if (symsVar) doc.write(`const ${symsVar} = Object.getOwnPropertySymbols(${accessor});`);
  doc.write(`const ${keysVar} = Object.getOwnPropertyNames(${accessor});`);
  doc.write(`for (let ${iVar} = 0; ${iVar} < ${keysVar}.length; ${iVar}++) {`);
  doc.indented((d) => {
    d.write(`const ${kVar} = ${keysVar}[${iVar}];`);
    d.write(`if (!${propIsEnumerableConst}.call(${accessor}, ${kVar})) continue;`);
    body(d);
  });
  doc.write(`}`);
  if (symsVar) {
    doc.write(`if (${symsVar}.length > 0) {`);
    doc.indented((d) => {
      d.write(`for (let ${iVar} = 0; ${iVar} < ${symsVar}.length; ${iVar}++) {`);
      d.indented((d2) => {
        d2.write(`const ${kVar} = ${symsVar}[${iVar}];`);
        d2.write(`if (!${propIsEnumerableConst}.call(${accessor}, ${kVar})) continue;`);
        if (typeof onSymbol === "string") d2.write(onSymbol);
        else body(d2);
      });
      d.write(`}`);
    });
    doc.write(`}`);
  }
}

function generateMapCheck(
  doc: Doc,
  ctx: CompileContext,
  schema: SomeType,
  accessor: string,
  buildsValue = true
): string | null {
  const def = schema._zod.def as unknown as { keyType: SomeType; valueType: SomeType };

  doc.write(`if (!(${accessor} instanceof Map)) ${ctx.fail}`);
  generateSizeGate(doc, ctx, schema, accessor, "size");

  const outputVar = buildsValue ? newVar(ctx) : null;
  const kVar = newVar(ctx);
  const valVar = newVar(ctx);

  if (outputVar) doc.write(`const ${outputVar} = new Map();`);
  doc.write(`for (const [${kVar}, ${valVar}] of ${accessor}) {`);
  doc.indented((d) => {
    const keyOutput = generateCheck(d, ctx, def.keyType, kVar, buildsValue);
    const valOutput = generateCheck(d, ctx, def.valueType, valVar, buildsValue);
    if (outputVar) d.write(`${outputVar}.set(${keyOutput}, ${valOutput});`);
  });
  doc.write(`}`);

  return outputVar;
}

function generateSetCheck(
  doc: Doc,
  ctx: CompileContext,
  schema: SomeType,
  accessor: string,
  buildsValue = true
): string | null {
  const def = schema._zod.def as unknown as { valueType: SomeType };

  doc.write(`if (!(${accessor} instanceof Set)) ${ctx.fail}`);
  generateSizeGate(doc, ctx, schema, accessor, "size");

  const outputVar = buildsValue ? newVar(ctx) : null;
  const valVar = newVar(ctx);
  const bodyDoc = new Doc();
  const prevDefinite = ctx.definite;
  ctx.definite = true;
  let valOutput: string | null;
  let innerDefinite = false;
  try {
    valOutput = generateCheck(bodyDoc, ctx, def.valueType, valVar, buildsValue);
    innerDefinite = ctx.definite;
  } finally {
    ctx.definite = prevDefinite && innerDefinite;
  }

  if (outputVar && innerDefinite && valOutput === valVar) {
    // pure pass-through elements on a genuine Set can validate first and clone via V8's fast Set constructor
    const fastVar = newVar(ctx);
    const hasOwnConst = addConstant(ctx, hasOwn);
    const setIterConst = addConstant(ctx, Set.prototype[Symbol.iterator]);
    doc.write(
      `const ${fastVar} = Object.getPrototypeOf(${accessor}) === Set.prototype && !${hasOwnConst}.call(${accessor}, Symbol.iterator) && Set.prototype[Symbol.iterator] === ${setIterConst};`
    );
    doc.write(`const ${outputVar} = ${fastVar} ? null : new Set();`);
    doc.write(`for (const ${valVar} of ${accessor}) {`);
    doc.indented((d) => {
      for (const line of bodyDoc.content) d.write(line);
      d.write(`if (!${fastVar}) ${outputVar}.add(${valVar});`);
    });
    doc.write(`}`);
    const resVar = newVar(ctx);
    doc.write(`const ${resVar} = ${fastVar} ? new Set(${accessor}) : ${outputVar};`);
    return resVar;
  }

  if (outputVar) doc.write(`const ${outputVar} = new Set();`);
  doc.write(`for (const ${valVar} of ${accessor}) {`);
  doc.indented((d) => {
    for (const line of bodyDoc.content) d.write(line);
    if (outputVar) d.write(`${outputVar}.add(${valOutput});`);
  });
  doc.write(`}`);

  return outputVar;
}

function generateFileCheck(doc: Doc, ctx: CompileContext, accessor: string): string {
  // match runtime $ZodFile without duck-typing or throwing ReferenceError when global File is absent
  doc.write(`if (typeof File === "undefined" || !(${accessor} instanceof File)) ${ctx.fail}`);
  return accessor;
}

function generateTemplateLiteralCheck(doc: Doc, ctx: CompileContext, schema: SomeType, accessor: string): string {
  doc.write(`if (typeof ${accessor} !== "string") ${ctx.fail}`);

  const matcher = (schema._zod as unknown as { matcher: RegExp }).matcher;
  if (matcher) {
    const matcherConst = addConstant(ctx, matcher);
    doc.write(`if (!${matcherConst}.test(${accessor})) ${ctx.fail}`);
  }
  return accessor;
}

function generateLazyCheck(
  doc: Doc,
  ctx: CompileContext,
  schema: SomeType,
  accessor: string,
  buildsValue = true
): string | null {
  // lazy runs a user getter (non-definite); reuse cached _zod.innerType so getter runs once and inner refusals propagate
  ctx.definite = false;
  return compileChild(doc, ctx, (schema._zod as unknown as { innerType: SomeType }).innerType, accessor, buildsValue);
}

function generatePipeCheck(doc: Doc, ctx: CompileContext, schema: SomeType, accessor: string): string {
  const def = schema._zod.def as unknown as {
    in: SomeType;
    out: SomeType;
    transform?: (value: unknown, payload: unknown) => unknown;
  };

  // Validate input type first
  const inputOutput = generateCheck(doc, ctx, def.in, accessor);

  if (def.transform) {
    // apply transform with spoofed payload and throw $ZodAsyncError if a plain function returns a promise
    if (isAsyncFunction(def.transform)) {
      throw new ZodCompileAsyncError("z.compile: async transforms in pipes are not supported");
    }
    const transformFn = def.transform;
    const helperFn = (value: unknown): unknown => {
      // `addIssue` has to be here: a transform reporting through it is reporting, not failing. Without it the call threw a TypeError that the old catch swallowed into a fallback, so every ctx.addIssue transform quietly lost its fast path and the real error was never visible.
      const fakePayload = { value, issues: [] as unknown[], addIssue: pushIssue };
      // A throw is deliberately not caught. The interpreter lets one propagate out of the whole parse; swallowing it into INVALID turned a thrown error into a merely-rejected union branch, so a later branch answered instead.
      const result = transformFn(value, fakePayload as any);
      if (result instanceof Promise) core.throwAsync(result);
      return fakePayload.issues.length === 0 ? result : INVALID;
    };
    const helperConst = addUserConstant(ctx, helperFn);
    const transformedVar = newVar(ctx);
    doc.write(`const ${transformedVar} = ${helperConst}(${inputOutput});`);
    doc.write(`if (${transformedVar} === INVALID) ${ctx.fail}`);
    return generateCheck(doc, ctx, def.out, transformedVar);
  } else {
    // No transform - validate output type on same value
    return generateCheck(doc, ctx, def.out, inputOutput);
  }
}

function isAsyncFunction(fn: unknown): boolean {
  return (
    typeof fn === "function" &&
    (fn.constructor.name === "AsyncFunction" ||
      (fn as { [Symbol.toStringTag]?: string })[Symbol.toStringTag] === "AsyncFunction")
  );
}

function generateCustomCheck(doc: Doc, ctx: CompileContext, schema: SomeType, accessor: string): string {
  const def = schema._zod.def as unknown as { fn?: (value: unknown) => boolean };

  if (def.fn) {
    // Check for async function
    if (isAsyncFunction(def.fn)) {
      throw new ZodCompileAsyncError("z.compile: async custom predicates are not supported");
    }
    // Custom schema with a predicate function (e.g. z.instanceof). `isAsyncFunction` above is syntactic, so a plain function returning a promise reaches here, and a promise is truthy — it would read as a pass where the interpreter throws.
    const fnConst = addUserConstant(ctx, def.fn);
    const throwAsyncConst = addConstant(ctx, core.throwAsync);
    const resVar = newVar(ctx);
    doc.write(`const ${resVar} = ${fnConst}(${accessor});`);
    doc.write(`if (${resVar} instanceof Promise) ${throwAsyncConst}(${resVar});`);
    doc.write(`if (!${resVar}) ${ctx.fail}`);
  } else {
    throw new ZodCompileUnsupportedError("custom schema without a predicate function");
  }
  return accessor;
}

// runtime helper for compiled catch, throwing $ZodAsyncError on sync async results
function runtimeCatch(innerSchema: SomeType, catchValue: () => unknown, value: unknown): unknown {
  const result = (innerSchema._zod.run as (p: ParsePayload, c: ParseContextInternal) => any)({ value, issues: [] }, {
    async: false,
    [FALLBACK_FLAG]: true,
  } as ParseContextInternal);
  if (result instanceof Promise) core.throwAsync(result);
  const r = result as { value: unknown; issues: any[] };
  if (r.issues.length === 0) return r.value;
  // Only reached for a catch value that ignores the parse context — codegen refuses the rest — so there are no issues to finalize and nothing here needs the caller's error map.
  return catchValue();
}

function generateCatchCheck(doc: Doc, ctx: CompileContext, schema: SomeType, accessor: string): string {
  const def = schema._zod.def as unknown as {
    innerType: SomeType;
    catchValue: (ctx: any) => unknown;
  };

  // An untagged catchValue is a user callback, and one reading `ctx.error` needs the caller's per-parse error map. Catch *succeeds*, so a wrong message there is unobservable — refuse at codegen, and not islandable either, since `runtimeRun` has no context to hand it.
  if (
    !hasOwn.call(def.catchValue, util.CONSTANT_CATCH) ||
    !(def.catchValue as { [util.CONSTANT_CATCH]?: boolean })[util.CONSTANT_CATCH]
  ) {
    throw new ZodCompileUnsupportedError("catch with a callback (only a constant catch value compiles)", false);
  }

  const outputVar = newVar(ctx);
  doc.write(`let ${outputVar} = INVALID;`);
  // runtimeCatch re-runs a rejected inner on the interpreter, so a bail-out never escapes it
  const outerBails = ctx.bails;
  const prevDefinite = ctx.definite;
  ctx.definite = true;
  const innerBails = emitAttempt(doc, ctx, outputVar, (d) => compileChild(d, ctx, def.innerType, accessor));
  const innerDefinite = ctx.definite;
  ctx.definite = prevDefinite && innerDefinite;
  ctx.bails = outerBails;

  const catchConst = addUserConstant(ctx, def.catchValue);
  if (innerDefinite && !innerBails) {
    // inner is definite and non-bailing, so INVALID proves runtime rejection without re-running the interpreter
    doc.write(`if (${outputVar} === INVALID) ${outputVar} = ${catchConst}();`);
  } else {
    const innerConst = addConstant(ctx, def.innerType);
    const catchHelperConst = addConstant(ctx, runtimeCatch);
    doc.write(`if (${outputVar} === INVALID) {`);
    doc.indented((d) => {
      d.write(`${outputVar} = ${catchHelperConst}(${innerConst}, ${catchConst}, ${accessor});`);
      d.write(`if (${outputVar} === INVALID) ${ctx.fail}`);
    });
    doc.write(`}`);
  }
  return outputVar;
}

function generateTransformCheck(doc: Doc, ctx: CompileContext, schema: SomeType, accessor: string): string {
  const def = schema._zod.def as unknown as {
    transform: (value: unknown, payload: unknown) => unknown;
  };

  if (def.transform) {
    // Check for async transform
    if (isAsyncFunction(def.transform)) {
      throw new ZodCompileAsyncError("z.compile: async transforms are not supported");
    }

    // Create a helper that runs the transform and returns the result or INVALID on error
    const transformFn = def.transform;
    const helperFn = (value: unknown): unknown => {
      const fakePayload = { value, issues: [] as unknown[], addIssue: pushIssue };
      // As in the pipe helper: a throw propagates, because the interpreter lets it out of the whole parse rather than treating it as a failed branch.
      const result = transformFn(value, fakePayload);
      if (result instanceof Promise) core.throwAsync(result);
      return fakePayload.issues.length === 0 ? result : INVALID;
    };
    const helperConst = addUserConstant(ctx, helperFn);
    const outputVar = newVar(ctx);
    doc.write(`const ${outputVar} = ${helperConst}(${accessor});`);
    doc.write(`if (${outputVar} === INVALID) ${ctx.fail}`);
    return outputVar;
  }

  return accessor;
}
