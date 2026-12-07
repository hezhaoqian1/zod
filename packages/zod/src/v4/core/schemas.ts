import * as checks from "./checks.js";
import type { $ZodNumberFormats } from "./checks.js";
import type { $ZodBigIntFormats } from "./checks.js";
import * as core from "./core.js";
import { Doc } from "./doc.js";
import type * as errors from "./errors.js";
import type * as JSONSchema from "./json-schema.js";
import { parse, parseAsync } from "./parse.js";
import * as regexes from "./regexes.js";
import type { StandardSchemaV1 } from "./standard-schema.js";
import { makeTemplateMatcher } from "./template-nfa.js";
import type { ProcessParams, Processor, ToJSONSchemaContext } from "./to-json-schema.js";
import * as util from "./util.js";
import type { version } from "./versions.js";

/////////////////////////////   PARSE   //////////////////////////////

export interface ParseContext<T extends errors.$ZodIssueBase = never> {
  /** Customize error messages. */
  readonly error?: errors.$ZodErrorMap<T>;
  /** Include the `input` field in issue objects. Default `false`. */
  readonly reportInput?: boolean;
  /** Skip eval-based fast path. Default `false`. */
  readonly jitless?: boolean;
  /** Abort validation after the first error. Default `false`. */
  // readonly abortEarly?: boolean;
}

/** @internal */
export interface ParseContextInternal<T extends errors.$ZodIssueBase = never> extends ParseContext<T> {
  readonly async?: boolean | undefined;
  readonly direction?: "forward" | "backward";
  readonly skipChecks?: boolean;
  /** Set only by `validate`/`validateAsync`. A container may stop before its next child, never inside one, so a map entry and a tuple's fixed items parse whole. */
  readonly abortEarly?: boolean;
}

/** Gives a container cycle support: `attach` wraps its parse, and `alloc` registers the object it builds into before any child is parsed so a reference back to the same input resolves to it. */
export interface $ZodMemoizer {
  attach(inst: $ZodType): void;
  guard(inst: $ZodType): void;
  alloc<T extends object>(inst: $ZodType, payload: ParsePayload, empty: T, ctx: ParseContextInternal): T;
}

export interface ParsePayload<out T = unknown> {
  value: T;
  issues: errors.$ZodRawIssue[];
  /** A way to mark a whole payload as aborted. Used in codecs/pipes. */
  aborted?: boolean;
  /** @internal Set when the value came from a repeat visit to a node still being
   * parsed. Its checks run on the node itself, against the finished value. */
  memo?: boolean | undefined;
}

export type CheckFn<in T> = (input: ParsePayload<T>) => util.MaybeAsync<void>;

/////////////////////////////   SCHEMAS   //////////////////////////////

export interface $ZodTypeDef {
  type:
    | "string"
    | "number"
    | "int"
    | "boolean"
    | "bigint"
    | "symbol"
    | "null"
    | "undefined"
    | "void" // merge with undefined?
    | "never"
    | "any"
    | "unknown"
    | "date"
    | "object"
    | "record"
    | "file"
    | "array"
    | "tuple"
    | "union"
    | "intersection"
    | "map"
    | "set"
    | "enum"
    | "literal"
    | "nullable"
    | "optional"
    | "nonoptional"
    | "success"
    | "transform"
    | "default"
    | "prefault"
    | "catch"
    | "nan"
    | "pipe"
    | "readonly"
    | "template_literal"
    | "promise"
    | "lazy"
    | "function"
    | "custom";
  error?: errors.$ZodErrorMap<never> | undefined;
  checks?: checks.$ZodCheck<never>[];
}

export interface _$ZodTypeInternals {
  /** The `@zod/core` version of this schema */
  version: typeof version;

  /** Schema definition. */
  def: $ZodTypeDef;
  // types: Types;

  /** @internal Randomly generated ID for this schema. */
  // id: string;

  /** @internal List of deferred initializers. */
  deferred: util.AnyFunc[] | undefined;

  /** @internal Parses input and runs all checks (refinements). */
  run(payload: ParsePayload<any>, ctx: ParseContextInternal): util.MaybeAsync<ParsePayload>;

  /** @internal Parses input, doesn't run checks. */
  parse(payload: ParsePayload<any>, ctx: ParseContextInternal): util.MaybeAsync<ParsePayload>;

  /** @internal  Stores identifiers for the set of traits implemented by this schema. */
  traits: Set<string>;

  /** @internal Indicates that a schema output type should be considered optional inside objects.
   * @default Required
   */

  /** @internal Three rungs, each strictly stronger than the last:
   *   undefined    — required; the container may not omit this slot
   *   "optional"   — the container may omit it; nothing is supplied in its place
   *   "defaulted"  — the container may omit it AND this schema substitutes a value
   * Consumers asking "may the slot be absent?" test `!== undefined`.
   * $ZodOptional asks the stronger question and tests `=== "defaulted"`. */
  optin?: "optional" | "defaulted" | undefined;
  /** @internal */
  optout?: "optional" | undefined;

  /** @internal The set of literal values that will pass validation. Must be an exhaustive set. Used to determine optionality in z.record().
   *
   * Defined on: enum, const, literal, null, undefined
   * Passthrough: optional, nullable, branded, default, catch, pipe
   * Todo: unions?
   */
  values?: util.PrimitiveSet | undefined;

  /** Default value bubbled up from  */
  // default?: unknown | undefined;

  /** @internal A set of literal discriminators used for the fast path in discriminated unions. */
  propValues?: util.PropValues | undefined;

  /** @internal This flag indicates that a schema validation can be represented with a regular expression. Used to determine allowable schemas in z.templateLiteral(). */
  pattern: RegExp | undefined;

  /** @internal The constructor function of this schema. */
  constr: new (
    def: any
  ) => $ZodType;

  /** @internal A catchall object for bag metadata related to this schema. Commonly modified by checks using `onattach`. */
  bag: Record<string, unknown>;

  /** @internal The set of issues this schema might throw during type checking. */
  isst: errors.$ZodIssueBase;

  /** @internal Subject to change, not a public API. */
  processJSONSchema?:
    | ((ctx: ToJSONSchemaContext, json: JSONSchema.BaseSchema, params: ProcessParams) => void)
    | undefined;
  /** @internal Shared prototype hook taking the schema as first argument. */
  _processJSONSchema?: Processor<any> | undefined;

  /** An optional method used to override `toJSONSchema` logic. */
  toJSONSchema?: () => unknown;

  /** @internal The parent of this schema. Only set during certain clone operations. */
  parent?: $ZodType | undefined;
}
/** @internal */
export interface $ZodTypeInternals<out O = unknown, out I = unknown> extends _$ZodTypeInternals {
  /** @internal The inferred output type */
  output: O; //extends { $out: infer O } ? O : Out;
  /** @internal The inferred input type */
  input: I; //extends { $in: infer I } ? I : In;
}

export type $ZodStandardSchema<T> = StandardSchemaV1.Props<core.input<T>, core.output<T>>;

export type SomeType = { _zod: _$ZodTypeInternals };

export interface $ZodType<
  O = unknown,
  I = unknown,
  Internals extends $ZodTypeInternals<O, I> = $ZodTypeInternals<O, I>,
> {
  _zod: Internals;
  "~standard": $ZodStandardSchema<this>;
}
export interface _$ZodType<T extends $ZodTypeInternals = $ZodTypeInternals>
  extends $ZodType<T["output"], T["input"], T> {}

function runChecks(
  inst: $ZodType,
  checks: checks.$ZodCheck<never>[],
  payload: ParsePayload,
  ctx?: ParseContextInternal | undefined,
  start = 0,
  isAborted = payload.issues.length > 0 && util.aborted(payload)
): util.MaybeAsync<ParsePayload> {
  if (payload.memo) return payload;

  for (let i = start; i < checks.length; i++) {
    const ch = checks[i]!._zod;
    isAborted = isAborted || payload.aborted === true;
    if (ch.def.when) {
      if ((isAborted && util.aborted(payload, 0, true)) || !ch.def.when(payload)) continue;
    } else if (isAborted) {
      continue;
    }
    const currLen = payload.issues.length;
    const runCheck = (ch as any)._run;
    const _ = runCheck ? runCheck(payload, ctx) : ch.check(payload as any);

    if (_ instanceof Promise) {
      if (ctx?.async === false) core.throwAsync(_);
      // continue remaining checks after this promise settles so abort, when(), mutations, and issue order stay sequential
      return _.then(() => {
        if (payload.issues.length !== currLen) {
          util.attachSchema(payload.issues, currLen, inst);
          if (!isAborted) isAborted = util.aborted(payload, currLen);
        }
        return runChecks(inst, checks, payload, ctx, i + 1, isAborted);
      });
    }
    if (payload.issues.length !== currLen) {
      util.attachSchema(payload.issues, currLen, inst);
      if (!isAborted) isAborted = util.aborted(payload, currLen);
    }
  }

  return payload;
}

function handleCanaryResult(
  inst: $ZodType,
  checks: checks.$ZodCheck<never>[],
  canary: ParsePayload,
  payload: ParsePayload,
  ctx: ParseContextInternal
) {
  // abort if the canary is aborted
  if (util.aborted(canary)) return canary;

  // run checks first, then
  const checkResult = runChecks(inst, checks, payload, ctx);
  if (checkResult instanceof Promise) {
    return checkResult.then((checkResult) =>
      util.aborted(checkResult) ? checkResult : inst._zod.parse(checkResult, ctx)
    );
  }
  return util.aborted(checkResult) ? checkResult : inst._zod.parse(checkResult, ctx);
}

// module-private registries for unmodified check lists and direct fastpass promotions (unforgeable outside core)
const stdChecks = /*@__PURE__*/ new WeakMap<object, checks.$ZodCheck<never>[]>();
const promotedParse = /*@__PURE__*/ new WeakMap<object, unknown>();

export const $ZodType: core.$constructor<$ZodType> = /*@__PURE__*/ core.$constructor<$ZodType>(
  "$ZodType",
  (inst, def) => {
    const zod = inst._zod;
    zod.def = def;
    if (!("bag" in zod)) (zod as { bag: Record<string, unknown> }).bag = {};

    const defChecks = def.checks;
    // if inst is itself a checks.$ZodCheck, run it as a check
    const checks: checks.$ZodCheck<never>[] | undefined = zod.traits.has("$ZodCheck")
      ? [inst as any, ...(defChecks ?? [])]
      : defChecks?.length
        ? [...defChecks]
        : undefined;

    if (checks) {
      for (const ch of checks) {
        for (const fn of ch._zod.onattach) {
          fn(inst);
        }
      }

      zod.run = (payload, ctx) => {
        if (ctx.skipChecks) return zod.parse(payload, ctx);
        if (ctx.direction === "backward") {
          // run canary initial pass (no checks)
          const canary = zod.parse({ value: payload.value, issues: [] }, { ...ctx, skipChecks: true });
          if (canary instanceof Promise) {
            if (ctx.async === false) core.throwAsync(canary);
            return canary.then((canary) => handleCanaryResult(inst, checks, canary, payload, ctx));
          }
          return handleCanaryResult(inst, checks, canary, payload, ctx);
        }
        // forward
        const result = zod.parse(payload, ctx);
        if (result instanceof Promise) {
          if (ctx.async === false) core.throwAsync(result);
          return result.then((result) => runChecks(inst, checks, result, ctx));
        }
        return runChecks(inst, checks, result, ctx);
      };
    }
  },
  {
    // Wrappers extend this by installing a richer factory over it; reading it eagerly would defeat the laziness.
    get "~standard"(): StandardSchemaV1.Props<any, any> {
      return util.hide(this, "~standard", standardProps(this));
    },
    set "~standard"(value: StandardSchemaV1.Props<any, any>) {
      util.own(this, "~standard", value);
    },
  }
);

/** The Standard Schema surface for `inst`. Shared so wrappers can extend it without forcing it. */
// a Standard Schema result only reports issues, so a failure finalizes them straight off the raw payload: no ZodError, and no lazy result to read through
const toStandardResult = (r: ParsePayload, ctx: ParseContextInternal) =>
  r.issues.length ? { issues: util.finalizeIssues(r.issues, ctx) } : { value: r.value };

export function standardProps(inst: $ZodType): StandardSchemaV1.Props<any, any> {
  return {
    validate: (value: unknown, options?: StandardSchemaV1.Options) => {
      try {
        const o = options?.libraryOptions;
        // only forward public ParseContext fields so untyped libraryOptions cannot smuggle internal flags; omit async so sync fast paths run and async schemas execute once
        const ctx: ParseContextInternal = o
          ? { error: o.error as any, reportInput: o.reportInput as any, jitless: o.jitless as any }
          : {};
        const r = inst._zod.run({ value, issues: [] }, ctx);
        return r instanceof Promise ? r.then((r) => toStandardResult(r, ctx)) : toStandardResult(r, ctx);
      } catch (err) {
        return Promise.reject(err);
      }
    },
    vendor: "zod",
    version: 1 as const,
  };
}

export { clone } from "./util.js";

//////////////////////////////////////////
//////////////////////////////////////////
//////////                      //////////
//////////      $ZodString      //////////
//////////                      //////////
//////////////////////////////////////////
//////////////////////////////////////////
export interface $ZodStringDef extends $ZodTypeDef {
  type: "string";
  coerce?: boolean;
  checks?: checks.$ZodCheck<string>[];
}

export interface $ZodStringInternals<Input> extends $ZodTypeInternals<string, Input> {
  def: $ZodStringDef;
  /** @deprecated Internal API, use with caution (not deprecated) */
  pattern: RegExp;

  /** @deprecated Internal API, use with caution (not deprecated) */
  isst: errors.$ZodIssueInvalidType;
  bag: util.LoosePartial<{
    minimum: number;
    maximum: number;
    patterns: Set<RegExp>;
    format: string;
    contentEncoding: string;
    /** the pattern admits strings its `format` keyword forbids, so `toJSONSchema` must not emit it */
    laxFormat: boolean;
  }>;
}

export interface $ZodString<Input = unknown> extends _$ZodType<$ZodStringInternals<Input>> {
  // _zod: $ZodStringInternals<Input>;
}

export const $ZodString: core.$constructor<$ZodString> = /*@__PURE__*/ core.$constructor("$ZodString", (inst, def) => {
  $ZodType.init(inst, def);
  // a format's own pattern, else unbounded; a template literal derives the check-aware form itself
  inst._zod.pattern = (def as $ZodStringFormatDef).pattern ?? regexes.anyString;
  inst._zod.parse = (payload, _) => {
    if (def.coerce)
      try {
        payload.value = String(payload.value);
      } catch (_) {}

    if (typeof payload.value === "string") return payload;

    payload.issues.push({
      expected: "string",
      code: "invalid_type",

      input: payload.value,
      inst,
    });
    return payload;
  };
});

//////////////////////////////   ZodStringFormat   //////////////////////////////

export interface $ZodStringFormatDef<Format extends string = string>
  extends $ZodStringDef,
    checks.$ZodCheckStringFormatDef<Format> {}

export interface $ZodStringFormatInternals<Format extends string = string>
  extends $ZodStringInternals<string>,
    checks.$ZodCheckStringFormatInternals {
  def: $ZodStringFormatDef<Format>;
}
export interface $ZodStringFormat<Format extends string = string> extends $ZodType {
  _zod: $ZodStringFormatInternals<Format>;
}

function failFormatType(
  inst: $ZodType,
  zod: _$ZodTypeInternals & { check: (payload: ParsePayload<any>) => util.MaybeAsync<void> },
  def: checks.$ZodCheckDef,
  payload: ParsePayload<any>,
  ctx: ParseContextInternal
): util.MaybeAsync<ParsePayload> {
  if (ctx.skipChecks) return zod.parse(payload, ctx);
  if (ctx.direction === "backward") {
    const canary = zod.parse({ value: payload.value, issues: [] }, { ...ctx, skipChecks: true });
    if (canary instanceof Promise) {
      if (ctx.async === false) core.throwAsync(canary);
      return canary.then((c) => (util.aborted(c) ? c : runFormatCheck(inst, zod, def, payload, ctx)));
    }
    return util.aborted(canary) ? canary : runFormatCheck(inst, zod, def, payload, ctx);
  }
  const res = zod.parse(payload, ctx);
  if (res instanceof Promise) {
    if (ctx.async === false) core.throwAsync(res);
    return res.then((r) => (def.when || !util.aborted(r) ? runFormatCheck(inst, zod, def, r, ctx) : r));
  }
  return def.when || !util.aborted(res) ? runFormatCheck(inst, zod, def, res, ctx) : res;
}

function finishFormatCheck(
  inst: $ZodType,
  zod: _$ZodTypeInternals,
  payload: ParsePayload<any>,
  ctx: ParseContextInternal,
  currLen: number
): util.MaybeAsync<ParsePayload> {
  if (payload.issues.length !== currLen) util.attachSchema(payload.issues, currLen, inst);
  return ctx.direction === "backward" && !util.aborted(payload) ? zod.parse(payload, ctx) : payload;
}

function runFormatCheck(
  inst: $ZodType,
  zod: _$ZodTypeInternals & { check: (payload: ParsePayload<any>) => util.MaybeAsync<void> },
  def: checks.$ZodCheckDef,
  payload: ParsePayload<any>,
  ctx: ParseContextInternal
): util.MaybeAsync<ParsePayload> {
  if (ctx.skipChecks || payload.memo) return payload;
  const issues = payload.issues;
  const when = def.when;
  const isAborted = payload.aborted === true || (issues.length > 0 && util.aborted(payload));
  if (when ? (isAborted && util.aborted(payload, 0, true)) || !when(payload) : isAborted) {
    return ctx.direction === "backward" && !util.aborted(payload) ? zod.parse(payload, ctx) : payload;
  }
  const currLen = issues.length;
  const r = zod.check(payload);
  if (r !== undefined && r instanceof Promise) {
    if (ctx.async === false) core.throwAsync(r);
    return r.then(() => finishFormatCheck(inst, zod, payload, ctx, currLen));
  }
  if (issues.length === currLen && ctx.direction !== "backward") return payload;
  return finishFormatCheck(inst, zod, payload, ctx, currLen);
}

export const $ZodStringFormat: core.$constructor<$ZodStringFormat> = /*@__PURE__*/ core.$constructor(
  "$ZodStringFormat",
  (inst, def): void => {
    // check initialization must come first
    checks.$ZodCheckStringFormat.init(inst, def);
    $ZodString.init(inst, def);
    if (!def.checks?.length) {
      const zod = inst._zod;
      zod.run = (payload, ctx) =>
        typeof payload.value === "string"
          ? runFormatCheck(inst, zod, def, payload, ctx)
          : failFormatType(inst, zod, def, payload, ctx);
    }
  }
);

//////////////////////////////   ZodGUID   //////////////////////////////
export interface $ZodGUIDDef extends $ZodStringFormatDef<"guid"> {}
export interface $ZodGUIDInternals extends $ZodStringFormatInternals<"guid"> {}

export interface $ZodGUID extends $ZodType {
  _zod: $ZodGUIDInternals;
}

export const $ZodGUID: core.$constructor<$ZodGUID> = /*@__PURE__*/ core.$constructor("$ZodGUID", (inst, def): void => {
  def.pattern ??= regexes.guid;
  $ZodStringFormat.init(inst, def);
});

//////////////////////////////   ZodUUID   //////////////////////////////

export interface $ZodUUIDDef extends $ZodStringFormatDef<"uuid"> {
  version?: "v1" | "v2" | "v3" | "v4" | "v5" | "v6" | "v7" | "v8";
}

export interface $ZodUUIDInternals extends $ZodStringFormatInternals<"uuid"> {
  def: $ZodUUIDDef;
}

export interface $ZodUUID extends $ZodType {
  _zod: $ZodUUIDInternals;
}

export const $ZodUUID: core.$constructor<$ZodUUID> = /*@__PURE__*/ core.$constructor("$ZodUUID", (inst, def): void => {
  if (def.version) {
    const versionMap: Record<string, number> = {
      v1: 1,
      v2: 2,
      v3: 3,
      v4: 4,
      v5: 5,
      v6: 6,
      v7: 7,
      v8: 8,
    };
    const v = versionMap[def.version];
    if (v === undefined) throw new Error(`Invalid UUID version: "${def.version}"`);
    def.pattern ??= regexes.uuid(v);
  } else def.pattern ??= regexes.uuid();
  $ZodStringFormat.init(inst, def);
});

//////////////////////////////   ZodEmail   //////////////////////////////

export interface $ZodEmailDef extends $ZodStringFormatDef<"email"> {}
export interface $ZodEmailInternals extends $ZodStringFormatInternals<"email"> {}
export interface $ZodEmail extends $ZodType {
  _zod: $ZodEmailInternals;
}

export const $ZodEmail: core.$constructor<$ZodEmail> = /*@__PURE__*/ core.$constructor(
  "$ZodEmail",
  (inst, def): void => {
    def.pattern ??= regexes.email;
    $ZodStringFormat.init(inst, def);
  }
);

//////////////////////////////   ZodURL   //////////////////////////////

export interface $ZodURLDef extends $ZodStringFormatDef<"url"> {
  hostname?: RegExp | undefined;
  protocol?: RegExp | undefined;
  normalize?: boolean | undefined;
}
export interface $ZodURLInternals extends $ZodStringFormatInternals<"url"> {
  def: $ZodURLDef;
}

export interface $ZodURL extends $ZodType {
  _zod: $ZodURLInternals;
}

/** The `://` guard rejected the input before the URL constructor saw it. */
export const URL_BAD_FORMAT = 1;
/** The URL parser rejected the input. */
export const URL_UNPARSEABLE = 2;

export function canParseURL(input: string): boolean {
  try {
    if (typeof URL !== "undefined" && typeof URL.canParse === "function") return URL.canParse(input);
    new URL(input);
    return true;
  } catch {
    return false;
  }
}

export function validateURL(
  trimmed: string,
  def: Pick<$ZodURLDef, "protocol" | "hostname" | "normalize">
): URL | true | typeof URL_BAD_FORMAT | typeof URL_UNPARSEABLE {
  if (!("normalize" in def) && !("hostname" in def) && !("protocol" in def)) {
    return canParseURL(trimmed) || URL_UNPARSEABLE;
  }
  return parseURLObject(trimmed, def);
}

const httpAuthority = /^https?:\/\//i;

/** Parses a URL while preserving the non-normalizing HTTP guard. */
export function parseURLObject(
  trimmed: string,
  def: Pick<$ZodURLDef, "protocol" | "normalize">
): URL | typeof URL_BAD_FORMAT | typeof URL_UNPARSEABLE {
  const guardProtocol = !def.normalize ? def.protocol : undefined;
  const isHttpProtocol =
    guardProtocol !== undefined &&
    (guardProtocol === regexes.httpProtocol || guardProtocol.source === regexes.httpProtocol.source);
  // require :// for http/https URLs when normalize is off so "http:example.com" or "https:/path" are rejected
  if (isHttpProtocol && !httpAuthority.test(trimmed)) {
    return URL_BAD_FORMAT;
  }

  let url: URL | null;
  try {
    if (typeof URL !== "undefined") {
      const URLStatic = URL as typeof URL & { parse?: (input: string) => URL | null };
      url = typeof URLStatic.parse === "function" ? URLStatic.parse(trimmed) : new URL(trimmed);
    } else {
      // @ts-ignore
      url = new URL(trimmed);
    }
  } catch {
    return URL_UNPARSEABLE;
  }
  if (!url) return URL_UNPARSEABLE;
  if (
    guardProtocol &&
    !isHttpProtocol &&
    (url.protocol === "http:" || url.protocol === "https:") &&
    !httpAuthority.test(trimmed) &&
    urlProtocolOk(url, guardProtocol)
  ) {
    return URL_BAD_FORMAT;
  }
  return url;
}

const asciiTabOrNewline = /[\t\n\r]/g;

/** The URL parser deletes every ASCII tab, LF and CR from its input before it parses, so `new URL("https://exa\nmple.com")` reports on `example.com`. Applying the same deletion to the returned value closes the half of that divergence which can move the host; the parser's other rewrite, stripping C0 controls at the edges, cannot. */
export function stripTabAndNewline(value: string): string {
  return value.indexOf("\n") === -1 && value.indexOf("\r") === -1 && value.indexOf("\t") === -1
    ? value
    : value.replace(asciiTabOrNewline, "");
}

export function urlHostnameOk(url: URL, hostname: RegExp): boolean {
  if (hostname.global || hostname.sticky) hostname.lastIndex = 0;
  return hostname.test(url.hostname);
}

export function urlProtocolOk(url: URL, protocol: RegExp): boolean {
  if (protocol.global || protocol.sticky) protocol.lastIndex = 0;
  return protocol.test(url.protocol.endsWith(":") ? url.protocol.slice(0, -1) : url.protocol);
}

export const $ZodURL: core.$constructor<$ZodURL> = /*@__PURE__*/ core.$constructor("$ZodURL", (inst, def) => {
  $ZodStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    try {
      // Trim whitespace from input
      const trimmed = payload.value.trim();
      const url = validateURL(trimmed, def);

      if (url === URL_BAD_FORMAT) {
        payload.issues.push({
          code: "invalid_format",
          format: "url",
          note: "Invalid URL format",
          input: payload.value,
          inst,
          continue: !def.abort,
        });
        return;
      }

      if (url === URL_UNPARSEABLE) {
        payload.issues.push({
          code: "invalid_format",
          format: "url",
          input: payload.value,
          inst,
          continue: !def.abort,
        });
        return;
      }

      if (url === true) {
        payload.value = stripTabAndNewline(trimmed);
        return;
      }

      if (def.hostname && !urlHostnameOk(url, def.hostname)) {
        payload.issues.push({
          code: "invalid_format",
          format: "url",
          note: "Invalid hostname",
          pattern: def.hostname.source,
          input: payload.value,
          inst,
          continue: !def.abort,
        });
      }

      if (def.protocol && !urlProtocolOk(url, def.protocol)) {
        payload.issues.push({
          code: "invalid_format",
          format: "url",
          note: "Invalid protocol",
          pattern: def.protocol.source,
          input: payload.value,
          inst,
          continue: !def.abort,
        });
      }

      // Set the output value based on normalize flag
      payload.value = def.normalize ? url.href : stripTabAndNewline(trimmed);

      return;
    } catch (_) {
      payload.issues.push({
        code: "invalid_format",
        format: "url",
        input: payload.value,
        inst,
        continue: !def.abort,
      });
    }
  };
});

//////////////////////////////   ZodEmoji   //////////////////////////////

// split lookahead into two linear regexes to avoid Safari/JSC O(n^2) freeze (#6711)
const emojiChars = /^[\p{Extended_Pictographic}\p{Emoji_Component}]+$/u;
const emojiAnchor = /[\p{Extended_Pictographic}\p{Regional_Indicator}]|\u20E3/u;
export function isValidEmoji(data: string): boolean {
  return emojiChars.test(data) && emojiAnchor.test(data);
}

let defaultEmojiSource: string | undefined;
/** @internal */
export function isDefaultEmojiPattern(pattern: RegExp | undefined): boolean {
  if (!pattern) return false;
  if (!defaultEmojiSource) defaultEmojiSource = regexes.emoji().source;
  return pattern.flags === "u" && pattern.source === defaultEmojiSource;
}

export interface $ZodEmojiDef extends $ZodStringFormatDef<"emoji"> {}
export interface $ZodEmojiInternals extends $ZodStringFormatInternals<"emoji"> {}

export interface $ZodEmoji extends $ZodType {
  _zod: $ZodEmojiInternals;
}

export const $ZodEmoji: core.$constructor<$ZodEmoji> = /*@__PURE__*/ core.$constructor(
  "$ZodEmoji",
  (inst, def): void => {
    const isFreshDefault = !def.pattern;
    if (isFreshDefault) def.pattern = regexes.emoji();
    const defaultPattern = def.pattern;
    $ZodStringFormat.init(inst, def);
    if (isFreshDefault || isDefaultEmojiPattern(defaultPattern)) {
      inst._zod.check = (payload) => {
        const p = def.pattern;
        if (p === defaultPattern) {
          if (isValidEmoji(payload.value)) return;
        } else if (!p) {
          return;
        } else {
          p.lastIndex = 0;
          if (p.test(payload.value)) return;
        }
        payload.issues.push({
          origin: "string",
          code: "invalid_format",
          format: "emoji",
          input: payload.value,
          ...(p ? { pattern: util.regexToString(p) } : {}),
          inst,
          continue: !def.abort,
        });
      };
    }
  }
);

//////////////////////////////   ZodNanoID   //////////////////////////////

export interface $ZodNanoIDDef extends $ZodStringFormatDef<"nanoid"> {
  length?: number | undefined;
}
export interface $ZodNanoIDInternals extends $ZodStringFormatInternals<"nanoid"> {
  def: $ZodNanoIDDef;
}

