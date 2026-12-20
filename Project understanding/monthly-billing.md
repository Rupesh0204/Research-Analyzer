# Monthly Premium preparation

This is a review of the local repository. Monthly billing is still inactive.

## What needs to change

- **Price** — UpgradeView shows ₹1 and a test banner. The server uses NEXT_PUBLIC_PREMIUM_PRICE_PAISE, defaulting to 100 paise. Show the actual monthly plan price and billing mode before consent.
- **Credits** — The order records 40 credits added, but verification sets the balance to 50 regardless of prior usage. Record the actual change. Decide whether unused credits carry over before implementing renewals.
- **Payment confirmation** — Checkout and the webhook write separately. A successful webhook can make checkout report an error. Neither path confirms all database writes succeeded. Save the payment and update access together, once per paid cycle. Repeated confirmations should return the same result.
- **Account deletion** — Deleting a profile removes local transactions. Confirm autopay has stopped before deleting the link to Razorpay.

## Implementation order

1. Prepare a separate SQL migration for subscriptions, paid periods and processed events. Keep existing orders and Premium accounts intact. Never enrol existing users automatically. Check the live schema in the final setup phase.
2. Create a [monthly subscription](https://razorpay.com/docs/api/payments/subscriptions/create-subscription/) on the server. Save its owner, plan ID, subscription ID, status and dates. Reuse a pending checkout to avoid duplicate subscriptions.
3. Use [subscription checkout](https://razorpay.com/docs/payments/subscriptions/integration-guide/) and verify the returned payment against the saved subscription and signed-in owner. Confirm the correct plan, amount, currency and successful charge before granting access. Authorisation alone can be for a smaller amount.
4. Use a separate RAZORPAY_WEBHOOK_SECRET for [webhook validation](https://razorpay.com/docs/webhooks/validate-test/). Handle repeated and delayed [subscription events](https://razorpay.com/docs/webhooks/subscriptions/) without resetting spent credits. A failed renewal grants no new period. Keep access until the paid end date and reconcile missed events before downgrading.
5. Add [end-of-cycle cancellation](https://razorpay.com/docs/api/payments/subscriptions/cancel-subscription/). Show the paid-through date, stop renewal and keep Premium through that date. Cancellation should not trigger a refund. Preserve saved documents and reports after downgrade.

## Owner steps when ready

1. Decide the monthly price, number of billing cycles, credit rollover and treatment of existing one-time Premium accounts.
2. In Razorpay Test Mode, create the monthly plan and keep its ID. Enter credentials only in the project environment. Keep secrets out of chat and Git.
3. During final setup, apply the reviewed migration and configure the test webhook and server settings with guidance.
4. Test checkout, closing the browser, duplicate confirmations, renewal, failed payment, recovery, cancellation, expiry and account deletion before enabling live billing.
