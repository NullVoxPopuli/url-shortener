import Account from '#models/account';
import AccountMembership from '#models/account_membership';
import { glimdownOwner, STAFF_GITHUB_IDS } from '#consts';
import OAuthController from './oauth.js';

import type User from '#models/user';
import type { HttpContext } from '@adonisjs/core/http';

export default class GitHubController extends OAuthController {
  protected provider = 'github' as const;
  protected idColumn = 'oauth_github_id' as const;

  protected async identify(ally: HttpContext['ally']) {
    const { id, original } = await ally.use(this.provider).user();

    /**
     * GitHub's user id is numeric; normalize so it stores and
     * compares as a clean string (not "199018.0").
     */
    return { id: String(Number.parseInt(String(id), 10)), name: original.login };
  }

  protected async afterProof(user: User) {
    await this.ensureSpecialGrants(user);
  }

  /**
   * Staff users get the flag and membership in the glimdown account.
   * Their personal account stays the active/default one.
   */
  async ensureSpecialGrants(user: User) {
    if (!user.oauth_github_id || !STAFF_GITHUB_IDS.includes(user.oauth_github_id)) return;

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
