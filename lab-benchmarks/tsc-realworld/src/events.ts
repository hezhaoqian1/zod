import * as zm from "zod/mini";
import * as z from "zod/v4";
import { ChargebackSchema, InvoiceSummarySchema, PaymentMethodSchema, SubscriptionPreviewSchema } from "./billing.js";
import { OrderSummarySchema, ProductCardSchema, ReturnRequestSchema } from "./commerce.js";
import {
  AuditActorSchema,
  CurrencySchema,
  DateRangeSchema,
  EmailSchema,
  IsoDateTimeSchema,
  JsonValueSchema,
  MetadataRecordSchema,
  MoneyCentsSchema,
  NonEmptyStringSchema,
  NonNegativeIntSchema,
  PaginationInputSchema,
  PositiveIntSchema,
  ShortCodeSchema,
  TraceContextSchema,
  UrlSchema,
  UuidSchema,
  createListEnvelope,
} from "./common.js";
import { RoleEnumSchema, UserPublicDtoSchema } from "./users.js";

const EventMetaShape = {
  eventId: UuidSchema,
  orgId: UuidSchema,
  occurredAt: IsoDateTimeSchema,
  actor: AuditActorSchema,
  trace: TraceContextSchema.optional(),
};

// 16 distinct domain event schemas feeding a 16-branch discriminatedUnion
export const UserCreatedEventSchema = z.object({
  ...EventMetaShape,
  type: z.literal("user.created"),
  payload: z.object({ user: UserPublicDtoSchema, source: z.enum(["signup", "invite", "sso"]) }),
});
export const UserUpdatedEventSchema = z.object({
  ...EventMetaShape,
  type: z.literal("user.updated"),
  payload: z.object({ userId: UuidSchema, changedFields: z.array(ShortCodeSchema).min(1) }),
});
export const UserDeletedEventSchema = z.object({
  ...EventMetaShape,
  type: z.literal("user.deleted"),
  payload: z.object({ userId: UuidSchema, hardDelete: z.boolean() }),
});
export const OrgCreatedEventSchema = z.object({
  ...EventMetaShape,
  type: z.literal("org.created"),
  payload: z.object({ name: NonEmptyStringSchema, planTier: z.enum(["free", "pro", "team", "enterprise"]) }),
});
export const MemberInvitedEventSchema = z.object({
  ...EventMetaShape,
  type: z.literal("org.member_invited"),
  payload: z.object({ email: EmailSchema, role: RoleEnumSchema }),
});
export const RoleChangedEventSchema = z.object({
  ...EventMetaShape,
  type: z.literal("org.role_changed"),
  payload: z.object({ userId: UuidSchema, fromRole: RoleEnumSchema, toRole: RoleEnumSchema }),
});
export const ProductPublishedEventSchema = z.object({
  ...EventMetaShape,
  type: z.literal("product.published"),
  payload: z.object({ product: ProductCardSchema }),
});
export const InventoryAdjustedEventSchema = z.object({
  ...EventMetaShape,
  type: z.literal("inventory.adjusted"),
  payload: z.object({ sku: z.string().startsWith("SKU-"), delta: z.number().int(), warehouseCode: ShortCodeSchema }),
});
export const CartCheckedOutEventSchema = z.object({
  ...EventMetaShape,
  type: z.literal("cart.checked_out"),
  payload: z.object({ cartId: UuidSchema, itemCount: PositiveIntSchema, totalCents: MoneyCentsSchema }),
});
export const OrderPlacedEventSchema = z.object({
  ...EventMetaShape,
  type: z.literal("order.placed"),
  payload: z.object({ order: OrderSummarySchema }),
});
export const OrderShippedEventSchema = z.object({
  ...EventMetaShape,
  type: z.literal("order.shipped"),
  payload: z.object({ orderId: UuidSchema, carrier: ShortCodeSchema, trackingNumber: NonEmptyStringSchema }),
});
export const OrderRefundedEventSchema = z.object({
  ...EventMetaShape,
  type: z.literal("order.refunded"),
  payload: z.object({ returnRequest: ReturnRequestSchema }),
});
export const InvoiceIssuedEventSchema = z.object({
  ...EventMetaShape,
  type: z.literal("invoice.issued"),
  payload: z.object({ invoice: InvoiceSummarySchema }),
});
export const InvoicePaidEventSchema = z.object({
  ...EventMetaShape,
  type: z.literal("invoice.paid"),
  payload: z.object({ invoiceId: UuidSchema, amountCents: MoneyCentsSchema, paymentMethod: PaymentMethodSchema }),
});
export const SubscriptionRenewedEventSchema = z.object({
  ...EventMetaShape,
  type: z.literal("subscription.renewed"),
  payload: z.object({ subscription: SubscriptionPreviewSchema }),
});
export const ChargebackOpenedEventSchema = z.object({
  ...EventMetaShape,
  type: z.literal("chargeback.opened"),
  payload: z.object({ chargeback: ChargebackSchema }),
});

