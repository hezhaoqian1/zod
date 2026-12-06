import { describe, expect, test } from "vitest";
import * as zm from "zod/mini";
import * as z from "zod/v4";
import {
  AppRouter,
  type AppRouterInputs,
  type AppRouterOutputs,
  type CodecRoundtripInputSchema,
  type CodecRoundtripOutputSchema,
  type LoginProcedure,
} from "../lab-benchmarks/tsc-realworld/src/api-router.js";
import type {
  AuditedLedgerEntrySchema,
  BillingAccountSchema,
  BillingMetricMapSchema,
  InvoiceCreateInputSchema,
  InvoiceFullSchema,
  InvoicePatchInputSchema,
  InvoiceSummarySchema,
  MiniInvoiceSummarySchema,
  MiniMoneySchema,
  PaymentMethodSchema,
  UsageEventSchema,
} from "../lab-benchmarks/tsc-realworld/src/billing.js";
import type {
  CategoryNode,
  CategoryNodeSchema,
  DiscountRuleSchema,
  MiniCartItemSchema,
  MiniOrderSummarySchema,
  OrderCreateInputSchema,
  OrderDetailSchema,
  OrderPatchInputSchema,
  OrderSummarySchema,
  PricingMatrixSchema,
  ProductCardSchema,
  ProductCreateSchema,
  ProductFlexibleRecordSchema,
  ProductRequiredPricingSchema,
  ProductStrictUpdateSchema,
  ProductUpdateSchema,
  ProductWithSpecsIntersectionSchema,
  PublishedProductSchema,
  ReviewSummarySchema,
} from "../lab-benchmarks/tsc-realworld/src/commerce.js";
import {
  type CommaTagsCodec,
  AddressSchema as CommonAddressSchema,
  type CurrencySchema,
  type DateRangeSchema,
  type EmailSchema,
  type FeatureFlagsSchema,
  type GeoPointSchema,
  type IpAddressSchema,
  type IsoDateCodec,
  type JsonValue,
  type JsonValueSchema,
  type LocaleSchema,
  type LocalizationMapSchema,
  type MetadataRecordSchema,
  type MiniHealthCheckSchema,
  type NumericIdCodec,
  type PaginationInputSchema,
  type PartialFeatureFlagsSchema,
  type SoftDeleteFieldsSchema,
  type StrictAddressSchema,
  type StringToIntPipeSchema,
  type UpperCountryCodeSchema,
  UuidSchema,
  createListEnvelope,
} from "../lab-benchmarks/tsc-realworld/src/common.js";
import type {
  AggregationSpecSchema,
  AnalyticsFilterUnionSchema,
  AnalyticsQuerySchema,
  ChartSeriesSchema,
  CommandMessageSchema,
  DomainEventSchema,
  MiniEventHeaderSchema,
  MiniMetricPointSchema,
  NotificationPayloadSchema,
  WebhookCreateInputSchema,
  WebhookEndpointSchema,
  WebhookUpdateInputSchema,
} from "../lab-benchmarks/tsc-realworld/src/events.js";
import {
  type Depth12OmittedSchema,
  type Depth12PartialSchema,
  type Depth12PickedSchema,
  type Depth12RequiredSchema,
  Depth12Schema,
  type Depth12StrictSchema,
  type Override12PartialSchema,
  type Override12PickedSchema,
  Override12Schema,
} from "../lab-benchmarks/tsc-realworld/src/extend-depth.js";
import type {
  EntityBaseSchema,
  MfaChallengeSchema,
  MiniSessionSchema,
  MiniUserSummarySchema,
  OrganizationTreeSchema,
  RolePermissionMatrixSchema,
  SsoConfigSchema,
  TeamHierarchyNode,
  TeamHierarchyNodeSchema,
  UserAdminViewSchema,
  UserCardDtoSchema,
  UserCreateInputSchema,
  UserFullProfileSchema,
  UserListResponseSchema,
  UserPublicDtoSchema,
  UserRecordSchema,
  UserRequiredContactSchema,
  UserStrictPatchSchema,
  UserUpdateInputSchema,
  UserWithCustomAttrsSchema,
  UserWithSecuritySchema,
} from "../lab-benchmarks/tsc-realworld/src/users.js";

// Strict structural type equality (rejects weak assignability, readonly drift, optional drift, and unflattened intersections)
type Equal<X, Y> = (<T>() => T extends X ? 1 : 2) extends <T>() => T extends Y ? 1 : 2 ? true : false;
type Expect<T extends true> = T;

type ExpectedCurrency = "USD" | "EUR" | "GBP" | "JPY" | "CAD" | "AUD";
type ExpectedLocale = "en-US" | "en-GB" | "zh-CN" | "ja-JP" | "de-DE" | "fr-FR" | "es-ES";
type ExpectedRole = "owner" | "admin" | "manager" | "member" | "viewer" | "billing";
type ExpectedPermission =
  | "org:read"
  | "org:write"
  | "users:read"
  | "users:write"
  | "billing:read"
  | "billing:write"
  | "orders:read"
  | "orders:write"
  | "webhooks:manage"
  | "audit:export";
type ExpectedFeatureKey = "newCheckout" | "aiSearch" | "multiCurrency" | "ssoEnforced" | "auditExports" | "webhooksV2";
type ExpectedMetadataPrimitive = string | number | boolean | null;
type ExpectedAddress = {
  line1: string;
  line2?: string | undefined;
  city: string;
  region?: string | undefined;
  postalCode: string;
  countryCode: string;
  geo?: [number, number, ...number[]] | undefined;
};

// Negative sanity proofs confirming Equal<X, Y> is strict and non-tautological
type _LockSanity = [
  Expect<Equal<Equal<unknown, string>, false>>,
  Expect<Equal<Equal<never, string>, false>>,
  Expect<Equal<Equal<string | number, string>, false>>,
  Expect<Equal<Equal<{ readonly a: string }, { a: string }>, false>>,
  Expect<Equal<[{ a: undefined }] extends [{ a?: string }] ? true : false, false>>,
  Expect<Equal<[{ a: undefined }] extends [{ a?: string | undefined }] ? true : false, true>>,
  Expect<Equal<Equal<{ a: string; b?: number }, { a: string; b: number | undefined }>, false>>,
  Expect<Equal<Equal<{ a: string } & { b: number }, { a: string; b: number }>, false>>,
  Expect<Equal<Equal<{ a: string }, { a: string }>, true>>,
];

const UuidEnvelopeSchema = createListEnvelope(UuidSchema);

// 1. common.ts locks: primitives, codecs, pipes, transforms, records, tuples, lazy, generic factory, mini
type _LockCommon = [
  Expect<Equal<z.infer<typeof UuidSchema>, string>>,
  Expect<Equal<z.infer<typeof EmailSchema>, string>>,
  Expect<Equal<z.infer<typeof LocaleSchema>, ExpectedLocale>>,
  Expect<Equal<z.infer<typeof CurrencySchema>, ExpectedCurrency>>,
  Expect<Equal<z.infer<typeof IpAddressSchema>, string>>,
  Expect<Equal<z.input<typeof UpperCountryCodeSchema>, string>>,
  Expect<Equal<z.output<typeof UpperCountryCodeSchema>, string>>,
  Expect<Equal<z.input<typeof StringToIntPipeSchema>, string>>,
  Expect<Equal<z.output<typeof StringToIntPipeSchema>, number>>,
  Expect<Equal<z.infer<typeof StringToIntPipeSchema>, z.output<typeof StringToIntPipeSchema>>>,
  Expect<Equal<Equal<z.input<typeof StringToIntPipeSchema>, z.output<typeof StringToIntPipeSchema>>, false>>,
  Expect<Equal<z.input<typeof IsoDateCodec>, string>>,
  Expect<Equal<z.output<typeof IsoDateCodec>, Date>>,
  Expect<Equal<z.infer<typeof IsoDateCodec>, Date>>,
  Expect<Equal<z.input<typeof CommaTagsCodec>, string>>,
  Expect<Equal<z.output<typeof CommaTagsCodec>, string[]>>,
  Expect<Equal<z.input<typeof NumericIdCodec>, string>>,
  Expect<Equal<z.output<typeof NumericIdCodec>, number>>,
  Expect<Equal<z.output<typeof MetadataRecordSchema>, Record<string, ExpectedMetadataPrimitive>>>,
  Expect<
    Equal<z.output<typeof LocalizationMapSchema>, Partial<Record<"en" | "zh" | "ja" | "de" | "fr" | "es", string>>>
  >,
  Expect<Equal<z.output<typeof FeatureFlagsSchema>, Record<ExpectedFeatureKey, boolean>>>,
  Expect<Equal<z.output<typeof PartialFeatureFlagsSchema>, Partial<Record<ExpectedFeatureKey, boolean>>>>,
  Expect<Equal<z.output<typeof GeoPointSchema>, [number, number, ...number[]]>>,
  Expect<Equal<z.input<typeof CommonAddressSchema>, ExpectedAddress>>,
  Expect<Equal<z.output<typeof CommonAddressSchema>, ExpectedAddress>>,
  Expect<Equal<z.output<typeof StrictAddressSchema>, ExpectedAddress>>,
  Expect<
    Equal<
      z.input<typeof PaginationInputSchema>,
      {
        limit?: number | undefined;
        cursor?: string | undefined;
        sort?: { field: string; direction?: "asc" | "desc" | undefined }[] | undefined;
      }
    >
  >,
  Expect<
    Equal<
      z.output<typeof PaginationInputSchema>,
      {
        limit: number;
        cursor?: string | undefined;
        sort?: { field: string; direction: "asc" | "desc" }[] | undefined;
      }
    >
  >,
  Expect<Equal<z.infer<typeof PaginationInputSchema>, z.output<typeof PaginationInputSchema>>>,
  Expect<
    Equal<
      z.input<typeof SoftDeleteFieldsSchema>,
      { deletedAt?: string | null | undefined; deletedBy?: string | null | undefined }
    >
  >,
  Expect<Equal<z.output<typeof SoftDeleteFieldsSchema>, { deletedAt: string | null; deletedBy: string | null }>>,
  Expect<Equal<z.output<typeof DateRangeSchema>, { start: string; end: string }>>,
  Expect<Equal<z.output<typeof JsonValueSchema>, JsonValue>>,
  Expect<
    Equal<
      z.output<typeof UuidEnvelopeSchema>,
      {
        items: string[];
        total: number;
        nextCursor: string | null;
        trace?: { traceId: string; spanId: string; sampled: boolean } | undefined;
      }
    >
  >,
  Expect<
    Equal<
      zm.infer<typeof MiniHealthCheckSchema>,
      { status: "ok" | "degraded" | "down"; uptimeSec: number; region: string; checks: Record<string, boolean> }
    >
  >,
  Expect<Equal<zm.input<typeof MiniHealthCheckSchema>, zm.output<typeof MiniHealthCheckSchema>>>,
];

