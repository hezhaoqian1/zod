import * as zm from "zod/mini";
import * as z from "zod/v4";
import {
  AddressSchema,
  EmailSchema,
  FeatureFlagsSchema,
  IpAddressSchema,
  IsoDateCodec,
  IsoDateTimeSchema,
  LocaleSchema,
  MetadataRecordSchema,
  NonEmptyStringSchema,
  NonNegativeIntSchema,
  PaginationInputSchema,
  PartialFeatureFlagsSchema,
  PhoneSchema,
  PositiveIntSchema,
  ShortCodeSchema,
  SlugSchema,
  SoftDeleteFieldsSchema,
  TimestampFieldsSchema,
  UrlSchema,
  UuidSchema,
  createListEnvelope,
} from "./common.js";

// 7-step extend inheritance chain mirroring enterprise entity layers
export const EntityBaseSchema = z.object({
  id: UuidSchema,
  version: PositiveIntSchema.default(1),
});
export const AuditedEntitySchema = EntityBaseSchema.extend({
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
  createdBy: UuidSchema.optional(),
});
export const TenantEntitySchema = AuditedEntitySchema.extend({
  orgId: UuidSchema,
  environment: z.enum(["prod", "staging", "dev"]).default("prod"),
});
export const IdentityBaseSchema = TenantEntitySchema.extend({
  email: EmailSchema,
  handle: SlugSchema,
  status: z.enum(["active", "invited", "suspended", "locked", "deleted"]),
});
export const AccountSchema = IdentityBaseSchema.extend({
  displayName: NonEmptyStringSchema,
  avatarUrl: UrlSchema.nullable().default(null),
  locale: LocaleSchema.default("en-US"),
  timezone: z.string().min(2).max(64).default("UTC"),
});
export const UserRecordSchema = AccountSchema.extend({
  phone: PhoneSchema.optional(),
  bio: z.string().max(600).optional(),
  verified: z.boolean().default(false),
  lastLoginAt: IsoDateCodec.nullable().default(null),
  address: AddressSchema.optional(),
});
export const UserFullProfileSchema = UserRecordSchema.extend({
  role: z.enum(["owner", "admin", "manager", "member", "viewer"]),
  mfaEnabled: z.boolean().default(false),
  flags: PartialFeatureFlagsSchema.optional(),
  metadata: MetadataRecordSchema.optional(),
});
export const UserAdminViewSchema = UserFullProfileSchema.extend({
  riskScore: z.number().min(0).max(100).default(0),
  internalNotes: z.string().max(2_000).optional(),
  deletedAt: IsoDateTimeSchema.nullable().default(null),
});

export const UserPublicDtoSchema = UserFullProfileSchema.pick({
  id: true,
  handle: true,
  displayName: true,
  avatarUrl: true,
  bio: true,
});
export const UserCardDtoSchema = UserPublicDtoSchema.pick({
  id: true,
  handle: true,
  displayName: true,
});
export const UserCreateInputSchema = UserRecordSchema.omit({
  id: true,
  version: true,
  createdAt: true,
  updatedAt: true,
  createdBy: true,
  verified: true,
  lastLoginAt: true,
});
export const UserUpdateInputSchema = UserCreateInputSchema.partial();
export const UserStrictPatchSchema = UserUpdateInputSchema.strict();
export const UserRequiredContactSchema = UserCreateInputSchema.pick({
  email: true,
  phone: true,
  displayName: true,
}).required();
export const UserWithCustomAttrsSchema = UserPublicDtoSchema.catchall(z.union([z.string(), z.number(), z.boolean()]));
export const UserSecurityStampSchema = z.object({
  passwordUpdatedAt: IsoDateTimeSchema,
  failedAttempts: NonNegativeIntSchema.default(0),
  lockedUntil: IsoDateTimeSchema.nullable().default(null),
});
export const UserWithSecuritySchema = UserRecordSchema.merge(UserSecurityStampSchema);

