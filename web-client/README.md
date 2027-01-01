# web-client

The dashboard at `links.nvp.gg`: an Ember app, built with Vite. It gets its data from the API in [`../api`](../api).

## Development

Set up the hosts and the proxy from the [root README](../README.md#development) first. Then, from the root of the repository:

```bash
pnpm install
pnpm start
```

`pnpm start` runs the API and this app. Open http://links.nvp.local. The app itself listens on port 5002, but the login works only on `links.nvp.local`, because the session cookie belongs to `nvp.local`.

In production, the API serves this app. `pnpm build` in `api` builds both, and the "Deploy API" workflow deploys them together.

## Checks

Run these in `web-client`:

```bash
pnpm lint        # ESLint. `pnpm lint --fix` fixes what it can
pnpm typecheck   # types
pnpm test        # builds the tests and runs them in Chrome
```

## Layout

- `app/routes/`: one folder for each route, with `+route.ts` and `+template.gts`. `app/app.ts` maps the folders to Ember's names.
- `app/data/requests.ts`: every request to the API.
- `app/data/schemas.ts` and `app/data/types.ts`: the shape of each resource. A change in one needs the same change in the other.
- `tests/helpers/fixtures.ts`: example data for tests.