export interface $ZodNanoID extends $ZodType {
  _zod: $ZodNanoIDInternals;
}

export const $ZodNanoID: core.$constructor<$ZodNanoID> = /*@__PURE__*/ core.$constructor(
  "$ZodNanoID",
  (inst, def): void => {
    if (def.length !== undefined && (!Number.isInteger(def.length) || def.length < 1))
      throw new Error(`Invalid nanoid length: ${def.length}`);
    def.pattern ??= def.length === undefined ? regexes.nanoid : regexes.nanoidOfLength(def.length);
    $ZodStringFormat.init(inst, def);
  }
);

//////////////////////////////   ZodCUID   //////////////////////////////

/**
 * @deprecated CUID v1 is deprecated by its authors due to information leakage
 * (timestamps embedded in the id). Use {@link $ZodCUID2} instead.
 * See https://github.com/paralleldrive/cuid.
 */
export interface $ZodCUIDDef extends $ZodStringFormatDef<"cuid"> {}
/**
 * @deprecated CUID v1 is deprecated by its authors due to information leakage
 * (timestamps embedded in the id). Use {@link $ZodCUID2} instead.
 * See https://github.com/paralleldrive/cuid.
 */
export interface $ZodCUIDInternals extends $ZodStringFormatInternals<"cuid"> {}

/**
 * @deprecated CUID v1 is deprecated by its authors due to information leakage
 * (timestamps embedded in the id). Use {@link $ZodCUID2} instead.
 * See https://github.com/paralleldrive/cuid.
 */
export interface $ZodCUID extends $ZodType {
  _zod: $ZodCUIDInternals;
}

/**
 * @deprecated CUID v1 is deprecated by its authors due to information leakage
 * (timestamps embedded in the id). Use {@link $ZodCUID2} instead.
 * See https://github.com/paralleldrive/cuid.
 */
export const $ZodCUID: core.$constructor<$ZodCUID> = /*@__PURE__*/ core.$constructor("$ZodCUID", (inst, def): void => {
  def.pattern ??= regexes.cuid;
  $ZodStringFormat.init(inst, def);
});

//////////////////////////////   ZodCUID2   //////////////////////////////

export interface $ZodCUID2Def extends $ZodStringFormatDef<"cuid2"> {}
export interface $ZodCUID2Internals extends $ZodStringFormatInternals<"cuid2"> {}

export interface $ZodCUID2 extends $ZodType {
  _zod: $ZodCUID2Internals;
}

export const $ZodCUID2: core.$constructor<$ZodCUID2> = /*@__PURE__*/ core.$constructor(
  "$ZodCUID2",
  (inst, def): void => {
    def.pattern ??= regexes.cuid2;
    $ZodStringFormat.init(inst, def);
  }
);

//////////////////////////////   ZodULID   //////////////////////////////

export interface $ZodULIDDef extends $ZodStringFormatDef<"ulid"> {}
export interface $ZodULIDInternals extends $ZodStringFormatInternals<"ulid"> {}

export interface $ZodULID extends $ZodType {
  _zod: $ZodULIDInternals;
}

export const $ZodULID: core.$constructor<$ZodULID> = /*@__PURE__*/ core.$constructor("$ZodULID", (inst, def): void => {
  def.pattern ??= regexes.ulid;
  $ZodStringFormat.init(inst, def);
});

//////////////////////////////   ZodXID   //////////////////////////////

export interface $ZodXIDDef extends $ZodStringFormatDef<"xid"> {}
export interface $ZodXIDInternals extends $ZodStringFormatInternals<"xid"> {}

export interface $ZodXID extends $ZodType {
  _zod: $ZodXIDInternals;
}

export const $ZodXID: core.$constructor<$ZodXID> = /*@__PURE__*/ core.$constructor("$ZodXID", (inst, def): void => {
  def.pattern ??= regexes.xid;
  $ZodStringFormat.init(inst, def);
});

//////////////////////////////   ZodKSUID   //////////////////////////////

export interface $ZodKSUIDDef extends $ZodStringFormatDef<"ksuid"> {}
export interface $ZodKSUIDInternals extends $ZodStringFormatInternals<"ksuid"> {}

export interface $ZodKSUID extends $ZodType {
  _zod: $ZodKSUIDInternals;
}

export const $ZodKSUID: core.$constructor<$ZodKSUID> = /*@__PURE__*/ core.$constructor(
  "$ZodKSUID",
  (inst, def): void => {
    def.pattern ??= regexes.ksuid;
    $ZodStringFormat.init(inst, def);
  }
);

//////////////////////////////   ZodISODateTime   //////////////////////////////

export interface $ZodISODateTimeDef extends $ZodStringFormatDef<"datetime"> {
  precision: number | null;
  offset: boolean;
  local: boolean;
}

export interface $ZodISODateTimeInternals extends $ZodStringFormatInternals {
  def: $ZodISODateTimeDef;
}

export interface $ZodISODateTime extends $ZodType {
  _zod: $ZodISODateTimeInternals;
}

export const $ZodISODateTime: core.$constructor<$ZodISODateTime> = /*@__PURE__*/ core.$constructor(
  "$ZodISODateTime",
  (inst, def): void => {
    def.pattern ??= regexes.datetime(def);
    $ZodStringFormat.init(inst, def);
  }
);

//////////////////////////////   ZodISODate   //////////////////////////////

export interface $ZodISODateDef extends $ZodStringFormatDef<"date"> {}
export interface $ZodISODateInternals extends $ZodStringFormatInternals<"date"> {}

export interface $ZodISODate extends $ZodType {
  _zod: $ZodISODateInternals;
}

export const $ZodISODate: core.$constructor<$ZodISODate> = /*@__PURE__*/ core.$constructor(
  "$ZodISODate",
  (inst, def): void => {
    def.pattern ??= regexes.date;
    $ZodStringFormat.init(inst, def);
  }
);

//////////////////////////////   ZodISOTime   //////////////////////////////

export interface $ZodISOTimeDef extends $ZodStringFormatDef<"time"> {
  precision?: number | null;
}

export interface $ZodISOTimeInternals extends $ZodStringFormatInternals<"time"> {
  def: $ZodISOTimeDef;
}

export interface $ZodISOTime extends $ZodType {
  _zod: $ZodISOTimeInternals;
}

export const $ZodISOTime: core.$constructor<$ZodISOTime> = /*@__PURE__*/ core.$constructor(
  "$ZodISOTime",
  (inst, def): void => {
    def.pattern ??= regexes.time(def);
    $ZodStringFormat.init(inst, def);
  }
);

//////////////////////////////   ZodISODuration   //////////////////////////////

export interface $ZodISODurationDef extends $ZodStringFormatDef<"duration"> {}
export interface $ZodISODurationInternals extends $ZodStringFormatInternals<"duration"> {}

export interface $ZodISODuration extends $ZodType {
  _zod: $ZodISODurationInternals;
}

export const $ZodISODuration: core.$constructor<$ZodISODuration> = /*@__PURE__*/ core.$constructor(
  "$ZodISODuration",
  (inst, def): void => {
    def.pattern ??= regexes.duration;
    $ZodStringFormat.init(inst, def);
  }
);

//////////////////////////////   ZodIPv4   //////////////////////////////

export interface $ZodIPv4Def extends $ZodStringFormatDef<"ipv4"> {
  version?: "v4";
}

export interface $ZodIPv4Internals extends $ZodStringFormatInternals<"ipv4"> {
  def: $ZodIPv4Def;
}

export interface $ZodIPv4 extends $ZodType {
  _zod: $ZodIPv4Internals;
}

export const $ZodIPv4: core.$constructor<$ZodIPv4> = /*@__PURE__*/ core.$constructor("$ZodIPv4", (inst, def): void => {
  def.pattern ??= regexes.ipv4;
  $ZodStringFormat.init(inst, def);
});

//////////////////////////////   ZodIPv6   //////////////////////////////

export interface $ZodIPv6Def extends $ZodStringFormatDef<"ipv6"> {
  version?: "v6";
}

export interface $ZodIPv6Internals extends $ZodStringFormatInternals<"ipv6"> {
  def: $ZodIPv6Def;
}

export interface $ZodIPv6 extends $ZodType {
  _zod: $ZodIPv6Internals;
}

/** An IPv6 address is written with hex digits, colons and dots, and nothing else. The guard is what makes the check below an IPv6 check: `new URL("http://[...]")` parses an authority, not an address, so `@` and `\` re-delimit it and `"::@1\\"` validates against the host `0.0.0.1`. The URL parser also deletes ASCII tab, LF and CR rather than failing, which is how `"::1\n"` validated as `::1`. */
const ipv6Alphabet = /^[0-9a-fA-F:.]+$/;

export function isValidIPv6(value: string): boolean {
  if (!ipv6Alphabet.test(value)) return false;
  return canParseURL(`http://[${value}]`);
}

export const $ZodIPv6: core.$constructor<$ZodIPv6> = /*@__PURE__*/ core.$constructor("$ZodIPv6", (inst, def): void => {
  def.pattern ??= regexes.ipv6;
  $ZodStringFormat.init(inst, def);

  inst._zod.check = (payload) => {
    if (!isValidIPv6(payload.value)) {
      payload.issues.push({
        code: "invalid_format",
        format: "ipv6",
        input: payload.value,
        inst,
        continue: !def.abort,
      });
    }
  };
});

//////////////////////////////   ZodMAC   //////////////////////////////
export interface $ZodMACDef extends $ZodStringFormatDef<"mac"> {
  delimiter?: string;
}

export interface $ZodMACInternals extends $ZodStringFormatInternals<"mac"> {
  def: $ZodMACDef;
}

export interface $ZodMAC extends $ZodType {
  _zod: $ZodMACInternals;
}

export const $ZodMAC: core.$constructor<$ZodMAC> = /*@__PURE__*/ core.$constructor("$ZodMAC", (inst, def): void => {
  def.pattern ??= regexes.mac(def.delimiter);
  $ZodStringFormat.init(inst, def);
});

//////////////////////////////   ZodCIDRv4   //////////////////////////////

export interface $ZodCIDRv4Def extends $ZodStringFormatDef<"cidrv4"> {
  version?: "v4";
}

export interface $ZodCIDRv4Internals extends $ZodStringFormatInternals<"cidrv4"> {
  def: $ZodCIDRv4Def;
}

export interface $ZodCIDRv4 extends $ZodType {
  _zod: $ZodCIDRv4Internals;
}

export const $ZodCIDRv4: core.$constructor<$ZodCIDRv4> = /*@__PURE__*/ core.$constructor(
  "$ZodCIDRv4",
  (inst, def): void => {
    def.pattern ??= regexes.cidrv4;
    $ZodStringFormat.init(inst, def);
  }
);

//////////////////////////////   ZodCIDRv6   //////////////////////////////

export interface $ZodCIDRv6Def extends $ZodStringFormatDef<"cidrv6"> {
  version?: "v6";
}

export interface $ZodCIDRv6Internals extends $ZodStringFormatInternals<"cidrv6"> {
  def: $ZodCIDRv6Def;
}

export interface $ZodCIDRv6 extends $ZodType {
  _zod: $ZodCIDRv6Internals;
}

export function isValidCIDRv6(value: string): boolean {
  const slash = value.indexOf("/");
  if (slash <= 0 || value.indexOf("/", slash + 1) !== -1) return false;
  const pLen = value.length - slash - 1;
  if (pLen < 1 || pLen > 3) return false;
  const d0 = value.charCodeAt(slash + 1) - 48;
  // reject non-digits and leading zeros ("01", "00") to match canonical decimal prefix strings
  if (d0 < 0 || d0 > 9 || (pLen > 1 && d0 === 0)) return false;
  let prefixNum = d0;
  for (let i = slash + 2; i < value.length; i++) {
    const d = value.charCodeAt(i) - 48;
    if (d < 0 || d > 9) return false;
    prefixNum = prefixNum * 10 + d;
  }
  if (prefixNum > 128) return false;
  return isValidIPv6(value.slice(0, slash));
}

export const $ZodCIDRv6: core.$constructor<$ZodCIDRv6> = /*@__PURE__*/ core.$constructor(
  "$ZodCIDRv6",
  (inst, def): void => {
    def.pattern ??= regexes.cidrv6; // not used for validation
    $ZodStringFormat.init(inst, def);

    inst._zod.check = (payload) => {
      if (!isValidCIDRv6(payload.value)) {
        payload.issues.push({
          code: "invalid_format",
          format: "cidrv6",
          input: payload.value,
          inst,
          continue: !def.abort,
        });
      }
    };
  }
);

//////////////////////////////   ZodBase64   //////////////////////////////
// \w hits V8's fast word-class table while !includes("_") excludes underscore with zero allocation
const base64WordCharset = /^[\w+/]*={0,2}$/;

export function isValidBase64(data: string): boolean {
  return data.length % 4 === 0 && !data.includes("_") && base64WordCharset.test(data);
}

export interface $ZodBase64Def extends $ZodStringFormatDef<"base64"> {}
export interface $ZodBase64Internals extends $ZodStringFormatInternals<"base64"> {}

export interface $ZodBase64 extends $ZodType {
  _zod: $ZodBase64Internals;
}

// lax on purpose: the quantified regexes.base64 overflows the regex stack on multi-MB input and its leading ^$| alternation leaks through template-literal composition; isValidBase64 enforces length and padding
export const base64Charset: RegExp = /^[0-9a-zA-Z+/]*={0,2}$/;

export const $ZodBase64: core.$constructor<$ZodBase64> = /*@__PURE__*/ core.$constructor(
  "$ZodBase64",
  (inst, def): void => {
    def.pattern ??= base64Charset;
    $ZodStringFormat.init(inst, def);

    inst._zod.check = (payload) => {
      if (isValidBase64(payload.value)) return;

      payload.issues.push({
        code: "invalid_format",
        format: "base64",
        input: payload.value,
        inst,
        continue: !def.abort,
      });
    };
  }
);

//////////////////////////////   ZodBase64URL   //////////////////////////////
// lax on purpose: the quantified regexes.base64url overflows the regex stack on multi-MB input; isValidBase64URL enforces valid unpadded length
export const base64urlCharset: RegExp = /^[A-Za-z0-9_-]*$/;

export function isValidBase64URL(data: string): boolean {
  return data.length % 4 !== 1 && base64urlCharset.test(data);
}

export interface $ZodBase64URLDef extends $ZodStringFormatDef<"base64url"> {}
export interface $ZodBase64URLInternals extends $ZodStringFormatInternals<"base64url"> {}

export interface $ZodBase64URL extends $ZodType {
  _zod: $ZodBase64URLInternals;
}

export const $ZodBase64URL: core.$constructor<$ZodBase64URL> = /*@__PURE__*/ core.$constructor(
  "$ZodBase64URL",
  (inst, def): void => {
    def.pattern ??= base64urlCharset;
    $ZodStringFormat.init(inst, def);

    inst._zod.check = (payload) => {
      if (isValidBase64URL(payload.value)) return;

      payload.issues.push({
        code: "invalid_format",
        format: "base64url",
        input: payload.value,
        inst,
        continue: !def.abort,
      });
    };
  }
);

//////////////////////////////   ZodE164   //////////////////////////////

export interface $ZodE164Def extends $ZodStringFormatDef<"e164"> {}
export interface $ZodE164Internals extends $ZodStringFormatInternals<"e164"> {}

export interface $ZodE164 extends $ZodType {
  _zod: $ZodE164Internals;
}

export const $ZodE164: core.$constructor<$ZodE164> = /*@__PURE__*/ core.$constructor("$ZodE164", (inst, def): void => {
  def.pattern ??= regexes.e164;
  $ZodStringFormat.init(inst, def);
});

//////////////////////////////   ZodCreditCard   //////////////////////////////

export function isValidCreditCard(input: string): boolean {
  const len = input.length;
  // 12..19 digits with at most one space or hyphen between adjacent digits (12..37 chars)
  if (len < 12 || len > 37) return false;
  let digits = 0;
  let sum = 0;
  let doubled = false;
  let prevSep = true;
  for (let i = len - 1; i >= 0; i--) {
    const code = input.charCodeAt(i);
    if (code >= 48 && code <= 57) {
      const d = code - 48;
      sum += doubled ? (d >= 5 ? d * 2 - 9 : d * 2) : d;
      doubled = !doubled;
      digits++;
      prevSep = false;
    } else if ((code === 45 || code === 32) && !prevSep) {
      prevSep = true;
    } else {
      return false;
    }
  }
  return !prevSep && digits >= 12 && digits <= 19 && sum % 10 === 0;
}

export interface $ZodCreditCardDef extends $ZodStringFormatDef<"credit_card"> {}
export interface $ZodCreditCardInternals extends $ZodStringFormatInternals<"credit_card"> {
  def: $ZodCreditCardDef;
}

export interface $ZodCreditCard extends $ZodType {
  _zod: $ZodCreditCardInternals;
}

export const $ZodCreditCard: core.$constructor<$ZodCreditCard> = /*@__PURE__*/ core.$constructor(
  "$ZodCreditCard",
  (inst, def): void => {
    // Shape only — the Luhn check below is not expressible as a pattern, so consumers of `pattern` (JSON Schema, template literals) get the length and separator rules alone.
    def.pattern ??= regexes.creditCard;
    $ZodStringFormat.init(inst, def);
    inst._zod.check = (payload) => {
      if (isValidCreditCard(payload.value)) return;
      payload.issues.push({
        code: "invalid_format",
        format: "credit_card",
        input: payload.value,
        inst,
        continue: !def.abort,
      });
    };
  }
);

//////////////////////////////   ZodIBAN   //////////////////////////////

// single-pass ISO 13616 shape and ISO 7064 mod 97-10 checksum in 31-bit Smi arithmetic
export function isValidIBAN(input: string): boolean {
  const len = input.length;
  if (len < 15 || len > 34) return false;
  const c0 = input.charCodeAt(0);
  const c1 = input.charCodeAt(1);
  const c2 = input.charCodeAt(2);
  const c3 = input.charCodeAt(3);
  if (c0 < 65 || c0 > 90 || c1 < 65 || c1 > 90 || c2 < 48 || c2 > 57 || c3 < 48 || c3 > 57) return false;
  const check = (c2 - 48) * 10 + (c3 - 48);
  if (check < 2 || check === 99) return false;

  let remainder = 0;
  for (let i = 4; i < len; i++) {
    const code = input.charCodeAt(i);
    if (code >= 48 && code <= 57) {
      remainder = remainder * 10 + (code - 48);
    } else if (code >= 65 && code <= 90) {
      remainder = remainder * 100 + (code - 55);
    } else {
      return false;
    }
    if (remainder >= 1e7) remainder %= 97;
  }
  remainder = ((remainder % 97) * 100 + (c0 - 55)) % 97;
  return (remainder * 10000 + (c1 - 55) * 100 + check) % 97 === 1;
}

export interface $ZodIBANDef extends $ZodStringFormatDef<"iban"> {}
export interface $ZodIBANInternals extends $ZodStringFormatInternals<"iban"> {
  def: $ZodIBANDef;
}

export interface $ZodIBAN extends $ZodType {
  _zod: $ZodIBANInternals;
}

export const $ZodIBAN: core.$constructor<$ZodIBAN> = /*@__PURE__*/ core.$constructor("$ZodIBAN", (inst, def): void => {
  // shape only — checksum is not expressible as a pattern
  def.pattern ??= regexes.iban;
  $ZodStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    if (isValidIBAN(payload.value)) return;
    payload.issues.push({
      code: "invalid_format",
      format: "iban",
      input: payload.value,
      inst,
      continue: !def.abort,
    });
  };
});

//////////////////////////////   ZodJWT   //////////////////////////////

let lastJwtH1 = "";
let lastJwtA1 = "";
let lastJwtH2 = "";
let lastJwtA2 = "";

export function isValidJWT(token: string, algorithm: util.JWTAlgorithm | null = null): boolean {
  try {
    const dot1 = token.indexOf(".");
    if (dot1 <= 0) return false;
    const dot2 = token.indexOf(".", dot1 + 1);
    if (dot2 === -1 || token.indexOf(".", dot2 + 1) !== -1) return false;
    if (dot1 === lastJwtH1.length && token.startsWith(lastJwtH1)) {
      return !algorithm || lastJwtA1 === algorithm;
    }
    if (dot1 === lastJwtH2.length && token.startsWith(lastJwtH2)) {
      return !algorithm || lastJwtA2 === algorithm;
    }
    const rem = dot1 & 3;
    if (rem === 1) return false;
    let header: string;
    if (dot1 <= 128) {
      // copy char codes so neither the 2-slot cache nor V8 RegExp.$_ retains the full token via SlicedString
      const codes = new Array<number>(dot1);
      for (let i = 0; i < dot1; i++) codes[i] = token.charCodeAt(i);
      header = String.fromCharCode(...codes);
    } else {
      header = token.slice(0, dot1);
    }
    if (!base64urlCharset.test(header)) return false;
    const base64 =
      header.indexOf("-") === -1 && header.indexOf("_") === -1 ? header : header.replace(/-/g, "+").replace(/_/g, "/");
    const padded = rem === 2 ? `${base64}==` : rem === 3 ? `${base64}=` : base64;
    // @ts-ignore
    const decoded: string = atob(padded);
    let lo = 0;
    let hi = decoded.length - 1;
    while (lo <= hi) {
      const c = decoded.charCodeAt(lo);
      if (c !== 32 && c !== 9 && c !== 10 && c !== 13) break;
      lo++;
    }
    while (hi >= lo) {
      const c = decoded.charCodeAt(hi);
      if (c !== 32 && c !== 9 && c !== 10 && c !== 13) break;
      hi--;
    }
    // skip JSON.parse SyntaxError stack capture on non-object decoded headers
    if (lo >= hi || decoded.charCodeAt(lo) !== 123 || decoded.charCodeAt(hi) !== 125) return false;
    const parsedHeader = JSON.parse(decoded);
    if (typeof parsedHeader !== "object" || parsedHeader === null || Array.isArray(parsedHeader)) return false;
    if (Object.prototype.hasOwnProperty.call(parsedHeader, "typ") && parsedHeader.typ !== "JWT") return false;
    if (!Object.prototype.hasOwnProperty.call(parsedHeader, "alg") || !parsedHeader.alg) return false;
    if (dot1 <= 128 && typeof parsedHeader.alg === "string") {
      lastJwtH2 = lastJwtH1;
      lastJwtA2 = lastJwtA1;
      lastJwtH1 = header;
      lastJwtA1 = parsedHeader.alg;
    }
    if (algorithm && parsedHeader.alg !== algorithm) return false;
    return true;
  } catch {
    return false;
  }
}

export interface $ZodJWTDef extends $ZodStringFormatDef<"jwt"> {
  alg?: util.JWTAlgorithm | undefined;
}

export interface $ZodJWTInternals extends $ZodStringFormatInternals<"jwt"> {
  def: $ZodJWTDef;
}

export interface $ZodJWT extends $ZodType {
  _zod: $ZodJWTInternals;
}

export const $ZodJWT: core.$constructor<$ZodJWT> = /*@__PURE__*/ core.$constructor("$ZodJWT", (inst, def): void => {
  $ZodStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    if (isValidJWT(payload.value, def.alg)) return;

    payload.issues.push({
      code: "invalid_format",
      format: "jwt",
      input: payload.value,
      inst,
      continue: !def.abort,
    });
  };
});

//////////////////////////////   ZodCustomStringFormat   //////////////////////////////

export interface $ZodCustomStringFormatDef<Format extends string = string> extends $ZodStringFormatDef<Format> {
  fn: (val: string) => unknown;
}

export interface $ZodCustomStringFormatInternals<Format extends string = string>
  extends $ZodStringFormatInternals<Format> {
  def: $ZodCustomStringFormatDef<Format>;
}

export interface $ZodCustomStringFormat<Format extends string = string> extends $ZodStringFormat<Format> {
  _zod: $ZodCustomStringFormatInternals<Format>;
}

function handleCustomStringFormatResult(
  result: unknown,
  payload: ParsePayload<string>,
  input: string,
  inst: $ZodCustomStringFormat,
  def: $ZodCustomStringFormatDef
): void {
  if (result) return;
  payload.issues.push({
    code: "invalid_format",
    format: def.format,
    input,
    inst,
    continue: !def.abort,
  });
}

export const $ZodCustomStringFormat: core.$constructor<$ZodCustomStringFormat> = /*@__PURE__*/ core.$constructor(
  "$ZodCustomStringFormat",
  (inst, def): void => {
    $ZodStringFormat.init(inst, def);
    inst._zod.check = (payload) => {
      const input = payload.value;
      const ok = def.fn(input);
      if (ok === true) return;
      if (ok instanceof Promise) {
        return ok.then((res) => handleCustomStringFormatResult(res, payload, input, inst, def));
      }
      handleCustomStringFormatResult(ok, payload, input, inst, def);
      return;
    };
  }
);

/////////////////////////////////////////
/////////////////////////////////////////
//////////                     //////////
//////////      ZodNumber      //////////
//////////                     //////////
/////////////////////////////////////////
/////////////////////////////////////////

export interface $ZodNumberDef extends $ZodTypeDef {
  type: "number";
  coerce?: boolean;
  // checks: checks.$ZodCheck<number>[];
}

export interface $ZodNumberInternals<Input = unknown> extends $ZodTypeInternals<number, Input> {
  def: $ZodNumberDef;
  /** @deprecated Internal API, use with caution (not deprecated) */
  pattern: RegExp;
  /** @deprecated Internal API, use with caution (not deprecated) */
  isst: errors.$ZodIssueInvalidType;
  bag: util.LoosePartial<{
    minimum: number;
    maximum: number;
    exclusiveMinimum: number;
    exclusiveMaximum: number;
    format: string;
    pattern: RegExp;
  }>;
}

export interface $ZodNumber<Input = unknown> extends $ZodType {
  _zod: $ZodNumberInternals<Input>;
}

export const $ZodNumber: core.$constructor<$ZodNumber> = /*@__PURE__*/ core.$constructor("$ZodNumber", (inst, def) => {
  $ZodType.init(inst, def);

  inst._zod.pattern = regexes.number;
  inst._zod.parse = (payload, _ctx) => {
    if (def.coerce)
      try {
        payload.value = Number(payload.value);
      } catch (_) {}
    const input = payload.value;
    if (Number.isFinite(input)) {
      return payload;
    }

    const received = typeof input === "number" ? String(input) : undefined;

    payload.issues.push({
      expected: "number",
      code: "invalid_type",

      input,
      inst,
      ...(received ? { received } : {}),
    });
    return payload;
  };
});

///////////////////////////////////////////////
//////////      ZodNumberFormat      //////////
///////////////////////////////////////////////
export interface $ZodNumberFormatDef<Format extends $ZodNumberFormats = $ZodNumberFormats>
  extends $ZodNumberDef,
    checks.$ZodCheckNumberFormatDef<Format> {}

export interface $ZodNumberFormatInternals<Format extends $ZodNumberFormats = $ZodNumberFormats>
  extends $ZodNumberInternals<number>,
    checks.$ZodCheckNumberFormatInternals<Format> {
  def: $ZodNumberFormatDef<Format>;
  isst: errors.$ZodIssueInvalidType;
}

export interface $ZodNumberFormat<Format extends $ZodNumberFormats = $ZodNumberFormats> extends $ZodType {
  _zod: $ZodNumberFormatInternals<Format>;
}

export const $ZodNumberFormat: core.$constructor<$ZodNumberFormat> = /*@__PURE__*/ core.$constructor(
  "$ZodNumberFormat",
  (inst, def) => {
    checks.$ZodCheckNumberFormat.init(inst, def);
    $ZodNumber.init(inst, def); // no format checks
    if (!def.checks?.length) {
      const zod = inst._zod;
      zod.run = (payload, ctx) =>
        Number.isFinite(payload.value)
          ? runFormatCheck(inst, zod, def, payload, ctx)
          : failFormatType(inst, zod, def, payload, ctx);
    }
  }
);

///////////////////////////////////////////
///////////////////////////////////////////
//////////                      ///////////
//////////      $ZodBoolean      //////////
//////////                      ///////////
///////////////////////////////////////////
///////////////////////////////////////////

export interface $ZodBooleanDef extends $ZodTypeDef {
  type: "boolean";
  coerce?: boolean;
  checks?: checks.$ZodCheck<boolean>[];
}

export interface $ZodBooleanInternals<T = unknown> extends $ZodTypeInternals<boolean, T> {
  pattern: RegExp;
  def: $ZodBooleanDef;
  isst: errors.$ZodIssueInvalidType;
}

export interface $ZodBoolean<T = unknown> extends $ZodType {
  _zod: $ZodBooleanInternals<T>;
}

