import { DateTime } from 'luxon';
import { BaseModel, belongsTo, column } from '@adonisjs/lucid/orm';
import type { BelongsTo } from '@adonisjs/lucid/types/relations';
import Link from './link.js';

/**
 * Names from before links had a `path`. They still resolve, but nothing
 * creates new ones.
 */
export default class CustomLink extends BaseModel {
  @column({ isPrimary: true })
  declare id: number;

  @column()
  declare name: string;

  @column()
  declare link_id: string;

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime;

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime;

  @belongsTo(() => Link, { foreignKey: 'link_id' })
  declare link: BelongsTo<typeof Link>;
}
