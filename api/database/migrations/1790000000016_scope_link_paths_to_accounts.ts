import { BaseSchema } from '@adonisjs/lucid/schema';

export default class extends BaseSchema {
  protected tableName = 'links';

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      // A domain can move to another account. The links of the former
      // account must not hold paths there.
      table.dropUnique(['domain', 'path']);
      table.unique(['domain', 'path', 'owned_by']);
    });
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropUnique(['domain', 'path', 'owned_by']);
      table.unique(['domain', 'path']);
    });
  }
}