export const $ZodBoolean: core.$constructor<$ZodBoolean> = /*@__PURE__*/ core.$constructor(
  "$ZodBoolean",
  (inst, def) => {
    $ZodType.init(inst, def);
    inst._zod.pattern = regexes.boolean;

    inst._zod.parse = (payload, _ctx) => {
      if (def.coerce)
        try {
          payload.value = Boolean(payload.value);
        } catch (_) {}
      const input = payload.value;
      if (typeof input === "boolean") return payload;
      payload.issues.push({
        expected: "boolean",
        code: "invalid_type",

        input,
        inst,
      });
      return payload;
    };
  }
);

//////////////////////////////////////////
//////////////////////////////////////////
//////////                      //////////
//////////      $ZodBigInt      //////////
//////////                      //////////
//////////////////////////////////////////
//////////////////////////////////////////

export interface $ZodBigIntDef extends $ZodTypeDef {
  type: "bigint";
  coerce?: boolean;
  // checks: checks.$ZodCheck<bigint>[];
}

export interface $ZodBigIntInternals<T = unknown> extends $ZodTypeInternals<bigint, T> {
  pattern: RegExp;
  /** @internal Internal API, use with caution */
  def: $ZodBigIntDef;
  isst: errors.$ZodIssueInvalidType;
  bag: util.LoosePartial<{
    minimum: bigint;
    maximum: bigint;
    format: string;
  }>;
}

export interface $ZodBigInt<T = unknown> extends $ZodType {
  _zod: $ZodBigIntInternals<T>;
}

export const $ZodBigInt: core.$constructor<$ZodBigInt> = /*@__PURE__*/ core.$constructor("$ZodBigInt", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.pattern = regexes.bigint;

  inst._zod.parse = (payload, _ctx) => {
    if (def.coerce)
      try {
        payload.value = BigInt(payload.value);
      } catch (_) {}

    if (typeof payload.value === "bigint") return payload;
    payload.issues.push({
      expected: "bigint",
      code: "invalid_type",

      input: payload.value,
      inst,
    });
    return payload;
  };
});

///////////////////////////////////////////////
//////////      ZodBigIntFormat      //////////
///////////////////////////////////////////////
export interface $ZodBigIntFormatDef<Format extends $ZodBigIntFormats = $ZodBigIntFormats>
  extends $ZodBigIntDef,
    checks.$ZodCheckBigIntFormatDef<Format> {
  check: "bigint_format";
}

export interface $ZodBigIntFormatInternals<Format extends $ZodBigIntFormats = $ZodBigIntFormats>
  extends $ZodBigIntInternals<bigint>,
    checks.$ZodCheckBigIntFormatInternals<Format> {
  def: $ZodBigIntFormatDef<Format>;
}

export interface $ZodBigIntFormat<Format extends $ZodBigIntFormats = $ZodBigIntFormats> extends $ZodType {
  _zod: $ZodBigIntFormatInternals<Format>;
}

export const $ZodBigIntFormat: core.$constructor<$ZodBigIntFormat> = /*@__PURE__*/ core.$constructor(
  "$ZodBigIntFormat",
  (inst, def) => {
    checks.$ZodCheckBigIntFormat.init(inst, def);
    $ZodBigInt.init(inst, def); // no format checks
    if (!def.checks?.length) {
      const zod = inst._zod;
      zod.run = (payload, ctx) =>
        typeof payload.value === "bigint"
          ? runFormatCheck(inst, zod, def, payload, ctx)
          : failFormatType(inst, zod, def, payload, ctx);
    }
  }
);

////////////////////////////////////////////
////////////////////////////////////////////
//////////                        //////////
//////////       $ZodSymbol       //////////
//////////                        //////////
////////////////////////////////////////////
////////////////////////////////////////////
export interface $ZodSymbolDef extends $ZodTypeDef {
  type: "symbol";
}

export interface $ZodSymbolInternals extends $ZodTypeInternals<symbol, symbol> {
  def: $ZodSymbolDef;
  isst: errors.$ZodIssueInvalidType;
}

export interface $ZodSymbol extends $ZodType {
  _zod: $ZodSymbolInternals;
}

export const $ZodSymbol: core.$constructor<$ZodSymbol> = /*@__PURE__*/ core.$constructor("$ZodSymbol", (inst, def) => {
  $ZodType.init(inst, def);

  inst._zod.parse = (payload, _ctx) => {
    const input = payload.value;
    if (typeof input === "symbol") return payload;
    payload.issues.push({
      expected: "symbol",
      code: "invalid_type",

      input,
      inst,
    });
    return payload;
  };
});

////////////////////////////////////////////
////////////////////////////////////////////
//////////                        //////////
//////////      $ZodUndefined     //////////
//////////                        //////////
////////////////////////////////////////////
////////////////////////////////////////////
export interface $ZodUndefinedDef extends $ZodTypeDef {
  type: "undefined";
}

export interface $ZodUndefinedInternals extends $ZodTypeInternals<undefined, undefined> {
  pattern: RegExp;
  def: $ZodUndefinedDef;
  values: util.PrimitiveSet;
  isst: errors.$ZodIssueInvalidType;
}

export interface $ZodUndefined extends $ZodType {
  _zod: $ZodUndefinedInternals;
}

export const $ZodUndefined: core.$constructor<$ZodUndefined> = /*@__PURE__*/ core.$constructor(
  "$ZodUndefined",
  (inst, def) => {
    $ZodType.init(inst, def);
    inst._zod.pattern = regexes.undefined;
    util.defineLazyInternal(inst, "values", () => new Set([undefined]));

    inst._zod.parse = (payload, _ctx) => {
      const input = payload.value;
      if (typeof input === "undefined") return payload;
      payload.issues.push({
        expected: "undefined",
        code: "invalid_type",

        input,
        inst,
      });
      return payload;
    };
  }
);

///////////////////////////////////////
///////////////////////////////////////
//////////                   //////////
//////////      $ZodNull      /////////
//////////                   //////////
///////////////////////////////////////
///////////////////////////////////////

export interface $ZodNullDef extends $ZodTypeDef {
  type: "null";
}

export interface $ZodNullInternals extends $ZodTypeInternals<null, null> {
  pattern: RegExp;
  def: $ZodNullDef;
  values: util.PrimitiveSet;
  isst: errors.$ZodIssueInvalidType;
}

export interface $ZodNull extends $ZodType {
  _zod: $ZodNullInternals;
}

export const $ZodNull: core.$constructor<$ZodNull> = /*@__PURE__*/ core.$constructor("$ZodNull", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.pattern = regexes.null;
  util.defineLazyInternal(inst, "values", () => new Set([null]));

  inst._zod.parse = (payload, _ctx) => {
    const input = payload.value;
    if (input === null) return payload;
    payload.issues.push({
      expected: "null",
      code: "invalid_type",

      input,
      inst,
    });
    return payload;
  };
});

//////////////////////////////////////
//////////////////////////////////////
//////////                  //////////
//////////      $ZodAny     //////////
//////////                  //////////
//////////////////////////////////////
//////////////////////////////////////

export interface $ZodAnyDef extends $ZodTypeDef {
  type: "any";
}

export interface $ZodAnyInternals extends $ZodTypeInternals<any, any> {
  def: $ZodAnyDef;
  isst: never;
}

export interface $ZodAny extends $ZodType {
  _zod: $ZodAnyInternals;
}

const identityParse = (payload: ParsePayload<any>) => payload;

export const $ZodAny: core.$constructor<$ZodAny> = /*@__PURE__*/ core.$constructor("$ZodAny", (inst, def) => {
  $ZodType.init(inst, def);

  inst._zod.parse = identityParse;
});

//////////////////////////////////////////
//////////////////////////////////////////
//////////                      //////////
//////////      $ZodUnknown     //////////
//////////                      //////////
//////////////////////////////////////////
//////////////////////////////////////////

export interface $ZodUnknownDef extends $ZodTypeDef {
  type: "unknown";
}

export interface $ZodUnknownInternals extends $ZodTypeInternals<unknown, unknown> {
  def: $ZodUnknownDef;
  isst: never;
}

export interface $ZodUnknown extends $ZodType {
  _zod: $ZodUnknownInternals;
}

export const $ZodUnknown: core.$constructor<$ZodUnknown> = /*@__PURE__*/ core.$constructor(
  "$ZodUnknown",
  (inst, def) => {
    $ZodType.init(inst, def);

    inst._zod.parse = identityParse;
  }
);

/////////////////////////////////////////
/////////////////////////////////////////
//////////                     //////////
//////////      $ZodNever      //////////
//////////                     //////////
/////////////////////////////////////////
/////////////////////////////////////////

export interface $ZodNeverDef extends $ZodTypeDef {
  type: "never";
}

export interface $ZodNeverInternals extends $ZodTypeInternals<never, never> {
  def: $ZodNeverDef;
  isst: errors.$ZodIssueInvalidType;
}

export interface $ZodNever extends $ZodType {
  _zod: $ZodNeverInternals;
}

export const $ZodNever: core.$constructor<$ZodNever> = /*@__PURE__*/ core.$constructor("$ZodNever", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.parse = (payload, _ctx) => {
    payload.issues.push({
      expected: "never",
      code: "invalid_type",

      input: payload.value,
      inst,
    });
    return payload;
  };
});

////////////////////////////////////////
////////////////////////////////////////
//////////                    //////////
//////////      $ZodVoid      //////////
//////////                    //////////
////////////////////////////////////////
////////////////////////////////////////

export interface $ZodVoidDef extends $ZodTypeDef {
  type: "void";
}

export interface $ZodVoidInternals extends $ZodTypeInternals<void, void> {
  def: $ZodVoidDef;
  isst: errors.$ZodIssueInvalidType;
}

export interface $ZodVoid extends $ZodType {
  _zod: $ZodVoidInternals;
}

export const $ZodVoid: core.$constructor<$ZodVoid> = /*@__PURE__*/ core.$constructor("$ZodVoid", (inst, def) => {
  $ZodType.init(inst, def);

  inst._zod.parse = (payload, _ctx) => {
    const input = payload.value;
    if (typeof input === "undefined") return payload;
    payload.issues.push({
      expected: "void",
      code: "invalid_type",

      input,
      inst,
    });
    return payload;
  };
});

///////////////////////////////////////
///////////////////////////////////////
//////////                     ////////
//////////      $ZodDate        ////////
//////////                     ////////
///////////////////////////////////////
///////////////////////////////////////
export interface $ZodDateDef extends $ZodTypeDef {
  type: "date";
  coerce?: boolean;
}

export interface $ZodDateInternals<T = unknown> extends $ZodTypeInternals<Date, T> {
  def: $ZodDateDef;
  isst: errors.$ZodIssueInvalidType; // | errors.$ZodIssueInvalidDate;
  bag: util.LoosePartial<{
    minimum: Date;
    maximum: Date;
    format: string;
  }>;
}

export interface $ZodDate<T = unknown> extends $ZodType {
  _zod: $ZodDateInternals<T>;
}

export const $ZodDate: core.$constructor<$ZodDate> = /*@__PURE__*/ core.$constructor("$ZodDate", (inst, def) => {
  $ZodType.init(inst, def);

  inst._zod.parse = (payload, _ctx) => {
    if (def.coerce) {
      try {
        payload.value = new Date(payload.value as string | number | Date);
      } catch (_err: any) {}
    }
    const input = payload.value;

    const isDate = input instanceof Date;
    const isValidDate = isDate && !Number.isNaN(input.getTime());
    if (isValidDate) return payload;
    payload.issues.push({
      expected: "date",
      code: "invalid_type",

      input,
      ...(isDate ? { received: "Invalid Date" } : {}),
      inst,
    });

    return payload;
  };
});

/////////////////////////////////////////
/////////////////////////////////////////
//////////                     //////////
//////////      $ZodArray      //////////
//////////                     //////////
/////////////////////////////////////////
/////////////////////////////////////////

export interface $ZodArrayDef<out T extends SomeType = $ZodType> extends $ZodTypeDef {
  type: "array";
  element: T;
}

export interface $ZodArrayInternals<out T extends SomeType = $ZodType> extends _$ZodTypeInternals {
  //$ZodTypeInternals<core.output<T>[], core.input<T>[]> {
  def: $ZodArrayDef<T>;
  isst: errors.$ZodIssueInvalidType;
  output: core.output<T>[];
  input: core.input<T>[];
}

export interface $ZodArray<T extends SomeType = $ZodType> extends $ZodType<any, any, $ZodArrayInternals<T>> {}

// an oversized container fails its leading size checks before any element is parsed
function capSize(inst: $ZodType, size: (input: any) => number): void {
  const caps = util.sizeCaps(inst._zod.def.checks);
  if (!caps.length) return;
  const cap = Math.min(...caps.map((c) => c[0]));
  const parse = inst._zod.parse;
  inst._zod.parse = (payload, ctx) => {
    const n = size(payload.value);
    // an encode runs checks between a check-free first pass and the real one, so the first pass is where elements are spared
    if (n > cap && (ctx?.direction === "backward") === !!ctx?.skipChecks) {
      for (const [max, ch] of util.sizeCaps(inst._zod.def.checks)) {
        if (n > max && ch._zod.def.when!(payload)) {
          const start = payload.issues.length;
          ch._zod.check(payload as ParsePayload<never>);
          // the value is still the raw input, so no later check may read it
          (payload.issues[start] as { continue?: boolean }).continue = false;
          util.attachSchema(payload.issues, start, inst);
          return payload;
        }
      }
    }
    return parse(payload, ctx);
  };
}

const arraySize = (input: unknown): number => (Array.isArray(input) ? input.length : -1);
const mapSize = (input: unknown): number => (input instanceof Map ? input.size : -1);
const setSize = (input: unknown): number => (input instanceof Set ? input.size : -1);

function handleArrayResult(result: ParsePayload<any>, final: ParsePayload<any[]>, index: number) {
  if (result.issues.length) {
    util.pushPrefixed(final.issues, index, result.issues);
  }
  final.value[index] = result.value;
}

export const $ZodArray: core.$constructor<$ZodArray> = /*@__PURE__*/ core.$constructor("$ZodArray", (inst, def) => {
  $ZodType.init(inst, def);

  const memo = core.globalConfig.memoizer;
  memo?.attach(inst);

  inst._zod.parse = (payload, ctx) => {
    const input = payload.value;

    if (!Array.isArray(input)) {
      payload.issues.push({
        expected: "array",
        code: "invalid_type",

        input,
        inst,
      });
      return payload;
    }

    const out = memo ? memo.alloc(inst, payload, Array(input.length), ctx) : Array(input.length);
    payload.value = out;
    let proms: Promise<any>[] | undefined;
    const abortEarly = ctx?.abortEarly;
    const elemZod = def.element._zod;
    try {
      for (let i = 0; i < input.length; i++) {
        const result = elemZod.run(
          {
            value: input[i],
            issues: [],
          },
          ctx
        );

        if (result instanceof Promise) {
          proms ??= [];
          proms.push(result.then((result) => handleArrayResult(result, payload, i)));
        } else if (result.issues.length === 0) {
          out[i] = result.value;
        } else {
          handleArrayResult(result, payload, i);
          // the element's payload is authoritative here, since handleArrayResult forwards every issue; an object's is not, because it drops a failed absent optional
          if (abortEarly && util.aborted(result)) break;
        }
      }
    } catch (err) {
      if (proms) silenceAsync(proms);
      throw err;
    }

    if (proms) {
      return Promise.all(proms).then(() => payload);
    }

    return payload; //handleArrayResultsAsync(parseResults, final);
  };
  capSize(inst, arraySize);
});

//////////////////////////////////////////
//////////////////////////////////////////
//////////                      //////////
//////////      $ZodObject      //////////
//////////                      //////////
//////////////////////////////////////////
//////////////////////////////////////////

type OptionalOutSchema = { _zod: { optout: "optional" } };
type OptionalInSchema = { _zod: { optin: "optional" | "defaulted" } };

export type $InferObjectOutput<T extends $ZodLooseShape, Extra extends Record<string, unknown>> = string extends keyof T
  ? util.IsAny<T[keyof T]> extends true
    ? Record<string, unknown>
    : { [k in string]: core.output<T[keyof T]> }
  : keyof (T & Extra) extends never
    ? Record<string, never>
    : util.Prettify<
        {
          -readonly [k in keyof T as T[k] extends OptionalOutSchema ? never : k]: T[k]["_zod"]["output"];
        } & {
          -readonly [k in keyof T as T[k] extends OptionalOutSchema ? k : never]?: T[k]["_zod"]["output"];
        } & Extra
      >;

// experimental
// export type $InferObjectOutput<T extends $ZodLooseShape, Extra extends Record<string, unknown>> = keyof (T &
//   Extra) extends never
//   ? Record<string, never>
//   : string extends keyof T
//     ? util.Prettify<
//         {
//           [k: string]: util.IsAny<T[string]["_zod"]["output"]> extends true ? unknown : T[string]["_zod"]["output"];
//         } & $InferObjectOutputNoIndex<util.OmitIndexSignature<T>, Extra>
//       >
//     : util.Prettify<$InferObjectOutputNoIndex<T, Extra>>;

// export type $InferObjectOutputNoIndex<T extends $ZodLooseShape, Extra extends Record<string, unknown>> = {
//   [k in keyof T as string extends k
//     ? never
//     : k extends string
//       ? T[k] extends OptionalOutSchema
//         ? never
//         : k
//       : never]: T[k]["_zod"]["output"];
// } & {
//   [k in keyof T as string extends k
//     ? never
//     : k extends string
//       ? T[k] extends OptionalOutSchema
//         ? k
//         : never
//       : never]?: T[k]["_zod"]["output"];
// } & Extra;

export type $InferObjectInput<T extends $ZodLooseShape, Extra extends Record<string, unknown>> = string extends keyof T
  ? util.IsAny<T[keyof T]> extends true
    ? Record<string, unknown>
    : { [k in string]: core.input<T[keyof T]> }
  : keyof (T & Extra) extends never
    ? Record<string, never>
    : util.Prettify<
        {
          -readonly [k in keyof T as T[k] extends OptionalInSchema ? never : k]: T[k]["_zod"]["input"];
        } & {
          -readonly [k in keyof T as T[k] extends OptionalInSchema ? k : never]?: T[k]["_zod"]["input"];
        } & Extra
      >;

// ignores values inherited directly from Object.prototype (e.g. constructor/toString on plain objects)
function isPropPresent(input: any, key: PropertyKey, val: unknown): boolean {
  return val === undefined
    ? key in input
    : val !== (Object.prototype as any)[key] || Object.prototype.hasOwnProperty.call(input, key);
}

function handlePropertyResult(
  result: ParsePayload,
  final: ParsePayload,
  key: PropertyKey,
  isPresent: boolean,
  ez?: _$ZodTypeInternals,
  backward?: boolean
) {
  const optin = ez
    ? backward
      ? ez.optout === "optional"
        ? ez.optin === "optional"
          ? "optional"
          : "defaulted"
        : undefined
      : ez.optin
    : undefined;
  const isOptionalOut = ez ? (backward ? ez.optin !== undefined : ez.optout === "optional") : false;
  // The middle rung means "absence permitted, nothing supplied in its place", so an absent key contributes nothing — whatever the schema made of `undefined` is invented, not substituted. Only `optional` reaches this with a value: `defaulted` substitutes, and a schema that isn't optional-out has to keep the key.
  if (!isPresent && isOptionalOut && (optin === "optional" || (optin !== undefined && result.issues.length))) {
    return;
  }
  if (result.issues.length) {
    util.pushPrefixed(final.issues, key, result.issues);
  }

  if (!isPresent && optin === undefined) {
    if (!result.issues.length) {
      final.issues.push({
        code: "invalid_type",
        expected: "nonoptional",
        input: undefined,
        path: [key],
      });
    }
    return;
  }

  if (result.value === undefined) {
    if (isPresent || (optin === "defaulted" && !isOptionalOut)) {
      (final.value as any)[key] = undefined;
    }
  } else {
    (final.value as any)[key] = result.value;
  }
}

export type $ZodObjectConfig = { out: Record<string, unknown>; in: Record<string, unknown> };

export type $loose = {
  out: Record<string, unknown>;
  in: Record<string, unknown>;
};
export type $strict = {
  out: {};
  in: {};
};
export type $strip = {
  out: {};
  in: {};
};

export type $catchall<T extends SomeType> = {
  out: { [k: string]: core.output<T> };
  in: { [k: string]: core.input<T> };
};

export type $ZodShape = Readonly<{ [k: string]: $ZodType }>;

export interface $ZodObjectDef<out Shape extends Readonly<{ [k: string]: SomeType }> = $ZodShape> extends $ZodTypeDef {
  type: "object";
  shape: Shape;
  catchall?: $ZodType | undefined;
}

export interface $ZodObjectInternals<
  /** @ts-ignore Cast variance */
  out Shape extends Readonly<{ [k: string]: SomeType }> = $ZodShape,
  out Config extends $ZodObjectConfig = $ZodObjectConfig,
> extends _$ZodTypeInternals {
  def: $ZodObjectDef<Shape>;
  config: Config;
  isst: errors.$ZodIssueInvalidType | errors.$ZodIssueUnrecognizedKeys;
  propValues: util.PropValues;
  output: $InferObjectOutput<Shape, Config["out"]>;
  input: $InferObjectInput<Shape, Config["in"]>;
  optin?: "optional" | undefined;
  optout?: "optional" | undefined;
}
export type $ZodLooseShape = Record<string, any>;

export interface $ZodObject<
  /** @ts-ignore Cast variance */
  out Shape extends Readonly<{ [k: string]: SomeType }> = Readonly<$ZodShape>,
  out Params extends $ZodObjectConfig = $ZodObjectConfig,
> extends $ZodType<any, any, $ZodObjectInternals<Shape, Params>> {}

// one shared instance; a fresh [] per schema cost 56 bytes retained
const NO_SYMBOL_KEYS: symbol[] = [];

function normalizeDef(def: $ZodObjectDef) {
  const shape = def.shape;
  const keys = Object.keys(shape);
  const ownSymbols = Object.getOwnPropertySymbols(shape);
  const symbolKeys = ownSymbols.length ? ownSymbols : NO_SYMBOL_KEYS;
  // aliases `keys` when there are no symbols, so a string-only shape keeps one array
  const allKeys: (string | symbol)[] = symbolKeys.length ? [...keys, ...symbolKeys] : keys;
  for (const k of allKeys) {
    if (!(shape as any)[k]?._zod?.traits?.has("$ZodType")) {
      throw new Error(`Invalid element at key "${String(k)}": expected a Zod schema`);
    }
  }

  return {
    shape,
    catchall: def.catchall,
    allKeys,
    symbolKeys,
    // string-only: handleCatchall matches it against `for...in`, which never yields a symbol
    keySet: def.catchall ? new Set(keys) : undefined!,
  };
}

function handleCatchall(
  proms: Promise<any>[] | undefined,
  input: any,
  payload: ParsePayload,
  ctx: ParseContextInternal,
  def: ReturnType<typeof normalizeDef>,
  inst: $ZodObject
) {
  let unrecognized: string[] | undefined;
  const abortEarly = ctx?.abortEarly;
  const keySet = def.keySet;
  const _catchall = def.catchall!._zod;
  const t = _catchall.def.type;
  // starts at 0, not the current length: the shape phase already ran and may have aborted
  let seen = 0;
  try {
    for (const key in input) {
      if (abortEarly && payload.issues.length !== seen) {
        if (util.aborted(payload, seen)) break;
        seen = payload.issues.length;
      }
      // Must precede the __proto__ branch: a declared key is not unrecognized, even though the shape loop deliberately strips __proto__ from the parsed output.
      if (keySet.has(key)) continue;
      // In strict mode even an undeclared __proto__ is reported as unrecognized; otherwise skip it so assigning to `{}` cannot mutate the result prototype.
      if (t === "never") {
        unrecognized ??= [];
        unrecognized.push(key);
        continue;
      }
      if (key === "__proto__") continue;
      const r = _catchall.run({ value: input[key], issues: [] }, ctx);

      if (r instanceof Promise) {
        proms ??= [];
        proms.push(r.then((r) => handlePropertyResult(r, payload, key, true)));
      } else if (r.issues.length) {
        handlePropertyResult(r, payload, key, true);
      } else {
        (payload.value as any)[key] = r.value;
      }
    }
  } catch (err) {
    if (proms) silenceAsync(proms);
    throw err;
  }

  if (unrecognized) {
    payload.issues.push({
      code: "unrecognized_keys",
      keys: unrecognized,
      input,
      inst,
      // Describes the shape of the input, not the validity of the parsed value, so it never aborts. The parse still fails; the schema's own checks just get to run first, and an enclosing intersection can reconcile the key against a sibling operand.
      continue: true,
    });
  }

  return proms ? Promise.all(proms).then(() => payload) : payload;
}

function outValuesOf(schema: $ZodType): util.PrimitiveSet | undefined {
  const v = (schema._zod as { outValues?: util.PrimitiveSet | null }).outValues;
  return v === undefined ? schema._zod.values : v || undefined;
}

function outPropValuesOf(schema: $ZodType): util.PropValues | undefined {
  const v = (schema._zod as { outPropValues?: util.PropValues | null }).outPropValues;
  if (v !== undefined) return v || undefined;
  // resolve object-shaped options structurally via def.shape without bloating $ZodObject
  if (util.rawShape(schema._zod.def)) {
    const shape = (schema._zod.def as $ZodObjectDef).shape;
    const propValues: util.PropValues = {};
    for (const key of Object.keys(shape)) {
      const field = shape[key]!;
      const values = outValuesOf(field);
      if (values) {
        const s = util.own(propValues, key, new Set(values));
        if (field._zod.optout === "optional") s.add(undefined);
      }
    }
    return propValues;
  }
  return schema._zod.propValues;
}

function computeObjectPropValues(zod: $ZodObjectInternals): util.PropValues {
  const shape = zod.def.shape;
  const propValues: util.PropValues = {};
  for (const key of Object.keys(shape)) {
    const field = shape[key]!._zod;
    if (field.values) {
      const s = util.own(propValues, key, new Set(field.values));
      // An omittable slot reads back as undefined at a discriminator lookup, so it has to claim undefined: two options that can both omit the key are not discriminable on it.
      if (field.optin !== undefined) s.add(undefined);
    }
  }
  return propValues;
}

export const $ZodObject: core.$constructor<$ZodObject> = /*@__PURE__*/ core.$constructor("$ZodObject", (inst, def) => {
  // requires cast because technically $ZodObject doesn't extend
  $ZodType.init(inst, def);
  const desc = Object.getOwnPropertyDescriptor(def, "shape");
  const get = util.ownGet(desc);
  if (get !== util.shapeGetter) {
    // a cloned def carries its source's accessor, which knows the shape it answers from; adopting that keeps the clone's keys readable without running it
    const sh = get ? (get as util.ShapeGetter).raw : (def.shape ?? {});
    if (sh) util.initShape(def, sh);
  }

  util.defineLazyInternal(inst, "propValues", computeObjectPropValues);

  let value!: ReturnType<typeof normalizeDef>;
  const memo = core.globalConfig.memoizer;
  memo?.attach(inst);

  inst._zod.parse = (payload, ctx) => {
    value ??= normalizeDef(def);
    return parseObject(inst, value, memo, payload, ctx);
  };
});

function parseObject(
  inst: $ZodObject,
  value: ReturnType<typeof normalizeDef>,
  memo: $ZodMemoizer | undefined,
  payload: ParsePayload<any>,
  ctx: ParseContextInternal
) {
  const input = payload.value;
  if (!util.isObject(input)) {
    payload.issues.push({
      expected: "object",
      code: "invalid_type",
      input,
      inst,
    });
    return payload;
  }

  payload.value = memo ? memo.alloc(inst, payload, {}, ctx) : {};

  let proms: Promise<any>[] | undefined;
  const shape = value.shape;
  const abortEarly = ctx.abortEarly;
  let seen = payload.issues.length;

  const backward = ctx.direction === "backward";
  try {
    for (const key of value.allKeys) {
      if (abortEarly && payload.issues.length !== seen) {
        if (util.aborted(payload, seen)) break;
        seen = payload.issues.length;
      }
      if (key === "__proto__") continue;
      const ez = (shape as any)[key]!._zod;

      const raw = input[key];
      const isPresent = isPropPresent(input, key, raw);
      const r = ez.run({ value: isPresent ? raw : undefined, issues: [] }, ctx);
      if (r instanceof Promise) {
        proms ??= [];
        proms.push(r.then((r) => handlePropertyResult(r, payload, key, isPresent, ez, backward)));
      } else {
        handlePropertyResult(r, payload, key, isPresent, ez, backward);
      }
    }
  } catch (err) {
    if (proms) silenceAsync(proms);
    throw err;
  }

  if (!value.catchall) {
    return proms ? Promise.all(proms).then(() => payload) : payload;
  }

  return handleCatchall(proms, input, payload, ctx, value, inst);
}

