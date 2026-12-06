import { expect, expectTypeOf, test } from "vitest";
import * as z from "zod/v4";

const empty = z.templateLiteral([]);
const hello = z.templateLiteral(["hello"]);
const world = z.templateLiteral(["", z.literal("world")]);
const one = z.templateLiteral([1]);
const two = z.templateLiteral(["", z.literal(2)]);
const onePointOne = z.templateLiteral([z.literal(1.1)]);
const truee = z.templateLiteral([true]);
const anotherTrue = z.templateLiteral(["", z.literal(true)]);
const falsee = z.templateLiteral([false]);
const anotherFalse = z.templateLiteral(["", z.literal(false)]);
const nulll = z.templateLiteral([null]);
const anotherNull = z.templateLiteral(["", z.null()]);
const undefinedd = z.templateLiteral([undefined]);
const anotherUndefined = z.templateLiteral(["", z.undefined()]);
const anyString = z.templateLiteral(["", z.string()]);
const lazyString = z.templateLiteral(["", z.lazy(() => z.string())]);
const anyNumber = z.templateLiteral(["", z.number()]);
const anyInt = z.templateLiteral(["", z.number().int()]);
// const anyFiniteNumber = z.templateLiteral(["", z.number().finite()]);
// const anyNegativeNumber = z.templateLiteral(["", z.number().negative()]);
// const anyPositiveNumber = z.templateLiteral(["", z.number().positive()]);
// const zeroButInADumbWay = z.templateLiteral(["", z.number().nonnegative().nonpositive()]);
// const finiteButInADumbWay = z.templateLiteral(["", z.number().min(5).max(10)]);
const bool = z.templateLiteral(["", z.boolean()]);
const bigone = z.templateLiteral(["", z.literal(BigInt(1))]);
const anyBigint = z.templateLiteral(["", z.bigint()]);
const nullableYo = z.templateLiteral(["", z.nullable(z.literal("yo"))]);
const nullableString = z.templateLiteral(["", z.nullable(z.string())]);
const optionalYeah = z.templateLiteral(["", z.literal("yeah").optional()]);

const optionalString = z.templateLiteral(["", z.string().optional()]);
const optionalNumber = z.templateLiteral(["", z.number().optional()]);
const nullishBruh = z.templateLiteral(["", z.literal("bruh").nullish()]);
const nullishString = z.templateLiteral(["", z.string().nullish()]);
const cuid = z.templateLiteral(["", z.string().cuid()]);
const cuidZZZ = z.templateLiteral(["", z.string().cuid(), "ZZZ"]);
const cuid2 = z.templateLiteral(["", z.string().cuid2()]);
const datetime = z.templateLiteral(["", z.string().datetime()]);
const email = z.templateLiteral(["", z.string().email()]);
// const ip = z.templateLiteral(["", z.string().ip()]);
const ipv4 = z.templateLiteral(["", z.string().ipv4()]);
const ipv6 = z.templateLiteral(["", z.string().ipv6()]);
const mac = z.templateLiteral(["", z.mac()]);
const ulid = z.templateLiteral(["", z.string().ulid()]);
const uuid = z.templateLiteral(["", z.string().uuid()]);
const stringAToZ = z.templateLiteral(["", z.string().regex(/^[a-z]+$/)]);
const stringStartsWith = z.templateLiteral(["", z.string().startsWith("hello")]);
const stringEndsWith = z.templateLiteral(["", z.string().endsWith("world")]);
const stringMax5 = z.templateLiteral(["", z.string().max(5)]);
const stringMin5 = z.templateLiteral(["", z.string().min(5)]);
const stringLen5 = z.templateLiteral(["", z.string().length(5)]);
const stringMin5Max10 = z.templateLiteral(["", z.string().min(5).max(10)]);
const stringStartsWithMax5 = z.templateLiteral(["", z.string().startsWith("hello").max(5)]);
const brandedString = z.templateLiteral(["", z.string().min(1).brand("myBrand")]);
// const anything = z.templateLiteral(["", z.any()]);

const url = z.templateLiteral(["https://", z.string().regex(/\w+/), ".", z.enum(["com", "net"])]);

const measurement = z.templateLiteral([
  "",
  z.number().finite(),
  z.enum(["px", "em", "rem", "vh", "vw", "vmin", "vmax"]).optional(),
]);
const decimalEnum = z.templateLiteral(["", z.enum({ A: 1.2 })]);
// String(1e21) is "1e+21" — the `+` needs escaping too, or the pattern rejects its own enum value
const exponentEnum = z.templateLiteral(["", z.enum({ A: 1e21 })]);

const connectionString = z.templateLiteral([
  "mongodb://",
  z
    .templateLiteral([
      "",
      z.string().regex(/\w+/).describe("username"),
      ":",
      z.string().regex(/\w+/).describe("password"),
      "@",
    ])
    .optional(),
  z.string().regex(/\w+/).describe("host"),
  ":",
  z.number().finite().int().positive().describe("port"),
  z
    .templateLiteral([
      "/",
      z.string().regex(/\w+/).optional().describe("defaultauthdb"),
      z
        .templateLiteral([
          "?",
          z
            .string()
            .regex(/^\w+=\w+(&\w+=\w+)*$/)
            .optional()
            .describe("options"),
        ])
        .optional(),
    ])
    .optional(),
]);

test("template literal type inference", () => {
  expectTypeOf<z.infer<typeof empty>>().toEqualTypeOf<``>();
  expectTypeOf<z.infer<typeof hello>>().toEqualTypeOf<`hello`>();
  expectTypeOf<z.infer<typeof world>>().toEqualTypeOf<`world`>();
  expectTypeOf<z.infer<typeof one>>().toEqualTypeOf<`1`>();
  expectTypeOf<z.infer<typeof two>>().toEqualTypeOf<`2`>();
  expectTypeOf<z.infer<typeof truee>>().toEqualTypeOf<`true`>();
  expectTypeOf<z.infer<typeof anotherTrue>>().toEqualTypeOf<`true`>();
  expectTypeOf<z.infer<typeof falsee>>().toEqualTypeOf<`false`>();
  expectTypeOf<z.infer<typeof anotherFalse>>().toEqualTypeOf<`false`>();
  expectTypeOf<z.infer<typeof nulll>>().toEqualTypeOf<`null`>();
  expectTypeOf<z.infer<typeof anotherNull>>().toEqualTypeOf<`null`>();
  expectTypeOf<z.infer<typeof undefinedd>>().toEqualTypeOf<``>();
  expectTypeOf<z.infer<typeof anotherUndefined>>().toEqualTypeOf<``>();
  expectTypeOf<z.infer<typeof anyString>>().toEqualTypeOf<string>();
  expectTypeOf<z.infer<typeof lazyString>>().toEqualTypeOf<string>();
  expectTypeOf<z.infer<typeof anyNumber>>().toEqualTypeOf<`${number}`>();
  expectTypeOf<z.infer<typeof anyInt>>().toEqualTypeOf<`${number}`>();
  // expectTypeOf<z.infer<typeof anyFiniteNumber>>().toEqualTypeOf<`${number}`>();
  // expectTypeOf<z.infer<typeof anyNegativeNumber>>().toEqualTypeOf<`${number}`>();
  // expectTypeOf<z.infer<typeof anyPositiveNumber>>().toEqualTypeOf<`${number}`>();
  // expectTypeOf<z.infer<typeof zeroButInADumbWay>>().toEqualTypeOf<`${number}`>();
  // expectTypeOf<z.infer<typeof finiteButInADumbWay>>().toEqualTypeOf<`${number}`>();
  expectTypeOf<z.infer<typeof bool>>().toEqualTypeOf<`true` | `false`>();
  expectTypeOf<z.infer<typeof bigone>>().toEqualTypeOf<`${bigint}`>();
  expectTypeOf<z.infer<typeof anyBigint>>().toEqualTypeOf<`${bigint}`>();
  expectTypeOf<z.infer<typeof nullableYo>>().toEqualTypeOf<`yo` | `null`>();
  expectTypeOf<z.infer<typeof nullableString>>().toEqualTypeOf<string>();
  expectTypeOf<z.infer<typeof optionalYeah>>().toEqualTypeOf<`yeah` | ``>();
  expectTypeOf<z.infer<typeof optionalString>>().toEqualTypeOf<string>();
  expectTypeOf<z.infer<typeof optionalNumber>>().toEqualTypeOf<`${number}` | ``>();
  expectTypeOf<z.infer<typeof nullishBruh>>().toEqualTypeOf<`bruh` | `null` | ``>();
  expectTypeOf<z.infer<typeof nullishString>>().toEqualTypeOf<string>();
  expectTypeOf<z.infer<typeof cuid>>().toEqualTypeOf<string>();
  expectTypeOf<z.infer<typeof cuidZZZ>>().toEqualTypeOf<`${string}ZZZ`>();
  expectTypeOf<z.infer<typeof cuid2>>().toEqualTypeOf<string>();
  expectTypeOf<z.infer<typeof datetime>>().toEqualTypeOf<string>();
  expectTypeOf<z.infer<typeof email>>().toEqualTypeOf<string>();
  // expectTypeOf<z.infer<typeof ip>>().toEqualTypeOf<string>();
  expectTypeOf<z.infer<typeof ipv4>>().toEqualTypeOf<string>();
  expectTypeOf<z.infer<typeof ipv6>>().toEqualTypeOf<string>();
  expectTypeOf<z.infer<typeof mac>>().toEqualTypeOf<string>();
  expectTypeOf<z.infer<typeof ulid>>().toEqualTypeOf<string>();
  expectTypeOf<z.infer<typeof uuid>>().toEqualTypeOf<string>();
  expectTypeOf<z.infer<typeof stringAToZ>>().toEqualTypeOf<string>();
  expectTypeOf<z.infer<typeof stringStartsWith>>().toEqualTypeOf<string>();
  expectTypeOf<z.infer<typeof stringEndsWith>>().toEqualTypeOf<string>();
  expectTypeOf<z.infer<typeof stringMax5>>().toEqualTypeOf<string>();
  expectTypeOf<z.infer<typeof stringMin5>>().toEqualTypeOf<string>();
  expectTypeOf<z.infer<typeof stringLen5>>().toEqualTypeOf<string>();
  expectTypeOf<z.infer<typeof stringMin5Max10>>().toEqualTypeOf<string>();
  expectTypeOf<z.infer<typeof stringStartsWithMax5>>().toEqualTypeOf<string>();
  expectTypeOf<z.infer<typeof brandedString>>().toEqualTypeOf<`${string & z.core.$brand<"myBrand">}`>();

  // expectTypeOf<z.infer<typeof anything>>().toEqualTypeOf<`${any}`>();

  expectTypeOf<z.infer<typeof url>>().toEqualTypeOf<`https://${string}.com` | `https://${string}.net`>();

  expectTypeOf<z.infer<typeof measurement>>().toEqualTypeOf<
    | `${number}`
    | `${number}px`
    | `${number}em`
    | `${number}rem`
    | `${number}vh`
    | `${number}vw`
    | `${number}vmin`
    | `${number}vmax`
  >();

  expectTypeOf<z.infer<typeof connectionString>>().toEqualTypeOf<
    | `mongodb://${string}:${number}`
    | `mongodb://${string}:${number}/${string}`
    | `mongodb://${string}:${number}/${string}?${string}`
    | `mongodb://${string}:${string}@${string}:${number}`
    | `mongodb://${string}:${string}@${string}:${number}/${string}`
    | `mongodb://${string}:${string}@${string}:${number}/${string}?${string}`
  >();
});

test("template literal unsupported args", () => {
  expect(() =>
    // @ts-expect-error
    z.templateLiteral([z.object({})])
  ).toThrow();
  expect(() =>
    // @ts-expect-error
    z.templateLiteral([z.array(z.object({}))])
  ).toThrow();
  expect(() =>
    // @ts-expect-error
    z.templateLiteral([z.union([z.object({}), z.string()])])
  ).toThrow();
  // @ts-expect-error
  expect(() => z.templateLiteral([z.date()])).toThrow();
  expect(() =>
    // @ts-expect-error
    z.templateLiteral([z.custom<object>((_) => true)])
  ).toThrow();
  expect(() =>
    z.templateLiteral([
      // @ts-expect-error
      z.discriminatedUnion("discriminator", [z.object({}), z.object({})]),
    ])
  ).toThrow();
  expect(() =>
    // @ts-expect-error
    z.templateLiteral([z.function()])
  ).toThrow();
  expect(() =>
    // @ts-expect-error
    z.templateLiteral([z.instanceof(class MyClass {})])
  ).toThrow();
  expect(() =>
    // @ts-expect-error
    z.templateLiteral([z.intersection(z.object({}), z.object({}))])
  ).toThrow();
  expect(() =>
    // @ts-expect-error
    z.templateLiteral([z.map(z.string(), z.string())])
  ).toThrow();
  expect(() =>
    // @ts-expect-error
    z.templateLiteral([z.nullable(z.object({}))])
  ).toThrow();
  expect(() =>
    // @ts-expect-error
    z.templateLiteral([z.optional(z.object({}))])
  ).toThrow();
  expect(() =>
    // @ts-expect-error
    z.templateLiteral([z.promise()])
  ).toThrow();
  expect(() =>
    // @ts-expect-error
    z.templateLiteral([z.record(z.unknown())])
  ).toThrow();
  expect(() =>
    // @ts-expect-error
    z.templateLiteral([z.set(z.string())])
  ).toThrow();
  expect(() =>
    // @ts-expect-error
    z.templateLiteral([z.symbol()])
  ).toThrow();
  expect(() =>
    // @ts-expect-error
    z.templateLiteral([z.tuple([z.string()])])
  ).toThrow();
  expect(() =>
    // @ts-expect-error
    z.templateLiteral([z.unknown()])
  ).toThrow();
  expect(() =>
    // @ts-expect-error
    z.templateLiteral([z.void()])
  ).toThrow();

  expect(() =>
    // @ts-expect-error
    z.templateLiteral([z.never()])
  ).toThrow();
  // @ts-expect-error
  expect(() => z.templateLiteral([z.nan()])).toThrow();
  expect(() =>
    // @ts-expect-error
    z.templateLiteral([z.pipe(z.string(), z.string())])
  ).toThrow();
  expect(() =>
    // @ts-expect-error
    z.templateLiteral([z.preprocess(() => true, z.boolean())])
  ).toThrow();
  expect(() =>
    // @ts-expect-error
    z.templateLiteral([z.object({}).brand("brand")])
  ).toThrow();

  // these constraints aren't enforced but they shouldn't throw
  z.templateLiteral([z.number().multipleOf(2)]);
  z.templateLiteral([z.string().emoji()]);
  z.templateLiteral([z.string().url()]);
  z.templateLiteral([z.string().url()]);
  z.templateLiteral([z.string().trim()]);
  z.templateLiteral([z.string().includes("train")]);
  z.templateLiteral([z.string().toLowerCase()]);
  z.templateLiteral([z.string().toUpperCase()]);
});

