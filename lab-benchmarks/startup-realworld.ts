import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import type { ZodType } from "zod";

const tProcessStart = process.hrtime.bigint();

const exposeGc = (): (() => void) | undefined => (globalThis as { gc?: () => void }).gc;

const args = process.argv.slice(2);
const jsonMode = args.includes("--json");
const coldChildMode = args.includes("--mode=cold");
const allowDist = args.includes("--allow-dist");
const allowNoGc = args.includes("--allow-no-gc");
const coldRunsArg = Number(args.find((a) => a.startsWith("--cold-runs="))?.slice("--cold-runs=".length) ?? 3);
const warmRoundsArg = Number(args.find((a) => a.startsWith("--warm-rounds="))?.slice("--warm-rounds=".length) ?? 5);
const warmBatchArg = Number(args.find((a) => a.startsWith("--warm-batch="))?.slice("--warm-batch=".length) ?? 5);
const COLD_RUNS = Number.isFinite(coldRunsArg) && coldRunsArg >= 1 ? Math.floor(coldRunsArg) : 3;
const WARM_ROUNDS = Number.isFinite(warmRoundsArg) && warmRoundsArg >= 1 ? Math.floor(warmRoundsArg) : 5;
const WARM_BATCH = Number.isFinite(warmBatchArg) && warmBatchArg >= 1 ? Math.floor(warmBatchArg) : 5;

function isSourcePath(resolved: string): boolean {
  return /\/packages\/zod\/src\/.+\.ts$/.test(resolved.replace(/\\/g, "/"));
}

const zodResolved = import.meta.resolve("zod");
const runtimeResolvedFromSource = isSourcePath(zodResolved);
if (!runtimeResolvedFromSource && !allowDist) {
  throw new Error(`Expected @zod/source resolution under packages/zod/src/*.ts (got zod=${zodResolved}).`);
}
if (typeof exposeGc() !== "function" && !allowNoGc) {
  throw new Error("Expected --expose-gc for startup memory and GC isolation (or pass --allow-no-gc).");
}

// dynamic import lets --mode=cold time the real zod module load before building schemas
const tImportStart = process.hrtime.bigint();
const z = await import("zod");
const importMs = Number(process.hrtime.bigint() - tImportStart) / 1e6;

type ZodModule = typeof z;

function collectGc(passes = 4): void {
  const fn = exposeGc();
  if (typeof fn === "function") {
    for (let i = 0; i < passes; i++) fn();
  }
}

