import { DateTime } from 'luxon';
import { BaseModel, column } from '@adonisjs/lucid/orm';

/**
 * What a deleted link used of the monthly quotas.
 *
 * It does not hold the link's destination,
 * because the user asked for that to be deleted.
 */
export default class DeletedLink extends BaseModel {
  @column({ isPrimary: true })
  declare id: number;

  @column()
  declare account_id: string;

  @column.dateTime()
  declare linkCreatedAt: DateTime;

  /** Only the edits in the UTC month of `deletedAt`, because the quota is monthly. */
  @column()
  declare editsThisMonth: number;

  @column.dateTime({ autoCreate: true })
  declare deletedAt: DateTime;
}
