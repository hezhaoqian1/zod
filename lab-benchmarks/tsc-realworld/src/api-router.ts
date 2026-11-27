import * as z from "zod/v4";
import {
  AuditedLedgerEntrySchema,
  BillingAccountSchema,
  BillingExportInputSchema,
  BillingMetricMapSchema,
  BillingStatementSchema,
  CreditNoteSchema,
  InvoiceCreateInputSchema,
  InvoiceFilterSchema,
  type InvoiceFullSchema,
  InvoiceListResponseSchema,
  InvoicePatchInputSchema,
  InvoiceSummarySchema,
  PaymentCaptureInputSchema,
  PaymentIntentSchema,
  PaymentVoidInputSchema,
  PayoutBatchSchema,
  PlanCreateSchema,
  PlanSchema,
  PlanUpdateSchema,
  SubscriptionCancelInputSchema,
  SubscriptionChangePlanInputSchema,
  SubscriptionCreateInputSchema,
  SubscriptionDetailSchema,
  UsageAggregateSchema,
  UsageEventSchema,
} from "./billing.js";
import {
  CartAddItemInputSchema,
  CartSchema,
  CartUpdateQtyInputSchema,
  CategoryNodeSchema,
  CheckoutConfirmInputSchema,
  CheckoutSessionSchema,
  CouponSchema,
  OrderCreateInputSchema,
  type OrderDetailSchema,
  OrderFilterSchema,
  OrderListResponseSchema,
  OrderPatchInputSchema,
  OrderSummarySchema,
  ProductCardSchema,
  ProductCreateSchema,
  ProductStrictUpdateSchema,
  ProductWithSpecsIntersectionSchema,
  PublishedProductSchema,
  ReturnRequestSchema,
  ReviewSchema,
  ReviewSummarySchema,
  WarehouseStockSchema,
} from "./commerce.js";
import {
  ApiErrorSchema,
  IsoDateCodec,
  IsoDateTimeSchema,
  JsonValueSchema,
  NumericIdCodec,
  RateLimitMetaSchema,
  StringToIntPipeSchema,
  TraceContextSchema,
  UuidSchema,
} from "./common.js";
import {
  AlertIncidentSchema,
  AnalyticsQuerySchema,
  AnalyticsReportSchema,
  AuditTrailPageSchema,
  AuditTrailQuerySchema,
  CommandMessageSchema,
  DeadLetterRecordSchema,
  type DomainEventSchema,
  EventBatchIngestSchema,
  EventReplayInputSchema,
  ExportJobSchema,
  MetricThresholdRuleSchema,
  WebhookCreateInputSchema,
  WebhookEndpointSchema,
  WebhookEnvelopeSchema,
  WebhookUpdateInputSchema,
} from "./events.js";
import {
  ApiKeyCreateSchema,
  ApiKeyRecordSchema,
  InviteMemberInputSchema,
  LoginInputSchema,
  MembershipSchema,
  MfaChallengeSchema,
  OrgBaseSchema,
  OrgCreateSchema,
  OrgUpdateSchema,
  OrganizationTreeSchema,
  RefreshTokenInputSchema,
  RegisterInputSchema,
  RolePermissionMatrixSchema,
  SessionSchema,
  TeamHierarchyNodeSchema,
  UserAdminViewSchema,
  UserBatchUpdateSchema,
  UserCardDtoSchema,
  UserCreateInputSchema,
  UserFilterSchema,
  type UserFullProfileSchema,
  UserListResponseSchema,
  UserPublicDtoSchema,
  UserStrictPatchSchema,
  UserWithSecuritySchema,
} from "./users.js";

export interface HandlerContext {
  readonly requestId: string;
  readonly actorId: string;
  readonly orgId: string;
}

export interface EndpointSpec<I extends z.ZodType, O extends z.ZodType> {
  readonly method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  readonly path: string;
  readonly input: I;
  readonly output: O;
  readonly handler: (ctx: HandlerContext, input: z.output<I>) => Promise<z.input<O>> | z.input<O>;
}

