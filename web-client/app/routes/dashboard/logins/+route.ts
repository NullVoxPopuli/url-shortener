import Route from '@ember/routing/route';

export default class DashboardLoginsRoute extends Route {
  /**
   * Set by the API when it could not connect a login.
   */
  queryParams = { login_error: { refreshModel: true } };

  model(params: { login_error?: string }) {
    return { error: params.login_error };
  }
}