// 2. users.ts locks: 7-step .extend(), .pick/.omit/.partial/.required/.strict/.catchall/.merge, 6-level org tree, lazy, unions, mini
type _LockUsers = [
  Expect<Equal<z.input<typeof EntityBaseSchema>, { id: string; version?: number | undefined }>>,
  Expect<Equal<z.output<typeof EntityBaseSchema>, { id: string; version: number }>>,
  Expect<Equal<z.input<typeof UserRecordSchema>["lastLoginAt"], string | null | undefined>>,
  Expect<Equal<z.output<typeof UserRecordSchema>["lastLoginAt"], Date | null>>,
  Expect<Equal<z.infer<typeof UserFullProfileSchema>, z.output<typeof UserFullProfileSchema>>>,
  Expect<
    Equal<
      z.output<typeof UserFullProfileSchema>,
      {
        id: string;
        version: number;
        createdAt: string;
        updatedAt: string;
        createdBy?: string | undefined;
        orgId: string;
        environment: "prod" | "staging" | "dev";
        email: string;
        handle: string;
        status: "active" | "invited" | "suspended" | "locked" | "deleted";
        displayName: string;
        avatarUrl: string | null;
        locale: ExpectedLocale;
        timezone: string;
        phone?: string | undefined;
        bio?: string | undefined;
        verified: boolean;
        lastLoginAt: Date | null;
        address?: ExpectedAddress | undefined;
        role: "owner" | "admin" | "manager" | "member" | "viewer";
        mfaEnabled: boolean;
        flags?: Partial<Record<ExpectedFeatureKey, boolean>> | undefined;
        metadata?: Record<string, ExpectedMetadataPrimitive> | undefined;
      }
    >
  >,
  Expect<Equal<z.output<typeof UserAdminViewSchema>["riskScore"], number>>,
  Expect<Equal<z.input<typeof UserAdminViewSchema>["riskScore"], number | undefined>>,
  Expect<Equal<z.output<typeof UserAdminViewSchema>["deletedAt"], string | null>>,
  Expect<
    Equal<
      z.output<typeof UserPublicDtoSchema>,
      {
        id: string;
        handle: string;
        displayName: string;
        avatarUrl: string | null;
        bio?: string | undefined;
      }
    >
  >,
  Expect<Equal<z.output<typeof UserCardDtoSchema>, { id: string; handle: string; displayName: string }>>,
  Expect<
    Equal<
      keyof z.output<typeof UserCreateInputSchema>,
      Exclude<
        keyof z.output<typeof UserRecordSchema>,
        "id" | "version" | "createdAt" | "updatedAt" | "createdBy" | "verified" | "lastLoginAt"
      >
    >
  >,
  Expect<Equal<z.input<typeof UserUpdateInputSchema>["email"], string | undefined>>,
  Expect<Equal<z.output<typeof UserStrictPatchSchema>, z.output<typeof UserUpdateInputSchema>>>,
  Expect<Equal<z.output<typeof UserRequiredContactSchema>, { email: string; phone: string; displayName: string }>>,
  Expect<Equal<z.output<typeof UserWithCustomAttrsSchema>["id"], string>>,
  Expect<Equal<z.output<typeof UserWithCustomAttrsSchema>["avatarUrl"], string | null>>,
  Expect<Equal<z.output<typeof UserWithCustomAttrsSchema>[string], string | number | boolean>>,
  Expect<Equal<z.output<typeof UserWithSecuritySchema>["passwordUpdatedAt"], string>>,
  Expect<Equal<z.output<typeof UserWithSecuritySchema>["failedAttempts"], number>>,
  Expect<Equal<z.input<typeof UserWithSecuritySchema>["failedAttempts"], number | undefined>>,
  Expect<Equal<z.output<typeof RolePermissionMatrixSchema>, Record<ExpectedRole, ExpectedPermission[]>>>,
  Expect<
    Equal<
      z.output<
        typeof OrganizationTreeSchema
      >["workspaces"][number]["departments"][number]["teams"][number]["seats"][number]["quota"],
      { maxSeats: number; usedSeats: number; burstAllowed: boolean; overagePolicy: "block" | "warn" | "bill" }
    >
  >,
  Expect<Equal<z.output<typeof TeamHierarchyNodeSchema>, TeamHierarchyNode>>,
  Expect<
    Equal<
      z.output<typeof MfaChallengeSchema>,
      | { method: "totp"; code: string }
      | { method: "sms"; phone: string; code: string }
      | { method: "email_otp"; email: string; code: string }
      | { method: "webauthn"; credentialId: string; signature: string }
      | { method: "recovery"; backupCode: string }
    >
  >,
  Expect<Equal<z.output<typeof SsoConfigSchema>["provider"], "okta" | "google" | "azure_ad" | "saml">>,
  Expect<Equal<z.output<typeof UserListResponseSchema>["items"], z.output<typeof UserPublicDtoSchema>[]>>,
  Expect<
    Equal<
      zm.infer<typeof MiniUserSummarySchema>,
      { id: string; handle: string; role: "owner" | "admin" | "member" | "viewer"; active: boolean }
    >
  >,
  Expect<
    Equal<
      zm.output<typeof MiniSessionSchema>,
      { sessionId: string; user: zm.output<typeof MiniUserSummarySchema>; expiresAt: string }
    >
  >,
];

// 3. commerce.ts locks: 6-step .extend(), intersection, catchall, tuple, lazy, discriminatedUnion, mini
type _LockCommerce = [
  Expect<Equal<z.output<typeof PublishedProductSchema>["dimensionsCm"], [number, number, number, ...string[]]>>,
  Expect<Equal<z.input<typeof PublishedProductSchema>["csvTags"], string | undefined>>,
  Expect<Equal<z.output<typeof PublishedProductSchema>["csvTags"], string[] | undefined>>,
  Expect<Equal<z.infer<typeof PublishedProductSchema>, z.output<typeof PublishedProductSchema>>>,
  Expect<
    Equal<
      z.output<typeof ProductCardSchema>,
      {
        id: string;
        sku: string;
        slug: string;
        title: string;
        currency: ExpectedCurrency;
        unitPriceCents: number;
        status: "draft" | "review" | "published" | "discontinued";
      }
    >
  >,
  Expect<
    Equal<
      keyof z.output<typeof ProductCreateSchema>,
      Exclude<keyof z.output<typeof PublishedProductSchema>, "id" | "publishedAt" | "updatedAt" | "seoScore">
    >
  >,
  Expect<Equal<z.output<typeof ProductStrictUpdateSchema>, z.output<typeof ProductUpdateSchema>>>,
  Expect<
    Equal<
      z.output<typeof ProductRequiredPricingSchema>,
      { sku: string; currency: ExpectedCurrency; unitPriceCents: number }
    >
  >,
  Expect<
    Equal<
      z.output<typeof ProductWithSpecsIntersectionSchema>,
      z.output<typeof ProductCardSchema> & {
        warrantyMonths: number;
        manufacturerCode: string;
        certifications: string[];
      }
    >
  >,
  Expect<Equal<z.output<typeof ProductFlexibleRecordSchema>[string], string | number>>,
  Expect<Equal<z.output<typeof CategoryNodeSchema>, CategoryNode>>,
  Expect<
    Equal<
      z.output<typeof PricingMatrixSchema>,
      Partial<Record<ExpectedCurrency, { minQty: number; unitPriceCents: number; discountBps: number }[]>>
    >
  >,
  Expect<
    Equal<
      z.output<typeof DiscountRuleSchema>["kind"],
      "percentage" | "fixed_amount" | "buy_x_get_y" | "free_shipping" | "tiered_volume"
    >
  >,
  Expect<Equal<z.output<typeof ReviewSummarySchema>["histogram"], [number, number, number, number, number]>>,
  Expect<
    Equal<
      z.output<typeof OrderDetailSchema>["shipments"][number]["legs"][number]["checkpoints"][number],
      { timestamp: string; location: string; statusCode: string; description: string }
    >
  >,
  Expect<
    Equal<
      keyof z.output<typeof OrderSummarySchema>,
      "id" | "orderNumber" | "customerId" | "status" | "totals" | "placedAt"
    >
  >,
  Expect<
    Equal<
      keyof z.output<typeof OrderCreateInputSchema>,
      Exclude<
        keyof z.output<typeof OrderDetailSchema>,
        "id" | "orderNumber" | "status" | "shipments" | "placedAt" | "updatedAt"
      >
    >
  >,
  Expect<Equal<keyof z.output<typeof OrderPatchInputSchema>, "status" | "shippingAddress" | "metadata">>,
  Expect<Equal<zm.infer<typeof MiniCartItemSchema>, { sku: string; qty: number; unitPriceCents: number }>>,
  Expect<
    Equal<
      zm.infer<typeof MiniOrderSummarySchema>,
      {
        id: string;
        orderNumber: string;
        totalCents: number;
        items: { sku: string; qty: number; unitPriceCents: number }[];
      }
    >
  >,
];

