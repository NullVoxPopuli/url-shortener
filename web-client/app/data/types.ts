import type { Type } from '@warp-drive/core/types/symbols';

export type BillingInterval = 'month' | 'year';

export interface PlanPrice {
  id: string;
  amountInCents: number;
}

export interface Plan {
  key: string;
  name: string;
  /**
   * Paid plans only: one Stripe price per billing interval.
   */
  prices?: Record<BillingInterval, PlanPrice>;
  stripeProductId?: string;
  monthlyLinkLimit: number | null;
  /**
   * null = unlimited, 0 = the plan has no editing
   */
  linkEditsPerMonth: number | null;
  linkExpiration: boolean;
  deviceDestinations: boolean;
  socialPreviews: boolean;
  /** Whether custom domains can open installed apps. */
  appLinks: boolean;
}

/**
 * A plan from GET /v1/plans. The id is the plan key.
 */
export interface PlanResource extends Plan {
  id: string;
  prices: Record<BillingInterval, PlanPrice>;
  [Type]: 'plan';
}

export interface Overage {
  resource:
    | 'links'
    | 'linkEdits'
    | 'expiringLinks'
    | 'deviceLinks'
    | 'previewLinks'
    | 'customDomains'
    | 'appDomains'
    | 'apiKeys'
    | 'teammates';
  used: number;
  limit: number;
}

export interface BillingStatus {
  id: string;
  isInternal: boolean;
  hasActiveSubscription: boolean;
  /**
   * The account owner's personal subscription pays for the account, so
   * only the owner can change it.
   */
  canManageBilling: boolean;
  /**
   * The person whose plan covers the account. Teammates ask them about
   * billing and usage.
   */
  owner: { name: string | null };
  stripe: {
    customerId: string | null;
    subscriptionId: string | null;
    subscriptionStatus: string | null;
    priceId: string | null;
    interval: BillingInterval | null;
    currentPeriodStart: string | null;
    currentPeriodEnd: string | null;
    cancelAtPeriodEnd: boolean;
    downgradedFromPriceId: string | null;
    downgradedUntil: number | null;
  };
  plan: Plan;
  /**
   * A downgrade in progress: `plan` stays until `at`, then the account
   * drops to this plan. `overages` is what the account uses today
   * beyond that plan's limits.
   */
  pendingDowngrade: {
    plan: Plan;
    at: number;
    overages: Overage[];
  } | null;
  usage: {
    used: number;
    remaining: number | null;
    periodStart: string | null;
    periodEnd: string | null;
    editsUsed: number;
    editsRemaining: number | null;
  };
  paymentMethod: {
    brand: string | null;
    last4: string | null;
  };
  lastSyncedAt: string | null;
  [Type]: 'billing-status';
}

export interface Link {
  id: string;
  shortUrl: string;
  domain: string | null;
  /** The custom path on the domain. null = only the generated code. */
  path: string | null;
  original: string;
  /**
   * Where iOS and Android visitors go instead. null = `original`
   */
  iosUrl: string | null;
  androidUrl: string | null;
  visits: number;
  createdAt: string;
  updatedAt: string;
  expiresAt: string | null;
  previewTitle: string | null;
  previewDescription: string | null;
  previewImageUrl: string | null;
  deletedAt: string | null;
  /**
   * False when the link's custom domain is over the plan's limit, or no
   * longer in the account. The link does not redirect.
   */
  isActive: boolean;
  /**
   * False until the custom domain's DNS and certificate are ready. The
   * short URL does not work yet.
   */
  isDomainReady: boolean;
  /**
   * Whether the signed-in user can edit or delete this link.
   */
  canChange: boolean;
  [Type]: 'link';
}

export interface ApiUser {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string | null;
  [Type]: 'user';
}

export interface ApiAccount {
  id: string;
  name: string;
  isInternal: boolean | null;
  createdAt: string;
  updatedAt: string | null;
  admin: ApiUser;
  [Type]: 'account';
}

export interface Membership {
  id: string;
  role: 'admin' | 'member';
  createdAt: string;
  user: ApiUser;
  account: ApiAccount;
  [Type]: 'membership';
}

export interface Invitation {
  id: string;
  role: 'admin' | 'member';
  token: string;
  acceptUrl: string;
  createdAt: string;
  expiresAt: string;
  acceptedAt: string | null;
  account: ApiAccount;
  [Type]: 'invitation';
}

export interface AndroidApp {
  packageName: string;
  /** SHA-256 fingerprints of the signing certificates. */
  fingerprints: string[];
}

/**
 * The apps that open a domain's links when they are installed.
 */
export interface DomainApps {
  iosAppIds: string[];
  androidApps: AndroidApp[];
}

export interface CustomDomain extends DomainApps {
  id: string;
  hostname: string;
  createdAt: string;
  /** Where the hostname's CNAME record must point. */
  cnameTarget: string;
  /** Whether the last check found the CNAME record. */
  isDnsVerified: boolean;
  /** False until the DNS and the certificate were ready in a check. */
  isVerified: boolean;
  /**
   * False when the domain is over the plan's limit. Its links do not redirect.
   */
  isActive: boolean;
  account: ApiAccount;
  [Type]: 'custom-domain';
}

export interface ApiKey {
  id: string;
  name: string;
  scopes: string[];
  /**
   * The secret — only present in the create response; it cannot be
   * retrieved again.
   */
  token?: string;
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string | null;
  [Type]: 'api-key';
}

export interface ApiKeyQuota {
  limit: number | null;
  used: number;
  remaining: number | null;
}