export const DomainEventSchema = z.discriminatedUnion("type", [
  UserCreatedEventSchema,
  UserUpdatedEventSchema,
  UserDeletedEventSchema,
  OrgCreatedEventSchema,
  MemberInvitedEventSchema,
  RoleChangedEventSchema,
  ProductPublishedEventSchema,
  InventoryAdjustedEventSchema,
  CartCheckedOutEventSchema,
  OrderPlacedEventSchema,
  OrderShippedEventSchema,
  OrderRefundedEventSchema,
  InvoiceIssuedEventSchema,
  InvoicePaidEventSchema,
  SubscriptionRenewedEventSchema,
  ChargebackOpenedEventSchema,
]);

// 12-branch command discriminated union
export const CommandMessageSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("send_email"), to: EmailSchema, templateId: ShortCodeSchema, vars: MetadataRecordSchema }),
  z.object({ kind: z.literal("send_sms"), phone: z.e164(), body: z.string().max(320) }),
  z.object({ kind: z.literal("sync_search"), entityType: ShortCodeSchema, entityIds: z.array(UuidSchema).min(1) }),
  z.object({ kind: z.literal("rebuild_cache"), namespace: ShortCodeSchema, keys: z.array(z.string()) }),
  z.object({ kind: z.literal("capture_payment"), paymentIntentId: UuidSchema, amountCents: MoneyCentsSchema }),
  z.object({ kind: z.literal("issue_invoice"), subscriptionId: UuidSchema, autoCharge: z.boolean().default(true) }),
  z.object({ kind: z.literal("retry_webhook"), deliveryId: UuidSchema, attempt: PositiveIntSchema }),
  z.object({ kind: z.literal("reserve_stock"), orderId: UuidSchema, warehouseCode: ShortCodeSchema }),
  z.object({ kind: z.literal("release_stock"), orderId: UuidSchema, reason: ShortCodeSchema }),
  z.object({ kind: z.literal("generate_export"), jobId: UuidSchema, format: z.enum(["csv", "jsonl", "parquet"]) }),
  z.object({ kind: z.literal("prune_sessions"), olderThan: IsoDateTimeSchema, dryRun: z.boolean().default(false) }),
  z.object({ kind: z.literal("evaluate_alert"), ruleId: UuidSchema, windowMinutes: PositiveIntSchema }),
]);

export const NotificationPayloadSchema = z.union([
  z.object({
    channel: z.literal("in_app"),
    title: NonEmptyStringSchema,
    body: NonEmptyStringSchema,
    href: UrlSchema.optional(),
  }),
  z.object({ channel: z.literal("slack"), webhookUrl: UrlSchema, blocks: z.array(JsonValueSchema).min(1) }),
  z.object({ channel: z.literal("email"), recipient: EmailSchema, subject: NonEmptyStringSchema, html: z.string() }),
  z.object({
    channel: z.literal("push"),
    deviceTokens: z.array(NonEmptyStringSchema).min(1),
    badge: NonNegativeIntSchema,
  }),
]);

export const WebhookEndpointSchema = z.object({
  id: UuidSchema,
  orgId: UuidSchema,
  url: UrlSchema,
  secret: z.string().startsWith("whsec_").min(24),
  enabled: z.boolean().default(true),
  subscribedTypes: z.array(z.string().min(3)).min(1),
  timeoutMs: z.number().int().min(1_000).max(30_000).default(10_000),
  maxRetries: z.number().int().min(0).max(10).default(5),
  createdAt: IsoDateTimeSchema,
});
export const WebhookCreateInputSchema = WebhookEndpointSchema.omit({ id: true, secret: true, createdAt: true });
export const WebhookUpdateInputSchema = WebhookCreateInputSchema.partial();
export const WebhookDeliveryAttemptSchema = z.object({
  attemptId: UuidSchema,
  endpointId: UuidSchema,
  eventId: UuidSchema,
  httpStatus: z.number().int().min(100).max(599).nullable(),
  latencyMs: NonNegativeIntSchema,
  succeeded: z.boolean(),
  attemptedAt: IsoDateTimeSchema,
});
export const WebhookEnvelopeSchema = z.object({
  deliveryId: UuidSchema,
  signature: z.string().min(32),
  event: DomainEventSchema,
});
export const DeadLetterRecordSchema = z.object({
  deadLetterId: UuidSchema,
  queue: ShortCodeSchema,
  command: CommandMessageSchema,
  errorMessage: NonEmptyStringSchema,
  failedAt: IsoDateTimeSchema,
  retryCount: NonNegativeIntSchema,
});