// 4. billing.ts locks: 6-step ledger .extend(), 6-branch PaymentMethod, pipe input/output split, 6-level BillingAccount, mini
type _LockBilling = [
  Expect<Equal<z.input<typeof AuditedLedgerEntrySchema>["settledAt"], string | null | undefined>>,
  Expect<Equal<z.output<typeof AuditedLedgerEntrySchema>["settledAt"], Date | null>>,
  Expect<Equal<z.output<typeof AuditedLedgerEntrySchema>["auditHash"], string>>,
  Expect<Equal<z.output<typeof PaymentMethodSchema>["kind"], "card" | "sepa" | "ach" | "wire" | "wallet" | "crypto">>,
  Expect<Equal<z.input<typeof UsageEventSchema>["quantity"], string>>,
  Expect<Equal<z.output<typeof UsageEventSchema>["quantity"], number>>,
  Expect<Equal<z.infer<typeof InvoiceFullSchema>, z.output<typeof InvoiceFullSchema>>>,
  Expect<
    Equal<
      z.output<typeof InvoiceSummarySchema>,
      {
        id: string;
        invoiceNumber: string;
        status: "draft" | "open" | "paid" | "void" | "uncollectible";
        currency: ExpectedCurrency;
        totalCents: number;
        dueAt: string;
      }
    >
  >,
  Expect<
    Equal<
      keyof z.output<typeof InvoiceCreateInputSchema>,
      Exclude<keyof z.output<typeof InvoiceFullSchema>, "id" | "invoiceNumber" | "status" | "paidAt" | "pdfUrl">
    >
  >,
  Expect<Equal<z.input<typeof InvoicePatchInputSchema>["currency"], ExpectedCurrency | undefined>>,
  Expect<Equal<z.output<typeof BillingAccountSchema>["primaryContact"]["taxIds"], { type: string; value: string }[]>>,
  Expect<Equal<z.output<typeof BillingMetricMapSchema>, Record<"mrr" | "arr" | "nrr" | "churn" | "arpu", number>>>,
  Expect<Equal<zm.infer<typeof MiniMoneySchema>, { amountCents: number; currency: "USD" | "EUR" | "GBP" }>>,
  Expect<
    Equal<
      zm.infer<typeof MiniInvoiceSummarySchema>,
      {
        id: string;
        invoiceNumber: string;
        total: { amountCents: number; currency: "USD" | "EUR" | "GBP" };
        paid: boolean;
      }
    >
  >,
];

// 5. events.ts locks: 16-branch DomainEvent, 12-branch CommandMessage, nested unions, webhooks, mini
type DomainEventOut = z.output<typeof DomainEventSchema>;
type CommandMessageIn = z.input<typeof CommandMessageSchema>;
type CommandMessageOut = z.output<typeof CommandMessageSchema>;

type _LockEvents = [
  Expect<
    Equal<
      DomainEventOut["type"],
      | "user.created"
      | "user.updated"
      | "user.deleted"
      | "org.created"
      | "org.member_invited"
      | "org.role_changed"
      | "product.published"
      | "inventory.adjusted"
      | "cart.checked_out"
      | "order.placed"
      | "order.shipped"
      | "order.refunded"
      | "invoice.issued"
      | "invoice.paid"
      | "subscription.renewed"
      | "chargeback.opened"
    >
  >,
  Expect<
    Equal<
      Extract<DomainEventOut, { type: "user.created" }>["payload"],
      { user: z.output<typeof UserPublicDtoSchema>; source: "signup" | "invite" | "sso" }
    >
  >,
  Expect<
    Equal<
      Extract<DomainEventOut, { type: "invoice.paid" }>["payload"],
      { invoiceId: string; amountCents: number; paymentMethod: z.output<typeof PaymentMethodSchema> }
    >
  >,
  Expect<
    Equal<
      CommandMessageOut["kind"],
      | "send_email"
      | "send_sms"
      | "sync_search"
      | "rebuild_cache"
      | "capture_payment"
      | "issue_invoice"
      | "retry_webhook"
      | "reserve_stock"
      | "release_stock"
      | "generate_export"
      | "prune_sessions"
      | "evaluate_alert"
    >
  >,
  Expect<
    Equal<
      Extract<CommandMessageIn, { kind: "issue_invoice" }>,
      { kind: "issue_invoice"; subscriptionId: string; autoCharge?: boolean | undefined }
    >
  >,
  Expect<
    Equal<
      Extract<CommandMessageOut, { kind: "issue_invoice" }>,
      { kind: "issue_invoice"; subscriptionId: string; autoCharge: boolean }
    >
  >,
  Expect<Equal<z.output<typeof NotificationPayloadSchema>["channel"], "in_app" | "slack" | "email" | "push">>,
  Expect<
    Equal<
      z.output<typeof AnalyticsFilterUnionSchema>["op"],
      "eq" | "neq" | "contains" | "gt" | "gte" | "lt" | "lte" | "in" | "between"
    >
  >,
  Expect<
    Equal<
      z.output<typeof AggregationSpecSchema>["fn"],
      "count" | "count_distinct" | "sum" | "avg" | "min" | "max" | "percentile"
    >
  >,
  Expect<
    Equal<z.input<typeof AnalyticsQuerySchema>["granularity"], "minute" | "hour" | "day" | "week" | "month" | undefined>
  >,
  Expect<Equal<z.output<typeof AnalyticsQuerySchema>["granularity"], "minute" | "hour" | "day" | "week" | "month">>,
  Expect<Equal<z.output<typeof ChartSeriesSchema>, { seriesKey: string; points: [string, number][] }>>,
  Expect<
    Equal<
      keyof z.output<typeof WebhookCreateInputSchema>,
      Exclude<keyof z.output<typeof WebhookEndpointSchema>, "id" | "secret" | "createdAt">
    >
  >,
  Expect<Equal<z.input<typeof WebhookUpdateInputSchema>["enabled"], boolean | undefined>>,
  Expect<Equal<zm.infer<typeof MiniEventHeaderSchema>, { eventId: string; type: string; occurredAt: string }>>,
  Expect<
    Equal<zm.infer<typeof MiniMetricPointSchema>, { metric: string; value: number; tags: Record<string, string> }>
  >,
];

// 6. api-router.ts locks: generic procedure envelope, mapped RouterInputs / RouterOutputs
type _LockApiRouter = [
  Expect<Equal<z.output<typeof LoginProcedure.envelope>["ok"], true>>,
  Expect<Equal<z.output<typeof LoginProcedure.errorEnvelope>["ok"], false>>,
  Expect<Equal<z.input<typeof CodecRoundtripInputSchema>, { id: string; when: string; qty: string }>>,
  Expect<Equal<z.output<typeof CodecRoundtripInputSchema>, { id: number; when: Date; qty: number }>>,
  Expect<Equal<z.output<typeof CodecRoundtripOutputSchema>, { numericId: number; isoDate: string; qty: number }>>,
  Expect<Equal<AppRouterInputs["codec.roundtrip"], { id: string; when: string; qty: string }>>,
  Expect<Equal<AppRouterOutputs["codec.roundtrip"], { numericId: number; isoDate: string; qty: number }>>,
  Expect<Equal<AppRouterInputs["billing.recordUsage"]["quantity"], string>>,
  Expect<Equal<AppRouterOutputs["billing.recordUsage"]["totalQuantity"], number>>,
  Expect<Equal<AppRouterInputs["auth.login"]["rememberMe"], boolean | undefined>>,
  Expect<Equal<AppRouterOutputs["auth.login"]["mfaRequired"], boolean>>,
  Expect<Equal<AppRouterInputs["json.echo"], { payload: unknown }>>,
  Expect<Equal<AppRouterOutputs["json.echo"], { payload: JsonValue }>>,
];

// 7. extend-depth.ts locks: exact 12-step additive and key-overriding .extend() chains
type _LockExtendDepth = [
  Expect<Equal<z.infer<typeof Depth12Schema>, z.output<typeof Depth12Schema>>>,
  Expect<
    Equal<
      z.input<typeof Depth12Schema>,
      {
        id: string;
        f00: string;
        f01: number;
        opt01?: string | undefined;
        f02?: boolean | undefined;
        tag02: "a" | "b" | "c";
        f03: string[];
        code03: string;
        f04: { nested: number; flag: boolean };
        f05?: string | null | undefined;
        count05?: number | undefined;
        f06: Record<string, number>;
        role06: "owner" | "admin" | "member";
        f07: [string, number];
        memo07?: string | undefined;
        f08: string | number;
        active08: boolean;
        f09: string;
        score09: number;
        f10: { deep: { leaf: string } };
        f11: string;
        opt11?: boolean | undefined;
        f12: "v12";
        createdAt: string;
      }
    >
  >,
  Expect<
    Equal<
      z.output<typeof Depth12Schema>,
      {
        id: string;
        f00: string;
        f01: number;
        opt01?: string | undefined;
        f02: boolean;
        tag02: "a" | "b" | "c";
        f03: string[];
        code03: string;
        f04: { nested: number; flag: boolean };
        f05: string | null;
        count05: number;
        f06: Record<string, number>;
        role06: "owner" | "admin" | "member";
        f07: [string, number];
        memo07?: string | undefined;
        f08: string | number;
        active08: boolean;
        f09: string;
        score09: number;
        f10: { deep: { leaf: string } };
        f11: number;
        opt11?: boolean | undefined;
        f12: "v12";
        createdAt: string;
      }
    >
  >,
  Expect<
    Equal<
      z.output<typeof Depth12PickedSchema>,
      {
        id: string;
        f00: string;
        f04: { nested: number; flag: boolean };
        f10: { deep: { leaf: string } };
        f12: "v12";
      }
    >
  >,
  Expect<Equal<z.output<typeof Depth12StrictSchema>, z.output<typeof Depth12PickedSchema>>>,
  Expect<
    Equal<
      keyof z.output<typeof Depth12OmittedSchema>,
      Exclude<keyof z.output<typeof Depth12Schema>, "f03" | "f06" | "f11">
    >
  >,
  Expect<Equal<z.input<typeof Depth12PartialSchema>["f00"], string | undefined>>,
  Expect<Equal<z.output<typeof Depth12RequiredSchema>, { opt01: string; memo07: string; opt11: boolean }>>,
  Expect<
    Equal<
      z.output<typeof Override12Schema>,
      {
        shared: "final";
        k00: number;
        k01: string;
        k02: number;
        k03: boolean;
        k04: string;
        k05: number;
        k06: boolean;
        k07: string;
        k08: number;
        k09: boolean;
        k10: string;
        k11: number;
        k12: string;
      }
    >
  >,
  Expect<Equal<z.output<typeof Override12PickedSchema>, { shared: "final"; k00: number; k06: boolean; k12: string }>>,
  Expect<Equal<z.output<typeof Override12PartialSchema>["shared"], "final" | undefined>>,
];

