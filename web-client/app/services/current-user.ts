import { tracked } from '@glimmer/tracking';
import Service from '@ember/service';

import config from '#config';
import { shortAccountId } from '#utils/account';

export interface CurrentUserMembership {
  accountId: string;
  accountName: string;
  isPersonal: boolean;
  role: 'admin' | 'member';
}

export type LoginProvider = 'github' | 'google';

interface CurrentUserData {
  id: string | number;
  name: string;
  isStaff: boolean;
  personalAccountId: string;
  logins: LoginProvider[];
  memberships: CurrentUserMembership[];
}

interface CurrentUserResponse {
  authenticated: boolean;
  user: CurrentUserData | null;
}

export default class CurrentUserService extends Service {
  /**
   * Not derived from the promise with `getPromiseState`: that state is still
   * loading when a route reads it right after the promise resolves.
   */
  @tracked user: CurrentUserData | null = null;

  #refreshPromise: Promise<void> | undefined;

  get isAuthenticated() {
    return Boolean(this.user)
  }

  get personalAccountId() {
    return this.user?.personalAccountId ?? null;
  }

  get memberships() {
    return this.user?.memberships ?? [];
  }

  hasLogin(provider: LoginProvider) {
    return this.user?.logins.includes(provider) ?? false;
  }

  /**
   * Accepts a full account id or the 8-char URL slug.
   */
  membershipFor(idOrSlug: string) {
    if (!idOrSlug) return null;

    return this.memberships.find((m) => m.accountId.startsWith(idOrSlug)) ?? null;
  }

  get personalAccountSlug() {
    const id = this.personalAccountId;

    return id ? shortAccountId(id) : null;
  }

  isAdminOf(accountId: string) {
    return this.membershipFor(accountId)?.role === 'admin';
  }

  async loadFromRoute() {
    await (this.#refreshPromise ?? this.refresh());
  }

  refresh() {
    this.#refreshPromise = this.fetchCurrentUser().then((user) => {
      this.user = user;
    });

    return this.#refreshPromise;
  }

  private async fetchCurrentUser(): Promise<CurrentUserData | null> {
    load: {
      try {
        const response = await fetch(`${config.authOrigin}/_/auth/me`, {
          credentials: 'include',
          headers: { Accept: 'application/json' },
        });

        if (!response.ok) break load;

        const data = (await response.json()) as CurrentUserResponse;

        if (data.authenticated) {
          console.debug('Authenticated');

          return data.user;
        }
      } catch (e) {
        console.error(e);
      }
    }

    console.debug('Not authenticated');

    return null;
  }
}
