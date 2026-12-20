# Monthly Premium preparation

Monthly billing is prepared locally and still inactive. The existing checkout has not changed.

## Local database work

The separate [migration](../supabase/monthly_billing.sql) creates three server-only tables. No existing account is enrolled.

- **monthly_subscriptions** links one open subscription per account to its plan, price in paise, cycle count, status and paid dates. The provider status and the paid end date are separate so cancellation can preserve access.
- **monthly_charges** records each payment, billing period and balance before and after payment. The first payment and every paid renewal add 50 credits. A balance of 7 becomes 57. The same payment cannot award credits again.
- **monthly_events** stores processed event IDs for the future webhook handler. A failed payment must never call apply_monthly_charge.

The server must verify each payment before calling apply_monthly_charge. It must check for missed payments before calling expire_monthly_access. A delayed expiry check cannot undo a newer paid period. The proposed expiry rule spends Premium credits first and keeps only unspent Free credits after paid access ends. Confirm this rule before launch.

For a disposable empty PostgreSQL database only, run `psql -X -v ON_ERROR_STOP=1 -d researchai_disposable -f test-documents/monthly-billing.sql` with permission to create roles. The test includes the migration and leaves test roles and tables behind. Never use it on an existing project.

## What needs to change

- **Price** — UpgradeView shows ₹1 and a test banner. The server uses NEXT_PUBLIC_PREMIUM_PRICE_PAISE, defaulting to 100 paise. Show the actual monthly plan price and billing mode before consent.
- **Credits** — The old order records 40 credits added, but verification sets the balance to 50 regardless of prior usage. Use the new monthly credit function when subscription checkout is connected.
- **Payment confirmation** — Checkout and the webhook write separately. A successful webhook can make checkout report an error. Neither path confirms all database writes succeeded. Save the payment and update access together, once per paid cycle. Repeated confirmations should return the same result.
- **Account deletion** — Deleting a profile removes local transactions. Confirm autopay has stopped before deleting the link to Razorpay.

## Implementation order

1. The separate SQL migration is ready for review. Check the live schema and permissions in the final setup phase. Keep existing orders and Premium accounts intact.
2. Create a [monthly subscription](https://razorpay.com/docs/api/payments/subscriptions/create-subscription/) on the server. Save its owner, plan ID, subscription ID, status and dates. Reuse a pending checkout to avoid duplicate subscriptions.
3. Use [subscription checkout](https://razorpay.com/docs/payments/subscriptions/integration-guide/) and verify the returned payment against the saved subscription and signed-in owner. Confirm the correct plan, amount, currency and successful charge before granting access. Authorisation alone can be for a smaller amount.
4. Use a separate RAZORPAY_WEBHOOK_SECRET for [webhook validation](https://razorpay.com/docs/webhooks/validate-test/). Handle repeated and delayed [subscription events](https://razorpay.com/docs/webhooks/subscriptions/) without resetting spent credits. A failed renewal grants no new period. Keep access until the paid end date and reconcile missed events before downgrading.
5. Add [end-of-cycle cancellation](https://razorpay.com/docs/api/payments/subscriptions/cancel-subscription/). Show the paid-through date, stop renewal and keep Premium through that date. Cancellation should not trigger a refund. Preserve saved documents and reports after downgrade.

## Owner steps when ready

1. Decide the monthly price, number of billing cycles, expiry policy and treatment of existing one-time Premium accounts.
2. In Razorpay Test Mode, create the monthly plan and keep its ID. Enter credentials only in the project environment. Keep secrets out of chat and Git.
3. During final setup, apply the reviewed migration and configure the test webhook and server settings with guidance.
4. Test checkout, closing the browser, duplicate confirmations, renewal, failed payment, recovery, cancellation, expiry and account deletion before enabling live billing.
