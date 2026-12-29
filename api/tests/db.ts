import { test } from '@japa/runner';
import { assert } from 'chai';
import type { BaseModel } from '@adonisjs/lucid/orm';
import db from '@adonisjs/lucid/services/db';
import Account from '#models/account';
import User from '#models/user';
import { faker } from '@faker-js/faker';
import { saveLink } from '#services/custom_paths';
import type { LinkExtras } from '#services/custom_paths';
import Link from '#models/link';
import AccountMembership from '#models/account_membership';

export async function changedRecords(klass: typeof BaseModel, fn: () => unknown) {
  let beforeAll = await klass.all();
  let before = beforeAll.length;

  await fn();

  let afterAll = await klass.all();
  let after = afterAll.length;

  assert.strictEqual(
    after,
    before + 1,
    `Before: ${before} After: ${after}. Expected After to be one more than Before.`
  );
}

export async function createNewAccount(options?: {
  account?: Partial<InstanceType<typeof Account>>;
  user?: Partial<InstanceType<typeof User>>;
}) {
  let user!: User;
  let account!: Account;
  await db.transaction(async (trx) => {
    user = new User();
    account = new Account();

    user.name = faker.internet.username();
    account.name = faker.company.name();
    account.isPersonal = true;

    user.useTransaction(trx);
    account.useTransaction(trx);

    if (options?.user) {
      Object.assign(user, options.user);
    }
    if (options?.account) {
      Object.assign(account, options.account);
    }

    await user.related('account').associate(account);
    await account.related('admin').associate(user);

    // mirror signup: the creator is an admin member of their account
    await AccountMembership.create(
      { account_id: account.id, user_id: user.id, role: 'admin' },
      { client: trx }
    );
  });

  return { user, account };
}

export type LinkOptions = Partial<Omit<InstanceType<typeof Link>, keyof LinkExtras>> & LinkExtras;

export async function createLink(
  user: User,
  account: Account,
  urlOrOptions?: string | LinkOptions
) {
  let link = new Link();

  let options =
    typeof urlOrOptions === 'string'
      ? { original: urlOrOptions }
      : urlOrOptions || ({} as LinkOptions);
  let { path, iosUrl, androidUrl, ...columns } = options;

  Object.assign(link, columns);
  link.original =
    'original' in options && options.original
      ? options.original
      : (faker.helpers.arrayElement(nonFreeURLs) ?? faker.internet.url());
  link.owned_by = account.id;
  link.created_by = user.id;
  await saveLink(link, { path, iosUrl, androidUrl });

  return link;
}

const nonFreeURLs = [
  `https://www.google.com/`,
  `https://www.google.com/maps`,
  `https://news.ycombinator.com/`,
  `https://lite.duckduckgo.com/lite`,
];

/**
 * Could be useful if we remove bootstrap.ts' withGlobalTransaction
 */
export async function inTransaction(
  name: string,
  callback: NonNullable<Parameters<typeof test>[1]>
) {
  return test(name, async (...args) => {
    try {
      await db.beginGlobalTransaction();
      await callback(...args);
    } finally {
      await db.rollbackGlobalTransaction();
    }
  });
}
