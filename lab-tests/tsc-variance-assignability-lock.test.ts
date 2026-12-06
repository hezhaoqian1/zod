import { describe, expect, test } from "vitest";
import * as zm from "zod/mini";
import * as z from "zod/v4";

type Equal<X, Y> = (<T>() => T extends X ? 1 : 2) extends <T>() => T extends Y ? 1 : 2 ? true : false;
type Expect<T extends true> = T;

// 1. positive subtyping and assignability locks
function _checkPositiveAssignability(vals: {
  litA: z.ZodLiteral<"a">;
  str: z.ZodString;
  typeStr: z.ZodType<string>;
  typeLitInOut: z.ZodType<"a", "a">;
  optLit: z.ZodOptional<z.ZodLiteral<"a">>;
  exactOptLit: z.ZodExactOptional<z.ZodLiteral<"a">>;
  nullLit: z.ZodNullable<z.ZodLiteral<"a">>;
  nonOptLit: z.ZodNonOptional<z.ZodOptional<z.ZodLiteral<"a">>>;
  defLit: z.ZodDefault<z.ZodLiteral<"a">>;
  prefLit: z.ZodPrefault<z.ZodLiteral<"a">>;
  arrLit: z.ZodArray<z.ZodLiteral<"a">>;
  unionLit: z.ZodUnion<readonly [z.ZodLiteral<"a">, z.ZodLiteral<"b">]>;
  interLit: z.ZodIntersection<z.ZodObject<{ a: z.ZodLiteral<"x"> }>, z.ZodObject<{ b: z.ZodLiteral<1> }>>;
  pipeStrNum: z.ZodPipe<z.ZodString, z.ZodNumber>;
  roObj: z.ZodReadonly<z.ZodObject<{ a: z.ZodString }>>;
  lazyLit: z.ZodLazy<z.ZodLiteral<"a">>;
  catchLit: z.ZodCatch<z.ZodLiteral<"a">>;
  recLit: z.ZodRecord<z.ZodString, z.ZodLiteral<1>>;
  tupLit: z.ZodTuple<[z.ZodLiteral<"a">, z.ZodLiteral<1>], null>;
  mapLit: z.ZodMap<z.ZodString, z.ZodLiteral<1>>;
  setLit: z.ZodSet<z.ZodLiteral<"a">>;
  promLit: z.ZodPromise<z.ZodLiteral<"a">>;
  errNarrow: z.ZodError<{ a: "x" }>;
  resNarrow: z.ZodSafeParseResult<{ a: "x" }>;
  miniOptLit: zm.ZodMiniOptional<zm.ZodMiniLiteral<"a">>;
  miniArrLit: zm.ZodMiniArray<zm.ZodMiniLiteral<"a">>;
  miniTupLit: zm.ZodMiniTuple<[zm.ZodMiniLiteral<"a">], null>;
  miniStr: zm.ZodMiniString;
  pipeDefStrNum: z.core.$ZodPipeDef<z.ZodString, z.ZodNumber>;
  tupOptTail: z.ZodTuple<[z.ZodString, z.ZodOptional<z.ZodNumber>], null>;
}): void {
  const _p1: z.ZodType<string> = vals.litA;
  const _p2: z.ZodType<unknown> = vals.str;
  const _p3: z.ZodType<string | number> = vals.typeStr;
  const _p4: z.ZodType<string, string | number> = vals.typeLitInOut;

  const _w1: z.ZodOptional<z.ZodType<string>> = vals.optLit;
  const _w2: z.ZodOptional<z.ZodType<unknown>> = vals.optLit;
  const _w3: z.ZodExactOptional<z.ZodType<string>> = vals.exactOptLit;
  const _w4: z.ZodNullable<z.ZodType<string>> = vals.nullLit;
  const _w5: z.ZodNonOptional<z.ZodOptional<z.ZodType<string>>> = vals.nonOptLit;
  const _w6: z.ZodDefault<z.ZodType<string>> = vals.defLit;
  const _w7: z.ZodPrefault<z.ZodType<string>> = vals.prefLit;
  const _w8: z.ZodArray<z.ZodType<string>> = vals.arrLit;
  const _w9: z.ZodUnion<readonly z.ZodType<string>[]> = vals.unionLit;
  const _w10: z.ZodType<{ a: string } & { b: number }> = vals.interLit;
  const _w11: z.ZodPipe<z.ZodType<string, string>, z.ZodType<number, number>> = vals.pipeStrNum;
  const _w12: z.ZodType<number, string> = vals.pipeStrNum;
  const _w13: z.ZodReadonly<z.ZodType<{ a: string }>> = vals.roObj;
  const _w14: z.ZodLazy<z.ZodType<string>> = vals.lazyLit;
  const _w15: z.ZodCatch<z.ZodType<string>> = vals.catchLit;
  const _w16: z.ZodRecord<z.ZodType<string, string>, z.ZodType<number>> = vals.recLit;
  const _w17: z.ZodTuple<[z.ZodType<string>, z.ZodType<number>], null> = vals.tupLit;
  const _w18: z.ZodMap<z.ZodType<string>, z.ZodType<number>> = vals.mapLit;
  const _w19: z.ZodSet<z.ZodType<string>> = vals.setLit;
  const _w20: z.ZodPromise<z.ZodType<string>> = vals.promLit;

  const _e1: z.ZodError<{ a: string }> = vals.errNarrow;
  const _e2: z.ZodError<unknown> = vals.errNarrow;
  const _r1: z.ZodSafeParseResult<{ a: string }> = vals.resNarrow;
  const _r2: z.ZodSafeParseResult<unknown> = vals.resNarrow;

  const narrowed = z.union([z.string(), z.number()]).refine((v): v is string => typeof v === "string");
  const _n1: z.ZodType<string, string | number> = narrowed;
  const _n2: z.ZodType<unknown, unknown> = narrowed;

  const _m1: zm.ZodMiniOptional<zm.ZodMiniType<string>> = vals.miniOptLit;
  const _m2: zm.ZodMiniArray<zm.ZodMiniType<string>> = vals.miniArrLit;
  const _m3: zm.ZodMiniTuple<[zm.ZodMiniType<string>], null> = vals.miniTupLit;
  const _m4: zm.ZodMiniType<unknown> = vals.miniStr;

  // baseline TS structural variance probing skips conditional outputs on these four surfaces
  const recA: z.ZodRecord<z.ZodType<"a", "a">, z.ZodNumber> = z.record(z.literal("a"), z.number());
  const _b1: z.ZodRecord<z.ZodType<"a" | "b", "a" | "b">, z.ZodNumber> = recA;
  const miniRecA: zm.ZodMiniRecord<zm.ZodMiniType<"a", "a">, zm.ZodMiniNumber> = zm.record(
    zm.literal("a"),
    zm.number()
  );
  const _b2: zm.ZodMiniRecord<zm.ZodMiniType<"a" | "b", "a" | "b">, zm.ZodMiniNumber> = miniRecA;
  const _b3: z.ZodTuple<[z.ZodString, z.ZodType<number | undefined, number | undefined>], null> = vals.tupOptTail;
  const _b4: z.core.$ZodPipeDef<z.ZodType<unknown>, z.ZodType<unknown>> = vals.pipeDefStrNum;

  void [
    _p1,
    _p2,
    _p3,
    _p4,
    _w1,
    _w2,
    _w3,
    _w4,
    _w5,
    _w6,
    _w7,
    _w8,
    _w9,
    _w10,
    _w11,
    _w12,
    _w13,
    _w14,
    _w15,
    _w16,
    _w17,
    _w18,
    _w19,
    _w20,
    _e1,
    _e2,
    _r1,
    _r2,
    _n1,
    _n2,
    _m1,
    _m2,
    _m3,
    _m4,
    _b1,
    _b2,
    _b3,
    _b4,
  ];
}