function median(sorted: number[]): number {
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function countSchemaNodes(roots: Array<{ _zod: { def: { type: string } } }>): number {
  const seen = new Set<object>();
  const walk = (node: unknown): void => {
    if (!node || typeof node !== "object" || seen.has(node)) return;
    const rec = node as { _zod?: { def?: Record<string, unknown> } };
    if (!rec._zod?.def) return;
    seen.add(node);
    const def = rec._zod.def;
    if (def.shape && typeof def.shape === "object") {
      for (const v of Object.values(def.shape as Record<string, unknown>)) walk(v);
    }
    if (def.innerType) walk(def.innerType);
    if (def.element) walk(def.element);
    if (def.keyType) walk(def.keyType);
    if (def.valueType) walk(def.valueType);
    if (def.in) walk(def.in);
    if (def.out) walk(def.out);
    if (def.left) walk(def.left);
    if (def.right) walk(def.right);
    if (Array.isArray(def.options)) for (const o of def.options) walk(o);
    if (Array.isArray(def.items)) for (const o of def.items) walk(o);
  };
  for (const s of roots) walk(s);
  return seen.size;
}

// 8-domain backend API schema catalogue (~400 schema nodes across Auth, Users, Orgs/RBAC, Billing, Orders, Webhooks, CMS, Analytics)
function buildBackendApiCatalogue(zod: ZodModule): {
  schemas: Array<{ _zod: { def: { type: string } } }>;
  registry: ReturnType<ZodModule["registry"]>;
} {
  const reg = zod.registry<{ id: string; domain: string; title: string }>();
  const exported: Array<{ _zod: { def: { type: string } } }> = [];
  const add = <T extends ZodType>(id: string, domain: string, title: string, schema: T): T => {
    reg.add(schema, { id, domain, title });
    exported.push(schema);
    return schema;
  };

  // shared primitives
  const Uuid = zod.uuid().describe("UUIDv4 identifier");
  const Email = zod.email().trim().describe("normalized email");
  const IsoTs = zod.iso.datetime().describe("RFC 3339 timestamp");
  const Slug = zod
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9-]+$/);
  const NonEmpty = zod.string().trim().min(1).max(255);
  const ShortCode = zod.string().min(2).max(16);
  const UrlStr = zod.url().startsWith("https://");
  const Currency = zod.enum(["USD", "EUR", "GBP", "JPY", "CAD"]);
  const MetadataMap = zod.record(zod.string().min(1).max(64), zod.union([zod.string(), zod.number(), zod.boolean()]));

  // 1. Auth domain
  const Password = zod
    .string()
    .min(12)
    .max(128)
    .refine((s) => /[A-Z]/.test(s) && /\d/.test(s), "requires uppercase and digit");
  const LoginInput = add(
    "auth.login",
    "auth",
    "Login Input",
    zod
      .object({
        email: Email,
        password: zod.string().min(1),
        rememberMe: zod.boolean().default(false),
        deviceId: zod.string().min(8).max(64).optional(),
        userAgent: zod.string().max(300).optional(),
      })
      .meta({ title: "LoginInput", examples: [{ email: "a@b.com", password: "secret", rememberMe: true }] })
  );
  const RegisterInput = add(
    "auth.register",
    "auth",
    "Register Input",
    LoginInput.omit({ rememberMe: true }).extend({
      password: Password,
      fullName: NonEmpty,
      inviteCode: ShortCode.optional(),
      acceptedTermsAt: IsoTs,
    })
  );
  const MfaChallenge = add(
    "auth.mfa",
    "auth",
    "MFA Challenge",
    zod.discriminatedUnion("method", [
      zod.object({ method: zod.literal("totp"), code: zod.string().length(6) }),
      zod.object({ method: zod.literal("sms"), phone: zod.string().startsWith("+"), code: zod.string().length(6) }),
      zod.object({ method: zod.literal("webauthn"), credentialId: NonEmpty, clientDataJSON: NonEmpty }),
      zod.object({ method: zod.literal("recovery"), backupCode: zod.string().min(10).max(20) }),
    ])
  );
  const SessionRecord = add(
    "auth.session",
    "auth",
    "Session Record",
    zod.object({
      sessionId: Uuid,
      userId: Uuid,
      orgId: Uuid.nullable(),
      scopes: zod.array(zod.string().min(1)).max(50),
      issuedAt: IsoTs,
      expiresAt: IsoTs,
      ipAddress: zod.string().optional(),
      revokedAt: IsoTs.nullable().default(null),
    })
  );
  const ApiKeyCreate = add(
    "auth.apiKeyCreate",
    "auth",
    "Create API Key",
    zod.object({
      name: NonEmpty.describe("display label"),
      prefix: zod.string().startsWith("sk_").max(16).default("sk_live"),
      scopes: zod.array(zod.enum(["read", "write", "admin", "billing"])).min(1),
      expiresInDays: zod.number().int().min(1).max(365).optional(),
    })
  );
  const PasswordResetConfirm = add(
    "auth.resetConfirm",
    "auth",
    "Confirm Password Reset",
    zod
      .object({
        token: zod.string().min(24).max(128),
        newPassword: Password,
        confirmPassword: zod.string(),
      })
      .refine((v) => v.newPassword === v.confirmPassword, "passwords must match")
  );

  // 2. Users domain
  const NotificationPrefs = add(
    "users.notifications",
    "users",
    "Notification Preferences",
    zod.object({
      marketingEmail: zod.boolean().default(false),
      securityAlerts: zod.boolean().default(true),
      digestFrequency: zod.enum(["realtime", "daily", "weekly", "never"]).default("daily"),
      webhookUrl: UrlStr.nullable().default(null),
    })
  );
  const UserBase = add(
    "users.base",
    "users",
    "User Entity",
    zod
      .object({
        id: Uuid,
        email: Email,
        handle: Slug,
        displayName: NonEmpty,
        avatarUrl: UrlStr.nullable().default(null),
        bio: zod.string().max(500).optional(),
        locale: zod.string().min(2).max(10).default("en-US"),
        timezone: zod.string().default("UTC"),
        verified: zod.boolean().default(false),
        status: zod.enum(["active", "invited", "suspended", "deleted"]),
        notifications: NotificationPrefs,
        createdAt: IsoTs,
        updatedAt: IsoTs,
      })
      .meta({ title: "User" })
  );
  const UserPublic = add(
    "users.public",
    "users",
    "Public User",
    UserBase.pick({ id: true, handle: true, displayName: true, avatarUrl: true, bio: true })
  );
  const UserCreate = add(
    "users.create",
    "users",
    "Create User",
    UserBase.omit({ id: true, createdAt: true, updatedAt: true, verified: true, status: true })
  );
  const UserUpdate = add("users.update", "users", "Update User", UserCreate.partial());
  const UserSearchQuery = add(
    "users.search",
    "users",
    "Search Users",
    zod.object({
      q: zod.string().trim().max(100).optional(),
      status: zod.enum(["active", "invited", "suspended"]).optional(),
      limit: zod.number().int().min(1).max(100).default(25),
      cursor: zod.string().optional(),
    })
  );

  // 3. Orgs & RBAC domain
  const OrgRole = zod.enum(["owner", "admin", "manager", "member", "viewer"]);
  const Permission = zod.enum([
    "org:read",
    "org:write",
    "billing:read",
    "billing:write",
    "members:invite",
    "members:remove",
    "posts:publish",
    "webhooks:manage",
  ]);
  const OrgBase = add(
    "orgs.base",
    "orgs",
    "Organization",
    zod.object({
      id: Uuid,
      slug: Slug,
      name: NonEmpty,
      domain: zod.string().endsWith(".com").optional(),
      planTier: zod.enum(["free", "pro", "team", "enterprise"]).default("free"),
      seatLimit: zod.number().int().min(1).max(10_000).default(5),
      ssoEnabled: zod.boolean().default(false),
      metadata: MetadataMap.optional(),
      createdAt: IsoTs,
    })
  );
  const OrgCreate = add("orgs.create", "orgs", "Create Org", OrgBase.omit({ id: true, createdAt: true }));
  const OrgUpdate = add("orgs.update", "orgs", "Update Org", OrgCreate.partial());
  const MemberInvite = add(
    "orgs.invite",
    "orgs",
    "Invite Member",
    zod.object({
      orgId: Uuid,
      email: Email,
      role: OrgRole.default("member"),
      customPermissions: zod.array(Permission).max(16).optional(),
      message: zod.string().max(400).optional(),
    })
  );
  const AuditEntry = add(
    "orgs.audit",
    "orgs",
    "Audit Log Entry",
    zod.discriminatedUnion("action", [
      zod.object({ action: zod.literal("member.invited"), actorId: Uuid, email: Email, role: OrgRole, at: IsoTs }),
      zod.object({
        action: zod.literal("member.removed"),
        actorId: Uuid,
        targetId: Uuid,
        reason: zod.string().optional(),
        at: IsoTs,
      }),
      zod.object({
        action: zod.literal("role.changed"),
        actorId: Uuid,
        targetId: Uuid,
        from: OrgRole,
        to: OrgRole,
        at: IsoTs,
      }),
      zod.object({
        action: zod.literal("sso.updated"),
        actorId: Uuid,
        provider: zod.enum(["okta", "google", "saml"]),
        enabled: zod.boolean(),
        at: IsoTs,
      }),
    ])
  );

  // 4. Billing & Invoices domain
  const Money = add(
    "billing.money",
    "billing",
    "Money Amount",
    zod.object({
      amountCents: zod.number().int().min(0),
      currency: Currency,
    })
  );
  const PaymentMethod = add(
    "billing.paymentMethod",
    "billing",
    "Payment Method",
    zod.discriminatedUnion("kind", [
      zod.object({
        kind: zod.literal("card"),
        brand: zod.enum(["visa", "mastercard", "amex"]),
        last4: zod.string().length(4),
        expMonth: zod.number().int().min(1).max(12),
        expYear: zod.number().int().min(2025).max(2050),
      }),
      zod.object({ kind: zod.literal("sepa"), ibanLast4: zod.string().length(4), mandateId: NonEmpty }),
      zod.object({
        kind: zod.literal("ach"),
        routingLast4: zod.string().length(4),
        accountType: zod.enum(["checking", "savings"]),
      }),
      zod.object({ kind: zod.literal("wallet"), provider: zod.enum(["apple_pay", "google_pay"]), tokenRef: NonEmpty }),
    ])
  );
  const InvoiceLine = add(
    "billing.invoiceLine",
    "billing",
    "Invoice Line Item",
    zod.object({
      lineId: Uuid,
      sku: zod.string().startsWith("SKU-").max(40),
      description: NonEmpty,
      quantity: zod.number().int().min(1).max(10_000),
      unitPrice: Money,
      taxRateBps: zod.number().int().min(0).max(5_000).default(0),
    })
  );
  const Invoice = add(
    "billing.invoice",
    "billing",
    "Invoice",
    zod
      .object({
        id: Uuid,
        number: zod.string().startsWith("INV-"),
        orgId: Uuid,
        status: zod.enum(["draft", "open", "paid", "void", "uncollectible"]),
        currency: Currency,
        subtotalCents: zod.number().int().min(0),
        taxCents: zod.number().int().min(0),
        totalCents: zod.number().int().min(0),
        lines: zod.array(InvoiceLine).min(1).max(200),
        paymentMethod: PaymentMethod.nullable(),
        issuedAt: IsoTs,
        dueAt: IsoTs,
        paidAt: IsoTs.nullable().default(null),
        notes: zod.string().max(1000).optional(),
      })
      .refine((inv) => inv.totalCents === inv.subtotalCents + inv.taxCents, "total must equal subtotal + tax")
  );
  const Subscription = add(
    "billing.subscription",
    "billing",
    "Subscription",
    zod.object({
      id: Uuid,
      orgId: Uuid,
      planId: ShortCode,
      interval: zod.enum(["monthly", "yearly"]),
      seats: zod.number().int().min(1),
      status: zod.enum(["trialing", "active", "past_due", "canceled"]),
      currentPeriodStart: IsoTs,
      currentPeriodEnd: IsoTs,
      cancelAtPeriodEnd: zod.boolean().default(false),
    })
  );

  // 5. Orders & Cart domain
  const ShippingAddress = add(
    "orders.address",
    "orders",
    "Shipping Address",
    zod.object({
      recipient: NonEmpty,
      line1: NonEmpty,
      line2: zod.string().max(255).optional(),
      city: NonEmpty,
      region: zod.string().max(64).optional(),
      postalCode: zod.string().trim().min(3).max(20),
      countryCode: zod
        .string()
        .length(2)
        .transform((c) => c.toUpperCase()),
      phone: zod.string().max(32).optional(),
    })
  );
  const CartItem = add(
    "orders.cartItem",
    "orders",
    "Cart Item",
    zod.object({
      productId: Uuid,
      variantId: Uuid.optional(),
      sku: zod.string().startsWith("SKU-"),
      title: NonEmpty,
      qty: zod.number().int().min(1).max(99),
      unitPrice: Money,
      giftWrap: zod.boolean().default(false),
    })
  );
  const Order = add(
    "orders.order",
    "orders",
    "Order",
    zod
      .object({
        id: Uuid,
        orderNumber: zod.string().startsWith("ORD-"),
        customerId: Uuid,
        status: zod.enum(["pending", "confirmed", "packed", "shipped", "delivered", "refunded", "canceled"]),
        items: zod.array(CartItem).min(1).max(100),
        shippingAddress: ShippingAddress,
        billingAddress: ShippingAddress.optional(),
        couponCode: zod.string().trim().min(3).max(32).optional(),
        subtotal: Money,
        shipping: Money,
        total: Money,
        trackingUrl: UrlStr.nullable().default(null),
        placedAt: IsoTs,
        updatedAt: IsoTs,
      })
      .meta({ title: "Order" })
  );
  const OrderSummary = add(
    "orders.summary",
    "orders",
    "Order Summary",
    Order.pick({ id: true, orderNumber: true, status: true, total: true, placedAt: true })
  );
  const CheckoutInput = add(
    "orders.checkout",
    "orders",
    "Checkout Input",
    zod.object({
      cartId: Uuid,
      items: zod.array(CartItem).min(1),
      shippingAddress: ShippingAddress,
      paymentMethod: PaymentMethod,
      couponCode: zod.string().trim().max(32).optional(),
      expressShipping: zod.boolean().default(false),
    })
  );
  const RefundRequest = add(
    "orders.refund",
    "orders",
    "Refund Request",
    zod.object({
      orderId: Uuid,
      amount: Money,
      reason: zod.enum(["damaged", "wrong_item", "late_delivery", "customer_request", "other"]),
      note: zod.string().max(500).optional(),
      restockItems: zod.boolean().default(true),
    })
  );

  // 6. Webhooks & Events domain
  const WebhookEndpoint = add(
    "webhooks.endpoint",
    "webhooks",
    "Webhook Endpoint",
    zod.object({
      id: Uuid,
      orgId: Uuid,
      url: UrlStr,
      secret: zod.string().startsWith("whsec_").min(24),
      enabled: zod.boolean().default(true),
      events: zod.array(zod.string().min(3)).min(1).max(50),
      timeoutMs: zod.number().int().min(1_000).max(30_000).default(10_000),
      maxRetries: zod.number().int().min(0).max(10).default(5),
      createdAt: IsoTs,
    })
  );
  const WebhookUpdate = add(
    "webhooks.update",
    "webhooks",
    "Update Webhook",
    WebhookEndpoint.omit({ id: true, orgId: true, secret: true, createdAt: true }).partial()
  );
  const WebhookEvent = add(
    "webhooks.event",
    "webhooks",
    "Webhook Event Payload",
    zod.discriminatedUnion("type", [
      zod.object({ type: zod.literal("user.created"), id: Uuid, at: IsoTs, data: UserPublic }),
      zod.object({
        type: zod.literal("org.updated"),
        id: Uuid,
        at: IsoTs,
        orgId: Uuid,
        fields: zod.array(zod.string()),
      }),
      zod.object({ type: zod.literal("invoice.paid"), id: Uuid, at: IsoTs, invoiceId: Uuid, total: Money }),
      zod.object({
        type: zod.literal("invoice.failed"),
        id: Uuid,
        at: IsoTs,
        invoiceId: Uuid,
        attempt: zod.number().int().min(1),
      }),
      zod.object({ type: zod.literal("order.shipped"), id: Uuid, at: IsoTs, order: OrderSummary, carrier: NonEmpty }),
      zod.object({ type: zod.literal("order.refunded"), id: Uuid, at: IsoTs, orderId: Uuid, amount: Money }),
    ])
  );

  // 7. CMS & Posts domain
  const MediaAsset = add(
    "cms.media",
    "cms",
    "Media Asset",
    zod.discriminatedUnion("mediaType", [
      zod.object({
        mediaType: zod.literal("image"),
        url: UrlStr,
        width: zod.number().int().min(1),
        height: zod.number().int().min(1),
        alt: zod.string().max(200),
      }),
      zod.object({
        mediaType: zod.literal("video"),
        url: UrlStr,
        durationSec: zod.number().min(0),
        posterUrl: UrlStr.optional(),
      }),
      zod.object({
        mediaType: zod.literal("file"),
        url: UrlStr,
        filename: zod.string().endsWith(".pdf"),
        sizeBytes: zod.number().int().min(1),
      }),
    ])
  );
  const ContentBlock = add(
    "cms.block",
    "cms",
    "Content Block",
    zod.union([
      zod.object({ kind: zod.literal("heading"), level: zod.number().int().min(1).max(6), text: NonEmpty }),
      zod.object({ kind: zod.literal("paragraph"), markdown: zod.string().min(1).max(10_000) }),
      zod.object({ kind: zod.literal("code"), lang: ShortCode.default("ts"), source: zod.string() }),
      zod.object({ kind: zod.literal("callout"), tone: zod.enum(["info", "warn", "danger"]), body: NonEmpty }),
    ])
  );
  const PostBase = add(
    "cms.post",
    "cms",
    "CMS Post",
    zod.object({
      id: Uuid,
      slug: Slug,
      title: zod.string().trim().min(3).max(160).describe("article headline"),
      excerpt: zod.string().max(320).optional(),
      author: UserPublic,
      cover: MediaAsset.nullable().default(null),
      blocks: zod.array(ContentBlock).min(1).max(200),
      tags: zod.array(Slug).max(15).default([]),
      status: zod.enum(["draft", "review", "scheduled", "published", "archived"]).default("draft"),
      seoTitle: zod.string().max(70).optional(),
      seoDescription: zod.string().max(160).optional(),
      publishedAt: IsoTs.nullable().default(null),
      updatedAt: IsoTs,
    })
  );
  const PostCreate = add(
    "cms.postCreate",
    "cms",
    "Create Post",
    PostBase.omit({ id: true, author: true, updatedAt: true })
  );
  const PostUpdate = add("cms.postUpdate", "cms", "Update Post", PostCreate.partial());
  const PostPublished = add(
    "cms.postPublished",
    "cms",
    "Published Post",
    PostBase.extend({ status: zod.literal("published"), publishedAt: IsoTs, canonicalUrl: UrlStr })
  );

  // 8. Analytics & Queries domain
  const DateRange = add(
    "analytics.dateRange",
    "analytics",
    "Date Range",
    zod.object({ start: IsoTs, end: IsoTs }).refine((r) => r.start <= r.end, "start must precede end")
  );
  const FilterClause = add(
    "analytics.filter",
    "analytics",
    "Filter Clause",
    zod.union([
      zod.object({ field: NonEmpty, op: zod.enum(["eq", "neq", "contains"]), value: zod.string() }),
      zod.object({ field: NonEmpty, op: zod.enum(["gt", "gte", "lt", "lte"]), value: zod.number() }),
      zod.object({ field: NonEmpty, op: zod.literal("in"), values: zod.array(zod.string()).min(1).max(50) }),
    ])
  );
  const AnalyticsQuery = add(
    "analytics.query",
    "analytics",
    "Analytics Query",
    zod
      .object({
        orgId: Uuid,
        metrics: zod.array(zod.enum(["dau", "mrr", "arr", "churn", "orders", "latency_p95", "error_rate"])).min(1),
        range: DateRange,
        granularity: zod.enum(["minute", "hour", "day", "week", "month"]).default("day"),
        groupBy: zod.array(ShortCode).max(5).default([]),
        filters: zod.array(FilterClause).max(20).default([]),
        limit: zod.number().int().min(1).max(5_000).default(500),
      })
      .meta({ title: "AnalyticsQuery" })
  );
  const AnalyticsReport = add(
    "analytics.report",
    "analytics",
    "Analytics Report",
    zod.object({
      queryId: Uuid,
      generatedAt: IsoTs,
      rowCount: zod.number().int().min(0),
      series: zod.array(
        zod.object({
          bucket: IsoTs,
          dimensions: zod.record(zod.string(), zod.string()),
          values: zod.record(zod.string(), zod.number()),
        })
      ),
      truncated: zod.boolean().default(false),
    })
  );
  const ExportJobInput = add(
    "analytics.exportJob",
    "analytics",
    "Export Job Input",
    zod.object({
      query: AnalyticsQuery,
      format: zod.enum(["csv", "jsonl", "parquet"]).default("csv"),
      destinationEmail: Email.optional(),
      filename: zod.string().endsWith(".csv").optional(),
    })
  );

  // keep references live in the exported router bundle
  void [
    RegisterInput,
    MfaChallenge,
    SessionRecord,
    ApiKeyCreate,
    PasswordResetConfirm,
    UserUpdate,
    UserSearchQuery,
    OrgUpdate,
    MemberInvite,
    AuditEntry,
    Invoice,
    Subscription,
    CheckoutInput,
    RefundRequest,
    WebhookUpdate,
    WebhookEvent,
    PostUpdate,
    PostPublished,
    AnalyticsReport,
    ExportJobInput,
  ];

  return { schemas: exported, registry: reg };
}

