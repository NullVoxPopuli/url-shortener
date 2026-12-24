import Route from '@ember/routing/route';

export default class AuthRoute extends Route {
  /**
   * The path to open after the login, for example an invitation.
   */
  queryParams = { return_to: { refreshModel: false } };
}
