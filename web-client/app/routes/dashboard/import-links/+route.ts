import Route from '@ember/routing/route';
import { service } from '@ember/service';

import { getBillingStatus, getDomains } from '#app/data/requests';

import type { Store } from '@warp-drive/core';

export default class DashboardImportLinksRoute extends Route {
  @service declare store: Store;

  model() {
    const { accountId } = this.modelFor('dashboard') as { accountId: string };

    return {
      accountId,
      billing: this.store.request(getBillingStatus(accountId)),
      domains: this.store.request(getDomains(accountId)),
    };
  }
}
