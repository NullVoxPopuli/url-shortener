import { randomBytes } from 'node:crypto';
import string from '@adonisjs/core/helpers/string';
import { DateTime } from 'luxon';
import { BaseModel, beforeCreate, belongsTo, column, scope } from '@adonisjs/lucid/orm';
import Account from './account.js';
import { DOMAIN } from '#start/env';
import type { BelongsTo } from '@adonisjs/lucid/types/relations';

export interface AndroidApp {
  packageName: string;
  /** SHA-256 fingerprints of the signing certificates. */
  fingerprints: string[];
}

/** An empty list is stored as null. */
const jsonList = {
  prepare: (value?: unknown[] | null) => (value?.length ? JSON.stringify(value) : null),
  consume: (value: string | null) => (value ? JSON.parse(value) : []),
};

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

  @column.dateTime()
  declare dnsVerifiedAt: DateTime | null;

  /** Both the DNS and the certificate were ready. */
  @column.dateTime()
  declare verifiedAt: DateTime | null;

  @column()
  declare cnameLabel: string;

  /** The apps that open this domain's links when they are installed. */
  @column(jsonList)
  declare iosAppIds: string[];

  @column(jsonList)
  declare androidApps: AndroidApp[];

  /**
   * Account names repeat, and so does the count after a removal. The
   * random part makes the label unique to this claim, so a CNAME to it
   * proves that the account controls the hostname's DNS.
   */
  @beforeCreate()
  static async assignCnameLabel(domain: CustomDomain) {
    const client = domain.$trx;
    const account = await Account.findOrFail(domain.account_id, { client });
    const existing = await CustomDomain.query({ client }).where('account_id', account.id);
    // A DNS label has at most 63 characters.
    const name = string.slug(account.name, { lower: true, strict: true }).slice(0, 40);

    domain.cnameLabel = `${name}${existing.length + 1}-${randomBytes(4).toString('hex')}`;
  }

  get cnameTarget() {
    return `${this.cnameLabel}.domains.${DOMAIN}`;
  }

  /**
   * Joins `ranked`: each hostname's place in its account, oldest first.
   * The oldest domains stay active after a downgrade, so the place
   * against the plan's limit says whether a domain is active.
   */
  static joinRanked(
    query: { joinRaw: (sql: string) => unknown },
    hostnameColumn: string,
    accountColumn: string
  ) {
    query.joinRaw(
      `left join (select hostname, account_id, verified_at, row_number() over (partition by account_id order by created_at, id) as position from custom_domains) as ranked on ranked.hostname = ${hostnameColumn} and ranked.account_id = ${accountColumn}`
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

    CustomDomain.joinRanked(query, 'custom_domains.hostname', 'custom_domains.account_id');
    query.select(
      query.client.raw('case when ranked.position <= ? then 1 else 0 end as is_active', [
        domainLimit,
      ])
    );
  });
}
