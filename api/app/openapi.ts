import { JSON_API_MEDIA_TYPE } from '@evoactivity/jsonapi-adonis';
import type { ParameterObject, ResponsesObject, SchemaObject } from 'openapi3-ts/oas31';

/** The key is the name that the docs show for the example. */
type Examples = Record<string, unknown>;

/** The key is the name that the docs show for the example. */
export type Problems = Record<string, Problem>;

interface Problem {
  status: number;
  body: unknown;
}

const PROBLEM_NAMES: Record<number, string> = {
  400: 'Bad request',
  401: 'Not logged in',
  402: 'Your plan does not allow this',
  403: 'Not allowed',
  404: 'Not found',
  409: 'Conflict',
  415: 'Wrong media type',
  422: 'Invalid value',
  429: 'Too many requests',
};

export function pathParam(name: string, description: string): ParameterObject {
  return { in: 'path', name, description, schema: { type: 'string' }, required: true };
}

export function queryParam(
  name: string,
  description: string,
  schema: SchemaObject = { type: 'string' }
): ParameterObject {
  return { in: 'query', name, description, schema, required: false };
}

function content(schema: SchemaObject, examples: Examples, mediaType = JSON_API_MEDIA_TYPE) {
  return {
    [mediaType]: {
      schema,
      examples: Object.fromEntries(
        Object.entries(examples).map(([name, value]) => [name, { value }])
      ),
    },
  };
}

export function requestBody(schema: SchemaObject, examples: Examples) {
  return { required: true, content: content(schema, examples) };
}

/** The schema of a request body with one JSON:API resource. */
export function resourceSchema(
  type: string,
  attributes: Record<string, SchemaObject>,
  { required = [], hasId = false }: { required?: string[]; hasId?: boolean } = {}
): SchemaObject {
  return {
    type: 'object',
    required: ['data'],
    properties: {
      data: {
        type: 'object',
        required: ['type', ...(hasId ? ['id'] : []), 'attributes'],
        properties: {
          type: { type: 'string', enum: [type], description: `Always \`${type}\`.` },
          ...(hasId
            ? { id: { type: 'string', description: 'The same ID as in the URL.' } as const }
            : {}),
          attributes: { type: 'object', required, properties: attributes },
        },
      },
    },
  };
}

export function success(description: string, examples: Examples) {
  return { description, content: content({ type: 'object' }, examples) };
}

/** An error, as `app/exceptions/api_errors.ts` renders it. */
export function problem(status: number, title: string, detail?: string, extra = {}): Problem {
  return {
    status,
    body: {
      jsonapi: { version: '1.1' },
      errors: [{ status: String(status), title, ...(detail ? { detail } : {}), ...extra }],
    },
  };
}

/** The error responses of an endpoint, with one response for each status. */
export function errorResponses(problems: Problems): ResponsesObject {
  let byStatus = Object.groupBy(Object.entries(problems), ([, { status }]) => status);

  return Object.fromEntries(
    Object.entries(byStatus).map(([status, entries]) => {
      let examples = Object.fromEntries(entries!.map(([name, { body }]) => [name, body]));
      let isRateLimit = status === '429';

      return [
        status,
        {
          description: PROBLEM_NAMES[Number(status)]!,
          ...(isRateLimit
            ? {
                headers: {
                  'Retry-After': {
                    description: 'How many seconds to wait before the next request.',
                    schema: { type: 'integer' },
                  },
                },
              }
            : {}),
          // The rate limiter answers before the JSON:API code runs.
          content: content(
            { $ref: '#/components/schemas/Errors' } as SchemaObject,
            examples,
            isRateLimit ? 'application/json' : undefined
          ),
        },
      ];
    })
  );
}
