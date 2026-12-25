import { APP_ORIGIN } from '#start/env';
import Account from '#models/account';
import AccountMembership from '#models/account_membership';
import User from '#models/user';
import db from '@adonisjs/lucid/services/db';

import type { HttpContext } from '@adonisjs/core/http';
import type { SocialProviders } from '@adonisjs/ally/types';

/**
 * The URL of a path in the app. Anything that would leave the app, such
 * as `//evil.com`, becomes the app's home page.
 */
function appUrl(path: unknown) {
  if (typeof path !== 'string' || !URL.canParse(path, APP_ORIGIN)) return APP_ORIGIN;

  let url = new URL(path, APP_ORIGIN);

  return url.origin === APP_ORIGIN && path !== '/' ? url.toString() : APP_ORIGIN;
}

/**
 * The login flow that every OAuth provider shares.
 */
export default abstract class OAuthController {
  protected abstract provider: keyof SocialProviders;

  /**
   * The column on users that holds the provider's id for the user.
   */
  protected abstract idColumn: 'oauth_github_id' | 'oauth_google_id';

  /**
   * Ask the provider who logged in.
   */
  protected abstract identify(ally: HttpContext['ally']): Promise<{ id: string; name: string }>;

  /**
   * Runs each time a user proves that a login from this provider is theirs.
   */
  protected async afterProof(_user: User) {}

  /**
   * `return_to` is the path in the app to open after the login.
   */
  async redirect({ ally, request, session }: HttpContext) {
    session.put('returnTo', request.input('return_to', '/'));
    // Left over when someone starts to connect a login, but never finishes
    session.forget('connectTo');

    return ally.use(this.provider).redirect();
  }

  /**
   * Like redirect(), but adds the login to the current user instead of
   * logging in.
   */
  async connect({ ally, auth, request, response, session }: HttpContext) {
    const web = auth.use('web');

    if (!(await web.check())) return response.redirect(`${APP_ORIGIN}/auth/login`);

    session.put('returnTo', request.input('return_to', '/'));
    session.put('connectTo', web.user!.id);

    return ally.use(this.provider).redirect();
  }

  async callback({ ally, session, auth, response }: HttpContext) {
    const driver = ally.use(this.provider);
    const connectTo = session.pull('connectTo');

    /**
     * User has denied access by canceling
     * the login flow
     */
    if (driver.accessDenied()) {
      return 'You have cancelled the login process';
    }

    /**
     * OAuth state verification failed. This happens when the
     * CSRF cookie gets expired.
     */
    if (driver.stateMisMatch()) {
      return 'We are unable to verify the request. Please try again';
    }

    /**
     * The provider responded with some error
     */
    if (driver.hasError()) {
      return driver.getError();
    }

    const { id, name } = await this.identify(ally);
    const returnTo = appUrl(session.pull('returnTo'));

    if (connectTo) {
      const web = auth.use('web');

      await web.check();

      /**
       * The person logged out, or in as someone else, since they started.
       */
      if (web.user?.id !== connectTo) {
        return 'We are unable to verify the request. Please try again';
      }

      const problem = await this.addLogin(web.user!, id);

      if (problem) {
        const url = new URL(returnTo);

        url.searchParams.set('login_error', problem);

        return response.redirect(url.toString());
      }

      await this.afterProof(web.user!);

      return response.redirect(returnTo);
    }

    const user = await this.findOrCreate(id, name);

    await this.afterProof(user);
    await auth.use('web').login(user);
    await auth.authenticate();

    response.redirect(returnTo);
  }

  /**
   * Returns why the login cannot be added, or nothing when it is the user's.
   */
  async addLogin(user: User, providerId: string) {
    const owner = await User.findBy({ [this.idColumn]: providerId });

    if (owner) return owner.id === user.id ? undefined : 'taken';
    if (user[this.idColumn]) return 'has_another';

    user[this.idColumn] = providerId;
    await user.save();
  }

  async findOrCreate(providerId: string, name: string) {
    let user = await User.findBy({ [this.idColumn]: providerId });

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

      created[this.idColumn] = providerId;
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
}
