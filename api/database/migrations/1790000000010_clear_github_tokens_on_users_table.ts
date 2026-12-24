import { BaseSchema } from '@adonisjs/lucid/schema';

export default class extends BaseSchema {
  /**
   * Nothing reads the tokens after the login.
   *
   * The column stays: SQLite drops a column by rebuilding the table,
   * and the rebuild would cascade to every table that references it.
   */
  async up() {
    this.defer(async (db) => {
      await db
        .from('users')
        .whereNotNull('oauth_github_token')
        .update({ oauth_github_token: null });
    });
  }

  async down() {}
}
