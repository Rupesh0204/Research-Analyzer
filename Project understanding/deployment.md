# Publish ResearchAI

The files are prepared locally. Publishing code alone cannot create database tables, a payment plan or dashboard secrets. The steps below require owner access.

## 1. Prepare the existing database

- Back up the existing project and check the schema in a test copy. Keep the existing 768-dimensional embeddings, private documents bucket and user data.
- Run `npm run release:sql` to rebuild [supabase/release.sql](../supabase/release.sql) if needed. It is generated locally and ignored by Git. The three source migrations are tracked.
- In Supabase SQL Editor, run the entire generated release file in one transaction. It needs the existing profiles, research_queries and transactions tables. It reuses matching billing and feedback tables, restores missing indexes by name, refreshes functions and reapplies permissions. For error 42P07, replace the old editor contents with the newly generated file. Do not rerun SUPABASE_SETUP.sql or run test files on the live project.
- The release restricts profile edits and installs both payment functions. Apply it **before accepting orders with the new build**. Finish pending one-time payments before switching billing modes.

## 2. Configure the deployment

- Use [.env.template](../.env.template) as a checklist. Keep existing working Supabase, Gemini and Groq settings. Server secrets stay in the deployment environment. Never put them in a NEXT_PUBLIC variable.
- Set FEEDBACK_ADMIN_USER_ID to the intended admin's Supabase Auth UUID. Leaving it empty hides the review page. Ratings and suggestions still save.
- Use Razorpay test credentials and create a monthly INR plan. Enter its plan ID and the agreed number of monthly charges in RAZORPAY_MONTHLY_PLAN_ID and RAZORPAY_MONTHLY_CYCLES. Set RAZORPAY_MONTHLY_ENABLED=true for monthly checkout and keep RAZORPAY_ALLOW_LIVE=false for testing.
- Set two different private values for RAZORPAY_WEBHOOK_SECRET and CRON_SECRET. Both must differ from the API secret. Configure the matching webhook secret in Razorpay for **both** checkout modes. The old API secret no longer works as a webhook secret.
- Point Razorpay to the deployed HTTPS URL ending in `/api/webhook`. Enable payment.captured and the available [subscription events](https://razorpay.com/docs/webhooks/subscriptions/) for authentication, activation, charges, updates, pending or halted payments, cancellation, completion, pausing and resuming.
- In Supabase Auth, check the site URL and the approved `/auth/callback` URL for the deployed domain. Confirm the Vercel project uses the intended environment and database region. Save configuration before building.

## 3. Publish and verify

1. Run `npm test`, `npx tsc --noEmit`, `npx next lint` and `npm run build`. Review and commit the changes yourself. Push or publish when ready.
2. Check the production deployment logs and confirm [the daily schedule](../vercel.json) is registered for `/api/billing/reconcile`. It requests the route at 00:15 UTC daily. Confirm successful execution and review any failed count. This job skips work when monthly billing is off.
3. Sign in as a normal test account. Upload a sample, ask a question, generate insights and verify credits. Reopen History, search, copy and download both formats. Test a failed upload and retry. Compare response times with the earlier deployment.
4. Save and edit feedback, submit a suggestion in Settings and check the admin review page with the configured admin. Normal accounts should not see it.
5. Complete a test checkout. Verify exactly 50 credits are added once even when both confirmation paths run. Verify renewal, failure, recovery and delayed events. Stop autopay in Settings and confirm Razorpay schedules the stop. Verify access until the paid end, downgrade and preserved reports.
6. Decide the expiry policy and confirm the monthly price and cycle count. Only after test approval, configure the matching live keys, live plan and live webhook, then enable RAZORPAY_ALLOW_LIVE and redeploy. Never use a test subscription as a live one. Keep environments separate.

If a deployment fails, keep the database and payment records intact. Reconcile open mandates with Razorpay before changing payment modes or rolling back. Disabling a flag does not cancel existing mandates.

## Phase 8 verification on the published site

These changes require no new environment variables, SQL or monitoring account. Keep the ordinary Next.js build. CI/CD is postponed. Separately review the earlier duplicate billing secret warning and plan an upgrade from Next.js 14.2.5.

1. Confirm that the intended commit is Ready on Vercel. Check the homepage and maintenance notice, then sign in. The Workspace link depends on the existing workspace setting.
2. At phone, tablet and desktop widths, check navigation, dashboard cards, Settings, Upgrade and History. Confirm controls remain reachable with the keyboard. Test a narrow chat with three papers and scroll the comparison.
3. In History, check filters and older pages. Open one saved answer, confirm citations and export it. With the browser offline, open another saved answer, then reconnect and press Retry. Opening a saved report should use no credits.
4. In the project's Vercel runtime logs, filter for `researchai.operation`. Look for `dashboard.load`, `history.list`, `history.open` and `research.generate`. The fields are `operation`, `status` and `duration_ms`. These are server timings. Streaming research reports the internal result status even when the progress stream already opened.
5. Investigate repeated 5xx responses and unusually slow requests. The logs do not send alerts or measure browser rendering. Never share raw logs containing private request details.