export const RoleEnumSchema = z.enum(["owner", "admin", "manager", "member", "viewer", "billing"]);
export const PermissionEnumSchema = z.enum([
  "org:read",
  "org:write",
  "users:read",
  "users:write",
  "billing:read",
  "billing:write",
  "orders:read",
  "orders:write",
  "webhooks:manage",
  "audit:export",
]);
export const RolePermissionMatrixSchema = z.record(RoleEnumSchema, z.array(PermissionEnumSchema));

// 6-level deeply nested organizational hierarchy graph
export const SeatQuotaSchema = z.object({
  maxSeats: PositiveIntSchema,
  usedSeats: NonNegativeIntSchema,
  burstAllowed: z.boolean().default(false),
  overagePolicy: z.enum(["block", "warn", "bill"]).default("warn"),
});
export const SeatAssignmentSchema = z.object({
  seatId: UuidSchema,
  userId: UuidSchema,
  role: RoleEnumSchema,
  permissions: z.array(PermissionEnumSchema),
  quota: SeatQuotaSchema,
});
export const TeamUnitSchema = z.object({
  teamId: UuidSchema,
  name: NonEmptyStringSchema,
  leadUserId: UuidSchema,
  seats: z.array(SeatAssignmentSchema),
});
export const DepartmentUnitSchema = z.object({
  departmentId: UuidSchema,
  code: ShortCodeSchema,
  teams: z.array(TeamUnitSchema),
  budgetOwnerId: UuidSchema.optional(),
});
export const WorkspaceUnitSchema = z.object({
  workspaceId: UuidSchema,
  slug: SlugSchema,
  departments: z.array(DepartmentUnitSchema),
  flags: FeatureFlagsSchema,
});
export const OrganizationTreeSchema = z.object({
  orgId: UuidSchema,
  name: NonEmptyStringSchema,
  workspaces: z.array(WorkspaceUnitSchema),
  timestamps: TimestampFieldsSchema,
  softDelete: SoftDeleteFieldsSchema,
});

export interface TeamHierarchyNode {
  id: string;
  name: string;
  children: TeamHierarchyNode[];
}
export const TeamHierarchyNodeSchema: z.ZodType<TeamHierarchyNode> = z.lazy(() =>
  z.object({
    id: UuidSchema,
    name: NonEmptyStringSchema,
    children: z.array(TeamHierarchyNodeSchema),
  })
);

export const PasswordSchema = z
  .string()
  .min(12)
  .max(128)
  .refine((s) => /[A-Z]/.test(s) && /\d/.test(s), "must include uppercase and digit");
