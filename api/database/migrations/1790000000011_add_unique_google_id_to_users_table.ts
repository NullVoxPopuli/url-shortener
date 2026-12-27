import { BaseSchema } from '@adonisjs/lucid/schema';

export default class extends BaseSchema {
  protected tableName = 'users';

  /**
   * One Google login opens exactly one user, also when two requests race.
   */
  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      table.unique(['oauth_google_id']);
    });
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropUnique(['oauth_google_id']);
    });
  }
}
