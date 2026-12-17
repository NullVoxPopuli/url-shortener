import { DateTime } from 'luxon';
import { BaseModel, column, belongsTo, beforeCreate, scope } from '@adonisjs/lucid/orm';
import Account from './account.js';
import type { BelongsTo } from '@adonisjs/lucid/types/relations';
import CustomDomain from './custom_domain.js';
import User from './user.js';
import { randomUUID } from 'node:crypto';
import { compressedUUID } from '@nullvoxpopuli/url-compression';

export default class Link extends BaseModel {
  @column({ isPrimary: true })
  declare id: string;

  @column()
  declare original: string;

  /**
   * null = the default short domain
   */
  @column()
  declare domain: string | null;

  @column()
  declare visits: number;

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime;

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime;

  @column.dateTime()
  declare expiresAt: DateTime;

  @column()
  declare owned_by: string;

  @belongsTo(() => Account, { foreignKey: 'owned_by' })
  declare ownedBy: BelongsTo<typeof Account>;

  @column()
  declare created_by: string;

  @belongsTo(() => User, { foreignKey: 'created_by' })
  declare createdBy: BelongsTo<typeof User>;

  static selfAssignPrimaryKey = true;

  @beforeCreate()
  static assignUuid(link: Link) {
    link.id = randomUUID();
  }

  get encodedId() {
    return compressedUUID.encode(this.id);
  }

  static visibleTo = scope((query, user: User) => {
    query.where('owned_by', user.account_id);
  });

  /**
   * The status scopes below add one column each, so the query selects
   * `links.*` itself.
   *
   * Adds `$extras.domain_is_active`: false when the link's custom domain
   * is past the plan's domain limit, or no longer exists. `domainLimit`
   * is the plan's `customDomains`, where null means no limit.
   */
  static withDomainStatus = scope((query, domainLimit: number | null) => {
    if (domainLimit === null) {
      query.select(query.client.raw('1 as domain_is_active'));

      return;
    }

    CustomDomain.joinRanked(query, 'links.domain');
    query.select(
      query.client.raw(
        'case when links.domain is null or ranked.position <= ? then 1 else 0 end as domain_is_active',
        [domainLimit]
      )
    );
  });

  /**
   * Adds `$extras.can_change` for the user. Until accounts have their own
   * permission settings, a member can change only the links they made,
   * and an admin can change every link of the account.
   */
  static withPermissions = scope((query, userId: string | null) => {
    if (!userId) {
      query.select(query.client.raw('0 as can_change'));

      return;
    }

    query.select(
      query.client.raw(
        `case when exists (
          select 1 from account_memberships as m
          where m.account_id = links.owned_by
            and m.user_id = ?
            and (m.role = 'admin' or m.user_id = links.created_by)
        ) then 1 else 0 end as can_change`,
        [userId]
      )
    );
  });

  static notExpired = scope((query) => {
    // Grouped: an ungrouped OR would let every account's unexpired
    // links through the owner filter that precedes this scope.
    query.where((group) => {
      group.whereNull('expires_at').orWhere('expires_at', '>=', DateTime.utc().toSQLDate());
    });
  });

  static expired = scope((query) => {
    query.where('expires_at', '<=', DateTime.utc().toSQLDate());
  });
}
