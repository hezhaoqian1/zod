import type { $ZodCheck, $ZodStringFormats } from "./checks.js";
import { $constructor } from "./core.js";
import type { $ZodType } from "./schemas.js";
import type { StandardSchemaV1 } from "./standard-schema.js";
import * as util from "./util.js";

///////////////////////////
////     base type     ////
///////////////////////////
export interface $ZodIssueBase {
  readonly code?: string;
  readonly input?: unknown;
  readonly path: PropertyKey[];
  readonly message: string;
}

////////////////////////////////
////     issue subtypes     ////
////////////////////////////////
export type $ZodInvalidTypeExpected =
  | "string"
  | "number"
  | "int"
  | "boolean"
  | "bigint"
  | "symbol"
  | "undefined"
  | "null"
  | "never"
  | "void"
  | "date"
  | "array"
  | "object"
  | "tuple"
  | "record"
  | "map"
  | "set"
  | "file"
  | "nonoptional"
  | "nan"
  | "function"
  | (string & {}); // class names for instanceof

export interface $ZodIssueInvalidType<Input = unknown> extends $ZodIssueBase {
  readonly code: "invalid_type";
  readonly expected: $ZodInvalidTypeExpected;
  readonly input?: Input;
}

export interface $ZodIssueTooBig<Input = unknown> extends $ZodIssueBase {
  readonly code: "too_big";
  readonly origin: "number" | "int" | "bigint" | "date" | "string" | "array" | "set" | "file" | (string & {});
  readonly maximum: number | bigint;
  readonly inclusive?: boolean;
  readonly exact?: boolean;
  readonly input?: Input;
}

export interface $ZodIssueTooSmall<Input = unknown> extends $ZodIssueBase {
  readonly code: "too_small";
  readonly origin: "number" | "int" | "bigint" | "date" | "string" | "array" | "set" | "file" | (string & {});
  readonly minimum: number | bigint;
  /** True if the allowable range includes the minimum */
  readonly inclusive?: boolean;
  /** True if the allowed value is fixed (e.g.` z.length(5)`), not a range (`z.minLength(5)`) */
  readonly exact?: boolean;
  readonly input?: Input;
}

export interface $ZodIssueInvalidStringFormat extends $ZodIssueBase {
  readonly code: "invalid_format";
  readonly format: $ZodStringFormats | (string & {});
  readonly pattern?: string;
  readonly input?: string;
  readonly origin?: "string";
}

export interface $ZodIssueNotMultipleOf<Input extends number | bigint = number | bigint> extends $ZodIssueBase {
  readonly code: "not_multiple_of";
  readonly divisor: number;
  readonly input?: Input;
}

export interface $ZodIssueUnrecognizedKeys extends $ZodIssueBase {
  readonly code: "unrecognized_keys";
  readonly keys: string[];
  readonly input?: Record<string, unknown>;
}

interface $ZodIssueInvalidUnionNoMatch extends $ZodIssueBase {
  readonly code: "invalid_union";
  readonly errors: $ZodIssue[][];
  readonly input?: unknown;
  readonly discriminator?: string | undefined;
  readonly options?: util.Primitive[];
  readonly inclusive?: true;
}

interface $ZodIssueInvalidUnionMultipleMatch extends $ZodIssueBase {
  readonly code: "invalid_union";
  readonly errors: [];
  readonly input?: unknown;
  readonly discriminator?: string | undefined;
  readonly inclusive: false;
  /** Indices of the options that matched */
  readonly matches: number[];
}

export type $ZodIssueInvalidUnion = $ZodIssueInvalidUnionNoMatch | $ZodIssueInvalidUnionMultipleMatch;

export interface $ZodIssueInvalidKey<Input = unknown> extends $ZodIssueBase {
  readonly code: "invalid_key";
  readonly origin: "map" | "record";
  readonly issues: $ZodIssue[];
  readonly input?: Input;
}

export interface $ZodIssueInvalidElement<Input = unknown> extends $ZodIssueBase {
  readonly code: "invalid_element";
  readonly origin: "map" | "set";
  readonly key: unknown;
  readonly issues: $ZodIssue[];
  readonly input?: Input;
}

