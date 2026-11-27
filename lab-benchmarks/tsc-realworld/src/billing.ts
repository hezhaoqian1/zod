import * as zm from "zod/mini";
import * as z from "zod/v4";
import {
  AddressSchema,
  BpsRateSchema,
  CurrencySchema,
  DateRangeSchema,
  EmailSchema,
  IsoDateCodec,
  IsoDateSchema,
  IsoDateTimeSchema,
  MetadataRecordSchema,
  MoneyCentsSchema,
  NonEmptyStringSchema,
  NonNegativeIntSchema,
  PaginationInputSchema,
  PercentageSchema,
  PositiveIntSchema,
  ShortCodeSchema,
  StringToIntPipeSchema,
  UrlSchema,
  UuidSchema,
  createListEnvelope,
} from "./common.js";

// 6-step ledger extend inheritance chain
export const LedgerEntryBaseSchema = z.object({
  entryId: UuidSchema,
  accountId: UuidSchema,
  direction: z.enum(["debit", "credit"]),
  amountCents: MoneyCentsSchema,
});
export const CurrencyLedgerEntrySchema = LedgerEntryBaseSchema.extend({
  currency: CurrencySchema,
  fxRate: z.number().positive().default(1),
  baseCurrencyAmountCents: MoneyCentsSchema,
});
export const TaxableLedgerEntrySchema = CurrencyLedgerEntrySchema.extend({
  taxRateBps: BpsRateSchema.default(0),
  taxCents: MoneyCentsSchema.default(0),
  taxJurisdictionCode: ShortCodeSchema.optional(),
});
export const SettlementEntrySchema = TaxableLedgerEntrySchema.extend({
  settlementBatchId: UuidSchema.nullable().default(null),
  settledAt: IsoDateCodec.nullable().default(null),
  processorRef: ShortCodeSchema.optional(),
});
export const ReconciledEntrySchema = SettlementEntrySchema.extend({
  reconciled: z.boolean().default(false),
  reconciledBy: UuidSchema.nullable().default(null),
  varianceCents: z.number().int().default(0),
});
export const AuditedLedgerEntrySchema = ReconciledEntrySchema.extend({
  createdAt: IsoDateTimeSchema,
  auditHash: z.string().length(64),
  metadata: MetadataRecordSchema.optional(),
});

export const PaymentMethodSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("card"),
    brand: z.enum(["visa", "mastercard", "amex", "discover", "jcb"]),
    last4: z.string().length(4),
    expMonth: z.number().int().min(1).max(12),
    expYear: z.number().int().min(2025).max(2060),
    fingerprint: ShortCodeSchema,
  }),
  z.object({
    kind: z.literal("sepa"),
    ibanLast4: z.string().length(4),
    mandateId: NonEmptyStringSchema,
    countryCode: z.string().length(2),
  }),
  z.object({
    kind: z.literal("ach"),
    routingLast4: z.string().length(4),
    accountLast4: z.string().length(4),
    accountType: z.enum(["checking", "savings"]),
  }),
  z.object({
    kind: z.literal("wire"),
    swiftBic: z.string().min(8).max(11),
    referenceCode: ShortCodeSchema,
  }),
  z.object({
    kind: z.literal("wallet"),
    provider: z.enum(["apple_pay", "google_pay", "paypal", "alipay"]),
    tokenRef: NonEmptyStringSchema,
  }),
  z.object({
    kind: z.literal("crypto"),
    network: z.enum(["ethereum", "solana", "polygon", "base"]),
    asset: z.enum(["USDC", "USDT", "ETH"]),
    walletAddress: NonEmptyStringSchema,
  }),
]);

export const PaymentIntentStatusSchema = z.enum([
  "requires_payment_method",
  "requires_confirmation",
  "requires_action",
  "processing",
  "succeeded",
  "canceled",
]);
export const PaymentIntentSchema = z.object({
  id: UuidSchema,
  orgId: UuidSchema,
  amountCents: MoneyCentsSchema,
  currency: CurrencySchema,
  status: PaymentIntentStatusSchema,
  paymentMethod: PaymentMethodSchema.nullable(),
  capturedCents: MoneyCentsSchema.default(0),
  createdAt: IsoDateTimeSchema,
});
export const PaymentCaptureInputSchema = z.object({
  paymentIntentId: UuidSchema,
  amountCents: MoneyCentsSchema.optional(),
  idempotencyKey: z.string().min(16).max(64),
});
export const PaymentVoidInputSchema = z.object({
  paymentIntentId: UuidSchema,
  reason: z.enum(["duplicate", "fraudulent", "requested_by_customer", "abandoned"]),
});
export const ChargebackSchema = z.object({
  chargebackId: UuidSchema,
  paymentIntentId: UuidSchema,
  amountCents: MoneyCentsSchema,
  currency: CurrencySchema,
  reasonCode: ShortCodeSchema,
  status: z.enum(["warning_needs_response", "needs_response", "under_review", "won", "lost"]),
  evidenceDueAt: IsoDateTimeSchema,
});
export const PayoutAccountSchema = z.object({
  accountId: UuidSchema,
  orgId: UuidSchema,
  currency: CurrencySchema,
  destinationMask: ShortCodeSchema,
  verified: z.boolean().default(false),
});
export const PayoutBatchSchema = z.object({
  batchId: UuidSchema,
  account: PayoutAccountSchema,
  totalCents: MoneyCentsSchema,
  entryCount: PositiveIntSchema,
  scheduledFor: IsoDateSchema,
  status: z.enum(["pending", "in_transit", "paid", "failed"]),
});

