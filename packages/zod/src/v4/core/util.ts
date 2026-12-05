import type * as checks from "./checks.js";
import type { $ZodConfig } from "./core.js";
import type * as errors from "./errors.js";
import type * as schemas from "./schemas.js";

// json
export type JSONType = string | number | boolean | null | JSONType[] | { [key: string]: JSONType };
export type JWTAlgorithm =
  | "HS256"
  | "HS384"
  | "HS512"
  | "RS256"
  | "RS384"
  | "RS512"
  | "ES256"
  | "ES384"
  | "ES512"
  | "PS256"
  | "PS384"
  | "PS512"
  | "EdDSA"
  | (string & {});

export type HashAlgorithm = "md5" | "sha1" | "sha256" | "sha384" | "sha512";
export type HashEncoding = "hex" | "base64" | "base64url";
export type HashFormat = `${HashAlgorithm}_${HashEncoding}`;
export type IPVersion = "v4" | "v6";
export type MimeTypes =
  | "application/json"
  | "application/xml"
  | "application/x-www-form-urlencoded"
  | "application/javascript"
  | "application/pdf"
  | "application/zip"
  | "application/vnd.ms-excel"
  | "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  | "application/msword"
  | "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  | "application/vnd.ms-powerpoint"
  | "application/vnd.openxmlformats-officedocument.presentationml.presentation"
  | "application/octet-stream"
  | "application/graphql"
  | "text/html"
  | "text/plain"
  | "text/css"
  | "text/javascript"
  | "text/csv"
  | "image/png"
  | "image/jpeg"
  | "image/gif"
  | "image/svg+xml"
  | "image/webp"
  | "audio/mpeg"
  | "audio/ogg"
  | "audio/wav"
  | "audio/webm"
  | "video/mp4"
  | "video/webm"
  | "video/ogg"
  | "font/woff"
  | "font/woff2"
  | "font/ttf"
  | "font/otf"
  | "multipart/form-data"
  | (string & {});
export type ParsedTypes =
  | "string"
  | "number"
  | "bigint"
  | "boolean"
  | "symbol"
  | "undefined"
  | "object"
  | "function"
  | "file"
  | "date"
  | "array"
  | "map"
  | "set"
  | "nan"
  | "null"
  | "promise";

// utils
export type AssertEqual<T, U> = (<V>() => V extends T ? 1 : 2) extends <V>() => V extends U ? 1 : 2 ? true : false;
export type AssertNotEqual<T, U> = (<V>() => V extends T ? 1 : 2) extends <V>() => V extends U ? 1 : 2 ? false : true;
export type AssertExtends<T, U> = T extends U ? T : never;
type ToZodMismatch<T, S extends schemas.$ZodType> = {
  "types do not match": {
    expected: T;
    received: S["_zod"]["output"];
  };
};

// Stays a `$ZodType` so it still satisfies the shape constraint, and carries a brand no real schema has so the offending property is the one TypeScript reports as unassignable.
type ToZodKeyMismatch<Expected, Received> = schemas.$ZodType & {
  "types do not match": { expected: Expected; received: Received };
};

// An enum reference and the union of exactly its members are mutually assignable but not identical, so `AssertEqual` alone rejects `z.enum(SomeEnum)` against a `SomeEnum` target. Unioning each side with a private dummy forces the union to be rebuilt, which collapses that one difference and nothing else — plain literals against an enum, member subsets, brands and `any` all still fail. The symbol is not exported, so no user type can smuggle it in and cancel a real difference.
declare const toZodDummy: unique symbol;

// Homomorphic, so `readonly` and optional modifiers survive the rebuild and only leaves are normalized. An intersection flattens here, which is why an intersection target and the flat object with the same keys match each other. A callable stops the walk because `keyof` a function is `never`, so mapping one would erase its signature and make every function compare equal.
type ToZodNormalize<T> = [T] extends [(...args: any[]) => any]
  ? T
  : [T] extends [object]
    ? { [K in keyof T]: ToZodNormalize<T[K]> }
    : T | typeof toZodDummy;

type ToZodEqual<Output, T> = AssertEqual<Output, T> extends true
  ? true
  : IsAny<Output> extends true
    ? false
    : IsAny<T> extends true
      ? false
      : AssertEqual<ToZodNormalize<Output>, ToZodNormalize<T>>;

// Rebuilds the shape with a marker on each key that disagrees, so the diagnostic names the key instead of failing the whole schema at the top level. A key the target lacks reports `expected: never`; a key the schema lacks reports `received: never`.
type ToZodShape<Shape, T> = {
  [K in keyof Shape]: Shape[K] extends schemas.$ZodType
    ? K extends keyof T
      ? ToZodEqual<Shape[K]["_zod"]["output"], T[K]> extends true
        ? Shape[K]
        : ToZodKeyMismatch<T[K], Shape[K]["_zod"]["output"]>
      : ToZodKeyMismatch<never, Shape[K]["_zod"]["output"]>
    : Shape[K];
} & { [K in Exclude<keyof T, keyof Shape>]: ToZodKeyMismatch<T[K], never> };

// Forces the mapped type to display expanded, so the error prints the keys rather than the alias name.
type ToZodExpand<X> = { [K in keyof X]: X[K] } & {};

// Only localizes when a key is genuinely at fault. A whole-type difference the per-key walk cannot see — a `readonly` modifier, an intersection versus the flat object with the same keys — leaves every key agreeing, and reporting nothing there would silently accept what the top-level check rejected.
type ToZodTarget<S extends schemas.$ZodType, T> = S extends schemas.$ZodObject<infer Shape, infer Config>
  ? T extends object
    ? AssertEqual<ToZodExpand<ToZodShape<Shape, T>>, ToZodExpand<Shape>> extends true
      ? S & ToZodMismatch<T, S>
      : schemas.$ZodObject<ToZodExpand<ToZodShape<Shape, T>>, Config>
    : S & ToZodMismatch<T, S>
  : S & ToZodMismatch<T, S>;
export type IsAny<T> = 0 extends 1 & T ? true : false;
export type Omit<T, K extends keyof T> = Pick<T, Exclude<keyof T, K>>;
export type OmitKeys<T, K extends string> = Pick<T, Exclude<keyof T, K>>;
export type MakePartial<T, K extends keyof T> = Omit<T, K> & InexactPartial<Pick<T, K>>;
export type MakeRequired<T, K extends keyof T> = Omit<T, K> & Required<Pick<T, K>>;

export type Exactly<T, X> = T & Record<Exclude<keyof X, keyof T>, never>;
export type NoUndefined<T> = T extends undefined ? never : T;
export type Whatever = {} | undefined | null;
// literal inputs widen to their primitive so a property check over `"https:"` accepts a `string` property
export type Widen<T> = T extends string
  ? string
  : T extends number
    ? number
    : T extends boolean
      ? boolean
      : T extends bigint
        ? bigint
        : T;

export type LoosePartial<T extends object> = InexactPartial<T> & {
  [k: string]: unknown;
};
export type Mask<Keys extends PropertyKey> = { [K in Keys]?: true };
export type Writeable<T> = Identity<{ -readonly [P in keyof T]: T[P] }>;
// Identity must wrap the mapped literal directly so chained pick/omit stays O(N) (~92 steps) instead of O(2^N) (~17 steps)
export type FlatPick<T, K extends keyof T> = Identity<{ [P in K]: T[P] }>;
export type InexactPartial<T> = {
  [P in keyof T]?: T[P] | undefined;
};
export type EmptyObject = Record<string, never>;
export type BuiltIn =
  | (((...args: any[]) => any) | (new (...args: any[]) => any))
  | { readonly [Symbol.toStringTag]: string }
  | Date
  | Error
  | Generator
  | Promise<unknown>
  | RegExp;
