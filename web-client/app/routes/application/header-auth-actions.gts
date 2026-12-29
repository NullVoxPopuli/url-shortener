import Component from '@glimmer/component';
import { service } from '@ember/service';

import config from '#config';
import { keepReturnTo } from '#utils/return-to.ts';

import type RouterService from '@ember/routing/router-service';
import type CurrentUserService from '#services/current-user';

const logoutUrl = config.authOrigin + '/_/auth/logout';

export default class HeaderAuthActions extends Component {
  @service declare currentUser: CurrentUserService;
  @service declare router: RouterService;

  keepReturnTo = (path: string) => keepReturnTo(this.router, path);

  <template>
    {{#if this.currentUser.isAuthenticated}}
      <form class="logout-form" method="post" action={{logoutUrl}}>
        <button type="submit">Logout</button>
      </form>
      <span class="user-name">{{this.currentUser.user.name}}</span>
    {{else}}
      <a href={{this.keepReturnTo "/auth/login"}}>Login</a>
      <a href={{this.keepReturnTo "/auth/signup"}}>Signup</a>
    {{/if}}
  </template>
}