if (coldChildMode) {
  const tBuildStart = process.hrtime.bigint();
  const cat = buildBackendApiCatalogue(z);
  const buildMs = Number(process.hrtime.bigint() - tBuildStart) / 1e6;
  const totalColdMs = Number(process.hrtime.bigint() - tProcessStart) / 1e6;
  collectGc(6);
  const heapUsedBytes = process.memoryUsage().heapUsed;
  const totalSchemaNodes = countSchemaNodes(cat.schemas);
  let sink = 0;
  for (const s of cat.schemas) sink += s._zod.def.type.length;

  process.stdout.write(
    `${JSON.stringify({
      importMs: Number(importMs.toFixed(3)),
      buildMs: Number(buildMs.toFixed(3)),
      totalColdMs: Number(totalColdMs.toFixed(3)),
      retainedHeapBytes: heapUsedBytes,
      exportedSchemas: cat.schemas.length,
      totalSchemaNodes,
      sink,
    })}\n`
  );
  process.exit(0);
}

interface ColdSample {
  importMs: number;
  buildMs: number;
  totalColdMs: number;
  retainedHeapBytes: number;
  exportedSchemas: number;
  totalSchemaNodes: number;
  sink: number;
}

const scriptPath = fileURLToPath(import.meta.url);
const coldSamples: ColdSample[] = [];
const childArgs = [...process.execArgv, scriptPath, "--mode=cold"];
if (allowDist) childArgs.push("--allow-dist");
if (allowNoGc) childArgs.push("--allow-no-gc");

