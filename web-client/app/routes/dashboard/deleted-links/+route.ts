import Route from '@ember/routing/route';
import { service } from '@ember/service';

import { getDeletedLinks } from '#app/data/requests';

import type { Store } from '@warp-drive/core';

export default class DashboardDeletedLinksRoute extends Route {
  @service declare store: Store;

  /**
   * nvp.ui's Pagination links change `page` in the URL.
   */
  queryParams = {
    page: { refreshModel: true },
  };

  model(params: { page?: string }) {
    const { accountId } = this.modelFor('dashboard') as { accountId: string };

    return {
      accountId,
      links: this.store.request(getDeletedLinks(accountId, Number(params.page) || 1)),
    };
  }
}
