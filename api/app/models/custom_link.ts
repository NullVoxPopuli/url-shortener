import { DateTime } from 'luxon';
import { BaseModel, belongsTo, column } from '@adonisjs/lucid/orm';
import type { BelongsTo } from '@adonisjs/lucid/types/relations';
import Link from './link.js';

/**
 * A path that a customer chose for a link on their custom domain, such
 * as `spring` in `go.example.com/spring`. Unique among the account's
 * names on the domain.
 */
export default class CustomLink extends BaseModel {
  @column({ isPrimary: true })
  declare id: number;

  @column()
  declare name: string;

  @column()
  declare link_id: string;

  /** The link's domain and account. Neither changes on a link. */
  @column()
  declare domain: string;

  @column()
  declare account_id: string;

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime;

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime;

  @belongsTo(() => Link, { foreignKey: 'link_id' })
  declare link: BelongsTo<typeof Link>;
}