export interface $ZodIssueInvalidValue<Input = unknown> extends $ZodIssueBase {
  readonly code: "invalid_value";
  readonly values: util.Primitive[];
  readonly input?: Input;
}

export interface $ZodIssueCustom extends $ZodIssueBase {
  readonly code: "custom";
  readonly params?: Record<string, any> | undefined;
  readonly input?: unknown;
}

////////////////////////////////////////////
////     first-party string formats     ////
////////////////////////////////////////////

export interface $ZodIssueStringCommonFormats extends $ZodIssueInvalidStringFormat {
  format: Exclude<$ZodStringFormats, "regex" | "jwt" | "starts_with" | "ends_with" | "includes">;
}

export interface $ZodIssueStringInvalidRegex extends $ZodIssueInvalidStringFormat {
  format: "regex";
  pattern: string;
}

export interface $ZodIssueStringInvalidJWT extends $ZodIssueInvalidStringFormat {
  format: "jwt";
  algorithm?: string;
}

export interface $ZodIssueStringStartsWith extends $ZodIssueInvalidStringFormat {
  format: "starts_with";
  prefix: string;
}

export interface $ZodIssueStringEndsWith extends $ZodIssueInvalidStringFormat {
  format: "ends_with";
  suffix: string;
}

export interface $ZodIssueStringIncludes extends $ZodIssueInvalidStringFormat {
  format: "includes";
  includes: string;
}

export type $ZodStringFormatIssues =
  | $ZodIssueStringCommonFormats
  | $ZodIssueStringInvalidRegex
  | $ZodIssueStringInvalidJWT
  | $ZodIssueStringStartsWith
  | $ZodIssueStringEndsWith
  | $ZodIssueStringIncludes;

////////////////////////
////     utils     /////
////////////////////////

export type $ZodIssue =
  | $ZodIssueInvalidType
  | $ZodIssueTooBig
  | $ZodIssueTooSmall
  | $ZodIssueInvalidStringFormat
  | $ZodIssueNotMultipleOf
  | $ZodIssueUnrecognizedKeys
  | $ZodIssueInvalidUnion
  | $ZodIssueInvalidKey
  | $ZodIssueInvalidElement
  | $ZodIssueInvalidValue
  | $ZodIssueCustom;

export type $ZodIssueCode = $ZodIssue["code"];

export type $ZodInternalIssue<T extends $ZodIssueBase = $ZodIssue> = T extends any
  ? util.Flatten<
      { [K in keyof T as K extends "message" | "path" ? never : K]: T[K] } & {
        [K in keyof T as K extends "message" | "path" ? K : never]?: T[K] | undefined;
      } & {
        /** The input data */
        readonly input: unknown;
        /** The schema or check that originated this issue. */
        readonly inst?: $ZodType | $ZodCheck;
        /** The schema that owns the issue. Equal to `inst` when a schema originated the issue, and the schema the check was attached to when a check did. */
        readonly schema?: $ZodType | undefined;
        /** If `true`, Zod will continue executing checks/refinements after this issue. */
        readonly continue?: boolean | undefined;
      } & Record<string, unknown>
    >
  : never;

export type $ZodRawIssue<T extends $ZodIssueBase = $ZodIssue> = $ZodInternalIssue<T>;

export interface $ZodErrorMap<T extends $ZodIssueBase = $ZodIssue> {
  // biome-ignore lint/style/useShorthandFunctionType: interface form is public API
  (issue: $ZodRawIssue<T>): { message: string } | string | undefined | null;
}

////////////////////////    ERROR CLASS   ////////////////////////

// const ZOD_ERROR: symbol = Symbol.for("{{zod.error}}");
export interface $ZodError<T = unknown> extends Error {
  type: T;
  issues: $ZodIssue[];
  _zod: {
    output: T;
    def: $ZodIssue[];
  };
  stack?: string;
  name: string;
}

/* Computing the message eagerly is expensive (pretty-printed JSON of all
 * issues), so defer it until first read. The accessor functions and
 * descriptors are shared across instances to keep error construction
 * cheap; the computed message is cached on the internals object. The
 * setter preserves plain assignment semantics for consumers that
 * overwrite `message`. */
