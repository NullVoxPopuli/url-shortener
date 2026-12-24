import Component from '@glimmer/component';
import { service } from '@ember/service';

import { keepReturnTo } from '#utils/return-to.ts';

import type RouterService from '@ember/routing/router-service';

interface Signature {
  Args: { href: string };
  Blocks: { default: [] };
}

export class GitHubLink extends Component<Signature> {
  @service declare router: RouterService;

  get href() {
    return keepReturnTo(this.router, this.args.href);
  }

  <template>
    <a class="oauth-link" href={{this.href}}>{{yield}}</a>
  </template>
}