// 8. Standalone readonly, prefault, exactOptional, nonoptional, brand exact equality locks
const ReadonlyContainerSchema = z.object({ a: z.string(), list: z.array(z.number()).readonly() }).readonly();
const PrefaultExactOptSchema = z.object({
  pref: z
    .string()
    .trim()
    .transform((s) => s.length)
    .prefault("hi"),
  exact: z.exactOptional(z.number()),
  opt: z.number().optional(),
  req: z.string().optional().nonoptional(),
});

type _LockExtraModifiers = [
  Expect<Equal<z.output<typeof ReadonlyContainerSchema>, Readonly<{ a: string; list: readonly number[] }>>>,
  Expect<Equal<Equal<z.output<typeof ReadonlyContainerSchema>, { a: string; list: number[] }>, false>>,
  Expect<
    Equal<
      z.input<typeof PrefaultExactOptSchema>,
      { pref?: string | undefined; exact?: number; opt?: number | undefined; req: string }
    >
  >,
  Expect<
    Equal<
      z.output<typeof PrefaultExactOptSchema>,
      { pref: number; exact?: number; opt?: number | undefined; req: string }
    >
  >,
];

// 9. PR 5b refine narrowing, wrapper covariance, and ZodCodec invariance locks
const NarrowedUnion = z.union([z.string(), z.number()]).refine((v): v is string => typeof v === "string");
const NarrowedUnknown = z.unknown().refine((v): v is { id: string } => typeof v === "object" && v !== null);
const RefinedStr = z.string().refine((v) => v.length > 0);
const RefinedStrChained = RefinedStr.min(1).optional();
const unionRefineCb: ((v: string) => v is "a") | ((v: string) => boolean) = (v: string) => v.length > 0;
const RefinedUnionCb = z.string().refine(unionRefineCb);
const ExtractedEnum = z.enum(["a", "b", "c"]).extract(["a", "b"]);
const ExcludedEnum = z.enum(["a", "b", "c"]).exclude(["c"]);

type _LockRefineAndVariance = [
  Expect<Equal<z.infer<typeof NarrowedUnion>, string>>,
  Expect<Equal<z.output<typeof NarrowedUnion>, string>>,
  Expect<Equal<z.input<typeof NarrowedUnion>, string | number>>,
  Expect<Equal<ReturnType<typeof NarrowedUnion.parse>, string>>,
  Expect<Equal<typeof NarrowedUnion._output, string>>,
  Expect<Equal<[typeof NarrowedUnion] extends [z.ZodType<string, string | number>] ? true : false, true>>,
  Expect<Equal<z.infer<typeof NarrowedUnknown>, { id: string }>>,
  Expect<Equal<z.output<typeof NarrowedUnknown>, { id: string }>>,
  Expect<Equal<z.input<typeof NarrowedUnknown>, unknown>>,
  Expect<Equal<ReturnType<typeof NarrowedUnknown.parse>, { id: string }>>,
  Expect<Equal<typeof RefinedStr, z.ZodString>>,
  Expect<Equal<z.output<typeof RefinedStrChained>, string | undefined>>,
  Expect<Equal<z.infer<typeof RefinedUnionCb>, string>>,
  Expect<Equal<z.input<typeof RefinedUnionCb>, string>>,
  Expect<Equal<z.output<typeof RefinedUnionCb>, string>>,
  Expect<Equal<z.ZodError<{ a: 1 }>["issues"], z.core.$ZodIssue[]>>,
  Expect<
    Equal<
      z.ZodSafeParseResult<{ a: 1 }>,
      { success: true; data: { a: 1 }; error?: never } | { success: false; data?: never; error: z.ZodError<{ a: 1 }> }
    >
  >,
  Expect<Equal<z.infer<typeof ExtractedEnum>, "a" | "b">>,
  Expect<Equal<z.input<typeof ExtractedEnum>, "a" | "b">>,
  Expect<Equal<z.infer<typeof ExcludedEnum>, "a" | "b">>,
  Expect<Equal<z.input<typeof ExcludedEnum>, "a" | "b">>,
  Expect<Equal<[z.ZodOptional<z.ZodType<"a">>] extends [z.ZodOptional<z.ZodType<string>>] ? true : false, true>>,
  // ZodCodec and $ZodCodecDef hit TS unmeasurable conditional-type variance probing (evaluating to true), while instantiated def.transform is strictly contravariant (false)
  Expect<
    Equal<
      [z.ZodCodec<z.ZodString, z.ZodNumber>["def"]["transform"]] extends [
        z.ZodCodec<z.ZodType<unknown>, z.ZodType<unknown>>["def"]["transform"],
      ]
        ? true
        : false,
      false
    >
  >,
  Expect<
    Equal<
      [z.ZodCodec<z.ZodString, z.ZodNumber>["def"]["reverseTransform"]] extends [
        z.ZodCodec<z.ZodType<unknown>, z.ZodType<unknown>>["def"]["reverseTransform"],
      ]
        ? true
        : false,
      false
    >
  >,
  Expect<
    Equal<
      [z.ZodCodec<z.ZodString, z.ZodNumber>] extends [z.ZodCodec<z.ZodType<unknown>, z.ZodType<unknown>>]
        ? true
        : false,
      true
    >
  >,
  Expect<
    Equal<
      [z.ZodCodec<z.ZodType<unknown>, z.ZodType<unknown>>] extends [z.ZodCodec<z.ZodString, z.ZodNumber>]
        ? true
        : false,
      false
    >
  >,
];

// 10. Bug #1 locks: dynamic Record shape .extend(), generic z.ZodObject<S>.extend(), instanceof.properties(), optional $ZodLooseShape
const DynamicRecordShape: Record<string, z.ZodString> = { x: z.string() };
const DynamicRecordExtended = z.object(DynamicRecordShape).extend({ a: z.number() });

function withId<S extends z.ZodRawShape>(schema: z.ZodObject<S>) {
  const extended = schema.extend({ id: z.string() });
  const idSchema: z.ZodString = extended.shape.id;
  return { extended, idSchema };
}
const WithIdAdded = withId(z.object({ name: z.string() }));
const WithIdOverridden = withId(z.object({ name: z.string(), id: z.number() }));
const readWithId = (v: z.infer<typeof WithIdOverridden.extended>): string => v.id;
const MapWithSize = z.instanceof(Map).properties({ size: z.number() });

type OptionalLooseShape = { a?: z.ZodString; b: z.ZodNumber };
type OptionalLooseOutput = z.core.$InferObjectOutput<OptionalLooseShape, {}>;
type OptionalLooseInput = z.core.$InferObjectInput<OptionalLooseShape, {}>;

type _LockBug1ExtendAndShape = [
  Expect<Equal<(typeof DynamicRecordExtended.shape)[string], z.ZodString>>,
  Expect<Equal<typeof DynamicRecordExtended.shape.a, z.ZodNumber>>,
  Expect<Equal<z.infer<typeof DynamicRecordExtended>, { [x: string]: string }>>,
  Expect<Equal<z.input<typeof DynamicRecordExtended>, { [x: string]: string }>>,
  Expect<Equal<z.infer<typeof WithIdAdded.extended>, { name: string; id: string }>>,
  Expect<Equal<z.infer<typeof WithIdOverridden.extended>, { name: string; id: string }>>,
  Expect<Equal<typeof WithIdOverridden.extended.shape.id, z.ZodString>>,
  Expect<Equal<ReturnType<typeof readWithId>, string>>,
  Expect<Equal<z.infer<typeof MapWithSize>, Map<unknown, unknown> & { size: number }>>,
  Expect<Equal<z.input<typeof MapWithSize>, Map<unknown, unknown> & { size: number }>>,
  Expect<Equal<OptionalLooseOutput, { a?: unknown; b: number }>>,
  Expect<Equal<OptionalLooseInput, { a?: unknown; b: number }>>,
];

// 11. PR 5c single-pass WriteableExtend and FlatPick locks
const ChainedRecordExtended = z
  .object(DynamicRecordShape)
  .extend({ a: z.string(), b: z.boolean() })
  .extend({ a: z.number() });
const ConstExtended = z.object({ a: z.string() }).extend({ b: z.number() } as const);
const ConstSafeExtended = z.object({ a: z.string() }).safeExtend({ a: z.literal("ok"), b: z.number() } as const);

type ReadonlyOptShape = { readonly a: z.ZodString; b?: z.ZodNumber; readonly c?: z.ZodBoolean };
const ReadonlyOptObj = z.object({
  a: z.string(),
  b: z.number(),
  c: z.boolean(),
}) as unknown as z.ZodObject<ReadonlyOptShape>;
const ReadonlyOptPicked = ReadonlyOptObj.pick({ a: true, b: true });
const ReadonlyOptOmitted = ReadonlyOptObj.omit({ c: true });

type MiniReadonlyOptShape = { readonly a: zm.ZodMiniString; b?: zm.ZodMiniNumber; readonly c?: zm.ZodMiniBoolean };
const MiniReadonlyOptObj = zm.object({
  a: zm.string(),
  b: zm.number(),
  c: zm.boolean(),
}) as unknown as zm.ZodMiniObject<MiniReadonlyOptShape>;
const MiniReadonlyOptPicked = zm.pick(MiniReadonlyOptObj, { a: true, b: true });
const MiniReadonlyOptOmitted = zm.omit(MiniReadonlyOptObj, { c: true });

const ClassicRecordWithAShape: Record<string, z.ZodString> = { a: z.string(), x: z.string() };
const MiniRecordWithAShape: Record<string, zm.ZodMiniString> = { a: zm.string(), x: zm.string() };
const ClassicRecordPicked = z.object(ClassicRecordWithAShape).pick({ a: true });
const MiniRecordPicked = zm.pick(zm.object(MiniRecordWithAShape), { a: true });

enum NumericLockEnum {
  Zero = 0,
  One = 1,
  Two = 2,
}
const NumericEnumExtracted = z.enum(NumericLockEnum).extract(["Zero", "One"]);
const NumericEnumExcluded = z.enum(NumericLockEnum).exclude(["Two"]);

