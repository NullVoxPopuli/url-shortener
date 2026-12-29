import { BaseModel, column } from '@adonisjs/lucid/orm';

export type Target = 'ios' | 'android';

/**
 * Where a link sends one kind of device. Everyone else goes to the
 * link's `original`.
 */
export default class LinkTarget extends BaseModel {
  @column({ isPrimary: true })
  declare id: number;

  @column()
  declare link_id: string;

  @column()
  declare target: Target;

  @column()
  declare url: string;
}