// check arrays/tuples before BuiltIn so Array subclasses with Symbol.toStringTag stay readonly, while plain objects take two checks directly to Readonly<T>
export type MakeReadonly<T> = T extends readonly unknown[]
  ? T extends [infer Head, ...infer Tail]
    ? readonly [Head, ...Tail]
    : T extends Array<infer V>
      ? ReadonlyArray<V>
      : Readonly<T>
  : T extends BuiltIn
    ? T extends Map<infer K, infer V>
      ? ReadonlyMap<K, V>
      : T extends Set<infer V>
        ? ReadonlySet<V>
        : T
    : Readonly<T>;
export type SomeObject = Record<PropertyKey, any>;
export type Identity<T> = T;
export type Flatten<T> = Identity<{ [k in keyof T]: T[k] }>;
export type Mapped<T> = { [k in keyof T]: T[k] };
export type Prettify<T> = {
  // @ts-ignore
  [K in keyof T]: T[K];
} & {};

export type NoNeverKeys<T> = {
  [k in keyof T]: [T[k]] extends [never] ? never : k;
}[keyof T];
export type NoNever<T> = Identity<{
  [k in NoNeverKeys<T>]: k extends keyof T ? T[k] : never;
}>;
export type Extend<A extends SomeObject, B extends SomeObject> = Flatten<
  // fast path when there is no keys overlap
  keyof A & keyof B extends never
    ? A & B
    : {
        [K in keyof A as K extends keyof B ? never : K]: A[K];
      } & B
>;

export type TupleItems = ReadonlyArray<schemas.SomeType>;
export type AnyFunc = (...args: any[]) => any;
export type IsProp<T, K extends keyof T> = T[K] extends AnyFunc ? never : K;
export type MaybeAsync<T> = T | Promise<T>;
export type KeyOf<T> = keyof OmitIndexSignature<T>;
export type OmitIndexSignature<T> = {
  [K in keyof T as string extends K ? never : K extends string ? K : never]: T[K];
};
export type ExtractIndexSignature<T> = {
  [K in keyof T as string extends K ? K : K extends string ? never : K]: T[K];
};
export type Keys<T extends object> = keyof OmitIndexSignature<T>;

export type SchemaClass<T extends schemas.SomeType> = {
  new (def: T["_zod"]["def"]): T;
};
export type EnumValue = string | number; // | bigint | boolean | symbol;
export type EnumLike = Readonly<Record<string, EnumValue>>;
export type ToEnum<T extends EnumValue> = Identity<{ [k in T]: k }>;
export type KeysEnum<T extends object> = ToEnum<Exclude<keyof T, symbol>>;
export type KeysArray<T extends object> = Flatten<(keyof T & string)[]>;
export type Literal = string | number | bigint | boolean | null | undefined;
export type LiteralArray = Array<Literal>;
export type Primitive = string | number | symbol | bigint | boolean | null | undefined;
export type PrimitiveArray = Array<Primitive>;
export type HasSize = { size: number };
export type HasLength = { length: number }; // string | Array<unknown> | Set<unknown> | File;
export type Numeric = number | bigint | Date;
export interface CloneParams {
  parent: boolean;
}
export type SafeParseResult<T> = SafeParseSuccess<T> | SafeParseError<T>;
export type SafeParseSuccess<out T> = { success: true; data: T; error?: never };
export type SafeParseError<out T> = {
  success: false;
  data?: never;
  error: errors.$ZodError<T>;
};

export type PropValues = Record<string, Set<Primitive>>;
export type PrimitiveSet = Set<Primitive>;

// functions
export function assertEqual<A, B>(val: AssertEqual<A, B>): AssertEqual<A, B> {
  return val;
}

export function assertNotEqual<A, B>(val: AssertNotEqual<A, B>): AssertNotEqual<A, B> {
  return val;
}

export function toZod<T>(): <S extends schemas.$ZodType>(
  schema: ToZodEqual<S["_zod"]["output"], T> extends true ? S : ToZodTarget<S, T>
) => S {
  return (schema) => schema as any;
}

export function assertIs<T>(_arg: T): void {}

export function assertNever(_x: never): never {
  throw new Error("Unexpected value in exhaustive check");
}
export function assert<T>(_: any): asserts _ is T {}

export function getEnumValues(entries: EnumLike): EnumValue[] {
  const keys = Object.keys(entries);
  const values: EnumValue[] = new Array(keys.length);
  let numericValues: Set<number> | undefined;
  for (let i = 0; i < keys.length; i++) {
    const v = entries[keys[i]!]!;
    values[i] = v;
    // omit NaN so non-numeric keys stay kept
    if (typeof v === "number" && !Number.isNaN(v)) {
      numericValues ??= new Set();
      numericValues.add(v);
    }
  }
  if (!numericValues) return values;
  const filtered: EnumValue[] = [];
  for (let i = 0; i < keys.length; i++) {
    if (!numericValues.has(+keys[i]!)) filtered.push(values[i]!);
  }
  return filtered;
}

export function joinValues<T extends Primitive[]>(array: T, separator = "|"): string {
  return array.map((val) => stringifyPrimitive(val)).join(separator);
}

export function jsonStringifyReplacer(_: string, value: any): any {
  if (typeof value === "bigint") return value.toString();
  return value;
}

// the accessor lives on a shared prototype: an own accessor makes every box a dictionary-mode object (~360 B and a slow load per read against ~100 B and an inlined getter here)
class Cached<T> {
  _getter: (() => T) | undefined;
  _value: T | undefined;

  constructor(getter: () => T) {
    this._getter = getter;
    this._value = undefined;
  }

  get value(): T {
    const getter = this._getter;
    if (getter !== undefined) {
      this._value = getter();
      this._getter = undefined;
    }
    return this._value as T;
  }
}

export function cached<T>(getter: () => T): { value: T } {
  return new Cached(getter);
}

export function nullish(input: any): boolean {
  return input === null || input === undefined;
}

/** @internal */
export function whenHasSize(payload: schemas.ParsePayload): boolean {
  const val = payload.value;
  return val != null && (val as any).size !== undefined;
}

/** @internal */
export function whenHasLength(payload: schemas.ParsePayload): boolean {
  const val = payload.value;
  return val != null && (val as any).length !== undefined;
}

export function cleanRegex(source: string): string {
  const start = source.startsWith("^") ? 1 : 0;
  const end = source.endsWith("$") ? source.length - 1 : source.length;
  return source.slice(start, end);
}

function decimalParts(n: number): [bigint, number] {
  const s = Math.abs(n).toExponential();
  const eIdx = s.indexOf("e");
  let exp = Number(s.slice(eIdx + 1));
  let mant = s.slice(0, eIdx);
  const dot = mant.indexOf(".");
  if (dot !== -1) {
    exp -= mant.length - dot - 1;
    mant = mant.slice(0, dot) + mant.slice(dot + 1);
  }
  return [BigInt(mant), exp];
}