export const AnalyticsDimensionSchema = z.enum(["country", "currency", "planTier", "channel", "status", "deviceType"]);
export const AnalyticsFilterUnionSchema = z.union([
  z.object({ field: ShortCodeSchema, op: z.enum(["eq", "neq", "contains"]), value: z.string() }),
  z.object({ field: ShortCodeSchema, op: z.enum(["gt", "gte", "lt", "lte"]), value: z.number() }),
  z.object({ field: ShortCodeSchema, op: z.literal("in"), values: z.array(z.union([z.string(), z.number()])).min(1) }),
  z.object({ field: ShortCodeSchema, op: z.literal("between"), range: z.tuple([z.number(), z.number()]) }),
]);
export const AggregationSpecSchema = z.union([
  z.object({ fn: z.enum(["count", "count_distinct"]), field: ShortCodeSchema }),
  z.object({ fn: z.enum(["sum", "avg", "min", "max"]), field: ShortCodeSchema, currency: CurrencySchema.optional() }),
  z.object({ fn: z.literal("percentile"), field: ShortCodeSchema, p: z.number().min(0).max(1) }),
]);
export const AnalyticsQuerySchema = z.object({
  orgId: UuidSchema,
  range: DateRangeSchema,
  granularity: z.enum(["minute", "hour", "day", "week", "month"]).default("day"),
  dimensions: z.array(AnalyticsDimensionSchema).max(5).default([]),
  aggregations: z.array(AggregationSpecSchema).min(1).max(10),
  filters: z.array(AnalyticsFilterUnionSchema).max(20).default([]),
  limit: z.number().int().min(1).max(10_000).default(500),
});
export const ChartSeriesSchema = z.object({
  seriesKey: NonEmptyStringSchema,
  points: z.array(z.tuple([IsoDateTimeSchema, z.number()])),
});
export const AnalyticsReportSchema = z.object({
  queryId: UuidSchema,
  generatedAt: IsoDateTimeSchema,
  series: z.array(ChartSeriesSchema),
  totals: z.record(ShortCodeSchema, z.number()),
  truncated: z.boolean().default(false),
});
export const ExportJobSchema = z.object({
  jobId: UuidSchema,
  orgId: UuidSchema,
  query: AnalyticsQuerySchema,
  format: z.enum(["csv", "jsonl", "parquet"]),
  status: z.enum(["queued", "running", "completed", "failed"]),
  downloadUrl: UrlSchema.nullable().default(null),
  createdAt: IsoDateTimeSchema,
});
export const AuditTrailQuerySchema = PaginationInputSchema.extend({
  orgId: UuidSchema,
  eventTypes: z.array(z.string()).max(20).optional(),
  range: DateRangeSchema.optional(),
});
export const AuditTrailPageSchema = createListEnvelope(DomainEventSchema);
export const EventBatchIngestSchema = z.object({
  batchId: UuidSchema,
  events: z.array(DomainEventSchema).min(1).max(500),
});
export const EventReplayInputSchema = z.object({
  orgId: UuidSchema,
  range: DateRangeSchema,
  endpointId: UuidSchema,
  dryRun: z.boolean().default(true),
});
export const MetricThresholdRuleSchema = z.object({
  ruleId: UuidSchema,
  metric: ShortCodeSchema,
  comparator: z.enum(["gt", "gte", "lt", "lte"]),
  threshold: z.number(),
  notify: z.array(NotificationPayloadSchema).min(1),
});
export const AlertIncidentSchema = z.object({
  incidentId: UuidSchema,
  ruleId: UuidSchema,
  severity: z.enum(["sev1", "sev2", "sev3", "sev4"]),
  observedValue: z.number(),
  openedAt: IsoDateTimeSchema,
  resolvedAt: IsoDateTimeSchema.nullable().default(null),
});

export const MiniEventHeaderSchema = zm.object({
  eventId: zm.uuid(),
  type: zm.string(),
  occurredAt: zm.iso.datetime(),
});
export const MiniMetricPointSchema = zm.object({
  metric: zm.string(),
  value: zm.number(),
  tags: zm.record(zm.string(), zm.string()),
});

export type DomainEvent = z.infer<typeof DomainEventSchema>;
export type CommandMessage = z.infer<typeof CommandMessageSchema>;
export type AnalyticsQueryInput = z.input<typeof AnalyticsQuerySchema>;
export type AnalyticsQueryOutput = z.output<typeof AnalyticsQuerySchema>;
export type WebhookEnvelope = z.infer<typeof WebhookEnvelopeSchema>;
export type MiniEventHeader = zm.infer<typeof MiniEventHeaderSchema>;