export const PlanIntervalSchema = z.enum(["monthly", "quarterly", "yearly"]);
export const MeteredTierSchema = z.object({
  upTo: PositiveIntSchema.nullable(),
  unitAmountCents: MoneyCentsSchema,
  flatAmountCents: MoneyCentsSchema.default(0),
});
export const PlanFeatureQuotaSchema = z.object({
  apiCallsPerMonth: PositiveIntSchema,
  storageGb: PositiveIntSchema,
  seatsIncluded: PositiveIntSchema,
  overageTiers: z.array(MeteredTierSchema).default([]),
});
export const PlanSchema = z.object({
  id: UuidSchema,
  code: ShortCodeSchema,
  name: NonEmptyStringSchema,
  interval: PlanIntervalSchema,
  currency: CurrencySchema,
  basePriceCents: MoneyCentsSchema,
  quotas: PlanFeatureQuotaSchema,
  active: z.boolean().default(true),
});
export const PlanCreateSchema = PlanSchema.omit({ id: true });
export const PlanUpdateSchema = PlanCreateSchema.partial();

export const SubscriptionStatusSchema = z.enum(["trialing", "active", "past_due", "paused", "canceled", "unpaid"]);
export const SubscriptionItemSchema = z.object({
  itemId: UuidSchema,
  planCode: ShortCodeSchema,
  quantity: PositiveIntSchema,
  unitPriceCents: MoneyCentsSchema,
});
export const SubscriptionBaseSchema = z.object({
  id: UuidSchema,
  orgId: UuidSchema,
  status: SubscriptionStatusSchema,
  currency: CurrencySchema,
  currentPeriodStart: IsoDateTimeSchema,
  currentPeriodEnd: IsoDateTimeSchema,
  cancelAtPeriodEnd: z.boolean().default(false),
});
export const SubscriptionDetailSchema = SubscriptionBaseSchema.extend({
  items: z.array(SubscriptionItemSchema).min(1),
  paymentMethod: PaymentMethodSchema.nullable(),
  trialEndsAt: IsoDateTimeSchema.nullable().default(null),
  discountPercent: PercentageSchema.default(0),
  metadata: MetadataRecordSchema.optional(),
});
export const SubscriptionPreviewSchema = SubscriptionDetailSchema.pick({
  id: true,
  orgId: true,
  status: true,
  currency: true,
  currentPeriodEnd: true,
});
export const SubscriptionCreateInputSchema = z.object({
  orgId: UuidSchema,
  planCode: ShortCodeSchema,
  seats: PositiveIntSchema.default(1),
  couponCode: z.string().max(32).optional(),
  trialDays: NonNegativeIntSchema.max(90).optional(),
});
export const SubscriptionChangePlanInputSchema = z.object({
  subscriptionId: UuidSchema,
  targetPlanCode: ShortCodeSchema,
  prorationBehavior: z.enum(["create_prorations", "none", "always_invoice"]).default("create_prorations"),
});
export const SubscriptionCancelInputSchema = z.object({
  subscriptionId: UuidSchema,
  immediate: z.boolean().default(false),
  feedback: z.string().max(500).optional(),
});
export const UsageEventSchema = z.object({
  eventId: UuidSchema,
  orgId: UuidSchema,
  meterKey: ShortCodeSchema,
  quantity: StringToIntPipeSchema,
  recordedAt: IsoDateTimeSchema,
});
export const UsageAggregateSchema = z.object({
  orgId: UuidSchema,
  meterKey: ShortCodeSchema,
  range: DateRangeSchema,
  totalQuantity: NonNegativeIntSchema,
  estimatedCostCents: MoneyCentsSchema,
});

