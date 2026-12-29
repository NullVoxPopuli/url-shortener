import { BaseSchema } from '@adonisjs/lucid/schema';

const TARGETS = [
  { target: 'ios', column: 'ios_url' },
  { target: 'android', column: 'android_url' },
];

/**
 * Moves the device destinations out of `links`, so that a new device
 * needs no new column.
 */
export default class extends BaseSchema {
  async up() {
    this.schema.createTable('link_targets', (table) => {
      table.increments('id').primary();
      table.uuid('link_id').notNullable().references('id').inTable('links').onDelete('CASCADE');
      table.string('target', 32).notNullable();
      table.text('url').notNullable();

      table.unique(['link_id', 'target']);
    });

    for (let { target, column } of TARGETS) {
      this.schema.raw(
        `insert into link_targets (link_id, target, url) select id, '${target}', ${column} from links where ${column} is not null`
      );
      // Raw, because Knex makes the whole table again on SQLite, which
      // would erase the rows that refer to it.
      this.schema.raw(`alter table links drop column ${column}`);
    }
  }

  async down() {
    for (let { target, column } of TARGETS) {
      this.schema.raw(`alter table links add column ${column} text`);
      this.schema.raw(
        `update links set ${column} = (select url from link_targets where link_id = links.id and target = '${target}')`
      );
    }

    this.schema.dropTable('link_targets');
  }
}
