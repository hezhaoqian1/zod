import type * as core from "./core.js";
import type { $ZodType } from "./schemas.js";

export const $output: unique symbol = /*@__PURE__*/ Symbol("ZodOutput");
export type $output = typeof $output;
export const $input: unique symbol = /*@__PURE__*/ Symbol("ZodInput");
export type $input = typeof $input;

export type $replace<Meta, S extends $ZodType> = Meta extends object | $output | $input
  ? Meta extends $output
    ? core.output<S>
    : Meta extends $input
      ? core.input<S>
      : Meta extends (infer M)[]
        ? $replace<M, S>[]
        : Meta extends (...args: infer P) => infer R
          ? (
              ...args: {
                [K in keyof P]: $replace<P[K], S>; // tuple
              }
            ) => $replace<R, S>
          : { [K in keyof Meta]: $replace<Meta[K], S> }
  : Meta;

function setMetaProp(target: any, key: PropertyKey, value: unknown): void {
  if (key in target) {
    Object.defineProperty(target, key, {
      __proto__: null,
      value,
      writable: true,
      enumerable: true,
      configurable: true,
    } as any);
  } else {
    target[key] = value;
  }
}

type MetadataType = object | undefined;
export class $ZodRegistry<Meta extends MetadataType = MetadataType, Schema extends $ZodType = $ZodType> {
  _meta!: Meta;
  _schema!: Schema;
  _map: WeakMap<Schema, $replace<Meta, Schema>> = new WeakMap();
  _idmap: Map<string, Schema> = new Map();

  add<S extends Schema>(
    schema: S,
    ..._meta: undefined extends Meta ? [$replace<Meta, S>?] : [$replace<Meta, S>]
  ): this {
    const meta: any = _meta[0];
    const nextId = meta?.id;
    const prevId = (this._map.get(schema) as any)?.id;
    if (prevId !== undefined && prevId !== nextId && this._idmap.get(prevId) === schema) {
      this._idmap.delete(prevId);
    }
    this._map.set(schema, meta!);
    if (nextId !== undefined) {
      this._idmap.set(nextId, schema);
    }
    return this as any;
  }

  clear(): this {
    this._map = new WeakMap();
    this._idmap = new Map();
    return this;
  }

  remove(schema: Schema): this {
    const id = (this._map.get(schema) as any)?.id;
    if (id !== undefined && this._idmap.get(id) === schema) {
      this._idmap.delete(id);
    }
    this._map.delete(schema);
    return this;
  }

  get<S extends Schema>(schema: S): $replace<Meta, S> | undefined {
    const own: any = this._map.get(schema);
    // inherit metadata
    let p = schema._zod.parent as Schema | undefined;
    if (!p) return own;
    let parentMeta: any;
    while (p) {
      const m = this._map.get(p);
      if (m !== undefined) {
        parentMeta = p._zod.parent ? this.get(p) : m;
        break;
      }
      p = p._zod.parent as Schema | undefined;
    }
    if (!parentMeta) return own;
    if (typeof parentMeta === "object" && Object.prototype.propertyIsEnumerable.call(parentMeta, "id")) {
      // copy own enumerable keys except `id` into a fast-mode object without `delete`
      const f: any = {};
      let hasKey = false;
      for (const k in parentMeta) {
        if (k !== "id" && Object.prototype.hasOwnProperty.call(parentMeta, k)) {
          setMetaProp(f, k, parentMeta[k]);
          hasKey = true;
        }
      }
      const syms = Object.getOwnPropertySymbols(parentMeta);
      for (let i = 0; i < syms.length; i++) {
        const sym = syms[i]!;
        if (Object.prototype.propertyIsEnumerable.call(parentMeta, sym)) {
          setMetaProp(f, sym, parentMeta[sym]);
          hasKey = true;
        }
      }
      if (own !== undefined) return { ...f, ...own };
      return hasKey ? f : undefined;
    }
    if (own !== undefined) return { ...parentMeta, ...own };
    const f: any = { ...parentMeta };
    for (const k in f) {
      if (Object.prototype.hasOwnProperty.call(f, k)) return f;
    }
    return Object.getOwnPropertySymbols(f).length ? f : undefined;
  }

  has(schema: Schema): boolean {
    return this._map.has(schema);
  }
}

export interface JSONSchemaMeta {
  id?: string | undefined;
  title?: string | undefined;
  description?: string | undefined;
  deprecated?: boolean | undefined;
  [k: string]: unknown;
}

export interface GlobalMeta extends JSONSchemaMeta {}

// registries
export function registry<T extends MetadataType = MetadataType, S extends $ZodType = $ZodType>(): $ZodRegistry<T, S> {
  return new $ZodRegistry<T, S>();
}

interface GlobalThisWithRegistry {
  /**
   * The globalRegistry instance shared across both CommonJS and ESM builds.
   * By attaching the registry to `globalThis`, this property ensures a single, deduplicated instance
   * is used regardless of whether the package is loaded via `require` (CJS) or `import` (ESM).
   * This prevents dual package hazards and keeps registry state consistent.
   */
  __zod_globalRegistry?: $ZodRegistry<GlobalMeta>;
}

(globalThis as GlobalThisWithRegistry).__zod_globalRegistry ??= registry<GlobalMeta>();
export const globalRegistry: $ZodRegistry<GlobalMeta> = (globalThis as GlobalThisWithRegistry).__zod_globalRegistry!;
