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
    ? T extends schemas.ZodObject<infer Shape, infer Config>
      ? schemas.ZodObject<
          { -readonly [K in keyof Shape]: schemas.ZodOptional<DeepPartial<Shape[K]>> },
          Config
        >
      : T
  // Must precede ZodUnion; degrades to it, matching the runtime.
  : Tag extends "union"
    ? T extends schemas.ZodDiscriminatedUnion<infer Options, any>
      ? schemas.ZodUnion<
          { -readonly [I in keyof Options]: Options[I] extends core.SomeType ? DeepPartial<Options[I]> : Options[I] }
        >
      : T extends schemas.ZodUnion<infer Options>
        ? schemas.ZodUnion<
            { -readonly [I in keyof Options]: Options[I] extends core.SomeType ? DeepPartial<Options[I]> : Options[I] }
          >
        : T
  : Tag extends "array"
    ? T extends schemas.ZodArray<infer El> ? schemas.ZodArray<DeepPartial<El>> : T
  : Tag extends "tuple"
    ? T extends schemas.ZodTuple<infer Items, infer Rest>
      ? schemas.ZodTuple<
          { -readonly [K in keyof Items]: Items[K] extends core.SomeType ? DeepPartial<Items[K]> : Items[K] },
          Rest extends core.SomeType ? DeepPartial<Rest> : Rest
        >
      : T
  : Tag extends "intersection"
    ? T extends schemas.ZodIntersection<infer A, infer B> ? schemas.ZodIntersection<DeepPartial<A>, DeepPartial<B>> : T
  : Tag extends "record"
    ? T extends schemas.ZodRecord<infer K, infer V> ? schemas.ZodRecord<K, DeepPartial<V>> : T
  : Tag extends "map"
    ? T extends schemas.ZodMap<infer K, infer V> ? schemas.ZodMap<K, DeepPartial<V>> : T
  : Tag extends "set"
    ? T extends schemas.ZodSet<infer El> ? schemas.ZodSet<DeepPartial<El>> : T
  : Tag extends "optional"
    ? T extends schemas.ZodOptional<infer Inner> ? schemas.ZodOptional<DeepPartial<Inner>> : T
  : Tag extends "nullable"
    ? T extends schemas.ZodNullable<infer Inner> ? schemas.ZodNullable<DeepPartial<Inner>> : T
  : Tag extends "default"
    ? T extends schemas.ZodDefault<infer Inner> ? schemas.ZodDefault<DeepPartial<Inner>> : T
  : Tag extends "prefault"
    ? T extends schemas.ZodPrefault<infer Inner> ? schemas.ZodPrefault<DeepPartial<Inner>> : T
  : Tag extends "nonoptional"
    ? T extends schemas.ZodNonOptional<infer Inner> ? schemas.ZodNonOptional<DeepPartial<Inner>> : T
  : Tag extends "catch"
    ? T extends schemas.ZodCatch<infer Inner> ? schemas.ZodCatch<DeepPartial<Inner>> : T
  : Tag extends "readonly"
    ? T extends schemas.ZodReadonly<infer Inner> ? schemas.ZodReadonly<DeepPartial<Inner>> : T
  : Tag extends "success"
    ? T extends schemas.ZodSuccess<infer Inner> ? schemas.ZodSuccess<DeepPartial<Inner>> : T
  : Tag extends "promise"
    ? T extends schemas.ZodPromise<infer Inner> ? schemas.ZodPromise<DeepPartial<Inner>> : T
  // Must precede ZodPipe, which both extend structurally, or the subtype is lost.
  : Tag extends "pipe"
    ? T extends schemas.ZodCodec<infer A, infer B>
      ? schemas.ZodCodec<DeepPartial<A>, DeepPartial<B>>
      : T extends schemas.ZodPreprocess<infer B>
        ? schemas.ZodPreprocess<DeepPartial<B>>
        : T extends schemas.ZodPipe<infer A, infer B>
          ? schemas.ZodPipe<DeepPartial<A>, DeepPartial<B>>
          : T
  : Tag extends "lazy"
    ? T extends schemas.ZodLazy<infer Inner> ? schemas.ZodLazy<DeepPartial<Inner>> : T
  : T;

/** Distributes `.partial()` through every object in a schema type, preserving the wrappers around them. */
export type DeepPartial<T extends core.SomeType> = 0 extends 1 & T
  ? T
  : T extends any
    ? [T["_zod"]["def"]["type"]] extends [DeepPartialTag]
      ? DeepPartialTagged<T, T["_zod"]["def"]["type"]>
      : T
    : never;

/** Returns a copy of the schema with every nested object's properties made optional. */
export function deepPartial<T extends core.SomeType>(schema: T): DeepPartial<T> {
  return visit(schema, {
    object: (s) => (s as schemas.ZodObject).partial(),
    // Every partialed option now admits `undefined`, which the constructor rejects as a duplicate.
    union: (s) => {
      const def = s._zod.def as core.$ZodDiscriminatedUnionDef;
      if (def.discriminator === undefined) return s;
      const nextDef = mergeDefs(def, { discriminator: undefined, unionFallback: undefined, inclusive: undefined });
      delete nextDef.discriminator;
      delete nextDef.unionFallback;
      delete nextDef.inclusive;
      return new schemas.ZodUnion(nextDef);
    },
  }) as unknown as DeepPartial<T>;
}
