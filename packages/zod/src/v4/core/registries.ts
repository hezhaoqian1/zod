import type * as core from "./core.js";
import type { $ZodType } from "./schemas.js";

export const $output: unique symbol = /*@__PURE__*/ Symbol("ZodOutput");
export type $output = typeof $output;
export const $input: unique symbol = /*@__PURE__*/ Symbol("ZodInput");
export type $input = typeof $input;

export type $replace<Meta, S extends $ZodType> = Meta extends object | $output | $input
  ? object extends Meta
    ? keyof Meta extends never
      ? Meta
      : { [K in keyof Meta]: $replace<Meta[K], S> }
    : Meta extends $output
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
    const own = this._map.get(schema);
    // inherit metadata
    const p = schema._zod.parent as Schema;
    if (p) {
      const parentMeta: any = this.get(p);
      if (!parentMeta) return own as any;
      const pm: any = { ...parentMeta };
      delete pm.id; // do not inherit id
      const f = { ...pm, ...own } as any;
      return own !== undefined || Reflect.ownKeys(f).length ? f : undefined;
    }
    return own as any;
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