function finishObjectAsync(
  payload: ParsePayload<any>,
  ctx: ParseContextInternal,
  input: any,
  r: any,
  keys: PropertyKey[],
  startIdx: number,
  firstProm: Promise<any>,
  firstIn: any,
  value: ReturnType<typeof normalizeDef>,
  inst: $ZodObject,
  catchall: $ZodType | undefined
): Promise<ParsePayload<any>> {
  if (ctx?.async === false) core.throwAsync(firstProm);
  payload.value = r;
  const shape = value.shape;
  const abortEarly = ctx?.abortEarly;
  const backward = ctx?.direction === "backward";
  let seen = payload.issues.length;
  const firstKey = keys[startIdx]!;
  const firstEz = (shape as any)[firstKey]!._zod;
  let firstIsPresent: boolean;
  try {
    firstIsPresent = isPropPresent(input, firstKey, firstIn);
  } catch (err) {
    firstProm.catch(() => {});
    throw err;
  }
  const proms: Promise<any>[] = [
    firstProm.then((res) => handlePropertyResult(res, payload, firstKey, firstIsPresent, firstEz, backward)),
  ];
  try {
    for (let j = startIdx + 1; j < keys.length; j++) {
      if (abortEarly && payload.issues.length !== seen) {
        if (util.aborted(payload, seen)) break;
        seen = payload.issues.length;
      }
      const key = keys[j]!;
      const ez = (shape as any)[key]!._zod;
      const raw = input[key];
      const isPresent = isPropPresent(input, key, raw);
      const res = ez.run({ value: isPresent ? raw : undefined, issues: [] }, ctx);
      if (res instanceof Promise) {
        proms.push(res.then((res) => handlePropertyResult(res, payload, key, isPresent, ez, backward)));
      } else {
        handlePropertyResult(res, payload, key, isPresent, ez, backward);
      }
    }
  } catch (err) {
    silenceAsync(proms);
    throw err;
  }
  if (!catchall) {
    return Promise.all(proms).then(() => payload);
  }
  return handleCatchall(proms, input, payload, ctx, value, inst) as Promise<ParsePayload<any>>;
}

function pushFieldIssues(
  payload: ParsePayload<any>,
  res: ParsePayload<any> | 0,
  key: PropertyKey,
  ctx: ParseContextInternal | undefined
): boolean {
  if (!res) {
    payload.issues.push({ code: "invalid_type", expected: "nonoptional", input: undefined, path: [key] });
    return !!ctx?.abortEarly;
  }
  const start = payload.issues.length;
  util.pushPrefixed(payload.issues, key, res.issues);
  return !!ctx?.abortEarly && util.aborted(payload, start);
}

function finishFieldChecks(
  inst: $ZodType,
  chList: checks.$ZodCheck<never>[],
  idx: number,
  ret: unknown,
  payload: ParsePayload<any>,
  ctx: ParseContextInternal
): util.MaybeAsync<ParsePayload<any>> {
  if (idx < 0) {
    if (idx === -2) {
      const canary = inst._zod.parse({ value: payload.value, issues: [] }, { ...ctx, skipChecks: true });
      if (canary instanceof Promise) {
        if (ctx.async === false) core.throwAsync(canary);
        return canary.then((c) => handleCanaryResult(inst, chList, c, payload, ctx));
      }
      return handleCanaryResult(inst, chList, canary, payload, ctx);
    }
    if (ret instanceof Promise) {
      if (ctx.async === false) core.throwAsync(ret);
      return ret.then((r) => runChecks(inst, chList, r, ctx));
    }
    return runChecks(inst, chList, ret as ParsePayload<any>, ctx);
  }
  const cont = () => {
    const hasIss = payload.issues.length > 0;
    if (hasIss) util.attachSchema(payload.issues, 0, inst);
    return runChecks(inst, chList, payload, ctx, idx + 1, hasIss && util.aborted(payload, 0));
  };
  if (ret !== undefined && ret instanceof Promise) {
    if (ctx.async === false) core.throwAsync(ret);
    return ret.then(cont);
  }
  return cont();
}

const whenKind = (w: unknown) => (w === undefined ? 0 : w === util.whenHasLength ? 1 : w === util.whenHasSize ? 2 : -1);

/** @internal Builds a monomorphic forward fast-path `zod.run` for classic schemas with 1..3 standard checks and registers its check list for `$ZodObjectJIT`. */
export function _fastCheckedRun(
  inst: $ZodType,
  zod: $ZodType["_zod"],
  defChecks: readonly checks.$ZodCheck<never>[],
  prevRun: (payload: ParsePayload<any>, ctx: ParseContextInternal) => util.MaybeAsync<ParsePayload<any>>
): void {
  if (stdChecks.has(prevRun)) return;
  const chList = (zod.traits.has("$ZodCheck") ? [inst, ...defChecks] : defChecks.slice()) as checks.$ZodCheck<never>[];
  const len = chList.length;
  if (len >= 1 && len <= 3) {
    const cz0 = chList[0]!._zod as any;
    const w0 = whenKind(cz0.def.when);
    const cz1 = len > 1 ? (chList[1]!._zod as any) : undefined;
    const w1 = cz1 ? whenKind(cz1.def.when) : 0;
    const cz2 = len > 2 ? (chList[2]!._zod as any) : undefined;
    const w2 = cz2 ? whenKind(cz2.def.when) : 0;
    if (!cz0._run && w0 >= 0 && (!cz1 || (!cz1._run && w1 >= 0)) && (!cz2 || (!cz2._run && w2 >= 0))) {
      const run = (payload: ParsePayload<any>, ctx: ParseContextInternal): util.MaybeAsync<ParsePayload<any>> => {
        if (ctx.skipChecks) return zod.parse(payload, ctx);
        if (ctx.direction === "backward") return finishFieldChecks(inst, chList, -2, undefined, payload, ctx);
        const r = zod.parse(payload, ctx);
        if (r !== payload || payload.issues.length || payload.aborted || payload.memo) {
          return finishFieldChecks(inst, chList, -1, r, payload, ctx);
        }
        let v = payload.value;
        if (w0 === 0 || (v != null && (w0 === 1 ? v.length : v.size) !== undefined)) {
          const cr = cz0.check(payload);
          if (cr !== undefined || payload.issues.length || payload.aborted) {
            return finishFieldChecks(inst, chList, 0, cr, payload, ctx);
          }
        }
        if (cz1) {
          v = payload.value;
          if (w1 === 0 || (v != null && (w1 === 1 ? v.length : v.size) !== undefined)) {
            const cr = cz1.check(payload);
            if (cr !== undefined || payload.issues.length || payload.aborted) {
              return finishFieldChecks(inst, chList, 1, cr, payload, ctx);
            }
          }
          if (cz2) {
            v = payload.value;
            if (w2 === 0 || (v != null && (w2 === 1 ? v.length : v.size) !== undefined)) {
              const cr = cz2.check(payload);
              if (cr !== undefined || payload.issues.length || payload.aborted) {
                return finishFieldChecks(inst, chList, 2, cr, payload, ctx);
              }
            }
          }
        }
        return payload;
      };
      zod.run = run;
      stdChecks.set(run, chList);
      return;
    }
  }
  stdChecks.set(prevRun, chList);
}

// out of line so wide (> 8 key) loose objects stay straight-line under TurboFan's inlining cap while copying extra keys without per-key payload allocations
function copyLooseExtra(
  input: any,
  payload: ParsePayload<any>,
  value: ReturnType<typeof normalizeDef>,
  catchall: $ZodType,
  ctx: ParseContextInternal,
  inst: $ZodObject
) {
  if (catchall._zod.run !== identityParse) return handleCatchall(undefined, input, payload, ctx, value, inst);
  const out = payload.value;
  const keySet = value.keySet;
  for (const key in input) {
    if (!keySet.has(key) && key !== "__proto__") out[key] = input[key];
  }
  return payload;
}

function generateObjectFastpass(
  inst: $ZodObject,
  value: ReturnType<typeof normalizeDef>,
  def: $ZodObjectDef,
  useMemo: boolean,
  memo: $ZodMemoizer | undefined,
  backward = false,
  slow?: unknown
) {
  const shape = def.shape as any;
  const catchall = def.catchall;
  const syms = value.symbolKeys;
  const keys = value.allKeys.includes("__proto__") ? value.allKeys.filter((k) => k !== "__proto__") : value.allKeys;
  // non-memoized all-required shapes allocate a single full object literal with exact in-object V8 shape; forward and backward semantics match whenever every field has optin === optout
  let allReq = !useMemo;
  let backOk = !backward;
  for (let i = 0; i < keys.length; i++) {
    const ez = shape[keys[i]!]?._zod;
    if (allReq && (backward ? ez?.optout : ez?.optin) !== undefined) allReq = false;
    if (backOk && ez?.optin !== ez?.optout) backOk = false;
    if (!allReq && !backOk) break;
  }
  // a symbol has no source literal, so it is read as `syms[i]` off the closed-over scope
  const scope: Record<string, any> = {
    shape,
    inst,
    syms,
    keys,
    value,
    catchall,
    finishAsync: finishObjectAsync,
    pushErr: pushFieldIssues,
  };
  if (useMemo) scope.memo = memo;
  if (catchall) scope.catchallFn = handleCatchall;
  if (slow) scope.slow = slow;
  const doc = new Doc(["payload", "ctx"], scope);

  doc.write("const input=payload.value;");
  if (slow) {
    // guard non-object, jitless, and asymmetric backward parses inline so non-recursive objects can install fastpass directly on `_zod.parse`/`_zod.run` without an `ownParse` forwarding frame
    doc.write(
      `if(!input||typeof input!=="object"||Array.isArray(input)||(ctx&&(ctx.jitless===true${backOk ? "" : '||ctx.direction==="backward"'})))return slow(payload,ctx);`
    );
  }
  const lit: string[] = [];
  const errAssign: string[] = [];
  const retR = "{payload.value=r;return payload;}";
  if (allReq) {
    if (keys.length) doc.write(`let _ap,_ai,_ain,${keys.map((_, i) => `v${i},k${i}_p`).join(",")};`);
    doc.write("L:{");
  } else {
    doc.write(useMemo ? "const r=memo.alloc(inst,payload,{},ctx);" : "const r={};");
  }
  let unrolledChecks = 0;
  let uMeta: any[] | undefined;
  const emitFieldRun = (id: string, k: string, elem: any, ez: any): string => {
    const chList = !backward && ez ? stdChecks.get(ez.run) : undefined;
    if (
      chList &&
      chList.length >= 1 &&
      chList.length <= 4 &&
      unrolledChecks + chList.length <= 32 &&
      chList.every((c) => {
        const cz = c._zod as any;
        const w = cz.def.when;
        return !cz._run && (w === undefined || w === util.whenHasLength || w === util.whenHasSize);
      }) &&
      (!memo || (memo as any)._unwrap?.(elem) !== false)
    ) {
      if (!uMeta) {
        uMeta = [];
        scope.fc = finishFieldChecks;
        scope.U = uMeta;
        scope.pr = promotedParse;
      }
      unrolledChecks += chList.length;
      const u = uMeta.length;
      uMeta.push(ez.run, elem, chList);
      scope[`p${id}`] = ez.parse;
      const steps: string[] = [];
      for (let j = 0; j < chList.length; j++) {
        const cz = chList[j]!._zod;
        scope[`c${id}_${j}`] = cz;
        const w = cz.def.when;
        const wCond =
          w === util.whenHasLength
            ? `${id}.value!=null&&${id}.value.length!==undefined&&`
            : w === util.whenHasSize
              ? `${id}.value!=null&&${id}.value.size!==undefined&&`
              : "";
        steps.push(
          `if(${wCond}((_r=c${id}_${j}.check(${id}))!==undefined||${id}.issues.length||${id}.aborted))_j=${j};`
        );
      }
      // keep per-field parse and check calls monomorphic while tracking direct child fastpass promotion and preserving `this === check._zod`
      return `const ${id}_in=input[${k}],${id}_z=shape[${k}]._zod;let ${id}={value:${id}_in,issues:[]};if(${id}_z.parse!==p${id}&&pr.get(p${id})===${id}_z.parse)p${id}=${id}_z.parse;if(_fwd&&${id}_z.parse===p${id}&&${id}_z.run===U[${u}]){let _r=p${id}(${id},ctx),_j=-1;if(_r===${id}&&!${id}.issues.length&&!${id}.aborted&&!${id}.memo){${steps.join("else ")}else _j=-2;}if(_j>-2)${id}=fc(U[${u + 1}],U[${u + 2}],_j,_r,${id},ctx);}else ${id}=${id}_z.run(${id},ctx);`;
    }
    return `const ${id}_in=input[${k}],${id}=shape[${k}]._zod.run({value:${id}_in,issues:[]},ctx);`;
  };
  const fwdSlot = doc.content.length;
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i]!;
    const id = `k${i}`;
    const k = typeof key === "symbol" ? `syms[${syms.indexOf(key)}]` : util.esc(key);
    const elem = shape[key];
    const ez = elem?._zod;
    const optin = backward
      ? ez?.optout === "optional"
        ? ez.optin === "optional"
          ? "optional"
          : "defaulted"
        : undefined
      : ez?.optin;
    const isOptionalIn = optin !== undefined;
    const isOptionalOut = backward ? ez?.optin !== undefined : ez?.optout === "optional";
    const runStmt = emitFieldRun(id, k, elem, ez);
    if (allReq) {
      // extract v_i immediately so per-field payload objects stay short-lived for V8 escape analysis and out-of-line error helpers keep wide-object bytecode under TurboFan's inlining cap
      doc.write(
        `${runStmt}if(${id} instanceof Promise){_ap=${id};_ai=${i};_ain=${id}_in;break L;}v${i}=${id}.value;${id}_p=${id}_in!==undefined||${k} in input;if(${id}.issues.length){if(pushErr(payload,${id},${k},ctx)){${id}_p=0;break L;}}else if(!${id}_p&&pushErr(payload,0,${k},ctx))break L;`
      );
      lit.push(typeof key === "symbol" ? `[${k}]:v${i}` : `${k}:v${i}`);
      errAssign.push(`if(${id}_p)r[${k}]=v${i};`);
      continue;
    }
    doc.write(
      `${runStmt}if(${id} instanceof Promise)return finishAsync(payload,ctx,input,r,keys,${i},${id},${id}_in,value,inst,catchall);`
    );
    const isPresent = `(${id}_in!==undefined||${k} in input)`;
    if (isOptionalIn && isOptionalOut) {
      const assign = optin === "optional" ? `${id}_p` : `${id}.value!==undefined||${id}_p`;
      doc.write(
        `const ${id}_p=${isPresent};if(!${id}.issues.length||${id}_p){if(${id}.issues.length&&pushErr(payload,${id},${k},ctx))${retR}if(${assign})r[${k}]=${id}.value;}`
      );
    } else if (!isOptionalIn) {
      doc.write(
        `const ${id}_p=${isPresent};if(${id}.issues.length){if(pushErr(payload,${id},${k},ctx))${retR}}else if(!${id}_p&&pushErr(payload,0,${k},ctx))${retR}if(${id}_p)r[${k}]=${id}.value;`
      );
    } else {
      doc.write(`if(${id}.issues.length&&pushErr(payload,${id},${k},ctx))${retR}`);
      if (optin === "defaulted") {
        doc.write(`r[${k}]=${id}.value;`);
      } else {
        doc.write(`if(${id}.value!==undefined||${isPresent})r[${k}]=${id}.value;`);
      }
    }
  }

  if (uMeta) {
    doc.content.splice(fwdSlot, 0, 'const _fwd=!!ctx&&!ctx.skipChecks&&ctx.direction!=="backward";');
  }
  // inline <= 8 declared string keys on valid strict parses so inputs with no extra keys skip Set.has and handleCatchall; inline identity catchalls (looseObject / catchall(any|unknown)) so extra keys copy without per-key payload allocations
  const callCatchall = catchall ? "return catchallFn(undefined,input,payload,ctx,value,inst);" : "return payload;";
  let catchallTail = callCatchall;
  if (catchall && catchall._zod.def.type === "never") {
    const strKeys = keys.filter((k): k is string => typeof k === "string");
    if (strKeys.length <= 8) {
      const check = strKeys.length ? `if(${strKeys.map((k) => `_k!==${util.esc(k)}`).join("&&")})` : "";
      catchallTail = `for(const _k in input){${check}${callCatchall}}return payload;`;
    }
  } else if (catchall && catchall._zod.run === identityParse) {
    const strKeys = keys.filter((k): k is string => typeof k === "string");
    if (strKeys.length <= 8) {
      scope.idParse = identityParse;
      const skip = [...strKeys, "__proto__"].map((k) => `_k!==${util.esc(k)}`).join("&&");
      catchallTail = `if(catchall._zod.run===idParse){const _o=payload.value;for(const _k in input){if(${skip})_o[_k]=input[_k];}return payload;}${callCatchall}`;
    } else {
      scope.copyLoose = copyLooseExtra;
      catchallTail = "return copyLoose(input,payload,value,catchall,ctx,inst);";
    }
  }

  if (allReq) {
    doc.write("}");
    doc.write(
      `if(${keys.length ? "!_ap&&" : ""}!payload.issues.length){payload.value={${lit.join(",")}};${catchallTail}}`
    );
    doc.write(`const r={};${errAssign.join("")}`);
    if (keys.length) doc.write("if(_ap)return finishAsync(payload,ctx,input,r,keys,_ai,_ap,_ain,value,inst,catchall);");
    doc.write(`payload.value=r;${callCatchall}`);
  } else {
    doc.write(
      catchallTail !== callCatchall
        ? `payload.value=r;if(!payload.issues.length){${catchallTail}}${callCatchall}`
        : `payload.value=r;${callCatchall}`
    );
  }
  // closing `shape` in is what pays: turbofan specializes the parser against that one shape object, so every `shape[k]._zod.run` folds to a known callee. as a parameter it stays a generic load and measures 13% slower even with the forwarding frame gone
  fastpassBackOk = backOk;
  return doc.compile() as (payload: any, ctx: any) => any;
}

let fastpassBackOk = false;

export const $ZodObjectJIT: core.$constructor<$ZodObject> = /*@__PURE__*/ core.$constructor(
  "$ZodObjectJIT",
  (inst, def) => {
    // requires cast because technically $ZodObject doesn't extend
    $ZodObject.init(inst, def);

    const memo = core.globalConfig.memoizer;
    const fastEnabled = !core.globalConfig.jitless && util.allowsEval.value;
    let value!: ReturnType<typeof normalizeDef>;
    let fastpass: ReturnType<typeof generateObjectFastpass> | false | undefined;
    let backFastpass: ReturnType<typeof generateObjectFastpass> | undefined;

    const ownParse = (payload: ParsePayload<any>, ctx: ParseContextInternal) => {
      value ??= normalizeDef(def);
      const input = payload.value;
      if (util.isObject(input) && fastEnabled && ctx?.jitless !== true) {
        // delegate Object.prototype shape keys to parseObject so the JIT fastpath pays nothing for normal objects
        if (fastpass === undefined) {
          if (value.allKeys.some((k) => k !== "__proto__" && typeof k === "string" && k in Object.prototype)) {
            fastpass = false;
          } else {
            const direct = inst._zod.parse === ownParse;
            fastpass = generateObjectFastpass(
              inst,
              value,
              def,
              !!(memo && !direct),
              memo,
              false,
              direct ? ownParse : undefined
            );
            if (fastpassBackOk) backFastpass = fastpass;
            if (direct) {
              inst._zod.parse = fastpass;
              if (inst._zod.run === ownParse) inst._zod.run = fastpass;
              else promotedParse.set(ownParse, fastpass);
            }
          }
        }
        if (fastpass) {
          if (ctx?.direction !== "backward") return fastpass(payload, ctx);
          if (!backFastpass)
            backFastpass = generateObjectFastpass(
              inst,
              value,
              def,
              !!(memo && inst._zod.parse !== ownParse && inst._zod.parse !== fastpass),
              memo,
              true
            );
          return backFastpass(payload, ctx);
        }
      }

      return parseObject(inst, value, memo, payload, ctx);
    };
    inst._zod.parse = ownParse;
  }
);

/////////////////////////////////////////
/////////////////////////////////////////
//////////                    ///////////
//////////      $ZodUnion      //////////
//////////                    ///////////
/////////////////////////////////////////
/////////////////////////////////////////
// core.output/core.input already distribute over unions
export type $InferUnionOutput<T extends SomeType> = core.output<T>;
export type $InferUnionInput<T extends SomeType> = core.input<T>;
export interface $ZodUnionDef<out Options extends readonly SomeType[] = readonly $ZodType[]> extends $ZodTypeDef {
  type: "union";
  options: Options;
  inclusive?: boolean;
}

type IsOptionalIn<T extends SomeType> = T extends OptionalInSchema ? true : false;
type IsOptionalOut<T extends SomeType> = T extends OptionalOutSchema ? true : false;

export interface $ZodUnionInternals<out T extends readonly SomeType[] = readonly $ZodType[]>
  extends _$ZodTypeInternals {
  def: $ZodUnionDef<T>;
  isst: errors.$ZodIssueInvalidUnion;
  pattern: T[number]["_zod"]["pattern"];
  values: T[number]["_zod"]["values"]; //GetValues<T[number]>;
  output: $InferUnionOutput<T[number]>;
  input: $InferUnionInput<T[number]>;
  // if any element in the union is optional, then the union is optional
  optin: IsOptionalIn<T[number]> extends false ? "optional" | "defaulted" | undefined : "optional" | "defaulted";
  optout: IsOptionalOut<T[number]> extends false ? "optional" | undefined : "optional";
}

export interface $ZodUnion<T extends readonly SomeType[] = readonly $ZodType[]>
  extends $ZodType<any, any, $ZodUnionInternals<T>> {
  _zod: $ZodUnionInternals<T>;
}

// attach no-op rejection handlers to discarded pending promises
function silenceAsync(results: readonly unknown[]) {
  for (const r of results) {
    if (r instanceof Promise) r.catch(() => {});
  }
}

function handleUnionResults(results: ParsePayload[], final: ParsePayload, inst: $ZodUnion, ctx?: ParseContext) {
  for (const result of results) {
    if (result.issues.length === 0) {
      final.value = result.value;
      if (result.memo) final.memo = true;
      return final;
    }
  }

  let matched = results.filter((r) => !util.aborted(r));
  // failing that, an option only checks rejected still matched the input's type
  if (!matched.length) {
    matched = results.filter((r) => !r.aborted && r.issues.every((iss) => iss.continue !== undefined));
  }
  if (matched.length === 1) {
    const m = matched[0]!;
    if (!final.issues.length) return m;
    final.value = m.value;
    if (m.memo) final.memo = true;
    for (const iss of m.issues) final.issues.push(iss);
    return final;
  }

  return pushUnionIssues(results, final, inst, ctx);
}

// structural equality, capped in depth since an issue can carry its input
function sameIssue(x: any, y: any, depth = 16): boolean {
  if (x === y) return true;
  if (!depth || !x || !y || typeof x !== "object" || typeof y !== "object") return false;
  if (Array.isArray(x)) {
    if (!Array.isArray(y) || x.length !== y.length) return false;
    for (let i = 0; i < x.length; i++) if (!sameIssue(x[i], y[i], depth - 1)) return false;
    return true;
  }
  const keys = Object.keys(x);
  if (keys.length !== Object.keys(y).length) return false;
  for (const k of keys) if (!sameIssue(x[k], y[k], depth - 1)) return false;
  return true;
}

// an issue every option reports is reported once, beside the union, so options sharing a child don't each carry its errors; if an option is left with nothing else, it is the closest match and the shared issues alone explain the failure
function pushUnionIssues(
  results: ParsePayload[],
  final: ParsePayload,
  inst: $ZodUnion,
  ctx?: ParseContext
): ParsePayload {
  const lists = results.map((result) => util.finalizeIssues(result.issues, ctx));
  const shared: errors.$ZodRawIssue[] = [];
  let matched: Set<errors.$ZodIssue> | undefined;
  // a shared issue is necessarily among the first option's
  const list0 = lists[0];
  if (list0) {
    // bucket long lists by path so shared detection stays linear instead of quadratic
    const useBuckets = lists.length > 1 && lists.some((list) => list.length > 15);
    let symIds: Map<symbol, number> | undefined;
    // distinguish distinct symbols with per-call ids so Symbol() keys don't collide into one bucket
    const getPathKey = (iss: errors.$ZodIssue): string =>
      iss.path
        .map((seg) => {
          if (typeof seg !== "symbol") return String(seg);
          symIds ??= new Map();
          let id = symIds.get(seg);
          if (id === undefined) {
            id = symIds.size;
            symIds.set(seg, id);
          }
          return `\x01${id}`;
        })
        .join("\0");
    // only options 1..n-1 are probed against list0, so option 0 needs no bucket map
    const buckets: Array<errors.$ZodIssue[] | Record<string, errors.$ZodIssue[]>> = useBuckets
      ? lists.map((list, idx) => {
          if (idx === 0) return list;
          const map: Record<string, errors.$ZodIssue[]> = Object.create(null);
          for (const iss of list) {
            const key = getPathKey(iss);
            if (map[key]) map[key].push(iss);
            else map[key] = [iss];
          }
          return map;
        })
      : lists;
    const hits: errors.$ZodIssue[] = new Array(buckets.length - 1);
    for (let i = 0; i < list0.length; i++) {
      const iss = list0[i]!;
      const key = useBuckets ? getPathKey(iss) : "";
      let allFound = true;
      for (let o = 1; o < buckets.length; o++) {
        const list = useBuckets
          ? (buckets[o] as Record<string, errors.$ZodIssue[]>)[key]
          : (buckets[o] as errors.$ZodIssue[]);
        let hit: errors.$ZodIssue | undefined;
        if (list) {
          for (const other of list) {
            if (other.message === iss.message && sameIssue(other, iss)) {
              hit = other;
              break;
            }
          }
        }
        if (!hit) {
          allFound = false;
          break;
        }
        hits[o - 1] = hit;
      }
      if (!allFound) continue;
      matched ??= new Set();
      for (let o = 0; o < hits.length; o++) matched.add(hits[o]!);
      matched.add(iss);
      // already finalized, so an error map runs once per issue; the abort flag still has to reach the parent
      shared.push({ ...iss, continue: results[0]!.issues[i]!.continue } as errors.$ZodRawIssue);
    }
  }
  const own = matched ? lists.map((list) => list.filter((iss) => !matched!.has(iss))) : lists;
  if (own.every((list) => list.length))
    final.issues.push({ code: "invalid_union", input: final.value, inst, errors: own });
  // loop-push to avoid argument-list stack overflow on large shared issue lists
  for (const iss of shared) final.issues.push(iss);
  return final;
}

export const $ZodUnion: core.$constructor<$ZodUnion> = /*@__PURE__*/ core.$constructor("$ZodUnion", (inst, def) => {
  $ZodType.init(inst, def);

  util.defineLazyInternal(inst, "optin", (zod) =>
    zod.def.options.some((o) => o._zod.optin === "defaulted")
      ? "defaulted"
      : zod.def.options.some((o) => o._zod.optin !== undefined)
        ? "optional"
        : undefined
  );

  util.defineLazyInternal(inst, "optout", (zod) =>
    zod.def.options.some((o) => o._zod.optout === "optional") ? "optional" : undefined
  );

  util.defineLazyInternal(inst, "values", (zod) => {
    if (zod.def.options.every((o) => o._zod.values)) {
      return new Set<util.Primitive>(zod.def.options.flatMap((option) => Array.from(option._zod.values!)));
    }
    return undefined;
  });

  util.defineLazyInternal(inst, "outValues", (zod) => {
    const sets = zod.def.options.map(outValuesOf);
    return sets.every(Boolean) ? new Set<util.Primitive>(sets.flatMap((v) => Array.from(v!))) : null;
  });

  util.defineLazyInternal(inst, "pattern", (zod) => {
    if (zod.def.options.every((o) => o._zod.pattern)) {
      const patterns = zod.def.options.map((o) => o._zod.pattern);
      return new RegExp(`^(${patterns.map((p) => util.cleanRegex(p!.source)).join("|")})$`);
    }
    return undefined;
  });

  const opts = def.options;
  const first = opts.length === 1 ? opts[0]._zod.run : null;

  inst._zod.parse = (payload, ctx) => {
    if (first) {
      return first(payload, ctx);
    }
    let async = false;

    let results: util.MaybeAsync<ParsePayload>[] | undefined;
    try {
      for (let i = 0; i < opts.length; i++) {
        const result = opts[i]._zod.run(
          {
            value: payload.value,
            issues: [],
          },
          ctx
        );
        if (result instanceof Promise) {
          results ??= [];
          results.push(result);
          async = true;
        } else if (result.issues.length === 0) {
          if (!async) {
            payload.value = result.value;
            if (result.memo) payload.memo = true;
            return payload;
          }
          results!.push(result);
          break;
        } else {
          results ??= [];
          results.push(result);
        }
      }
    } catch (err) {
      if (async && results) silenceAsync(results);
      throw err;
    }

    if (!async) return handleUnionResults((results ?? []) as ParsePayload[], payload, inst, ctx);
    return Promise.all(results!).then((results) => {
      return handleUnionResults(results as ParsePayload[], payload, inst, ctx);
    });
  };
});