// 2. negative assignability locks
function _checkNegativeAssignability(vals: {
  typeUnk: z.ZodType<unknown>;
  str: z.ZodString;
  strFromNum: z.ZodType<string, number>;
  numFromStr: z.ZodType<number, string>;
  optUnk: z.ZodOptional<z.ZodType<unknown>>;
  nullStr: z.ZodNullable<z.ZodType<string>>;
  arrStr: z.ZodArray<z.ZodType<string>>;
  defStr: z.ZodDefault<z.ZodType<string>>;
  pipeStrNum: z.ZodPipe<z.ZodString, z.ZodNumber>;
  recStrNum: z.ZodRecord<z.ZodString, z.ZodNumber>;
  tupStrNum: z.ZodTuple<[z.ZodString, z.ZodNumber], null>;
  lazyUnk: z.ZodLazy<z.ZodType<unknown>>;
  errUnk: z.ZodError<unknown>;
  resUnk: z.ZodSafeParseResult<unknown>;
  codecTransform: z.ZodCodec<z.ZodString, z.ZodNumber>["def"]["transform"];
  codecReverseTransform: z.ZodCodec<z.ZodString, z.ZodNumber>["def"]["reverseTransform"];
  pipeDefUnk: z.core.$ZodPipeDef<z.ZodType<unknown>, z.ZodType<unknown>>;
  miniTupOptTail: zm.ZodMiniTuple<[zm.ZodMiniString, zm.ZodMiniOptional<zm.ZodMiniNumber>], null>;
  miniOptUnk: zm.ZodMiniOptional<zm.ZodMiniType<unknown>>;
  miniArrStr: zm.ZodMiniArray<zm.ZodMiniType<string>>;
  recAOut: z.output<z.ZodRecord<z.ZodType<"a", "a">, z.ZodNumber>>;
  miniRecAOut: zm.output<zm.ZodMiniRecord<zm.ZodMiniType<"a", "a">, zm.ZodMiniNumber>>;
  tupOptOut: z.output<z.ZodTuple<[z.ZodString, z.ZodOptional<z.ZodNumber>], null>>;
}): void {
  // @ts-expect-error unknown schema is not assignable to string schema
  const _n1: z.ZodType<string> = vals.typeUnk;
  // @ts-expect-error ZodString is not assignable to ZodNumber
  const _n2: z.ZodNumber = vals.str;
  // @ts-expect-error input mismatch must be rejected
  const _n3: z.ZodType<string, string> = vals.strFromNum;
  // @ts-expect-error output mismatch must be rejected
  const _n4: z.ZodType<string, string> = vals.numFromStr;
  // @ts-expect-error optional unknown cannot narrow to optional string
  const _n5: z.ZodOptional<z.ZodType<string>> = vals.optUnk;
  // @ts-expect-error nullable string cannot narrow to nullable literal
  const _n6: z.ZodNullable<z.ZodType<"a">> = vals.nullStr;
  // @ts-expect-error array string cannot narrow to array literal
  const _n7: z.ZodArray<z.ZodType<"a">> = vals.arrStr;
  // @ts-expect-error default string cannot narrow to default literal
  const _n8: z.ZodDefault<z.ZodType<"a">> = vals.defStr;
  // @ts-expect-error pipe input schema mismatch must be rejected
  const _n9: z.ZodPipe<z.ZodNumber, z.ZodNumber> = vals.pipeStrNum;
  // @ts-expect-error pipe output schema mismatch must be rejected
  const _n10: z.ZodPipe<z.ZodString, z.ZodString> = vals.pipeStrNum;
  // @ts-expect-error record value mismatch must be rejected
  const _n11: z.ZodRecord<z.ZodString, z.ZodString> = vals.recStrNum;
  // @ts-expect-error tuple element mismatch must be rejected
  const _n12: z.ZodTuple<[z.ZodString, z.ZodString], null> = vals.tupStrNum;
  // @ts-expect-error lazy unknown cannot narrow to lazy string
  const _n13: z.ZodLazy<z.ZodType<string>> = vals.lazyUnk;
  // @ts-expect-error ZodError<unknown> is not assignable to ZodError<string>
  const _n14: z.ZodError<string> = vals.errUnk;
  // @ts-expect-error ZodSafeParseResult<unknown> is not assignable to ZodSafeParseResult<string>
  const _n15: z.ZodSafeParseResult<string> = vals.resUnk;
  // @ts-expect-error codec transform parameter is strictly contravariant
  const _n16: z.ZodCodec<z.ZodType<unknown>, z.ZodType<unknown>>["def"]["transform"] = vals.codecTransform;

  const nonNarrowRefined = z.string().refine((v) => v.length > 0);
  // @ts-expect-error non-predicate refine stays string and cannot narrow to literal
  const _n17: z.ZodType<"a"> = nonNarrowRefined;

  const narrowedA = z.union([z.string(), z.number()]).refine((v): v is "a" => v === "a");
  // @ts-expect-error narrowed literal "a" is not assignable to literal "b"
  const _n18: z.ZodType<"b", string | number> = narrowedA;

  // @ts-expect-error mini optional unknown cannot narrow to string
  const _n19: zm.ZodMiniOptional<zm.ZodMiniType<string>> = vals.miniOptUnk;
  // @ts-expect-error mini array string cannot narrow to literal
  const _n20: zm.ZodMiniArray<zm.ZodMiniType<"a">> = vals.miniArrStr;

  // @ts-expect-error mini optional tuple tail [string, number?] does not satisfy fixed [string, number | undefined]
  const _n21: zm.ZodMiniTuple<[zm.ZodMiniString, zm.ZodMiniType<number | undefined, number | undefined>], null> =
    vals.miniTupOptTail;

  // @ts-expect-error codec reverseTransform parameter is strictly contravariant
  const _n22: z.ZodCodec<z.ZodType<unknown>, z.ZodType<unknown>>["def"]["reverseTransform"] =
    vals.codecReverseTransform;

  // @ts-expect-error $ZodPipeDef<unknown, unknown> cannot narrow to $ZodPipeDef<string, number>
  const _n23: z.core.$ZodPipeDef<z.ZodString, z.ZodNumber> = vals.pipeDefUnk;

  // @ts-expect-error record output { a: number } does not satisfy { a: number; b: number }
  const _n24: z.output<z.ZodRecord<z.ZodType<"a" | "b", "a" | "b">, z.ZodNumber>> = vals.recAOut;

  // @ts-expect-error mini record output { a: number } does not satisfy { a: number; b: number }
  const _n25: zm.output<zm.ZodMiniRecord<zm.ZodMiniType<"a" | "b", "a" | "b">, zm.ZodMiniNumber>> = vals.miniRecAOut;

  // @ts-expect-error optional tuple output [string, number?] does not satisfy fixed [string, number | undefined]
  const _n26: z.output<z.ZodTuple<[z.ZodString, z.ZodType<number | undefined, number | undefined>], null>> =
    vals.tupOptOut;

  void [
    _n1,
    _n2,
    _n3,
    _n4,
    _n5,
    _n6,
    _n7,
    _n8,
    _n9,
    _n10,
    _n11,
    _n12,
    _n13,
    _n14,
    _n15,
    _n16,
    _n17,
    _n18,
    _n19,
    _n20,
    _n21,
    _n22,
    _n23,
    _n24,
    _n25,
    _n26,
  ];
}

// 3. real-world ecosystem signatures
function parseWith<T extends z.ZodType>(schema: T, raw: unknown): z.output<T> {
  return schema.parse(raw);
}

function acceptSchema<O, I = O>(schema: z.ZodType<O, I>): (raw: I) => O {
  return (raw) => schema.parse(raw);
}

function createProcedure() {
  return {
    input<T extends z.ZodType>(inputSchema: T) {
      return {
        output<O extends z.ZodType>(outputSchema: O) {
          return {
            query(resolver: (opts: { input: z.output<T> }) => z.input<O>) {
              return {
                run(raw: unknown): z.output<O> {
                  const parsedIn = inputSchema.parse(raw);
                  return outputSchema.parse(resolver({ input: parsedIn }));
                },
              };
            },
          };
        },
      };
    },
  };
}

type FieldValues = Record<string, unknown>;
function zodResolver<Input extends FieldValues, Output>(
  schema: z.ZodType<Output, Input>
): (values: Input) => Promise<{ values: Output } | { errors: z.ZodError<Input> }> {
  return async (values) => {
    const res = schema.safeParse(values);
    if (res.success) return { values: res.data };
    return { errors: res.error as unknown as z.ZodError<Input> };
  };
}

const BaseUser = z.object({ id: z.string(), count: z.number().default(1) });
const ExtendedUser = BaseUser.extend({ tag: z.string().optional() });
const TransformedLen = z
  .string()
  .trim()
  .transform((s) => s.length);