const _messageDesc: PropertyDescriptor = {
  get(this: $ZodError): string {
    const internals = this._zod as { def: $ZodIssue[]; message?: string };
    internals.message ??= JSON.stringify(internals.def, util.jsonStringifyReplacer, 2);
    return internals.message;
  },
  set(this: $ZodError, value: string): void {
    (this._zod as { message?: string }).message = value;
  },
  enumerable: true,
  configurable: true,
};

/* Prototypes that already carry the lazy `toString`. Seeded with the
 * intrinsics so that `init` on a foreign object — it accepts any object —
 * can never install an accessor onto a prototype we do not own. */
const _installedToString = /*@__PURE__*/ (() => new WeakSet<object>([Object.prototype, Error.prototype]))();

const initializer = (inst: $ZodError, def: $ZodIssue[]): void => {
  inst.name = "$ZodError";
  // `_zod` is already non-enumerable: $constructor's init defined it with this same descriptor
  util.defProp(inst, "issues", { value: def });
  util.defProp(inst, "message", _messageDesc);

  /* `toString` lives as a non-enumerable lazy getter on the shared
   * prototype; on first access it caches a per-instance closure so
   * detached usage still works. */
  const proto = Object.getPrototypeOf(inst);
  if (proto && !_installedToString.has(proto)) {
    _installedToString.add(proto);
    util.defProp(proto, "toString", {
      configurable: true,
      get(this: $ZodError) {
        return util.hide(this, "toString", () => this.message);
      },
      set(this: $ZodError, value: unknown) {
        util.hide(this, "toString", value);
      },
    });
  }
};

export const $ZodError: $constructor<$ZodError> = /*@__PURE__*/ $constructor("$ZodError", initializer);
interface $ZodRealError<T = any> extends $ZodError<T> {}
export const $ZodRealError: $constructor<$ZodRealError> = /*@__PURE__*/ $constructor(
  "$ZodError",
  initializer,
  undefined,
  {
    Parent: Error,
  }
);

///////////////////    ERROR UTILITIES   ////////////////////////

// flatten
export type $ZodFlattenedError<T, U = string> = _FlattenedError<T, U>;
type _FlattenedError<T, U = string> = {
  formErrors: U[];
  fieldErrors: {
    [P in keyof T]?: U[];
  };
};

// assign obj[key] as an own data property without triggering __proto__ or inherited prototype setters
function setOwn<T>(obj: any, key: PropertyKey, value: T): T {
  if (key in obj) {
    util.own(obj, key, value);
  } else {
    obj[key] = value;
  }
  return value;
}

const defaultMapper = (issue: $ZodIssue): any => issue.message;

function joinPath(a: readonly PropertyKey[], b: readonly PropertyKey[]): readonly PropertyKey[] {
  return a.length === 0 ? b : b.length === 0 ? a : [...a, ...b];
}

export function flattenError<T>(error: $ZodError<T>): _FlattenedError<T>;
export function flattenError<T, U>(error: $ZodError<T>, mapper?: (issue: $ZodIssue) => U): _FlattenedError<T, U>;
export function flattenError<T, U>(error: $ZodError<T>, mapper: (issue: $ZodIssue) => U = defaultMapper) {
  const fieldErrors: Record<PropertyKey, any> = {};
  const formErrors: U[] = [];
  const issues = error.issues;
  for (let i = 0; i < issues.length; i++) {
    const sub = issues[i]!;
    if (sub.path.length > 0) {
      const key = sub.path[0]!;
      const bucket: U[] = Object.prototype.hasOwnProperty.call(fieldErrors, key)
        ? fieldErrors[key]
        : setOwn(fieldErrors, key, []);
      bucket.push(mapper(sub));
    } else {
      formErrors.push(mapper(sub));
    }
  }
  return { formErrors, fieldErrors };
}

