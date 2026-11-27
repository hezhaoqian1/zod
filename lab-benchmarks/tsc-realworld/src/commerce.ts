import * as zm from "zod/mini";
import * as z from "zod/v4";
import {
  AddressSchema,
  BpsRateSchema,
  CommaTagsCodec,
  CurrencySchema,
  IsoDateTimeSchema,
  LocalizationMapSchema,
  LongTextSchema,
  MetadataRecordSchema,
  MoneyCentsSchema,
  NonEmptyStringSchema,
  NonNegativeIntSchema,
  PaginationInputSchema,
  PercentageSchema,
  PositiveIntSchema,
  ShortCodeSchema,
  SlugSchema,
  TagListSchema,
  UrlSchema,
  UuidSchema,
  createListEnvelope,
} from "./common.js";

// 6-step product extend inheritance chain
export const CatalogItemBaseSchema = z.object({
  id: UuidSchema,
  sku: z.string().startsWith("SKU-").max(40),
  slug: SlugSchema,
  active: z.boolean().default(true),
});
export const SellableItemSchema = CatalogItemBaseSchema.extend({
  title: NonEmptyStringSchema,
  subtitle: z.string().max(200).optional(),
  currency: CurrencySchema.default("USD"),
  unitPriceCents: MoneyCentsSchema,
  compareAtCents: MoneyCentsSchema.nullable().default(null),
});
export const PhysicalProductSchema = SellableItemSchema.extend({
  weightGrams: NonNegativeIntSchema,
  dimensionsCm: z.tuple([z.number().positive(), z.number().positive(), z.number().positive()], z.string()),
  hazmatClass: z.enum(["none", "battery", "flammable", "fragile"]).default("none"),
});
export const VariantProductSchema = PhysicalProductSchema.extend({
  parentProductId: UuidSchema.nullable().default(null),
  optionValues: z.record(ShortCodeSchema, NonEmptyStringSchema),
  barcode: z.string().min(8).max(32).optional(),
});
export const LocalizedProductSchema = VariantProductSchema.extend({
  localizedTitles: LocalizationMapSchema,
  description: LongTextSchema.optional(),
  tags: TagListSchema,
  csvTags: CommaTagsCodec.optional(),
});
export const PublishedProductSchema = LocalizedProductSchema.extend({
  status: z.enum(["draft", "review", "published", "discontinued"]),
  publishedAt: IsoDateTimeSchema.nullable().default(null),
  updatedAt: IsoDateTimeSchema,
  seoScore: PercentageSchema.default(0),
});

export const ProductCardSchema = PublishedProductSchema.pick({
  id: true,
  sku: true,
  slug: true,
  title: true,
  currency: true,
  unitPriceCents: true,
  status: true,
});
export const ProductCreateSchema = PublishedProductSchema.omit({
  id: true,
  publishedAt: true,
  updatedAt: true,
  seoScore: true,
});
export const ProductUpdateSchema = ProductCreateSchema.partial();
export const ProductStrictUpdateSchema = ProductUpdateSchema.strict();
export const ProductRequiredPricingSchema = SellableItemSchema.pick({
  sku: true,
  currency: true,
  unitPriceCents: true,
}).required();
export const ProductExtraSpecSchema = z.object({
  warrantyMonths: NonNegativeIntSchema.default(12),
  manufacturerCode: ShortCodeSchema,
  certifications: z.array(ShortCodeSchema).default([]),
});
export const ProductWithSpecsIntersectionSchema = z.intersection(ProductCardSchema, ProductExtraSpecSchema);
export const ProductFlexibleRecordSchema = ProductCardSchema.catchall(z.union([z.string(), z.number()]));

export interface CategoryNode {
  id: string;
  slug: string;
  title: string;
  children: CategoryNode[];
}
export const CategoryNodeSchema: z.ZodType<CategoryNode> = z.lazy(() =>
  z.object({
    id: UuidSchema,
    slug: SlugSchema,
    title: NonEmptyStringSchema,
    children: z.array(CategoryNodeSchema),
  })
);

export const PriceTierSchema = z.object({
  minQty: PositiveIntSchema,
  unitPriceCents: MoneyCentsSchema,
  discountBps: BpsRateSchema.default(0),
});
export const PricingMatrixSchema = z.partialRecord(CurrencySchema, z.array(PriceTierSchema));
export const InventorySlotSchema = z.object({
  warehouseCode: ShortCodeSchema,
  available: NonNegativeIntSchema,
  reserved: NonNegativeIntSchema,
  incoming: NonNegativeIntSchema.default(0),
  restockEta: IsoDateTimeSchema.nullable().default(null),
});
export const WarehouseStockSchema = z.object({
  sku: z.string().startsWith("SKU-"),
  slots: z.array(InventorySlotSchema),
  updatedAt: IsoDateTimeSchema,
});