test("template literal parsing - success - basic cases", () => {
  expect(() => z.templateLiteral([]).parse(7)).toThrow();

  empty.parse("");
  hello.parse("hello");
  world.parse("world");
  one.parse("1");
  two.parse("2");
  onePointOne.parse("1.1");
  truee.parse("true");
  anotherTrue.parse("true");
  falsee.parse("false");
  anotherFalse.parse("false");
  nulll.parse("null");
  anotherNull.parse("null");
  undefinedd.parse("undefined");
  anotherUndefined.parse("undefined");
  anyString.parse("blahblahblah");
  anyString.parse("");
  lazyString.parse("blahblahblah");
  lazyString.parse("");
  anyNumber.parse("123");
  anyNumber.parse("1.23");
  anyNumber.parse("0");
  anyNumber.parse("-1.23");
  anyNumber.parse("-123");
  // anyNumber.parse("Infinity");
  // anyNumber.parse("-Infinity");
  anyInt.parse("123");
  // anyInt.parse("-123");
  // anyFiniteNumber.parse("123");
  // anyFiniteNumber.parse("1.23");
  // anyFiniteNumber.parse("0");
  // anyFiniteNumber.parse("-1.23");
  // anyFiniteNumber.parse("-123");
  // anyNegativeNumber.parse("-123");
  // anyNegativeNumber.parse("-1.23");
  // anyNegativeNumber.parse("-Infinity");
  // anyPositiveNumber.parse("123");
  // anyPositiveNumber.parse("1.23");
  // anyPositiveNumber.parse("Infinity");
  // zeroButInADumbWay.parse("0");
  // zeroButInADumbWay.parse("00000");
  // finiteButInADumbWay.parse("5");
  // finiteButInADumbWay.parse("10");
  // finiteButInADumbWay.parse("6.66");
  bool.parse("true");
  bool.parse("false");
  bigone.parse("1");
  anyBigint.parse("123456");
  anyBigint.parse("0");
  // anyBigint.parse("-123456");
  nullableYo.parse("yo");
  nullableYo.parse("null");
  nullableString.parse("abc");
  nullableString.parse("null");
  optionalYeah.parse("yeah");
  optionalYeah.parse("");
  optionalString.parse("abc");
  optionalString.parse("");
  optionalNumber.parse("123");
  optionalNumber.parse("1.23");
  optionalNumber.parse("0");
  optionalNumber.parse("-1.23");
  optionalNumber.parse("-123");
  // optionalNumber.parse("Infinity");
  // optionalNumber.parse("-Infinity");
  nullishBruh.parse("bruh");
  nullishBruh.parse("null");
  nullishBruh.parse("");
  cuid.parse("cjld2cyuq0000t3rmniod1foy");
  cuidZZZ.parse("cjld2cyuq0000t3rmniod1foyZZZ");
  cuid2.parse("tz4a98xxat96iws9zmbrgj3a");
  datetime.parse(new Date().toISOString());
  email.parse("info@example.com");
  // ip.parse("213.174.246.205");
  // ip.parse("c359:f57c:21e5:39eb:1187:e501:f936:b452");
  ipv4.parse("213.174.246.205");
  ipv6.parse("c359:f57c:21e5:39eb:1187:e501:f936:b452");
  mac.parse("00:1A:2B:3C:4D:5E");
  ulid.parse("01GW3D2QZJBYB6P1Z1AE997VPW");
  uuid.parse("808989fd-3a6e-4af2-b607-737323a176f6");
  stringAToZ.parse("asudgaskhdgashd");
  stringStartsWith.parse("hello world");
  stringEndsWith.parse("hello world");
  stringMax5.parse("hello");
  stringMin5.parse("hello");
  stringLen5.parse("hello");
  stringMin5Max10.parse("hello worl");
  stringStartsWithMax5.parse("hello");
  brandedString.parse("branded string");
});

test("template literal parsing - failure - basic cases", () => {
  expect(() => empty.parse("a")).toThrow();
  expect(() => hello.parse("hello!")).toThrow();
  expect(() => hello.parse("!hello")).toThrow();
  expect(() => world.parse("world!")).toThrow();
  expect(() => world.parse("!world")).toThrow();
  expect(() => one.parse("2")).toThrow();
  expect(() => one.parse("12")).toThrow();
  expect(() => one.parse("21")).toThrow();
  expect(() => onePointOne.parse("1s1")).toThrow();
  expect(() => two.parse("1")).toThrow();
  expect(() => two.parse("21")).toThrow();
  expect(() => two.parse("12")).toThrow();
  expect(() => truee.parse("false")).toThrow();
  expect(() => truee.parse("1true")).toThrow();
  expect(() => truee.parse("true1")).toThrow();
  expect(() => anotherTrue.parse("false")).toThrow();
  expect(() => anotherTrue.parse("1true")).toThrow();
  expect(() => anotherTrue.parse("true1")).toThrow();
  expect(() => falsee.parse("true")).toThrow();
  expect(() => falsee.parse("1false")).toThrow();
  expect(() => falsee.parse("false1")).toThrow();
  expect(() => anotherFalse.parse("true")).toThrow();
  expect(() => anotherFalse.parse("1false")).toThrow();
  expect(() => anotherFalse.parse("false1")).toThrow();
  expect(() => nulll.parse("123")).toThrow();
  expect(() => nulll.parse("null1")).toThrow();
  expect(() => nulll.parse("1null")).toThrow();
  expect(() => anotherNull.parse("123")).toThrow();
  expect(() => anotherNull.parse("null1")).toThrow();
  expect(() => anotherNull.parse("1null")).toThrow();
  expect(() => undefinedd.parse("123")).toThrow();
  expect(() => undefinedd.parse("undefined1")).toThrow();
  expect(() => undefinedd.parse("1undefined")).toThrow();
  expect(() => anotherUndefined.parse("123")).toThrow();
  expect(() => anotherUndefined.parse("undefined1")).toThrow();
  expect(() => anotherUndefined.parse("1undefined")).toThrow();
  expect(() => anyNumber.parse("2a")).toThrow();
  expect(() => anyNumber.parse("a2")).toThrow();
  expect(() => anyNumber.parse("-2a")).toThrow();
  expect(() => anyNumber.parse("a-2")).toThrow();
  expect(() => anyNumber.parse("2.5a")).toThrow();
  expect(() => anyNumber.parse("a2.5")).toThrow();
  expect(() => anyNumber.parse("Infinitya")).toThrow();
  expect(() => anyNumber.parse("aInfinity")).toThrow();
  expect(() => anyNumber.parse("-Infinitya")).toThrow();
  expect(() => anyNumber.parse("a-Infinity")).toThrow();
  expect(() => anyNumber.parse("2e5")).toThrow();
  expect(() => anyNumber.parse("2e-5")).toThrow();
  expect(() => anyNumber.parse("2e+5")).toThrow();
  expect(() => anyNumber.parse("-2e5")).toThrow();
  expect(() => anyNumber.parse("-2e-5")).toThrow();
  expect(() => anyNumber.parse("-2e+5")).toThrow();
  expect(() => anyNumber.parse("2.1e5")).toThrow();
  expect(() => anyNumber.parse("2.1e-5")).toThrow();
  expect(() => anyNumber.parse("2.1e+5")).toThrow();
  expect(() => anyNumber.parse("-2.1e5")).toThrow();
  expect(() => anyNumber.parse("-2.1e-5")).toThrow();
  expect(() => anyNumber.parse("-2.1e+5")).toThrow();
  expect(() => anyNumber.parse("-Infinity")).toThrow();
  expect(() => anyNumber.parse("Infinity")).toThrow();
  expect(() => anyInt.parse("1.23")).toThrow();
  expect(() => anyInt.parse("-1.23")).toThrow();
  expect(() => anyInt.parse("d1")).toThrow();
  expect(() => anyInt.parse("1d")).toThrow();
  // expect(() => anyFiniteNumber.parse("Infinity")).toThrow();
  // expect(() => anyFiniteNumber.parse("-Infinity")).toThrow();
  // expect(() => anyFiniteNumber.parse("123a")).toThrow();
  // expect(() => anyFiniteNumber.parse("a123")).toThrow();
  // expect(() => anyNegativeNumber.parse("0")).toThrow();
  // expect(() => anyNegativeNumber.parse("1")).toThrow();
  // expect(() => anyNegativeNumber.parse("Infinity")).toThrow();
  // expect(() => anyPositiveNumber.parse("0")).toThrow();
  // expect(() => anyPositiveNumber.parse("-1")).toThrow();
  // expect(() => anyPositiveNumber.parse("-Infinity")).toThrow();
  // expect(() => zeroButInADumbWay.parse("1")).toThrow();
  // expect(() => zeroButInADumbWay.parse("-1")).toThrow();
  // expect(() => finiteButInADumbWay.parse("Infinity")).toThrow();
  // expect(() => finiteButInADumbWay.parse("-Infinity")).toThrow();
  // expect(() => finiteButInADumbWay.parse("-5")).toThrow();
  // expect(() => finiteButInADumbWay.parse("10a")).toThrow();
  // expect(() => finiteButInADumbWay.parse("a10")).toThrow();
  expect(() => bool.parse("123")).toThrow();
  expect(() => bigone.parse("2")).toThrow();
  expect(() => bigone.parse("c1")).toThrow();
  expect(() => anyBigint.parse("1.23")).toThrow();
  expect(() => anyBigint.parse("-1.23")).toThrow();
  expect(() => anyBigint.parse("c123")).toThrow();
  expect(() => nullableYo.parse("yo1")).toThrow();
  expect(() => nullableYo.parse("1yo")).toThrow();
  expect(() => nullableYo.parse("null1")).toThrow();
  expect(() => nullableYo.parse("1null")).toThrow();
  expect(() => optionalYeah.parse("yeah1")).toThrow();
  expect(() => optionalYeah.parse("1yeah")).toThrow();
  expect(() => optionalYeah.parse("undefined")).toThrow();
  expect(() => optionalNumber.parse("123a")).toThrow();
  expect(() => optionalNumber.parse("a123")).toThrow();
  // expect(() => optionalNumber.parse("Infinitya")).toThrow();
  // expect(() => optionalNumber.parse("aInfinity")).toThrow();
  expect(() => nullishBruh.parse("bruh1")).toThrow();
  expect(() => nullishBruh.parse("1bruh")).toThrow();
  expect(() => nullishBruh.parse("null1")).toThrow();
  expect(() => nullishBruh.parse("1null")).toThrow();
  expect(() => nullishBruh.parse("undefined")).toThrow();
  expect(() => cuid.parse("bjld2cyuq0000t3rmniod1foy")).toThrow();
  expect(() => cuid.parse("cjld2")).toThrow();
  expect(() => cuid.parse("cjld2 cyu")).toThrow();
  expect(() => cuid.parse("cjld2cyuq0000t3rmniod1foy ")).toThrow();
  expect(() => cuid.parse("1cjld2cyuq0000t3rmniod1foy")).toThrow();
  expect(() => cuidZZZ.parse("cjld2cyuq0000t3rmniod1foy")).toThrow();
  expect(() => cuidZZZ.parse("cjld2cyuq0000t3rmniod1foyZZY")).toThrow();
  expect(() => cuidZZZ.parse("cjld2cyuq0000t3rmniod1foyZZZ1")).toThrow();
  expect(() => cuidZZZ.parse("1cjld2cyuq0000t3rmniod1foyZZZ")).toThrow();
  expect(() => cuid2.parse("A9z4a98xxat96iws9zmbrgj3a")).toThrow();
  expect(() => cuid2.parse("tz4a98xxat96iws9zmbrgj3!")).toThrow();
  expect(() => datetime.parse("2022-01-01 00:00:00")).toThrow();
  expect(() => email.parse("info@example.com@")).toThrow();
  // expect(() => ip.parse("213.174.246:205")).toThrow();
  // expect(() => ip.parse("c359.f57c:21e5:39eb:1187:e501:f936:b452")).toThrow();
  expect(() => ipv4.parse("1213.174.246.205")).toThrow();
  expect(() => ipv4.parse("c359:f57c:21e5:39eb:1187:e501:f936:b452")).toThrow();
  expect(() => ipv6.parse("c359:f57c:21e5:39eb:1187:e501:f936:b4521")).toThrow();
  expect(() => ipv6.parse("213.174.246.205")).toThrow();
  expect(() => mac.parse("00:1A:2B:3C:4D:5E:6A:7B")).toThrow();
  expect(() => mac.parse("00:1A:2B:3C")).toThrow();
  expect(() => ulid.parse("01GW3D2QZJBYB6P1Z1AE997VPW!")).toThrow();
  expect(() => uuid.parse("808989fd-3a6e-4af2-b607-737323a176f6Z")).toThrow();
  expect(() => uuid.parse("Z808989fd-3a6e-4af2-b607-737323a176f6")).toThrow();
  expect(() => stringAToZ.parse("asdasdasd1")).toThrow();
  expect(() => stringAToZ.parse("1asdasdasd")).toThrow();
  expect(() => stringStartsWith.parse("ahello")).toThrow();
  expect(() => stringEndsWith.parse("worlda")).toThrow();
  expect(() => stringMax5.parse("123456")).toThrow();
  expect(() => stringMin5.parse("1234")).toThrow();
  expect(() => stringLen5.parse("123456")).toThrow();
  expect(() => stringLen5.parse("1234")).toThrow();
  expect(() => stringMin5Max10.parse("1234")).toThrow();
  expect(() => stringMin5Max10.parse("12345678901")).toThrow();

  // the "startswith" overrides the max length
  // expect(() => stringStartsWithMax5.parse("hello1")).toThrow();
  expect(() => stringStartsWithMax5.parse("1hell")).toThrow();
  expect(() => brandedString.parse("")).toThrow();
});