for (let i = 0; i < COLD_RUNS; i++) {
  const out = execFileSync(process.execPath, childArgs, { encoding: "utf8" }).trim();
  const lastLine = out.split(/\r?\n/).at(-1)!;
  coldSamples.push(JSON.parse(lastLine) as ColdSample);
}

// warm batch startup timing (explicit gc between rounds)
const warmSample = buildBackendApiCatalogue(z);
const warmTotalNodes = countSchemaNodes(warmSample.schemas);
const warmNsPerTree: number[] = [];
let warmSink = 0;

for (let r = 0; r < WARM_ROUNDS; r++) {
  collectGc(4);
  const t0 = process.hrtime.bigint();
  for (let i = 0; i < WARM_BATCH; i++) {
    const cat = buildBackendApiCatalogue(z);
    warmSink += cat.schemas.length;
  }
  const elapsedNs = Number(process.hrtime.bigint() - t0);
  warmNsPerTree.push(elapsedNs / WARM_BATCH);
}

// warm retained heap per full API tree (pre-filled sink before baseline snapshot)
const MEM_TREES = 8;
const memSink: Array<ReturnType<typeof buildBackendApiCatalogue> | null> = new Array(MEM_TREES).fill(null);
collectGc(6);
const memBefore = process.memoryUsage().heapUsed;
for (let i = 0; i < MEM_TREES; i++) {
  memSink[i] = buildBackendApiCatalogue(z);
}
collectGc(6);
const memAfter = process.memoryUsage().heapUsed;
let memLiveness = 0;
for (let i = 0; i < MEM_TREES; i++) {
  memLiveness += memSink[i]!.schemas.length;
}
if (memLiveness === 0) throw new Error("unreachable");
const warmRetainedBytesPerTree = Math.max(0, (memAfter - memBefore) / MEM_TREES);