const PipedNum = TransformedLen.pipe(z.number().min(1));
const DiscEvent = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("a"), x: z.number() }),
  z.object({ kind: z.literal("b"), y: z.string() }),
]);
const RefinedUnion = z.union([z.string(), z.number()]).refine((v): v is string => typeof v === "string");
const NumCodec = z.codec(z.string().regex(/^\d+$/), z.number().int(), {
  decode: (s) => Number(s),
  encode: (n) => String(n),
});

const acceptExtended = acceptSchema(ExtendedUser);
const acceptTransform = acceptSchema(TransformedLen);
const acceptPipe = acceptSchema(PipedNum);
const acceptDisc = acceptSchema(DiscEvent);
const acceptRefined = acceptSchema(RefinedUnion);

const trpcObjProc = createProcedure()
  .input(ExtendedUser)
  .output(z.object({ label: z.string(), total: z.number() }))
  .query(({ input }) => ({ label: input.tag ?? input.id, total: input.count + 1 }));

const trpcCodecProc = createProcedure()
  .input(z.object({ rawId: NumCodec, text: TransformedLen }))
  .output(z.object({ id: NumCodec, len: z.number() }))
  .query(({ input }) => ({ id: String(input.rawId), len: input.text }));

const trpcDiscProc = createProcedure()
  .input(DiscEvent)
  .output(z.object({ ok: z.literal(true), summary: z.string() }))
  .query(({ input }) => ({
    ok: true as const,
    summary: input.kind === "a" ? String(input.x) : input.y,
  }));

const rhfExtended = zodResolver(ExtendedUser);
const rhfTransformed = zodResolver(z.object({ raw: TransformedLen, active: z.boolean().default(false) }));
const rhfDisc = zodResolver(DiscEvent);
const rhfRefined = zodResolver(z.object({ a: z.string() }).refine((v) => v.a.length > 0));

interface StandardSchemaV1<Input = unknown, Output = Input> {
  readonly "~standard": {
    readonly version: 1;
    readonly vendor: string;
    readonly validate: (
      value: unknown
    ) =>
      | { readonly value: Output }
      | { readonly issues: ReadonlyArray<{ readonly message: string }> }
      | Promise<{ readonly value: Output } | { readonly issues: ReadonlyArray<{ readonly message: string }> }>;
    readonly types?: { readonly input: Input; readonly output: Output } | undefined;
  };
}

function _checkEcosystemNegatives(): void {
  createProcedure()
    .input(z.object({ id: z.string() }))
    .output(z.object({ count: z.number() }))
    .query(({ input }) => ({
      // @ts-expect-error handler returning wrong output shape must fail
      count: input.id,
    }));

  createProcedure()
    .input(z.object({ id: z.string() }))
    .output(z.object({ id: z.string() }))
    .query(({ input }) => ({
      // @ts-expect-error reading non-existent input property must fail
      id: input.doesNotExist,
    }));

  // @ts-expect-error non-object schema cannot satisfy FieldValues resolver constraint
  zodResolver(z.string());

  const _stdOk: StandardSchemaV1<string, string> = z.string();
  const _stdTransform: StandardSchemaV1<string, number> = TransformedLen;
  // @ts-expect-error StandardSchemaV1<number, number> rejects ZodString
  const _stdBad: StandardSchemaV1<number, number> = z.string();

  void [_stdOk, _stdTransform, _stdBad];
}

type _EcosystemLocks = [
  Expect<Equal<ReturnType<typeof acceptExtended>, { id: string; count: number; tag?: string | undefined }>>,
  Expect<
    Equal<
      Parameters<typeof acceptExtended>,
      [raw: { id: string; count?: number | undefined; tag?: string | undefined }]
    >
  >,
  Expect<Equal<ReturnType<typeof acceptTransform>, number>>,
  Expect<Equal<Parameters<typeof acceptTransform>, [raw: string]>>,
  Expect<Equal<ReturnType<typeof acceptPipe>, number>>,
  Expect<Equal<Parameters<typeof acceptPipe>, [raw: string]>>,
  Expect<Equal<ReturnType<typeof acceptDisc>, { kind: "a"; x: number } | { kind: "b"; y: string }>>,
  Expect<Equal<ReturnType<typeof acceptRefined>, string>>,
  Expect<Equal<Parameters<typeof acceptRefined>, [raw: string | number]>>,
  Expect<Equal<ReturnType<typeof trpcObjProc.run>, { label: string; total: number }>>,
  Expect<Equal<ReturnType<typeof trpcCodecProc.run>, { id: number; len: number }>>,
  Expect<Equal<ReturnType<typeof trpcDiscProc.run>, { ok: true; summary: string }>>,
  Expect<
    Equal<
      Awaited<ReturnType<typeof rhfExtended>>,
      | { values: { id: string; count: number; tag?: string | undefined } }
      | { errors: z.ZodError<{ id: string; count?: number | undefined; tag?: string | undefined }> }
    >
  >,
  Expect<
    Equal<
      Awaited<ReturnType<typeof rhfTransformed>>,
      | { values: { raw: number; active: boolean } }
      | { errors: z.ZodError<{ raw: string; active?: boolean | undefined }> }
    >
  >,
];

// 4. PR 5d locks: ZodType.refine() type-guard narrowing and ZodType.pipe() concrete + generic targets
function refineUnconstrained<T>(s: z.ZodType, g: (x: unknown) => x is T) {
  return s.refine(g);
}
function refineConstrained<T extends string>(s: z.ZodString, g: (x: string) => x is T) {
  return s.refine(g);
}
function pipeGenericStr<T extends z.core.$ZodType<any, string>>(target: T) {
  return z.string().pipe(target);
}
function _lockRefineParseGuarded<T>(g: (x: unknown) => x is T, v: unknown): T {
  return z.unknown().refine(g).parse(v);
}
function _lockRefineNarrowAny<T>(g: (x: unknown) => x is T): z.ZodType<T> {
  return z.unknown().refine(g);
}
function _lockRefineNarrowStr<T extends string>(g: (x: string) => x is T): z.ZodType<T, string> {
  return z.string().refine(g);
}
function _lockRefineNarrowObj<T extends object>(g: (x: unknown) => x is T): z.ZodType<T> {
  return z.unknown().refine(g);
}

const RefineAnyGuard = z.string().refine((_x: unknown): _x is any => true);
const RefineUnknownGuard = z.string().refine((_x: unknown): _x is unknown => true);
const RefineBoolThis = z.string().refine((x) => x.length > 0);
const unionGuard = ((x: string) => x === "a") as ((x: string) => x is "a") | ((x: string) => x is "b");
const RefineUnionGuards = z.string().refine(unionGuard);
const LazyRefineBool = z.lazy(() => z.string()).refine((x) => x.length > 0);
const LazyRefineGuard = z
  .lazy(() => z.union([z.string(), z.number()]))
  .refine((x): x is string => typeof x === "string");
const PipeConcreteSame = z.string().pipe(z.string().min(1));
const PipeConcreteTransform = z
  .string()
  .transform((s) => s.length)
  .pipe(z.number().int());
const PipeGenericResult = pipeGenericStr(z.string().transform((s) => s.length));

function _checkPR5dRefineAndPipe(): void {
  const _preservesMin: z.ZodString = refineConstrained(z.string(), (x): x is "a" => x === "a").min(1);
  const _boolMin: z.ZodString = RefineBoolThis.min(1);
  const _unkMin: z.ZodString = RefineUnknownGuard.min(1);

  // @ts-expect-error refine callback parameter mismatch
  z.string().refine((x: number) => x > 0);
  // @ts-expect-error refine predicate target incompatible with string
  z.string().refine((x): x is number => typeof x === "number");
  // @ts-expect-error pipe target input mismatch (number cannot accept string)
  z.string().pipe(z.number());
  // @ts-expect-error generic pipe target constraint rejects ZodNumber
  pipeGenericStr(z.number());

  void [_preservesMin, _boolMin, _unkMin];
}

