import { DateTime } from 'luxon';
import { randomUUID } from 'node:crypto';
import { beforeCreate, BaseModel, column, hasMany, belongsTo } from '@adonisjs/lucid/orm';
import User from './user.js';
import AccountMembership from './account_membership.js';
import type { BelongsTo, HasMany } from '@adonisjs/lucid/types/relations';

const ACTIVE_SUBSCRIPTION_STATUSES = new Set([
  // Stripe “active” statuses — grant access while payment is still recoverable.
  // `unpaid` is excluded: all retry attempts are exhausted.
  // `paused` is excluded: the subscription is intentionally suspended.
  'active',
  'trialing',
  'past_due',
]);

export default class Account extends BaseModel {
  static selfAssignPrimaryKey = true;

  @column({ isPrimary: true })
  declare id: string;

  @column()
  declare name: string;

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime;

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime;

  @column()
  declare admin_id: string;

  @column({ columnName: 'is_internal' })
  declare isInternal: boolean;

  @column({ columnName: 'is_personal', consume: (value) => Boolean(value) })
  declare isPersonal: boolean;

  @hasMany(() => AccountMembership, { foreignKey: 'account_id' })
  declare memberships: HasMany<typeof AccountMembership>;

  @column({ columnName: 'stripe_customer_id' })
  declare stripeCustomerId: string | null;

  @column({ columnName: 'stripe_subscription_id' })
  declare stripeSubscriptionId: string | null;

  @column({ columnName: 'stripe_subscription_status' })
  declare stripeSubscriptionStatus: string | null;

  @column({ columnName: 'stripe_price_id' })
  declare stripePriceId: string | null;

  /**
   * The pg driver returns bigint columns as strings; coerce so these
   * are actually the `number | null` they claim to be.
   */
  @column({
    columnName: 'stripe_current_period_start',
    consume: (value) => (value === null ? null : Number(value)),
  })
  declare stripeCurrentPeriodStart: number | null;

  @column({
    columnName: 'stripe_current_period_end',
    consume: (value) => (value === null ? null : Number(value)),
  })
  declare stripeCurrentPeriodEnd: number | null;

  // sqlite hands booleans back as 0 / 1
  @column({
    columnName: 'stripe_cancel_at_period_end',
    consume: (value) => (value === null || value === undefined ? null : Boolean(value)),
  })
  declare stripeCancelAtPeriodEnd: boolean | null;

  @column({ columnName: 'stripe_payment_method_brand' })
  declare stripePaymentMethodBrand: string | null;

  @column({ columnName: 'stripe_payment_method_last4' })
  declare stripePaymentMethodLast4: string | null;

  @column.dateTime({ columnName: 'stripe_last_synced_at' })
  declare stripeLastSyncedAt: DateTime | null;

  @column({ columnName: 'stripe_downgraded_from_price_id' })
  declare stripeDowngradedFromPriceId: string | null;

  @column({
    columnName: 'stripe_downgraded_until',
    consume: (value) => (value === null || value === undefined ? null : Number(value)),
  })
  declare stripeDowngradedUntil: number | null;

  get hasActiveSubscription() {
    if (!this.stripeSubscriptionStatus) return false;

    // If Stripe ever sends an unexpected status, treat it as not active.
    return ACTIVE_SUBSCRIPTION_STATUSES.has(this.stripeSubscriptionStatus);
  }
  /**
   * The account whose subscription sets this account's plan. One
   * subscription, on the owner's personal account, covers every account
   * that person owns. An internal account is its own plan.
   */
  async billingAccount(): Promise<Account> {
    if (this.isPersonal || this.isInternal) return this;

    const owner = await User.findOrFail(this.admin_id);

    return Account.findOrFail(owner.account_id);
  }

  get hasCustomDomain() {
    console.warn(`Custom domain not configured`);
    return false;
  }

  @belongsTo(() => User, { foreignKey: 'admin_id' })
  declare admin: BelongsTo<typeof User>;

  @hasMany(() => User, { foreignKey: 'account_id' })
  declare users: HasMany<typeof User>;

  @beforeCreate()
  static assignUuid(account: Account) {
    account.id ||= randomUUID();
  }
}
