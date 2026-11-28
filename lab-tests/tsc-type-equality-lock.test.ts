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
  Expect<Equal<z.core.util.WriteableExtend<{ readonly a: string }, { readonly b: number }>, { a: string; b: number }>>,
  Expect<
    Equal<
      z.core.util.WriteableExtend<{ readonly a: string; readonly c: boolean }, { readonly a: number }>,
      { c: boolean; a: number }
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
    expect(RefinedUnionCb.parse("a")).toBe("a");
    expect(ExtractedEnum.options).toEqual(["a", "b"]);
    expect(ExcludedEnum.options).toEqual(["a", "b"]);
    expect(CommonAddressSchema._zod.def.type).toBe("object");
    expect(Object.keys(AppRouter).length).toBeGreaterThanOrEqual(40);
    expect(Depth12Schema._zod.def.type).toBe("object");
    expect(Override12Schema._zod.def.type).toBe("object");
    expect(ReadonlyContainerSchema._zod.def.type).toBe("readonly");
    expect(PrefaultExactOptSchema._zod.def.type).toBe("object");
  });
});
