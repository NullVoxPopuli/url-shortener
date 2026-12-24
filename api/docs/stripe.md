# Stripe: local development & testing

## One-time setup

1. Get a test-mode secret key of the nvp.gg Stripe account (Developers → API keys → `sk_test_...`).
   The test price ids in `app/services/plans.ts` exist only in that account.
   Without access to it, see "Use your own Stripe account" below.
2. Put the key in `api/.env.development`:

   ```bash
   STRIPE_SECRET_KEY=sk_test_...
   ```

3. Forward webhooks to your local API with the Stripe CLI (`stripe login` first,
   choosing the same account):

   ```bash
   stripe listen --forward-to https://api.nvp.local:5001/stripe/webhook --skip-verify
   ```

   `stripe listen` prints a `whsec_...` signing secret → set it as
   `STRIPE_WEBHOOK_SECRET` in `api/.env.development` and restart the API.

4. In the test-mode dashboard, enable **Settings → Checkout & Payment Links →
   Subscriptions → "Limit customers to one subscription"**. This is the only
   real guard against double-checkout races (two open checkout tabs).

## Testing the flow by hand

1. Log into the app, then `POST /v1/billing/checkout` (the web client's upgrade
   button, or curl with your session cookie). Open the returned `url`.
2. Pay with test card `4242 4242 4242 4242`, any future expiry, any CVC.
3. You'll be redirected through `/v1/billing/success` (which syncs eagerly —
   no waiting on webhooks) back to the app.
4. `GET /v1/billing/status` should now show `hasActiveSubscription: true`.
5. `POST /v1/billing/portal` → open the returned `url` to cancel/manage;
   webhook events keep the local row in sync.

Other useful test cards: `4000 0000 0000 9995` (declined),
`4000 0025 0000 3155` (requires 3DS). See https://docs.stripe.com/testing

## Give an account a plan

```bash
cd api
node ace stripe:seed                                       # lists accounts
node ace stripe:seed --account=<id>                        # Base, monthly
node ace stripe:seed --account=<id> --plan=pro --interval=year
```

The account gets an active subscription, paid with the `pm_card_visa` test card.
The command creates only what is missing, so it is safe to run again after `migration:fresh`.
It refuses a live key.

To set a plan without Stripe, use `node ace plan:set`.

## Use your own Stripe account

1. Create a **sandbox** (Stripe dashboard → top-left account picker → "Create sandbox").
2. In the sandbox, create one product for each plan, with a monthly and a yearly price.
3. Put the sandbox's secret key in `api/.env.development`.
4. Run `node ace stripe:prices`. Copy the ids over the test ids in `app/services/plans.ts`,
   and do not commit them.

## Renewals and failed payments

Use [test clocks](https://docs.stripe.com/billing/testing/test-clocks). Stripe deletes the
customers of a clock together with the clock, so the seed command does not use them.