type _PR5dLocks = [
  Expect<Equal<z.output<ReturnType<typeof refineUnconstrained<number>>>, number>>,
  Expect<Equal<z.input<ReturnType<typeof refineUnconstrained<number>>>, unknown>>,
  Expect<Equal<z.output<ReturnType<typeof refineConstrained<"a" | "b">>>, "a" | "b">>,
  Expect<Equal<z.input<ReturnType<typeof refineConstrained<"a" | "b">>>, string>>,
  Expect<Equal<z.output<typeof RefineAnyGuard>, any>>,
  Expect<Equal<z.input<typeof RefineAnyGuard>, string>>,
  Expect<Equal<z.output<typeof RefineUnknownGuard>, string>>,
  Expect<Equal<z.input<typeof RefineUnknownGuard>, string>>,
  Expect<Equal<typeof RefineBoolThis, z.ZodString>>,
  Expect<Equal<z.output<typeof RefineUnionGuards>, "a" | "b">>,
  Expect<Equal<z.input<typeof RefineUnionGuards>, string>>,
  Expect<Equal<typeof LazyRefineBool, z.ZodLazy<z.ZodString>>>,
  Expect<Equal<z.output<typeof LazyRefineGuard>, string>>,
  Expect<Equal<z.input<typeof LazyRefineGuard>, string | number>>,
  Expect<Equal<z.input<typeof PipeConcreteSame>, string>>,
  Expect<Equal<z.output<typeof PipeConcreteSame>, string>>,
  Expect<Equal<z.input<typeof PipeConcreteTransform>, string>>,
  Expect<Equal<z.output<typeof PipeConcreteTransform>, number>>,
  Expect<Equal<z.input<typeof PipeGenericResult>, string>>,
  Expect<Equal<z.output<typeof PipeGenericResult>, number>>,
];

// core interface infer extraction, backcompat base aliases, $replace, and recursive tree locks
const _flatObj = z.object({ a: z.string(), b: z.number().optional() });
const _flatArr = z.array(z.string());
const _flatUni = z.union([z.string(), z.number()]);
const _flatXor = z.xor([z.string(), z.number()]);
const _flatDu = z.discriminatedUnion("k", [z.object({ k: z.literal("a") }), z.object({ k: z.literal("b") })]);
const _flatInter = z.intersection(z.object({ a: z.string() }), z.object({ b: z.number() }));
const _flatTup = z.tuple([z.string(), z.number()], z.boolean());
const _flatRec = z.record(z.string(), z.number());
const _flatMap = z.map(z.string(), z.number());
const _flatSet = z.set(z.string());
const _flatEnm = z.enum(["a", "b"]);
const _flatLit = z.literal("x");
const _flatOpt = z.string().optional();
const _flatEopt = z.exactOptional(z.string());
const _flatNul = z.string().nullable();
const _flatDef = z.string().default("x");
const _flatPre = z.string().prefault("x");
const _flatNonopt = _flatOpt.nonoptional();
const _flatCat = z.string().catch("x");
const _flatPipe = z.string().pipe(z.string());
const _flatCod = z.codec(z.string(), z.number(), { decode: Number, encode: String });
const _flatPpr = z.preprocess((v) => String(v), z.string());
const _flatRo = z.object({ a: z.string() }).readonly();
const _flatTpl = z.templateLiteral(["a_", z.number()]);
const _flatLzy = z.lazy(() => z.string());
const _flatPrm = z.promise(z.string());
const _flatTx = z.transform((x: string) => x.length);
const _flatCst = z.custom<Date>((v) => v instanceof Date);
const _flatMiniObj = zm.object({ a: zm.string() });
const _flatMiniArr = zm.array(zm.string());
const _flatMiniOpt = zm.optional(zm.string());
const _flatMiniCod = zm.codec(zm.string(), zm.number(), { decode: Number, encode: String });
const _flatObjNarrowed = _flatObj.refine((v): v is { a: "ok"; b?: number | undefined } => v.a === "ok");
const _flatRecursiveTree = z.object({
  id: z.string(),
  get children() {
    return z.array(_flatRecursiveTree).optional();
  },
});

function _checkFlatBaseBackcompat(): void {
  const _a1: z.core.$ZodObject = _flatObj;
  const _a2: z.core.$ZodArray = _flatArr;
  const _a3: z.core.$ZodUnion = _flatUni;
  const _a4: z.core.$ZodDiscriminatedUnion = _flatDu;
  const _a5: z.core.$ZodPipe = _flatPipe;
  const _a6: z.core.$ZodCodec = _flatCod;
  const _a7: z.core.$ZodPreprocess = _flatPpr;
  const _b1: z._ZodType = _flatObj;
  const _b2: z._ZodBoolean = z.boolean();
  const _b3: zm._ZodMiniString = zm.string();
  const _b4: zm._ZodMiniString = zm.email();
  void [_a1, _a2, _a3, _a4, _a5, _a6, _a7, _b1, _b2, _b3, _b4, _flatRecursiveTree];
}

type _ReplaceMetaShape = {
  out: z.core.$output;
  inp: z.core.$input;
  arr: z.core.$output[];
  fn: (x: z.core.$input) => z.core.$output;
  nested: { s: string; u: unknown; n: number | undefined };
};

type _CoreInferAndFlatLocks = [
  Expect<
    Equal<
      typeof _flatObj extends z.core.$ZodObject<infer S, infer C> ? [S, C] : never,
      [(typeof _flatObj)["shape"], z.core.$strip]
    >
  >,
  Expect<Equal<typeof _flatArr extends z.core.$ZodArray<infer T> ? T : never, z.ZodString>>,
  Expect<Equal<typeof _flatUni extends z.core.$ZodUnion<infer T> ? T : never, readonly [z.ZodString, z.ZodNumber]>>,
  Expect<Equal<typeof _flatXor extends z.core.$ZodXor<infer T> ? T : never, readonly [z.ZodString, z.ZodNumber]>>,
  Expect<Equal<typeof _flatDu extends z.core.$ZodDiscriminatedUnion<infer _O, infer D> ? D : never, "k">>,
  Expect<
    Equal<
      typeof _flatInter extends z.core.$ZodIntersection<infer A, infer B> ? [z.output<A>, z.output<B>] : never,
      [{ a: string }, { b: number }]
    >
  >,
  Expect<Equal<typeof _flatTup extends z.core.$ZodTuple<infer _T, infer R> ? R : never, z.ZodBoolean>>,
  Expect<
    Equal<typeof _flatRec extends z.core.$ZodRecord<infer K, infer V> ? [K, V] : never, [z.ZodString, z.ZodNumber]>
  >,
  Expect<Equal<typeof _flatMap extends z.core.$ZodMap<infer K, infer V> ? [K, V] : never, [z.ZodString, z.ZodNumber]>>,
  Expect<Equal<typeof _flatSet extends z.core.$ZodSet<infer T> ? T : never, z.ZodString>>,
  Expect<Equal<typeof _flatEnm extends z.core.$ZodEnum<infer T> ? T : never, { a: "a"; b: "b" }>>,
  Expect<Equal<typeof _flatLit extends z.core.$ZodLiteral<infer T> ? T : never, "x">>,
  Expect<Equal<typeof _flatOpt extends z.core.$ZodOptional<infer T> ? T : never, z.ZodString>>,
  Expect<Equal<typeof _flatEopt extends z.core.$ZodExactOptional<infer T> ? T : never, z.ZodString>>,
  Expect<Equal<typeof _flatNul extends z.core.$ZodNullable<infer T> ? T : never, z.ZodString>>,
  Expect<Equal<typeof _flatDef extends z.core.$ZodDefault<infer T> ? T : never, z.ZodString>>,
  Expect<Equal<typeof _flatPre extends z.core.$ZodPrefault<infer T> ? T : never, z.ZodString>>,
  Expect<Equal<typeof _flatNonopt extends z.core.$ZodNonOptional<infer T> ? T : never, typeof _flatOpt>>,
  Expect<Equal<typeof _flatCat extends z.core.$ZodCatch<infer T> ? T : never, z.ZodString>>,
  Expect<
    Equal<typeof _flatPipe extends z.core.$ZodPipe<infer A, infer B> ? [A, B] : never, [z.ZodString, z.ZodString]>
  >,
  Expect<
    Equal<typeof _flatCod extends z.core.$ZodCodec<infer A, infer B> ? [A, B] : never, [z.ZodString, z.ZodNumber]>
  >,
  Expect<
    Equal<typeof _flatPpr extends z.core.$ZodPreprocess<infer B, infer I> ? [B, I] : never, [z.ZodString, unknown]>
  >,
  Expect<
    Equal<
      typeof _flatRo extends z.core.$ZodReadonly<infer T> ? T : never,
      z.ZodObject<{ a: z.ZodString }, z.core.$strip>
    >
  >,
  Expect<Equal<typeof _flatTpl extends z.core.$ZodTemplateLiteral<infer T> ? T : never, `a_${number}`>>,
  Expect<Equal<typeof _flatLzy extends z.core.$ZodLazy<infer T> ? T : never, z.ZodString>>,
  Expect<Equal<typeof _flatPrm extends z.core.$ZodPromise<infer T> ? T : never, z.ZodString>>,
  Expect<Equal<typeof _flatTx extends z.core.$ZodTransform<infer O, infer I> ? [O, I] : never, [number, string]>>,
  Expect<Equal<typeof _flatCst extends z.core.$ZodCustom<infer O, infer I> ? [O, I] : never, [Date, Date]>>,
  Expect<
    Equal<
      typeof _flatMiniObj extends z.core.$ZodObject<infer S, infer C> ? [S, C] : never,
      [(typeof _flatMiniObj)["shape"], z.core.$strip]
    >
  >,
  Expect<Equal<typeof _flatMiniArr extends z.core.$ZodArray<infer T> ? T : never, zm.ZodMiniString<string>>>,
  Expect<Equal<typeof _flatMiniOpt extends z.core.$ZodOptional<infer T> ? T : never, zm.ZodMiniString<string>>>,
  Expect<
    Equal<
      typeof _flatMiniCod extends z.core.$ZodCodec<infer A, infer B> ? [A, B] : never,
      [zm.ZodMiniString<string>, zm.ZodMiniNumber<number>]
    >
  >,
  Expect<
    Equal<
      z.core.$replace<_ReplaceMetaShape, typeof _flatCod>,
      {
        out: number;
        inp: string;
        arr: number[];
        fn: (x: string) => number;
        nested: { s: string; u: unknown; n: number | undefined };
      }
    >
  >,
  Expect<Equal<z.core.$replace<any, typeof _flatCod>, any>>,
  Expect<Equal<z.core.$replace<never, typeof _flatCod>, never>>,
  Expect<Equal<ReturnType<(typeof RefinedUnion)["parse"]>, string>>,
  Expect<Equal<(typeof _flatObjNarrowed)["shape"], (typeof _flatObj)["shape"]>>,
  Expect<Equal<ReturnType<(typeof _flatObjNarrowed)["parse"]>["a"], "ok">>,
  Expect<Equal<z.ZodString["spa"], z.ZodString["safeParseAsync"]>>,
  Expect<Equal<Parameters<z.ZodString["clone"]>[1], z.core.util.CloneParams | undefined>>,
  Expect<Equal<Parameters<zm.ZodMiniString["clone"]>[1], z.core.util.CloneParams | undefined>>,
  Expect<Equal<Parameters<(typeof _flatObjNarrowed)["clone"]>[0], z.core.$ZodTypeDef | undefined>>,
  Expect<
    Equal<
      z.core.$InferTupleOutputType<[a: z.ZodOptional<z.ZodString>, b: z.ZodOptional<z.ZodNumber>], null>,
      [(string | undefined)?, (number | undefined)?]
    >
  >,
  Expect<
    Equal<
      z.core.$InferTupleInputType<[a: z.ZodOptional<z.ZodString>, b: z.ZodOptional<z.ZodNumber>], null>,
      [(string | undefined)?, (number | undefined)?]
    >
  >,
];