type _ZodFormattedError<T, U = string> = T extends [any, ...any[]]
  ? { [K in keyof T]?: $ZodFormattedError<T[K], U> }
  : T extends any[]
    ? { [k: number]: $ZodFormattedError<T[number], U> }
    : T extends object
      ? { [K in keyof T]?: $ZodFormattedError<T[K], U> }
      : any;

export type $ZodFormattedError<T, U = string> = {
  _errors: U[];
} & util.Flatten<_ZodFormattedError<T, U>>;

function processFormat<U>(
  fieldErrors: any,
  issues: $ZodIssue[],
  path: readonly PropertyKey[],
  mapper: (issue: $ZodIssue) => U
): void {
  for (let idx = 0; idx < issues.length; idx++) {
    const issue = issues[idx]!;
    if (issue.code === "invalid_union" && issue.errors.length) {
      const nextPath = joinPath(path, issue.path);
      for (let j = 0; j < issue.errors.length; j++) processFormat(fieldErrors, issue.errors[j]!, nextPath, mapper);
    } else if (issue.code === "invalid_key" || issue.code === "invalid_element") {
      processFormat(fieldErrors, issue.issues, joinPath(path, issue.path), mapper);
    } else {
      const fullpath = joinPath(path, issue.path);
      if (fullpath.length === 0) {
        fieldErrors._errors.push(mapper(issue));
      } else {
        let curr: any = fieldErrors;
        for (let i = 0; i < fullpath.length; i++) {
          const el = fullpath[i]!;
          const terminal = i === fullpath.length - 1;

          // `_errors` is reserved by this legacy format, so merge matching segments into the current node
          if (el === "_errors") {
            if (terminal) curr._errors.push(mapper(issue));
            continue;
          }

          // guard inherited prototype keys ("__proto__", "constructor") with hasOwnProperty and setOwn
          const next = Object.prototype.hasOwnProperty.call(curr, el) ? curr[el] : setOwn(curr, el, { _errors: [] });
          if (terminal) next._errors.push(mapper(issue));
          curr = next;
        }
      }
    }
  }
}

export function formatError<T>(error: $ZodError<T>): $ZodFormattedError<T>;
export function formatError<T, U>(error: $ZodError<T>, mapper?: (issue: $ZodIssue) => U): $ZodFormattedError<T, U>;
export function formatError<T, U>(error: $ZodError<T>, mapper: (issue: $ZodIssue) => U = defaultMapper) {
  const fieldErrors: $ZodFormattedError<T> = { _errors: [] } as any;
  processFormat(fieldErrors, error.issues, [], mapper);
  return fieldErrors;
}

export type $ZodErrorTree<T, U = string> = T extends util.Primitive
  ? { errors: U[] }
  : T extends [any, ...any[]]
    ? { errors: U[]; items?: { [K in keyof T]?: $ZodErrorTree<T[K], U> } }
    : T extends any[]
      ? { errors: U[]; items?: Array<$ZodErrorTree<T[number], U>> }
      : T extends object
        ? {
            errors: U[];
            properties?: { [K in keyof T]?: $ZodErrorTree<T[K], U> };
          }
        : { errors: U[] };

function processTree<U>(
  result: any,
  issues: $ZodIssue[],
  path: readonly PropertyKey[],
  mapper: (issue: $ZodIssue) => U
): void {
  for (let idx = 0; idx < issues.length; idx++) {
    const issue = issues[idx]!;
    if (issue.code === "invalid_union" && issue.errors.length) {
      const nextPath = joinPath(path, issue.path);
      for (let j = 0; j < issue.errors.length; j++) processTree(result, issue.errors[j]!, nextPath, mapper);
    } else if (issue.code === "invalid_key" || issue.code === "invalid_element") {
      processTree(result, issue.issues, joinPath(path, issue.path), mapper);
    } else {
      const fullpath = joinPath(path, issue.path);
      if (fullpath.length === 0) {
        result.errors.push(mapper(issue));
        continue;
      }

      let curr: any = result;
      for (let i = 0; i < fullpath.length; i++) {
        const el = fullpath[i]!;
        if (typeof el === "number") {
          const items: any[] = Object.prototype.hasOwnProperty.call(curr, "items")
            ? curr.items
            : setOwn(curr, "items", []);
          curr = Object.prototype.hasOwnProperty.call(items, el) ? items[el] : setOwn(items, el, { errors: [] });
        } else {
          const props = Object.prototype.hasOwnProperty.call(curr, "properties")
            ? curr.properties
            : setOwn(curr, "properties", {});
          // guard inherited keys ("__proto__", "constructor", Symbol.iterator) with hasOwnProperty and setOwn
          curr = Object.prototype.hasOwnProperty.call(props, el) ? props[el] : setOwn(props, el, { errors: [] });
        }
      }
      curr.errors.push(mapper(issue));
    }
  }
}