export function defineEndpoint<I extends z.ZodType, O extends z.ZodType>(spec: EndpointSpec<I, O>): EndpointSpec<I, O> {
  return spec;
}

export function createProcedurePair<I extends z.ZodType, O extends z.ZodType>(input: I, output: O) {
  return {
    input,
    output,
    envelope: z.object({
      ok: z.literal(true),
      data: output,
      rateLimit: RateLimitMetaSchema.optional(),
      trace: TraceContextSchema.optional(),
    }),
    errorEnvelope: z.object({
      ok: z.literal(false),
      error: ApiErrorSchema,
      trace: TraceContextSchema.optional(),
    }),
  };
}

// Endpoint-specific request/response schemas
export const AuthLoginResponseSchema = z.object({
  session: SessionSchema,
  user: UserPublicDtoSchema,
  mfaRequired: z.boolean().default(false),
});
export const UserByIdInputSchema = z.object({ orgId: UuidSchema, userId: UuidSchema });
export const OrgByIdInputSchema = z.object({ orgId: UuidSchema });
export const ProductByIdInputSchema = z.object({ orgId: UuidSchema, productId: UuidSchema });
export const OrderByIdInputSchema = z.object({ orgId: UuidSchema, orderId: UuidSchema });
export const InvoiceByIdInputSchema = z.object({ orgId: UuidSchema, invoiceId: UuidSchema });
export const WebhookByIdInputSchema = z.object({ orgId: UuidSchema, endpointId: UuidSchema });
export const BatchAckResponseSchema = z.object({
  accepted: z.number().int().min(0),
  rejected: z.number().int().min(0),
  processedAt: IsoDateTimeSchema,
});
export const OkAckSchema = z.object({ ok: z.literal(true), at: IsoDateTimeSchema });
export const UserUpdateRequestSchema = z.object({ userId: UuidSchema, patch: UserStrictPatchSchema });
export const OrgUpdateRequestSchema = z.object({ orgId: UuidSchema, patch: OrgUpdateSchema });
export const ProductUpdateRequestSchema = z.object({ productId: UuidSchema, patch: ProductStrictUpdateSchema });
export const OrderPatchRequestSchema = z.object({ orderId: UuidSchema, patch: OrderPatchInputSchema });
export const InvoicePatchRequestSchema = z.object({ invoiceId: UuidSchema, patch: InvoicePatchInputSchema });
export const PlanUpdateRequestSchema = z.object({ planId: UuidSchema, patch: PlanUpdateSchema });
export const WebhookUpdateRequestSchema = z.object({ endpointId: UuidSchema, patch: WebhookUpdateInputSchema });
export const UsageQueryInputSchema = z.object({ orgId: UuidSchema, meterKey: z.string().min(1) });
export const StatementQueryInputSchema = z.object({ orgId: UuidSchema, statementId: UuidSchema });
export const StockQueryInputSchema = z.object({ sku: z.string().startsWith("SKU-") });
export const ReviewListInputSchema = z.object({ productId: UuidSchema });
export const CodecRoundtripInputSchema = z.object({
  id: NumericIdCodec,
  when: IsoDateCodec,
  qty: StringToIntPipeSchema,
});
export const CodecRoundtripOutputSchema = z.object({
  numericId: z.number().int(),
  isoDate: IsoDateTimeSchema,
  qty: z.number().int(),
});
export const JsonEchoSchema = z.object({ payload: JsonValueSchema });
export const AdminSnapshotOutputSchema = z.object({
  user: UserAdminViewSchema,
  security: UserWithSecuritySchema,
  orgTree: OrganizationTreeSchema,
  teamRoot: TeamHierarchyNodeSchema,
  roleMatrix: RolePermissionMatrixSchema,
});
export const CommerceBundleOutputSchema = z.object({
  product: PublishedProductSchema,
  specs: ProductWithSpecsIntersectionSchema,
  category: CategoryNodeSchema,
  coupon: CouponSchema,
  review: ReviewSchema,
  reviewSummary: ReviewSummarySchema,
  stock: WarehouseStockSchema,
});
export const BillingOverviewOutputSchema = z.object({
  account: BillingAccountSchema,
  statement: BillingStatementSchema,
  ledger: z.array(AuditedLedgerEntrySchema),
  payout: PayoutBatchSchema,
  creditNote: CreditNoteSchema,
  metrics: BillingMetricMapSchema,
});
export const OpsDiagnosticsOutputSchema = z.object({
  deadLetters: z.array(DeadLetterRecordSchema),
  alerts: z.array(AlertIncidentSchema),
  rules: z.array(MetricThresholdRuleSchema),
  lastEnvelope: WebhookEnvelopeSchema,
});