test("regexes", () => {
  expect(empty._zod.pattern.source).toMatchInlineSnapshot(`"^$"`);
  expect(hello._zod.pattern.source).toMatchInlineSnapshot(`"^hello$"`);
  expect(world._zod.pattern.source).toMatchInlineSnapshot(`"^(world)$"`);
  expect(one._zod.pattern.source).toMatchInlineSnapshot(`"^1$"`);
  expect(two._zod.pattern.source).toMatchInlineSnapshot(`"^(2)$"`);
  expect(truee._zod.pattern.source).toMatchInlineSnapshot(`"^true$"`);
  expect(anotherTrue._zod.pattern.source).toMatchInlineSnapshot(`"^(true)$"`);
  expect(falsee._zod.pattern.source).toMatchInlineSnapshot(`"^false$"`);
  expect(anotherFalse._zod.pattern.source).toMatchInlineSnapshot(`"^(false)$"`);
  expect(nulll._zod.pattern.source).toMatchInlineSnapshot(`"^null$"`);
  expect(anotherNull._zod.pattern.source).toMatchInlineSnapshot(`"^null$"`);
  expect(undefinedd._zod.pattern.source).toMatchInlineSnapshot(`"^undefined$"`);
  expect(anotherUndefined._zod.pattern.source).toMatchInlineSnapshot(`"^undefined$"`);
  expect(anyString._zod.pattern.source).toMatchInlineSnapshot(`"^[\\s\\S]{0,}$"`);
  expect(lazyString._zod.pattern.source).toMatchInlineSnapshot(`"^[\\s\\S]{0,}$"`);
  expect(anyNumber._zod.pattern.source).toMatchInlineSnapshot(`"^-?\\d+(?:\\.\\d+)?$"`);
  expect(anyInt._zod.pattern.source).toMatchInlineSnapshot(`"^-?\\d+$"`);
  // expect(anyFiniteNumber._zod.pattern.source).toMatchInlineSnapshot(`"^-?\\d+(?:\\.\\d+)?$"`);
  // expect(anyNegativeNumber._zod.pattern.source).toMatchInlineSnapshot(`"^-?\\d+(?:\\.\\d+)?$"`);
  // expect(anyPositiveNumber._zod.pattern.source).toMatchInlineSnapshot(`"^-?\\d+(?:\\.\\d+)?$"`);
  // expect(zeroButInADumbWay._zod.pattern.source).toMatchInlineSnapshot(`"^-?\\d+(?:\\.\\d+)?$"`);
  // expect(finiteButInADumbWay._zod.pattern.source).toMatchInlineSnapshot(`"^-?\\d+(?:\\.\\d+)?$"`);
  expect(bool._zod.pattern.source).toMatchInlineSnapshot(`"^(?:true|false)$"`);
  expect(bigone._zod.pattern.source).toMatchInlineSnapshot(`"^(1)$"`);
  expect(anyBigint._zod.pattern.source).toMatchInlineSnapshot(`"^-?\\d+n?$"`);
  expect(nullableYo._zod.pattern.source).toMatchInlineSnapshot(`"^((yo)|null)$"`);
  expect(nullableString._zod.pattern.source).toMatchInlineSnapshot(`"^([\\s\\S]{0,}|null)$"`);
  expect(optionalYeah._zod.pattern.source).toMatchInlineSnapshot(`"^((yeah))?$"`);
  expect(optionalString._zod.pattern.source).toMatchInlineSnapshot(`"^([\\s\\S]{0,})?$"`);
  expect(optionalNumber._zod.pattern.source).toMatchInlineSnapshot(`"^(-?\\d+(?:\\.\\d+)?)?$"`);
  expect(nullishBruh._zod.pattern.source).toMatchInlineSnapshot(`"^(((bruh)|null))?$"`);
  expect(nullishString._zod.pattern.source).toMatchInlineSnapshot(`"^(([\\s\\S]{0,}|null))?$"`);
  expect(cuid._zod.pattern.source).toMatchInlineSnapshot(`"^[cC][0-9a-z]{6,}$"`);
  expect(cuidZZZ._zod.pattern.source).toMatchInlineSnapshot(`"^[cC][0-9a-z]{6,}ZZZ$"`);
  expect(cuid2._zod.pattern.source).toMatchInlineSnapshot(`"^[0-9a-z]+$"`);
  expect(datetime._zod.pattern.source).toMatchInlineSnapshot(
    `"^(?:(?:\\d\\d[2468][048]|\\d\\d[13579][26]|\\d\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\\d|30)|(?:02)-(?:0[1-9]|1\\d|2[0-8])))T(?:(?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d(?:\\.\\d+)?(?:Z))$"`
  );
  expect(email._zod.pattern.source).toMatchInlineSnapshot(
    `"^(?:[A-Za-z0-9_'+\\-]+\\.)*[A-Za-z0-9_'+\\-]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9][A-Za-z0-9\\-]*\\.)+[A-Za-z]{2,}$"`
  );
  // expect(ip._zod.pattern.source).toMatchInlineSnapshot(
  //   `"^(^(?:(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\\.){3}(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])$)|(^(([a-fA-F0-9]{1,4}:){7}|::([a-fA-F0-9]{1,4}:){0,6}|([a-fA-F0-9]{1,4}:){1}:([a-fA-F0-9]{1,4}:){0,5}|([a-fA-F0-9]{1,4}:){2}:([a-fA-F0-9]{1,4}:){0,4}|([a-fA-F0-9]{1,4}:){3}:([a-fA-F0-9]{1,4}:){0,3}|([a-fA-F0-9]{1,4}:){4}:([a-fA-F0-9]{1,4}:){0,2}|([a-fA-F0-9]{1,4}:){5}:([a-fA-F0-9]{1,4}:){0,1})([a-fA-F0-9]{1,4}|(((25[0-5])|(2[0-4][0-9])|(1[0-9]{2})|([0-9]{1,2}))\\.){3}((25[0-5])|(2[0-4][0-9])|(1[0-9]{2})|([0-9]{1,2})))$)$"`
  // );
  expect(ipv4._zod.pattern.source).toMatchInlineSnapshot(
    `"^(?:(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\\.){3}(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])$"`
  );
  expect(ipv6._zod.pattern.source).toMatchInlineSnapshot(
    `"^(([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:))$"`
  );
  expect(mac._zod.pattern.source).toMatchInlineSnapshot(
    `"^(?:[0-9A-F]{2}:){5}[0-9A-F]{2}$|^(?:[0-9a-f]{2}:){5}[0-9a-f]{2}$"`
  );
  expect(ulid._zod.pattern.source).toMatchInlineSnapshot(`"^[0-7][0-9A-HJKMNP-TV-Za-hjkmnp-tv-z]{25}$"`);
  expect(uuid._zod.pattern.source).toMatchInlineSnapshot(
    `"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"`
  );
  expect(stringAToZ._zod.pattern.source).toMatchInlineSnapshot(`"^[a-z]+$"`);
  expect(stringStartsWith._zod.pattern.source).toMatchInlineSnapshot(`"^hello.*$"`);
  expect(stringEndsWith._zod.pattern.source).toMatchInlineSnapshot(`"^.*world$"`);
  expect(stringMax5._zod.pattern.source).toMatchInlineSnapshot(`"^[\\s\\S]{0,5}$"`);
  expect(stringMin5._zod.pattern.source).toMatchInlineSnapshot(`"^[\\s\\S]{5,}$"`);
  expect(stringLen5._zod.pattern.source).toMatchInlineSnapshot(`"^[\\s\\S]{5,5}$"`);
  expect(stringMin5Max10._zod.pattern.source).toMatchInlineSnapshot(`"^[\\s\\S]{5,10}$"`);
  expect(brandedString._zod.pattern.source).toMatchInlineSnapshot(`"^[\\s\\S]{1,}$"`);
  expect(url._zod.pattern.source).toMatchInlineSnapshot(`"^https:\\/\\/\\w+\\.(com|net)$"`);
  expect(measurement._zod.pattern.source).toMatchInlineSnapshot(`"^-?\\d+(?:\\.\\d+)?((px|em|rem|vh|vw|vmin|vmax))?$"`);
  expect(decimalEnum._zod.pattern.source).toMatchInlineSnapshot(`"^(1\\.2)$"`);
  expect(exponentEnum._zod.pattern.source).toMatchInlineSnapshot(`"^(1e\\+21)$"`);
  expect(connectionString._zod.pattern.source).toMatchInlineSnapshot(
    `"^mongodb:\\/\\/(\\w+:\\w+@)?\\w+:-?\\d+(\\/(\\w+)?(\\?(\\w+=\\w+(&\\w+=\\w+)*)?)?)?$"`
  );
});

test("template literal parsing - success - complex cases", () => {
  url.parse("https://example.com");
  url.parse("https://speedtest.net");

  exponentEnum.parse("1e+21");

  // measurement.parse(1);
  // measurement.parse(1.1);
  // measurement.parse(0);
  // measurement.parse(-1.1);
  // measurement.parse(-1);
  measurement.parse("1");
  measurement.parse("1.1");
  measurement.parse("0");
  measurement.parse("-1");
  measurement.parse("-1.1");
  measurement.parse("1px");
  measurement.parse("1.1px");
  measurement.parse("0px");
  measurement.parse("-1px");
  measurement.parse("-1.1px");
  measurement.parse("1em");
  measurement.parse("1.1em");
  measurement.parse("0em");
  measurement.parse("-1em");
  measurement.parse("-1.1em");
  measurement.parse("1rem");
  measurement.parse("1.1rem");
  measurement.parse("0rem");
  measurement.parse("-1rem");
  measurement.parse("-1.1rem");
  measurement.parse("1vh");
  measurement.parse("1.1vh");
  measurement.parse("0vh");
  measurement.parse("-1vh");
  measurement.parse("-1.1vh");
  measurement.parse("1vw");
  measurement.parse("1.1vw");
  measurement.parse("0vw");
  measurement.parse("-1vw");
  measurement.parse("-1.1vw");
  measurement.parse("1vmin");
  measurement.parse("1.1vmin");
  measurement.parse("0vmin");
  measurement.parse("-1vmin");
  measurement.parse("-1.1vmin");
  measurement.parse("1vmax");
  measurement.parse("1.1vmax");
  measurement.parse("0vmax");
  measurement.parse("-1vmax");
  measurement.parse("-1.1vmax");

  connectionString.parse("mongodb://host:1234");
  connectionString.parse("mongodb://host:1234/");
  connectionString.parse("mongodb://host:1234/defaultauthdb");
  connectionString.parse("mongodb://host:1234/defaultauthdb?authSource=admin");
  connectionString.parse("mongodb://host:1234/defaultauthdb?authSource=admin&connectTimeoutMS=300000");
  connectionString.parse("mongodb://host:1234/?authSource=admin");
  connectionString.parse("mongodb://host:1234/?authSource=admin&connectTimeoutMS=300000");
  connectionString.parse("mongodb://username:password@host:1234");
  connectionString.parse("mongodb://username:password@host:1234/");
  connectionString.parse("mongodb://username:password@host:1234/defaultauthdb");
  connectionString.parse("mongodb://username:password@host:1234/defaultauthdb?authSource=admin");
  connectionString.parse(
    "mongodb://username:password@host:1234/defaultauthdb?authSource=admin&connectTimeoutMS=300000"
  );
  connectionString.parse("mongodb://username:password@host:1234/?authSource=admin");
  connectionString.parse("mongodb://username:password@host:1234/?authSource=admin&connectTimeoutMS=300000");
});

test("template literal parsing - failure - complex cases", () => {
  expect(() => url.parse("http://example.com")).toThrow();
  expect(() => url.parse("https://.com")).toThrow();
  expect(() => url.parse("https://examplecom")).toThrow();
  expect(() => url.parse("https://example.org")).toThrow();
  expect(() => url.parse("https://example.net.il")).toThrow();

  expect(() => measurement.parse("1.1.1")).toThrow();
  expect(() => measurement.parse("Infinity")).toThrow();
  expect(() => measurement.parse("-Infinity")).toThrow();
  expect(() => measurement.parse("NaN")).toThrow();
  expect(() => measurement.parse("1%")).toThrow();
  expect(() => decimalEnum.parse("1x2")).toThrow();
  expect(() => exponentEnum.parse("1e21")).toThrow();

  expect(() => connectionString.parse("mongod://host:1234")).toThrow();
  expect(() => connectionString.parse("mongodb://:1234")).toThrow();
  expect(() => connectionString.parse("mongodb://host1234")).toThrow();
  expect(() => connectionString.parse("mongodb://host:d234")).toThrow();
  expect(() => connectionString.parse("mongodb://host:12.34")).toThrow();
  // Note: template literal regex currently allows negative numbers despite .positive() constraint
  // This is a known limitation where template literals use regex patterns directly
  // expect(() => connectionString.parse("mongodb://host:-1234")).toThrow();
  // expect(() => connectionString.parse("mongodb://host:-12.34")).toThrow();
  expect(() => connectionString.parse("mongodb://host:")).toThrow();
  expect(() => connectionString.parse("mongodb://:password@host:1234")).toThrow();
  expect(() => connectionString.parse("mongodb://usernamepassword@host:1234")).toThrow();
  expect(() => connectionString.parse("mongodb://username:@host:1234")).toThrow();
  expect(() => connectionString.parse("mongodb://@host:1234")).toThrow();
  expect(() => connectionString.parse("mongodb://host:1234/defaultauthdb?authSourceadmin")).toThrow();
  expect(() => connectionString.parse("mongodb://host:1234/?authSourceadmin")).toThrow();
  expect(() => connectionString.parse("mongodb://host:1234/defaultauthdb?&authSource=admin")).toThrow();
  expect(() => connectionString.parse("mongodb://host:1234/?&authSource=admin")).toThrow();
});

test("template literal parsing - failure - issue format", () => {
  expect(anotherNull.safeParse("1null")).toMatchInlineSnapshot(`
    {
      "error": [ZodError: [
      {
        "code": "invalid_format",
        "format": "template_literal",
        "pattern": "^null$",
        "path": [],
        "message": "Invalid input"
      }
    ]],
      "success": false,
    }
  `);
  expect(cuidZZZ.safeParse("1cjld2cyuq0000t3rmniod1foyZZZ")).toMatchInlineSnapshot(`
    {
      "error": [ZodError: [
      {
        "code": "invalid_format",
        "format": "template_literal",
        "pattern": "^[cC][0-9a-z]{6,}ZZZ$",
        "path": [],
        "message": "Invalid input"
      }
    ]],
      "success": false,
    }
  `);
  expect(stringMin5Max10.safeParse("1234")).toMatchInlineSnapshot(`
    {
      "error": [ZodError: [
      {
        "code": "invalid_format",
        "format": "template_literal",
        "pattern": "^[\\\\s\\\\S]{5,10}$",
        "path": [],
        "message": "Invalid input"
      }
    ]],
      "success": false,
    }
  `);
  expect(connectionString.safeParse("mongodb://host:1234/defaultauthdb?authSourceadmin")).toMatchInlineSnapshot(`
    {
      "error": [ZodError: [
      {
        "code": "invalid_format",
        "format": "template_literal",
        "pattern": "^mongodb:\\\\/\\\\/(\\\\w+:\\\\w+@)?\\\\w+:-?\\\\d+(\\\\/(\\\\w+)?(\\\\?(\\\\w+=\\\\w+(&\\\\w+=\\\\w+)*)?)?)?$",
        "path": [],
        "message": "Invalid input"
      }
    ]],
      "success": false,
    }
  `);

  expect(stringStartsWithMax5.safeParse("1hell")).toMatchInlineSnapshot(`
    {
      "error": [ZodError: [
      {
        "code": "invalid_format",
        "format": "template_literal",
        "pattern": "^hello.*$",
        "path": [],
        "message": "Invalid input"
      }
    ]],
      "success": false,
    }
  `);
});