function handleExclusiveUnionResults(
  results: ParsePayload[],
  final: ParsePayload,
  inst: $ZodUnion,
  ctx?: ParseContext
) {
  let matchIdx = -1;
  let matches: number[] | undefined;
  for (let i = 0; i < results.length; i++) {
    if (results[i]!.issues.length === 0) {
      if (matchIdx === -1) matchIdx = i;
      else if (!matches) matches = [matchIdx, i];
      else matches.push(i);
    }
  }

  if (matches) {
    // Multiple matches - exclusive union failure
    final.issues.push({
      code: "invalid_union",
      input: final.value,
      inst,
      errors: [],
      inclusive: false,
      matches,
    });
    return final;
  }

  if (matchIdx !== -1) {
    const winner = results[matchIdx]!;
    final.value = winner.value;
    if (winner.memo) final.memo = true;
    return final;
  }

  // No matches - same as regular union
  return pushUnionIssues(results, final, inst, ctx);
}

export interface $ZodXorInternals<out T extends readonly SomeType[] = readonly $ZodType[]>
  extends $ZodUnionInternals<T> {}

export interface $ZodXor<T extends readonly SomeType[] = readonly $ZodType[]>
  extends $ZodType<any, any, $ZodXorInternals<T>> {
  _zod: $ZodXorInternals<T>;
}

export const $ZodXor: core.$constructor<$ZodXor> = /*@__PURE__*/ core.$constructor("$ZodXor", (inst, def) => {
  $ZodUnion.init(inst, def);
  def.inclusive = false;

  const opts = def.options;
  const first = opts.length === 1 ? opts[0]._zod.run : null;

  inst._zod.parse = (payload, ctx) => {
    if (first) {
      return first(payload, ctx);
    }
    let async = false;
    let winner: ParsePayload | undefined;
    let matchIdx = -1;
    let matches: number[] | undefined;
    let results: util.MaybeAsync<ParsePayload>[] | undefined;
    try {
      for (let i = 0; i < opts.length; i++) {
        const result = opts[i]!._zod.run(
          {
            value: payload.value,
            issues: [],
          },
          ctx
        );
        if (result instanceof Promise) {
          if (!async) {
            async = true;
            if (!results) {
              // backfill prior sync slots once a match already happened (0-match pushUnionIssues is unreachable)
              results = new Array(i);
              for (let j = 0; j < i; j++) {
                results[j] = j === matchIdx ? winner! : { value: undefined, issues: [0 as any] };
              }
              if (matches) {
                for (let j = 0; j < matches.length; j++) {
                  const idx = matches[j]!;
                  if (idx !== matchIdx) results[idx] = { value: undefined, issues: [] };
                }
              }
            }
          }
          results!.push(result);
        } else if (async) {
          results!.push(result);
        } else if (result.issues.length === 0) {
          if (matchIdx === -1) {
            matchIdx = i;
            winner = result;
            results = undefined;
          } else {
            if (!matches) matches = [matchIdx, i];
            else matches.push(i);
          }
        } else if (matchIdx === -1) {
          if (!results) results = [];
          results.push(result);
        }
      }
    } catch (err) {
      if (async && results) silenceAsync(results);
      throw err;
    }

    if (async) {
      return Promise.all(results!).then((results) => {
        return handleExclusiveUnionResults(results as ParsePayload[], payload, inst, ctx);
      });
    }
    if (matches) {
      payload.issues.push({
        code: "invalid_union",
        input: payload.value,
        inst,
        errors: [],
        inclusive: false,
        matches,
      });
      return payload;
    }
    if (winner) {
      payload.value = winner.value;
      if (winner.memo) payload.memo = true;
      return payload;
    }
    return pushUnionIssues((results ?? []) as ParsePayload[], payload, inst, ctx);
  };
});

//////////////////////////////////////////////////////
//////////////////////////////////////////////////////
//////////                                  //////////
//////////      $ZodDiscriminatedUnion      //////////
//////////                                  //////////
//////////////////////////////////////////////////////
//////////////////////////////////////////////////////

export interface $ZodDiscriminatedUnionDef<
  out Options extends readonly SomeType[] = readonly $ZodType[],
  out Disc extends string = string,
> extends $ZodUnionDef<Options> {
  discriminator: Disc;
  unionFallback?: boolean;
}

export interface $ZodDiscriminatedUnionInternals<
  out Options extends readonly SomeType[] = readonly $ZodType[],
  out Disc extends string = string,
> extends $ZodUnionInternals<Options> {
  def: $ZodDiscriminatedUnionDef<Options, Disc>;
  propValues: util.PropValues;
  bag: util.LoosePartial<{
    optionsMap: Map<util.Primitive, $ZodType | null>;
  }>;
}

/** The discriminator values a member of `Options` can declare. An omittable discriminator contributes `undefined`, matching what `propValues` claims for it. */
export type $DiscriminatorValue<Options extends readonly SomeType[], Disc extends string> = {
  [I in keyof Options]: Options[I] extends { _zod: { output: infer Out } }
    ? Disc extends keyof Out
      ? Out[Disc]
      : never
    : never;
}[number];

/** The member of `Options` that declares `V`. */
export type $DiscriminatedOption<Options extends readonly SomeType[], Disc extends string, V> = {
  [I in keyof Options]: Options[I] extends { _zod: { output: infer Out } }
    ? Disc extends keyof Out
      ? V extends Out[Disc]
        ? Options[I]
        : never
      : never
    : never;
}[number];

/** Returns the option whose discriminator claims `value`, or throws if ambiguous. */
export function getDiscriminatedOption<
  Options extends readonly SomeType[],
  Disc extends string,
  const V extends $DiscriminatorValue<Options, Disc>,
>(union: $ZodDiscriminatedUnion<Options, Disc>, value: V): $DiscriminatedOption<Options, Disc, V> {
  const internals = union._zod;
  let map = internals.bag.optionsMap;
  if (!map) {
    map = discriminatorMap(internals.def);
    internals.bag.optionsMap = map;
  }
  const option = map.get(value as util.Primitive);
  if (option === null) throw new Error(`Ambiguous discriminator value "${String(value)}"`);
  return option as any;
}

function discriminatorMap(def: $ZodDiscriminatedUnionDef<readonly SomeType[]>): Map<util.Primitive, $ZodType | null> {
  const map = new Map<util.Primitive, $ZodType | null>();
  for (const option of def.options as readonly $ZodType[]) {
    const values = option._zod.propValues?.[def.discriminator];
    if (!values || values.size === 0)
      throw new Error(`Invalid discriminated union option at index "${def.options.indexOf(option)}"`);
    for (const value of values) {
      if (map.has(value)) {
        if (value !== undefined) throw new Error(`Duplicate discriminator value "${String(value)}"`);
        // keep the collision marked so a later member cannot reclaim it
        map.set(value, null);
      } else {
        map.set(value, option);
      }
    }
  }
  return map;
}

function backDiscriminatorMap(
  def: $ZodDiscriminatedUnionDef<readonly SomeType[]>
): Map<util.Primitive, $ZodType | null> | null {
  const map = new Map<util.Primitive, $ZodType | null>();
  for (const option of def.options as readonly $ZodType[]) {
    const values = outPropValuesOf(option)?.[def.discriminator];
    // an option with unbounded output discriminator values can match any tag on encode
    if (!values || values.size === 0) return null;
    for (const value of values) {
      map.set(value, map.has(value) ? null : option);
    }
  }
  return map;
}

export interface $ZodDiscriminatedUnion<
  Options extends readonly SomeType[] = readonly $ZodType[],
  Disc extends string = string,
> extends $ZodType {
  _zod: $ZodDiscriminatedUnionInternals<Options, Disc>;
}

export const $ZodDiscriminatedUnion: core.$constructor<$ZodDiscriminatedUnion> =
  /*@__PURE__*/
  core.$constructor("$ZodDiscriminatedUnion", (inst, def) => {
    def.inclusive = false;

    $ZodUnion.init(inst, def);

    const _super = inst._zod.parse;
    util.defineLazyInternal(inst, "propValues", (zod) => {
      const propValues: util.PropValues = {};
      let undefinedCount = 0;
      for (const option of zod.def.options) {
        const pv = option._zod.propValues;
        if (!pv || Object.keys(pv).length === 0)
          throw new Error(`Invalid discriminated union option at index "${zod.def.options.indexOf(option)}"`);
        if (pv[zod.def.discriminator]?.has(undefined)) undefinedCount++;
        for (const [k, v] of Object.entries(pv!)) {
          if (!Object.prototype.hasOwnProperty.call(propValues, k)) {
            util.assignProp(propValues, k, new Set());
          }
          for (const val of v) {
            propValues[k].add(val);
          }
        }
      }
      if (!zod.def.unionFallback && undefinedCount > 1) propValues[zod.def.discriminator]?.delete(undefined);
      return propValues;
    });

    util.defineLazyInternal(inst, "outPropValues", (zod) => {
      const opts = zod.def.options;
      const first = opts.length ? outPropValuesOf(opts[0]!) : undefined;
      if (!first) return null;
      const propValues: util.PropValues = {};
      for (const [k, v] of Object.entries(first)) {
        if (v.size) util.assignProp(propValues, k, new Set(v));
      }
      for (let i = 1; i < opts.length; i++) {
        const pv = outPropValuesOf(opts[i]!);
        if (!pv) return null;
        for (const k of Object.keys(propValues)) {
          const vals = pv[k];
          if (!vals || !vals.size) delete propValues[k];
          else for (const val of vals) propValues[k].add(val);
        }
      }
      return propValues;
    });

    // Checked now rather than in the lookup map below, so an option that lacks the discriminator fails at the `discriminatedUnion` call instead of on the first object parsed. Options whose shape cannot be enumerated without resolving it — pipes and lazies — are left to the map.
    def.options.forEach((option, i) => {
      const propShape = util.rawShape(option._zod.def);
      if (propShape && !Object.prototype.hasOwnProperty.call(propShape, def.discriminator)) {
        throw new Error(`Invalid discriminated union option at index "${i}"`);
      }
    });

    const discKey = def.discriminator;
    let discMap: Map<util.Primitive, $ZodType | null> | undefined;
    let backDiscMap: Map<util.Primitive, $ZodType | null> | null | undefined;

    inst._zod.parse = (payload, ctx) => {
      const input = payload.value;
      if (!util.isObject(input)) {
        payload.issues.push({
          code: "invalid_type",

          expected: "object",
          input,
          inst,
        });
        return payload;
      }

      if (!discMap) discMap = discriminatorMap(def);
      const map = discMap;
      const raw = input[discKey];
      const value =
        raw !== undefined &&
        (raw !== (Object.prototype as any)[discKey] || Object.prototype.hasOwnProperty.call(input, discKey))
          ? raw
          : undefined;
      if (ctx.direction === "backward") {
        if (backDiscMap === undefined) backDiscMap = backDiscriminatorMap(def);
        const opt = backDiscMap?.get(value as util.Primitive);
        if (opt) return opt._zod.run(payload, ctx) as any;
        return _super(payload, ctx);
      }

      const opt = map.get(value as util.Primitive);
      if (opt) {
        return opt._zod.run(payload, ctx) as any;
      }

      if (def.unionFallback) {
        return _super(payload, ctx);
      }

      // no matching discriminator
      payload.issues.push({
        code: "invalid_union",
        errors: [],
        note: "No matching discriminator",
        discriminator: discKey,
        options: Array.from(map.keys()).filter((value) => map.get(value) !== null),
        input,
        path: [def.discriminator],
        inst,
      });

      return payload;
    };
  });

////////////////////////////////////////////////
////////////////////////////////////////////////
//////////                            //////////
//////////      $ZodIntersection      //////////
//////////                            //////////
////////////////////////////////////////////////
////////////////////////////////////////////////

export interface $ZodIntersectionDef<out Left extends SomeType = $ZodType, out Right extends SomeType = $ZodType>
  extends $ZodTypeDef {
  type: "intersection";
  left: Left;
  right: Right;
  independentKeys?: boolean | undefined;
}

export interface $ZodIntersectionInternals<out A extends SomeType = $ZodType, out B extends SomeType = $ZodType>
  extends _$ZodTypeInternals {
  // $ZodTypeInternals<core.output<A> & core.output<B>, core.input<A> & core.input<B>>
  def: $ZodIntersectionDef<A, B>;
  isst: never;
  optin: A["_zod"]["optin"] | B["_zod"]["optin"];
  optout: A["_zod"]["optout"] | B["_zod"]["optout"];
  output: core.output<A> & core.output<B>;
  input: core.input<A> & core.input<B>;
}

export interface $ZodIntersection<A extends SomeType = $ZodType, B extends SomeType = $ZodType> extends $ZodType {
  _zod: $ZodIntersectionInternals<A, B>;
}

export const $ZodIntersection: core.$constructor<$ZodIntersection> = /*@__PURE__*/ core.$constructor(
  "$ZodIntersection",
  (inst, def) => {
    $ZodType.init(inst, def);

    inst._zod.parse = (payload, ctx) => {
      const input = payload.value;
      const left = def.left._zod.run({ value: input, issues: [] }, ctx);
      let right: util.MaybeAsync<ParsePayload>;
      try {
        right = def.right._zod.run({ value: input, issues: [] }, ctx);
      } catch (err) {
        if (left instanceof Promise) left.catch(() => {});
        throw err;
      }
      if (left instanceof Promise || right instanceof Promise) {
        return Promise.all([left, right]).then(([left, right]) => {
          return handleIntersectionResults(payload, left, right, def.independentKeys);
        });
      }

      return handleIntersectionResults(payload, left, right, def.independentKeys);
    };
  }
);

const MERGE_FAIL = /*@__PURE__*/ Symbol();
let _mergeErrPath: (string | number)[] | undefined;

function mergeValuesInner(a: any, b: any, open?: unknown[], depth = 0): any {
  if (a === b || (Number.isNaN(a) && Number.isNaN(b))) {
    return a;
  }
  if (a instanceof Date && b instanceof Date) {
    const ta = a.getTime();
    const tb = b.getTime();
    if (ta === tb || (Number.isNaN(ta) && Number.isNaN(tb))) return a;
  }
  const isObj = util.isPlainObject(a) && util.isPlainObject(b);
  if (!isObj && (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length)) {
    _mergeErrPath = [];
    return MERGE_FAIL;
  }
  // a pair already open is a cycle, closed by its output in progress
  if (open) for (let i = 0; i < depth; i += 3) if (open[i] === a && open[i + 1] === b) return open[i + 2];
  const merged: any = isObj ? { ...a, ...b } : Array(a.length);
  if (open) {
    open[depth] = a;
    open[depth + 1] = b;
    open[depth + 2] = merged;
  }
  if (isObj) {
    if (Object.prototype.hasOwnProperty.call(merged, "__proto__")) delete merged.__proto__;
    for (const key in a) {
      // short-circuit disjoint keys before hasOwnProperty / propertyIsEnumerable
      if (
        key === "__proto__" ||
        !(key in b) ||
        !Object.prototype.hasOwnProperty.call(a, key) ||
        !Object.prototype.propertyIsEnumerable.call(b, key)
      ) {
        continue;
      }
      const x = a[key];
      const y = b[key];
      if (x === y) {
        merged[key] = x;
        continue;
      }
      if (!open && x !== null && typeof x === "object") open = [a, b, merged];
      const sharedValue = mergeValuesInner(x, y, open, depth + 3);
      if (sharedValue === MERGE_FAIL) {
        _mergeErrPath!.unshift(key);
        return MERGE_FAIL;
      }
      merged[key] = sharedValue;
    }
  } else {
    const len = (a as any[]).length;
    for (let i = 0; i < len; i++) {
      const x = a[i];
      const y = b[i];
      if (x === y) {
        merged[i] = x;
        continue;
      }
      if (!open && x !== null && typeof x === "object") open = [a, b, merged];
      const sharedValue = mergeValuesInner(x, y, open, depth + 3);
      if (sharedValue === MERGE_FAIL) {
        _mergeErrPath!.unshift(i);
        return MERGE_FAIL;
      }
      merged[i] = sharedValue;
    }
  }
  return merged;
}

export function mergeValues(
  a: any,
  b: any,
  // the pairs open above and their outputs as triples up to `depth`, made once a shared key holds objects
  open?: unknown[],
  depth = 0
): { valid: true; data: any } | { valid: false; mergeErrorPath: (string | number)[] } {
  const res = mergeValuesInner(a, b, open, depth);
  if (res === MERGE_FAIL) {
    const mergeErrorPath = _mergeErrPath!;
    _mergeErrPath = undefined;
    return { valid: false, mergeErrorPath };
  }
  return { valid: true, data: res };
}

function handleIntersectionResults(
  result: ParsePayload,
  left: ParsePayload,
  right: ParsePayload,
  independentKeys?: boolean
): ParsePayload {
  if (left.issues.length || right.issues.length) {
    if (independentKeys) {
      for (const iss of left.issues) result.issues.push(iss);
      for (const iss of right.issues) result.issues.push(iss);
    } else {
      // Track which side(s) reject each key. A key rejection is reported only when BOTH sides reject it, so a key owned by one branch survives the other's key schema. strictObject reports these as unrecognized_keys; a record with an open key schema reports one invalid_key per key.
      const unrecKeys = new Map<string, { l?: true; r?: true; u?: true }>();
      let unrecIssue: errors.$ZodRawIssue | undefined;
      const keyIssues = new Map<string, errors.$ZodRawIssue>();

      const collect = (iss: errors.$ZodRawIssue, side: "l" | "r"): boolean => {
        let keys: string[];
        if (iss.code === "unrecognized_keys" && !iss.path?.length) {
          unrecIssue ??= iss;
          keys = iss.keys as string[];
        } else if (iss.code === "invalid_key" && iss.origin === "record" && iss.path?.length === 1) {
          const k = String(iss.path[0]);
          if (!keyIssues.has(k)) keyIssues.set(k, iss);
          keys = [k];
        } else {
          return false;
        }
        for (const k of keys) {
          let flags = unrecKeys.get(k);
          if (!flags) {
            flags = {};
            unrecKeys.set(k, flags);
          }
          flags[side] = true;
          // `u` marks the keys the reported unrecognized_keys issue lists
          if (iss === unrecIssue) flags.u = true;
        }
        return true;
      };

      for (const iss of left.issues) {
        if (!collect(iss, "l")) result.issues.push(iss);
      }

      for (const iss of right.issues) {
        if (!collect(iss, "r")) result.issues.push(iss);
      }

      // Report only keys rejected by BOTH sides
      const aggregated: string[] = [];
      const rejected: errors.$ZodRawIssue[] = [];
      for (const [k, f] of unrecKeys) {
        if (!f.l || !f.r) continue;
        if (f.u) aggregated.push(k);
        else if (keyIssues.has(k)) rejected.push(keyIssues.get(k)!);
      }
      if (aggregated.length) result.issues.push({ ...unrecIssue!, keys: aggregated });
      for (const iss of rejected) result.issues.push(iss);
    }
  }

  const merged = mergeValuesInner(left.value, right.value);

  if (merged === MERGE_FAIL) {
    const mergeErrorPath = _mergeErrPath!;
    _mergeErrPath = undefined;
    if (util.aborted(result)) return result;
    throw new Error(`Unmergable intersection. Error path: ` + `${JSON.stringify(mergeErrorPath)}`);
  }

  result.value = merged;
  return result;
}

/////////////////////////////////////////
/////////////////////////////////////////
//////////                     //////////
//////////      $ZodTuple      //////////
//////////                     //////////
/////////////////////////////////////////
/////////////////////////////////////////

export interface $ZodTupleDef<
  T extends util.TupleItems = readonly $ZodType[],
  Rest extends SomeType | null = $ZodType | null,
> extends $ZodTypeDef {
  type: "tuple";
  items: T;
  rest: Rest;
}

export type $InferTupleInputType<T extends util.TupleItems, Rest extends SomeType | null> = Rest extends SomeType
  ? [...TupleInputTypeWithOptionals<T>, ...core.input<Rest>[]]
  : TupleInputTypeWithOptionals<T>;
type TupleInputTypeNoOptionals<T extends readonly any[]> = {
  -readonly [k in keyof T]: core.input<T[k]>;
};
type TupleInputTypeAllOptionals<T extends readonly any[], Acc extends any[] = []> = T extends readonly [
  infer A,
  infer B,
  infer C,
  infer D,
  ...infer Rest,
]
  ? TupleInputTypeAllOptionals<Rest, [...Acc, core.input<A>?, core.input<B>?, core.input<C>?, core.input<D>?]>
  : T extends readonly [infer A, ...infer Rest]
    ? TupleInputTypeAllOptionals<Rest, [...Acc, core.input<A>?]>
    : Acc;
type TupleInputTail1<T extends readonly any[], Acc extends any[] = []> = T extends readonly [
  ...infer Prefix,
  infer Tail extends SomeType,
]
  ? Tail["_zod"]["optin"] extends "optional" | "defaulted"
    ? TupleInputTail1<Prefix, [core.input<Tail>?, ...Acc]>
    : [...TupleInputTypeNoOptionals<T>, ...Acc]
  : Acc;
// 4-way chunked tail recursion cuts intermediate tuple slices ~4x and lifts the TS2589 ceiling past 46 items
type TupleInputTail4<T extends readonly any[], Acc extends any[] = []> = T extends readonly [
  ...infer Prefix,
  infer A extends SomeType,
  infer B extends SomeType,
  infer C extends SomeType,
  infer D extends SomeType,
]
  ? D["_zod"]["optin"] extends "optional" | "defaulted"
    ? C["_zod"]["optin"] extends "optional" | "defaulted"
      ? B["_zod"]["optin"] extends "optional" | "defaulted"
        ? A["_zod"]["optin"] extends "optional" | "defaulted"
          ? TupleInputTail4<Prefix, [core.input<A>?, core.input<B>?, core.input<C>?, core.input<D>?, ...Acc]>
          : [
              ...TupleInputTypeNoOptionals<Prefix>,
              core.input<A>,
              core.input<B>?,
              core.input<C>?,
              core.input<D>?,
              ...Acc,
            ]
        : [...TupleInputTypeNoOptionals<Prefix>, core.input<A>, core.input<B>, core.input<C>?, core.input<D>?, ...Acc]
      : [...TupleInputTypeNoOptionals<Prefix>, core.input<A>, core.input<B>, core.input<C>, core.input<D>?, ...Acc]
    : [...TupleInputTypeNoOptionals<T>, ...Acc]
  : TupleInputTail1<T, Acc>;
type TupleInputTypeWithOptionals<T extends util.TupleItems> = T extends readonly [...any[], infer Tail extends SomeType]
  ? Tail["_zod"]["optin"] extends "optional" | "defaulted"
    ? T extends readonly [infer First extends SomeType, ...any[]]
      ? First["_zod"]["optin"] extends "optional" | "defaulted"
        ? T extends readonly (infer Elem extends SomeType)[]
          ? 0 extends 1 & Elem
            ? TupleInputTail1<T>
            : [Elem["_zod"]["optin"]] extends ["optional" | "defaulted"]
              ? TupleInputTypeAllOptionals<T>
              : TupleInputTail4<T>
          : TupleInputTail4<T>
        : TupleInputTail4<T>
      : TupleInputTail4<T>
    : TupleInputTypeNoOptionals<T>
  : [];

export type $InferTupleOutputType<T extends util.TupleItems, Rest extends SomeType | null> = Rest extends SomeType
  ? [...TupleOutputTypeWithOptionals<T>, ...core.output<Rest>[]]
  : TupleOutputTypeWithOptionals<T>;
type TupleOutputTypeNoOptionals<T extends readonly any[]> = {
  -readonly [k in keyof T]: core.output<T[k]>;
};
type TupleOutputTypeAllOptionals<T extends readonly any[], Acc extends any[] = []> = T extends readonly [
  infer A,
  infer B,
  infer C,
  infer D,
  ...infer Rest,
]
  ? TupleOutputTypeAllOptionals<Rest, [...Acc, core.output<A>?, core.output<B>?, core.output<C>?, core.output<D>?]>
  : T extends readonly [infer A, ...infer Rest]
    ? TupleOutputTypeAllOptionals<Rest, [...Acc, core.output<A>?]>
    : Acc;
type TupleOutputTail1<T extends readonly any[], Acc extends any[] = []> = T extends readonly [
  ...infer Prefix,
  infer Tail extends SomeType,
]
  ? Tail["_zod"]["optout"] extends "optional"
    ? TupleOutputTail1<Prefix, [core.output<Tail>?, ...Acc]>
    : [...TupleOutputTypeNoOptionals<T>, ...Acc]
  : Acc;
type TupleOutputTail4<T extends readonly any[], Acc extends any[] = []> = T extends readonly [
  ...infer Prefix,
  infer A extends SomeType,
  infer B extends SomeType,
  infer C extends SomeType,
  infer D extends SomeType,
]
  ? D["_zod"]["optout"] extends "optional"
    ? C["_zod"]["optout"] extends "optional"
      ? B["_zod"]["optout"] extends "optional"
        ? A["_zod"]["optout"] extends "optional"
          ? TupleOutputTail4<Prefix, [core.output<A>?, core.output<B>?, core.output<C>?, core.output<D>?, ...Acc]>
          : [
              ...TupleOutputTypeNoOptionals<Prefix>,
              core.output<A>,
              core.output<B>?,
              core.output<C>?,
              core.output<D>?,
              ...Acc,
            ]
        : [
            ...TupleOutputTypeNoOptionals<Prefix>,
            core.output<A>,
            core.output<B>,
            core.output<C>?,
            core.output<D>?,
            ...Acc,
          ]
      : [...TupleOutputTypeNoOptionals<Prefix>, core.output<A>, core.output<B>, core.output<C>, core.output<D>?, ...Acc]
    : [...TupleOutputTypeNoOptionals<T>, ...Acc]
  : TupleOutputTail1<T, Acc>;
type TupleOutputTypeWithOptionals<T extends util.TupleItems> = T extends readonly [
  ...any[],
  infer Tail extends SomeType,
]
  ? Tail["_zod"]["optout"] extends "optional"
    ? T extends readonly [infer First extends SomeType, ...any[]]
      ? First["_zod"]["optout"] extends "optional"
        ? T extends readonly (infer Elem extends SomeType)[]
          ? 0 extends 1 & Elem
            ? TupleOutputTail1<T>
            : [Elem["_zod"]["optout"]] extends ["optional"]
              ? TupleOutputTypeAllOptionals<T>
              : TupleOutputTail4<T>
          : TupleOutputTail4<T>
        : TupleOutputTail4<T>
      : TupleOutputTail4<T>
    : TupleOutputTypeNoOptionals<T>
  : [];

export interface $ZodTupleInternals<
  T extends util.TupleItems = readonly $ZodType[],
  Rest extends SomeType | null = $ZodType | null,
> extends _$ZodTypeInternals {
  def: $ZodTupleDef<T, Rest>;
  isst: errors.$ZodIssueInvalidType | errors.$ZodIssueTooBig<unknown[]> | errors.$ZodIssueTooSmall<unknown[]>;
  // $ZodTypeInternals<$InferTupleOutputType<T, Rest>, $InferTupleInputType<T, Rest>>
  output: $InferTupleOutputType<T, Rest>;
  input: $InferTupleInputType<T, Rest>;
}

export interface $ZodTuple<
  T extends util.TupleItems = readonly $ZodType[],
  Rest extends SomeType | null = $ZodType | null,
> extends $ZodType {
  _zod: $ZodTupleInternals<T, Rest>;
}