const sortNum = (arr: number[]) => [...arr].sort((a, b) => a - b);
const coldBuildSorted = sortNum(coldSamples.map((s) => s.buildMs));
const coldTotalSorted = sortNum(coldSamples.map((s) => s.totalColdMs));
const coldImportSorted = sortNum(coldSamples.map((s) => s.importMs));
const coldHeapSorted = sortNum(coldSamples.map((s) => s.retainedHeapBytes));
const warmSorted = sortNum(warmNsPerTree);

const coldSummary = {
  runs: COLD_RUNS,
  exportedSchemas: coldSamples[0]!.exportedSchemas,
  totalSchemaNodes: coldSamples[0]!.totalSchemaNodes,
  medianImportMs: Number(median(coldImportSorted).toFixed(3)),
  medianBuildMs: Number(median(coldBuildSorted).toFixed(3)),
  minBuildMs: Number(coldBuildSorted[0]!.toFixed(3)),
  medianTotalColdMs: Number(median(coldTotalSorted).toFixed(3)),
  minTotalColdMs: Number(coldTotalSorted[0]!.toFixed(3)),
  medianRetainedHeapMB: Number((median(coldHeapSorted) / (1024 * 1024)).toFixed(3)),
};

const warmSummary = {
  rounds: WARM_ROUNDS,
  batchSize: WARM_BATCH,
  exportedSchemas: warmSample.schemas.length,
  totalSchemaNodes: warmTotalNodes,
  medianMsPerTree: Number((median(warmSorted) / 1e6).toFixed(3)),
  minMsPerTree: Number((warmSorted[0]! / 1e6).toFixed(3)),
  retainedKBPerTree: Number((warmRetainedBytesPerTree / 1024).toFixed(1)),
};