test("part patterns fold checks through wrappers and unions", () => {
  // a constrained string keeps its bounds under a wrapper and inside a union
  const wrapped = z.templateLiteral(["a-", z.string().min(2).max(3).optional()]);
  expect(wrapped.safeParse("a-").success).toBe(true);
  expect(wrapped.safeParse("a-xy").success).toBe(true);
  expect(wrapped.safeParse("a-x").success).toBe(false);
  expect(wrapped.safeParse("a-wxyz").success).toBe(false);

  const union = z.templateLiteral(["", z.union([z.string().regex(/^[a-c]+$/), z.number().int()])]);
  expect(union.safeParse("abc").success).toBe(true);
  expect(union.safeParse("12").success).toBe(true);
  expect(union.safeParse("xyz").success).toBe(false);
  expect(union.safeParse("1.5").success).toBe(false);

  // an empty length range matches nothing rather than building an invalid quantifier
  const empty = z.templateLiteral(["", z.string().min(8).length(5)]);
  expect(empty.safeParse("abcde").success).toBe(false);

  // lazy resolves its inner schema on the internals, not the def
  const lazy = z.templateLiteral(["", z.lazy(() => z.string().min(2)).optional()]);
  expect(lazy.safeParse("x").success).toBe(false);
  expect(lazy.safeParse("xy").success).toBe(true);
});

test("an embedded email does not constrain the other parts", () => {
  const schema = z.templateLiteral([z.email(), "|", z.string()]);
  expect(schema.safeParse("a@b.cc|a..b").success).toBe(true);
  expect(schema.safeParse("a@b.cc|xy").success).toBe(true);
  expect(schema.safeParse("a..b@b.cc|xy").success).toBe(false);
  expect(schema.safeParse(".a@b.cc|xy").success).toBe(false);
});

test("catch-all parts separated by literals match exactly what the public pattern matches", () => {
  const templates = [
    z.templateLiteral([z.string(), ".", z.string(), ".com"]),
    z.templateLiteral([z.string(), "@", z.string(), ".", z.string()]),
    z.templateLiteral([z.string(), "-", z.string(), "-", z.string(), "!"]),
    z.templateLiteral([z.string().min(1), "ab", z.string().min(2), "a", z.string()]),
    z.templateLiteral(["a", z.string(), "", z.string(), "a.", z.string().max(2), z.string(), "@", z.number()]),
    z.templateLiteral([z.string(), "\\", z.string(), ".", z.string()]),
    z.templateLiteral([z.string().regex(/a\$/), z.string(), ".", z.string()]),
    z.templateLiteral([z.templateLiteral([z.string(), "."]), z.string(), "-", z.string()]),
  ];
  // the public pattern, and so the JSON Schema `pattern`, is unchanged
  expect(templates[0]!._zod.pattern.source).toBe("^[\\s\\S]{0,}\\.[\\s\\S]{0,}\\.com$");
  expect(templates.slice(0, 6).every((t) => t._zod.matcher !== t._zod.pattern)).toBe(true);

  const tokens = ["a", ".", "-", "@", "!", ".com", "ab", "\\"];
  let inputs = [""];
  for (let frontier = [""], i = 0; i < 5; i++) {
    frontier = frontier.flatMap((s) => tokens.map((t) => s + t));
    inputs = inputs.concat(frontier);
  }
  for (const t of templates) {
    const mismatches = inputs.filter((s) => t.safeParse(s).success !== t._zod.pattern.test(s));
    expect(mismatches).toEqual([]);
  }
  // a later split of the first catch-all still matches
  expect(templates[0]!.safeParse("a.b.c.com").success).toBe(true);
  expect(templates[0]!.safeParse("a.com.com").success).toBe(true);
  expect(templates[0]!.safeParse("a.com").success).toBe(false);
});

test("catch-all parts separated by literals reject a backtracking payload in linear time", () => {
  // main backtracked polynomially here: ~4s for the two-part payloads and ~6s for the three-part one
  const union25 = z.templateLiteral([
    ...Array.from({ length: 25 }, () => z.union([z.literal("a"), z.literal("aa")])),
    "!",
  ]);
  const cases: [z.ZodType, string][] = [
    [z.templateLiteral([z.string(), ".", z.string(), ".com"]), ".".repeat(50_000)],
    [z.templateLiteral([z.string(), "@", z.string(), ".", z.string().min(1)]), "@".repeat(50_000)],
    [z.templateLiteral([z.string(), "-", z.string(), "-", z.string(), "!"]), "-".repeat(2_000)],
    [z.templateLiteral([z.number(), z.number(), z.number(), "Z"]), "1".repeat(2_000)],
    [z.templateLiteral([z.string().regex(/(?:a+)+/), "!"]), "a".repeat(500)],
    [z.templateLiteral([z.string().regex(/((a|aa))+/), "!"]), "a".repeat(60)],
    [union25, "a".repeat(35)],
  ];
  for (const [schema, payload] of cases) {
    for (const target of [schema, z.compile(schema, { strict: true })]) {
      // warm up, then best of three
      expect(target.safeParse(payload).success).toBe(false);
      let best = Number.POSITIVE_INFINITY;
      for (let i = 0; i < 3; i++) {
        const start = performance.now();
        target.safeParse(payload);
        best = Math.min(best, performance.now() - start);
      }
      // the linear match takes well under a millisecond, leaving orders of magnitude of headroom for contention
      expect(best).toBeLessThan(100);
    }
  }

  // simple patterns stay on native RegExp; risky patterns route to the linear NFA
  const simple = z.templateLiteral(["prefix_", z.string().regex(/^[0-9]+$/)]);
  expect(simple._zod.matcher).toBe(simple._zod.pattern);
  expect(simple.parse("prefix_42")).toBe("prefix_42");
  const enumTpl = z.templateLiteral(["role_", z.enum(["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"])]);
  expect(enumTpl._zod.matcher).toBe(enumTpl._zod.pattern);
  expect(enumTpl.parse("role_j")).toBe("role_j");
  const num2 = z.templateLiteral([z.number(), z.number(), "Z"]);
  expect(num2._zod.matcher).not.toBe(num2._zod.pattern);
  const nested = z.templateLiteral([z.string().regex(/(?:a+)+/), "!"]);
  expect(nested._zod.matcher).not.toBe(nested._zod.pattern);
  const nestedAlt = z.templateLiteral([z.string().regex(/((a|aa))+/), "!"]);
  expect(nestedAlt._zod.matcher).not.toBe(nestedAlt._zod.pattern);
  expect(union25._zod.matcher).not.toBe(union25._zod.pattern);
}, 120_000);

test("growing the shared NFA frame preserves repeat generation counters", () => {
  // each step forces a frame growth below 4096 states so stale pushedGen/currZeroGen would collide if gen reset to 0
  const t1 = "x".repeat(300);
  const t2 = "x".repeat(550);
  const t3 = "x".repeat(1150);
  const t4 = "x".repeat(2400);
  const g1 = z.templateLiteral([z.string().regex(/a{2,4}/), z.string().regex(/b{2,4}/), t1]);
  const g2 = z.templateLiteral([z.string().regex(/a{2,4}/), z.string().regex(/b{2,4}/), t2]);
  const g3 = z.templateLiteral([z.string(), z.string().regex(/a{2,4}/), z.string().regex(/b{2,4}/), t3]);
  const g4 = z.templateLiteral([z.string().regex(/a{2,4}/), z.string().regex(/b{2,4}/), t4]);

  expect(g1.safeParse("").success).toBe(false);
  expect(g2.safeParse(`aabb${t2}`).success).toBe(true);
  expect(g3.safeParse("x").success).toBe(false);
  expect(g4.safeParse(`aaaaabb${t4}`).success).toBe(false);
  expect(g4.safeParse(`aabb${t4}`).success).toBe(true);
});

test("linear NFA defends multi-enum, named capture, large bounded quantifiers, and lookahead formats", () => {
  const e20 = z.enum(Array.from({ length: 20 }, (_, i) => "a".repeat(i + 1)));
  const multiEnum = z.templateLiteral([e20, e20, e20, e20, e20, e20, e20, "!"]);
  const namedCap = z.templateLiteral([z.string().regex(/(?<g>a+)+/), "!"]);
  const min4097 = z.templateLiteral([z.string().min(4097), z.number(), z.number(), z.number(), "!"]);
  const tripleBound = z.templateLiteral([
    z.string().min(1000).max(2000),
    z.string().min(1000).max(2000),
    z.string().min(1000).max(2000),
    "!",
  ]);
  const tripleMax = z.templateLiteral([z.string().max(4097), z.string().max(4097), z.string().max(4097), "!"]);
  const strMax1900 = z.templateLiteral([z.string(), z.string().max(1900), "!"]);
  const largeClamp = z.templateLiteral([z.string().min(4097).max(4098), z.string().min(4097).max(4098), "!"]);
  const ibanNum = z.templateLiteral([z.iban(), z.number(), z.number(), z.number(), "!"]);
  const durNum = z.templateLiteral([z.iso.duration(), z.number(), z.number(), z.number(), "!"]);
  const emojiNum = z.templateLiteral([z.emoji(), z.number(), z.number(), z.number(), "!"]);
  const unanchoredDur = z.templateLiteral([z.string(), z.iso.duration(), "!"]);

  const redosCases: [z.ZodTemplateLiteral<string>, string][] = [
    [multiEnum, `${"a".repeat(60)}?`],
    [namedCap, `${"a".repeat(24)}?`],
    [min4097, `${"1".repeat(4800)}?`],
    [tripleBound, `${"a".repeat(3700)}?`],
    [tripleMax, `${"a".repeat(700)}?`],
    [strMax1900, `${"a".repeat(20_000)}?`],
    [largeClamp, `${"a".repeat(8196)}?`],
    [ibanNum, `DE44${"1".repeat(800)}?`],
    [durNum, `P1Y${"1".repeat(800)}?`],
    [emojiNum, `p${"1".repeat(800)}?`],
    [unanchoredDur, `${"P".repeat(2000)}?`],
  ];

  for (const [schema, payload] of redosCases) {
    expect(schema._zod.matcher).not.toBe(schema._zod.pattern);
    for (const target of [schema, z.compile(schema, { strict: true })]) {
      expect(target.safeParse(payload).success).toBe(false);
      let best = Number.POSITIVE_INFINITY;
      for (let i = 0; i < 3; i++) {
        const start = performance.now();
        target.safeParse(payload);
        best = Math.min(best, performance.now() - start);
      }
      expect(best).toBeLessThan(50);
    }
  }

  // accept and reject parity against pattern.test()
  const parityCases: [z.ZodTemplateLiteral<string>, string[], string[]][] = [
    [multiEnum, ["aaaaaaa!", `${"a".repeat(140)}!`], ["aaaaaa!", `${"a".repeat(141)}!`]],
    [namedCap, ["a!", "aaaa!"], ["!", "ab!"]],
    [min4097, [`${"x".repeat(4097)}123!`, `${"1".repeat(4100)}!`], [`${"1".repeat(4099)}!`, `${"x".repeat(4096)}123!`]],
    [tripleBound, [`${"a".repeat(3000)}!`, `${"a".repeat(6000)}!`], [`${"a".repeat(2999)}!`, `${"a".repeat(6001)}!`]],
    [tripleMax, ["!", `${"a".repeat(12291)}!`], [`${"a".repeat(12292)}!`]],
    [strMax1900, ["!", `${"a".repeat(5000)}!`], ["", `${"a".repeat(5000)}`]],
    [largeClamp, [`${"a".repeat(8194)}!`, `${"a".repeat(8196)}!`], [`${"a".repeat(8193)}!`, `${"a".repeat(8197)}!`]],
    [ibanNum, ["DE4412345678901123!", "GB82WEST12345698765432-1.502!"], ["DE0012345678901123!", "DE9912345678901123!"]],
    [durNum, ["P1Y123!", "PT1H0-2.53!", "P2W123!", "P123!"], ["P1Y1W123!", "Px123!", "PTx123!", "1Y123!"]],
    [unanchoredDur, ["xxP1Y!", "PPPT2S!"], ["xxP1Y1W!", "PP!"]],
  ];
  for (const [schema, accepts, rejects] of parityCases) {
    const compiled = z.compile(schema, { strict: true });
    for (const s of accepts) {
      if (s.length <= 35) expect(schema._zod.pattern.test(s)).toBe(true);
      expect(schema.safeParse(s).success).toBe(true);
      expect(compiled.safeParse(s).success).toBe(true);
    }
    for (const s of rejects) {
      if (s.length <= 25) expect(schema._zod.pattern.test(s)).toBe(false);
      expect(schema.safeParse(s).success).toBe(false);
      expect(compiled.safeParse(s).success).toBe(false);
    }
  }

  // lookbehind runs in linear NFA without misparsing as a named capture
  const lookbehind = z.templateLiteral([z.string().regex(/a(?<=a)b+/), z.string().regex(/b+/)]);
  expect(lookbehind.safeParse("abb").success).toBe(true);
  expect(lookbehind.safeParse("ab").success).toBe(false);
  expect(lookbehind.safeParse("xbb").success).toBe(false);
}, 120_000);

