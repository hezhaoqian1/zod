import * as zm from "zod/mini";
import * as z from "zod/v4";

export const UuidSchema = z.uuid().describe("UUID identifier");
export const EmailSchema = z.email().trim();
export const UrlSchema = z.url().startsWith("https://");
export const IsoDateTimeSchema = z.iso.datetime();
export const IsoDateSchema = z.iso.date();
export const SlugSchema = z
  .string()
  .trim()
  .min(2)
  .max(96)
  .regex(/^[a-z0-9-]+$/);
export const NonEmptyStringSchema = z.string().trim().min(1).max(255);
export const ShortCodeSchema = z.string().trim().min(2).max(24);
export const LongTextSchema = z.string().max(10_000);
export const LocaleSchema = z.enum(["en-US", "en-GB", "zh-CN", "ja-JP", "de-DE", "fr-FR", "es-ES"]);
export const CurrencySchema = z.enum(["USD", "EUR", "GBP", "JPY", "CAD", "AUD"]);
export const CountryCodeSchema = z.string().length(2);
export const PhoneSchema = z.e164();
export const IpAddressSchema = z.union([z.ipv4(), z.ipv6()]);
export const Base64Schema = z.base64();

export const PositiveIntSchema = z.number().int().min(1);
export const NonNegativeIntSchema = z.number().int().min(0);
export const MoneyCentsSchema = z.number().int().min(0).max(1_000_000_000);
export const PercentageSchema = z.number().min(0).max(100);
export const BpsRateSchema = z.number().int().min(0).max(10_000);
export const PortSchema = z.number().int().min(1).max(65_535);

export const TrimmedStringSchema = z.string().trim();
export const UpperCountryCodeSchema = CountryCodeSchema.transform((code) => code.toUpperCase());
export const StringToIntPipeSchema = z
  .string()
  .trim()
  .regex(/^-?\d+$/)
  .transform((raw) => Number.parseInt(raw, 10))
  .pipe(z.number().int());
export const IsoDateCodec = z.codec(IsoDateTimeSchema, z.date(), {
  decode: (iso) => new Date(iso),
  encode: (date) => date.toISOString(),
});
export const CommaTagsCodec = z.codec(z.string(), z.array(ShortCodeSchema), {
  decode: (raw) => (raw.trim() === "" ? [] : raw.split(",").map((s) => s.trim())),
  encode: (tags) => tags.join(","),
});
export const NumericIdCodec = z.codec(z.string().regex(/^\d+$/), PositiveIntSchema, {
  decode: (raw) => Number(raw),
  encode: (n) => String(n),
});

export const TimestampFieldsSchema = z.object({
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
});
export const SoftDeleteFieldsSchema = z.object({
  deletedAt: IsoDateTimeSchema.nullable().default(null),
  deletedBy: UuidSchema.nullable().default(null),
});
export const AuditActorSchema = z.object({
  actorId: UuidSchema,
  actorType: z.enum(["user", "service", "system", "webhook"]),
  ipAddress: IpAddressSchema.optional(),
  userAgent: z.string().max(300).optional(),
});
export const MetadataPrimitiveSchema = z.union([z.string(), z.number(), z.boolean(), z.null()]);
export const MetadataRecordSchema = z.record(z.string().min(1).max(64), MetadataPrimitiveSchema);
export const LocalizationMapSchema = z.partialRecord(
  z.enum(["en", "zh", "ja", "de", "fr", "es"]),
  NonEmptyStringSchema
);
export const GeoPointSchema = z.tuple([z.number().min(-90).max(90), z.number().min(-180).max(180)], z.number());

export const AddressSchema = z.object({
  line1: NonEmptyStringSchema,
  line2: z.string().max(255).optional(),
  city: NonEmptyStringSchema,
  region: z.string().max(64).optional(),
  postalCode: z.string().trim().min(3).max(20),
  countryCode: UpperCountryCodeSchema,
  geo: GeoPointSchema.optional(),
});
export const StrictAddressSchema = AddressSchema.strict();

export const SortDirectionSchema = z.enum(["asc", "desc"]);
export const SortSpecSchema = z.object({
  field: ShortCodeSchema,
  direction: SortDirectionSchema.default("desc"),
});
export const PaginationInputSchema = z.object({
  limit: z.number().int().min(1).max(200).default(25),
  cursor: z.string().max(256).optional(),
  sort: z.array(SortSpecSchema).max(4).optional(),
});
export const DateRangeSchema = z
  .object({
    start: IsoDateTimeSchema,
    end: IsoDateTimeSchema,
  })
  .refine((r) => r.start <= r.end, "start must precede end");

export const FeatureFlagKeySchema = z.enum([
  "newCheckout",
  "aiSearch",
  "multiCurrency",
  "ssoEnforced",
  "auditExports",
  "webhooksV2",
]);
export const FeatureFlagsSchema = z.record(FeatureFlagKeySchema, z.boolean());
export const PartialFeatureFlagsSchema = z.partialRecord(FeatureFlagKeySchema, z.boolean());
export const TagListSchema = z.array(SlugSchema).max(32).default([]);

export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };
export const JsonValueSchema: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([MetadataPrimitiveSchema, z.array(JsonValueSchema), z.record(z.string(), JsonValueSchema)])
);

export const ApiErrorSchema = z.object({
  code: ShortCodeSchema,
  message: NonEmptyStringSchema,
  retryable: z.boolean().default(false),
  details: MetadataRecordSchema.optional(),
});
export const RateLimitMetaSchema = z.object({
  limit: PositiveIntSchema,
  remaining: NonNegativeIntSchema,
  resetAt: IsoDateTimeSchema,
});
export const TraceContextSchema = z.object({
  traceId: z.string().length(32),
  spanId: z.string().length(16),
  sampled: z.boolean().default(true),
});

export function createListEnvelope<T extends z.ZodType>(itemSchema: T) {
  return z.object({
    items: z.array(itemSchema),
    total: NonNegativeIntSchema,
    nextCursor: z.string().nullable(),
    trace: TraceContextSchema.optional(),
  });
}

export const MiniHealthCheckSchema = zm.object({
  status: zm.enum(["ok", "degraded", "down"]),
  uptimeSec: zm.number(),
  region: zm.string(),
  checks: zm.record(zm.string(), zm.boolean()),
});

export type Uuid = z.infer<typeof UuidSchema>;
export type Currency = z.infer<typeof CurrencySchema>;
export type AddressInput = z.input<typeof AddressSchema>;
export type AddressOutput = z.output<typeof AddressSchema>;
export type IsoDateCodecInput = z.input<typeof IsoDateCodec>;
export type IsoDateCodecOutput = z.output<typeof IsoDateCodec>;
export type PaginationInput = z.input<typeof PaginationInputSchema>;
export type PaginationOutput = z.output<typeof PaginationInputSchema>;
export type MiniHealthCheck = zm.infer<typeof MiniHealthCheckSchema>;
