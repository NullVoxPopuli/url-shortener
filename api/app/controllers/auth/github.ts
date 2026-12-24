import { APP_ORIGIN } from '#start/env';
import Account from '#models/account';
import AccountMembership from '#models/account_membership';
import User from '#models/user';
import db from '@adonisjs/lucid/services/db';
import { glimdownOwner, STAFF_GITHUB_IDS } from '#consts';

import type { HttpContext } from '@adonisjs/core/http';

/**
 * The URL of a path in the app. Anything that would leave the app, such
 * as `//evil.com`, becomes the app's home page.
 */
function appUrl(path: unknown) {
  if (typeof path !== 'string' || !URL.canParse(path, APP_ORIGIN)) return APP_ORIGIN;

  let url = new URL(path, APP_ORIGIN);

  return url.origin === APP_ORIGIN && path !== '/' ? url.toString() : APP_ORIGIN;
}

export default class GitHubController {
  /**
   * `return_to` is the path in the app to open after the login.
   */
  async redirect({ ally, request, session }: HttpContext) {
    session.put('returnTo', request.input('return_to', '/'));

    return ally.use('github').redirect();
  }

  async callback({ ally, session, auth, response }: HttpContext) {
    const gh = ally.use('github');

    /**
     * User has denied access by canceling
     * the login flow
     */
    if (gh.accessDenied()) {
      return 'You have cancelled the login process';
    }

    /**
     * OAuth state verification failed. This happens when the
     * CSRF cookie gets expired.
     */
    if (gh.stateMisMatch()) {
      return 'We are unable to verify the request. Please try again';
    }

    /**
     * GitHub responded with some error
     */
    if (gh.hasError()) {
      return gh.getError();
    }

    /**
     * Access user info
     */
    const ghUser = await gh.user();
    const accessToken = ghUser.token.token;

    const user = await this.findOrCreate(ghUser.id, ghUser.original.login, accessToken);

    if (!user) {
      throw new Error('failed to find / create user');
    }

    await this.ensureSpecialGrants(user);

    await auth.use('web').login(user);
    await auth.authenticate();

    response.redirect(appUrl(session.pull('returnTo')));
  }

  async findOrCreate(id: string | number, name: string, token: string) {
    /**
     * GitHub's user id is numeric; normalize so it stores and
     * compares as a clean string (not "199018.0").
     */
    let githubId = String(Number.parseInt(String(id), 10));

    let user = await User.findBy({ oauth_github_id: githubId });

    if (user) {
      return user;
    }

    /**
     * The user, their personal account, and their admin membership exist
     * together or not at all.
     */
    return db.transaction(async (trx) => {
      let created = new User();
      let account = new Account();

      created.oauth_github_id = githubId;
      created.oauth_github_token = token;
      created.name = name;
      account.name = name;
      account.isPersonal = true;

      created.useTransaction(trx);
      account.useTransaction(trx);

      /**
       * Each associate() saves both sides, so no separate save() is needed.
       */
      await created.related('account').associate(account);
      await account.related('admin').associate(created);

      await AccountMembership.create(
        { account_id: account.id, user_id: created.id, role: 'admin' },
        { client: trx }
      );

      return created;
    });
  }

  /**
   * Staff users get the flag and membership in the glimdown account.
   * Their personal account stays the active/default one.
   */
  async ensureSpecialGrants(user: User) {
    if (!STAFF_GITHUB_IDS.includes(user.oauth_github_id)) return;

    if (!user.isStaff) {
      user.isStaff = true;
      await user.save();
    }

    let glimdown = await Account.find(glimdownOwner.id);

    if (glimdown) {
      await AccountMembership.ensure({
        accountId: glimdown.id,
        userId: user.id,
        role: 'admin',
      });
    }
  }
}