export const $ZodTuple: core.$constructor<$ZodTuple> = /*@__PURE__*/ core.$constructor("$ZodTuple", (inst, def) => {
  $ZodType.init(inst, def);
  const items = def.items;
  const memo = core.globalConfig.memoizer;
  memo?.attach(inst);
  let optinStart: number | undefined;
  let optoutStart: number | undefined;

  inst._zod.parse = (payload, ctx) => {
    const input = payload.value;
    if (!Array.isArray(input)) {
      payload.issues.push({
        input,
        inst,
        expected: "tuple",
        code: "invalid_type",
      });
      return payload;
    }

    const backward = ctx.direction === "backward";
    const len = input.length;
    let minLen: number;
    if (backward) {
      optoutStart ??= getTupleOptStart(items, "optout");
      minLen = optoutStart;
    } else {
      optinStart ??= getTupleOptStart(items, "optin");
      minLen = optinStart;
    }
    if (len < minLen) {
      payload.issues.push({
        code: "too_small",
        minimum: minLen,
        inclusive: true,
        input,
        inst,
        origin: "array" as const,
      });
      return payload;
    }
    if (!def.rest && len > items.length) {
      payload.issues.push({
        code: "too_big",
        maximum: items.length,
        inclusive: true,
        input,
        inst,
        origin: "array" as const,
      });
    }

    const full = len >= items.length;
    const out = full ? Array(def.rest ? len : items.length) : [];
    const target = memo ? memo.alloc(inst, payload, out, ctx) : out;
    payload.value = target;

    let optout = items.length;
    let itemEnd = items.length;
    if (!full) {
      if (backward) {
        optinStart ??= getTupleOptStart(items, "optin");
        optout = optinStart;
      } else {
        optoutStart ??= getTupleOptStart(items, "optout");
        optout = optoutStart;
      }
      // stop before absent middle-rung optional slots so neither parse nor side effects run for truncated tails
      for (let i = len > optout ? len : optout; i < items.length; i++) {
        if (items[i]._zod.optin === "optional") {
          itemEnd = i;
          break;
        }
      }
    }

    let proms: Promise<any>[] | undefined;
    // when every fixed slot is present and sync, write directly to `target` without allocating `itemResults`
    let itemResults: ParsePayload[] | undefined = full ? undefined : new Array(itemEnd);
    let asyncStart = 0;
    // only tracked when there is a rest loop to skip
    const abortEarly = def.rest ? ctx?.abortEarly : undefined;
    let itemAborted = false;
    try {
      for (let i = 0; i < itemEnd; i++) {
        const r = items[i]._zod.run({ value: input[i], issues: [] }, ctx);
        if (r instanceof Promise) {
          if (!itemResults) {
            itemResults = new Array(itemEnd);
            asyncStart = i;
          }
          proms ??= [];
          const resArr = itemResults;
          proms.push(
            r.then((rr) => {
              resArr[i] = rr;
            })
          );
        } else if (itemResults) {
          itemResults[i] = r;
          if (abortEarly && !itemAborted && r.issues.length) itemAborted = util.aborted(r);
        } else if (r.issues.length === 0) {
          target[i] = r.value;
        } else {
          handleArrayResult(r, payload, i);
          if (abortEarly && !itemAborted) itemAborted = util.aborted(r);
        }
      }

      // sound because rest is non-empty exactly when every fixed index is present, the one case handleTupleResults cannot discard an item's issues
      if (def.rest && !itemAborted) {
        const restZod = def.rest._zod;
        // the loop's own `let i` gives each async element its own index
        for (let i = items.length; i < len; i++) {
          const result = restZod.run({ value: input[i], issues: [] }, ctx);
          if (result instanceof Promise) {
            proms ??= [];
            proms.push(result.then((r) => handleArrayResult(r, payload, i)));
          } else if (result.issues.length === 0) {
            target[i] = result.value;
          } else {
            handleArrayResult(result, payload, i);
            if (abortEarly && util.aborted(result)) break;
          }
        }
      }
    } catch (err) {
      if (proms) silenceAsync(proms);
      throw err;
    }

    if (proms) {
      return Promise.all(proms).then(() => {
        if (!itemResults) return payload;
        if (full) {
          for (let j = asyncStart; j < itemEnd; j++) handleArrayResult(itemResults[j], payload, j);
          return payload;
        }
        return handleTupleResults(itemResults, payload, items, input, optout, backward);
      });
    }
    return itemResults ? handleTupleResults(itemResults, payload, items, input, optout, backward) : payload;
  };
  if (def.rest) capSize(inst, arraySize);
});

function getTupleOptStart(items: readonly $ZodType[], key: "optin" | "optout") {
  for (let i = items.length - 1; i >= 0; i--) {
    // optin is a three-rung ladder so any rung above `undefined` permits an absent slot; optout stays two-valued.
    const omittable = key === "optin" ? items[i]._zod.optin !== undefined : items[i]._zod.optout === "optional";
    if (!omittable) return i + 1;
  }
  return 0;
}

function handleTupleResults(
  itemResults: ParsePayload[],
  final: ParsePayload<any[]>,
  items: readonly $ZodType[],
  input: unknown[],
  optoutStart: number,
  backward: boolean
) {
  // mirror $ZodObject's swallow-on-absent-optional rule after optoutStart
  for (let i = 0; i < itemResults.length; i++) {
    const r = itemResults[i];
    if (r.issues.length) {
      if (i >= input.length && i >= optoutStart) {
        final.value.length = i;
        break;
      }
      util.pushPrefixed(final.issues, i, r.issues);
    }
    final.value[i] = r.value;
  }

  // drop trailing absent slots that produced undefined while keeping explicit undefined inside input
  for (let i = final.value.length - 1; i >= input.length; i--) {
    const outOptional = backward ? items[i]._zod.optin !== undefined : items[i]._zod.optout === "optional";
    if (outOptional && final.value[i] === undefined) {
      final.value.length = i;
    } else {
      break;
    }
  }
  return final;
}

//////////////////////////////////////////
//////////////////////////////////////////
//////////                      //////////
//////////      $ZodRecord      //////////
//////////                      //////////
//////////////////////////////////////////
//////////////////////////////////////////

export type $ZodRecordKey = $ZodType<string | number | symbol, unknown>; // $HasValues | $HasPattern;
export interface $ZodRecordDef<Key extends $ZodRecordKey = $ZodRecordKey, Value extends SomeType = $ZodType>
  extends $ZodTypeDef {
  type: "record";
  keyType: Key;
  valueType: Value;
  /** @default "strict" - errors on keys not matching keyType. "loose" passes through non-matching keys unchanged. */
  mode?: "strict" | "loose";
  partial?: boolean;
}

// export type $InferZodRecordOutput<
//   Key extends $ZodRecordKey = $ZodRecordKey,
//   Value extends SomeType = $ZodType,
// > = undefined extends Key["_zod"]["values"]
//   ? string extends core.output<Key>
//     ? Record<core.output<Key>, core.output<Value>>
//     : number extends core.output<Key>
//       ? Record<core.output<Key>, core.output<Value>>
//       : symbol extends core.output<Key>
//         ? Record<core.output<Key>, core.output<Value>>
//         : Record<core.output<Key>, core.output<Value>>
//   : Record<core.output<Key>, core.output<Value>>;
export type $InferZodRecordOutput<
  Key extends $ZodRecordKey = $ZodRecordKey,
  Value extends SomeType = $ZodType,
> = Key extends $partial
  ? Partial<Record<core.output<Key>, core.output<Value>>>
  : Record<core.output<Key>, core.output<Value>>;

// export type $InferZodRecordInput<
//   Key extends $ZodRecordKey = $ZodRecordKey,
//   Value extends SomeType = $ZodType,
// > = undefined extends Key["_zod"]["values"]
//   ? string extends core.input<Key>
//     ? Record<core.input<Key>, core.input<Value>>
//     : number extends core.input<Key>
//       ? Record<core.input<Key>, core.input<Value>>
//       : symbol extends core.input<Key>
//         ? Record<core.input<Key>, core.input<Value>>
//         : Record<core.input<Key>, core.input<Value>>
//   : Record<core.input<Key>, core.input<Value>>;

export type $InferZodRecordInput<
  Key extends $ZodRecordKey = $ZodRecordKey,
  Value extends SomeType = $ZodType,
> = Key extends $partial
  ? Partial<Record<core.input<Key> & PropertyKey, core.input<Value>>>
  : // A value schema that accepts an absent slot makes the key omittable on the way in, exactly as it does in an object shape. The output side keeps every key, since the parser fills each one.
    [Value] extends [OptionalInSchema]
    ? Partial<Record<core.input<Key> & PropertyKey, core.input<Value>>>
    : Record<core.input<Key> & PropertyKey, core.input<Value>>;

export interface $ZodRecordInternals<Key extends $ZodRecordKey = $ZodRecordKey, Value extends SomeType = $ZodType>
  extends $ZodTypeInternals {
  def: $ZodRecordDef<Key, Value>;
  // members rather than base type arguments, which TypeScript 7.1 reports as circular for `z.json()`
  output: $InferZodRecordOutput<Key, Value>;
  input: $InferZodRecordInput<Key, Value>;
  isst: errors.$ZodIssueInvalidType | errors.$ZodIssueInvalidKey<Record<PropertyKey, unknown>>;
  optin?: "optional" | undefined;
  optout?: "optional" | undefined;
}

export type $partial = { "~~partial": true };
export interface $ZodRecord<Key extends $ZodRecordKey = $ZodRecordKey, Value extends SomeType = $ZodType>
  extends $ZodType {
  _zod: $ZodRecordInternals<Key, Value>;
}

function throwAsyncKey(p: Promise<unknown>): never {
  p.catch(() => {});
  throw new Error("Async schemas not supported in object keys currently");
}

function handleRecordValueResult(
  result: ParsePayload,
  payload: ParsePayload,
  key: PropertyKey,
  outKey: PropertyKey,
  isPresent: boolean,
  optin: "optional" | "defaulted" | undefined
) {
  if (result.issues.length) {
    util.pushPrefixed(payload.issues, key, result.issues);
  }
  if (!isPresent && optin === undefined) {
    if (!result.issues.length) {
      payload.issues.push({
        code: "invalid_type",
        expected: "nonoptional",
        input: undefined,
        path: [key],
      });
    }
    return;
  }
  (payload.value as any)[outKey] = result.value;
}

export const $ZodRecord: core.$constructor<$ZodRecord> = /*@__PURE__*/ core.$constructor("$ZodRecord", (inst, def) => {
  $ZodType.init(inst, def);
  const memo = core.globalConfig.memoizer;
  memo?.attach(inst);
  let recordKeys: Set<unknown> | undefined;
  let validKeys: (string | number | symbol)[] | undefined;

  inst._zod.parse = (payload, ctx) => {
    const input = payload.value;

    if (!util.isPlainObject(input)) {
      payload.issues.push({
        expected: "record",
        code: "invalid_type",

        input,
        inst,
      });
      return payload;
    }

    // no guard in either loop below: a record's invalid_key aborts but an enclosing intersection can reconcile it, so a stopped loop hides keys the sibling does not own and the intersection then rejects nothing
    let proms: Promise<any>[] | undefined;

    const keyZod = def.keyType._zod;
    const valZod = def.valueType._zod;
    const values = keyZod.values;
    const out: Record<PropertyKey, unknown> = memo ? memo.alloc(inst, payload, {}, ctx) : {};
    payload.value = out;
    try {
      if (values && !def.partial) {
        const optin = ctx.direction === "backward" ? valZod.optout : valZod.optin;
        if (!validKeys) {
          const list: (string | number | symbol)[] = [];
          let hasNum = false;
          for (const key of values) {
            if (typeof key === "string" || typeof key === "number" || typeof key === "symbol") {
              if (typeof key === "number") hasNum = true;
              // a declared __proto__ is stripped but is not an unrecognized key
              if (key !== "__proto__") list.push(key);
            }
          }
          validKeys = list;
          // Object.keys only yields strings, so values itself suffices unless numeric keys need stringification
          recordKeys = hasNum ? new Set(Array.from(values, (k) => (typeof k === "number" ? String(k) : k))) : values;
        }
        for (let i = 0; i < validKeys.length; i++) {
          const key = validKeys[i]!;
          const keyResult = keyZod.run({ value: key, issues: [] }, ctx);
          if (keyResult instanceof Promise) throwAsyncKey(keyResult);
          if (keyResult.issues.length) {
            payload.issues.push({
              code: "invalid_key",
              origin: "record",
              issues: keyResult.issues,
              [util.RAW_ISSUES]: true,
              input: key,
              path: [key],
              inst,
            } as any);
            continue;
          }
          const kv = keyResult.value;
          const outKey = typeof kv === "string" || typeof kv === "symbol" ? kv : util.toPropertyKey(kv);
          if (outKey === "__proto__") continue;
          const isPresent = Object.prototype.hasOwnProperty.call(input, key);
          const result = valZod.run({ value: isPresent ? input[key] : undefined, issues: [] }, ctx);

          if (result instanceof Promise) {
            proms ??= [];
            proms.push(result.then((r) => handleRecordValueResult(r, payload, key, outKey, isPresent, optin)));
          } else if (result.issues.length === 0 && (isPresent || optin !== undefined)) {
            out[outKey] = result.value;
          } else {
            handleRecordValueResult(result, payload, key, outKey, isPresent, optin);
          }
        }

        let unrecognized!: string[];
        const inKeys = Object.keys(input);
        for (let i = 0; i < inKeys.length; i++) {
          const key = inKeys[i]!;
          if (!recordKeys!.has(key)) {
            if (def.mode === "loose") {
              // skip __proto__ so it can't replace the result prototype, and recheck live enumerability in case an earlier getter deleted or hid this key
              if (key === "__proto__" || !Object.prototype.propertyIsEnumerable.call(input, key)) continue;
              out[key] = input[key];
            } else {
              unrecognized = unrecognized ?? [];
              unrecognized.push(key);
            }
          }
        }
        if (unrecognized && unrecognized.length > 0) {
          payload.issues.push({
            code: "unrecognized_keys",

            input,
            inst,
            keys: unrecognized,
            continue: true,
          });
        }
      } else {
        // An enumerable key schema declares which keys the record owns, so a key outside the set is unrecognized. A non-enumerable one (regex, refine) is a constraint every key must satisfy, so a failing key is invalid. Only the former is reconcilable against the other side of an intersection.
        let unrecognized!: string[];
        // snapshot symbols and string names in Reflect.ownKeys order without Reflect.ownKeys, rechecking enumerability live per key
        const syms = Object.getOwnPropertySymbols(input);
        const names = Object.getOwnPropertyNames(input);
        const keys: PropertyKey[] = syms.length ? [...names, ...syms] : names;
        for (let i = 0; i < keys.length; i++) {
          const key = keys[i]!;
          if (!Object.prototype.propertyIsEnumerable.call(input, key)) continue;
          let keyResult = keyZod.run({ value: key, issues: [] }, ctx);
          if (keyResult instanceof Promise) throwAsyncKey(keyResult);

          // retry numeric strings as numbers only when the string pass failed
          if (keyResult.issues.length && typeof key === "string" && regexes.number.test(key)) {
            const retryResult = keyZod.run({ value: Number(key), issues: [] }, ctx);
            if (retryResult instanceof Promise) throwAsyncKey(retryResult);
            if (retryResult.issues.length === 0) {
              keyResult = retryResult;
            }
          }

          if (keyResult.issues.length) {
            if (def.mode === "loose") {
              // pass through unchanged, except __proto__, which would replace the result prototype
              if (key !== "__proto__") out[key] = input[key];
            } else if (values) {
              unrecognized = unrecognized ?? [];
              unrecognized.push(key as string);
            } else {
              // Default "strict" behavior: error on invalid key
              payload.issues.push({
                code: "invalid_key",
                origin: "record",
                issues: keyResult.issues,
                [util.RAW_ISSUES]: true,
                input: key,
                path: [key],
                inst,
              } as any);
            }
            continue;
          }

          // never write an input __proto__, even renamed, nor a key normalized into __proto__
          const kv = keyResult.value;
          const outKey = typeof kv === "string" || typeof kv === "symbol" ? kv : util.toPropertyKey(kv);
          if (key === "__proto__" || outKey === "__proto__") continue;

          const result = valZod.run({ value: input[key], issues: [] }, ctx);

          if (result instanceof Promise) {
            proms ??= [];
            proms.push(
              result.then((result) => {
                if (result.issues.length) {
                  util.pushPrefixed(payload.issues, key, result.issues);
                }
                out[outKey] = result.value;
              })
            );
          } else {
            if (result.issues.length) {
              util.pushPrefixed(payload.issues, key, result.issues);
            }
            out[outKey] = result.value;
          }
        }

        if (unrecognized && unrecognized.length > 0) {
          payload.issues.push({
            code: "unrecognized_keys",

            input,
            inst,
            keys: unrecognized,
            continue: true,
          });
        }
      }
    } catch (err) {
      if (proms) silenceAsync(proms);
      throw err;
    }

    if (proms) {
      return Promise.all(proms).then(() => payload);
    }
    return payload;
  };
});

///////////////////////////////////////
///////////////////////////////////////
//////////                   //////////
//////////      $ZodMap      //////////
//////////                   //////////
///////////////////////////////////////
///////////////////////////////////////
export interface $ZodMapDef<out Key extends SomeType = $ZodType, out Value extends SomeType = $ZodType>
  extends $ZodTypeDef {
  type: "map";
  keyType: Key;
  valueType: Value;
}

export interface $ZodMapInternals<out Key extends SomeType = $ZodType, out Value extends SomeType = $ZodType>
  extends $ZodTypeInternals<Map<core.output<Key>, core.output<Value>>, Map<core.input<Key>, core.input<Value>>> {
  def: $ZodMapDef<Key, Value>;
  isst: errors.$ZodIssueInvalidType | errors.$ZodIssueInvalidKey | errors.$ZodIssueInvalidElement<unknown>;
  optin?: "optional" | undefined;
  optout?: "optional" | undefined;
}

export interface $ZodMap<Key extends SomeType = $ZodType, Value extends SomeType = $ZodType> extends $ZodType {
  _zod: $ZodMapInternals<Key, Value>;
}

export const $ZodMap: core.$constructor<$ZodMap> = /*@__PURE__*/ core.$constructor("$ZodMap", (inst, def) => {
  $ZodType.init(inst, def);
  const memo = core.globalConfig.memoizer;
  memo?.attach(inst);

  inst._zod.parse = (payload, ctx) => {
    const input = payload.value;
    if (!(input instanceof Map)) {
      payload.issues.push({
        expected: "map",
        code: "invalid_type",

        input,
        inst,
      });
      return payload;
    }

    let proms: Promise<any>[] | undefined;
    const out = memo ? memo.alloc(inst, payload, new Map(), ctx) : new Map();
    payload.value = out;
    const keyZod = def.keyType._zod;
    const valZod = def.valueType._zod;
    const abortEarly = ctx?.abortEarly;
    let seen = payload.issues.length;

    try {
      for (const [key, value] of input) {
        if (abortEarly && payload.issues.length !== seen) {
          if (util.aborted(payload, seen)) break;
          seen = payload.issues.length;
        }
        const keyResult = keyZod.run({ value: key, issues: [] }, ctx);
        let valueResult: util.MaybeAsync<ParsePayload>;
        try {
          valueResult = valZod.run({ value: value, issues: [] }, ctx);
        } catch (err) {
          if (keyResult instanceof Promise) keyResult.catch(() => {});
          throw err;
        }

        if (keyResult instanceof Promise || valueResult instanceof Promise) {
          proms ??= [];
          proms.push(
            Promise.all([keyResult, valueResult]).then(([keyResult, valueResult]) => {
              handleMapResult(keyResult, valueResult, payload, key, input, inst);
            })
          );
        } else if (keyResult.issues.length === 0 && valueResult.issues.length === 0) {
          out.set(keyResult.value, valueResult.value);
        } else {
          handleMapResult(keyResult as ParsePayload, valueResult as ParsePayload, payload, key, input, inst);
        }
      }
    } catch (err) {
      if (proms) silenceAsync(proms);
      throw err;
    }

    if (proms) return Promise.all(proms).then(() => payload);
    return payload;
  };
  capSize(inst, mapSize);
});

function handleMapResult(
  keyResult: ParsePayload,
  valueResult: ParsePayload,
  final: ParsePayload<Map<unknown, unknown>>,
  key: unknown,
  input: Map<any, any>,
  inst: $ZodMap
): void {
  if (keyResult.issues.length) {
    if (util.propertyKeyTypes.has(typeof key)) {
      util.pushPrefixed(final.issues, key as PropertyKey, keyResult.issues);
    } else {
      final.issues.push({
        code: "invalid_key",

        origin: "map",
        input,
        inst,
        issues: keyResult.issues,
        [util.RAW_ISSUES]: true,
      } as any);
    }
  }
  if (valueResult.issues.length) {
    if (util.propertyKeyTypes.has(typeof key)) {
      util.pushPrefixed(final.issues, key as PropertyKey, valueResult.issues);
    } else {
      final.issues.push({
        origin: "map",
        code: "invalid_element",

        input,
        inst,
        key: key,
        issues: valueResult.issues,
        [util.RAW_ISSUES]: true,
      } as any);
    }
  }
  final.value.set(keyResult.value, valueResult.value);
}

///////////////////////////////////////
///////////////////////////////////////
//////////                   //////////
//////////      $ZodSet      //////////
//////////                   //////////
///////////////////////////////////////
///////////////////////////////////////
export interface $ZodSetDef<out T extends SomeType = $ZodType> extends $ZodTypeDef {
  type: "set";
  valueType: T;
}

export interface $ZodSetInternals<out T extends SomeType = $ZodType>
  extends $ZodTypeInternals<Set<core.output<T>>, Set<core.input<T>>> {
  def: $ZodSetDef<T>;
  isst: errors.$ZodIssueInvalidType;
  optin?: "optional" | undefined;
  optout?: "optional" | undefined;
}

export interface $ZodSet<T extends SomeType = $ZodType> extends $ZodType {
  _zod: $ZodSetInternals<T>;
}

export const $ZodSet: core.$constructor<$ZodSet> = /*@__PURE__*/ core.$constructor("$ZodSet", (inst, def) => {
  $ZodType.init(inst, def);
  const memo = core.globalConfig.memoizer;
  memo?.attach(inst);

  inst._zod.parse = (payload, ctx) => {
    const input = payload.value;
    if (!(input instanceof Set)) {
      payload.issues.push({
        input,
        inst,
        expected: "set",
        code: "invalid_type",
      });
      return payload;
    }

    let proms: Promise<any>[] | undefined;
    const out = memo ? memo.alloc(inst, payload, new Set(), ctx) : new Set();
    payload.value = out;
    const valZod = def.valueType._zod;
    const abortEarly = ctx?.abortEarly;
    let seen = payload.issues.length;
    try {
      for (const item of input) {
        if (abortEarly && payload.issues.length !== seen) {
          if (util.aborted(payload, seen)) break;
          seen = payload.issues.length;
        }
        const result = valZod.run({ value: item, issues: [] }, ctx);
        if (result instanceof Promise) {
          proms ??= [];
          proms.push(result.then((result) => handleSetResult(result, payload)));
        } else if (result.issues.length === 0) {
          out.add(result.value);
        } else {
          handleSetResult(result, payload);
        }
      }
    } catch (err) {
      if (proms) silenceAsync(proms);
      throw err;
    }

    if (proms) return Promise.all(proms).then(() => payload);
    return payload;
  };
  capSize(inst, setSize);
});

function handleSetResult(result: ParsePayload, final: ParsePayload<Set<any>>) {
  if (result.issues.length) {
    for (const iss of result.issues) final.issues.push(iss);
  }
  final.value.add(result.value);
}

////////////////////////////////////////
////////////////////////////////////////
//////////                    //////////
//////////      $ZodEnum      //////////
//////////                    //////////
////////////////////////////////////////
////////////////////////////////////////
export type $InferEnumOutput<T extends util.EnumLike> = T[keyof T] & {};
export type $InferEnumInput<T extends util.EnumLike> = T[keyof T] & {};

export interface $ZodEnumDef<T extends util.EnumLike = util.EnumLike> extends $ZodTypeDef {
  type: "enum";
  entries: T;
}

export interface $ZodEnumInternals<
  /** @ts-ignore Cast variance */
  out T extends util.EnumLike = util.EnumLike,
> extends $ZodTypeInternals<$InferEnumOutput<T>, $InferEnumInput<T>> {
  // enum: T;

  def: $ZodEnumDef<T>;
  /** @deprecated Internal API, use with caution (not deprecated) */
  values: util.PrimitiveSet;
  /** @deprecated Internal API, use with caution (not deprecated) */
  pattern: RegExp;
  isst: errors.$ZodIssueInvalidValue;
}

export interface $ZodEnum<T extends util.EnumLike = util.EnumLike> extends $ZodType {
  _zod: $ZodEnumInternals<T>;
}

export const $ZodEnum: core.$constructor<$ZodEnum> = /*@__PURE__*/ core.$constructor("$ZodEnum", (inst, def) => {
  $ZodType.init(inst, def);

  const zod = inst._zod;
  util.defineLazyInternal(inst, "values", (zod) => new Set<util.Primitive>(util.getEnumValues(zod.def.entries)));

  util.defineLazyInternal(inst, "pattern", (zod) => {
    const patternValues = util.getEnumValues(zod.def.entries).filter((k) => util.propertyKeyTypes.has(typeof k));
    // unmatchable fallback, RE2-safe: an empty alternation would compile to /^()$/, which matches ""
    return new RegExp(
      patternValues.length ? `^(${patternValues.map((o) => util.escapeRegex(o.toString())).join("|")})$` : "^[^\\s\\S]$"
    );
  });

  zod.parse = (payload, _ctx) => {
    const input = payload.value;
    if (zod.values.has(input)) {
      return payload;
    }
    payload.issues.push({
      code: "invalid_value",

      values: util.getEnumValues(def.entries),
      input,
      inst,
    });
    return payload;
  };
});

////////////////////////////////////////
////////////////////////////////////////
//////////                    //////////
//////////      $ZodLiteral      //////////
//////////                    //////////
////////////////////////////////////////
////////////////////////////////////////

export interface $ZodLiteralDef<out T extends util.Literal> extends $ZodTypeDef {
  type: "literal";
  values: T[];
}

export interface $ZodLiteralInternals<out T extends util.Literal = util.Literal> extends $ZodTypeInternals<T, T> {
  def: $ZodLiteralDef<T>;
  values: Set<T>;
  pattern: RegExp;
  isst: errors.$ZodIssueInvalidValue;
}

export interface $ZodLiteral<T extends util.Literal = util.Literal> extends $ZodType {
  _zod: $ZodLiteralInternals<T>;
}

export const $ZodLiteral: core.$constructor<$ZodLiteral> = /*@__PURE__*/ core.$constructor(
  "$ZodLiteral",
  (inst, def) => {
    $ZodType.init(inst, def);

    const zod = inst._zod;
    util.defineLazyInternal(inst, "values", (zod) => new Set<util.Literal>(zod.def.values));

    util.defineLazyInternal(inst, "pattern", (zod) => {
      const vals = zod.def.values;
      // unmatchable fallback, RE2-safe: an empty alternation would compile to /^()$/, which matches ""
      return new RegExp(
        vals.length
          ? `^(${vals
              .map((o: util.Literal) =>
                typeof o === "string" ? util.escapeRegex(o) : o ? util.escapeRegex(o.toString()) : String(o)
              )
              .join("|")})$`
          : "^[^\\s\\S]$"
      );
    });

    const vals = def.values;
    const v0 = vals[0];
    // single non-NaN literal avoids Set allocation and hash lookup while preserving SameValueZero (-0 === 0)
    if (vals.length === 1 && !Number.isNaN(v0)) {
      zod.parse = (payload, _ctx) => {
        if (payload.value === v0) return payload;
        payload.issues.push({
          code: "invalid_value",
          values: def.values,
          input: payload.value,
          inst,
        });
        return payload;
      };
    } else {
      zod.parse = (payload, _ctx) => {
        const input = payload.value;
        if (zod.values.has(input)) {
          return payload;
        }
        payload.issues.push({
          code: "invalid_value",
          values: def.values,
          input,
          inst,
        });
        return payload;
      };
    }
  }
);

////////////////////////////////////////
////////////////////////////////////////
//////////                    //////////
//////////      $ZodConst      //////////
//////////                    //////////
////////////////////////////////////////
////////////////////////////////////////

// export interface $ZodConstDef extends $ZodTypeDef {
//   type: "const";
//   value: unknown;
// }

// export _interface $ZodConstInternals<T extends util.Literal = util.Literal> extends $ZodTypeInternals<T, T> {
//   _def: $ZodConstDef;
//   _values: util.PrimitiveSet;
//   _pattern: RegExp;
//   _isst: errors.$ZodIssueInvalidValue;
// }

// export const $ZodConst: core.$constructor<{_zod: $ZodConstInternals}> = /*@__PURE__*/ core.$constructor("$ZodConst", (inst, def) => {
//   $ZodType.init(inst, def);

//   if (util.primitiveTypes.has(typeof def.value) || def.value === null) {
//     inst._zod.values = new Set<util.Primitive>(def.value as any);
//   }

//   if (util.propertyKeyTypes.has(typeof def.value)) {
//     inst._zod.pattern = new RegExp(
//       `^(${typeof def.value === "string" ? util.escapeRegex(def.value) : (def.value as any).toString()})$`
//     );
//   } else {
//     throw new Error("Const value cannot be converted to regex");
//   }

//   inst._zod.parse = (payload, _ctx) => {
//     payload.value = def.value; // always override
//     return payload;
//   };
// });

//////////////////////////////////////////
//////////////////////////////////////////
//////////                      //////////
//////////      $ZodFile        //////////
//////////                      //////////
//////////////////////////////////////////
//////////////////////////////////////////