test("linear NFA stays O(N) on disjoint repeat intervals, large enums/literals, and regular RegExp escapes", () => {
  const words500 = Array.from({ length: 500 }, (_, i) => `item_${String(i).padStart(4, "0")}`) as [string, ...string[]];
  const disjointRep = z.templateLiteral([z.string().regex(/^(?:ab)*$/), z.string().min(10000).max(20000), "x"]);
  const lookaheadDisjoint = z.templateLiteral([z.string().regex(/^(?:a|b)*(?=(?:ab)*.{2000,5000}x).*$/)]);
  const bigEnumNum = z.templateLiteral([z.enum(words500), "-", z.number(), z.number(), z.number()]);
  const longLitNum = z.templateLiteral(["x".repeat(4100), z.number(), z.number(), z.number()]);
  const largeNonAtom = z.templateLiteral([z.string().regex(/^(?:a|aa){1,5000}$/)]);
  const largePrefixNested = z.templateLiteral([z.string().regex(/^(?:ab){2050}(a+)+$/)]);
  const quantLa = z.templateLiteral([z.string().regex(/^(?=a)?(a+)+$/)]);
  const ctrlEsc = z.templateLiteral([z.string().regex(/^\cA?(a+)+$/)]);
  const modGrp = z.templateLiteral([z.string().regex(/^(?i:x)?(a+)+$/)]);
  const annexRange = z.templateLiteral([z.string().regex(/^[\d-a]?(a+)+$/)]);

  const redosCases: [z.ZodTemplateLiteral<string>, string][] = [
    [disjointRep, `${"ab".repeat(10_000)}y`],
    [lookaheadDisjoint, `${"ab".repeat(5_000)}y`],
    [bigEnumNum, `item_0000-${"1".repeat(1500)}a`],
    [longLitNum, `${"x".repeat(4100)}${"1".repeat(1000)}a`],
    [largeNonAtom, `${"a".repeat(39)}b`],
    [largePrefixNested, `${"ab".repeat(2050)}${"a".repeat(25)}b`],
    [quantLa, `${"a".repeat(25)}b`],
    [ctrlEsc, `${"a".repeat(25)}b`],
    [modGrp, `${"a".repeat(25)}b`],
    [annexRange, `${"a".repeat(25)}b`],
  ];

  for (const [schema, payload] of redosCases) {
    for (const target of [schema, z.compile(schema, { strict: true })]) {
      expect(target.safeParse(payload).success).toBe(false);
      let best = Number.POSITIVE_INFINITY;
      for (let i = 0; i < 3; i++) {
        const start = performance.now();
        target.safeParse(payload);
        best = Math.min(best, performance.now() - start);
      }
      expect(best).toBeLessThan(50);
    }
  }

  // semantic parity for repeat-queue, trie factoring, and newly supported RegExp constructs
  const smallDisjoint = z.templateLiteral([z.string().regex(/^(?:ab)*$/), z.string().min(4).max(6), "x"]);
  const quantLaPos = z.templateLiteral([z.string().regex(/^(?=a)+a+$/), "!"]);
  const quantLaNeg = z.templateLiteral([z.string().regex(/^(?!a)?[ab]+$/), "!"]);
  const quantLaNegReq = z.templateLiteral([z.string().regex(/^(?!a)+[ab]+$/), "!"]);
  const ctrlVariants = z.templateLiteral([z.string().regex(/^(?:\cA|\c0|[\c0]|[\c_]|[\c!]|\c)(?:a+)+$/)]);
  const annexVariants = z.templateLiteral([z.string().regex(/^(?:[\d-a-z]|[a-\d-z])(?:a+)+$/)]);
  const modVariants = z.templateLiteral([
    z.string().regex(/^(?:(?i:a(?-i:b))|(?i:[^a])|(?i:é)|(?s:.)|x\n(?m:^a$)\ny)(?:a+)+$/),
  ]);
  const trieMixed = z.templateLiteral([z.string().regex(/^(?:foo|foobar|foo|\d+|)(?:a+)+$/)]);

  const parityCases: [z.ZodTemplateLiteral<string>, string[]][] = [
    [smallDisjoint, ["", "abcdx", "ababax", "abababx", "ababababx", "abababababx", "ab1234x", "ab123x", "ab1234567x"]],
    [quantLa, ["a", "aaaa", "b", "ab"]],
    [quantLaPos, ["a!", "aaa!", "b!", "!"]],
    [quantLaNeg, ["a!", "b!", "ab!", "!"]],
    [quantLaNegReq, ["a!", "b!", "ba!", "!"]],
    [ctrlVariants, ["\x01a", "\\c0a", "\x10a", "\x1fa", "\\a", "ca", "!a", "\\ca", "0a", "xa"]],
    [annexVariants, ["5a", "-a", "aa", "za", "ma", "ba"]],
    [modVariants, ["Aba", "ABa", "aba", "ba", "aa", "Aa", "Éa", "éa", "\na", "x\na\nya", "x\nba\nya"]],
    [trieMixed, ["fooa", "foobara", "123a", "a", "foa", ""]],
  ];
  for (const [schema, inputs] of parityCases) {
    const compiled = z.compile(schema, { strict: true });
    for (const s of inputs) {
      const expected = schema._zod.pattern.test(s);
      expect(schema.safeParse(s).success, `${schema._zod.pattern.source} on ${JSON.stringify(s)}`).toBe(expected);
      expect(compiled.safeParse(s).success, `compiled ${schema._zod.pattern.source} on ${JSON.stringify(s)}`).toBe(
        expected
      );
    }
  }
  expect(bigEnumNum.safeParse("item_0499-123").success).toBe(true);
  expect(bigEnumNum.safeParse("item_0500-123").success).toBe(false);
  expect(longLitNum.safeParse(`${"x".repeat(4100)}123`).success).toBe(true);
  expect(largeNonAtom.safeParse("a".repeat(500)).success).toBe(true);
  expect(largeNonAtom.safeParse("").success).toBe(false);
  const smallNonAtom = z.templateLiteral([z.string().regex(/^(?:a|aa){2,5}$/)]);
  expect(smallNonAtom.safeParse("a").success).toBe(false);
  expect(smallNonAtom.safeParse("aa").success).toBe(true);
  expect(smallNonAtom.safeParse("a".repeat(10)).success).toBe(true);
  expect(smallNonAtom.safeParse("a".repeat(11)).success).toBe(false);
  expect(largePrefixNested.safeParse(`${"ab".repeat(2050)}aaa`).success).toBe(true);
}, 120_000);

test("linear NFA handles Annex B escapes, lookbehind, deep parens, large enums, and bounded repeats", () => {
  const words2000 = Array.from({ length: 2000 }, (_, i) => `k${i}_${"x".repeat(35)}`) as [string, ...string[]];
  const deepParens = z.templateLiteral([z.string().regex(new RegExp(`^${"(".repeat(130)}(a+)+b${")".repeat(130)}$`))]);
  const pureLargeEnum = z.templateLiteral([z.enum(words2000), z.number(), z.number(), z.number(), z.number()]);
  const largeRepeat = z.templateLiteral([z.string().regex(/^(a+)+b(?:ab){0,35000}$/)]);
  const largeNullableRepeat = z.templateLiteral([z.string().regex(/^(a+)+b(?:a?){0,35000}$/)]);
  const lookbehindBatch = z.templateLiteral([z.string().regex(/^(?:a|aa)+(?<=a{10})b$/)]);
  const rx = (p: string) => new RegExp(p);
  const redosCases: [z.ZodTemplateLiteral<string>, string][] = [
    [z.templateLiteral([z.string().regex(rx("^(a+)+b\\xG$"))]), `${"a".repeat(26)}!`],
    [z.templateLiteral([z.string().regex(rx("^(a+)+b\\uG$"))]), `${"a".repeat(26)}!`],
    [z.templateLiteral([z.string().regex(rx("^(a+)+b\\k$"))]), `${"a".repeat(26)}!`],
    [z.templateLiteral([z.string().regex(rx("^(a+)+b\\01$"))]), `${"a".repeat(26)}!`],
    [z.templateLiteral([z.string().regex(rx("^(?:a+)+b\\1$"))]), `${"a".repeat(26)}!`],
    [z.templateLiteral([z.string().regex(rx("^(a+)+b\\2$"))]), `${"a".repeat(26)}!`],
    [z.templateLiteral([z.string().regex(rx("^(a+)+[\\x\\u\\1\\8\\9]$"))]), `${"a".repeat(26)}!`],
    [z.templateLiteral([z.string().regex(/^(?<=^)(a+)+b$/)]), `${"a".repeat(26)}!`],
    [z.templateLiteral([z.string().regex(/^(?<!foo)(a+)+b$/)]), `${"a".repeat(26)}!`],
    [lookbehindBatch, `${"a".repeat(200)}!`],
    [deepParens, `${"a".repeat(26)}!`],
    [pureLargeEnum, `${words2000[0]}${"1".repeat(1000)}!`],
    [largeRepeat, `${"a".repeat(26)}!`],
    [largeNullableRepeat, `${"a".repeat(26)}!`],
    [z.templateLiteral([z.string().regex(/^(?:a|aa){1,40000}b$/)]), `${"a".repeat(32)}!`],
    [z.templateLiteral([z.string().regex(/^(a+)+b(?:a|\b){50000}$/)]), `${"a".repeat(26)}!`],
  ];
  for (const [schema, payload] of redosCases) {
    for (const target of [schema, z.compile(schema, { strict: true })]) {
      expect(target.safeParse(payload).success).toBe(false);
      let best = Number.POSITIVE_INFINITY;
      for (let i = 0; i < 3; i++) {
        const start = performance.now();
        target.safeParse(payload);
        best = Math.min(best, performance.now() - start);
      }
      expect(best).toBeLessThan(50);
    }
  }

  // semantic parity across Annex B escapes, lookbehind, chained NFA_STR, bounded repeats, and real backreferences
  const annexParity = z.templateLiteral([
    z.string().regex(rx("^(?:\\xG|\\uG|\\k|\\01|\\077|\\8|\\9|[\\x\\u\\k\\1\\8\\9])(?:a+)+$")),
  ]);
  const nonBackref = z.templateLiteral([z.string().regex(rx("^(a+)(?:\\2|\\10)(?:b+)+$"))]);
  const realBackref = z.templateLiteral([z.string().regex(/^(a+)\1$/)]);
  const lbVariants = z.templateLiteral([
    z.string().regex(/^(?:foo(?<=foo)bar|foo(?<!baz)bar|ababab(?<=ababab)x|a(?<=a(?<=a))a)(?:a+)+$/),
  ]);
  const longChain = z.templateLiteral(["a".repeat(150), z.string().regex(/^(?:b|bb)+c$/)]);
  const nullableBoundary = z.templateLiteral([z.string().regex(/^(a+)+!(?:a|\b){50000}$/)]);
  const parityCases: [z.ZodTemplateLiteral<string>, string[]][] = [
    [annexParity, ["xGa", "uGa", "ka", "\x01a", "?a", "8a", "9a", "xa", "ua", "za"]],
    [nonBackref, ["a\x02b", "a\x08b", "aab", "a\x010b"]],
    [realBackref, ["aa", "aaaa", "a\x01", "aaa"]],
    [lbVariants, ["foobara", "abababxa", "aaa", "bazbara", "aba"]],
    [lookbehindBatch, ["a".repeat(9) + "b", "a".repeat(10) + "b", "a".repeat(12) + "b", "a".repeat(12)]],
    [deepParens, ["ab", "aaab", "a", "b"]],
    [largeRepeat, ["ab", `ab${"ab".repeat(50)}`, `ab${"ab".repeat(50)}a`]],
    [largeNullableRepeat, ["ab", `ab${"a".repeat(90)}`, "ab!"]],
    [longChain, [`${"a".repeat(150)}bbc`, `${"a".repeat(149)}bbc`, `${"a".repeat(150)}bb!`]],
  ];
  for (const [schema, inputs] of parityCases) {
    const compiled = z.compile(schema, { strict: true });
    for (const s of inputs) {
      const expected = schema._zod.pattern.test(s);
      expect(schema.safeParse(s).success, `${schema._zod.pattern.source} on ${JSON.stringify(s)}`).toBe(expected);
      expect(compiled.safeParse(s).success, `compiled ${schema._zod.pattern.source} on ${JSON.stringify(s)}`).toBe(
        expected
      );
    }
  }
  const compiledLbBatch = z.compile(lookbehindBatch, { strict: true });
  expect(lookbehindBatch.safeParse(`${"a".repeat(200)}b`).success).toBe(true);
  expect(compiledLbBatch.safeParse(`${"a".repeat(200)}b`).success).toBe(true);
  const compiledNullB = z.compile(nullableBoundary, { strict: true });
  expect(nullableBoundary.safeParse("a!").success).toBe(false);
  expect(compiledNullB.safeParse("a!").success).toBe(false);
  expect(nullableBoundary.safeParse("a!a").success).toBe(true);
  expect(compiledNullB.safeParse("a!a").success).toBe(true);
  expect(pureLargeEnum.safeParse(`${words2000[1999]}1234`).success).toBe(true);
  expect(pureLargeEnum.safeParse(`missing1234`).success).toBe(false);

  // shared NFA frame strRing isolation across early matches, depth-0 schemas, and lookaheads
  const d0Clean = z.templateLiteral([z.string().regex(/(a+)+b/)]);
  const d0Victim = z.templateLiteral([z.string().regex(/(?:zzzzzzzzzzzzzzzzzzzzzzzzz)Q(?:y|yy)*/)]);
  for (const poison of [
    z.templateLiteral([z.string().regex(/(?:[z]+z+|(?:[x-y][x-y])|zzzzzzzzzzzzzzzzzzzz.)/)]),
    z.templateLiteral([z.string().regex(/(?:[z]+z+|(?:[x-y][x-y][x-y])|zzzzzzzzzzzzzzzzzzzz.)/)]),
  ]) {
    poison.safeParse("z".repeat(20));
    d0Clean.safeParse("a");
    expect(d0Victim.safeParse("z".repeat(26)).success).toBe(false);
  }
  for (const selfP of [
    z.templateLiteral([z.string().regex(/(?=(?:z|zzzzzzzzzz))(?=(?:z|zz)+)(?=(?:zzzzzzzzzzzzzzzzzzzz)..Q)z+z+/)]),
    z.templateLiteral([z.string().regex(/(?=(?:z|zzzzzzzzzz))(?=(?:z|zz)+)(?=(?:zzzzzzzzzzzzzzzzzzzz)Q)z+z+/)]),
  ]) {
    expect(selfP.safeParse("z".repeat(25)).success).toBe(false);
  }
  z.templateLiteral([z.string().regex(/(?=(?:z|zzzzzzzzzz|zzzzzzzzzz.))z+z+/)]).safeParse("z".repeat(15));
  z.templateLiteral([z.string().regex(/(?=(?:a|b)+)z+z+/)]).safeParse("z".repeat(5));
  z.templateLiteral([z.string().regex(/(?=(?:zzzzzzzzzzzzzzzzzzzz)Q)z+z+/)]).safeParse("z".repeat(25));
  const afterNeg = z.templateLiteral([z.string().regex(new RegExp(`c+(?=${"ab".repeat(35)})(?:a|b)+`))]);
  for (let i = 0; i < 4; i++) expect(afterNeg.safeParse(`cc${"ab".repeat(35)}`).success).toBe(true);

  // deeply nested groups/lookarounds avoid call-stack overflow, and nested/padded repeats stay linear
  const deepSeq = z.templateLiteral([z.string().regex(new RegExp(`${"(?:a".repeat(4000)}(a+)+b${")".repeat(4000)}`))]);
  const deepLa = z.templateLiteral([z.string().regex(new RegExp(`${"(?=".repeat(2000)}a${")".repeat(2000)}(a+)+b`))]);
  const nestedNull = z.templateLiteral([z.string().regex(/^(?:(?:(?:a|aa){0,30}){0,30}){0,30}b$/)]);
  const paddedAb = z.templateLiteral([z.string().regex(/^(a+)+b(?:ab){0,40000}$/)]);
  const paddedAlt = z.templateLiteral([z.string().regex(/^(?:a|aa){1,40000}b$/)]);
  for (const [schema, payload] of [
    [deepSeq, `${"a".repeat(20)}!`],
    [deepLa, `${"a".repeat(26)}!`],
    [nestedNull, `${"a".repeat(26)}!`],
    [paddedAb, `${"a".repeat(28)}!${"x".repeat(40_000)}`],
    [paddedAlt, `${"a".repeat(36)}!${"x".repeat(20_000)}`],
  ] as [z.ZodTemplateLiteral<string>, string][]) {
    for (const target of [schema, z.compile(schema, { strict: true })]) {
      expect(target.safeParse(payload).success).toBe(false);
      const t0 = performance.now();
      target.safeParse(payload);
      expect(performance.now() - t0).toBeLessThan(50);
    }
  }
  expect(deepSeq.safeParse(`${"a".repeat(4005)}b`).success).toBe(true);
  expect(nestedNull.safeParse(`${"a".repeat(200)}b`).success).toBe(true);

  // bitset group-repeat parity across 32-bit boundaries, gaps, nullable bodies, and lookarounds
  const crossWord = z.templateLiteral([z.string().regex(/^(?:ab|abc){30,35}d$/)]);
  expect(crossWord.safeParse(`${"ab".repeat(29)}d`).success).toBe(false);
  expect(crossWord.safeParse(`${"ab".repeat(30)}d`).success).toBe(true);
  expect(crossWord.safeParse(`${"ab".repeat(35)}d`).success).toBe(true);
  expect(crossWord.safeParse(`${"ab".repeat(36)}d`).success).toBe(false);
  const satLo = z.templateLiteral([z.string().regex(/^(?:ab|aba){40,}c$/)]);
  expect(satLo.safeParse(`${"ab".repeat(39)}c`).success).toBe(false);
  expect(satLo.safeParse(`${"ab".repeat(60)}c`).success).toBe(true);
  const gapped = z.templateLiteral([z.string().regex(/^(?:(?:ab){2,5}){0,3}$/)]);
  expect(gapped.safeParse("").success).toBe(true);
  expect(gapped.safeParse("ab").success).toBe(false);
  expect(gapped.safeParse("abab").success).toBe(true);
  const grpInLa = z.templateLiteral([z.string().regex(/^(?:a|aa)+(?=(?:ab){20,25}c).*$/)]);
  expect(grpInLa.safeParse(`${"a".repeat(120)}${"ab".repeat(22)}c`).success).toBe(true);
  expect(grpInLa.safeParse(`${"a".repeat(120)}${"ab".repeat(19)}c`).success).toBe(false);
  // depth-boundary lookahead table switch with multi-char leaf does not throw in reverseNfaNode
  const depthEdgeLa = z.templateLiteral([
    z.string().regex(new RegExp(`a*(?=${"(?:a*(?:".repeat(64)}cd${")+)".repeat(64)})a+b`)),
  ]);
  expect(depthEdgeLa.safeParse(`${"a".repeat(120)}b`).success).toBe(false);

  // large nested group repeats stay linear via sparse bitset rows, hi>=maxK simplification, and relaxed prefilter
  const nested150 = z.templateLiteral([z.string().regex(/(a+)+b/), z.string().regex(/(?:(?:cd){0,150}e){0,40000}/)]);
  const nested50k = z.templateLiteral([z.string().regex(/(a+)+b/), z.string().regex(/(?:(?:cd){0,50000}e){0,40000}/)]);
  const nested25k = z.templateLiteral([z.string().regex(/(a+)+b/), z.string().regex(/(?:(?:cd){0,25000}e){0,40000}/)]);
  const nested3Lvl = z.templateLiteral([
    z.string().regex(/(a+)+b/),
    z.string().regex(/(?:(?:(?:cd){0,25000}e){0,25000}f){0,40000}/),
  ]);
  for (const [schema, payload] of [
    [nested150, `${"a".repeat(28)}!${"e".repeat(40_000)}`],
    [nested50k, `${"a".repeat(28)}!${"e".repeat(40_000)}`],
    [nested25k, `${"a".repeat(28)}!${"e".repeat(40_000)}`],
    [nested3Lvl, `${"a".repeat(28)}!${"f".repeat(100_000)}`],
  ] as [z.ZodTemplateLiteral<string>, string][]) {
    for (const target of [schema, z.compile(schema, { strict: true })]) {
      expect(target.safeParse(payload).success).toBe(false);
      const t0 = performance.now();
      target.safeParse(payload);
      expect(performance.now() - t0).toBeLessThan(50);
    }
  }
  expect(nested150.safeParse(`${"a".repeat(28)}b${"e".repeat(40_000)}`).success).toBe(true);
  expect(nested150.safeParse(`${"a".repeat(28)}b${"e".repeat(40_001)}`).success).toBe(false);
  expect(nested150.safeParse(`ab${"cd".repeat(150)}e`).success).toBe(true);
  expect(nested150.safeParse(`ab${"cd".repeat(151)}e`).success).toBe(false);
  expect(nested50k.safeParse(`ab${"e".repeat(40_000)}`).success).toBe(true);
  expect(nested50k.safeParse(`ab${"e".repeat(40_001)}`).success).toBe(false);
  expect(nested3Lvl.safeParse(`ab${"f".repeat(40_000)}`).success).toBe(true);
  expect(nested3Lvl.safeParse(`ab${"f".repeat(40_001)}`).success).toBe(false);
  const negLa3Lvl = z.templateLiteral([
    z.string().regex(/(?!ab{2,5})a[ab]+/),
    z.string().regex(/(?:(?:(?:cd){0,25000}e){0,25000}f){0,40000}/),
  ]);
  expect(negLa3Lvl.safeParse("abf").success).toBe(true);
  expect(negLa3Lvl.safeParse("abbbf").success).toBe(false);

  // outer small-ish repeat with huge inner group falls through to unroll outer, and doubly-huge nested repeats + negative lookarounds stay linear via relaxed prefilter + prefix split
  const nested17 = z.templateLiteral([z.string().regex(/(a+)+b/), z.string().regex(/(?:(?:cd){0,33000}e){0,17}/)]);
  const nested33k40k = z.templateLiteral([
    z.string().regex(/(a+)+b/),
    z.string().regex(/(?:(?:cd){0,33000}e){0,40000}/),
  ]);
  const negNested17 = z.templateLiteral([
    z.string().regex(/(a+)+b/),
    z.string().regex(/(?!(?:(?:cd){0,33000}e){0,17})/),
  ]);
  const negNested40k = z.templateLiteral([
    z.string().regex(/(a+)+b/),
    z.string().regex(/(?!(?:(?:cd){0,33000}e){1,40000}).*/),
  ]);
  for (const [schema, payload] of [
    [nested17, `${"a".repeat(27)}b${"cd".repeat(33001)}e`],
    [nested33k40k, `${"a".repeat(27)}b${"cd".repeat(33001)}e`],
    [nested33k40k, `${"a".repeat(27)}!${"cd".repeat(33001)}e`],
    [negNested17, `${"a".repeat(27)}!${"cd".repeat(33001)}e`],
    [negNested40k, `${"a".repeat(27)}!${"cd".repeat(33001)}e`],
    [negNested40k, `${"a".repeat(27)}b${"cd".repeat(33000)}e`],
  ] as [z.ZodTemplateLiteral<string>, string][]) {
    for (const target of [schema, z.compile(schema, { strict: true })]) {
      expect(target.safeParse(payload).success).toBe(false);
      const t0 = performance.now();
      target.safeParse(payload);
      // 150ms keeps >65x headroom below exponential backtracking while tolerating double-scan 66k compile safeParse under load
      expect(performance.now() - t0).toBeLessThan(150);
    }
  }
  expect(nested17.safeParse(`${"a".repeat(27)}b${"cd".repeat(33000)}e`).success).toBe(true);
  expect(nested17.safeParse(`${"a".repeat(27)}b${"e".repeat(17)}`).success).toBe(true);
  expect(nested17.safeParse(`${"a".repeat(27)}b${"e".repeat(18)}`).success).toBe(false);
  expect(nested33k40k.safeParse(`${"a".repeat(27)}b${"cd".repeat(33000)}e`).success).toBe(true);
  expect(negNested40k.safeParse(`${"a".repeat(27)}b${"cd".repeat(33001)}e`).success).toBe(true);
}, 120_000);