const report = {
  meta: {
    timestamp: new Date().toISOString(),
    node: process.version,
    platform: `${process.platform}-${process.arch}`,
    exposeGc: typeof exposeGc() === "function",
    runtimeResolvedFromSource,
    rounds: WARM_ROUNDS,
    coldRuns: COLD_RUNS,
    sink: warmSink + memLiveness + coldSamples.reduce((a, b) => a + b.sink, 0),
  },
  cold: coldSummary,
  warm: warmSummary,
  // compare.ts-compatible results array for strict before/after diffing
  results: [
    {
      name: "realworld.coldBuild",
      iterations: 1,
      rounds: COLD_RUNS,
      minNsPerOp: Number((coldSummary.minBuildMs * 1e6).toFixed(2)),
      medianNsPerOp: Number((coldSummary.medianBuildMs * 1e6).toFixed(2)),
    },
    {
      name: "realworld.coldTotal",
      iterations: 1,
      rounds: COLD_RUNS,
      minNsPerOp: Number((coldSummary.minTotalColdMs * 1e6).toFixed(2)),
      medianNsPerOp: Number((coldSummary.medianTotalColdMs * 1e6).toFixed(2)),
    },
    {
      name: "realworld.warmTree",
      iterations: WARM_BATCH,
      rounds: WARM_ROUNDS,
      minNsPerOp: Number(warmSorted[0]!.toFixed(2)),
      medianNsPerOp: Number(median(warmSorted).toFixed(2)),
    },
  ],
};