// mini + core out-variance locks (positive widening + negative narrowing + invariant boundaries)
function _checkMiniAndCoreVariance(vals: {
  miniLit: zm.ZodMiniLiteral<"a">;
  miniStr: zm.ZodMiniString;
  miniExactOpt: zm.ZodMiniExactOptional<zm.ZodMiniLiteral<"a">>;
  miniNull: zm.ZodMiniNullable<zm.ZodMiniLiteral<"a">>;
  miniDef: zm.ZodMiniDefault<zm.ZodMiniLiteral<"a">>;
  miniPref: zm.ZodMiniPrefault<zm.ZodMiniLiteral<"a">>;
  miniNonOpt: zm.ZodMiniNonOptional<zm.ZodMiniOptional<zm.ZodMiniLiteral<"a">>>;
  miniUnion: zm.ZodMiniUnion<readonly [zm.ZodMiniLiteral<"a">, zm.ZodMiniLiteral<"b">]>;
  miniXor: zm.ZodMiniXor<readonly [zm.ZodMiniLiteral<"a">, zm.ZodMiniLiteral<"b">]>;
  miniDu: zm.ZodMiniDiscriminatedUnion<readonly [zm.ZodMiniObject<{ k: zm.ZodMiniLiteral<"a"> }>], "k">;
  miniInter: zm.ZodMiniIntersection<
    zm.ZodMiniObject<{ a: zm.ZodMiniLiteral<"x"> }>,
    zm.ZodMiniObject<{ b: zm.ZodMiniLiteral<1> }>
  >;
  miniPipe: zm.ZodMiniPipe<zm.ZodMiniString, zm.ZodMiniNumber>;
  miniTx: zm.ZodMiniTransform<number, "a">;
  miniRo: zm.ZodMiniReadonly<zm.ZodMiniLiteral<"a">>;
  miniLazy: zm.ZodMiniLazy<zm.ZodMiniLiteral<"a">>;
  miniCatch: zm.ZodMiniCatch<zm.ZodMiniLiteral<"a">>;
  miniMap: zm.ZodMiniMap<zm.ZodMiniLiteral<"k">, zm.ZodMiniLiteral<1>>;
  miniSet: zm.ZodMiniSet<zm.ZodMiniLiteral<"a">>;
  miniProm: zm.ZodMiniPromise<zm.ZodMiniLiteral<"a">>;
  miniSucc: zm.ZodMiniSuccess<zm.ZodMiniLiteral<"a">>;
  miniCodec: zm.ZodMiniCodec<zm.ZodMiniString, zm.ZodMiniNumber>;
  coreResNarrow: z.core.util.SafeParseResult<"a">;
  coreResUnk: z.core.util.SafeParseResult<unknown>;
  coreTupOptTail: z.core.$ZodTuple<[z.ZodString, z.ZodOptional<z.ZodNumber>], null>;
  coreCodec: z.core.$ZodCodec<z.ZodString, z.ZodNumber>;
  miniUnkPipe: zm.ZodMiniPipe<zm.ZodMiniType<unknown>, zm.ZodMiniType<unknown>>;
  miniUnkLazy: zm.ZodMiniLazy<zm.ZodMiniType<unknown>>;
  coreUnkArr: z.core.$ZodArray<z.core.$ZodType<unknown>>;
  coreUnkOpt: z.core.$ZodOptional<z.core.$ZodType<unknown>>;
  coreNarrowInt: z.core.$ZodType<unknown, unknown, z.core.$ZodStringInternals<string>>;
  coreHalfNarrowInt: z.core.$ZodType<string, unknown, z.core.$ZodStringInternals<string>>;
}): void {
  const _m1: zm.ZodMiniLiteral<string> = vals.miniLit;
  const _m2: zm.ZodMiniExactOptional<zm.ZodMiniType<string>> = vals.miniExactOpt;
  const _m3: zm.ZodMiniNullable<zm.ZodMiniType<string>> = vals.miniNull;
  const _m4: zm.ZodMiniDefault<zm.ZodMiniType<string>> = vals.miniDef;
  const _m5: zm.ZodMiniPrefault<zm.ZodMiniType<string>> = vals.miniPref;
  const _m6: zm.ZodMiniNonOptional<zm.ZodMiniOptional<zm.ZodMiniType<string>>> = vals.miniNonOpt;
  const _m7: zm.ZodMiniUnion<readonly zm.ZodMiniType<string>[]> = vals.miniUnion;
  const _m8: zm.ZodMiniXor<readonly zm.ZodMiniType<string>[]> = vals.miniXor;
  const _m9: zm.ZodMiniDiscriminatedUnion<readonly zm.ZodMiniType<unknown>[], string> = vals.miniDu;
  const _m10: zm.ZodMiniIntersection<zm.ZodMiniType<unknown>, zm.ZodMiniType<unknown>> = vals.miniInter;
  const _m11: zm.ZodMiniPipe<zm.ZodMiniType<string>, zm.ZodMiniType<number | string>> = vals.miniPipe;
  const _m12: zm.ZodMiniTransform<number | string, string> = vals.miniTx;
  const _m13: zm.ZodMiniReadonly<zm.ZodMiniType<string>> = vals.miniRo;
  const _m14: zm.ZodMiniLazy<zm.ZodMiniType<string>> = vals.miniLazy;
  const _m15: zm.ZodMiniCatch<zm.ZodMiniType<string>> = vals.miniCatch;
  const _m16: zm.ZodMiniMap<zm.ZodMiniType<string>, zm.ZodMiniType<number>> = vals.miniMap;
  const _m17: zm.ZodMiniSet<zm.ZodMiniType<string>> = vals.miniSet;
  const _m18: zm.ZodMiniPromise<zm.ZodMiniType<string>> = vals.miniProm;
  const _m19: zm.ZodMiniSuccess<zm.ZodMiniType<string>> = vals.miniSucc;

  const _c1: z.core.$ZodType<unknown> = vals.miniStr;
  const _c2: z.core.$ZodLiteral<string> = vals.miniLit;
  const _c3: z.core.$ZodExactOptional<z.core.$ZodType<string>> = vals.miniExactOpt;
  const _c4: z.core.$ZodNullable<z.core.$ZodType<string>> = vals.miniNull;
  const _c5: z.core.$ZodDefault<z.core.$ZodType<string>> = vals.miniDef;
  const _c6: z.core.$ZodPrefault<z.core.$ZodType<string>> = vals.miniPref;
  const _c7: z.core.$ZodNonOptional<z.core.$ZodOptional<z.core.$ZodType<string>>> = vals.miniNonOpt;
  const _c8: z.core.$ZodUnion<readonly z.core.$ZodType<string>[]> = vals.miniUnion;
  const _c9: z.core.$ZodXor<readonly z.core.$ZodType<string>[]> = vals.miniXor;
  const _c10: z.core.$ZodDiscriminatedUnion<readonly z.core.$ZodType<unknown>[], string> = vals.miniDu;
  const _c11: z.core.$ZodIntersection<z.core.$ZodType<unknown>, z.core.$ZodType<unknown>> = vals.miniInter;
  const _c12: z.core.$ZodPipe<z.core.$ZodType<string>, z.core.$ZodType<number | string>> = vals.miniPipe;
  const _c13: z.core.$ZodTransform<number | string, string> = vals.miniTx;
  const _c14: z.core.$ZodReadonly<z.core.$ZodType<string>> = vals.miniRo;
  const _c15: z.core.$ZodLazy<z.core.$ZodType<string>> = vals.miniLazy;
  const _c16: z.core.$ZodCatch<z.core.$ZodType<string>> = vals.miniCatch;
  const _c17: z.core.$ZodMap<z.core.$ZodType<string>, z.core.$ZodType<number>> = vals.miniMap;
  const _c18: z.core.$ZodSet<z.core.$ZodType<string>> = vals.miniSet;
  const _c19: z.core.$ZodPromise<z.core.$ZodType<string>> = vals.miniProm;
  const _c20: z.core.$ZodSuccess<z.core.$ZodType<string>> = vals.miniSucc;
  const _c21: z.core.util.SafeParseResult<string> = vals.coreResNarrow;
  const _c22: z.core.$ZodType<string, string> = vals.coreNarrowInt;
  const _c23: z.core.$ZodType<string, string> = vals.coreHalfNarrowInt;

  // @ts-expect-error mini pipe unknown cannot narrow to string/number
  const _nm1: zm.ZodMiniPipe<zm.ZodMiniString, zm.ZodMiniNumber> = vals.miniUnkPipe;
  // @ts-expect-error mini lazy unknown cannot narrow to string
  const _nm2: zm.ZodMiniLazy<zm.ZodMiniType<string>> = vals.miniUnkLazy;
  // @ts-expect-error core array unknown cannot narrow to string
  const _nc1: z.core.$ZodArray<z.core.$ZodType<string>> = vals.coreUnkArr;
  // @ts-expect-error core optional unknown cannot narrow to string
  const _nc2: z.core.$ZodOptional<z.core.$ZodType<string>> = vals.coreUnkOpt;
  // @ts-expect-error core SafeParseResult<unknown> cannot narrow to string
  const _nc3: z.core.util.SafeParseResult<string> = vals.coreResUnk;
  // @ts-expect-error core $ZodTuple element mismatch must be rejected
  const _nc4: z.core.$ZodTuple<[z.ZodString, z.ZodString], null> = vals.coreTupOptTail;
  // @ts-expect-error mini codec transform parameter stays strictly contravariant
  const _nc5: zm.ZodMiniCodec<zm.ZodMiniType<unknown>, zm.ZodMiniType<unknown>>["def"]["transform"] =
    vals.miniCodec.def.transform;
  // @ts-expect-error core codec transform parameter stays strictly contravariant
  const _nc6: z.core.$ZodCodec<z.core.$ZodType<unknown>, z.core.$ZodType<unknown>>["_zod"]["def"]["transform"] =
    vals.coreCodec._zod.def.transform;

  void [
    _m1,
    _m2,
    _m3,
    _m4,
    _m5,
    _m6,
    _m7,
    _m8,
    _m9,
    _m10,
    _m11,
    _m12,
    _m13,
    _m14,
    _m15,
    _m16,
    _m17,
    _m18,
    _m19,
    _c1,
    _c2,
    _c3,
    _c4,
    _c5,
    _c6,
    _c7,
    _c8,
    _c9,
    _c10,
    _c11,
    _c12,
    _c13,
    _c14,
    _c15,
    _c16,
    _c17,
    _c18,
    _c19,
    _c20,
    _c21,
    _c22,
    _c23,
    _nm1,
    _nm2,
    _nc1,
    _nc2,
    _nc3,
    _nc4,
    _nc5,
    _nc6,
  ];
}