export function treeifyError<T>(error: $ZodError<T>): $ZodErrorTree<T>;
export function treeifyError<T, U>(error: $ZodError<T>, mapper?: (issue: $ZodIssue) => U): $ZodErrorTree<T, U>;
export function treeifyError<T, U>(error: $ZodError<T>, mapper: (issue: $ZodIssue) => U = defaultMapper) {
  const result: $ZodErrorTree<T, U> = { errors: [] } as any;
  processTree(result, error.issues, [], mapper);
  return result;
}

// ASCII identifier segment matching /^[\w$]+$/ without invoking regex engine
function isDotIdent(seg: string): boolean {
  const len = seg.length;
  if (len === 0) return false;
  for (let i = 0; i < len; i++) {
    const c = seg.charCodeAt(i);
    if (!((c >= 97 && c <= 122) || (c >= 65 && c <= 90) || (c >= 48 && c <= 57) || c === 95 || c === 36)) {
      return false;
    }
  }
  return true;
}

/** Format a ZodError as a human-readable string in the following form.
 *
 * From
 *
 * ```ts
 * ZodError {
 *   issues: [
 *     {
 *       expected: 'string',
 *       code: 'invalid_type',
 *       path: [ 'username' ],
 *       message: 'Invalid input: expected string'
 *     },
 *     {
 *       expected: 'number',
 *       code: 'invalid_type',
 *       path: [ 'favoriteNumbers', 1 ],
 *       message: 'Invalid input: expected number'
 *     }
 *   ];
 * }
 * ```
 *
 * to
 *
 * ```
 * username
 *   ✖ Expected number, received string at "username
 * favoriteNumbers[0]
 *   ✖ Invalid input: expected number
 * ```
 */
export function toDotPath(_path: readonly (string | number | symbol | StandardSchemaV1.PathSegment)[]): string {
  let out = "";
  for (let i = 0; i < _path.length; i++) {
    const raw: any = _path[i];
    const seg: PropertyKey = typeof raw === "object" ? raw.key : raw;
    if (typeof seg === "number") out += `[${seg}]`;
    else if (typeof seg === "symbol") out += `[${JSON.stringify(String(seg))}]`;
    else if (!isDotIdent(seg)) out += `[${JSON.stringify(seg)}]`;
    else out += i > 0 ? `.${seg}` : seg;
  }
  return out;
}

export function prettifyError(error: StandardSchemaV1.FailureResult): string {
  const raw = error.issues;
  const len = raw.length;
  if (len === 0) return "";
  if (len === 1) {
    const issue = raw[0]!;
    return issue.path?.length ? `✖ ${issue.message}\n  → at ${toDotPath(issue.path)}` : `✖ ${issue.message}`;
  }
  let sorted = true;
  let prevLen = raw[0]!.path?.length ?? 0;
  for (let i = 1; i < len; i++) {
    const curLen = raw[i]!.path?.length ?? 0;
    if (curLen < prevLen) {
      sorted = false;
      break;
    }
    prevLen = curLen;
  }
  const issues = sorted ? raw : [...raw].sort((a, b) => (a.path?.length ?? 0) - (b.path?.length ?? 0));
  let out = "";
  for (let i = 0; i < len; i++) {
    const issue = issues[i]!;
    if (i > 0) out += "\n";
    out += `✖ ${issue.message}`;
    if (issue.path?.length) out += `\n  → at ${toDotPath(issue.path)}`;
  }
  return out;
}
