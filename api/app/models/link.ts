import { DateTime } from 'luxon';
import {
  BaseModel,
  beforeCreate,
  beforeFetch,
  beforeFind,
  beforePaginate,
  belongsTo,
  column,
  hasMany,
  scope,
} from '@adonisjs/lucid/orm';
import Account from './account.js';
import type { ModelQueryBuilderContract } from '@adonisjs/lucid/types/model';
import type { BelongsTo, HasMany } from '@adonisjs/lucid/types/relations';
import CustomDomain from './custom_domain.js';
import CustomLink from './custom_link.js';
import LinkTarget from './link_target.js';
import type { Target } from './link_target.js';
import User from './user.js';
import { randomUUID } from 'node:crypto';
import { compressedUUID } from '@nullvoxpopuli/url-compression';
import { DOMAIN } from '#start/env';

/**
 * At least 31, so that a link outlives the month it was deleted in:
 * the monthly quotas count its row and its edits.
 */
const DAYS_TO_RESTORE = 31;

/** The queries that asked for deleted links. */
const includesDeleted = new WeakSet<object>();

type LinkQuery = ModelQueryBuilderContract<typeof Link>;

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

  /**
   * What link-preview crawlers see instead of the destination's own
   * preview. All null = they get the redirect like everyone else.
   */
  @column()
  declare previewTitle: string | null;

  @column()
  declare previewDescription: string | null;

  @column()
  declare previewImageUrl: string | null;

  @column()
  declare visits: number;

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime;

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime;

  @column.dateTime()
  declare expiresAt: DateTime;

  /** A deleted link can be restored until it is erased. */
  @column.dateTime()
  declare deletedAt: DateTime | null;

  @column()
  declare owned_by: string;

  @belongsTo(() => Account, { foreignKey: 'owned_by' })
  declare ownedBy: BelongsTo<typeof Account>;

  @column()
  declare created_by: string;

  @belongsTo(() => User, { foreignKey: 'created_by' })
  declare createdBy: BelongsTo<typeof User>;

  /** The names that the customer chose. The generated code always works too. */
  @hasMany(() => CustomLink, {
    foreignKey: 'link_id',
    onQuery: (query) => query.orderBy('custom_links.id'),
  })
  declare customLinks: HasMany<typeof CustomLink>;

  /** The destinations of devices that do not go to `original`. */
  @hasMany(() => LinkTarget, { foreignKey: 'link_id' })
  declare targets: HasMany<typeof LinkTarget>;

  static selfAssignPrimaryKey = true;

  @beforeCreate()
  static assignUuid(link: Link) {
    link.id = randomUUID();
  }

  /**
   * Queries leave out deleted links by default, so that a query that
   * forgets about them cannot redirect to one or show it.
   */
  @beforeFind()
  @beforeFetch()
  static hideDeleted(query: LinkQuery) {
    if (!includesDeleted.has(query)) query.whereNull('links.deleted_at');
  }

  @beforePaginate()
  static hideDeletedFromCount([countQuery, query]: [LinkQuery, LinkQuery]) {
    // The count query is a clone, so only `query` is known here.
    if (!includesDeleted.has(query)) countQuery.whereNull('links.deleted_at');
  }

  /** Links deleted before this moment are erased. */
  static restorableSince() {
    return DateTime.utc().minus({ days: DAYS_TO_RESTORE });
  }

  static withDeleted = scope((query) => {
    includesDeleted.add(query);
  });

  /** Only the deleted links that can still be restored. */
  static restorable = scope((query) => {
    includesDeleted.add(query);
    query.where('links.deleted_at', '>=', Link.restorableSince().toSQL()!);
  });

  get encodedId() {
    return compressedUUID.encode(this.id);
  }

  /**
   * The link's custom path, or null for none. The API has one path per
   * link for now. Needs `customLinks` to be loaded.
   */
  get path(): string | null {
    return this.customLinks?.[0]?.name ?? null;
  }

  /** null = iOS visitors go to `original`. Needs `targets` to be loaded. */
  get iosUrl() {
    return this.urlOf('ios');
  }

  /** null = Android visitors go to `original`. Needs `targets` to be loaded. */
  get androidUrl() {
    return this.urlOf('android');
  }

  urlOf(target: Target): string | null {
    return this.targets?.find((entry) => entry.target === target)?.url ?? null;
  }

  get shortUrl() {
    return this.shortUrlFor(this.path);
  }

  shortUrlFor(path: string | null) {
    return `https://${this.domain ?? DOMAIN}/${path ?? this.encodedId}`;
  }

  static visibleTo = scope((query, user: User) => {
    query.where('owned_by', user.account_id);
  });

  /**
   * The status scopes below add one column each, so the query selects
   * `links.*` itself.
   *
   * Adds `$extras.domain_is_active`: false when the link's custom domain
   * is past the plan's domain limit, or the link's account no longer has
   * it. `domainLimit` is the plan's `customDomains`, where null means no
   * limit. Also adds `$extras.domain_is_ready`: false until the domain's
   * DNS and certificate are ready.
   */
  static withDomainStatus = scope((query, domainLimit: number | null) => {
    CustomDomain.joinRanked(query, 'links.domain', 'links.owned_by');

    let [isWithinLimit, bindings] =
      domainLimit === null
        ? ['ranked.hostname is not null', []]
        : ['ranked.position <= ?', [domainLimit]];

    query.select(
      query.client.raw(
        `case when links.domain is null or ${isWithinLimit} then 1 else 0 end as domain_is_active`,
        bindings
      ),
      query.client.raw(
        'case when links.domain is null or ranked.verified_at is not null then 1 else 0 end as domain_is_ready'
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