const GenericEnumLike: z.core.util.EnumLike = { a: "a", b: 2 };
const EnumLikeExtracted = z.enum(GenericEnumLike).extract(["a"]);
const EnumLikeExcluded = z.enum(GenericEnumLike).exclude(["b"]);

const MiniOptRecordShape: Record<string, zm.ZodMiniOptional<zm.ZodMiniString>> = { a: zm.optional(zm.string()) };
const MiniOptRecordRequired = zm.required(zm.object(MiniOptRecordShape), { a: true });

function wrapIn<T extends z.core.$ZodType>(schema: T): z.ZodType<z.input<T>, z.input<T>> {
  return z.input(schema);
}
function wrapOut<T extends z.core.$ZodType>(schema: T): z.ZodType<z.output<T>, z.output<T>> {
  return z.output(schema);
}
function miniWrapIn<T extends z.core.$ZodType>(schema: T): zm.ZodMiniType<zm.input<T>, zm.input<T>> {
  return zm.input(schema);
}
function miniWrapOut<T extends z.core.$ZodType>(schema: T): zm.ZodMiniType<zm.output<T>, zm.output<T>> {
  return zm.output(schema);
}

const StrNumCodec = z.codec(z.string(), z.number(), { decode: Number, encode: String });
const WrappedIn = wrapIn(StrNumCodec);
const WrappedOut = wrapOut(StrNumCodec);
const MiniWrappedIn = miniWrapIn(StrNumCodec);
const MiniWrappedOut = miniWrapOut(StrNumCodec);

type UnionConfigObjectOut = z.core.$InferObjectOutput<{ a: z.ZodString }, (z.core.$strip | z.core.$loose)["out"]>;
type UnionConfigObjectInfer = z.infer<z.ZodObject<{ a: z.ZodString }, z.core.$strip | z.core.$loose>>;

const ContextualPipeTransform = z.string().pipe(z.transform((v) => v.toUpperCase()));

type _LockPR5cObjectAndEnum = [
  Expect<
    Equal<
      z.core.util.Extend<{ readonly a: string }, { readonly b: number }>,
      { readonly a: string; readonly b: number }
    >
  >,
  Expect<
    Equal<
      z.core.util.Extend<{ readonly a: string; readonly c: boolean }, { readonly a: number }>,
      { readonly c: boolean; readonly a: number }
    >
  >,
  Expect<
    Equal<
      z.core.util.Extend<{ readonly a: string }, z.core.util.Writeable<{ readonly b: number }>>,
      { readonly a: string; b: number }
    >
  >,
  Expect<
    Equal<
      z.core.util.Extend<{ readonly a: string; readonly c: boolean }, z.core.util.Writeable<{ readonly a: number }>>,
      { readonly c: boolean; a: number }
    >
  >,
  Expect<
    Equal<
      z.core.util.FlatPick<{ readonly a: string; b?: number; c: boolean }, "a" | "b">,
      { readonly a: string; b?: number }
    >
  >,
  Expect<Equal<z.core.util.ToEnum<"a" | "b">, { a: "a"; b: "b" }>>,
  Expect<Equal<typeof ConstExtended.shape, { a: z.ZodString; b: z.ZodNumber }>>,
  Expect<Equal<typeof ConstSafeExtended.shape, { a: z.ZodLiteral<"ok">; b: z.ZodNumber }>>,
  Expect<Equal<(typeof ChainedRecordExtended.shape)[string], z.ZodString>>,
  Expect<Equal<typeof ChainedRecordExtended.shape.a, z.ZodNumber>>,
  Expect<Equal<typeof ChainedRecordExtended.shape.b, z.ZodBoolean>>,
  Expect<Equal<typeof ReadonlyOptPicked.shape, { readonly a: z.ZodString; b?: z.ZodNumber }>>,
  Expect<Equal<typeof ReadonlyOptOmitted.shape, { readonly a: z.ZodString; b?: z.ZodNumber }>>,
  Expect<Equal<typeof MiniReadonlyOptPicked.shape, { readonly a: zm.ZodMiniString; b?: zm.ZodMiniNumber }>>,
  Expect<Equal<typeof MiniReadonlyOptOmitted.shape, { readonly a: zm.ZodMiniString; b?: zm.ZodMiniNumber }>>,
  Expect<Equal<typeof ClassicRecordPicked.shape, { a: z.ZodString }>>,
  Expect<Equal<typeof MiniRecordPicked.shape, { a: zm.ZodMiniString }>>,
  Expect<Equal<z.infer<typeof ClassicRecordPicked>, { a: string }>>,
  Expect<Equal<zm.infer<typeof MiniRecordPicked>, { a: string }>>,
  Expect<Equal<z.infer<typeof ClassicRecordPicked>, zm.infer<typeof MiniRecordPicked>>>,
  Expect<
    Equal<typeof NumericEnumExtracted.enum, { readonly Zero: NumericLockEnum.Zero; readonly One: NumericLockEnum.One }>
  >,
  Expect<
    Equal<typeof NumericEnumExcluded.enum, { readonly Zero: NumericLockEnum.Zero; readonly One: NumericLockEnum.One }>
  >,
  Expect<Equal<z.infer<typeof NumericEnumExtracted>, NumericLockEnum.Zero | NumericLockEnum.One>>,
  Expect<Equal<z.infer<typeof NumericEnumExcluded>, NumericLockEnum.Zero | NumericLockEnum.One>>,
  Expect<Equal<typeof EnumLikeExtracted.enum, { a: z.core.util.EnumValue }>>,
  Expect<Equal<typeof EnumLikeExtracted.enum, z.core.util.Flatten<Pick<z.core.util.EnumLike, "a">>>>,
  Expect<Equal<typeof EnumLikeExcluded.enum, { readonly [x: string]: z.core.util.EnumValue }>>,
  Expect<Equal<z.infer<typeof EnumLikeExtracted>, z.core.util.EnumValue>>,
  Expect<Equal<z.infer<typeof EnumLikeExcluded>, z.core.util.EnumValue>>,
  Expect<Equal<typeof MiniOptRecordRequired.shape.a, zm.ZodMiniNonOptional<zm.ZodMiniOptional<zm.ZodMiniString>>>>,
  Expect<Equal<(typeof MiniOptRecordRequired.shape)[string], zm.ZodMiniOptional<zm.ZodMiniString>>>,
  Expect<Equal<typeof WrappedIn, z.ZodType<string, string>>>,
  Expect<Equal<typeof WrappedOut, z.ZodType<number, number>>>,
  Expect<Equal<typeof MiniWrappedIn, zm.ZodMiniType<string, string>>>,
  Expect<Equal<typeof MiniWrappedOut, zm.ZodMiniType<number, number>>>,
  Expect<Equal<UnionConfigObjectOut, { a: string } | { [x: string]: unknown; a: string }>>,
  Expect<Equal<UnionConfigObjectInfer, { a: string } | { [x: string]: unknown; a: string }>>,
  Expect<Equal<z.input<typeof ContextualPipeTransform>, string>>,
  Expect<Equal<z.output<typeof ContextualPipeTransform>, string>>,
];

// 12. FlatPick explicit depth-limit & edge-case guards (N=52 strictly above both O(2^N)@18 and 2-frame@47 cliffs)
const WideObj54 = z.object({
  k00: z.string(),
  k01: z.string(),
  k02: z.string(),
  k03: z.string(),
  k04: z.string(),
  k05: z.string(),
  k06: z.string(),
  k07: z.string(),
  k08: z.string(),
  k09: z.string(),
  k10: z.string(),
  k11: z.string(),
  k12: z.string(),
  k13: z.string(),
  k14: z.string(),
  k15: z.string(),
  k16: z.string(),
  k17: z.string(),
  k18: z.string(),
  k19: z.string(),
  k20: z.string(),
  k21: z.string(),
  k22: z.string(),
  k23: z.string(),
  k24: z.string(),
  k25: z.string(),
  k26: z.string(),
  k27: z.string(),
  k28: z.string(),
  k29: z.string(),
  k30: z.string(),
  k31: z.string(),
  k32: z.string(),
  k33: z.string(),
  k34: z.string(),
  k35: z.string(),
  k36: z.string(),
  k37: z.string(),
  k38: z.string(),
  k39: z.string(),
  k40: z.string(),
  k41: z.string(),
  k42: z.string(),
  k43: z.string(),
  k44: z.string(),
  k45: z.string(),
  k46: z.string(),
  k47: z.string(),
  k48: z.string(),
  k49: z.string(),
  k50: z.string(),
  k51: z.string(),
  k52: z.string(),
  k53: z.string(),
});
const ClassicOmit52 = WideObj54.omit({ k00: true })
  .omit({ k01: true })
  .omit({ k02: true })
  .omit({ k03: true })
  .omit({ k04: true })
  .omit({ k05: true })
  .omit({ k06: true })
  .omit({ k07: true })
  .omit({ k08: true })
  .omit({ k09: true })
  .omit({ k10: true })
  .omit({ k11: true })
  .omit({ k12: true })
  .omit({ k13: true })
  .omit({ k14: true })
  .omit({ k15: true })
  .omit({ k16: true })
  .omit({ k17: true })
  .omit({ k18: true })
  .omit({ k19: true })
  .omit({ k20: true })
  .omit({ k21: true })
  .omit({ k22: true })
  .omit({ k23: true })
  .omit({ k24: true })
  .omit({ k25: true })
  .omit({ k26: true })
  .omit({ k27: true })
  .omit({ k28: true })
  .omit({ k29: true })
  .omit({ k30: true })
  .omit({ k31: true })
  .omit({ k32: true })
  .omit({ k33: true })
  .omit({ k34: true })
  .omit({ k35: true })
  .omit({ k36: true })
  .omit({ k37: true })
  .omit({ k38: true })
  .omit({ k39: true })
  .omit({ k40: true })
  .omit({ k41: true })
  .omit({ k42: true })
  .omit({ k43: true })
  .omit({ k44: true })
  .omit({ k45: true })
  .omit({ k46: true })
  .omit({ k47: true })
  .omit({ k48: true })
  .omit({ k49: true })
  .omit({ k50: true })
  .omit({ k51: true });

