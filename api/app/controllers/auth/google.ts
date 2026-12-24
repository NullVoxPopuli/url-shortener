import OAuthController from './oauth.js';

import type { HttpContext } from '@adonisjs/core/http';

export default class GoogleController extends OAuthController {
  protected provider = 'google' as const;
  protected idColumn = 'oauth_google_id' as const;

  protected async findUser(ally: HttpContext['ally']) {
    const { id, name } = await ally.use(this.provider).user();

    /**
     * Without an id, every such login would share one user.
     */
    if (!id) {
      throw new Error('Google did not send a user id');
    }

    /**
     * The id has up to 255 digits, so it must stay a string: as a
     * number it loses digits and could match another person.
     *
     * Google does not promise a name.
     */
    return this.findOrCreate(id, name || 'Google user');
  }
}