declare module "zod/v4/core" {
  interface $ZodArray {
    _lockCoreArrTag?: string;
  }
  interface $ZodOptional {
    _lockCoreOptTag?: string;
  }
  interface $ZodUnion {
    _lockCoreUnionTag?: string;
  }
  interface $ZodPipe {
    _lockCorePipeTag?: string;
  }
  interface $ZodString {
    _lockCoreStrTag?: string;
  }
}

function _checkCoreAugmentationInheritance(vals: {
  arr: z.ZodArray<z.ZodString>;
  opt: z.ZodOptional<z.ZodString>;
  union: z.ZodUnion<readonly [z.ZodString, z.ZodNumber]>;
  pipe: z.ZodPipe<z.ZodString, z.ZodString>;
  miniArr: zm.ZodMiniArray<zm.ZodMiniString<string>>;
  miniOpt: zm.ZodMiniOptional<zm.ZodMiniString<string>>;
  miniStr: zm.ZodMiniString<string>;
  miniEmail: zm.ZodMiniEmail;
}): void {
  const _a: string | undefined = vals.arr._lockCoreArrTag;
  const _b: string | undefined = vals.opt._lockCoreOptTag;
  const _c: string | undefined = vals.union._lockCoreUnionTag;
  const _d: string | undefined = vals.pipe._lockCorePipeTag;
  const _e: string | undefined = vals.miniArr._lockCoreArrTag;
  const _f: string | undefined = vals.miniOpt._lockCoreOptTag;
  const _g: string | undefined = vals.miniStr._lockCoreStrTag;
  const _h: string | undefined = vals.miniEmail._lockCoreStrTag;
  void [_a, _b, _c, _d, _e, _f, _g, _h];
}