test("grouped zero-width assertions, huge single-atom bounds, exact single-atom relax, and deep nesting stay linear", () => {
  const grpBoundary = z.templateLiteral([z.string().regex(/(?:a+)+(?:\b)?/), "!"]);
  const grpLookbehind = z.templateLiteral([z.string().regex(/(?:a+)+(?:(?<=a))+/), "!"]);
  const grpStart = z.templateLiteral([z.string().regex(/(?:^)?(?:a+)+/), "!"]);
  const grpEnd = z.templateLiteral([z.string().regex(/(?:a+)+(?:$)?/), "!"]);
  const grpLazy = z.templateLiteral([z.string().regex(/(?:^)??(?:a+)+(?:(?<=a)){2,3}/), "!"]);
  const hugeAtomNegLa = z.templateLiteral([z.string().regex(/b{0,9007199254740992}(?:a+d?)+(?!x)x/)]);
  const hugeAtomTail = z.templateLiteral(["p", z.string().regex(/b{0,9007199254740992}(?:a+d?)+c{2}/)]);
  const stateCapTail = z.templateLiteral([
    "p",
    z.string().regex(/(?:k(?:(?:(?:(?:z?y?){16}w?){16}v?){16}u?){16})?(?:a+b?)+c{2}/),
  ]);
  let deepSrc = "(?:a+)+";
  for (let i = 0; i < 130; i++) deepSrc = `(?:b?${deepSrc}|z)`;
  const deepAlt = z.templateLiteral([z.string().regex(new RegExp(deepSrc)), "!"]);

  const cases: [z.ZodTemplateLiteral<string>, string][] = [
    [grpBoundary, "a".repeat(26)],
    [grpLookbehind, "a".repeat(26)],
    [grpStart, "a".repeat(26)],
    [grpEnd, "a".repeat(26)],
    [grpLazy, "a".repeat(26)],
    [hugeAtomNegLa, `${"a".repeat(26)}x`],
    [hugeAtomTail, `p${"a".repeat(26)}c`],
    [stateCapTail, `p${"a".repeat(26)}c`],
    [deepAlt, "a".repeat(22)],
  ];
  for (const [schema, payload] of cases) {
    for (const target of [schema, z.compile(schema, { strict: true })]) {
      expect(target.safeParse(payload).success).toBe(false);
      const t0 = performance.now();
      target.safeParse(payload);
      expect(performance.now() - t0).toBeLessThan(50);
    }
  }

  // semantic parity with native RegExp on grouped assertions and huge single-atom bounds
  expect(grpBoundary.safeParse("aa!").success).toBe(true);
  expect(grpLookbehind.safeParse("aa!").success).toBe(true);
  expect(grpLazy.safeParse("aa!").success).toBe(true);
  expect(z.templateLiteral(["x", z.string().regex(/(?:(?<=a))+b/), "y"]).safeParse("xby").success).toBe(false);
  expect(z.templateLiteral(["a", z.string().regex(/(?:(?<=a))+b/), "y"]).safeParse("aby").success).toBe(true);
  expect(z.templateLiteral(["a", z.string().regex(/(?:^)+b/), "y"]).safeParse("aby").success).toBe(false);
  expect(z.templateLiteral([z.string().regex(/(?:^)+a/), "y"]).safeParse("ay").success).toBe(true);
  expect(hugeAtomTail.safeParse("pbbaacc").success).toBe(true);
  expect(hugeAtomTail.safeParse("paac").success).toBe(false);
  expect(stateCapTail.safeParse("paacc").success).toBe(true);
  expect(stateCapTail.safeParse("pkacc").success).toBe(true);
  expect(deepAlt.safeParse("z!").success).toBe(true);
  expect(deepAlt.safeParse("ba!").success).toBe(true);
});