// provide a fallback in case the File interface isn't provided in the environment
type _File = typeof globalThis extends { File: infer F extends new (...args: any[]) => any } ? InstanceType<F> : {};
/** Do not reference this directly. */
export interface File extends _File {
  readonly type: string;
  readonly size: number;
}

export interface $ZodFileDef extends $ZodTypeDef {
  type: "file";
}

export interface $ZodFileInternals extends $ZodTypeInternals<File, File> {
  def: $ZodFileDef;
  isst: errors.$ZodIssueInvalidType;
  bag: util.LoosePartial<{
    minimum: number;
    maximum: number;
    mime: util.MimeTypes[];
  }>;
}

export interface $ZodFile extends $ZodType {
  _zod: $ZodFileInternals;
}

export const $ZodFile: core.$constructor<$ZodFile> = /*@__PURE__*/ core.$constructor("$ZodFile", (inst, def) => {
  $ZodType.init(inst, def);

  inst._zod.parse = (payload, _ctx) => {
    const input = payload.value;
    // @ts-ignore
    if (typeof File !== "undefined" && input instanceof File) return payload;
    payload.issues.push({
      expected: "file",
      code: "invalid_type",

      input,
      inst,
    });
    return payload;
  };
});

//////////////////////////////////////////////
//////////////////////////////////////////////
//////////                          //////////
//////////        $ZodTransform        //////////
//////////                          //////////
//////////////////////////////////////////////
//////////////////////////////////////////////
export interface $ZodTransformDef extends $ZodTypeDef {
  type: "transform";
  transform: (input: unknown, payload: ParsePayload<unknown>) => util.MaybeAsync<unknown>;
}
export interface $ZodTransformInternals<out O = unknown, out I = unknown> extends $ZodTypeInternals<O, I> {
  def: $ZodTransformDef;
  isst: never;
}

export interface $ZodTransform<O = unknown, I = unknown> extends $ZodType {
  _zod: $ZodTransformInternals<O, I>;
}

export const $ZodTransform: core.$constructor<$ZodTransform> = /*@__PURE__*/ core.$constructor(
  "$ZodTransform",
  (inst, def) => {
    $ZodType.init(inst, def);
    inst._zod.optin = "optional";
    core.globalConfig.memoizer?.guard(inst);

    const tx = def.transform;
    inst._zod.parse = (payload, ctx) => {
      if (ctx.direction === "backward") {
        throw new core.$ZodEncodeError(inst.constructor.name);
      }

      const start = payload.issues.length;
      const _out = tx(payload.value, payload);
      if (_out instanceof Promise) {
        if (ctx.async === false) core.throwAsync(_out);
        return _out.then((output) => {
          payload.value = output;
          if (payload.issues.length !== start) util.ownPaths(payload.issues, start);
          return payload;
        });
      }

      payload.value = _out;
      if (payload.issues.length !== start) util.ownPaths(payload.issues, start);
      return payload;
    };
  }
);

////////////////////////////////////////////
////////////////////////////////////////////
//////////                        //////////
//////////      $ZodOptional      //////////
//////////                        //////////
////////////////////////////////////////////
////////////////////////////////////////////
export interface $ZodOptionalDef<out T extends SomeType = $ZodType> extends $ZodTypeDef {
  type: "optional";
  innerType: T;
}

export interface $ZodOptionalInternals<out T extends SomeType = $ZodType>
  extends $ZodTypeInternals<core.output<T> | undefined, core.input<T> | undefined> {
  def: $ZodOptionalDef<T>;
  optin: "optional" | "defaulted";
  optout: "optional";
  isst: never;
  values: T["_zod"]["values"];
  pattern: T["_zod"]["pattern"];
}

export interface $ZodOptional<T extends SomeType = $ZodType> extends $ZodType {
  _zod: $ZodOptionalInternals<T>;
}

function handleOptionalResult(payload: ParsePayload, result: ParsePayload) {
  // A substituting schema that still failed has no usable answer; yield undefined. Its issues are simply dropped: it ran on a payload of its own, so there is no shared array to truncate and nothing of the caller's to lose with it.
  payload.value = result.issues.length ? undefined : result.value;
  return payload;
}

export const $ZodOptional: core.$constructor<$ZodOptional> = /*@__PURE__*/ core.$constructor(
  "$ZodOptional",
  (inst, def) => {
    $ZodType.init(inst, def);
    // .optional() propagates absence rather than substituting for it, so a defaulted inner keeps its rung.
    util.defineLazyInternal(inst, "optin", (zod) =>
      zod.def.innerType._zod.optin === "defaulted" ? "defaulted" : "optional"
    );
    inst._zod.optout = "optional";

    util.defineLazyInternal(inst, "values", (zod) => {
      const values = (zod.def as $ZodOptionalDef).innerType._zod.values;
      return values ? new Set([...values, undefined]) : undefined;
    });
    util.defineLazyInternal(inst, "outValues", (zod) => {
      const values = outValuesOf((zod.def as $ZodOptionalDef).innerType);
      return values ? new Set([...values, undefined]) : null;
    });
    util.defineLazyInternal(inst, "pattern", (zod) => {
      const pattern = (zod.def as $ZodOptionalDef).innerType._zod.pattern;
      return pattern ? new RegExp(`^(${util.cleanRegex(pattern.source)})?$`) : undefined;
    });

    inst._zod.parse = (payload, ctx) => {
      if (payload.value === undefined) {
        // Only the top rung substitutes a value for absence; everything else leaves it intact, which is what .optional() means.
        if (def.innerType._zod.optin !== "defaulted") return payload;
        // Its own payload, for the same reason $ZodCatch gets one: a pipe forwards an unrecognized key through the caller's issues array, and this must not read that as the substituting schema failing and drop it.
        const result = def.innerType._zod.run({ value: payload.value, issues: [] }, ctx);
        if (result instanceof Promise) return result.then((result) => handleOptionalResult(payload, result));
        return handleOptionalResult(payload, result);
      }
      return def.innerType._zod.run(payload, ctx);
    };
  }
);

////////////////////////////////////////////////
////////////////////////////////////////////////
//////////                            //////////
//////////      $ZodExactOptional     //////////
//////////                            //////////
////////////////////////////////////////////////
////////////////////////////////////////////////

// Def extends $ZodOptionalDef (no additional fields needed)
export interface $ZodExactOptionalDef<out T extends SomeType = $ZodType> extends $ZodOptionalDef<T> {}

// Internals extends $ZodOptionalInternals but narrows output/input types (removes | undefined)
export interface $ZodExactOptionalInternals<out T extends SomeType = $ZodType> extends $ZodOptionalInternals<T> {
  def: $ZodExactOptionalDef<T>;
  output: core.output<T>; // NO | undefined (narrowed from parent)
  input: core.input<T>; // NO | undefined (narrowed from parent)
}

export interface $ZodExactOptional<T extends SomeType = $ZodType> extends $ZodType {
  _zod: $ZodExactOptionalInternals<T>;
}

export const $ZodExactOptional: core.$constructor<$ZodExactOptional> = /*@__PURE__*/ core.$constructor(
  "$ZodExactOptional",
  (inst, def) => {
    // Call parent init - inherits optin/optout = "optional"
    $ZodOptional.init(inst, def);

    // Override values/pattern to NOT add undefined
    util.defineLazyInternal(inst, "values", (zod) => zod.def.innerType._zod.values);
    util.defineLazyInternal(inst, "outValues", (zod) => outValuesOf(zod.def.innerType) ?? null);
    util.defineLazyInternal(inst, "pattern", (zod) => zod.def.innerType._zod.pattern);

    // Override parse to just delegate (no undefined handling)
    inst._zod.parse = (payload, ctx) => {
      return def.innerType._zod.run(payload, ctx);
    };
  }
);

////////////////////////////////////////////
////////////////////////////////////////////
//////////                        //////////
//////////      $ZodNullable      //////////
//////////                        //////////
////////////////////////////////////////////
////////////////////////////////////////////
export interface $ZodNullableDef<out T extends SomeType = $ZodType> extends $ZodTypeDef {
  type: "nullable";
  innerType: T;
}

export interface $ZodNullableInternals<out T extends SomeType = $ZodType>
  extends $ZodTypeInternals<core.output<T> | null, core.input<T> | null> {
  def: $ZodNullableDef<T>;
  optin: T["_zod"]["optin"];
  optout: T["_zod"]["optout"];
  isst: never;
  values: T["_zod"]["values"];
  pattern: T["_zod"]["pattern"];
}

export interface $ZodNullable<T extends SomeType = $ZodType> extends $ZodType {
  _zod: $ZodNullableInternals<T>;
}

export const $ZodNullable: core.$constructor<$ZodNullable> = /*@__PURE__*/ core.$constructor(
  "$ZodNullable",
  (inst, def) => {
    $ZodType.init(inst, def);
    util.defineLazyInternal(inst, "optin", (zod) => zod.def.innerType._zod.optin);
    util.defineLazyInternal(inst, "optout", (zod) => zod.def.innerType._zod.optout);

    util.defineLazyInternal(inst, "pattern", (zod) => {
      const pattern = zod.def.innerType._zod.pattern;
      return pattern ? new RegExp(`^(${util.cleanRegex(pattern.source)}|null)$`) : undefined;
    });

    util.defineLazyInternal(inst, "values", (zod) => {
      return zod.def.innerType._zod.values ? new Set([...zod.def.innerType._zod.values, null]) : undefined;
    });
    util.defineLazyInternal(inst, "outValues", (zod) => {
      const v = outValuesOf(zod.def.innerType);
      return v ? new Set([...v, null]) : null;
    });

    inst._zod.parse = (payload, ctx) => {
      // Forward direction (decode): allow null to pass through
      if (payload.value === null) return payload;
      return def.innerType._zod.run(payload, ctx);
    };
  }
);
// );

////////////////////////////////////////////
////////////////////////////////////////////
//////////                        //////////
//////////      $ZodDefault       //////////
//////////                        //////////
////////////////////////////////////////////
////////////////////////////////////////////
export interface $ZodDefaultDef<out T extends SomeType = $ZodType> extends $ZodTypeDef {
  type: "default";
  innerType: T;
  /** The default value. May be a getter. */
  defaultValue: util.NoUndefined<core.output<T>>;
}

export interface $ZodDefaultInternals<out T extends SomeType = $ZodType>
  extends $ZodTypeInternals<util.NoUndefined<core.output<T>>, core.input<T> | undefined> {
  def: $ZodDefaultDef<T>;
  optin: "defaulted";
  optout?: "optional" | undefined; // required
  isst: never;
  values: T["_zod"]["values"];
}

export interface $ZodDefault<T extends SomeType = $ZodType> extends $ZodType {
  _zod: $ZodDefaultInternals<T>;
}

export const $ZodDefault: core.$constructor<$ZodDefault> = /*@__PURE__*/ core.$constructor(
  "$ZodDefault",
  (inst, def) => {
    $ZodType.init(inst, def);

    // inst._zod.qin = "true";
    inst._zod.optin = "defaulted";
    util.defineLazyInternal(inst, "values", (zod) => zod.def.innerType._zod.values);
    util.defineLazyInternal(inst, "outValues", (zod) => outValuesOf(zod.def.innerType) ?? null);

    inst._zod.parse = (payload, ctx) => {
      if (ctx.direction === "backward") {
        return def.innerType._zod.run(payload, ctx);
      }

      // Forward direction (decode): apply defaults for undefined input
      if (payload.value === undefined) {
        payload.value = def.defaultValue;
        /**
         * $ZodDefault returns the default value immediately in forward direction.
         * It doesn't pass the default value into the validator ("prefault"). There's no reason to pass the default value through validation. The validity of the default is enforced by TypeScript statically. Otherwise, it's the responsibility of the user to ensure the default is valid. In the case of pipes with divergent in/out types, you can specify the default on the `in` schema of your ZodPipe to set a "prefault" for the pipe.   */
        return payload;
      }
      // Forward direction: continue with default handling
      const result = def.innerType._zod.run(payload, ctx);
      if (result instanceof Promise) {
        return result.then((result) => handleDefaultResult(result, def));
      }
      return handleDefaultResult(result, def);
    };
  }
);

function handleDefaultResult(payload: ParsePayload, def: $ZodDefaultDef) {
  if (payload.value === undefined) {
    payload.value = def.defaultValue;
  }
  return payload;
}

////////////////////////////////////////////
////////////////////////////////////////////
//////////                        //////////
//////////      $ZodPrefault      //////////
//////////                        //////////
////////////////////////////////////////////
////////////////////////////////////////////

export interface $ZodPrefaultDef<out T extends SomeType = $ZodType> extends $ZodTypeDef {
  type: "prefault";
  innerType: T;
  /** The default value. May be a getter. */
  defaultValue: core.input<T>;
}

export interface $ZodPrefaultInternals<out T extends SomeType = $ZodType>
  extends $ZodTypeInternals<core.output<T>, core.input<T> | undefined> {
  def: $ZodPrefaultDef<T>;
  optin: "defaulted";
  optout?: "optional" | undefined;
  isst: never;
  values: T["_zod"]["values"];
}

export interface $ZodPrefault<T extends SomeType = $ZodType> extends $ZodType {
  _zod: $ZodPrefaultInternals<T>;
}

export const $ZodPrefault: core.$constructor<$ZodPrefault> = /*@__PURE__*/ core.$constructor(
  "$ZodPrefault",
  (inst, def) => {
    $ZodType.init(inst, def);

    inst._zod.optin = "defaulted";
    util.defineLazyInternal(inst, "values", (zod) => zod.def.innerType._zod.values);
    util.defineLazyInternal(inst, "outValues", (zod) => outValuesOf(zod.def.innerType) ?? null);

    inst._zod.parse = (payload, ctx) => {
      if (ctx.direction === "backward") {
        return def.innerType._zod.run(payload, ctx);
      }

      // Forward direction (decode): apply prefault for undefined input
      if (payload.value === undefined) {
        payload.value = def.defaultValue;
      }
      return def.innerType._zod.run(payload, ctx);
    };
  }
);

///////////////////////////////////////////////
///////////////////////////////////////////////
//////////                           //////////
//////////      $ZodNonOptional      //////////
//////////                           //////////
///////////////////////////////////////////////
///////////////////////////////////////////////
export interface $ZodNonOptionalDef<out T extends SomeType = $ZodType> extends $ZodTypeDef {
  type: "nonoptional";
  innerType: T;
}

export interface $ZodNonOptionalInternals<out T extends SomeType = $ZodType>
  extends $ZodTypeInternals<util.NoUndefined<core.output<T>>, util.NoUndefined<core.input<T>>> {
  def: $ZodNonOptionalDef<T>;
  isst: errors.$ZodIssueInvalidType;
  values: T["_zod"]["values"];
  optin: "optional" | undefined;
  optout: "optional" | undefined;
}

export interface $ZodNonOptional<T extends SomeType = $ZodType> extends $ZodType {
  _zod: $ZodNonOptionalInternals<T>;
}

export const $ZodNonOptional: core.$constructor<$ZodNonOptional> = /*@__PURE__*/ core.$constructor(
  "$ZodNonOptional",
  (inst, def) => {
    $ZodType.init(inst, def);

    util.defineLazyInternal(inst, "values", (zod) => {
      const v = zod.def.innerType._zod.values;
      return v ? new Set([...v].filter((x) => x !== undefined)) : undefined;
    });
    util.defineLazyInternal(inst, "outValues", (zod) => {
      const v = outValuesOf(zod.def.innerType);
      return v ? new Set([...v].filter((x) => x !== undefined)) : null;
    });

    inst._zod.parse = (payload, ctx) => {
      const result = def.innerType._zod.run(payload, ctx);
      if (result instanceof Promise) {
        return result.then((result) => handleNonOptionalResult(result, inst));
      }
      return handleNonOptionalResult(result, inst);
    };
  }
);

function handleNonOptionalResult(payload: ParsePayload, inst: $ZodNonOptional) {
  if (!payload.issues.length && payload.value === undefined) {
    payload.issues.push({
      code: "invalid_type",
      expected: "nonoptional",
      input: payload.value,
      inst,
    });
  }
  return payload;
}

////////////////////////////////////////////
////////////////////////////////////////////
//////////                        //////////
//////////      $ZodCoalesce      //////////
//////////                        //////////
////////////////////////////////////////////
////////////////////////////////////////////
// export interface $ZodCoalesceDef<T extends $ZodType = $ZodType> extends $ZodTypeDef {
//   type: "coalesce";
//   innerType: T;
//   defaultValue: () => NonNullable<T['_zod']["output"]>;
// }

// export _interface $ZodCoalesceInternals<T extends $ZodType = $ZodType>
//   extends $ZodTypeInternals<NonNullable<T['_zod']["output"]>, T['_zod']["input"] | undefined | null> {
//   _def: $ZodCoalesceDef<T>;
//   _isst: errors.$ZodIssueInvalidType;
//   _qin: "true";
// }

// function handleCoalesceResult(payload: ParsePayload, def: $ZodCoalesceDef) {
//   payload.value ??= def.defaultValue();
//   return payload;
// }

// export const $ZodCoalesce: core.$constructor<{_zod: $ZodCoalesceInternals}> = /*@__PURE__*/ core.$constructor(
//   "$ZodCoalesce",
//   (inst, def) => {
//     $ZodType.init(inst, def);
// inst._zod.qin = "true";
//     inst._zod.parse = (payload, ctx) => {
//       const result = def.innerType._zod.run(payload, ctx);
//       if (result instanceof Promise) {
//         return result.then((result) => handleCoalesceResult(result, def));
//       }
//       return handleCoalesceResult(result, def);
//     };
//   }
// );

/////////////////////////////////////////////
/////////////////////////////////////////////
//////////                         //////////
//////////      $ZodSuccess        //////////
//////////                         //////////
/////////////////////////////////////////////
/////////////////////////////////////////////
export interface $ZodSuccessDef<out T extends SomeType = $ZodType> extends $ZodTypeDef {
  type: "success";
  innerType: T;
}

export interface $ZodSuccessInternals<out T extends SomeType = $ZodType>
  extends $ZodTypeInternals<boolean, core.input<T>> {
  def: $ZodSuccessDef<T>;
  isst: never;
  optin: T["_zod"]["optin"];
  optout: "optional" | undefined;
}

export interface $ZodSuccess<T extends SomeType = $ZodType> extends $ZodType {
  _zod: $ZodSuccessInternals<T>;
}

export const $ZodSuccess: core.$constructor<$ZodSuccess> = /*@__PURE__*/ core.$constructor(
  "$ZodSuccess",
  (inst, def) => {
    $ZodType.init(inst, def);

    inst._zod.parse = (payload, ctx) => {
      if (ctx.direction === "backward") {
        throw new core.$ZodEncodeError("ZodSuccess");
      }

      const result = def.innerType._zod.run(payload, ctx);
      if (result instanceof Promise) {
        return result.then((result) => {
          payload.value = result.issues.length === 0;
          return payload;
        });
      }
      payload.value = result.issues.length === 0;
      return payload;
    };
  }
);

////////////////////////////////////////////
////////////////////////////////////////////
//////////                        //////////
//////////       $ZodCatch        //////////
//////////                        //////////
////////////////////////////////////////////
////////////////////////////////////////////
export interface $ZodCatchCtx extends ParsePayload {
  /** @deprecated Use `ctx.issues` */
  error: { issues: errors.$ZodIssue[] };
  /** @deprecated Use `ctx.value` */
  input: unknown;
}
export interface $ZodCatchDef<out T extends SomeType = $ZodType> extends $ZodTypeDef {
  type: "catch";
  innerType: T;
  catchValue: (ctx: $ZodCatchCtx) => unknown;
}

export interface $ZodCatchInternals<out T extends SomeType = $ZodType>
  extends $ZodTypeInternals<core.output<T>, core.input<T>> {
  def: $ZodCatchDef<T>;
  optin: T["_zod"]["optin"];
  optout: T["_zod"]["optout"];
  isst: never;
  values: T["_zod"]["values"];
}

export interface $ZodCatch<T extends SomeType = $ZodType> extends $ZodType {
  _zod: $ZodCatchInternals<T>;
}

function handleCatchResult(payload: ParsePayload, result: ParsePayload, def: $ZodCatchDef, ctx: ParseContextInternal) {
  if (!result.issues.length) {
    payload.value = result.value;
    // The value carries up, so the flag describing it has to carry with it: a back-edge into a node still being parsed must not be frozen by an enclosing readonly, and its checks belong to the node itself. Guarded so the ordinary case adds no own property.
    if (result.memo) payload.memo = true;
    return payload;
  }

  // constant catch thunks ignore ctx, so skip finalizing issues and spreading result
  if (
    Object.prototype.hasOwnProperty.call(def.catchValue, util.CONSTANT_CATCH) &&
    (def.catchValue as { [util.CONSTANT_CATCH]?: boolean })[util.CONSTANT_CATCH]
  ) {
    payload.value = (def.catchValue as () => unknown)();
    return payload;
  }

  // Spread the inner's own payload, not ours: `value` has to stay the input the catch was handed, and the inner ran on a payload of its own so its issues are already private to this call.
  payload.value = def.catchValue({
    ...result,
    value: payload.value,
    error: {
      issues: util.finalizeIssues(result.issues, ctx),
    },
    input: payload.value,
  });
  return payload;
}

export const $ZodCatch: core.$constructor<$ZodCatch> = /*@__PURE__*/ core.$constructor("$ZodCatch", (inst, def) => {
  $ZodType.init(inst, def);
  util.defineLazyInternal(inst, "optin", (zod) =>
    zod.def.innerType._zod.optin === "defaulted" ? "defaulted" : "optional"
  );
  util.defineLazyInternal(inst, "optout", (zod) => zod.def.innerType._zod.optout);
  util.defineLazyInternal(inst, "values", (zod) => zod.def.innerType._zod.values);
  util.defineLazyInternal(inst, "outValues", (zod) => outValuesOf(zod.def.innerType) ?? null);

  const innerZod = def.innerType._zod;
  inst._zod.parse = (payload, ctx) => {
    if (ctx.direction === "backward") {
      return innerZod.run(payload, ctx);
    }

    // Forward direction (decode): apply catch logic
    const result = innerZod.run({ value: payload.value, issues: [] }, ctx);
    if (result instanceof Promise) {
      return result.then((result) => handleCatchResult(payload, result, def, ctx));
    }

    return handleCatchResult(payload, result, def, ctx);
  };
});

////////////////////////////////////////////
////////////////////////////////////////////
//////////                        //////////
//////////        $ZodNaN         //////////
//////////                        //////////
////////////////////////////////////////////
////////////////////////////////////////////
export interface $ZodNaNDef extends $ZodTypeDef {
  type: "nan";
}

export interface $ZodNaNInternals extends $ZodTypeInternals<number, number> {
  def: $ZodNaNDef;
  isst: errors.$ZodIssueInvalidType;
}

export interface $ZodNaN extends $ZodType {
  _zod: $ZodNaNInternals;
}

export const $ZodNaN: core.$constructor<$ZodNaN> = /*@__PURE__*/ core.$constructor("$ZodNaN", (inst, def) => {
  $ZodType.init(inst, def);

  inst._zod.parse = (payload, _ctx) => {
    if (typeof payload.value !== "number" || !Number.isNaN(payload.value)) {
      payload.issues.push({
        input: payload.value,
        inst,
        expected: "nan",
        code: "invalid_type",
      });
      return payload;
    }
    return payload;
  };
});

////////////////////////////////////////////
////////////////////////////////////////////
//////////                        //////////
//////////      $ZodPipe      //////////
//////////                        //////////
////////////////////////////////////////////
////////////////////////////////////////////
export interface $ZodPipeDef<A extends SomeType = $ZodType, B extends SomeType = $ZodType> extends $ZodTypeDef {
  type: "pipe";
  in: A;
  out: B;
  /** Only defined inside $ZodCodec instances. */
  transform?: (value: core.output<A>, payload: ParsePayload<core.output<A>>) => util.MaybeAsync<core.input<B>>;
  /** Only defined inside $ZodCodec instances. */
  reverseTransform?: (value: core.input<B>, payload: ParsePayload<core.input<B>>) => util.MaybeAsync<core.output<A>>;
}

export interface $ZodPipeInternals<out A extends SomeType = $ZodType, out B extends SomeType = $ZodType>
  extends $ZodTypeInternals<core.output<B>, core.input<A>> {
  def: $ZodPipeDef<A, B>;
  isst: never;
  values: A["_zod"]["values"];
  optin: A["_zod"]["optin"];
  optout: B["_zod"]["optout"];
  propValues: A["_zod"]["propValues"];
}

export interface $ZodPipe<A extends SomeType = $ZodType, B extends SomeType = $ZodType> extends $ZodType {
  _zod: $ZodPipeInternals<A, B>;
}

export const $ZodPipe: core.$constructor<$ZodPipe> = /*@__PURE__*/ core.$constructor("$ZodPipe", (inst, def) => {
  $ZodType.init(inst, def);
  util.defineLazyInternal(inst, "values", (zod) => zod.def.in._zod.values);
  util.defineLazyInternal(inst, "optin", (zod) => zod.def.in._zod.optin);
  util.defineLazyInternal(inst, "optout", (zod) => zod.def.out._zod.optout);
  util.defineLazyInternal(inst, "propValues", (zod) => zod.def.in._zod.propValues);
  util.defineLazyInternal(inst, "outValues", (zod) => outValuesOf(zod.def.out) ?? null);
  util.defineLazyInternal(inst, "outPropValues", (zod) => outPropValuesOf(zod.def.out) ?? null);

  const inZod = def.in._zod;
  const outZod = def.out._zod;
  inst._zod.parse = (payload, ctx) => {
    if (ctx.direction === "backward") {
      const right = outZod.run(payload, ctx);
      // canary pass only validates the incoming output type without running def.in
      if (ctx.skipChecks) return right;
      if (right instanceof Promise) {
        return right.then((right) => handlePipeResult(right, inZod, ctx));
      }
      return handlePipeResult(right, inZod, ctx);
    }

    const left = inZod.run(payload, ctx);
    if (left instanceof Promise) {
      return left.then((left) => handlePipeResult(left, outZod, ctx));
    }
    return handlePipeResult(left, outZod, ctx);
  };
});

function handlePipeResult(left: ParsePayload, nextZod: $ZodType["_zod"], ctx: ParseContextInternal) {
  // Any issue stops the pipe, so a failing refinement never feeds its transform. An unrecognized key is the exception: it describes the input's extra properties, not the value being piped, and an enclosing intersection may yet reconcile it.
  if (left.issues.length && left.issues.some((iss) => iss.code !== "unrecognized_keys")) {
    // prevent further checks
    left.aborted = true;
    return left;
  }
  return nextZod.run({ value: left.value, issues: left.issues }, ctx);
}

////////////////////////////////////////////
////////////////////////////////////////////
//////////                        //////////
//////////      $ZodCodec         //////////
//////////                        //////////
////////////////////////////////////////////
////////////////////////////////////////////
export interface $ZodCodecDef<A extends SomeType = $ZodType, B extends SomeType = $ZodType> extends $ZodPipeDef<A, B> {
  transform: (value: core.output<A>, payload: ParsePayload<core.output<A>>) => util.MaybeAsync<core.input<B>>;
  reverseTransform: (value: core.input<B>, payload: ParsePayload<core.input<B>>) => util.MaybeAsync<core.output<A>>;
}

export interface $ZodCodecInternals<A extends SomeType = $ZodType, B extends SomeType = $ZodType>
  extends $ZodTypeInternals<core.output<B>, core.input<A>> {
  def: $ZodCodecDef<A, B>;
  isst: never;
  values: A["_zod"]["values"];
  optin: A["_zod"]["optin"];
  optout: B["_zod"]["optout"];
  propValues: A["_zod"]["propValues"];
}

export interface $ZodCodec<A extends SomeType = $ZodType, B extends SomeType = $ZodType> extends $ZodType {
  _zod: $ZodCodecInternals<A, B>;
}

export const $ZodCodec: core.$constructor<$ZodCodec> = /*@__PURE__*/ core.$constructor("$ZodCodec", (inst, def) => {
  $ZodType.init(inst, def);
  util.defineLazyInternal(inst, "values", (zod) => zod.def.in._zod.values);
  util.defineLazyInternal(inst, "optin", (zod) => zod.def.in._zod.optin);
  util.defineLazyInternal(inst, "optout", (zod) => zod.def.out._zod.optout);
  util.defineLazyInternal(inst, "propValues", (zod) => zod.def.in._zod.propValues);
  util.defineLazyInternal(inst, "outValues", (zod) => outValuesOf(zod.def.out) ?? null);
  util.defineLazyInternal(inst, "outPropValues", (zod) => outPropValuesOf(zod.def.out) ?? null);

  inst._zod.parse = (payload, ctx) => {
    const direction = ctx.direction || "forward";
    if (direction === "forward") {
      const left = def.in._zod.run(payload, ctx);
      if (left instanceof Promise) {
        return left.then((left) => handleCodecAResult(left, def, ctx));
      }
      return handleCodecAResult(left, def, ctx);
    } else {
      const right = def.out._zod.run(payload, ctx);
      // canary pass only validates the incoming output type without invoking encode or def.in
      if (ctx.skipChecks) return right;
      if (right instanceof Promise) {
        return right.then((right) => handleCodecAResult(right, def, ctx));
      }
      return handleCodecAResult(right, def, ctx);
    }
  };
});