export function floatSafeRemainder(val: number, step: number): number {
  if (!Number.isFinite(val) || !Number.isFinite(step) || step === 0) return Number.NaN;
  if (val === 0) return 0;
  const intStep = Number.isInteger(step);
  if (intStep && Math.abs(step) <= Number.MAX_SAFE_INTEGER && Math.abs(val) <= Number.MAX_SAFE_INTEGER) {
    const rem = val % step;
    return rem === 0 ? 0 : rem;
  }
  if (!intStep) {
    const ratio = val / step;
    const absRatio = Math.abs(ratio);
    // keep epsilon tolerance only where 4 * EPSILON * |ratio| stays well below 0.5 and never snaps non-zero sub-half-step values to zero
    if (absRatio < 1e12) {
      const roundedRatio = Math.round(ratio);
      if (roundedRatio !== 0 && Math.abs(ratio - roundedRatio) < 4 * Number.EPSILON * Math.max(absRatio, 1)) return 0;
      return val % step || 1;
    }
  }
  const [a, ea] = decimalParts(val);
  const [b, eb] = decimalParts(step);
  const diff = ea - eb;
  if (diff < 0) return val % step || 1;
  // modular exponentiation computes (a * 10^diff) % b in O(log diff) without allocating 10^diff
  let res = a % b;
  if (res === BigInt(0)) return 0;
  let base = BigInt(10) % b;
  let p = diff;
  while (p > 0) {
    if (p & 1) res = (res * base) % b;
    base = (base * base) % b;
    p >>= 1;
  }
  return res === BigInt(0) ? 0 : val % step || 1;
}

const EVALUATING = /* @__PURE__*/ Symbol("evaluating");

export function defineLazy<T, K extends keyof T>(object: T, key: K, getter: () => T[K]): void {
  let value: T[K] | typeof EVALUATING | undefined = undefined;
  defProp(object as object, key, {
    get() {
      if (value === EVALUATING) {
        // Circular reference detected, return undefined to break the cycle
        return undefined as T[K];
      }
      if (value === undefined) {
        value = EVALUATING;
        try {
          value = getter();
        } catch (err) {
          // memoize nothing, so a later read runs the getter again
          value = undefined;
          throw err;
        }
      }
      return value;
    },
    set(v) {
      defProp(object as object, key, {
        value: v,
        // configurable: true,
      });
      // object[key] = v;
    },
    configurable: true,
  });
}

// the key an assignment would write, converted once so a `__proto__` guard and the write see the same key
export function toPropertyKey(key: unknown): PropertyKey {
  return typeof key === "object" || typeof key === "function"
    ? Reflect.ownKeys({ [key as any]: 0 })[0]!
    : (key as PropertyKey);
}

export function objectClone(obj: object) {
  const out = Object.create(Object.getPrototypeOf(obj));
  for (const k of Reflect.ownKeys(obj)) {
    defProp(out, k, Object.getOwnPropertyDescriptor(obj, k)!);
  }
  return out;
}

export function assignProp<T extends object, K extends PropertyKey>(
  target: T,
  prop: K,
  value: K extends keyof T ? T[K] : any
): void {
  // plain assignment avoids defineProperty when the key cannot hit an existing or inherited accessor (including __proto__ and prototype pollution)
  if (prop in target) own(target, prop, value);
  else (target as any)[prop] = value;
}

/** A def's `shape` accessor, carrying whichever object it currently answers from. */
export interface ShapeGetter {
  (): Record<PropertyKey, any>;
  raw: Record<PropertyKey, any>;
}

const RAW_SHAPE: unique symbol = /*@__PURE__*/ Symbol();

export function shapeGetter(this: any): Record<PropertyKey, any> {
  const sh = { ...this[RAW_SHAPE] };
  if (this[RAW_SHAPE]) this[RAW_SHAPE] = undefined;
  return own(this, "shape", sh);
}

const SHAPE_DESC: PropertyDescriptor = {
  __proto__: null,
  configurable: true,
  enumerable: true,
  get: shapeGetter,
} as PropertyDescriptor;

/** Installs a shared lazy `shape` accessor on `def` before `"shape"` exists as a data property, keeping `def` in V8 fast mode. */
export function initShape<T extends object>(def: T, sh: Record<PropertyKey, any>): T {
  hide(def, RAW_SHAPE, sh);
  Object.defineProperty(def, "shape", SHAPE_DESC);
  return def;
}

/** Returns a descriptor's own `get` accessor, ignoring `Object.prototype.get` pollution. */
export function ownGet(desc: PropertyDescriptor | undefined): (() => any) | undefined {
  return desc && Object.prototype.hasOwnProperty.call(desc, "get") ? desc.get : undefined;
}

/**
 * Whichever object a def's `shape` currently answers from: the one the caller passed until the first read, the frozen copy after it.
 *
 * Its keys and descriptors read without invoking anything, which is what lets a discriminated union check its discriminator, and the cycle walk read a shape, without resolving a getter that references the schema being constructed. A def that answers `shape` from an accessor of its own has none.
 */
export function rawShape(def: any): Record<PropertyKey, any> | undefined {
  const desc = Object.getOwnPropertyDescriptor(def, "shape");
  if (!desc) return undefined;
  if (Object.prototype.hasOwnProperty.call(desc, "get")) {
    return desc.get === shapeGetter ? def[RAW_SHAPE] : (desc.get as ShapeGetter | undefined)?.raw;
  }
  return desc.value;
}

// where a builder reads its source's keys and descriptors, resolving only a shape a def answers for itself. A shape resolves by object spread, so only its enumerable keys are ever part of it.
function sourceShape(schema: schemas.$ZodObject): Record<PropertyKey, any> {
  return rawShape(schema._zod.def) ?? (schema._zod.def.shape as any);
}

// a key whose value is not settled yet, self-caching so every read after the first gets the same one
function deferProp(target: object, key: PropertyKey, getter: () => any): void {
  defProp(target, key, {
    get(this: any) {
      const value = getter();
      assignProp(this, key as any, value);
      return value;
    },
    enumerable: true,
    configurable: true,
  });
}

/**
 * Copies `keys` of `source`'s shape onto `target`, each value passed through `wrap`.
 *
 * A key the source has resolved is copied through now, so the derived shape states it outright and nothing has to resolve it to learn what it holds. A key the source still defers stays deferred, and reads back through the source's own `shape`, so it resolves once and both shapes get that one schema.
 */
function mirrorShape(
  target: object,
  source: schemas.$ZodObject,
  keys: PropertyKey[],
  wrap?: ((value: any, key: PropertyKey) => any) | null,
  raw: Record<PropertyKey, any> = sourceShape(source)
): void {
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i]!;
    const desc = Object.getOwnPropertyDescriptor(raw, key);
    if (!desc?.enumerable) continue;
    if (ownGet(desc)) {
      deferProp(target, key, () => {
        const value = (source._zod.def.shape as any)[key];
        return wrap ? wrap(value, key) : value;
      });
    } else {
      const val = Object.prototype.hasOwnProperty.call(desc, "value") ? desc.value : undefined;
      assignProp(target, key as any, wrap ? wrap(val, key) : val);
    }
  }
}

// same, for a plain shape a caller passed rather than a schema's
function mirrorProps(target: object, source: Record<PropertyKey, any>): void {
  const keys = Reflect.ownKeys(source);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i]!;
    const desc = Object.getOwnPropertyDescriptor(source, key);
    if (!desc?.enumerable) continue;
    if (ownGet(desc)) deferProp(target, key, () => source[key as any]);
    else assignProp(target, key as any, Object.prototype.hasOwnProperty.call(desc, "value") ? desc.value : undefined);
  }
}