test("backreference parts do not poison unrelated template literal parts into backtracking ReDoS", () => {
  const sExp = z.templateLiteral([z.string().regex(/(a)\1/), z.string().regex(/(?:b+)+/), "!"]);
  const sCub = z.templateLiteral([
    z.string().regex(/(a)\1/),
    z.string().regex(/[a-z]+/),
    z.string().regex(/[a-z]+/),
    z.string().regex(/[a-z]+/),
    "!",
  ]);
  const sNamed = z.templateLiteral([z.string().regex(/(?<g>a)\k<g>/), z.string().regex(/(?:b+)+/), "!"]);
  const sNamedRev = z.templateLiteral([z.string().regex(/(?:b+)+/), z.string().regex(/(?<g>a)\k<g>/), "!"]);
  const sRev = z.templateLiteral([z.string().regex(/(?:b+)+/), z.string().regex(/(a)\1/), "!"]);
  const sDiff = z.templateLiteral([z.string().regex(/([ab])\1/), z.string().regex(/(?:b+)+/), "!"]);

  const hostile: [z.ZodTemplateLiteral<string>, string][] = [
    [sExp, `aa${"b".repeat(25)}?`],
    [sCub, `aa${"b".repeat(800)}?`],
    [sNamed, `aa${"b".repeat(25)}?`],
    [sNamedRev, `${"b".repeat(25)}ax!`],
    [sRev, `${"b".repeat(25)}ab!`],
    [sDiff, `ab${"b".repeat(25)}!`],
  ];
  for (const [schema, payload] of hostile) {
    for (const target of [schema, z.compile(schema, { strict: true })]) {
      const t0 = performance.now();
      expect(target.safeParse(payload).success).toBe(false);
      expect(performance.now() - t0).toBeLessThan(50);
    }
  }

  // semantic parity: valid matches, greedy backreference splits, and negative lookahead with backreference
  expect(sExp.safeParse(`aa${"b".repeat(25)}!`).success).toBe(true);
  expect(sCub.safeParse(`aa${"b".repeat(800)}!`).success).toBe(true);
  expect(sNamed.safeParse(`aa${"b".repeat(25)}!`).success).toBe(true);
  expect(sRev.safeParse(`${"b".repeat(25)}aa!`).success).toBe(true);
  expect(sDiff.safeParse(`aa${"b".repeat(25)}!`).success).toBe(true);
  expect(sDiff.safeParse(`bb${"b".repeat(25)}!`).success).toBe(true);

  const greedySplit = z.templateLiteral([z.string().regex(/(a+)\1/), "aa"]);
  expect(greedySplit.safeParse("aaaa").success).toBe(true);
  expect(greedySplit.safeParse("aaaaaa").success).toBe(true);
  expect(greedySplit.safeParse("aaa").success).toBe(false);

  const negLaBackref = z.templateLiteral([z.string().regex(/(?!(a)\1)../), "!"]);
  expect(negLaBackref.safeParse("ab!").success).toBe(true);
  expect(negLaBackref.safeParse("aa!").success).toBe(false);

  const ref1 = "\\1";
  const crossRef = z.templateLiteral([
    z.string().regex(/(a)/),
    z.string().regex(/b/),
    z.string().regex(new RegExp(ref1)),
  ]);
  expect(crossRef.safeParse("aba").success).toBe(true);
  expect(crossRef.safeParse("abb").success).toBe(false);

  // multi-digit backreferences (\10, \10+) and named reverse backreferences keep exact RegExp semantics
  const s10 = z.templateLiteral([
    z.string().regex(/(a)(b)(c)(d)(e)(f)(g)(h)(i)(j)\10/),
    z.string().regex(/(?:z+)+/),
    "!",
  ]);
  expect(s10.safeParse("abcdefghijjz!").success).toBe(true);
  expect(s10.safeParse("abcdefghija0z!").success).toBe(false);
  const s10q = z.templateLiteral([z.string().regex(/(a)(b)(c)(d)(e)(f)(g)(h)(i)(j)\10+/), z.string().regex(/z+/), "!"]);
  expect(s10q.safeParse("abcdefghijjjz!").success).toBe(true);
  expect(s10q.safeParse("abcdefghija00z!").success).toBe(false);
  expect(sNamedRev.safeParse(`${"b".repeat(25)}aa!`).success).toBe(true);

  // Annex B invalid \c escapes beside backreferences must stay intact and not escape $ in midRe
  const sCtrl1 = z.templateLiteral([
    z.string().regex(/(a)\1/),
    z.string().regex(/\c1/),
    z.string().regex(/(?:b+)+/),
    "!",
  ]);
  expect(sCtrl1.safeParse("aa\\c1b!").success).toBe(true);
  expect(sCtrl1.safeParse("aa\\c2b!").success).toBe(false);
  const sCtrlPlus = z.templateLiteral([
    z.string().regex(/(a)\1/),
    z.string().regex(/\c+/),
    z.string().regex(/(?:b+)+/),
    "!",
  ]);
  expect(sCtrlPlus.safeParse("aa\\cccb!").success).toBe(true);
  expect(sCtrlPlus.safeParse("aa\\b!").success).toBe(false);
});

test("LL(1) fast path, rewritten-AST ReDoS guard, and strRing pendingCount cleanup", () => {
  const ll1Cases: [z.ZodTemplateLiteral<string>, string, string, string][] = [
    [z.templateLiteral(["user_", z.number()]), "user_-42.5", "user_abc", `user_${"1".repeat(50_000)}!`],
    [z.templateLiteral([z.number(), "px"]), "12.5px", "12.5em", `${"1".repeat(50_000)}!`],
    [
      z.templateLiteral(["v", z.int(), ".", z.int()]),
      "v12.34",
      "v12.3.4",
      `v${"1".repeat(25_000)}.${"2".repeat(25_000)}!`,
    ],
    [z.templateLiteral([z.boolean(), "_", z.number()]), "false_0.25", "maybe_1", `true_${"9".repeat(50_000)}!`],
  ];
  for (const [schema, ok, bad, hostile] of ll1Cases) {
    const detached = schema._zod.matcher.test;
    expect(detached(ok)).toBe(true);
    expect(detached(bad)).toBe(false);
    for (const target of [schema, z.compile(schema, { strict: true })]) {
      expect(target.safeParse(ok).success).toBe(true);
      expect(target.safeParse(bad).success).toBe(false);
      const t0 = performance.now();
      expect(target.safeParse(hostile).success).toBe(false);
      expect(performance.now() - t0).toBeLessThan(50);
    }
  }

  // AST-rewritten or non-LL(1) patterns must not bypass NFA onto raw pattern
  const guarded: [z.ZodTemplateLiteral<string>, string, string][] = [
    [z.templateLiteral([z.string().regex(/^(?:a+)+b$/)]), "aaab", `${"a".repeat(32)}!`],
    [z.templateLiteral([z.string().regex(/^(?:a*)*b$/)]), "aaab", `${"a".repeat(32)}!`],
    [z.templateLiteral([z.string().regex(/^(?:a|a)+b$/)]), "aaab", `${"a".repeat(32)}!`],
    [z.templateLiteral([z.string().regex(/^(?:ab|ac)+d$/)]), "abacd", `${"ab".repeat(30)}!`],
    [z.templateLiteral([z.string().regex(/^(?:a+){0}(?:b+)+c$/)]), "bbbc", `${"b".repeat(32)}!`],
    [z.templateLiteral([z.string().regex(/^(?i:a+)+b$/)]), "AaAb", `${"a".repeat(32)}!`],
    [z.templateLiteral([z.string().regex(/^a+b?a+c$/)]), "aaaac", `${"a".repeat(5_000)}!`],
  ];
  for (const [schema, ok, hostile] of guarded) {
    expect(schema.safeParse(ok).success).toBe(true);
    const t0 = performance.now();
    expect(schema.safeParse(hostile).success).toBe(false);
    expect(performance.now() - t0).toBeLessThan(50);
  }

  // early lookahead match leaves a queued NFA_STR pending in strRing; subsequent runs must clear it cleanly
  const earlyPending = z.templateLiteral([z.string().regex(/(?=a|abcdef)/), z.string(), "-", z.string()]);
  const otherLa = z.templateLiteral([z.string().regex(/(?=zzzzzz)/), z.string(), "-", z.string()]);
  expect(earlyPending.safeParse("abcdef-x").success).toBe(true);
  expect(otherLa.safeParse("xxxxxx-x").success).toBe(false);
  expect(otherLa.safeParse("zzzzzz-x").success).toBe(true);
});

