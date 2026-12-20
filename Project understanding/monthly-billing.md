# Monthly Premium

The default checkout is one-time. Monthly billing needs the [release setup](deployment.md). Existing Premium users are never automatically enrolled.

## What happens on screen

1. Upgrade shows the monthly INR price and number of payments. The server checks the plan again before opening [Razorpay checkout](https://razorpay.com/docs/payments/subscriptions/integration-guide/).
2. Each successful paid month adds 50 credits. A balance of 7 becomes 57. Approval of a payment method alone grants no credits.
3. If confirmation is delayed, use **Check payment** in the same tab. If you close the tab, the webhook and scheduled checks can confirm a paid invoice later.
4. Settings lists the latest payments, current billing status and paid-through date in India time. **Stop autopay** requests [cancellation at the end of an active cycle](https://razorpay.com/docs/api/payments/subscriptions/cancel-subscription/). Unpaid or inactive mandates request immediate cancellation. There is no automatic refund.
5. A failed renewal grants no new credits. The current period remains paid until it ends. The assumed expiry policy spends Premium credits first and keeps only the unused portion of the starting Free balance after downgrade. Previous reports and files remain available.
6. An open subscription prevents account deletion. Stop autopay first and wait for any paid period to finish.

## How the server keeps track

- **monthly_subscriptions** records the account, price, plan, cycles, status and dates. A unique open record prevents two checkouts at once. Interrupted checkout reservations time out after two minutes. Unused Razorpay checkout links are set to expire after one day.
- **monthly_charges** stores the payment ID, billing dates and balance change. Checkout and webhook confirmation use the same database function. A second confirmation cannot award credits twice.
- **monthly_events** records processed [Razorpay events](https://razorpay.com/docs/webhooks/subscriptions/). The webhook verifies the raw body using a [separate secret](https://razorpay.com/docs/webhooks/validate-test/). It checks the current provider status and [invoice](https://razorpay.com/docs/api/payments/subscriptions/fetch-invoices/) so late notifications do not replace newer information.
- The daily job checks pending and expired periods. Upload, retry and research requests also recheck an expired paid balance. When payment status is unclear, the operation asks the user to retry. Monitor failures in the deployment logs.

## Offline checks

Run `npm test`. For an empty disposable PostgreSQL instance only, run `psql -X -v ON_ERROR_STOP=1 -d researchai_disposable -f test-documents/monthly-billing.sql` with permission to create roles. This test creates example roles and tables. Never run this test on Supabase.