const ClassicPickBase = z.object({ a: z.string(), b: z.number(), c: z.boolean() });
const ClassicPick52 = ClassicPickBase.pick({ a: true, b: true })
  .pick({ a: true, b: true })
  .pick({ a: true, b: true })
  .pick({ a: true, b: true })
  .pick({ a: true, b: true })
  .pick({ a: true, b: true })
  .pick({ a: true, b: true })
  .pick({ a: true, b: true })
  .pick({ a: true, b: true })
  .pick({ a: true, b: true })
  .pick({ a: true, b: true })
  .pick({ a: true, b: true })
  .pick({ a: true, b: true })
  .pick({ a: true, b: true })
  .pick({ a: true, b: true })
  .pick({ a: true, b: true })
  .pick({ a: true, b: true })
  .pick({ a: true, b: true })
  .pick({ a: true, b: true })
  .pick({ a: true, b: true })
  .pick({ a: true, b: true })
  .pick({ a: true, b: true })
  .pick({ a: true, b: true })
  .pick({ a: true, b: true })
  .pick({ a: true, b: true })
  .pick({ a: true, b: true })
  .pick({ a: true, b: true })
  .pick({ a: true, b: true })
  .pick({ a: true, b: true })
  .pick({ a: true, b: true })
  .pick({ a: true, b: true })
  .pick({ a: true, b: true })
  .pick({ a: true, b: true })
  .pick({ a: true, b: true })
  .pick({ a: true, b: true })
  .pick({ a: true, b: true })
  .pick({ a: true, b: true })
  .pick({ a: true, b: true })
  .pick({ a: true, b: true })
  .pick({ a: true, b: true })
  .pick({ a: true, b: true })
  .pick({ a: true, b: true })
  .pick({ a: true, b: true })
  .pick({ a: true, b: true })
  .pick({ a: true, b: true })
  .pick({ a: true, b: true })
  .pick({ a: true, b: true })
  .pick({ a: true, b: true })
  .pick({ a: true, b: true })
  .pick({ a: true, b: true })
  .pick({ a: true, b: true })
  .pick({ a: true, b: true });

const MiniWide26 = zm.object({
  m00: zm.string(),
  m01: zm.string(),
  m02: zm.string(),
  m03: zm.string(),
  m04: zm.string(),
  m05: zm.string(),
  m06: zm.string(),
  m07: zm.string(),
  m08: zm.string(),
  m09: zm.string(),
  m10: zm.string(),
  m11: zm.string(),
  m12: zm.string(),
  m13: zm.string(),
  m14: zm.string(),
  m15: zm.string(),
  m16: zm.string(),
  m17: zm.string(),
  m18: zm.string(),
  m19: zm.string(),
  m20: zm.string(),
  m21: zm.string(),
  m22: zm.string(),
  m23: zm.string(),
  m24: zm.string(),
  m25: zm.string(),
});
const mo01 = zm.omit(MiniWide26, { m00: true });
const mo02 = zm.omit(mo01, { m01: true });
const mo03 = zm.omit(mo02, { m02: true });
const mo04 = zm.omit(mo03, { m03: true });
const mo05 = zm.omit(mo04, { m04: true });
const mo06 = zm.omit(mo05, { m05: true });
const mo07 = zm.omit(mo06, { m06: true });
const mo08 = zm.omit(mo07, { m07: true });
const mo09 = zm.omit(mo08, { m08: true });
const mo10 = zm.omit(mo09, { m09: true });
const mo11 = zm.omit(mo10, { m10: true });
const mo12 = zm.omit(mo11, { m11: true });
const mo13 = zm.omit(mo12, { m12: true });
const mo14 = zm.omit(mo13, { m13: true });
const mo15 = zm.omit(mo14, { m14: true });
const mo16 = zm.omit(mo15, { m15: true });
const mo17 = zm.omit(mo16, { m16: true });
const mo18 = zm.omit(mo17, { m17: true });
const mo19 = zm.omit(mo18, { m18: true });
const mo20 = zm.omit(mo19, { m19: true });
const mo21 = zm.omit(mo20, { m20: true });
const mo22 = zm.omit(mo21, { m21: true });
const mo23 = zm.omit(mo22, { m22: true });
const MiniOmit24 = zm.omit(mo23, { m23: true });

const MiniPickBase = zm.object({ a: zm.string(), b: zm.number(), c: zm.boolean() });
const mp01 = zm.pick(MiniPickBase, { a: true, b: true });
const mp02 = zm.pick(mp01, { a: true, b: true });
const mp03 = zm.pick(mp02, { a: true, b: true });
const mp04 = zm.pick(mp03, { a: true, b: true });
const mp05 = zm.pick(mp04, { a: true, b: true });
const mp06 = zm.pick(mp05, { a: true, b: true });
const mp07 = zm.pick(mp06, { a: true, b: true });
const mp08 = zm.pick(mp07, { a: true, b: true });
const mp09 = zm.pick(mp08, { a: true, b: true });
const mp10 = zm.pick(mp09, { a: true, b: true });
const mp11 = zm.pick(mp10, { a: true, b: true });
const mp12 = zm.pick(mp11, { a: true, b: true });
const mp13 = zm.pick(mp12, { a: true, b: true });
const mp14 = zm.pick(mp13, { a: true, b: true });
const mp15 = zm.pick(mp14, { a: true, b: true });
const mp16 = zm.pick(mp15, { a: true, b: true });
const mp17 = zm.pick(mp16, { a: true, b: true });
const mp18 = zm.pick(mp17, { a: true, b: true });
const mp19 = zm.pick(mp18, { a: true, b: true });
const mp20 = zm.pick(mp19, { a: true, b: true });
const mp21 = zm.pick(mp20, { a: true, b: true });
const mp22 = zm.pick(mp21, { a: true, b: true });
const mp23 = zm.pick(mp22, { a: true, b: true });
const mp24 = zm.pick(mp23, { a: true, b: true });
const mp25 = zm.pick(mp24, { a: true, b: true });
const mp26 = zm.pick(mp25, { a: true, b: true });
const mp27 = zm.pick(mp26, { a: true, b: true });
const mp28 = zm.pick(mp27, { a: true, b: true });
const mp29 = zm.pick(mp28, { a: true, b: true });
const mp30 = zm.pick(mp29, { a: true, b: true });
const mp31 = zm.pick(mp30, { a: true, b: true });
const mp32 = zm.pick(mp31, { a: true, b: true });
const mp33 = zm.pick(mp32, { a: true, b: true });
const mp34 = zm.pick(mp33, { a: true, b: true });
const mp35 = zm.pick(mp34, { a: true, b: true });
const mp36 = zm.pick(mp35, { a: true, b: true });
const mp37 = zm.pick(mp36, { a: true, b: true });
const mp38 = zm.pick(mp37, { a: true, b: true });
const mp39 = zm.pick(mp38, { a: true, b: true });
const mp40 = zm.pick(mp39, { a: true, b: true });
const mp41 = zm.pick(mp40, { a: true, b: true });
const mp42 = zm.pick(mp41, { a: true, b: true });
const mp43 = zm.pick(mp42, { a: true, b: true });
const mp44 = zm.pick(mp43, { a: true, b: true });
const mp45 = zm.pick(mp44, { a: true, b: true });
const mp46 = zm.pick(mp45, { a: true, b: true });
const mp47 = zm.pick(mp46, { a: true, b: true });
const mp48 = zm.pick(mp47, { a: true, b: true });
const mp49 = zm.pick(mp48, { a: true, b: true });
const mp50 = zm.pick(mp49, { a: true, b: true });
const mp51 = zm.pick(mp50, { a: true, b: true });
const MiniPick52 = zm.pick(mp51, { a: true, b: true });

// 16 interleaved (.extend + .omit + .pick) rounds = 48 ops (old Flatten<Pick/Omit> hits TS2589 at round 9)
const Interleaved16 = z
  .object({ base: z.string(), drop00: z.boolean() })
  .extend({ a00: z.number(), tmp: z.string() })
  .omit({ drop00: true })
  .pick({ base: true, a00: true })
  .extend({ a01: z.number(), tmp: z.string() })
  .omit({ a00: true })
  .pick({ base: true, a01: true })
  .extend({ a02: z.number(), tmp: z.string() })
  .omit({ a01: true })
  .pick({ base: true, a02: true })
  .extend({ a03: z.number(), tmp: z.string() })
  .omit({ a02: true })
  .pick({ base: true, a03: true })
  .extend({ a04: z.number(), tmp: z.string() })
  .omit({ a03: true })
  .pick({ base: true, a04: true })
  .extend({ a05: z.number(), tmp: z.string() })
  .omit({ a04: true })
  .pick({ base: true, a05: true })
  .extend({ a06: z.number(), tmp: z.string() })
  .omit({ a05: true })
  .pick({ base: true, a06: true })
  .extend({ a07: z.number(), tmp: z.string() })
  .omit({ a06: true })
  .pick({ base: true, a07: true })
  .extend({ a08: z.number(), tmp: z.string() })
  .omit({ a07: true })
  .pick({ base: true, a08: true })
  .extend({ a09: z.number(), tmp: z.string() })
  .omit({ a08: true })
  .pick({ base: true, a09: true })
  .extend({ a10: z.number(), tmp: z.string() })
  .omit({ a09: true })
  .pick({ base: true, a10: true })
  .extend({ a11: z.number(), tmp: z.string() })
  .omit({ a10: true })
  .pick({ base: true, a11: true })
  .extend({ a12: z.number(), tmp: z.string() })
  .omit({ a11: true })
  .pick({ base: true, a12: true })
  .extend({ a13: z.number(), tmp: z.string() })
  .omit({ a12: true })
  .pick({ base: true, a13: true })
  .extend({ a14: z.number(), tmp: z.string() })
  .omit({ a13: true })
  .pick({ base: true, a14: true })
  .extend({ a15: z.number(), tmp: z.string() })
  .omit({ a14: true })
  .pick({ base: true, a15: true });

// recursive getter shapes across extend/omit/pick and self-omit getter
const RecDepthNode = z.object({
  id: z.string(),
  extra: z.number(),
  get next() {
    return RecDepthNode.optional();
  },
});
const RecDepthEdited = RecDepthNode.extend({ tag: z.boolean() })
  .omit({ extra: true })
  .pick({ id: true, tag: true, next: true });