export const DiscountRuleSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("percentage"), percent: PercentageSchema, maxOffCents: MoneyCentsSchema.optional() }),
  z.object({ kind: z.literal("fixed_amount"), amountCents: MoneyCentsSchema, currency: CurrencySchema }),
  z.object({ kind: z.literal("buy_x_get_y"), buyQty: PositiveIntSchema, getQty: PositiveIntSchema, sku: z.string() }),
  z.object({ kind: z.literal("free_shipping"), minOrderCents: MoneyCentsSchema }),
  z.object({ kind: z.literal("tiered_volume"), tiers: z.array(PriceTierSchema).min(1) }),
]);
export const CouponSchema = z.object({
  id: UuidSchema,
  code: z.string().trim().min(3).max(32),
  rule: DiscountRuleSchema,
  maxRedemptions: PositiveIntSchema.nullable().default(null),
  redemptionCount: NonNegativeIntSchema.default(0),
  expiresAt: IsoDateTimeSchema.nullable().default(null),
});
export const BundleComponentSchema = z.object({
  productId: UuidSchema,
  sku: z.string().startsWith("SKU-"),
  qty: PositiveIntSchema,
});
export const ProductBundleSchema = z.object({
  bundleId: UuidSchema,
  title: NonEmptyStringSchema,
  components: z.array(BundleComponentSchema).min(2),
  bundlePriceCents: MoneyCentsSchema,
});
export const ReviewSchema = z.object({
  id: UuidSchema,
  productId: UuidSchema,
  authorId: UuidSchema,
  rating: z.number().int().min(1).max(5),
  title: NonEmptyStringSchema,
  body: LongTextSchema,
  verifiedPurchase: z.boolean().default(false),
  createdAt: IsoDateTimeSchema,
});
export const ReviewSummarySchema = z.object({
  productId: UuidSchema,
  averageRating: z.number().min(0).max(5),
  totalReviews: NonNegativeIntSchema,
  histogram: z.tuple([
    NonNegativeIntSchema,
    NonNegativeIntSchema,
    NonNegativeIntSchema,
    NonNegativeIntSchema,
    NonNegativeIntSchema,
  ]),
});

// Cart, Checkout, and 6-level Fulfillment graph
export const CartItemSchema = z.object({
  lineId: UuidSchema,
  productId: UuidSchema,
  sku: z.string().startsWith("SKU-"),
  title: NonEmptyStringSchema,
  qty: z.number().int().min(1).max(99),
  unitPriceCents: MoneyCentsSchema,
  discountCents: MoneyCentsSchema.default(0),
  giftWrap: z.boolean().default(false),
});
export const CartTotalsSchema = z.object({
  currency: CurrencySchema,
  subtotalCents: MoneyCentsSchema,
  discountCents: MoneyCentsSchema,
  taxCents: MoneyCentsSchema,
  shippingCents: MoneyCentsSchema,
  totalCents: MoneyCentsSchema,
});
export const CartSchema = z.object({
  cartId: UuidSchema,
  customerId: UuidSchema.nullable(),
  items: z.array(CartItemSchema),
  appliedCoupons: z.array(z.string()).default([]),
  totals: CartTotalsSchema,
  updatedAt: IsoDateTimeSchema,
});
export const CartAddItemInputSchema = CartItemSchema.pick({
  productId: true,
  sku: true,
  qty: true,
  giftWrap: true,
});
export const CartUpdateQtyInputSchema = z.object({
  cartId: UuidSchema,
  lineId: UuidSchema,
  qty: z.number().int().min(0).max(99),
});
export const ShippingOptionSchema = z.object({
  carrierCode: ShortCodeSchema,
  serviceLevel: z.enum(["economy", "standard", "express", "overnight"]),
  costCents: MoneyCentsSchema,
  estimatedDaysMin: PositiveIntSchema,
  estimatedDaysMax: PositiveIntSchema,
});
export const CustomsItemSchema = z.object({
  hsCode: z.string().min(6).max(12),
  originCountry: z.string().length(2),
  declaredValueCents: MoneyCentsSchema,
});
export const CustomsDeclarationSchema = z.object({
  contentsType: z.enum(["merchandise", "gift", "sample", "documents"]),
  items: z.array(CustomsItemSchema).min(1),
  incoterms: z.enum(["DDP", "DDU", "FOB"]).default("DDP"),
});
export const ShipmentCheckpointSchema = z.object({
  timestamp: IsoDateTimeSchema,
  location: NonEmptyStringSchema,
  statusCode: ShortCodeSchema,
  description: NonEmptyStringSchema,
});
export const ShipmentLegSchema = z.object({
  legNumber: PositiveIntSchema,
  carrier: ShortCodeSchema,
  trackingNumber: NonEmptyStringSchema,
  customs: CustomsDeclarationSchema.optional(),
  checkpoints: z.array(ShipmentCheckpointSchema),
});
export const ShipmentSchema = z.object({
  shipmentId: UuidSchema,
  orderId: UuidSchema,
  destination: AddressSchema,
  option: ShippingOptionSchema,
  legs: z.array(ShipmentLegSchema),
  trackingUrl: UrlSchema.nullable().default(null),
  shippedAt: IsoDateTimeSchema.nullable().default(null),
  deliveredAt: IsoDateTimeSchema.nullable().default(null),
});

