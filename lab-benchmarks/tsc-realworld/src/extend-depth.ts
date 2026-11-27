import * as z from "zod/v4";

// 12-step additive .extend() chain stressing TS2589 instantiation depth
export const Depth00Schema = z.object({
  id: z.uuid(),
  f00: z.string(),
});
export const Depth01Schema = Depth00Schema.extend({
  f01: z.number().int(),
  opt01: z.string().optional(),
});
export const Depth02Schema = Depth01Schema.extend({
  f02: z.boolean().default(false),
  tag02: z.enum(["a", "b", "c"]),
});
export const Depth03Schema = Depth02Schema.extend({
  f03: z.array(z.string()),
  code03: z.string().min(2),
});
export const Depth04Schema = Depth03Schema.extend({
  f04: z.object({ nested: z.number(), flag: z.boolean() }),
});
export const Depth05Schema = Depth04Schema.extend({
  f05: z.string().nullable().default(null),
  count05: z.number().default(0),
});
export const Depth06Schema = Depth05Schema.extend({
  f06: z.record(z.string(), z.number()),
  role06: z.enum(["owner", "admin", "member"]),
});
export const Depth07Schema = Depth06Schema.extend({
  f07: z.tuple([z.string(), z.number()]),
  memo07: z.string().optional(),
});
export const Depth08Schema = Depth07Schema.extend({
  f08: z.union([z.string(), z.number()]),
  active08: z.boolean(),
});
export const Depth09Schema = Depth08Schema.extend({
  f09: z.iso.datetime(),
  score09: z.number().min(0).max(100),
});
export const Depth10Schema = Depth09Schema.extend({
  f10: z.object({ deep: z.object({ leaf: z.string() }) }),
});
export const Depth11Schema = Depth10Schema.extend({
  f11: z
    .string()
    .trim()
    .transform((s) => s.length),
  opt11: z.boolean().optional(),
});
export const Depth12Schema = Depth11Schema.extend({
  f12: z.literal("v12"),
  createdAt: z.iso.datetime(),
});

export const Depth12PickedSchema = Depth12Schema.pick({
  id: true,
  f00: true,
  f04: true,
  f10: true,
  f12: true,
});
export const Depth12OmittedSchema = Depth12Schema.omit({
  f03: true,
  f06: true,
  f11: true,
});
export const Depth12PartialSchema = Depth12OmittedSchema.partial();
export const Depth12RequiredSchema = Depth12Schema.pick({
  opt01: true,
  memo07: true,
  opt11: true,
}).required();
export const Depth12StrictSchema = Depth12PickedSchema.strict();

// 12-step overriding .extend() chain stressing key replacement without never-intersections
export const Override00Schema = z.object({ shared: z.string(), k00: z.number() });
export const Override01Schema = Override00Schema.extend({ shared: z.number(), k01: z.string() });
export const Override02Schema = Override01Schema.extend({ shared: z.boolean(), k02: z.number() });
export const Override03Schema = Override02Schema.extend({ shared: z.string(), k03: z.boolean() });
export const Override04Schema = Override03Schema.extend({ shared: z.number(), k04: z.string() });
export const Override05Schema = Override04Schema.extend({ shared: z.boolean(), k05: z.number() });
export const Override06Schema = Override05Schema.extend({ shared: z.string(), k06: z.boolean() });
export const Override07Schema = Override06Schema.extend({ shared: z.number(), k07: z.string() });
export const Override08Schema = Override07Schema.extend({ shared: z.boolean(), k08: z.number() });
export const Override09Schema = Override08Schema.extend({ shared: z.string(), k09: z.boolean() });
export const Override10Schema = Override09Schema.extend({ shared: z.number(), k10: z.string() });
export const Override11Schema = Override10Schema.extend({ shared: z.boolean(), k11: z.number() });
export const Override12Schema = Override11Schema.extend({ shared: z.literal("final"), k12: z.string() });

export const Override12PickedSchema = Override12Schema.pick({ shared: true, k00: true, k06: true, k12: true });
export const Override12PartialSchema = Override12Schema.omit({ k01: true, k02: true }).partial();

export type Depth12Input = z.input<typeof Depth12Schema>;
export type Depth12Output = z.output<typeof Depth12Schema>;
export type Depth12Infer = z.infer<typeof Depth12Schema>;
export type Depth12Picked = z.infer<typeof Depth12PickedSchema>;
export type Depth12PartialInput = z.input<typeof Depth12PartialSchema>;
export type Override12Output = z.output<typeof Override12Schema>;

export function summarizeDepth12(value: Depth12Output): Depth12Picked {
  return {
    id: value.id,
    f00: value.f00,
    f04: value.f04,
    f10: value.f10,
    f12: value.f12,
  };
}

export function acceptPartialDepth12(patch: Depth12PartialInput): string | undefined {
  return patch.f00;
}

type Assert<T extends true> = T;
type IsAssignable<From, To> = [From] extends [To] ? true : false;

export type _CheckDepth12InputF11 = Assert<IsAssignable<Depth12Input["f11"], string>>;
export type _CheckDepth12OutputF11 = Assert<IsAssignable<Depth12Output["f11"], number>>;
export type _CheckDepth12Version = Assert<IsAssignable<Depth12Infer["f12"], "v12">>;
export type _CheckDepth12ToPicked = Assert<IsAssignable<Depth12Output, Depth12Picked>>;
export type _CheckOverride12Shared = Assert<IsAssignable<Override12Output["shared"], "final">>;
export type _CheckOverride12K00 = Assert<IsAssignable<Override12Output["k00"], number>>;
export type _CheckDepth12RequiredOpt01 = Assert<IsAssignable<z.output<typeof Depth12RequiredSchema>["opt01"], string>>;