export const TaxJurisdictionSchema = z.object({
  countryCode: z.string().length(2),
  stateCode: z.string().max(8).optional(),
  rateBps: BpsRateSchema,
  taxName: ShortCodeSchema,
});
export const TaxLineSchema = z.object({
  jurisdiction: TaxJurisdictionSchema,
  taxableCents: MoneyCentsSchema,
  taxCents: MoneyCentsSchema,
});
export const InvoiceStatusSchema = z.enum(["draft", "open", "paid", "void", "uncollectible"]);
export const InvoiceLineSchema = z.object({
  lineId: UuidSchema,
  description: NonEmptyStringSchema,
  quantity: PositiveIntSchema,
  unitPriceCents: MoneyCentsSchema,
  amountCents: MoneyCentsSchema,
  taxes: z.array(TaxLineSchema).default([]),
});
export const InvoiceBaseSchema = z.object({
  id: UuidSchema,
  invoiceNumber: z.string().startsWith("INV-"),
  orgId: UuidSchema,
  status: InvoiceStatusSchema,
  currency: CurrencySchema,
  subtotalCents: MoneyCentsSchema,
  taxCents: MoneyCentsSchema,
  totalCents: MoneyCentsSchema,
  issuedAt: IsoDateTimeSchema,
  dueAt: IsoDateTimeSchema,
});
export const InvoiceFullSchema = InvoiceBaseSchema.extend({
  lines: z.array(InvoiceLineSchema).min(1),
  paymentMethod: PaymentMethodSchema.nullable(),
  paidAt: IsoDateTimeSchema.nullable().default(null),
  pdfUrl: UrlSchema.nullable().default(null),
  billingAddress: AddressSchema,
  metadata: MetadataRecordSchema.optional(),
});
export const InvoiceSummarySchema = InvoiceFullSchema.pick({
  id: true,
  invoiceNumber: true,
  status: true,
  currency: true,
  totalCents: true,
  dueAt: true,
});
export const InvoiceCreateInputSchema = InvoiceFullSchema.omit({
  id: true,
  invoiceNumber: true,
  status: true,
  paidAt: true,
  pdfUrl: true,
});
export const InvoicePatchInputSchema = InvoiceCreateInputSchema.partial();
export const CreditNoteSchema = z.object({
  creditNoteId: UuidSchema,
  invoiceId: UuidSchema,
  amountCents: MoneyCentsSchema,
  reason: z.enum(["duplicate", "fraudulent", "order_change", "product_unsatisfactory"]),
  issuedAt: IsoDateTimeSchema,
});
export const DunningAttemptSchema = z.object({
  attemptNumber: PositiveIntSchema,
  scheduledAt: IsoDateTimeSchema,
  executedAt: IsoDateTimeSchema.nullable().default(null),
  outcome: z.enum(["pending", "succeeded", "soft_decline", "hard_decline"]).default("pending"),
});
export const DunningScheduleSchema = z.object({
  scheduleId: UuidSchema,
  invoiceId: UuidSchema,
  attempts: z.array(DunningAttemptSchema),
  active: z.boolean().default(true),
});

// Deep 6-level billing account hierarchy
export const BillingContactSchema = z.object({
  name: NonEmptyStringSchema,
  email: EmailSchema,
  address: AddressSchema,
  taxIds: z.array(z.object({ type: ShortCodeSchema, value: NonEmptyStringSchema })).default([]),
});
export const BillingAccountSchema = z.object({
  billingAccountId: UuidSchema,
  orgId: UuidSchema,
  primaryContact: BillingContactSchema,
  subscriptions: z.array(SubscriptionDetailSchema),
  dunningSchedules: z.array(DunningScheduleSchema),
  defaultCurrency: CurrencySchema,
});
export const BillingStatementSchema = z.object({
  statementId: UuidSchema,
  orgId: UuidSchema,
  range: DateRangeSchema,
  openingBalanceCents: z.number().int(),
  closingBalanceCents: z.number().int(),
  entries: z.array(AuditedLedgerEntrySchema),
});
export const RevenueRecognitionRowSchema = z.object({
  periodMonth: z.string().regex(/^\d{4}-\d{2}$/),
  deferredCents: MoneyCentsSchema,
  recognizedCents: MoneyCentsSchema,
  currency: CurrencySchema,
});
export const InvoiceFilterSchema = PaginationInputSchema.extend({
  orgId: UuidSchema,
  status: InvoiceStatusSchema.optional(),
  range: DateRangeSchema.optional(),
});
export const InvoiceListResponseSchema = createListEnvelope(InvoiceSummarySchema);
export const BillingExportInputSchema = z.object({
  orgId: UuidSchema,
  range: DateRangeSchema,
  format: z.enum(["csv", "jsonl", "pdf"]).default("csv"),
});
export const BillingMetricMapSchema = z.record(z.enum(["mrr", "arr", "nrr", "churn", "arpu"]), z.number());

export const MiniMoneySchema = zm.object({
  amountCents: zm.number(),
  currency: zm.enum(["USD", "EUR", "GBP"]),
});
export const MiniInvoiceSummarySchema = zm.object({
  id: zm.uuid(),
  invoiceNumber: zm.string(),
  total: MiniMoneySchema,
  paid: zm.boolean(),
});

export type PaymentMethod = z.infer<typeof PaymentMethodSchema>;
export type InvoiceFull = z.infer<typeof InvoiceFullSchema>;
export type InvoiceSummary = z.infer<typeof InvoiceSummarySchema>;
export type InvoiceCreateInput = z.input<typeof InvoiceCreateInputSchema>;
export type InvoiceCreateOutput = z.output<typeof InvoiceCreateInputSchema>;
export type UsageEventInput = z.input<typeof UsageEventSchema>;
export type UsageEventOutput = z.output<typeof UsageEventSchema>;
export type AuditedLedgerEntry = z.infer<typeof AuditedLedgerEntrySchema>;
export type BillingAccount = z.infer<typeof BillingAccountSchema>;
export type MiniInvoiceSummary = zm.infer<typeof MiniInvoiceSummarySchema>;