export function mergeDefs(...defs: Record<string, any>[]): any {
  const out: Record<PropertyKey, any> = {};
  for (let i = 0; i < defs.length; i++) {
    const def = defs[i]!;
    const keys = Reflect.ownKeys(def);
    for (let j = 0; j < keys.length; j++) {
      const k = keys[j]!;
      if (i + 1 < defs.length) {
        let overridden = false;
        for (let m = i + 1; m < defs.length; m++) {
          if (Object.prototype.hasOwnProperty.call(defs[m]!, k)) {
            overridden = true;
            break;
          }
        }
        if (overridden) continue;
      }
      const d = Object.getOwnPropertyDescriptor(def, k)!;
      if (
        !Object.prototype.hasOwnProperty.call(d, "value") ||
        !d.enumerable ||
        !d.writable ||
        !d.configurable ||
        k in Object.prototype
      ) {
        defProp(out, k, d);
      } else {
        out[k] = d.value;
      }
    }
  }
  return out;
}

// clones an object def with a fresh lazy shape without redefining `shape`, keeping derived defs in v8 fast mode
function cloneObjectDef(
  def: Record<string, any>,
  newShape: Record<PropertyKey, any>,
  checks?: unknown,
  catchallFrom?: schemas.$ZodObject
): any {
  const out: Record<PropertyKey, any> = {};
  const names = Object.getOwnPropertyNames(def);
  for (let i = 0; i < names.length; i++) {
    const k = names[i]!;
    if (k === "shape" || (checks !== undefined && k === "checks") || (catchallFrom !== undefined && k === "catchall")) {
      continue;
    }
    const d = Object.getOwnPropertyDescriptor(def, k)!;
    if (
      !Object.prototype.hasOwnProperty.call(d, "value") ||
      !d.enumerable ||
      !d.writable ||
      !d.configurable ||
      k in Object.prototype
    ) {
      defProp(out, k, d);
    } else {
      out[k] = d.value;
    }
  }
  const syms = Object.getOwnPropertySymbols(def);
  for (let i = 0; i < syms.length; i++) {
    const k = syms[i]!;
    if (k === RAW_SHAPE) continue;
    defProp(out, k, Object.getOwnPropertyDescriptor(def, k)!);
  }
  if (checks !== undefined) {
    if ("checks" in Object.prototype) own(out, "checks", checks);
    else out.checks = checks;
  }
  if (catchallFrom !== undefined) {
    defProp(out, "catchall", {
      enumerable: true,
      configurable: true,
      get() {
        return catchallFrom._zod.def.catchall;
      },
    });
  }
  return initShape(out, newShape);
}

/** Clones a schema def while overriding a single string property, preserving getters and descriptors. */
export function cloneDefWith(def: Record<string, any>, key: string, value: unknown): any {
  const out: Record<PropertyKey, any> = {};
  const names = Object.getOwnPropertyNames(def);
  for (let i = 0; i < names.length; i++) {
    const k = names[i]!;
    if (k === key) continue;
    const d = Object.getOwnPropertyDescriptor(def, k)!;
    if (
      !Object.prototype.hasOwnProperty.call(d, "value") ||
      !d.enumerable ||
      !d.writable ||
      !d.configurable ||
      k in Object.prototype
    ) {
      defProp(out, k, d);
    } else {
      out[k] = d.value;
    }
  }
  const syms = Object.getOwnPropertySymbols(def);
  for (let i = 0; i < syms.length; i++) {
    const k = syms[i]!;
    defProp(out, k, Object.getOwnPropertyDescriptor(def, k)!);
  }
  if (key in Object.prototype) own(out, key, value);
  else out[key] = value;
  return out;
}

export function cloneDef(schema: schemas.$ZodType): any {
  return mergeDefs(schema._zod.def);
}

export function getElementAtPath(obj: any, path: (string | number)[] | null | undefined): any {
  if (!path) return obj;
  return path.reduce((acc, key) => acc?.[key], obj);
}

export function promiseAllObject<T extends object>(promisesObj: T): Promise<{ [k in keyof T]: Awaited<T[k]> }> {
  const keys = Object.keys(promisesObj);
  const promises = keys.map((key) => (promisesObj as any)[key]);

  return Promise.all(promises).then((results) => {
    const resolvedObj: any = {};
    for (let i = 0; i < keys.length; i++) {
      resolvedObj[keys[i]!] = results[i];
    }
    return resolvedObj;
  });
}

export function randomString(length = 10): string {
  const chars = "abcdefghijklmnopqrstuvwxyz";
  let str = "";
  for (let i = 0; i < length; i++) {
    str += chars[Math.floor(Math.random() * chars.length)];
  }
  return str;
}

