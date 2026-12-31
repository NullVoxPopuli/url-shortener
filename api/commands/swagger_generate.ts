import { BaseCommand } from '@adonisjs/core/ace';
import type { CommandOptions } from '@adonisjs/core/types/ace';
import { stripIndent } from 'common-tags';

export default class SwaggerGenerate extends BaseCommand {
  static commandName = 'swagger:generate';

  static options: CommandOptions = {
    startApp: false,
    allowUnknownFlags: false,
    staysAlive: false,
  };

  async run() {
    await writeToPublic();
  }
}

import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { merge } from 'ts-deepmerge';
import v1 from '#controllers/api/v1/swag';
import type { OpenAPIObject, SchemaObject } from 'openapi3-ts/oas31';
import { JSON_API_MEDIA_TYPE as mimeType } from '@evoactivity/jsonapi-adonis';

import { DOMAIN } from '#start/env';

const HERE = import.meta.dirname;
const PUBLIC = join(HERE, '../public');
const OUTPUT_PATH = join(PUBLIC, 'swagger.json');

const SWAGGER_SCHEMAS: Record<string, SchemaObject> = {
  Errors: {
    type: 'object',
    properties: {
      errors: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            status: { type: 'string', description: 'The HTTP status, as text.' },
            title: { type: 'string', description: 'What went wrong, in a few words.' },
            detail: { type: 'string', description: 'What went wrong, in a full sentence.' },
            code: { type: 'string', description: 'A short code for the error. Often left out.' },
            source: {
              type: 'object',
              description: 'The part of the request that has the problem. Often left out.',
              properties: {
                pointer: { type: 'string', description: 'The place in the body.' },
                parameter: { type: 'string', description: 'The name of the query parameter.' },
              },
            },
          },
        },
      },
    },
  },
};

/**
 * Docs:
 * - https://swagger.io/docs/specification/v3_0/
 */
function generate() {
  const main: OpenAPIObject = {
    openapi: '3.1.0',
    info: {
      title: 'nvp.gg API Documentation',
      version: '1.0.0',
      /**
       * If you copy my project, you are required
       * to open source it.
       *
       * I will take legal action if you try to make money
       * on a closed-source copy of this project.
       */
      license: {
        name: 'GNU AGPLv3',
        url: 'https://choosealicense.com/licenses/agpl-3.0/',
        // @ts-ignore
        sponsor: {
          description: `If you'd like to support me, you can at either GitHub Sponsors, or Ko-Fi`,
          github_sponsors: `https://github.com/sponsors/NullVoxPopuli?frequency=one-time&amount=5`,
          ko_fi: `https://ko-fi.com/nullvoxpopuli`,
        },
        // @ts-ignore
        note: stripIndent`
          If you copy my project, you are required to open source it.

          Open Source software helps everyone out by providing free learning materials and examples to be used in projects that are closed source.

          This project aims to be an example of how to do certain things for others (and mostly myself), and knowledge alone should not be kept secret.

          I am allowed to take legal action if you try to make money
          on a closed-source copy of this project.
        `.replaceAll('\n', ' '),
      },
      contact: {
        name: 'API Support',
        email: 'support@nvp.gg',
        url: 'https://github.com/NullVoxPopuli/url-shortener/issues',
      },
      termsOfService: `https://links.${DOMAIN}/docs/terms`,
      description: stripIndent`
        How to use [nvp.gg](https://nvp.gg) from your own code. The API follows the [\`{ json:api }\`](https://jsonapi.org) rules.

        ## Log in

        The links endpoints work with an API key. Create a key in the dashboard, under "API Keys". Then send it with each request:

        \`Authorization: Bearer nvp_...\`

        - A key works for one account only.
        - A key can do only what its scopes allow. \`links:read\` can see links. \`links:write\` can change them.

        All other endpoints need you to be logged in on the website. API keys do not work there. The list of plans needs no login.

        ## Headers

        Use \`${mimeType}\` for the \`Accept\` header and the \`Content-Type\` header. If you use something else, you get the 415 error.

        ## Limits

        - With an API key: 100 requests each minute. All your keys for one account count together.
        - Without a login: 1 request each minute.
        - The list of plans: 30 requests each minute.

        If you send too many requests, you get the 429 error. The \`Retry-After\` header says how many seconds to wait.

        ## Errors

        When something goes wrong, the response has a list named \`errors\`. Read \`detail\` to see what happened.
      `,
    },
    components: {
      securitySchemes: {
        apiKey: {
          type: 'http',
          scheme: 'bearer',
          description:
            'Your API key. It starts with `nvp_`. Create one in the dashboard, under "API Keys".',
        },
      },
      schemas: {
        ...SWAGGER_SCHEMAS,
      },
    },
    servers: [
      {
        url: 'https://links.nvp.gg/api',
        description: 'The API endpoint for nvp.gg',
      },
    ],
    tags: [],
  };

  return merge(main, v1);
}

export async function writeToPublic() {
  const json = await generate();

  await writeFile(OUTPUT_PATH, JSON.stringify(json));
}