const RecSelfOmit = z.object({
  a: z.string(),
  b: z.number(),
  get child() {
    return RecSelfOmit.omit({ b: true }).optional();
  },
});

const WideEnum54 = z.enum([
  "e00",
  "e01",
  "e02",
  "e03",
  "e04",
  "e05",
  "e06",
  "e07",
  "e08",
  "e09",
  "e10",
  "e11",
  "e12",
  "e13",
  "e14",
  "e15",
  "e16",
  "e17",
  "e18",
  "e19",
  "e20",
  "e21",
  "e22",
  "e23",
  "e24",
  "e25",
  "e26",
  "e27",
  "e28",
  "e29",
  "e30",
  "e31",
  "e32",
  "e33",
  "e34",
  "e35",
  "e36",
  "e37",
  "e38",
  "e39",
  "e40",
  "e41",
  "e42",
  "e43",
  "e44",
  "e45",
  "e46",
  "e47",
  "e48",
  "e49",
  "e50",
  "e51",
  "e52",
  "e53",
]);
const EnumExclude52 = WideEnum54.exclude(["e00"])
  .exclude(["e01"])
  .exclude(["e02"])
  .exclude(["e03"])
  .exclude(["e04"])
  .exclude(["e05"])
  .exclude(["e06"])
  .exclude(["e07"])
  .exclude(["e08"])
  .exclude(["e09"])
  .exclude(["e10"])
  .exclude(["e11"])
  .exclude(["e12"])
  .exclude(["e13"])
  .exclude(["e14"])
  .exclude(["e15"])
  .exclude(["e16"])
  .exclude(["e17"])
  .exclude(["e18"])
  .exclude(["e19"])
  .exclude(["e20"])
  .exclude(["e21"])
  .exclude(["e22"])
  .exclude(["e23"])
  .exclude(["e24"])
  .exclude(["e25"])
  .exclude(["e26"])
  .exclude(["e27"])
  .exclude(["e28"])
  .exclude(["e29"])
  .exclude(["e30"])
  .exclude(["e31"])
  .exclude(["e32"])
  .exclude(["e33"])
  .exclude(["e34"])
  .exclude(["e35"])
  .exclude(["e36"])
  .exclude(["e37"])
  .exclude(["e38"])
  .exclude(["e39"])
  .exclude(["e40"])
  .exclude(["e41"])
  .exclude(["e42"])
  .exclude(["e43"])
  .exclude(["e44"])
  .exclude(["e45"])
  .exclude(["e46"])
  .exclude(["e47"])
  .exclude(["e48"])
  .exclude(["e49"])
  .exclude(["e50"])
  .exclude(["e51"]);

const WideEnum100 = z.enum([
  "w00",
  "w01",
  "w02",
  "w03",
  "w04",
  "w05",
  "w06",
  "w07",
  "w08",
  "w09",
  "w10",
  "w11",
  "w12",
  "w13",
  "w14",
  "w15",
  "w16",
  "w17",
  "w18",
  "w19",
  "w20",
  "w21",
  "w22",
  "w23",
  "w24",
  "w25",
  "w26",
  "w27",
  "w28",
  "w29",
  "w30",
  "w31",
  "w32",
  "w33",
  "w34",
  "w35",
  "w36",
  "w37",
  "w38",
  "w39",
  "w40",
  "w41",
  "w42",
  "w43",
  "w44",
  "w45",
  "w46",
  "w47",
  "w48",
  "w49",
  "w50",
  "w51",
  "w52",
  "w53",
  "w54",
  "w55",
  "w56",
  "w57",
  "w58",
  "w59",
  "w60",
  "w61",
  "w62",
  "w63",
  "w64",
  "w65",
  "w66",
  "w67",
  "w68",
  "w69",
  "w70",
  "w71",
  "w72",
  "w73",
  "w74",
  "w75",
  "w76",
  "w77",
  "w78",
  "w79",
  "w80",
  "w81",
  "w82",
  "w83",
  "w84",
  "w85",
  "w86",
  "w87",
  "w88",
  "w89",
  "w90",
  "w91",
  "w92",
  "w93",
  "w94",
  "w95",
  "w96",
  "w97",
  "w98",
  "w99",
]);
const WideEnum100Extracted = WideEnum100.exclude(["w00"]).extract(["w01", "w99"]);

// deferred generic FlatPick x 52 (catches both O(2^N)@20 and 2-frame@49 regressions)
type FP4<T, K extends keyof T> = z.core.util.FlatPick<
  z.core.util.FlatPick<z.core.util.FlatPick<z.core.util.FlatPick<T, K>, K>, K>,
  K
>;
type FP16<T, K extends keyof T> = FP4<FP4<FP4<FP4<T, K>, K>, K>, K>;
type FP52<T, K extends keyof T> = FP4<FP16<FP16<FP16<T, K>, K>, K>, K>;
function readDeferredFlatPick52<T extends { a: string; b: number; c: boolean }>(v: FP52<T, "a" | "b">): string {
  return v.a;
}

type _LockFlatPickDepthGuard = [
  Expect<Equal<z.infer<typeof ClassicOmit52>, { k52: string; k53: string }>>,
  Expect<Equal<z.infer<typeof ClassicPick52>, { a: string; b: number }>>,
  Expect<Equal<zm.infer<typeof MiniOmit24>, { m24: string; m25: string }>>,
  Expect<Equal<zm.infer<typeof MiniPick52>, { a: string; b: number }>>,
  Expect<Equal<z.infer<typeof Interleaved16>, { base: string; a15: number }>>,
  Expect<Equal<keyof z.infer<typeof RecDepthEdited>, "id" | "tag" | "next">>,
  Expect<Equal<keyof z.infer<typeof RecSelfOmit>, "a" | "b" | "child">>,
  Expect<Equal<z.infer<typeof EnumExclude52>, "e52" | "e53">>,
  Expect<Equal<z.infer<typeof WideEnum100Extracted>, "w01" | "w99">>,
  Expect<Equal<FP52<{ a: string; b: number; c: boolean }, "a" | "b">, { a: string; b: number }>>,
  Expect<Equal<ReturnType<typeof readDeferredFlatPick52>, string>>,
  Expect<Equal<z.core.util.FlatPick<{ a: string; b: number }, never>, {}>>,
  Expect<Equal<z.core.util.FlatPick<never, never>, {}>>,
  Expect<Equal<z.core.util.FlatPick<any, "a">, { a: any }>>,
  Expect<
    Equal<z.core.util.FlatPick<{ a: string; b: number } | { a: number; c: boolean }, "a">, { a: string | number }>
  >,
];

// 14. Multi-param tuple inference locks (N=60 optional/partial/mixed previously hit TS2589 at N=47)
type Repeat60<T> = [
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
];
type Repeat50<T> = [
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
  T,
];
type Repeat10<T> = [T, T, T, T, T, T, T, T, T, T];
type Repeat60Opt<T> = Partial<Repeat60<T>>;
type Repeat50Opt<T> = Partial<Repeat50<T>>;

const TupleReq60 = z.tuple(Array.from({ length: 60 }, () => z.string()) as unknown as Repeat60<z.ZodString>);
const TupleOpt60 = z.tuple(
  Array.from({ length: 60 }, () => z.string().optional()) as unknown as Repeat60<z.ZodOptional<z.ZodString>>
);
const TuplePartial60 = TupleReq60.partial();
const MiniTuplePartial60 = zm.partial(
  zm.tuple(Array.from({ length: 60 }, () => zm.string()) as unknown as Repeat60<zm.ZodMiniString<string>>)
);
const TupleMixed60 = z.tuple([
  ...Array.from({ length: 10 }, () => z.number()),
  ...Array.from({ length: 50 }, () => z.string().optional()),
] as unknown as [...Repeat10<z.ZodNumber>, ...Repeat50<z.ZodOptional<z.ZodString>>]);
const TupleMixedMod = z.tuple(
  [z.string(), z.number().default(1), z.boolean().prefault(true), z.string().optional(), z.number().optional()],
  z.bigint()
);
const TupleOptBeforeReq = z.tuple([z.string().optional(), z.number()]);

type _LockMultiParamTuple = [
  Expect<Equal<z.output<typeof TupleReq60>, Repeat60<string>>>,
  Expect<Equal<z.input<typeof TupleReq60>, Repeat60<string>>>,
  Expect<Equal<z.output<typeof TupleOpt60>, Repeat60Opt<string | undefined>>>,
  Expect<Equal<z.input<typeof TupleOpt60>, Repeat60Opt<string | undefined>>>,
  Expect<Equal<z.output<typeof TuplePartial60>, Repeat60Opt<string | undefined>>>,
  Expect<Equal<z.input<typeof TuplePartial60>, Repeat60Opt<string | undefined>>>,
  Expect<Equal<zm.output<typeof MiniTuplePartial60>, Repeat60Opt<string | undefined>>>,
  Expect<Equal<zm.input<typeof MiniTuplePartial60>, Repeat60Opt<string | undefined>>>,
  Expect<Equal<z.output<typeof TupleMixed60>, [...Repeat10<number>, ...Repeat50Opt<string | undefined>]>>,
  Expect<Equal<z.input<typeof TupleMixed60>, [...Repeat10<number>, ...Repeat50Opt<string | undefined>]>>,
  Expect<
    Equal<
      z.output<typeof TupleMixedMod>,
      [string, number, boolean, (string | undefined)?, (number | undefined)?, ...bigint[]]
    >
  >,
  Expect<
    Equal<
      z.input<typeof TupleMixedMod>,
      [string, (number | undefined)?, (boolean | undefined)?, (string | undefined)?, (number | undefined)?, ...bigint[]]
    >
  >,
  Expect<Equal<z.output<typeof TupleOptBeforeReq>, [string | undefined, number]>>,
  Expect<Equal<z.input<typeof TupleOptBeforeReq>, [string | undefined, number]>>,
  // empty, readonly, open-array default, union-rest, exactOptional, any, and never parity
  Expect<Equal<z.core.$InferTupleOutputType<readonly [z.ZodString, z.ZodNumber], null>, [string, number]>>,
  Expect<Equal<z.core.$InferTupleOutputType<readonly z.core.$ZodType[], z.core.$ZodType | null>, unknown[] | []>>,
  Expect<
    Equal<z.core.$InferTupleInputType<[z.ZodString, z.core.$ZodExactOptional<z.ZodNumber>], null>, [string, number?]>
  >,
  Expect<
    Equal<
      z.core.$InferTupleOutputType<[z.ZodString] | [z.ZodNumber, z.ZodOptional<z.ZodBoolean>], null>,
      [string] | [number, (boolean | undefined)?]
    >
  >,
  Expect<
    Equal<
      z.core.$InferTupleInputType<[any, z.ZodOptional<z.ZodString>], null>,
      [any?, (string | undefined)?] | [any, (string | undefined)?]
    >
  >,
  Expect<
    Equal<z.core.$InferTupleInputType<[never, z.ZodOptional<z.ZodString>], null>, [never?, (string | undefined)?]>
  >,
];