function handleCodecAResult(result: ParsePayload, def: $ZodCodecDef, ctx: ParseContextInternal) {
  if (result.issues.length) {
    // prevent further checks
    result.aborted = true;
    return result;
  }

  const forward = (ctx.direction || "forward") === "forward";
  const transformed = (forward ? def.transform : def.reverseTransform)(result.value, result);
  const next = forward ? def.out : def.in;
  if (transformed instanceof Promise) {
    if (ctx.async === false) core.throwAsync(transformed);
    return transformed.then((value) => handleCodecTxResult(result, value, next, ctx));
  }
  return handleCodecTxResult(result, transformed, next, ctx);
}

function handleCodecTxResult(left: ParsePayload, value: any, nextSchema: SomeType, ctx: ParseContextInternal) {
  // Check if transform added any issues
  if (left.issues.length) {
    left.aborted = true;
    util.ownPaths(left.issues, 0);
    return left;
  }

  return nextSchema._zod.run({ value, issues: left.issues }, ctx);
}

/////////////////////////////////////////////////
/////////////////////////////////////////////////
//////////                             //////////
//////////      $ZodPreprocess         //////////
//////////                             //////////
/////////////////////////////////////////////////
/////////////////////////////////////////////////
export interface $ZodPreprocessDef<B extends SomeType = $ZodType, I = unknown>
  extends $ZodPipeDef<$ZodTransform<unknown, I>, B> {
  in: $ZodTransform<unknown, I>;
  out: B;
}

export interface $ZodPreprocessInternals<B extends SomeType = $ZodType, I = unknown>
  extends $ZodPipeInternals<$ZodTransform<unknown, I>, B> {
  def: $ZodPreprocessDef<B, I>;
  optin: B["_zod"]["optin"];
  optout: B["_zod"]["optout"];
}

export interface $ZodPreprocess<B extends SomeType = $ZodType, I = unknown>
  extends $ZodPipe<$ZodTransform<unknown, I>, B> {
  _zod: $ZodPreprocessInternals<B, I>;
}

export const $ZodPreprocess: core.$constructor<$ZodPreprocess> = /*@__PURE__*/ core.$constructor(
  "$ZodPreprocess",
  (inst, def) => {
    $ZodPipe.init(inst, def);
  }
);

////////////////////////////////////////////
////////////////////////////////////////////
//////////                        //////////
//////////      $ZodReadonly      //////////
//////////                        //////////
////////////////////////////////////////////
////////////////////////////////////////////

export interface $ZodReadonlyDef<out T extends SomeType = $ZodType> extends $ZodTypeDef {
  type: "readonly";
  innerType: T;
}

export interface $ZodReadonlyInternals<out T extends SomeType = $ZodType>
  extends $ZodTypeInternals<util.MakeReadonly<core.output<T>>, util.MakeReadonly<core.input<T>>> {
  def: $ZodReadonlyDef<T>;
  optin: T["_zod"]["optin"];
  optout: T["_zod"]["optout"];
  isst: never;
  propValues: T["_zod"]["propValues"];
  values: T["_zod"]["values"];
}

export interface $ZodReadonly<T extends SomeType = $ZodType> extends $ZodType {
  _zod: $ZodReadonlyInternals<T>;
}

export const $ZodReadonly: core.$constructor<$ZodReadonly> = /*@__PURE__*/ core.$constructor(
  "$ZodReadonly",
  (inst, def) => {
    $ZodType.init(inst, def);
    util.defineLazyInternal(inst, "propValues", (zod) => zod.def.innerType._zod.propValues);
    util.defineLazyInternal(inst, "values", (zod) => zod.def.innerType._zod.values);
    util.defineLazyInternal(inst, "outPropValues", (zod) => outPropValuesOf(zod.def.innerType) ?? null);
    util.defineLazyInternal(inst, "outValues", (zod) => outValuesOf(zod.def.innerType) ?? null);
    util.defineLazyInternal(inst, "optin", (zod) => zod.def.innerType?._zod?.optin);
    util.defineLazyInternal(inst, "optout", (zod) => zod.def.innerType?._zod?.optout);

    const innerZod = def.innerType._zod;
    inst._zod.parse = (payload, ctx) => {
      if (ctx.direction === "backward") {
        return innerZod.run(payload, ctx);
      }
      const input = payload.value;
      const result = innerZod.run(payload, ctx);
      if (result instanceof Promise) {
        return result.then((r) => handleReadonlyResult(r, input));
      }
      return handleReadonlyResult(result, input);
    };
  }
);

function handleReadonlyResult(payload: ParsePayload, input: unknown): ParsePayload {
  if (payload.memo) return payload;
  if (payload.issues.length) {
    // skip freezing rejected parses unless only root reconcilable unrecognized_keys exist on a fresh freezable object
    if (
      payload.value === input ||
      ArrayBuffer.isView(payload.value) ||
      payload.issues.some((iss) => iss.code !== "unrecognized_keys" || iss.path?.length)
    ) {
      return payload;
    }
  }
  const v = payload.value;
  if (v !== null && (typeof v === "object" || typeof v === "function")) {
    payload.value = Object.freeze(v);
  }
  return payload;
}

/////////////////////////////////////////////
/////////////////////////////////////////////
//////////                         //////////
//////////   $ZodTemplateLiteral   //////////
//////////                         //////////
/////////////////////////////////////////////
/////////////////////////////////////////////

export interface $ZodTemplateLiteralDef extends $ZodTypeDef {
  type: "template_literal";
  parts: $ZodTemplateLiteralPart[];
  format?: string | undefined;
}
export interface $ZodTemplateLiteralInternals<Template extends string = string>
  extends $ZodTypeInternals<Template, Template> {
  pattern: RegExp;
  /** @internal `pattern` or linear-time matcher agreeing with `pattern` on every input. */
  matcher: { test(input: string): boolean };
  def: $ZodTemplateLiteralDef;
  isst: errors.$ZodIssueInvalidType;
}

export interface $ZodTemplateLiteral<Template extends string = string> extends $ZodType {
  _zod: $ZodTemplateLiteralInternals<Template>;
}

type LiteralPart = Exclude<util.Literal, symbol>; //string | number | boolean | null | undefined;
interface SchemaPartInternals extends $ZodTypeInternals<LiteralPart, LiteralPart> {
  pattern: RegExp;
}
interface SchemaPart extends $ZodType {
  _zod: SchemaPartInternals;
}
export type $ZodTemplateLiteralPart = LiteralPart | SchemaPart;

type UndefinedToEmptyString<T> = T extends undefined ? "" : T;
type AppendToTemplateLiteral<
  Template extends string,
  Suffix extends LiteralPart | $ZodType,
> = Suffix extends LiteralPart
  ? `${Template}${UndefinedToEmptyString<Suffix>}`
  : Suffix extends $ZodType
    ? `${Template}${core.output<Suffix> extends infer T extends LiteralPart ? UndefinedToEmptyString<T> : never}`
    : never;

export type ConcatenateTupleOfStrings<T extends string[]> = T extends [
  infer First extends string,
  ...infer Rest extends string[],
]
  ? Rest extends string[]
    ? First extends ""
      ? ConcatenateTupleOfStrings<Rest>
      : `${First}${ConcatenateTupleOfStrings<Rest>}`
    : never
  : "";
export type ConvertPartsToStringTuple<Parts extends $ZodTemplateLiteralPart[]> = {
  [K in keyof Parts]: Parts[K] extends LiteralPart
    ? `${UndefinedToEmptyString<Parts[K]>}`
    : Parts[K] extends $ZodType
      ? `${core.output<Parts[K]> extends infer T extends LiteralPart ? UndefinedToEmptyString<T> : never}`
      : never;
};

export type ToTemplateLiteral<Parts extends $ZodTemplateLiteralPart[]> = ConcatenateTupleOfStrings<
  ConvertPartsToStringTuple<Parts>
>;
// type lkjasd = ConcatenateTupleOfStrings<["Hello", " ", "World", "!"]>; // "Hello World!"
export type $PartsToTemplateLiteral<Parts extends $ZodTemplateLiteralPart[]> = [] extends Parts
  ? ``
  : Parts extends [...infer Rest, infer Last extends $ZodTemplateLiteralPart]
    ? Rest extends $ZodTemplateLiteralPart[]
      ? AppendToTemplateLiteral<$PartsToTemplateLiteral<Rest>, Last>
      : never
    : never;

// a leaf's pattern source with its own checks folded in: the last pattern-carrying check wins, else length bounds narrow the catch-all, else an integer format narrows the number form. the fold lives here instead of on `_zod.pattern` so a bundle without template literals never pays for it
function leafPattern(schema: $ZodType): string | undefined {
  const def = schema._zod.def as { pattern?: RegExp; format?: string; checks?: checks.$ZodCheck[] };
  let pattern = def.pattern;
  let isInt = !!def.format?.includes("int");
  let minimum: number | undefined;
  let maximum: number | undefined;
  for (const ch of def.checks ?? []) {
    const d = ch._zod.def as { pattern?: RegExp; format?: string; minimum?: number; maximum?: number; length?: number };
    if (d.pattern) pattern = d.pattern;
    isInt ||= !!d.format?.includes("int");
    const lo = d.minimum ?? d.length;
    const hi = d.maximum ?? d.length;
    if (lo !== undefined && (minimum === undefined || lo > minimum || Number.isNaN(lo))) minimum = lo;
    if (hi !== undefined && (maximum === undefined || hi < maximum || Number.isNaN(hi))) maximum = hi;
  }
  if (pattern) return pattern.source;
  // normalize negative, fractional, non-finite, and >MAX_SAFE_INTEGER bounds so regexes.string never emits literal-brace quantifiers
  if (minimum !== undefined || maximum !== undefined) {
    if (Number.isNaN(minimum) || Number.isNaN(maximum)) return "(?!)";
    const lo = minimum === undefined ? 0 : Math.max(0, Math.ceil(minimum));
    if (lo > Number.MAX_SAFE_INTEGER) return "(?!)";
    const rawHi = maximum === undefined ? undefined : Math.floor(maximum);
    if (rawHi !== undefined && (rawHi < 0 || lo > rawHi)) return "(?!)";
    const hi = rawHi !== undefined && rawHi <= Number.MAX_SAFE_INTEGER ? rawHi : undefined;
    return regexes.string({ minimum: lo, maximum: hi }).source;
  }
  const own = schema._zod.pattern;
  return (isInt && own === regexes.number ? regexes.integer : own)?.source;
}

// a part's pattern source. a wrapper's pattern embeds its inner pattern's source verbatim, so the folded form is substituted in place without knowing the wrapper's own composition; a union's options are joined the way the union builds its own pattern
function partPattern(schema: $ZodType): string | undefined {
  const def = schema._zod.def as { innerType?: $ZodType; options?: $ZodType[] };
  const own = schema._zod.pattern?.source;
  // lazy resolves its inner on the internals, not the def
  const inner = def.innerType ?? (schema._zod as { innerType?: $ZodType }).innerType;
  if (inner) {
    const before = inner._zod.pattern?.source;
    const after = partPattern(inner);
    if (own && before && after && after !== before) {
      return own.replace(util.cleanRegex(before), () => util.cleanRegex(after));
    }
    return own;
  }
  if (def.options) {
    const sources = def.options.map(partPattern);
    if (sources.every(Boolean)) return `^(${sources.map((s) => util.cleanRegex(s!)).join("|")})$`;
  }
  return leafPattern(schema);
}

const catchAll = /^\[\\s\\S\](?:\*|\{(\d+),\})$/;
const loneBackslash = /(?:^|[^\\])(?:\\\\)*\\$/;

// the public source, plus a parse-time one where a catch-all followed by a literal and another catch-all stops at the literal's first occurrence, since the next catch-all absorbs any later split
function templateSources(parts: $ZodTemplateLiteralPart[]): [string, string] {
  const regexParts: string[] = [];
  let fast = "";
  // escaped literal text after the pending catch-all, whose minimum length is `min` (-1 when none is pending)
  let lit = "";
  let min = -1;
  const flush = () => {
    if (min >= 0) fast += `[\\s\\S]{${min},}${lit}`;
    min = -1;
    lit = "";
  };
  for (const part of parts) {
    let src: string;
    // undefined for a literal, null for any other non-catch-all part
    let any: RegExpExecArray | null | undefined;
    if (typeof part === "object" && part !== null) {
      // is Zod schema
      const source = partPattern(part);
      if (!source) {
        throw new Error(`Invalid template literal part, no pattern found: ${[...(part as any)._zod.traits].shift()}`);
      }
      src = util.cleanRegex(source);
      any = catchAll.exec(src);
      // a lone trailing backslash would escape the catch-all's first character
      if (any && loneBackslash.test(regexParts[regexParts.length - 1]!)) any = null;
    } else if (part === null || util.primitiveTypes.has(typeof part)) {
      src = util.escapeRegex(`${part}`);
    } else {
      throw new Error(`Invalid template literal part: ${part}`);
    }
    if (any) {
      if (lit) fast += `[\\s\\S]{${min}}(?:(?!${lit})[\\s\\S])*${lit}`;
      min = (lit || min < 0 ? 0 : min) + (+any[1]! || 0);
      lit = "";
    } else if (any === undefined && min >= 0) lit += src;
    else {
      flush();
      fast += src;
    }
    regexParts.push(src);
  }
  flush();
  return [regexParts.join(""), fast];
}

export const $ZodTemplateLiteral: core.$constructor<$ZodTemplateLiteral> = /*@__PURE__*/ core.$constructor(
  "$ZodTemplateLiteral",
  (inst, def) => {
    $ZodType.init(inst, def);
    const [source, fast] = templateSources(def.parts);
    const pattern = new RegExp(`^${source}$`);
    inst._zod.pattern = pattern;
    inst._zod.matcher = makeTemplateMatcher(pattern, source, fast);

    inst._zod.parse = (payload, _ctx) => {
      if (typeof payload.value !== "string") {
        payload.issues.push({
          input: payload.value,
          inst,
          expected: "string",
          code: "invalid_type",
        });
        return payload;
      }

      if (!inst._zod.matcher.test(payload.value)) {
        payload.issues.push({
          input: payload.value,
          inst,

          code: "invalid_format",
          format: def.format ?? "template_literal",
          pattern: inst._zod.pattern.source,
        });
        return payload;
      }

      return payload;
    };
  }
);

//////////////////////////////////////////
//////////////////////////////////////////
//////////                      //////////
//////////     $ZodFunction     //////////
//////////                      //////////
//////////////////////////////////////////
//////////////////////////////////////////
export type $ZodFunctionArgs = $ZodType<unknown[], unknown[]>;
export type $ZodFunctionIn = $ZodFunctionArgs;
export type $ZodFunctionOut = $ZodType;

export type $InferInnerFunctionType<Args extends $ZodFunctionIn, Returns extends $ZodFunctionOut> = (
  ...args: $ZodFunctionIn extends Args ? never[] : core.output<Args>
) => core.input<Returns>;

export type $InferInnerFunctionTypeAsync<Args extends $ZodFunctionIn, Returns extends $ZodFunctionOut> = (
  ...args: $ZodFunctionIn extends Args ? never[] : core.output<Args>
) => util.MaybeAsync<core.input<Returns>>;

export type $InferOuterFunctionType<Args extends $ZodFunctionIn, Returns extends $ZodFunctionOut> = (
  ...args: $ZodFunctionIn extends Args ? never[] : core.input<Args>
) => core.output<Returns>;

export type $InferOuterFunctionTypeAsync<Args extends $ZodFunctionIn, Returns extends $ZodFunctionOut> = (
  ...args: $ZodFunctionIn extends Args ? never[] : core.input<Args>
) => Promise<core.output<Returns>>;

export interface $ZodFunctionDef<
  In extends $ZodFunctionIn = $ZodFunctionIn,
  Out extends $ZodFunctionOut = $ZodFunctionOut,
> extends $ZodTypeDef {
  type: "function";
  input: In;
  output: Out;
}

export interface $ZodFunctionInternals<Args extends $ZodFunctionIn, Returns extends $ZodFunctionOut>
  extends $ZodTypeInternals<$InferOuterFunctionType<Args, Returns>, $InferInnerFunctionType<Args, Returns>> {
  def: $ZodFunctionDef<Args, Returns>;
  isst: errors.$ZodIssueInvalidType;
}

export interface $ZodFunction<
  Args extends $ZodFunctionIn = $ZodFunctionIn,
  Returns extends $ZodFunctionOut = $ZodFunctionOut,
> extends $ZodType<any, any, $ZodFunctionInternals<Args, Returns>> {
  /** @deprecated */
  _def: $ZodFunctionDef<Args, Returns>;
  _input: $InferInnerFunctionType<Args, Returns>;
  _output: $InferOuterFunctionType<Args, Returns>;

  implement<F extends $InferInnerFunctionType<Args, Returns>>(
    func: F
  ): // allow for return type inference
  (
    ...args: Parameters<this["_output"]>
  ) => ReturnType<F> extends ReturnType<this["_output"]> ? ReturnType<F> : ReturnType<this["_output"]>;

  implementAsync<F extends $InferInnerFunctionTypeAsync<Args, Returns>>(
    func: F
  ): F extends $InferOuterFunctionTypeAsync<Args, Returns> ? F : $InferOuterFunctionTypeAsync<Args, Returns>;

  input<const Items extends util.TupleItems, const Rest extends $ZodFunctionOut = $ZodFunctionOut>(
    args: Items,
    rest?: Rest
  ): $ZodFunction<$ZodTuple<Items, Rest>, Returns>;
  input<NewArgs extends $ZodFunctionIn>(args: NewArgs): $ZodFunction<NewArgs, Returns>;
  input(...args: any[]): $ZodFunction<any, Returns>;

  output<NewReturns extends $ZodType>(output: NewReturns): $ZodFunction<Args, NewReturns>;
}

export interface $ZodFunctionParams<I extends $ZodFunctionIn, O extends $ZodType> {
  input?: I;
  output?: O;
}

export const $ZodFunction: core.$constructor<$ZodFunction> = /*@__PURE__*/ core.$constructor(
  "$ZodFunction",
  (inst, def) => {
    $ZodType.init(inst, def);
    // Defined, not assigned: the classic prototype exposes `_def` as a getter with no setter.
    util.defProp(inst, "_def", { value: def });
    inst._zod.def = def;

    inst.implement = (func) => {
      if (typeof func !== "function") {
        throw new Error("implement() must be called with a function");
      }
      // Defined inline so the closure stays anonymous: binding it to a `const` first names it, which costs 256 bytes per implemented function.
      return util.defProp(
        function (this: any, ...args: never[]) {
          const parsedArgs = inst._def.input ? parse(inst._def.input, args) : args;
          const result = Reflect.apply(func, this, parsedArgs as never[]);
          if (inst._def.output) {
            return parse(inst._def.output, result);
          }
          return result as any;
        },
        "_zod",
        { value: inst._zod, enumerable: false }
      ) as any;
    };

    inst.implementAsync = (func) => {
      if (typeof func !== "function") {
        throw new Error("implementAsync() must be called with a function");
      }
      return util.defProp(
        async function (this: any, ...args: never[]) {
          const parsedArgs = inst._def.input ? await parseAsync(inst._def.input, args) : args;
          const result = await Reflect.apply(func, this, parsedArgs as never[]);
          if (inst._def.output) {
            return await parseAsync(inst._def.output, result);
          }
          return result;
        },
        "_zod",
        { value: inst._zod, enumerable: false }
      ) as any;
    };

    inst._zod.parse = (payload, _ctx) => {
      if (typeof payload.value !== "function") {
        payload.issues.push({
          code: "invalid_type",
          expected: "function",
          input: payload.value,
          inst,
        });
        return payload;
      }

      // Check if output is a promise type to determine if we should use async implementation
      const hasPromiseOutput = inst._def.output && inst._def.output._zod.def.type === "promise";

      if (hasPromiseOutput) {
        payload.value = inst.implementAsync(payload.value);
      } else {
        payload.value = inst.implement(payload.value);
      }
      return payload;
    };

    inst.input = (...args: any[]): $ZodFunction<any, any> => {
      const F: any = inst.constructor;
      if (Array.isArray(args[0])) {
        return new F({
          type: "function",
          input: new $ZodTuple({
            type: "tuple",
            items: args[0],
            rest: args[1],
          }),
          output: inst._def.output,
        });
      }

      return new F({
        type: "function",
        input: args[0],
        output: inst._def.output,
      });
    };

    inst.output = (output) => {
      const F: any = inst.constructor;
      return new F({
        type: "function",
        input: inst._def.input,
        output,
      });
    };

    return inst;
  }
);

/////////////////////////////////////////
/////////////////////////////////////////
//////////                     //////////
//////////     $ZodPromise     //////////
//////////                     //////////
/////////////////////////////////////////
/////////////////////////////////////////
export interface $ZodPromiseDef<out T extends SomeType = $ZodType> extends $ZodTypeDef {
  type: "promise";
  innerType: T;
}

export interface $ZodPromiseInternals<out T extends SomeType = $ZodType>
  extends $ZodTypeInternals<Promise<core.output<T>>, util.MaybeAsync<core.input<T>>> {
  def: $ZodPromiseDef<T>;
  isst: never;
}

export interface $ZodPromise<T extends SomeType = $ZodType> extends $ZodType {
  _zod: $ZodPromiseInternals<T>;
}

export const $ZodPromise: core.$constructor<$ZodPromise> = /*@__PURE__*/ core.$constructor(
  "$ZodPromise",
  (inst, def) => {
    $ZodType.init(inst, def);

    inst._zod.parse = (payload, ctx) => {
      if (ctx.async === false) {
        if (payload.value instanceof Promise) core.throwAsync(payload.value);
        throw new core.$ZodAsyncError();
      }
      return Promise.resolve(payload.value).then((inner) => def.innerType._zod.run({ value: inner, issues: [] }, ctx));
    };
  }
);

//////////////////////////////////////////
//////////////////////////////////////////
//////////                      //////////
//////////      $ZodLazy        //////////
//////////                      //////////
//////////////////////////////////////////
//////////////////////////////////////////

export interface $ZodLazyDef<out T extends SomeType = $ZodType> extends $ZodTypeDef {
  type: "lazy";
  getter: () => T;
}

export interface $ZodLazyInternals<out T extends SomeType = $ZodType>
  extends $ZodTypeInternals<core.output<T>, core.input<T>> {
  def: $ZodLazyDef<T>;
  isst: never;
  /** Auto-cached way to retrieve the inner schema */
  innerType: T;
  pattern: T["_zod"]["pattern"];
  propValues: T["_zod"]["propValues"];
  optin: T["_zod"]["optin"];
  optout: T["_zod"]["optout"];
}

export interface $ZodLazy<T extends SomeType = $ZodType> extends $ZodType {
  _zod: $ZodLazyInternals<T>;
}

export const $ZodLazy: core.$constructor<$ZodLazy> = /*@__PURE__*/ core.$constructor("$ZodLazy", (inst, def) => {
  $ZodType.init(inst, def);

  // Cache the resolved inner type on the shared `def` so all clones of this lazy (e.g. via `.describe()`/`.meta()`) share the same inner instance, preserving identity for cycle detection on recursive schemas.
  util.defineLazy(inst._zod, "innerType", () => {
    const d = def as $ZodLazyDef & { _cachedInner?: $ZodType };
    if (!d._cachedInner) d._cachedInner = def.getter() as $ZodType;
    return d._cachedInner;
  });
  util.defineLazyInternal(inst, "pattern", (zod) => zod.innerType?._zod?.pattern);
  util.defineLazyInternal(inst, "propValues", (zod) => zod.innerType?._zod?.propValues);
  util.defineLazyInternal(inst, "outPropValues", (zod) =>
    zod.innerType ? (outPropValuesOf(zod.innerType) ?? null) : null
  );
  util.defineLazyInternal(inst, "outValues", (zod) => (zod.innerType ? (outValuesOf(zod.innerType) ?? null) : null));
  util.defineLazyInternal(inst, "optin", (zod) => zod.innerType?._zod?.optin ?? undefined);
  util.defineLazyInternal(inst, "optout", (zod) => zod.innerType?._zod?.optout ?? undefined);
  inst._zod.parse = (payload, ctx) => {
    const inner = inst._zod.innerType;
    return inner._zod.run(payload, ctx);
  };
});

////////////////////////////////////////
////////////////////////////////////////
//////////                    //////////
//////////     $ZodCustom     //////////
//////////                    //////////
////////////////////////////////////////
////////////////////////////////////////
export interface $ZodCustomDef<O = unknown> extends $ZodTypeDef, checks.$ZodCheckDef {
  type: "custom";
  check: "custom";
  path?: PropertyKey[] | undefined;
  error?: errors.$ZodErrorMap | undefined;
  params?: Record<string, any> | undefined;
  fn: (arg: O) => unknown;
}

export interface $ZodCustomInternals<O = unknown, I = unknown>
  extends $ZodTypeInternals<O, I>,
    checks.$ZodCheckInternals<O> {
  def: $ZodCustomDef;
  issc: errors.$ZodIssue;
  isst: never;
  bag: util.LoosePartial<{
    Class: typeof util.Class;
  }>;
}

export interface $ZodCustom<O = unknown, I = unknown> extends $ZodType {
  _zod: $ZodCustomInternals<O, I>;
}

export const $ZodCustom: core.$constructor<$ZodCustom> = /*@__PURE__*/ core.$constructor("$ZodCustom", (inst, def) => {
  checks.$ZodCheck.init(inst, def);
  $ZodType.init(inst, def);

  inst._zod.parse = (payload, _) => {
    return payload;
  };

  inst._zod.check = (payload) => {
    const input = payload.value;
    const r = def.fn(input as any);
    if (r instanceof Promise) {
      return r.then((r) => handleRefineResult(r, payload, input, inst));
    }
    handleRefineResult(r, payload, input, inst);
    return;
  };
});

function handleRefineResult(result: unknown, payload: ParsePayload, input: unknown, inst: $ZodCustom): void {
  if (!result) {
    const _iss: any = {
      code: "custom",
      input,
      inst, // incorporates params.error into issue reporting
      path: [...(inst._zod.def.path ?? [])], // incorporates params.error into issue reporting
      continue: !inst._zod.def.abort,
      // params: inst._zod.def.params,
    };
    if (inst._zod.def.params) _iss.params = inst._zod.def.params;
    payload.issues.push(util.issue(_iss));
  }
}

export type $ZodTypes =
  | $ZodString
  | $ZodNumber
  | $ZodBigInt
  | $ZodBoolean
  | $ZodDate
  | $ZodSymbol
  | $ZodUndefined
  | $ZodNullable
  | $ZodNull
  | $ZodAny
  | $ZodUnknown
  | $ZodNever
  | $ZodVoid
  | $ZodArray
  | $ZodObject
  | $ZodUnion
  | $ZodIntersection
  | $ZodTuple
  | $ZodRecord
  | $ZodMap
  | $ZodSet
  | $ZodLiteral
  | $ZodEnum
  | $ZodFunction
  | $ZodPromise
  | $ZodLazy
  | $ZodOptional
  | $ZodDefault
  | $ZodPrefault
  | $ZodTemplateLiteral
  | $ZodCustom
  | $ZodTransform
  | $ZodNonOptional
  | $ZodReadonly
  | $ZodNaN
  | $ZodPipe
  | $ZodSuccess
  | $ZodCatch
  | $ZodFile;

export type $ZodStringFormatTypes =
  | $ZodGUID
  | $ZodUUID
  | $ZodEmail
  | $ZodURL
  | $ZodEmoji
  | $ZodNanoID
  | $ZodCUID
  | $ZodCUID2
  | $ZodULID
  | $ZodXID
  | $ZodKSUID
  | $ZodISODateTime
  | $ZodISODate
  | $ZodISOTime
  | $ZodISODuration
  | $ZodIPv4
  | $ZodIPv6
  | $ZodMAC
  | $ZodCIDRv4
  | $ZodCIDRv6
  | $ZodBase64
  | $ZodBase64URL
  | $ZodE164
  | $ZodCreditCard
  | $ZodIBAN
  | $ZodJWT
  | $ZodCustomStringFormat<"hex">
  | $ZodCustomStringFormat<util.HashFormat>
  | $ZodCustomStringFormat<"hostname">
  | $ZodCustomStringFormat<"currency_code">;