export const LoginInputSchema = z.object({
  email: EmailSchema,
  password: z.string().min(1),
  rememberMe: z.boolean().default(false),
  deviceId: ShortCodeSchema.optional(),
  ipAddress: IpAddressSchema.optional(),
});
export const RegisterInputSchema = LoginInputSchema.omit({ rememberMe: true }).extend({
  password: PasswordSchema,
  displayName: NonEmptyStringSchema,
  handle: SlugSchema,
  inviteCode: ShortCodeSchema.optional(),
});
export const MfaChallengeSchema = z.discriminatedUnion("method", [
  z.object({ method: z.literal("totp"), code: z.string().length(6) }),
  z.object({ method: z.literal("sms"), phone: PhoneSchema, code: z.string().length(6) }),
  z.object({ method: z.literal("email_otp"), email: EmailSchema, code: z.string().length(6) }),
  z.object({ method: z.literal("webauthn"), credentialId: NonEmptyStringSchema, signature: NonEmptyStringSchema }),
  z.object({ method: z.literal("recovery"), backupCode: z.string().min(10).max(24) }),
]);
export const SsoConfigSchema = z.discriminatedUnion("provider", [
  z.object({ provider: z.literal("okta"), issuerUrl: UrlSchema, clientId: NonEmptyStringSchema }),
  z.object({ provider: z.literal("google"), hostedDomain: NonEmptyStringSchema, clientId: NonEmptyStringSchema }),
  z.object({ provider: z.literal("azure_ad"), tenantId: UuidSchema, clientId: NonEmptyStringSchema }),
  z.object({ provider: z.literal("saml"), metadataUrl: UrlSchema, entityId: NonEmptyStringSchema }),
]);
export const SessionSchema = z.object({
  sessionId: UuidSchema,
  userId: UuidSchema,
  orgId: UuidSchema.nullable(),
  scopes: z.array(PermissionEnumSchema),
  issuedAt: IsoDateTimeSchema,
  expiresAt: IsoDateTimeSchema,
  ipAddress: IpAddressSchema.optional(),
});
export const RefreshTokenInputSchema = z.object({
  refreshToken: z.string().min(32).max(512),
  rotate: z.boolean().default(true),
});
export const ApiKeyCreateSchema = z.object({
  name: NonEmptyStringSchema,
  prefix: z.string().startsWith("sk_").max(16).default("sk_live"),
  scopes: z.array(PermissionEnumSchema).min(1),
  expiresInDays: z.number().int().min(1).max(365).optional(),
});
export const ApiKeyRecordSchema = ApiKeyCreateSchema.extend({
  id: UuidSchema,
  orgId: UuidSchema,
  lastUsedAt: IsoDateTimeSchema.nullable().default(null),
  createdAt: IsoDateTimeSchema,
});
export const InviteMemberInputSchema = z.object({
  orgId: UuidSchema,
  email: EmailSchema,
  role: RoleEnumSchema.default("member"),
  permissions: z.array(PermissionEnumSchema).optional(),
});
export const MembershipSchema = z.object({
  id: UuidSchema,
  orgId: UuidSchema,
  userId: UuidSchema,
  role: RoleEnumSchema,
  joinedAt: IsoDateTimeSchema,
});
export const OrgBaseSchema = z.object({
  id: UuidSchema,
  slug: SlugSchema,
  name: NonEmptyStringSchema,
  primaryDomain: z.string().endsWith(".com").optional(),
  planTier: z.enum(["free", "pro", "team", "enterprise"]).default("free"),
  sso: SsoConfigSchema.nullable().default(null),
  flags: PartialFeatureFlagsSchema.default({}),
  createdAt: IsoDateTimeSchema,
});
export const OrgCreateSchema = OrgBaseSchema.omit({ id: true, createdAt: true });
export const OrgUpdateSchema = OrgCreateSchema.partial();
export const NotificationPreferencesSchema = z.object({
  marketing: z.boolean().default(false),
  securityAlerts: z.boolean().default(true),
  digest: z.enum(["realtime", "daily", "weekly", "never"]).default("daily"),
  webhookUrl: UrlSchema.nullable().default(null),
});
export const UserFilterSchema = PaginationInputSchema.extend({
  orgId: UuidSchema,
  q: z.string().trim().max(120).optional(),
  role: RoleEnumSchema.optional(),
  status: z.enum(["active", "invited", "suspended"]).optional(),
});
export const UserListResponseSchema = createListEnvelope(UserPublicDtoSchema);
export const UserBatchUpdateSchema = z.object({
  orgId: UuidSchema,
  updates: z
    .array(z.object({ userId: UuidSchema, patch: UserUpdateInputSchema }))
    .min(1)
    .max(100),
});
export const DeviceTrustSchema = z.object({
  deviceId: ShortCodeSchema,
  fingerprint: z.string().min(16).max(128),
  trusted: z.boolean().default(false),
  lastSeenAt: IsoDateTimeSchema,
});

export const MiniUserSummarySchema = zm.object({
  id: zm.uuid(),
  handle: zm.string(),
  role: zm.enum(["owner", "admin", "member", "viewer"]),
  active: zm.boolean(),
});
export const MiniSessionSchema = zm.object({
  sessionId: zm.uuid(),
  user: MiniUserSummarySchema,
  expiresAt: zm.iso.datetime(),
});

export type UserFullProfile = z.infer<typeof UserFullProfileSchema>;
export type UserPublicDto = z.infer<typeof UserPublicDtoSchema>;
export type UserCreateInput = z.input<typeof UserCreateInputSchema>;
export type UserCreateOutput = z.output<typeof UserCreateInputSchema>;
export type UserUpdateInput = z.input<typeof UserUpdateInputSchema>;
export type OrganizationTree = z.infer<typeof OrganizationTreeSchema>;
export type MfaChallenge = z.infer<typeof MfaChallengeSchema>;
export type MiniUserSummary = zm.infer<typeof MiniUserSummarySchema>;