// Generic procedure pair instantiations across domains
export const LoginProcedure = createProcedurePair(LoginInputSchema, AuthLoginResponseSchema);
export const UserListProcedure = createProcedurePair(UserFilterSchema, UserListResponseSchema);
export const OrderListProcedure = createProcedurePair(OrderFilterSchema, OrderListResponseSchema);
export const InvoiceListProcedure = createProcedurePair(InvoiceFilterSchema, InvoiceListResponseSchema);
export const AuditTrailProcedure = createProcedurePair(AuditTrailQuerySchema, AuditTrailPageSchema);
export const AnalyticsProcedure = createProcedurePair(AnalyticsQuerySchema, AnalyticsReportSchema);

const OK_ACK = { ok: true as const, at: "2026-01-01T00:00:00Z" };

// 43 typed endpoints exercising z.input/z.output inference across all 6 domain modules
export const AppRouter = {
  "auth.login": defineEndpoint({
    method: "POST",
    path: "/auth/login",
    input: LoginInputSchema,
    output: AuthLoginResponseSchema,
    handler: (ctx, input) => ({
      session: {
        sessionId: ctx.requestId,
        userId: ctx.actorId,
        orgId: ctx.orgId,
        scopes: ["org:read" as const],
        issuedAt: "2026-01-01T00:00:00Z",
        expiresAt: "2026-01-02T00:00:00Z",
      },
      user: {
        id: ctx.actorId,
        handle: input.email.split("@")[0] ?? "user",
        displayName: input.email,
        avatarUrl: null,
      },
      mfaRequired: false,
    }),
  }),
  "auth.register": defineEndpoint({
    method: "POST",
    path: "/auth/register",
    input: RegisterInputSchema,
    output: UserCardDtoSchema,
    handler: (ctx, input) => ({
      id: ctx.actorId,
      handle: input.handle,
      displayName: input.displayName,
    }),
  }),
  "auth.mfaVerify": defineEndpoint({
    method: "POST",
    path: "/auth/mfa/verify",
    input: MfaChallengeSchema,
    output: OkAckSchema,
    handler: (_ctx, input) => {
      void input.method;
      return OK_ACK;
    },
  }),
  "auth.refresh": defineEndpoint({
    method: "POST",
    path: "/auth/refresh",
    input: RefreshTokenInputSchema,
    output: SessionSchema,
    handler: (ctx) => ({
      sessionId: ctx.requestId,
      userId: ctx.actorId,
      orgId: ctx.orgId,
      scopes: ["org:read" as const],
      issuedAt: "2026-01-01T00:00:00Z",
      expiresAt: "2026-01-02T00:00:00Z",
    }),
  }),
  "auth.createApiKey": defineEndpoint({
    method: "POST",
    path: "/auth/api-keys",
    input: ApiKeyCreateSchema,
    output: ApiKeyRecordSchema,
    handler: (ctx, input) => ({
      id: ctx.requestId,
      orgId: ctx.orgId,
      name: input.name,
      prefix: input.prefix,
      scopes: input.scopes,
      expiresInDays: input.expiresInDays,
      createdAt: "2026-01-01T00:00:00Z",
    }),
  }),
  "users.list": defineEndpoint({
    method: "GET",
    path: "/users",
    input: UserFilterSchema,
    output: UserListResponseSchema,
    handler: (_ctx, input) => ({
      items: [],
      total: input.limit * 0,
      nextCursor: null,
    }),
  }),
  "users.create": defineEndpoint({
    method: "POST",
    path: "/users",
    input: UserCreateInputSchema,
    output: UserPublicDtoSchema,
    handler: (ctx, input) => ({
      id: ctx.actorId,
      handle: input.handle,
      displayName: input.displayName,
      avatarUrl: input.avatarUrl,
      bio: input.bio,
    }),
  }),
  "users.patch": defineEndpoint({
    method: "PATCH",
    path: "/users/:id",
    input: UserUpdateRequestSchema,
    output: OkAckSchema,
    handler: (_ctx, input) => {
      void input.patch;
      return OK_ACK;
    },
  }),
  "users.batchUpdate": defineEndpoint({
    method: "POST",
    path: "/users/batch",
    input: UserBatchUpdateSchema,
    output: BatchAckResponseSchema,
    handler: (_ctx, input) => ({
      accepted: input.updates.length,
      rejected: 0,
      processedAt: "2026-01-01T00:00:00Z",
    }),
  }),
  "orgs.create": defineEndpoint({
    method: "POST",
    path: "/orgs",
    input: OrgCreateSchema,
    output: OrgBaseSchema,
    handler: (ctx, input) => ({
      id: ctx.orgId,
      slug: input.slug,
      name: input.name,
      primaryDomain: input.primaryDomain,
      planTier: input.planTier,
      sso: input.sso,
      flags: input.flags,
      createdAt: "2026-01-01T00:00:00Z",
    }),
  }),
  "orgs.patch": defineEndpoint({
    method: "PATCH",
    path: "/orgs/:id",
    input: OrgUpdateRequestSchema,
    output: OkAckSchema,
    handler: () => OK_ACK,
  }),
  "orgs.invite": defineEndpoint({
    method: "POST",
    path: "/orgs/invite",
    input: InviteMemberInputSchema,
    output: MembershipSchema,
    handler: (ctx, input) => ({
      id: ctx.requestId,
      orgId: input.orgId,
      userId: ctx.actorId,
      role: input.role,
      joinedAt: "2026-01-01T00:00:00Z",
    }),
  }),
  "products.create": defineEndpoint({
    method: "POST",
    path: "/products",
    input: ProductCreateSchema,
    output: ProductCardSchema,
    handler: (ctx, input) => ({
      id: ctx.requestId,
      sku: input.sku,
      slug: input.slug,
      title: input.title,
      currency: input.currency,
      unitPriceCents: input.unitPriceCents,
      status: input.status,
    }),
  }),
  "products.patch": defineEndpoint({
    method: "PATCH",
    path: "/products/:id",
    input: ProductUpdateRequestSchema,
    output: OkAckSchema,
    handler: () => OK_ACK,
  }),
  "cart.addItem": defineEndpoint({
    method: "POST",
    path: "/cart/items",
    input: CartAddItemInputSchema,
    output: CartSchema,
    handler: (ctx, input) => ({
      cartId: ctx.requestId,
      customerId: ctx.actorId,
      items: [
        {
          lineId: ctx.requestId,
          productId: input.productId,
          sku: input.sku,
          title: input.sku,
          qty: input.qty,
          unitPriceCents: 1000,
          giftWrap: input.giftWrap,
        },
      ],
      totals: {
        currency: "USD" as const,
        subtotalCents: 1000 * input.qty,
        discountCents: 0,
        taxCents: 0,
        shippingCents: 0,
        totalCents: 1000 * input.qty,
      },
      updatedAt: "2026-01-01T00:00:00Z",
    }),
  }),
  "cart.updateQty": defineEndpoint({
    method: "PATCH",
    path: "/cart/items",
    input: CartUpdateQtyInputSchema,
    output: OkAckSchema,
    handler: () => OK_ACK,
  }),
  "checkout.confirm": defineEndpoint({
    method: "POST",
    path: "/checkout/confirm",
    input: CheckoutConfirmInputSchema,
    output: CheckoutSessionSchema,
    handler: (ctx, input) => ({
      sessionId: input.sessionId,
      cart: {
        cartId: ctx.requestId,
        customerId: ctx.actorId,
        items: [],
        totals: {
          currency: "USD" as const,
          subtotalCents: 0,
          discountCents: 0,
          taxCents: 0,
          shippingCents: 0,
          totalCents: 0,
        },
        updatedAt: "2026-01-01T00:00:00Z",
      },
      expiresAt: "2026-01-01T01:00:00Z",
    }),
  }),
  "orders.create": defineEndpoint({
    method: "POST",
    path: "/orders",
    input: OrderCreateInputSchema,
    output: OrderSummarySchema,
    handler: (ctx, input) => ({
      id: ctx.requestId,
      orderNumber: "ORD-1001",
      customerId: input.customerId,
      status: "pending" as const,
      totals: input.totals,
      placedAt: "2026-01-01T00:00:00Z",
    }),
  }),
  "orders.list": defineEndpoint({
    method: "GET",
    path: "/orders",
    input: OrderFilterSchema,
    output: OrderListResponseSchema,
    handler: () => ({ items: [], total: 0, nextCursor: null }),
  }),
  "orders.patch": defineEndpoint({
    method: "PATCH",
    path: "/orders/:id",
    input: OrderPatchRequestSchema,
    output: OkAckSchema,
    handler: () => OK_ACK,
  }),
  "orders.return": defineEndpoint({
    method: "POST",
    path: "/orders/returns",
    input: ReturnRequestSchema,
    output: OkAckSchema,
    handler: () => OK_ACK,
  }),
  "billing.createPlan": defineEndpoint({
    method: "POST",
    path: "/billing/plans",
    input: PlanCreateSchema,
    output: PlanSchema,
    handler: (ctx, input) => ({ ...input, id: ctx.requestId }),
  }),
  "billing.updatePlan": defineEndpoint({
    method: "PATCH",
    path: "/billing/plans/:id",
    input: PlanUpdateRequestSchema,
    output: OkAckSchema,
    handler: () => OK_ACK,
  }),
  "billing.subscribe": defineEndpoint({
    method: "POST",
    path: "/billing/subscriptions",
    input: SubscriptionCreateInputSchema,
    output: SubscriptionDetailSchema,
    handler: (ctx, input) => ({
      id: ctx.requestId,
      orgId: input.orgId,
      status: "active" as const,
      currency: "USD" as const,
      currentPeriodStart: "2026-01-01T00:00:00Z",
      currentPeriodEnd: "2026-02-01T00:00:00Z",
      items: [{ itemId: ctx.requestId, planCode: input.planCode, quantity: input.seats, unitPriceCents: 2000 }],
      paymentMethod: null,
    }),
  }),
  "billing.changePlan": defineEndpoint({
    method: "POST",
    path: "/billing/subscriptions/change",
    input: SubscriptionChangePlanInputSchema,
    output: OkAckSchema,
    handler: () => OK_ACK,
  }),
  "billing.cancelSub": defineEndpoint({
    method: "POST",
    path: "/billing/subscriptions/cancel",
    input: SubscriptionCancelInputSchema,
    output: OkAckSchema,
    handler: () => OK_ACK,
  }),
  "billing.capturePayment": defineEndpoint({
    method: "POST",
    path: "/billing/payments/capture",
    input: PaymentCaptureInputSchema,
    output: PaymentIntentSchema,
    handler: (ctx, input) => ({
      id: input.paymentIntentId,
      orgId: ctx.orgId,
      amountCents: input.amountCents ?? 0,
      currency: "USD" as const,
      status: "succeeded" as const,
      paymentMethod: null,
      createdAt: "2026-01-01T00:00:00Z",
    }),
  }),
  "billing.voidPayment": defineEndpoint({
    method: "POST",
    path: "/billing/payments/void",
    input: PaymentVoidInputSchema,
    output: OkAckSchema,
    handler: () => OK_ACK,
  }),
  "billing.recordUsage": defineEndpoint({
    method: "POST",
    path: "/billing/usage",
    input: UsageEventSchema,
    output: UsageAggregateSchema,
    handler: (_ctx, input) => ({
      orgId: input.orgId,
      meterKey: input.meterKey,
      range: { start: input.recordedAt, end: input.recordedAt },
      totalQuantity: input.quantity,
      estimatedCostCents: input.quantity * 10,
    }),
  }),
  "billing.createInvoice": defineEndpoint({
    method: "POST",
    path: "/billing/invoices",
    input: InvoiceCreateInputSchema,
    output: InvoiceSummarySchema,
    handler: (ctx, input) => ({
      id: ctx.requestId,
      invoiceNumber: "INV-2026-001",
      status: "open" as const,
      currency: input.currency,
      totalCents: input.totalCents,
      dueAt: input.dueAt,
    }),
  }),
  "billing.listInvoices": defineEndpoint({
    method: "GET",
    path: "/billing/invoices",
    input: InvoiceFilterSchema,
    output: InvoiceListResponseSchema,
    handler: () => ({ items: [], total: 0, nextCursor: null }),
  }),
  "billing.patchInvoice": defineEndpoint({
    method: "PATCH",
    path: "/billing/invoices/:id",
    input: InvoicePatchRequestSchema,
    output: OkAckSchema,
    handler: () => OK_ACK,
  }),
  "billing.export": defineEndpoint({
    method: "POST",
    path: "/billing/export",
    input: BillingExportInputSchema,
    output: OkAckSchema,
    handler: () => OK_ACK,
  }),
  "webhooks.create": defineEndpoint({
    method: "POST",
    path: "/webhooks",
    input: WebhookCreateInputSchema,
    output: WebhookEndpointSchema,
    handler: (ctx, input) => ({
      ...input,
      id: ctx.requestId,
      secret: "whsec_0123456789abcdefghijklmnop",
      createdAt: "2026-01-01T00:00:00Z",
    }),
  }),
  "webhooks.patch": defineEndpoint({
    method: "PATCH",
    path: "/webhooks/:id",
    input: WebhookUpdateRequestSchema,
    output: OkAckSchema,
    handler: () => OK_ACK,
  }),
  "events.ingestBatch": defineEndpoint({
    method: "POST",
    path: "/events/batch",
    input: EventBatchIngestSchema,
    output: BatchAckResponseSchema,
    handler: (_ctx, input) => ({
      accepted: input.events.length,
      rejected: 0,
      processedAt: "2026-01-01T00:00:00Z",
    }),
  }),
  "events.replay": defineEndpoint({
    method: "POST",
    path: "/events/replay",
    input: EventReplayInputSchema,
    output: OkAckSchema,
    handler: () => OK_ACK,
  }),
  "events.dispatchCommand": defineEndpoint({
    method: "POST",
    path: "/commands",
    input: CommandMessageSchema,
    output: OkAckSchema,
    handler: (_ctx, input) => {
      void input.kind;
      return OK_ACK;
    },
  }),
  "analytics.query": defineEndpoint({
    method: "POST",
    path: "/analytics/query",
    input: AnalyticsQuerySchema,
    output: AnalyticsReportSchema,
    handler: (ctx) => ({
      queryId: ctx.requestId,
      generatedAt: "2026-01-01T00:00:00Z",
      series: [],
      totals: {},
    }),
  }),
  "analytics.export": defineEndpoint({
    method: "POST",
    path: "/analytics/export",
    input: AnalyticsQuerySchema,
    output: ExportJobSchema,
    handler: (ctx, input) => ({
      jobId: ctx.requestId,
      orgId: input.orgId,
      query: input,
      format: "csv" as const,
      status: "queued" as const,
      createdAt: "2026-01-01T00:00:00Z",
    }),
  }),
  "audit.list": defineEndpoint({
    method: "GET",
    path: "/audit",
    input: AuditTrailQuerySchema,
    output: AuditTrailPageSchema,
    handler: () => ({ items: [], total: 0, nextCursor: null }),
  }),
  "codec.roundtrip": defineEndpoint({
    method: "POST",
    path: "/codec/roundtrip",
    input: CodecRoundtripInputSchema,
    output: CodecRoundtripOutputSchema,
    handler: (_ctx, input) => ({
      numericId: input.id,
      isoDate: input.when.toISOString(),
      qty: input.qty,
    }),
  }),
  "json.echo": defineEndpoint({
    method: "POST",
    path: "/json/echo",
    input: JsonEchoSchema,
    output: JsonEchoSchema,
    handler: (_ctx, input) => input,
  }),
} as const;