// Audit blind-spot locks: DeepPartial (classic & mini), _ZodGlobalMeta, error formatters, toJSONSchema/fromJSONSchema, SafeParseResult
const DeepPartialSrc = z.object({
  id: z.string(),
  nested: z.object({ count: z.number(), flag: z.boolean() }),
  items: z.array(z.object({ label: z.string() })),
  pair: z.tuple([z.object({ x: z.number() }), z.string()]),
  ro: z.object({ k: z.string() }).readonly(),
  opt: z.object({ v: z.number() }).nullable(),
  du: z.discriminatedUnion("t", [
    z.object({ t: z.literal("a"), v: z.string() }),
    z.object({ t: z.literal("b"), n: z.number() }),
  ]),
});
const DeepPartialOut = z.deepPartial(DeepPartialSrc);

const MiniDeepPartialSrc = zm.object({
  id: zm.string(),
  nested: zm.object({ count: zm.number() }),
  items: zm.array(zm.object({ label: zm.string() })),
  ro: zm.readonly(zm.object({ k: zm.string() })),
});
const MiniDeepPartialOut = zm.deepPartial(MiniDeepPartialSrc);

const MetaAnnotated = z.string().meta({ id: "MetaStr", title: "Title" });
const _metaGet = MetaAnnotated.meta();
const DescribedStr = z.string().describe("desc");
const SampleErr = z.object({ a: z.string(), b: z.number() }).safeParse({});
declare const _sampleZodErr: z.ZodError<{ a: string; b: number }>;
const _flatDefault = z.flattenError(_sampleZodErr);
const _flatMapped = z.flattenError(_sampleZodErr, (iss) => iss.code);
const _formattedDefault = z.formatError(_sampleZodErr);
const _formattedMapped = z.formatError(_sampleZodErr, (iss) => iss.code);
const _treeDefault = z.treeifyError(_sampleZodErr);
const JsonSrc = z.object({ a: z.string() });
const _jsonOut = z.toJSONSchema(JsonSrc);
const _fromJsonOut = z.fromJSONSchema({ type: "object", properties: { a: { type: "string" } } });

type _LockAuditBlindSpots = [
  Expect<
    Equal<
      z.output<typeof DeepPartialOut>,
      {
        id?: string | undefined;
        nested?: { count?: number | undefined; flag?: boolean | undefined } | undefined;
        items?: { label?: string | undefined }[] | undefined;
        pair?: [{ x?: number | undefined }, string] | undefined;
        ro?: Readonly<{ k?: string | undefined }> | undefined;
        opt?: { v?: number | undefined } | null | undefined;
        du?:
          | { t?: "a" | undefined; v?: string | undefined }
          | { t?: "b" | undefined; n?: number | undefined }
          | undefined;
      }
    >
  >,
  Expect<Equal<z.input<typeof DeepPartialOut>, z.output<typeof DeepPartialOut>>>,
  Expect<
    Equal<
      zm.output<typeof MiniDeepPartialOut>,
      {
        id?: string | undefined;
        nested?: { count?: number | undefined } | undefined;
        items?: { label?: string | undefined }[] | undefined;
        ro?: Readonly<{ k?: string | undefined }> | undefined;
      }
    >
  >,
  Expect<Equal<zm.input<typeof MiniDeepPartialOut>, zm.output<typeof MiniDeepPartialOut>>>,
  Expect<Equal<typeof MetaAnnotated, z.ZodString>>,
  Expect<Equal<typeof _metaGet, z.GlobalMeta | undefined>>,
  Expect<Equal<typeof DescribedStr, z.ZodString>>,
  Expect<Equal<typeof SampleErr, z.ZodSafeParseResult<{ a: string; b: number }>>>,
  Expect<
    Equal<
      typeof _flatDefault,
      { formErrors: string[]; fieldErrors: { a?: string[] | undefined; b?: string[] | undefined } }
    >
  >,
  Expect<
    Equal<
      typeof _flatMapped,
      {
        formErrors: z.core.$ZodIssueCode[];
        fieldErrors: { a?: z.core.$ZodIssueCode[] | undefined; b?: z.core.$ZodIssueCode[] | undefined };
      }
    >
  >,
  Expect<Equal<typeof _formattedDefault, z.ZodFormattedError<{ a: string; b: number }>>>,
  Expect<Equal<typeof _formattedMapped, z.ZodFormattedError<{ a: string; b: number }, z.core.$ZodIssueCode>>>,
  Expect<
    Equal<
      typeof _treeDefault,
      {
        errors: string[];
        properties?: { a?: { errors: string[] } | undefined; b?: { errors: string[] } | undefined } | undefined;
      }
    >
  >,
  Expect<Equal<typeof _jsonOut, z.core.ZodStandardJSONSchemaPayload<typeof JsonSrc>>>,
  Expect<Equal<typeof _fromJsonOut, z.ZodType>>,
];

type AllLocks = [
  _LockSanity,
  _LockCommon,
  _LockUsers,
  _LockCommerce,
  _LockBilling,
  _LockEvents,
  _LockApiRouter,
  _LockExtendDepth,
  _LockExtraModifiers,
  _LockRefineAndVariance,
  _LockBug1ExtendAndShape,
  _LockPR5cObjectAndEnum,
  _LockFlatPickDepthGuard,
  _LockMultiParamTuple,
  _LockAuditBlindSpots,
];

function retainTypeLocks(_locks?: AllLocks): boolean {
  return _locks === undefined;
}

describe("tsc exact type equality lock", () => {
  test("locked schemas load cleanly across all tsc-realworld modules", () => {
    expect(retainTypeLocks()).toBe(true);
    expect(DynamicRecordExtended.parse({ x: "ok", a: 1 })).toEqual({ x: "ok", a: 1 });
    expect(ChainedRecordExtended.parse({ x: "ok", a: 1, b: true })).toEqual({ x: "ok", a: 1, b: true });
    expect(ClassicRecordPicked.parse({ a: "ok" })).toEqual({ a: "ok" });
    expect(MiniRecordPicked.parse({ a: "ok" })).toEqual({ a: "ok" });
    expect(NumericEnumExtracted.parse(NumericLockEnum.Zero)).toBe(0);
    expect(NumericEnumExcluded.parse(NumericLockEnum.One)).toBe(1);
    expect(EnumLikeExtracted.parse("a")).toBe("a");
    expect(EnumLikeExcluded.parse("a")).toBe("a");
    expect(MiniOptRecordRequired.parse({ a: "ok" })).toEqual({ a: "ok" });
    expect(WrappedIn.parse("42")).toBe("42");
    expect(WrappedOut.parse(42)).toBe(42);
    expect(MiniWrappedIn.parse("42")).toBe("42");
    expect(MiniWrappedOut.parse(42)).toBe(42);
    expect(ContextualPipeTransform.parse("abc")).toBe("ABC");
    expect(readWithId(WithIdOverridden.extended.parse({ name: "u", id: "id-1" }))).toBe("id-1");
    expect(MapWithSize.parse(new Map([["k", 1]]))).toBeInstanceOf(Map);
    expect(NarrowedUnion.parse("ok")).toBe("ok");
    expect(NarrowedUnknown.parse({ id: "x" })).toEqual({ id: "x" });
    expect(RefinedStrChained.parse("ok")).toBe("ok");
    expect(ClassicOmit52.parse({ k52: "a", k53: "b" })).toEqual({ k52: "a", k53: "b" });
    expect(ClassicPick52.parse({ a: "x", b: 1 })).toEqual({ a: "x", b: 1 });
    expect(MiniOmit24.parse({ m24: "a", m25: "b" })).toEqual({ m24: "a", m25: "b" });
    expect(MiniPick52.parse({ a: "x", b: 1 })).toEqual({ a: "x", b: 1 });
    expect(Interleaved16.parse({ base: "x", a15: 1 })).toEqual({ base: "x", a15: 1 });
    expect(RecDepthEdited.parse({ id: "1", tag: true })).toEqual({ id: "1", tag: true });
    expect(RecSelfOmit.parse({ a: "x", b: 1, child: { a: "y" } })).toEqual({ a: "x", b: 1, child: { a: "y" } });
    expect(EnumExclude52.parse("e52")).toBe("e52");
    expect(WideEnum100Extracted.parse("w99")).toBe("w99");
    expect(readDeferredFlatPick52({ a: "hi", b: 1 })).toBe("hi");
    expect(RefinedUnionCb.parse("a")).toBe("a");
    expect(ExtractedEnum.options).toEqual(["a", "b"]);
    expect(ExcludedEnum.options).toEqual(["a", "b"]);
    expect(CommonAddressSchema._zod.def.type).toBe("object");
    expect(Object.keys(AppRouter).length).toBeGreaterThanOrEqual(40);
    expect(Depth12Schema._zod.def.type).toBe("object");
    expect(Override12Schema._zod.def.type).toBe("object");
    expect(ReadonlyContainerSchema._zod.def.type).toBe("readonly");
    expect(PrefaultExactOptSchema._zod.def.type).toBe("object");
    expect(TupleOpt60.parse([])).toEqual([]);
    expect(TuplePartial60.parse(["a"])).toEqual(["a"]);
    expect(MiniTuplePartial60.parse(["a"])).toEqual(["a"]);
    expect(TupleMixed60.parse([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(TupleMixedMod.parse(["a"])).toEqual(["a", 1, true]);
    expect(TupleOptBeforeReq.parse([undefined, 7])).toEqual([undefined, 7]);
  });
});