test("needsLinearMatcher routes multi-branch enums, large fixed repeats, and lookarounds to NFA", () => {
  const alts = Array.from({ length: 26 }, (_, i) => `a{500}${String.fromCharCode(98 + i)}`).join("|");
  const multiAlt = z.templateLiteral([z.string().regex(new RegExp(`^a*(?:${alts})$`))]);
  expect(multiAlt._zod.matcher).not.toBe(multiAlt._zod.pattern);
  expect(multiAlt.safeParse(`${"a".repeat(502)}b`).success).toBe(true);
  const t0 = performance.now();
  expect(multiAlt.safeParse(`${"a".repeat(20_000)}!`).success).toBe(false);
  expect(performance.now() - t0).toBeLessThan(200);

  const largeFixed = z.templateLiteral([z.string().regex(/^a*(?:a{10000}b|a{10000}c)$/)]);
  expect(largeFixed._zod.matcher).not.toBe(largeFixed._zod.pattern);
  expect(largeFixed.safeParse(`${"a".repeat(10_001)}b`).success).toBe(true);
  const tFixed = performance.now();
  expect(largeFixed.safeParse(`${"a".repeat(30_000)}!`).success).toBe(false);
  expect(performance.now() - tFixed).toBeLessThan(100);

  const lenFixed = z.templateLiteral([z.string(), z.string().length(10_000), "!"]);
  expect(lenFixed._zod.matcher).not.toBe(lenFixed._zod.pattern);
  expect(lenFixed.safeParse(`${"a".repeat(10_000)}!`).success).toBe(true);
  const tLen = performance.now();
  expect(lenFixed.safeParse(`${"a".repeat(30_000)}?`).success).toBe(false);
  expect(performance.now() - tLen).toBeLessThan(100);

  const laFixed = z.templateLiteral([z.string().regex(/^a*(?=[a-z]{10000})a$/)]);
  expect(laFixed._zod.matcher).not.toBe(laFixed._zod.pattern);
  expect(laFixed.safeParse("a".repeat(10_000)).success).toBe(false);
  const t1 = performance.now();
  expect(laFixed.safeParse(`${"a".repeat(20_000)}!`).success).toBe(false);
  expect(performance.now() - t1).toBeLessThan(100);

  const laMatch = z.templateLiteral([z.string().regex(/^a*(?=[a-z]{5})aaaaa$/)]);
  expect(laMatch._zod.matcher).not.toBe(laMatch._zod.pattern);
  expect(laMatch.safeParse("aaaaaa").success).toBe(true);
  expect(laMatch.safeParse("aaaa").success).toBe(false);

  const repeatedLa = z.templateLiteral([z.string().regex(/^(?:(?=[a-z]{1000})a){1000}[a-z]{999}!$/)]);
  expect(repeatedLa._zod.matcher).not.toBe(repeatedLa._zod.pattern);
  expect(repeatedLa.safeParse(`${"a".repeat(1_999)}!`).success).toBe(true);
  const t2 = performance.now();
  expect(repeatedLa.safeParse("a".repeat(2_000)).success).toBe(false);
  expect(performance.now() - t2).toBeLessThan(100);

  // nested/concatenated small fixed repeats and long literals after a variable quantifier route to NFA
  const nestedFixed = z.templateLiteral([z.string().regex(/^a*(?:(?:(?:a{16}){16}){16})b$/)]);
  expect(nestedFixed._zod.matcher).not.toBe(nestedFixed._zod.pattern);
  expect(nestedFixed.safeParse(`${"a".repeat(4096)}b`).success).toBe(true);
  const tNested = performance.now();
  expect(nestedFixed.safeParse(`${"a".repeat(30_000)}!`).success).toBe(false);
  expect(performance.now() - tNested).toBeLessThan(100);

  const concatFixed = z.templateLiteral([z.string(), ...Array(500).fill(z.string().length(16)), "!"]);
  expect(concatFixed._zod.matcher).not.toBe(concatFixed._zod.pattern);
  expect(concatFixed.safeParse(`${"a".repeat(8_000)}!`).success).toBe(true);
  const tConcat = performance.now();
  expect(concatFixed.safeParse(`${"a".repeat(20_000)}?`).success).toBe(false);
  expect(performance.now() - tConcat).toBeLessThan(200);

  const longLit = z.templateLiteral([z.string(), "a".repeat(10_000), "!"]);
  expect(longLit._zod.matcher).not.toBe(longLit._zod.pattern);
  expect(longLit.safeParse(`${"a".repeat(10_000)}!`).success).toBe(true);

  // {0} cannot wipe an already-exceeded fixed span, and numeric/named backrefs route to NFA/backref splitter
  const zeroWipe = z.templateLiteral([z.string().regex(/^a*(?:(?:(?:a{16}){16}){16})(?:b{16}b{16}b{16}b{16}b){0}x$/)]);
  expect(zeroWipe._zod.matcher).not.toBe(zeroWipe._zod.pattern);
  expect(zeroWipe.safeParse(`${"a".repeat(4096)}x`).success).toBe(true);
  const tZero = performance.now();
  expect(zeroWipe.safeParse(`${"a".repeat(30_000)}!`).success).toBe(false);
  expect(performance.now() - tZero).toBeLessThan(100);

  const numBackref = z.templateLiteral([z.string().regex(/(\w+)\1x/)]);
  expect(numBackref._zod.matcher).not.toBe(numBackref._zod.pattern);
  expect(numBackref.safeParse("ababx").success).toBe(true);
  const tBr1 = performance.now();
  expect(numBackref.safeParse("a".repeat(100_000)).success).toBe(false);
  expect(performance.now() - tBr1).toBeLessThan(100);

  const namedBackref = z.templateLiteral([z.string().regex(/(?<g>\w+)\k<g>x/)]);
  expect(namedBackref._zod.matcher).not.toBe(namedBackref._zod.pattern);
  expect(namedBackref.safeParse("ababx").success).toBe(true);
  const tBr2 = performance.now();
  expect(namedBackref.safeParse("a".repeat(100_000)).success).toBe(false);
  expect(performance.now() - tBr2).toBeLessThan(100);

  // small fixed repeats without lookarounds stay on native RegExp
  const smallFixed = z.templateLiteral([z.string(), "-", z.string().regex(/^[0-9]{4}$/)]);
  expect(smallFixed._zod.matcher).toBe(smallFixed._zod.pattern);
  expect(smallFixed.safeParse("ok-2026").success).toBe(true);

  // wrapped/union backrefs, bounded-mid 50k pair-cap bypasses, and deep state-capped nullable repeats stay bounded
  const unionBr = z.templateLiteral([z.union([z.string().regex(/^(?:a+)+([a-z])b\1$/), z.literal("z")])]);
  expect(unionBr.safeParse("z").success).toBe(true);
  expect(unionBr.safeParse("aab").success).toBe(true);
  const tUbr = performance.now();
  expect(unionBr.safeParse(`${"a".repeat(30)}cbd`).success).toBe(false);
  expect(performance.now() - tUbr).toBeLessThan(100);

  const altBr = z.templateLiteral([z.string().regex(/^(?:(?:a+)+([a-z])b\1|z)$/)]);
  expect(altBr.safeParse("aaacbc").success).toBe(true);
  expect(altBr.safeParse("aaacbd").success).toBe(false);
  const tAbr = performance.now();
  expect(altBr.safeParse(`${"a".repeat(30)}cbd`).success).toBe(false);
  expect(performance.now() - tAbr).toBeLessThan(100);

  const pairCapBr = z.templateLiteral([z.string().regex(/^(?:a+)+([a-z])b\1(?:a+)+$/)]);
  expect(pairCapBr.safeParse("aacbca").success).toBe(true);
  const tPair = performance.now();
  expect(pairCapBr.safeParse(`${"a".repeat(250)}cbd${"a".repeat(250)}`).success).toBe(false);
  expect(performance.now() - tPair).toBeLessThan(100);

  const deepUnroll = z.templateLiteral([
    z.string().regex(/^(?:(?:a+)+b|(?:(?:(?:(?:a?b?){16}c?){16}c?){16}c?){4})(?:de){2}$/),
  ]);
  expect(deepUnroll.safeParse("aabbdede").success).toBe(true);
  const tDeep = performance.now();
  expect(deepUnroll.safeParse(`${"a".repeat(35)}de`).success).toBe(false);
  expect(performance.now() - tDeep).toBeLessThan(200);

  const ultraDeepUnroll = z.templateLiteral([
    z.string().regex(/^(?:(?:a+)+b|(?:(?:(?:(?:(?:a?b?){16}c?){16}c?){16}c?){16}c?){4})(?:de){2}$/),
  ]);
  expect(ultraDeepUnroll.safeParse("aabdede").success).toBe(true);
  const tUltra = performance.now();
  expect(ultraDeepUnroll.safeParse(`${"a".repeat(35)}de`).success).toBe(false);
  expect(ultraDeepUnroll.safeParse(`${"a".repeat(5_000)}de`).success).toBe(false);
  expect(performance.now() - tUltra).toBeLessThan(200);
  // exact count-boundary check inside evalAstMatrix when relaxedNfa accepts
  const exactDeep = z.templateLiteral([z.string().regex(/^(?:(?:a+)+b|(?:(?:(?:(?:a?b?){16}c?){16}c?){16}c?){4})x$/)]);
  expect(exactDeep.safeParse("aabbccx").success).toBe(true);
  expect(exactDeep.safeParse(`${"a".repeat(35)}x`).success).toBe(true);
  expect(exactDeep.safeParse(`${"a".repeat(35)}y`).success).toBe(false);

  // negative, fractional, and non-finite string length bounds normalize cleanly instead of emitting literal braces
  const minNeg = z.templateLiteral([z.string().min(-1)]);
  expect(minNeg.safeParse("hello").success).toBe(true);
  expect(minNeg.safeParse("").success).toBe(true);
  const minFrac = z.templateLiteral([z.string().min(1.5)]);
  expect(minFrac.safeParse("a").success).toBe(false);
  expect(minFrac.safeParse("ab").success).toBe(true);
  expect(minFrac.safeParse("hello").success).toBe(true);
  const maxFrac = z.templateLiteral([z.string().max(2.5)]);
  expect(maxFrac.safeParse("ab").success).toBe(true);
  expect(maxFrac.safeParse("abc").success).toBe(false);
  const maxNeg = z.templateLiteral([z.string().max(-1)]);
  expect(maxNeg.safeParse("x{0,-1}").success).toBe(false);
  expect(maxNeg.safeParse("").success).toBe(false);
  const lenFrac = z.templateLiteral([z.string().length(1.5)]);
  expect(lenFrac.safeParse("a").success).toBe(false);
  expect(lenFrac.safeParse("ab").success).toBe(false);
  const minHuge = z.templateLiteral([z.string().min(1e21)]);
  expect(minHuge.safeParse("x{1e+21,}").success).toBe(false);
  const maxHuge = z.templateLiteral([z.string().max(1e21)]);
  expect(maxHuge.safeParse("hello").success).toBe(true);

  // Annex B octal escape and invalid \c inside backref split midSrc count accurately
  const octalSrc = "^((?:a)?)\\12\\1(?:b+)+$";
  const octalBr = z.templateLiteral([z.string().regex(new RegExp(octalSrc))]);
  expect(octalBr.safeParse("\nb").success).toBe(true);
  expect(octalBr.safeParse("a\nabb").success).toBe(true);
  expect(octalBr.safeParse("a\nb").success).toBe(false);
  const ctrlSrc = "^(a)\\c\\1(?:b+)+$";
  const ctrlBr = z.templateLiteral([z.string().regex(new RegExp(ctrlSrc))]);
  expect(ctrlBr.safeParse("a\\cab").success).toBe(true);
  const ctrlQSrc = "^(a)\\c{2}\\1(?:b+)+$";
  const ctrlQBr = z.templateLiteral([z.string().regex(new RegExp(ctrlQSrc))]);
  expect(ctrlQBr.safeParse("a\\ccab").success).toBe(true);

  // unpeeled backref alternations preserve per-branch anchoring
  const unpeeledBr = z.templateLiteral([z.string().regex(/^a|(b)\1$/)]);
  for (const s of ["a", "axxx", "bb", "xxxbb", "b", "xxxb", ""]) {
    expect(unpeeledBr.safeParse(s).success).toBe(unpeeledBr._zod.pattern.test(s));
  }
  const midAltBr = z.templateLiteral([z.string().regex(/^a|(?<g>b)\k<g>|c$/)]);
  for (const s of ["axxx", "xbbx", "xxxc", "xbx", ""]) {
    expect(midAltBr.safeParse(s).success).toBe(midAltBr._zod.pattern.test(s));
  }

  // deep group nesting past NFA_MAX_DEPTH in measureRegexBounds widens bounds instead of desyncing cursor
  const deepBoundRe = new RegExp(`a+(c)${"(?:".repeat(257)}bbb${")".repeat(257)}{0}\\1d+`);
  const deepBoundBr = z.templateLiteral([z.string().regex(deepBoundRe)]);
  expect(deepBoundBr.safeParse("accd").success).toBe(true);
  expect(deepBoundBr.safeParse("acd").success).toBe(false);

  // state-capped patterns stay linear past evalAstMatrix's 1024-char cutoff
  const over1024 = z.templateLiteral([z.string().regex(/^((?:d|ef){75}(?:a|a){20}c*){17}y$/)]);
  expect(over1024.safeParse(`${("d".repeat(75) + "a".repeat(20)).repeat(17)}y`).success).toBe(true);
  const tOver = performance.now();
  expect(over1024.safeParse(`${"d".repeat(75)}${"a".repeat(20)}${"c".repeat(1615)}y`).success).toBe(false);
  expect(performance.now() - tOver).toBeLessThan(150);
  const shortMin = z.templateLiteral([z.string().regex(/((?:a|aa){70}c?){17}b/)]);
  const tShort = performance.now();
  expect(shortMin.safeParse(`${"a".repeat(1025)}b`).success).toBe(false);
  expect(performance.now() - tShort).toBeLessThan(50);

  // backref split filters candidate endpoints by mid edge classes and evaluates (G)<sep>\1 linearly
  const quadBr = z.templateLiteral([z.string().regex(/a*(b+)\1a*/)]);
  expect(quadBr.safeParse("aabba").success).toBe(true);
  expect(quadBr.safeParse("aaba").success).toBe(false);
  const tQuad = performance.now();
  expect(quadBr.safeParse(`${"a".repeat(5_000)}b${"a".repeat(5_000)}`).success).toBe(false);
  expect(performance.now() - tQuad).toBeLessThan(100);
  const nullBr = z.templateLiteral([z.string().regex(/a*(b*)\1a*/)]);
  expect(nullBr.safeParse("aaa").success).toBe(true);
  expect(nullBr.safeParse("aabba").success).toBe(true);
  expect(nullBr.safeParse("aaba").success).toBe(false);

  const nestedMidBr = z.templateLiteral([z.string().regex(/a*((b+)+)\1c*/)]);
  expect(nestedMidBr.safeParse("abbbbc").success).toBe(true);
  const tNestedMid = performance.now();
  expect(nestedMidBr.safeParse(`a${"b".repeat(23)}c`).success).toBe(false);
  expect(performance.now() - tNestedMid).toBeLessThan(100);
  const namedSepBr = z.templateLiteral([z.string().regex(/a*(?<g>(?:b+)+)-\k<g>c*/)]);
  expect(namedSepBr.safeParse("abb-bbc").success).toBe(true);
  const tNamedSep = performance.now();
  expect(namedSepBr.safeParse(`a${"b".repeat(23)}-${"b".repeat(22)}c`).success).toBe(false);
  expect(performance.now() - tNamedSep).toBeLessThan(100);
  const bareDoubleBr = z.templateLiteral([z.string().regex(/^((b+)+)\1$/)]);
  expect(bareDoubleBr.safeParse("bbbb").success).toBe(true);
  const tBareDouble = performance.now();
  expect(bareDoubleBr.safeParse("b".repeat(25)).success).toBe(false);
  expect(performance.now() - tBareDouble).toBeLessThan(100);
  const anchorInCap = z.templateLiteral([z.string().regex(/(a$)\1/)]);
  expect(anchorInCap.safeParse("aa").success).toBe(false);

  // Unicode-escaped named capture groups and backrefs match RegExp semantics across split branches
  const uniSrc1 = "^(?:(?<a>x)\\k<\\u0061>)$";
  const uniBr1 = z.templateLiteral([z.string().regex(new RegExp(uniSrc1))]);
  expect(uniBr1.safeParse("xx").success).toBe(true);
  expect(uniBr1.safeParse("x").success).toBe(false);
  const uniSrc2 = "^y|(?<\\u{61}>x)\\k<a>$";
  const uniBr2 = z.templateLiteral([z.string().regex(new RegExp(uniSrc2))]);
  expect(uniBr2.safeParse("xx").success).toBe(true);
  expect(uniBr2.safeParse("x").success).toBe(false);

  // evalAstVec scales past 4096 optional steps without falling back to exponential V8 backtracking
  const over4096 = z.templateLiteral([z.string().regex(/^(?:(?:a|aa)(?:[cd]{260})?){1,4500}b$/)]);
  const tOver4096 = performance.now();
  expect(over4096.safeParse(`${"a".repeat(9001)}b`).success).toBe(false);
  expect(over4096.safeParse(`${"a".repeat(9000)}b`).success).toBe(true);
  expect(performance.now() - tOver4096).toBeLessThan(200);

  // backref split prunes cubic (a*ba*)\1 spans via required classes and linearizes fixed-length non-literal separators
  const cubicBr = z.templateLiteral([z.string().regex(/^[ab]*(a*ba*)\1[ab]*$/)]);
  expect(cubicBr.safeParse("aabaaabaa").success).toBe(true);
  const tCubic = performance.now();
  expect(cubicBr.safeParse(`b${"a".repeat(3000)}`).success).toBe(false);
  expect(cubicBr.safeParse(`b${"a".repeat(3000)}b`).success).toBe(false);
  expect(performance.now() - tCubic).toBeLessThan(100);

  const classSepBr = z.templateLiteral([z.string().regex(/^a*((b+)+)[de]\1c*$/)]);
  expect(classSepBr.safeParse("abbdbbc").success).toBe(true);
  expect(classSepBr.safeParse("abbfbbc").success).toBe(false);
  const tClassSep = performance.now();
  expect(classSepBr.safeParse(`a${"b".repeat(30)}dc`).success).toBe(false);
  expect(performance.now() - tClassSep).toBeLessThan(100);

  // 100k literal repeats stay strictly O(n) across overlapping groupRepeat queues, nested evalAstVec prefix-sum DP, unbounded lowers, and reverse lookaheads
  const cd100k = "cd".repeat(100_000);
  const overlap100k = z.templateLiteral([z.string().regex(/(?:cd)*(?:cd){100,100000}f/)]);
  expect(overlap100k.safeParse(`${"cd".repeat(99)}f`).success).toBe(false);
  expect(overlap100k.safeParse(`${"cd".repeat(100)}f`).success).toBe(true);
  const tOverlap100k = performance.now();
  expect(overlap100k.safeParse(`${cd100k}x`).success).toBe(false);
  expect(overlap100k.safeParse(`${cd100k}f`).success).toBe(true);
  expect(performance.now() - tOverlap100k).toBeLessThan(500);

  const unbounded100k = z.templateLiteral([z.string().regex(/(?:cd){100000,}f/)]);
  expect(unbounded100k.safeParse(`${"cd".repeat(99_999)}f`).success).toBe(false);
  expect(unbounded100k.safeParse(`${cd100k}f`).success).toBe(true);
  expect(unbounded100k.safeParse(`${cd100k}${"cd".repeat(5)}f`).success).toBe(true);

  const nested100k = z.templateLiteral([
    z.string().regex(/(a+)+b/),
    z.string().regex(/(?:(?:cd){0,100000}e){1,100000}/),
  ]);
  const tNested100k = performance.now();
  expect(nested100k.safeParse(`${"a".repeat(27)}b${cd100k}e`).success).toBe(true);
  expect(nested100k.safeParse(`${"a".repeat(27)}b${cd100k}cde`).success).toBe(false);
  expect(performance.now() - tNested100k).toBeLessThan(500);

  const la100k = z.templateLiteral([z.string().regex(/(?=(?:cd){100,100000}f)/), z.string()]);
  expect(la100k.safeParse(`${"cd".repeat(99)}f`).success).toBe(false);
  expect(la100k.safeParse(`${cd100k}f`).success).toBe(true);
  expect(la100k.safeParse(`${cd100k}x`).success).toBe(false);

  // literal groupRepeats in evalAstVec must not trip the bitset ops cap and fall back to V8 exponential backtracking
  const litVecAmbig = z.templateLiteral([z.string().regex(/^(?:(?:cd){0,500}(?:e|ee)){1,1000}x$/)]);
  const tLitVec = performance.now();
  expect(litVecAmbig.safeParse(`${"e".repeat(2001)}x`).success).toBe(false);
  expect(litVecAmbig.safeParse(`${"cd".repeat(500)}${"e".repeat(2000)}x`).success).toBe(true);
  expect(performance.now() - tLitVec).toBeLessThan(500);

  // BFS (state, pos) dominance in evalAstVec prunes dead-end branches (a+z) across large repeat waves
  const deadBranch40k = z.templateLiteral([z.string().regex(/^(?:(?:a|a+z)(?:[cd]{260})?){1,40000}b$/)]);
  const tDead40k = performance.now();
  expect(deadBranch40k.safeParse(`${"a".repeat(40_001)}b`).success).toBe(false);
  expect(deadBranch40k.safeParse(`${"a".repeat(39_999)}zb`).success).toBe(true);
  expect(deadBranch40k.safeParse(`${"a".repeat(500)}${"cd".repeat(130)}b`).success).toBe(true);
  expect(performance.now() - tDead40k).toBeLessThan(500);

  // sparse required-class period enumeration, rolling hash, and sepMatcher-before-eqSubstr eliminate O(n^3) backref hangs
  const cubicBr2 = z.templateLiteral([z.string().regex(/^[ab]*(a*ba*)\1[ab]*$/)]);
  const tCubic2 = performance.now();
  expect(cubicBr2.safeParse(`${"a".repeat(3000)}b${"a".repeat(6001)}b${"a".repeat(3000)}`).success).toBe(false);
  expect(cubicBr2.safeParse(`${"a".repeat(3000)}b${"a".repeat(6000)}b${"a".repeat(3000)}`).success).toBe(true);
  expect(performance.now() - tCubic2).toBeLessThan(500);

  const sepBr2 = z.templateLiteral([z.string().regex(/^[abde]*(a*ba*)[de]\1[abde]*$/)]);
  const tSep2 = performance.now();
  expect(sepBr2.safeParse(`${"a".repeat(3000)}b${"a".repeat(6000)}b${"a".repeat(3000)}d`).success).toBe(false);
  expect(
    sepBr2.safeParse(`${"a".repeat(3000)}b${"a".repeat(3000)}d${"a".repeat(3000)}b${"a".repeat(3000)}`).success
  ).toBe(true);
  expect(performance.now() - tSep2).toBeLessThan(500);
});