// $ZodTypeInternals augmentation inheritance and recursive getter wrapper locks
declare module "zod/v4/core" {
  // biome-ignore lint/correctness/noUnusedVariables: declaration merging requires matching type parameter names
  interface $ZodTypeInternals<O, I> {
    _lockCoreInternalsTag?: string;
  }
}
function _checkInternalsAugmentationAndRecursiveGetters(): void {
  const _i1: string | undefined = _flatRec._zod._lockCoreInternalsTag;
  const _i2: string | undefined = _flatMap._zod._lockCoreInternalsTag;
  const _i3: string | undefined = _flatSet._zod._lockCoreInternalsTag;
  const _i4: string | undefined = _flatEnm._zod._lockCoreInternalsTag;
  const _i5: string | undefined = _flatDef._zod._lockCoreInternalsTag;
  const _i6: string | undefined = _flatPre._zod._lockCoreInternalsTag;
  const _i7: string | undefined = _flatNonopt._zod._lockCoreInternalsTag;
  const _i8: string | undefined = _flatCat._zod._lockCoreInternalsTag;
  const _i9: string | undefined = _flatPipe._zod._lockCoreInternalsTag;
  const _i10: string | undefined = _flatCod._zod._lockCoreInternalsTag;
  const _i11: string | undefined = _flatRo._zod._lockCoreInternalsTag;
  const _i12: string | undefined = _flatLzy._zod._lockCoreInternalsTag;
  const _i13: string | undefined = _flatPrm._zod._lockCoreInternalsTag;
  const _i14: string | undefined = zm.success(zm.string())._zod._lockCoreInternalsTag;

  const _r1 = z.object({
    id: z.string(),
    get x() {
      return _r1.readonly().refine(() => true);
    },
  });
  const _r2 = z.object({
    id: z.string(),
    get x() {
      return _r2.readonly().pipe(z.any());
    },
  });
  const _r3 = z.object({
    id: z.string(),
    get x() {
      return _r3.readonly().transform((v) => v);
    },
  });
  const _r4 = z.object({
    id: z.string(),
    get x() {
      return _r4.nonoptional().refine(() => true);
    },
  });
  const _r5 = z.object({
    id: z.string(),
    get x() {
      return z.map(z.string(), _r5).refine(() => true);
    },
  });
  const _r6 = z.object({
    id: z.string(),
    get x() {
      return z.set(_r6).refine(() => true);
    },
  });
  const _r7 = z.object({
    id: z.string(),
    get x() {
      return z.lazy(() => _r7).refine(() => true);
    },
  });
  const _r8 = z.object({
    id: z.string(),
    get x() {
      return z.promise(_r8).refine(() => true);
    },
  });
  const _r9 = zm.object({
    id: zm.string(),
    get x() {
      return zm.readonly(_r9).check(zm.refine(() => true));
    },
  });
  // recursive getter invoking .pipe() must never trigger eager T[keyof T] circularity in $InferObject*
  const _r10 = z.object({
    get array() {
      return _r10.array();
    },
    get optional() {
      return _r10.optional();
    },
    get pipe() {
      return _r10.pipe(z.any());
    },
  });
  void [
    _i1,
    _i2,
    _i3,
    _i4,
    _i5,
    _i6,
    _i7,
    _i8,
    _i9,
    _i10,
    _i11,
    _i12,
    _i13,
    _i14,
    _r1,
    _r2,
    _r3,
    _r4,
    _r5,
    _r6,
    _r7,
    _r8,
    _r9,
    _r10,
  ];
}

function _genericRefineGuard<O, I, R extends O>(s: z.ZodType<O, I>, g: (x: O) => x is R): z.ZodType<R, I> {
  return s.refine(g);
}
function _genericRefineZodType<T extends z.ZodType, R extends z.output<T>>(
  s: T,
  g: (x: z.output<T>) => x is R
): z.ZodType<R, z.input<T>> {
  return s.refine(g);
}
function _genericRefineCoreType<T extends z.ZodType, R extends z.output<T>>(
  s: T,
  g: (x: z.output<T>) => x is R
): z.core.$ZodType<R, z.input<T>> {
  return s.refine(g);
}

const _codecNarrowed = _flatCod.refine((n): n is 1 | 2 => n === 1 || n === 2);
const _txNarrowed = z
  .string()
  .transform((s) => s.length)
  .refine((n): n is 0 | 1 => n === 0 || n === 1);
const _brandInNarrowed = z
  .string()
  .brand<"B", "in">()
  .refine((x): x is "a" => x === "a");

interface _CustomReadonlyDef extends z.core.$ZodTypeDef {
  type: "custom";
  readonly roField: string;
  mutField: number;
}
interface _CustomReadonlySchema extends z.core.$ZodType {
  _zod: z.core.$ZodTypeInternals<string, string> & { def: _CustomReadonlyDef; isst: never };
}
type _CustomReadonlyParams = z.core.Params<_CustomReadonlySchema, z.core.$ZodIssueCustom, "type">;
type _CustomReadonlyNoIssueParams = z.core.Params<_CustomReadonlySchema, never, "type">;

function _checkRefineUnknownInputLocks(roP: _CustomReadonlyParams, roNoIssue: _CustomReadonlyNoIssueParams): void {
  const _a: z.ZodType<1 | 2, string> = _codecNarrowed;
  const _b: z.ZodType<0 | 1, string> = _txNarrowed;
  const _c: z.core.$ZodType<1 | 2, string> = _codecNarrowed;
  const _d: z.ZodType<"a", string & z.core.$brand<"B">> = _brandInNarrowed;
  // @ts-expect-error narrowed codec must preserve string input, not widen to number or unknown
  const _bad1: z.ZodType<1 | 2, number> = _codecNarrowed;
  // @ts-expect-error narrowed transform must preserve string input
  const _bad2: z.ZodType<0 | 1, number> = _txNarrowed;
  // @ts-expect-error homomorphic core.Params preserves readonly modifier on custom def fields
  roP.roField = "x";
  // @ts-expect-error homomorphic core.Params preserves readonly modifier on IssueTypes=never branch
  roNoIssue.roField = "x";
  const _enc: string = _codecNarrowed.encode(1);
  const _dec: 1 | 2 = _codecNarrowed.decode("1");
  void [_a, _b, _c, _d, _bad1, _bad2, _enc, _dec, _genericRefineGuard, _genericRefineZodType, _genericRefineCoreType];
}

interface _MutableIssue extends z.core.$ZodIssueBase {
  code: "custom";
  message: string;
  path: PropertyKey[];
}

function _checkRegisterAndIssueLocks(
  intIss: z.core.$ZodInternalIssue<_MutableIssue>,
  srIss: z.core.$ZodSuperRefineIssue<_MutableIssue>
): void {
  const anyMetaReg = z.registry();
  const objMetaReg = z.registry<object>();
  anyMetaReg.add(z.string(), { ok: true });
  // @ts-expect-error default z.registry() metadata is object | undefined, not primitive
  anyMetaReg.add(z.string(), 123);
  // @ts-expect-error default z.registry() rejects string metadata in register()
  z.string().register(anyMetaReg, "not-an-object");
  // @ts-expect-error mini register() rejects primitive metadata on default z.registry()
  zm.string().register(anyMetaReg, 123);
  // @ts-expect-error z.registry<object>() rejects boolean metadata
  objMetaReg.add(z.string(), true);

  const defaultReg = z.registry<{ label: string }>();
  const strReg = z.registry<{ label: string }, z.ZodString>();
  z.string().register(defaultReg, { label: "ok" });
  z.string().register(strReg, { label: "ok" });
  // @ts-expect-error narrow registry must still reject incompatible schema
  z.number().register(strReg, { label: "bad" });
  zm.string().register(defaultReg, { label: "ok" });
  // @ts-expect-error narrow mini registry must reject incompatible schema
  zm.number().register(z.registry<{ label: string }, zm.ZodMiniString>(), { label: "bad" });
  // mutable custom $ZodIssueBase retains non-readonly message/path in $ZodInternalIssue and $ZodSuperRefineIssue
  intIss.message = "ok";
  intIss.path = ["a"];
  srIss.message = "ok";
  srIss.path = ["a"];
}

type _RefineAndParamsLocks = [
  Expect<Equal<z.input<typeof _codecNarrowed>, string>>,
  Expect<Equal<z.output<typeof _codecNarrowed>, 1 | 2>>,
  Expect<Equal<(typeof _codecNarrowed)["_input"], string>>,
  Expect<Equal<(typeof _codecNarrowed)["_output"], 1 | 2>>,
  Expect<Equal<typeof _codecNarrowed extends z.ZodType<infer O, infer I> ? [O, I] : never, [1 | 2, string]>>,
  Expect<Equal<typeof _codecNarrowed extends z.core.$ZodType<infer O, infer I> ? [O, I] : never, [1 | 2, string]>>,
  Expect<Equal<(typeof _brandInNarrowed)["_input"], string & z.core.$brand<"B">>>,
  Expect<
    Equal<
      typeof _brandInNarrowed extends z.ZodType<infer O, infer I> ? [O, I] : never,
      ["a", string & z.core.$brand<"B">]
    >
  >,
  Expect<Equal<z.input<typeof _txNarrowed>, string>>,
  Expect<Equal<z.output<typeof _txNarrowed>, 0 | 1>>,
  Expect<Equal<z.core.$ZodAnyParams, never>>,
  Expect<Equal<z.core.$replace<string, typeof _flatCod>, string>>,
  Expect<Equal<z.core.$replace<unknown, typeof _flatCod>, unknown>>,
  Expect<Equal<z.core.$replace<object, typeof _flatCod>, object>>,
  Expect<Equal<z.core.$replace<{}, typeof _flatCod>, {}>>,
  Expect<
    Equal<z.core.$replace<{ a?: z.core.$output; b?: z.core.$input }, typeof _flatCod>, { a?: number; b?: string }>
  >,
  Expect<Equal<z.core.$replace<z.core.$output, typeof _flatCod>, number>>,
  Expect<Equal<z.core.$replace<z.core.$input, typeof _flatCod>, string>>,
];