export function esc(str: string): string {
  return JSON.stringify(str);
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export const captureStackTrace: (targetObject: object, constructorOpt?: Function) => void = /*@__PURE__*/ (() =>
  (Error as any).captureStackTrace ?? (() => {}))();

export function isObject(data: any): data is Record<PropertyKey, unknown> {
  return typeof data === "object" && data !== null && !Array.isArray(data);
}

export const allowsEval: { value: boolean } = /* @__PURE__*/ cached(() => {
  // Skip the probe under `jitless`: strict CSPs report the caught `new Function` as a `securitypolicyviolation` even though the throw is swallowed.
  if ((globalThis as { __zod_globalConfig?: $ZodConfig }).__zod_globalConfig?.jitless) {
    return false;
  }

  // @ts-ignore
  if (typeof navigator !== "undefined" && navigator?.userAgent?.includes("Cloudflare")) {
    return false;
  }

  try {
    const F = Function;
    new F("");
    return true;
  } catch (_) {
    return false;
  }
});

export function isPlainObject(o: any): o is Record<PropertyKey, unknown> {
  if (isObject(o) === false) return false;

  // modified constructor
  const ctor = o.constructor;
  if (ctor === undefined) return true;

  if (typeof ctor !== "function") return true;

  // modified prototype
  const prot = ctor.prototype;
  if (isObject(prot) === false) return false;

  // ctor doesn't have static `isPrototypeOf`
  if (Object.prototype.hasOwnProperty.call(prot, "isPrototypeOf") === false) {
    return false;
  }

  return true;
}

export function shallowClone(o: any): any {
  if (isPlainObject(o)) return { ...o };
  if (Array.isArray(o)) return [...o];
  if (o instanceof Map) return new Map(o);
  if (o instanceof Set) return new Set(o);
  if (o instanceof Date) return new Date(o.getTime());
  return o;
}

export function numKeys(data: any): number {
  let keyCount = 0;
  for (const key in data) {
    if (Object.prototype.hasOwnProperty.call(data, key)) {
      keyCount++;
    }
  }
  return keyCount;
}

export const getParsedType = (data: any): ParsedTypes => {
  const t = typeof data;

  switch (t) {
    case "undefined":
      return "undefined";

    case "string":
      return "string";

    case "number":
      return Number.isNaN(data) ? "nan" : "number";

    case "boolean":
      return "boolean";

    case "function":
      return "function";

    case "bigint":
      return "bigint";

    case "symbol":
      return "symbol";

    case "object":
      if (Array.isArray(data)) {
        return "array";
      }
      if (data === null) {
        return "null";
      }
      if (data.then && typeof data.then === "function" && data.catch && typeof data.catch === "function") {
        return "promise";
      }
      if (typeof Map !== "undefined" && data instanceof Map) {
        return "map";
      }
      if (typeof Set !== "undefined" && data instanceof Set) {
        return "set";
      }
      if (typeof Date !== "undefined" && data instanceof Date) {
        return "date";
      }
      // @ts-ignore
      if (typeof File !== "undefined" && data instanceof File) {
        return "file";
      }
      return "object";

    default:
      throw new Error(`Unknown data type: ${t}`);
  }
};

export const propertyKeyTypes: Set<string> = /* @__PURE__*/ new Set(["string", "number", "symbol"]);
export const primitiveTypes: Set<string> = /* @__PURE__*/ new Set([
  "string",
  "number",
  "bigint",
  "boolean",
  "symbol",
  "undefined",
]);
export function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const _reToString = /*@__PURE__*/ (() => RegExp.prototype.toString)();
const _reStrCache = /*@__PURE__*/ new WeakMap<RegExp, string>();

// cache RegExp.prototype.toString for plain RegExps whose source/flags are immutable
/** @internal */
export function regexToString(p: RegExp): string {
  if (
    Object.getPrototypeOf(p) !== RegExp.prototype ||
    p.toString !== _reToString ||
    Object.prototype.hasOwnProperty.call(p, "source") ||
    Object.prototype.hasOwnProperty.call(p, "flags")
  ) {
    return p.toString();
  }
  let s = _reStrCache.get(p);
  if (s === undefined) {
    s = _reToString.call(p);
    _reStrCache.set(p, s);
  }
  return s;
}

// zod-specific utils
export function clone<T extends schemas.$ZodType>(inst: T, def?: T["_zod"]["def"], params?: CloneParams): T {
  const cl = new inst._zod.constr(def ?? inst._zod.def);
  if (!def || params?.parent) cl._zod.parent = inst;
  return cl as any;
}

export type EmptyToNever<T> = keyof T extends never ? never : T;

export type Normalize<T> = T extends undefined
  ? never
  : T extends Record<any, any>
    ? Flatten<
        {
          [k in keyof Omit<T, "error" | "message">]: T[k];
        } & ("error" extends keyof T
          ? {
              error?: Exclude<T["error"], string>;
              // path?: PropertyKey[] | undefined;
              // message?: string | undefined;
            }
          : unknown)
      >
    : never;

export function normalizeParams<T>(params: T): Normalize<T> {
  if (!params) return {} as any;
  if (typeof params === "string") return { error: () => params } as any;
  if ((params as any).message !== undefined) {
    if ((params as any).error !== undefined) throw new Error("Cannot specify both `message` and `error` params");
    (params as any).error = (params as any).message;
  }
  delete (params as any).message;
  if (typeof (params as any).error === "string") return { ...params, error: () => (params as any).error } as any;
  return params as any;
}

export function createTransparentProxy<T extends object>(getter: () => T): T {
  let target: T;
  return new Proxy(
    {},
    {
      get(_, prop, receiver) {
        target ??= getter();
        return Reflect.get(target, prop, receiver);
      },
      set(_, prop, value, receiver) {
        target ??= getter();
        return Reflect.set(target, prop, value, receiver);
      },
      has(_, prop) {
        target ??= getter();
        return Reflect.has(target, prop);
      },
      deleteProperty(_, prop) {
        target ??= getter();
        return Reflect.deleteProperty(target, prop);
      },
      ownKeys(_) {
        target ??= getter();
        return Reflect.ownKeys(target);
      },
      getOwnPropertyDescriptor(_, prop) {
        target ??= getter();
        return Reflect.getOwnPropertyDescriptor(target, prop);
      },
      defineProperty(_, prop, descriptor) {
        target ??= getter();
        return Reflect.defineProperty(target, prop, descriptor);
      },
    }
  ) as T;
}

export function stringifyPrimitive(value: any): string {
  if (typeof value === "bigint") return value.toString() + "n";
  if (typeof value === "string") return `"${value}"`;
  return String(value);
}

export function optionalKeys(shape: schemas.$ZodShape): string[] {
  return Object.keys(shape).filter((k) => {
    return shape[k]!._zod.optin !== undefined && shape[k]!._zod.optout === "optional";
  });
}

export type CleanKey<T extends PropertyKey> = T extends `?${infer K}` ? K : T extends `${infer K}?` ? K : T;
export type ToCleanMap<T extends schemas.$ZodLooseShape> = {
  [k in keyof T]: k extends `?${infer K}` ? K : k extends `${infer K}?` ? K : k;
};
export type FromCleanMap<T extends schemas.$ZodLooseShape> = {
  [k in keyof T as k extends `?${infer K}` ? K : k extends `${infer K}?` ? K : k]: k;
};

// Wrapped in a pure-annotated IIFE: esbuild never tree-shakes a top-level initializer that contains a member access on `Number`, so the bare object literal survived into every bundle.
export const NUMBER_FORMAT_RANGES: Record<checks.$ZodNumberFormats, [number, number]> = /*@__PURE__*/ (() => ({
  safeint: [Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER],
  int32: [-2147483648, 2147483647],
  uint32: [0, 4294967295],
  float32: [-3.4028234663852886e38, 3.4028234663852886e38],
  float64: [-Number.MAX_VALUE, Number.MAX_VALUE],
}))();

export const BIGINT_FORMAT_RANGES: Record<checks.$ZodBigIntFormats, [bigint, bigint]> = {
  int64: [/* @__PURE__*/ BigInt("-9223372036854775808"), /* @__PURE__*/ BigInt("9223372036854775807")],
  uint64: [/* @__PURE__*/ BigInt(0), /* @__PURE__*/ BigInt("18446744073709551615")],
};

export function pick(schema: schemas.$ZodObject, mask: Record<string, unknown>): any {
  const currDef = schema._zod.def;

  const checks = currDef.checks;
  const hasChecks = checks && checks.length > 0;
  if (hasChecks) {
    throw new Error(".pick() cannot be used on object schemas containing refinements");
  }

  const raw = sourceShape(schema);
  const newShape: Writeable<schemas.$ZodShape> = {};
  mirrorShape(newShape, schema, maskedKeys(raw, mask), undefined, raw);

  return clone(schema, cloneObjectDef(currDef, newShape, [])) as any;
}

// the mask keys that select something, checked against the source's shape without resolving it
function maskedKeys(raw: Record<PropertyKey, any>, mask: object): PropertyKey[] {
  const maskKeys = Reflect.ownKeys(mask);
  const keys: PropertyKey[] = [];
  // `for...in` skips symbols, so a symbol in the mask would select nothing
  for (let i = 0; i < maskKeys.length; i++) {
    const key = maskKeys[i]!;
    if (!Object.getOwnPropertyDescriptor(raw, key)?.enumerable) {
      throw new Error(`Unrecognized key: "${String(key)}"`);
    }
    if ((mask as any)[key]) keys.push(key);
  }
  return keys;
}

export function omit(schema: schemas.$ZodObject, mask: object): any {
  const currDef = schema._zod.def;

  const checks = currDef.checks;
  const hasChecks = checks && checks.length > 0;
  if (hasChecks) {
    throw new Error(".omit() cannot be used on object schemas containing refinements");
  }

  const raw = sourceShape(schema);
  const omitted = new Set(maskedKeys(raw, mask));
  const allKeys = Reflect.ownKeys(raw);
  const kept: PropertyKey[] = [];
  for (let i = 0; i < allKeys.length; i++) {
    const key = allKeys[i]!;
    if (!omitted.has(key)) kept.push(key);
  }
  const newShape: Writeable<schemas.$ZodShape> = {};
  mirrorShape(newShape, schema, kept, undefined, raw);

  return clone(schema, cloneObjectDef(currDef, newShape, []));
}

export function extend(schema: schemas.$ZodObject, shape: schemas.$ZodShape): any {
  if (!isPlainObject(shape)) {
    throw new Error("Invalid input to extend: expected a plain object");
  }

  const currDef = schema._zod.def;
  const checks = currDef.checks;
  const hasChecks = checks && checks.length > 0;
  const raw = sourceShape(schema);
  if (hasChecks) {
    // Only throw if new shape overlaps with existing shape. Use getOwnPropertyDescriptor to check key existence without accessing values
    const shapeKeys = Reflect.ownKeys(shape);
    for (let i = 0; i < shapeKeys.length; i++) {
      if (Object.getOwnPropertyDescriptor(raw, shapeKeys[i]!) !== undefined) {
        throw new Error("Cannot overwrite keys on object schemas containing refinements. Use `.safeExtend()` instead.");
      }
    }
  }

  return clone(schema, cloneObjectDef(currDef, extended(schema, shape, raw))) as any;
}

// the source's keys, then the caller's overlaid on top
function extended(
  schema: schemas.$ZodObject,
  shape: schemas.$ZodShape,
  raw: Record<PropertyKey, any> = sourceShape(schema)
): schemas.$ZodShape {
  const newShape: Writeable<schemas.$ZodShape> = {};
  mirrorShape(newShape, schema, Reflect.ownKeys(raw), undefined, raw);
  mirrorProps(newShape, shape);
  return newShape;
}

export function safeExtend(schema: schemas.$ZodObject, shape: schemas.$ZodShape): any {
  if (!isPlainObject(shape)) {
    throw new Error("Invalid input to safeExtend: expected a plain object");
  }
  return clone(schema, cloneObjectDef(schema._zod.def, extended(schema, shape))) as any;
}

export function merge(a: schemas.$ZodObject, b: schemas.$ZodObject): any {
  if (!b?._zod?.def) {
    throw new Error("Invalid input to merge: expected an object schema. To merge a plain shape, use `.extend()`.");
  }
  if (a._zod.def.checks?.length) {
    throw new Error(".merge() cannot be used on object schemas containing refinements. Use .safeExtend() instead.");
  }
  const rawA = sourceShape(a);
  const rawB = sourceShape(b);
  const newShape: Writeable<schemas.$ZodShape> = {};
  mirrorShape(newShape, a, Reflect.ownKeys(rawA), undefined, rawA);
  mirrorShape(newShape, b, Reflect.ownKeys(rawB), undefined, rawB);

  return clone(a, cloneObjectDef(a._zod.def, newShape, b._zod.def.checks ?? [], b)) as any;
}

export function partial(
  Class: SchemaClass<schemas.$ZodOptional> | null,
  schema: schemas.$ZodObject,
  mask: object | undefined,
  name = "partial"
): any {
  const currDef = schema._zod.def;
  const checks = currDef.checks;
  const hasChecks = checks && checks.length > 0;
  if (hasChecks) {
    throw new Error(`.${name}() cannot be used on object schemas containing refinements`);
  }

  const raw = sourceShape(schema);
  const selected = mask ? new Set(maskedKeys(raw, mask)) : undefined;
  const newShape: Writeable<schemas.$ZodShape> = {};
  mirrorShape(
    newShape,
    schema,
    Reflect.ownKeys(raw),
    Class &&
      (selected
        ? (value, key) => (selected.has(key) ? new Class({ type: "optional", innerType: value }) : value)
        : (value) => new Class({ type: "optional", innerType: value })),
    raw
  );

  return clone(schema, cloneObjectDef(currDef, newShape, [])) as any;
}

export function required(
  Class: SchemaClass<schemas.$ZodNonOptional>,
  schema: schemas.$ZodObject,
  mask: object | undefined
): any {
  const raw = sourceShape(schema);
  const selected = mask ? new Set(maskedKeys(raw, mask)) : undefined;
  const newShape: Writeable<schemas.$ZodShape> = {};
  mirrorShape(
    newShape,
    schema,
    Reflect.ownKeys(raw),
    selected
      ? (value, key) => (selected.has(key) ? new Class({ type: "nonoptional", innerType: value }) : value)
      : (value) => new Class({ type: "nonoptional", innerType: value }),
    raw
  );

  return clone(schema, cloneObjectDef(schema._zod.def, newShape)) as any;
}

export type Constructor<T, Def extends any[] = any[]> = new (...args: Def) => T;

// invalid_type | too_big | too_small | invalid_format | not_multiple_of | unrecognized_keys | invalid_union | invalid_key | invalid_element | invalid_value | custom
export function aborted(x: schemas.ParsePayload, startIndex = 0, explicit = false): boolean {
  if (x.aborted === true) return true;
  for (let i = startIndex; i < x.issues.length; i++) {
    if (explicit ? x.issues[i]!.continue === false : x.issues[i]!.continue !== true) return true;
  }
  return false;
}

// Checks for explicit abort (continue === false), as opposed to implicit abort (continue === undefined). Used to respect `abort: true` in .refine() even for checks that have a `when` function.
export function explicitlyAborted(x: schemas.ParsePayload, startIndex = 0): boolean {
  return aborted(x, startIndex, true);
}

export function prefixIssues(path: PropertyKey, issues: errors.$ZodRawIssue[]): errors.$ZodRawIssue[] {
  return issues.map((iss) => {
    if (iss.path) iss.path.unshift(path);
    else (iss as any).path = [path];
    return iss;
  });
}

/** Prefixes each issue's path with `path` in place and appends it to `target`. */
export function pushPrefixed(target: errors.$ZodRawIssue[], path: PropertyKey, issues: errors.$ZodRawIssue[]): void {
  // a loop, since spreading a long list into push() overflows the stack
  for (const iss of issues) {
    if (iss.path) iss.path.unshift(path);
    else (iss as any).path = [path];
    target.push(iss);
  }
}

export function unwrapMessage(message: string | { message: string } | undefined | null): string | undefined {
  return typeof message === "string" ? message : message?.message;
}

/* A check holds no link back to the schema it is attached to — the same check instance is shared by every clone of that schema — so the owner is stamped onto the issues a check just raised, at the only point where both are in scope. Runs on the failure path only; `start` is the issue count from before the check ran. */
/** The size checks of `defChecks` that set an upper bound ahead of any check that may rewrite the value, each paired with it. */
export function sizeCaps(defChecks: checks.$ZodCheck<never>[] | undefined): [number, checks.$ZodCheck<never>][] {
  const caps: [number, checks.$ZodCheck<never>][] = [];
  for (const ch of defChecks ?? []) {
    const d = ch._zod.def as any;
    // an overwrite, or a check function without a predicate, may replace the value a later bound reads
    if (d.check === "overwrite" || (d.check === "custom" && !d.fn)) break;
    if (!/_(length|size)$|_equals$/.test(d.check)) continue;
    const max = d.maximum ?? d.length ?? d.size;
    if (max >= 0) caps.push([max, ch]);
  }
  return caps;
}

export function attachSchema(issues: errors.$ZodRawIssue[], start: number, inst: schemas.$ZodType): void {
  for (let i = start; i < issues.length; i++) {
    const iss = issues[i] as any;
    if (!iss.schema) iss.schema = inst;
    // a check may push a path it reuses across parses, and receivers prefix it in place
    if (iss.path) iss.path = iss.path.slice();
  }
}

/** Gives each issue from `start` on its own path, since receivers prefix a path in place. */
export function ownPaths(issues: errors.$ZodRawIssue[], start: number): void {
  for (let i = start; i < issues.length; i++) {
    const iss = issues[i] as any;
    if (iss.path) iss.path = iss.path.slice();
  }
}

export const RAW_ISSUES: unique symbol = /*@__PURE__*/ Symbol();

export function finalizeIssues(
  issues: errors.$ZodRawIssue[],
  ctx: schemas.ParseContextInternal | undefined,
  config: $ZodConfig = (globalThis as { __zod_globalConfig?: $ZodConfig }).__zod_globalConfig!
): errors.$ZodIssue[] {
  return issues.map((iss) => finalizeIssue(iss, ctx, config));
}

export function finalizeIssue(
  iss: errors.$ZodRawIssue,
  ctx: schemas.ParseContextInternal | undefined,
  config: $ZodConfig
): errors.$ZodIssue {
  // finalize deferred record/map sub-issues lazily without mutating the raw issue (which memoizer may replay)
  if ((iss as any)[RAW_ISSUES]) {
    iss = { ...iss, issues: finalizeIssues((iss as any).issues, ctx, config) } as any;
  }

  // A schema that raised an issue itself owns it outright, and outranks any stamp an enclosing check left in `attachSchema`. String formats and z.custom() are schema and check at once, so when they act as a check they defer to that stamp instead.
  const inst = iss.inst;
  const traits: Set<string> | undefined = (inst as any)?._zod?.traits;
  if (traits?.has("$ZodType")) {
    (iss as any).schema = traits.has("$ZodCheck") ? (iss.schema ?? inst) : inst;
  }

  // Decreasing specificity, first map to return a message wins. `inst` is whatever raised the issue, so a check's own map outranks the owning schema's.
  const schemaError = iss.schema !== inst ? iss.schema?._zod.def?.error : undefined;
  const message =
    iss.message ||
    (unwrapMessage(inst?._zod.def?.error?.(iss as never)) ??
      unwrapMessage(schemaError?.(iss as never)) ??
      unwrapMessage(ctx?.error?.(iss as never)) ??
      unwrapMessage(config?.customError?.(iss)) ??
      unwrapMessage(config?.localeError?.(iss)) ??
      "Invalid input");

  // an explicit own-key copy beats object rest with excluded keys, which v8 routes through a generic runtime call; Object.keys rather than for-in so an issue pushed with a prototype does not leak inherited keys, and an own __proto__ key is dropped rather than assigned through the setter
  const full: any = {};
  for (const k of Object.keys(iss)) {
    if (k === "inst" || k === "schema" || k === "continue" || k === "input" || k === "__proto__") continue;
    full[k] = (iss as any)[k];
  }
  if (!full.path) full.path = [];
  full.message = message;
  if (ctx?.reportInput) {
    full.input = iss.input;
  }
  return full;
}

export function getSizableOrigin(input: any): "set" | "map" | "file" | "unknown" {
  if (input instanceof Set) return "set";
  if (input instanceof Map) return "map";
  // @ts-ignore
  if (typeof File !== "undefined" && input instanceof File) return "file";
  return "unknown";
}

const highSurrogate = /[\uD800-\uDBFF]/;

// Code points in `str`: a surrogate pair counts once, a lone surrogate as itself. Hand-rolled because the string iterator allocates and runs ~250x slower on this path; the regex probe exits ~50x quicker for a string with no astral characters.
export function codePointLength(str: string): number {
  const units = str.length;
  if (!highSurrogate.test(str)) return units;
  let count = units;
  for (let i = 0; i < units - 1; i++) {
    if ((str.charCodeAt(i) & 0xfc00) === 0xd800 && (str.charCodeAt(i + 1) & 0xfc00) === 0xdc00) {
      count--;
      i++;
    }
  }
  return count;
}

export function getLengthableOrigin(input: any): "array" | "string" | "unknown" {
  if (Array.isArray(input)) return "array";
  if (typeof input === "string") return "string";
  return "unknown";
}

export function parsedType(data: unknown): errors.$ZodInvalidTypeExpected {
  const t = typeof data;
  switch (t) {
    case "number": {
      return Number.isNaN(data) ? "nan" : "number";
    }
    case "object": {
      if (data === null) {
        return "null";
      }
      if (Array.isArray(data)) {
        return "array";
      }

      if (Object.getPrototypeOf(data) !== Object.prototype) {
        const name = (data as { constructor?: { name?: unknown } }).constructor?.name;
        if (typeof name === "string") return name;
      }
    }
  }
  return t;
}

/** @internal */
export function parsedTypeForMessage(data: unknown): errors.$ZodInvalidTypeExpected {
  if (typeof data === "number" && !Number.isFinite(data)) return Number.isNaN(data) ? "nan" : String(data);
  return parsedType(data);
}

//////////    REFINES     //////////
export function issue(_iss: string, input: any, inst: any): errors.$ZodRawIssue;
export function issue(_iss: errors.$ZodRawIssue): errors.$ZodRawIssue;
export function issue(...args: [string | errors.$ZodRawIssue, any?, any?]): errors.$ZodRawIssue {
  const [iss, input, inst] = args;
  if (typeof iss === "string") {
    return {
      message: iss,
      code: "custom",
      input,
      inst,
    };
  }

  // a fresh path, since receivers prefix it in place and the caller may reuse the array
  return iss.path ? { ...iss, path: [...iss.path] } : { ...iss };
}

export function cleanEnum(obj: Record<string, EnumValue>): EnumValue[] {
  return Object.entries(obj)
    .filter(([k, _]) => {
      // return true if NaN, meaning it's not a number, thus a string key
      return Number.isNaN(Number.parseInt(k, 10));
    })
    .map((el) => el[1]);
}

// Codec utility functions
export function base64ToUint8Array(base64: string): InstanceType<typeof Uint8Array> {
  const binaryString = atob(base64);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binaryString = "";
  for (let i = 0; i < bytes.length; i++) {
    binaryString += String.fromCharCode(bytes[i]);
  }
  return btoa(binaryString);
}

export function base64urlToUint8Array(base64url: string): InstanceType<typeof Uint8Array> {
  const base64 = base64url.replace(/-/g, "+").replace(/_/g, "/");
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  return base64ToUint8Array(base64 + padding);
}

export function uint8ArrayToBase64url(bytes: Uint8Array): string {
  return uint8ArrayToBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
}

export function hexToUint8Array(hex: string): InstanceType<typeof Uint8Array> {
  const cleanHex = hex.replace(/^0x/, "");
  if (cleanHex.length % 2 !== 0) {
    throw new Error("Invalid hex string length");
  }
  const bytes = new Uint8Array(cleanHex.length / 2);
  for (let i = 0; i < cleanHex.length; i += 2) {
    bytes[i / 2] = Number.parseInt(cleanHex.slice(i, i + 2), 16);
  }
  return bytes;
}

export function uint8ArrayToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

// instanceof
export abstract class Class {
  constructor(..._args: any[]) {}
}

//////////    PROTOTYPE INSTALLERS     //////////
//
// Members live on the prototype and materialize per instance on first read, which keeps own-property count under the step where V8 stops using inline slots. Changing anything here means re-measuring runtime, memory and bundle size together — see "The three axes" in AGENTS.md.

/** Defines a property using a null-prototype descriptor so `Object.prototype` descriptor keys cannot corrupt it. */
export function defProp<T extends object>(obj: T, key: PropertyKey, desc: PropertyDescriptor): T {
  return Object.defineProperty(obj, key, { __proto__: null, ...desc } as PropertyDescriptor);
}

/**
 * Installs a trait's members on its prototype. Each value builds that member for the instance on first read; the built value shadows the accessor as an own property, so a detached `const { parse } = schema` keeps working.
 *
 * Call this from a `proto` initializer, which runs once per prototype — never per instance.
 */
export function members(proto: object, table: object): void {
  for (const key in table) {
    const desc = Object.getOwnPropertyDescriptor(table, key);
    if (desc) {
      // a getter installs as written, so it stays live: `description` reads through to the registry on every access. not enumerable: an object literal's is, and a prototype member never was
      if (Object.prototype.hasOwnProperty.call(desc, "get")) defProp(proto, key, { ...desc, enumerable: false });
      // a method materializes bound on first read, which is what keeps a detached member working: `const opt = schema.optional; opt()`
      else {
        const fn = desc.value;
        defProp(proto, key, {
          configurable: true,
          get(this: any) {
            // vitest's spyOn calls a prototype getter bare to find the function it wraps, so a nullish receiver answers the raw method
            return this == null ? fn : own(this, key, fn.bind(this));
          },
          set(this: any, value: unknown) {
            own(this, key, value);
          },
        });
      }
    }
  }
}

/** Shadows a prototype member with an own value, so a getter that builds from the instance runs once. */
export function own<T>(inst: object, key: PropertyKey, value: T, enumerable = true): T {
  defProp(inst, key, { configurable: true, writable: true, enumerable, value });
  return value;
}

/** Like {@link own}, for a member that was never an own data property and has to stay out of `Object.keys`. */
export function hide<T>(inst: object, key: PropertyKey, value: T): T {
  return own(inst, key, value, false);
}

/** Adds members a table derives from the instance: each builds on first read and shadows as own data, and assignment shadows the same way, as when these were own properties. */
export /*@__NO_SIDE_EFFECTS__*/ function derived<T>(
  computes: { [K in keyof T]?: (inst: T) => T[K] },
  table: ProtoOf<T>
): ProtoOf<T> {
  for (const key in computes) {
    const compute = computes[key]!;
    // an object literal's accessor is configurable and enumerable, and `members` copies the descriptor as written
    defProp(table, key, {
      configurable: true,
      enumerable: true,
      get(this: T) {
        return own(this as object, key, compute(this));
      },
      set(this: T, value: T[typeof key]) {
        own(this as object, key, value);
      },
    });
  }
  return table;
}

/** Returns the prototype to install on, or `undefined` if this group is already installed on it. */
function claim(inst: object, sentinel: string): object | undefined {
  const proto = Object.getPrototypeOf(inst);
  // Runs on every construction, so `in` rather than the costlier `hasOwnProperty.call`. Sentinels are keys the group itself defines.
  return sentinel in proto ? undefined : proto;
}

/** A trait's prototype members: a partial view of its own interface, with `this` typed as the instance. */
export type ProtoOf<T> = {
  // `infer R` resolves a polymorphic `this` return type to `T`, which a method written here can actually produce
  [K in keyof T]?: (T[K] extends (...args: infer A) => infer R ? (...args: A) => R : T[K]) | undefined;
} & ThisType<T>;

// The internals whose init chain is installing. A second call for the same one is a derived constructor overriding its base, so it must not construct another schema in between or the override is dropped.
let installing: object | undefined;

// re-entrancy stack `[zod, key, ...]` keeping `_zod` in v8 fast mode instead of shadowing with an own accessor + delete
const lazyStack: any[] = [];
let broke = false;

/**
 * Installs a lazily-derived internal on the `_zod` prototype of `inst`'s
 * constructor, computed from the internals object itself and cached there on
 * first read. One accessor per constructor rather than one per instance.
 */
export function defineLazyInternal<T extends { _zod: any }>(
  inst: T,
  key: string,
  compute: (zod: T["_zod"]) => unknown
): void {
  const proto = Object.getPrototypeOf(inst._zod);
  if (Object.prototype.hasOwnProperty.call(proto, key) && installing !== inst._zod) {
    // A repeat construction: everything is installed already. Cleared here so the reference is not held past the first construction of every type.
    installing = undefined;
    return;
  }
  installing = inst._zod;

  defProp(proto, key, {
    configurable: true,
    get(this: any) {
      for (let i = 0; i < lazyStack.length; i += 2) {
        if (lazyStack[i] === this && lazyStack[i + 1] === key) {
          broke = true;
          return undefined;
        }
      }
      const outer = broke;
      broke = false;
      lazyStack.push(this, key);
      try {
        const value = compute(this);
        // a result that resolved through a recursion break is recomputed once the graph is complete
        if (!broke) hide(this, key, value);
        return value;
      } finally {
        lazyStack.length -= 2;
        broke = broke || outer;
      }
    },
    set(this: any, value: unknown) {
      hide(this, key, value);
    },
  });
}

/**
 * Installs `key` on `inst`'s prototype, computed by `make` on first read and cached there as an own
 * data property. One accessor per constructor rather than one per instance, because an own accessor
 * puts every instance after the first into v8 dictionary mode. The key doubles as the sentinel.
 */
export function installLazyProp(inst: object, key: string, make: (self: any) => unknown, enumerable: boolean): void {
  const proto = claim(inst, key);
  if (!proto) return;
  defProp(proto, key, {
    configurable: true,
    get(this: any) {
      // Shadowed before computing, so a re-entrant read from a self-referential shape resolves to undefined instead of running the getter again. A data property rather than an accessor: an own accessor is the dictionary-mode transition this exists to avoid.
      const desc = { configurable: true, writable: true, enumerable, value: undefined as unknown };
      defProp(this, key, desc);
      // a compute that throws leaves the shadow behind, so later reads answer undefined instead of re-throwing; `defineLazyInternal`'s delete-on-catch would cost bytes in every bundle for a case only a throwing user getter reaches
      desc.value = make(this);
      defProp(this, key, desc);
      return desc.value;
    },
    set(this: any, value: unknown) {
      own(this, key, value, enumerable);
    },
  });
}

/** Marks the thunk `_catch` synthesises for a constant catch value. `Function.length` cannot tell that thunk from a user callback — rest and defaulted parameters both report arity 0 — and a user callback reads `ctx.error`, whose issues only finalize correctly against the caller's per-parse error map. Provenance can say what arity cannot. A plain string key rather than `Symbol.for`, whose call at module scope no bundler can prove pure — the same shape that anchored `urlCanParse` into every build. */
export const CONSTANT_CATCH = "~constantCatch";

/** Wraps a constant catch value in a thunk tagged with {@link CONSTANT_CATCH}. */
export function constantCatch<T>(value: T): () => T {
  const fn = () => shallowClone(value);
  (fn as { [CONSTANT_CATCH]?: boolean })[CONSTANT_CATCH] = true;
  return fn;
}

// stores immutable primitive defaults as plain data so runtime and z.compile skip per-parse getter/shallowClone overhead
export function defaultDef<T extends "default" | "prefault">(
  type: T,
  innerType: any,
  defaultValue: unknown
): { type: T; innerType: any; defaultValue: any } {
  if (typeof defaultValue === "function") {
    return {
      type,
      innerType,
      get defaultValue() {
        return (defaultValue as Function)();
      },
    };
  }
  if (typeof defaultValue === "object" && defaultValue !== null) {
    return {
      type,
      innerType,
      get defaultValue() {
        return shallowClone(defaultValue);
      },
    };
  }
  return { type, innerType, defaultValue };
}

// marks the regex wrapper `_stringFormat` synthesises so `compile` keeps direct regex codegen and `definite = true`
export const REGEX_FORMAT = "~regexFormat";
// marks pure built-in string overwrites so `compile` keeps `definite = true`
export const PURE_OVERWRITE = "~pureOverwrite";
// marks the predicate `z.instanceof(cls)` synthesises so clones keep `_zod.bag.Class` (#6607)
export const INSTANCEOF_CLASS = "~instanceofClass";