if (jsonMode) {
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
} else {
  console.log(
    `Zod v4 Real-World Backend Startup Benchmark | node=${report.meta.node} | gc=${report.meta.exposeGc} | source=${runtimeResolvedFromSource}`
  );
  console.log(
    `API catalogue: 8 domains | ${warmSummary.exportedSchemas} exported schemas | ${warmSummary.totalSchemaNodes} unique schema nodes | sink=${report.meta.sink}\n`
  );
  console.log("=== Cold Startup (fresh process: import zod + build full API catalogue) ===");
  console.log(`  runs             : ${coldSummary.runs}`);
  console.log(`  import zod (med) : ${coldSummary.medianImportMs.toFixed(2)} ms`);
  console.log(
    `  build tree (med) : ${coldSummary.medianBuildMs.toFixed(2)} ms (min ${coldSummary.minBuildMs.toFixed(2)} ms)`
  );
  console.log(
    `  total cold (med) : ${coldSummary.medianTotalColdMs.toFixed(2)} ms (min ${coldSummary.minTotalColdMs.toFixed(2)} ms)`
  );
  console.log(`  retained heap    : ${coldSummary.medianRetainedHeapMB.toFixed(2)} MB\n`);
  console.log("=== Warm Batch Startup (repeated full API catalogue construction) ===");
  console.log(`  rounds x batch   : ${warmSummary.rounds} x ${warmSummary.batchSize}`);
  console.log(
    `  build tree (med) : ${warmSummary.medianMsPerTree.toFixed(3)} ms/tree (min ${warmSummary.minMsPerTree.toFixed(3)} ms/tree)`
  );
  console.log(
    `  retained heap    : ${warmSummary.retainedKBPerTree.toFixed(1)} KB/tree (${((warmSummary.retainedKBPerTree * 1024) / warmSummary.totalSchemaNodes).toFixed(0)} B/node)`
  );
}