// Audit blind-spot locks: StandardJSONSchemaV1, StandardSchemaWithJSON, classic ZodTransform/ZodXor/ZodDiscriminatedUnion/ZodSuccess/ZodObject widening, SafeExtendShape negative
interface StandardJSONSchemaV1<Input = unknown, Output = Input> {
  readonly "~standard": {
    readonly version: 1;
    readonly vendor: string;
    readonly jsonSchema: {
      readonly input: (options: {
        readonly target: "draft-2020-12" | "draft-07" | "openapi-3.0" | ({} & string);
        readonly libraryOptions?: Record<string, unknown> | undefined;
      }) => Record<string, unknown>;
      readonly output: (options: {
        readonly target: "draft-2020-12" | "draft-07" | "openapi-3.0" | ({} & string);
        readonly libraryOptions?: Record<string, unknown> | undefined;
      }) => Record<string, unknown>;
    };
    readonly types?: { readonly input: Input; readonly output: Output } | undefined;
  };
}

type StandardSchemaWithJSON<Input = unknown, Output = Input> = StandardSchemaV1<Input, Output> &
  StandardJSONSchemaV1<Input, Output>;

function _checkAuditVarianceBlindSpots(): void {
  const _stdJsonOk: StandardJSONSchemaV1<string, string> = z.string();
  const _stdJsonTx: StandardJSONSchemaV1<string, number> = TransformedLen;
  const _stdBothOk: StandardSchemaWithJSON<string, string> = z.string();
  const _stdBothTx: StandardSchemaWithJSON<string, number> = TransformedLen;
  // @ts-expect-error StandardJSONSchemaV1 rejects mismatched output type
  const _stdJsonBadOut: StandardJSONSchemaV1<string, number> = z.string();
  // @ts-expect-error StandardSchemaWithJSON rejects mismatched input type
  const _stdBothBadIn: StandardSchemaWithJSON<number, number> = TransformedLen;

  const _txSpec: z.ZodTransform<number, string> = z.transform((s: string) => s.length);
  const _txWide: z.ZodTransform<unknown, unknown> = _txSpec;
  const _txAsBase: z.ZodType<number, string> = _txSpec;
  // @ts-expect-error ZodTransform output is covariant and must reject narrowing
  const _txBadOut: z.ZodTransform<string, string> = _txSpec;

  const _xorSpec = z.xor([z.string(), z.number()]);
  const _xorWide: z.ZodType<string | number, string | number> = _xorSpec;
  // @ts-expect-error ZodXor rejects narrowing to single branch
  const _xorBad: z.ZodType<string, string> = _xorSpec;

  const _duWide: z.ZodType<{ kind: "a"; x: number } | { kind: "b"; y: string }> = DiscEvent;
  // @ts-expect-error ZodDiscriminatedUnion rejects narrowing to single branch
  const _duBad: z.ZodType<{ kind: "a"; x: number }> = DiscEvent;

  const _succSpec = z.success(z.string());
  const _succWide: z.ZodType<boolean, unknown> = _succSpec;
  // @ts-expect-error ZodSuccess output is boolean, not string
  const _succBad: z.ZodType<string, unknown> = _succSpec;

  const _objSpec = z.object({ a: z.string(), b: z.number() });
  const _objWide: z.ZodObject<Readonly<{ [k: string]: z.core.SomeType }>> = _objSpec;
  const _objSafeExtOk = _objSpec.safeExtend({ a: z.literal("hi") });
  // @ts-expect-error safeExtend rejects widening an existing key to an incompatible type
  const _objSafeExtBad = _objSpec.safeExtend({ a: z.number() });

  void [
    _stdJsonOk,
    _stdJsonTx,
    _stdBothOk,
    _stdBothTx,
    _stdJsonBadOut,
    _stdBothBadIn,
    _txWide,
    _txAsBase,
    _txBadOut,
    _xorWide,
    _xorBad,
    _duWide,
    _duBad,
    _succWide,
    _succBad,
    _objWide,
    _objSafeExtOk,
    _objSafeExtBad,
  ];
}

function retainLocks(_locks?: [_EcosystemLocks, _PR5dLocks, _CoreInferAndFlatLocks, _RefineAndParamsLocks]): boolean {
  void _checkFlatBaseBackcompat;
  void _checkMiniAndCoreVariance;
  void _checkCoreAugmentationInheritance;
  void _checkInternalsAugmentationAndRecursiveGetters;
  void _checkRefineUnknownInputLocks;
  void _checkRegisterAndIssueLocks;
  void _checkAuditVarianceBlindSpots;
  return _locks === undefined;
}

describe("tsc variance and assignability lock", () => {
  test("ecosystem helpers, tRPC procedures, zodResolver, and Standard Schema V1 execute cleanly", async () => {
    expect(retainLocks()).toBe(true);
    expect(typeof _checkPositiveAssignability).toBe("function");
    expect(typeof _checkNegativeAssignability).toBe("function");
    expect(typeof _checkEcosystemNegatives).toBe("function");
    expect(typeof _checkPR5dRefineAndPipe).toBe("function");
    expect(_lockRefineParseGuarded((x): x is number => typeof x === "number", 7)).toBe(7);
    expect(_lockRefineNarrowAny((x): x is number => typeof x === "number").parse(7)).toBe(7);
    expect(_lockRefineNarrowStr((x): x is "a" => x === "a").parse("a")).toBe("a");
    expect(
      _lockRefineNarrowObj((x): x is { k: number } => typeof x === "object" && x !== null).parse({ k: 1 })
    ).toEqual({
      k: 1,
    });
    expect(RefineAnyGuard.parse("x")).toBe("x");
    expect(RefineUnknownGuard.parse("x")).toBe("x");
    expect(RefineUnionGuards.parse("a")).toBe("a");
    expect(LazyRefineBool.parse("ok")).toBe("ok");
    expect(LazyRefineGuard.parse("ok")).toBe("ok");
    expect(PipeConcreteSame.parse("ok")).toBe("ok");
    expect(PipeConcreteTransform.parse("abc")).toBe(3);
    expect(PipeGenericResult.parse("abc")).toBe(3);

    expect(parseWith(ExtendedUser, { id: "u1" })).toEqual({ id: "u1", count: 1 });
    expect(acceptExtended({ id: "u1" })).toEqual({ id: "u1", count: 1 });
    expect(acceptTransform("  abc  ")).toBe(3);
    expect(acceptPipe("  ab  ")).toBe(2);
    expect(acceptDisc({ kind: "a", x: 5 })).toEqual({ kind: "a", x: 5 });
    expect(acceptRefined("ok")).toBe("ok");

    expect(trpcObjProc.run({ id: "u1", count: 2 })).toEqual({ label: "u1", total: 3 });
    expect(trpcCodecProc.run({ rawId: "42", text: " hi " })).toEqual({ id: 42, len: 2 });
    expect(trpcDiscProc.run({ kind: "b", y: "yo" })).toEqual({ ok: true, summary: "yo" });

    expect(await rhfExtended({ id: "u1" })).toEqual({ values: { id: "u1", count: 1 } });
    expect(await rhfTransformed({ raw: "  hi  " })).toEqual({ values: { raw: 2, active: false } });
    expect(await rhfDisc({ kind: "a", x: 1 })).toEqual({ values: { kind: "a", x: 1 } });
    expect(await rhfRefined({ a: "ok" })).toEqual({ values: { a: "ok" } });
  });
});