export const OrderStatusEnumSchema = z.enum([
  "pending",
  "confirmed",
  "allocated",
  "packed",
  "shipped",
  "delivered",
  "partially_refunded",
  "refunded",
  "canceled",
]);
export const OrderLineSchema = CartItemSchema.extend({
  fulfilledQty: NonNegativeIntSchema.default(0),
  refundedQty: NonNegativeIntSchema.default(0),
  taxRateBps: BpsRateSchema.default(0),
});
export const OrderBaseSchema = z.object({
  id: UuidSchema,
  orderNumber: z.string().startsWith("ORD-"),
  orgId: UuidSchema,
  customerId: UuidSchema,
  status: OrderStatusEnumSchema,
  totals: CartTotalsSchema,
  placedAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
});
export const OrderDetailSchema = OrderBaseSchema.extend({
  lines: z.array(OrderLineSchema).min(1),
  shippingAddress: AddressSchema,
  billingAddress: AddressSchema.optional(),
  shipments: z.array(ShipmentSchema).default([]),
  metadata: MetadataRecordSchema.optional(),
});
export const OrderSummarySchema = OrderDetailSchema.pick({
  id: true,
  orderNumber: true,
  customerId: true,
  status: true,
  totals: true,
  placedAt: true,
});
export const OrderCreateInputSchema = OrderDetailSchema.omit({
  id: true,
  orderNumber: true,
  status: true,
  shipments: true,
  placedAt: true,
  updatedAt: true,
});
export const OrderPatchInputSchema = OrderDetailSchema.pick({
  status: true,
  shippingAddress: true,
  metadata: true,
}).partial();
export const CheckoutSessionSchema = z.object({
  sessionId: UuidSchema,
  cart: CartSchema,
  shippingAddress: AddressSchema.optional(),
  selectedShipping: ShippingOptionSchema.optional(),
  expiresAt: IsoDateTimeSchema,
});
export const CheckoutConfirmInputSchema = z.object({
  sessionId: UuidSchema,
  paymentMethodId: UuidSchema,
  idempotencyKey: z.string().min(16).max(64),
});
export const ReturnItemSchema = z.object({
  lineId: UuidSchema,
  qty: PositiveIntSchema,
  reason: z.enum(["damaged", "wrong_item", "fit_issue", "changed_mind", "late"]),
});
export const ReturnRequestSchema = z.object({
  returnId: UuidSchema,
  orderId: UuidSchema,
  items: z.array(ReturnItemSchema).min(1),
  refundAmountCents: MoneyCentsSchema,
  status: z.enum(["requested", "approved", "received", "refunded", "rejected"]),
  requestedAt: IsoDateTimeSchema,
});
export const OrderFilterSchema = PaginationInputSchema.extend({
  orgId: UuidSchema,
  customerId: UuidSchema.optional(),
  status: OrderStatusEnumSchema.optional(),
  minTotalCents: MoneyCentsSchema.optional(),
});
export const OrderListResponseSchema = createListEnvelope(OrderSummarySchema);

export const MiniCartItemSchema = zm.object({
  sku: zm.string(),
  qty: zm.number(),
  unitPriceCents: zm.number(),
});
export const MiniOrderSummarySchema = zm.object({
  id: zm.uuid(),
  orderNumber: zm.string(),
  totalCents: zm.number(),
  items: zm.array(MiniCartItemSchema),
});

export type PublishedProduct = z.infer<typeof PublishedProductSchema>;
export type ProductCard = z.infer<typeof ProductCardSchema>;
export type ProductWithSpecs = z.infer<typeof ProductWithSpecsIntersectionSchema>;
export type OrderDetail = z.infer<typeof OrderDetailSchema>;
export type OrderSummary = z.infer<typeof OrderSummarySchema>;
export type OrderCreateInput = z.input<typeof OrderCreateInputSchema>;
export type OrderCreateOutput = z.output<typeof OrderCreateInputSchema>;
export type CheckoutConfirmInput = z.input<typeof CheckoutConfirmInputSchema>;
export type MiniOrderSummary = zm.infer<typeof MiniOrderSummarySchema>;