export type AppRouterMap = typeof AppRouter;
export type RouterInputs<R extends Record<string, { readonly input: z.ZodType }>> = {
  [K in keyof R]: z.input<R[K]["input"]>;
};
export type RouterOutputs<R extends Record<string, { readonly output: z.ZodType }>> = {
  [K in keyof R]: z.output<R[K]["output"]>;
};
export type AppRouterInputs = RouterInputs<AppRouterMap>;
export type AppRouterOutputs = RouterOutputs<AppRouterMap>;

// Compile-time DTO assignability checks verifying zero type regressions
type Assert<T extends true> = T;
type IsAssignable<From, To> = [From] extends [To] ? true : false;

export type _CheckUserPublicFromFull = Assert<
  IsAssignable<z.output<typeof UserFullProfileSchema>, z.output<typeof UserPublicDtoSchema>>
>;
export type _CheckOrderSummaryFromDetail = Assert<
  IsAssignable<z.output<typeof OrderDetailSchema>, z.output<typeof OrderSummarySchema>>
>;
export type _CheckInvoiceSummaryFromFull = Assert<
  IsAssignable<z.output<typeof InvoiceFullSchema>, z.output<typeof InvoiceSummarySchema>>
>;
export type _CheckIsoCodecInput = Assert<IsAssignable<z.input<typeof IsoDateCodec>, string>>;
export type _CheckIsoCodecOutput = Assert<IsAssignable<z.output<typeof IsoDateCodec>, Date>>;
export type _CheckPipeInput = Assert<IsAssignable<z.input<typeof StringToIntPipeSchema>, string>>;
export type _CheckPipeOutput = Assert<IsAssignable<z.output<typeof StringToIntPipeSchema>, number>>;
export type _CheckDomainEventTag = Assert<IsAssignable<z.output<typeof DomainEventSchema>["type"], string>>;
export type _CheckRouterInputsLogin = Assert<IsAssignable<AppRouterInputs["auth.login"]["email"], string>>;
export type _CheckRouterOutputsCodec = Assert<IsAssignable<AppRouterOutputs["codec.roundtrip"]["numericId"], number>>;

// Retain composite snapshot schemas in module type graph
export type CompositeSchemasTuple = [
  z.output<typeof AdminSnapshotOutputSchema>,
  z.output<typeof CommerceBundleOutputSchema>,
  z.output<typeof BillingOverviewOutputSchema>,
  z.output<typeof OpsDiagnosticsOutputSchema>,
  z.input<typeof UserByIdInputSchema>,
  z.input<typeof OrgByIdInputSchema>,
  z.input<typeof ProductByIdInputSchema>,
  z.input<typeof OrderByIdInputSchema>,
  z.input<typeof InvoiceByIdInputSchema>,
  z.input<typeof WebhookByIdInputSchema>,
  z.input<typeof UsageQueryInputSchema>,
  z.input<typeof StatementQueryInputSchema>,
  z.input<typeof StockQueryInputSchema>,
  z.input<typeof ReviewListInputSchema>,
];
