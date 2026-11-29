import type * as core from "../core/index.js";
import { mergeDefs } from "../core/util.js";
import { visit } from "../core/visit.js";
import * as schemas from "./schemas.js";

type DeepPartialTag =
  | "object"
  | "union"
  | "array"
  | "tuple"
  | "intersection"
  | "record"
  | "map"
  | "set"
  | "optional"
  | "nullable"
  | "default"
  | "prefault"
  | "nonoptional"
  | "catch"
  | "readonly"
  | "success"
  | "promise"
  | "pipe"
  | "lazy";

// biome-ignore format: preserve vertical layout for readability.
type DeepPartialTagged<T extends core.SomeType, Tag> =
  Tag extends "object"
    ? T extends schemas.ZodMiniObject<infer Shape, infer Config>
      ? schemas.ZodMiniObject<
          { -readonly [K in keyof Shape]: schemas.ZodMiniOptional<DeepPartial<Shape[K]>> },
          Config
        >
      : T
  : Tag extends "union"
    ? T extends schemas.ZodMiniDiscriminatedUnion<infer Options, any>
      ? schemas.ZodMiniUnion<
          { -readonly [I in keyof Options]: Options[I] extends core.SomeType ? DeepPartial<Options[I]> : Options[I] }
        >
      : T extends schemas.ZodMiniUnion<infer Options>
        ? schemas.ZodMiniUnion<
            { -readonly [I in keyof Options]: Options[I] extends core.SomeType ? DeepPartial<Options[I]> : Options[I] }
          >
        : T
  : Tag extends "array"
    ? T extends schemas.ZodMiniArray<infer El> ? schemas.ZodMiniArray<DeepPartial<El>> : T
  : Tag extends "tuple"
    ? T extends schemas.ZodMiniTuple<infer Items, infer Rest>
      ? schemas.ZodMiniTuple<
          { -readonly [K in keyof Items]: Items[K] extends core.SomeType ? DeepPartial<Items[K]> : Items[K] },
          Rest extends core.SomeType ? DeepPartial<Rest> : Rest
        >
      : T
  : Tag extends "intersection"
    ? T extends schemas.ZodMiniIntersection<infer A, infer B> ? schemas.ZodMiniIntersection<DeepPartial<A>, DeepPartial<B>> : T
  : Tag extends "record"
    ? T extends schemas.ZodMiniRecord<infer K, infer V> ? schemas.ZodMiniRecord<K, DeepPartial<V>> : T
  : Tag extends "map"
    ? T extends schemas.ZodMiniMap<infer K, infer V> ? schemas.ZodMiniMap<K, DeepPartial<V>> : T
  : Tag extends "set"
    ? T extends schemas.ZodMiniSet<infer El> ? schemas.ZodMiniSet<DeepPartial<El>> : T
  : Tag extends "optional"
    ? T extends schemas.ZodMiniOptional<infer Inner> ? schemas.ZodMiniOptional<DeepPartial<Inner>> : T
  : Tag extends "nullable"
    ? T extends schemas.ZodMiniNullable<infer Inner> ? schemas.ZodMiniNullable<DeepPartial<Inner>> : T
  : Tag extends "default"
    ? T extends schemas.ZodMiniDefault<infer Inner> ? schemas.ZodMiniDefault<DeepPartial<Inner>> : T
  : Tag extends "prefault"
    ? T extends schemas.ZodMiniPrefault<infer Inner> ? schemas.ZodMiniPrefault<DeepPartial<Inner>> : T
  : Tag extends "nonoptional"
    ? T extends schemas.ZodMiniNonOptional<infer Inner> ? schemas.ZodMiniNonOptional<DeepPartial<Inner>> : T
  : Tag extends "catch"
    ? T extends schemas.ZodMiniCatch<infer Inner> ? schemas.ZodMiniCatch<DeepPartial<Inner>> : T
  : Tag extends "readonly"
    ? T extends schemas.ZodMiniReadonly<infer Inner> ? schemas.ZodMiniReadonly<DeepPartial<Inner>> : T
  : Tag extends "success"
    ? T extends schemas.ZodMiniSuccess<infer Inner> ? schemas.ZodMiniSuccess<DeepPartial<Inner>> : T
  : Tag extends "promise"
    ? T extends schemas.ZodMiniPromise<infer Inner> ? schemas.ZodMiniPromise<DeepPartial<Inner>> : T
  // Must precede ZodMiniPipe, which it extends structurally.
  : Tag extends "pipe"
    ? T extends schemas.ZodMiniCodec<infer A, infer B>
      ? schemas.ZodMiniCodec<DeepPartial<A>, DeepPartial<B>>
      : T extends schemas.ZodMiniPipe<infer A, infer B>
        ? schemas.ZodMiniPipe<DeepPartial<A>, DeepPartial<B>>
        : T
  : Tag extends "lazy"
    ? T extends schemas.ZodMiniLazy<infer Inner> ? schemas.ZodMiniLazy<DeepPartial<Inner>> : T
  : T;

/** Mini counterpart of `classic/deep-partial.ts`'s `DeepPartial`. */
export type DeepPartial<T extends core.SomeType> = 0 extends 1 & T
  ? T
  : T extends any
    ? [T["_zod"]["def"]["type"]] extends [DeepPartialTag]
      ? DeepPartialTagged<T, T["_zod"]["def"]["type"]>
      : T
    : never;

/** See `classic/deep-partial.ts`. Mini variant uses `mini.partial(...)`. */
export function deepPartial<T extends core.SomeType>(schema: T): DeepPartial<T> {
  return visit(schema, {
    object: (s) => schemas.partial(s as schemas.ZodMiniObject),
    // See `classic/deep-partial.ts`.
    union: (s) => {
      const def = s._zod.def as core.$ZodDiscriminatedUnionDef;
      if (def.discriminator === undefined) return s;
      const nextDef = mergeDefs(def, { discriminator: undefined, unionFallback: undefined, inclusive: undefined });
      delete nextDef.discriminator;
      delete nextDef.unionFallback;
      delete nextDef.inclusive;
      return new schemas.ZodMiniUnion(nextDef);
    },
  }) as unknown as DeepPartial<T>;
}
