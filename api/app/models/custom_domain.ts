import { DateTime } from 'luxon';
import { BaseModel, belongsTo, column, scope } from '@adonisjs/lucid/orm';
import Account from './account.js';
import type { BelongsTo } from '@adonisjs/lucid/types/relations';

export default class CustomDomain extends BaseModel {
  @column({ isPrimary: true })
  declare id: number;

  @column()
  declare account_id: string;

  @belongsTo(() => Account, { foreignKey: 'account_id' })
  declare account: BelongsTo<typeof Account>;

  @column()
  declare hostname: string;

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime;

  /**
   * Joins `ranked`: each hostname's place in its account, oldest first.
   * The oldest domains stay active after a downgrade, so the place
   * against the plan's limit says whether a domain is active.
   */
  static joinRanked(query: { joinRaw: (sql: string) => unknown }, hostnameColumn: string) {
    query.joinRaw(
      `left join (select hostname, row_number() over (partition by account_id order by created_at, id) as position from custom_domains) as ranked on ranked.hostname = ${hostnameColumn}`
    );
  }

  /**
   * Adds `$extras.is_active`. `domainLimit` is the plan's
   * `customDomains`, where null means no limit.
   */
  static withStatus = scope((query, domainLimit: number | null) => {
    query.select('custom_domains.*');

    if (domainLimit === null) {
      query.select(query.client.raw('1 as is_active'));

      return;
    }

    CustomDomain.joinRanked(query, 'custom_domains.hostname');
    query.select(
      query.client.raw('case when ranked.position <= ? then 1 else 0 end as is_active', [
        domainLimit,
      ])
    );
  });
}
