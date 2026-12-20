# ResearchAI

Upload a text-based PDF, TXT or Markdown paper and ask a focused question or generate a research report. The app finds relevant passages and checks quotations and numbers before displaying citations. History keeps previous results, TXT and JSON downloads. Readers can rate answers and send suggestions.

## Start locally

1. Use Node.js 22 and run `npm ci`.
2. For a new checkout, copy [the blank template](.env.template) to `.env.local`. Keep any working local configuration. Keep secrets outside Git.
3. For a new Supabase project only, apply [the base schema](supabase/SUPABASE_SETUP.sql). The existing ResearchAI database already has the base schema.
4. Run `npm run release:sql` and review the generated `supabase/release.sql` before applying it once. This adds billing, feedback and profile permissions. Existing projects need only this update. See the [release checklist](Project%20understanding/deployment.md).
5. Run `npm run dev` and open [localhost](http://localhost:3000). Use [the sample paper](test-documents/sample-research-paper.txt) for a first test.

## How it works

Next.js serves the pages and API. Supabase handles login, private document storage, PostgreSQL and vector search. Gemini produces 768-dimensional embeddings. The app retrieves up to five passages, then asks Gemini or the Groq fallback for an answer. Check important claims against the original paper. Scanned PDFs need a text layer.

Free accounts start with 10 credits and can keep one document up to 5 MB. Premium allows three documents up to 20 MB each. A successful research request costs one credit. The default one-time checkout brings a Free balance up to 50. Optional monthly subscriptions add 50 credits per paid period. See [billing](Project%20understanding/monthly-billing.md).

## Verification

Run `npm test`, `npx tsc --noEmit`, `npx next lint` and `npm run build`. The Node tests use fixed provider responses. The PostgreSQL tests in [monthly-billing.sql](test-documents/monthly-billing.sql) require an empty disposable database. Never run the test SQL on a project database.

The [project guide](Project%20understanding/README.md) explains each screen and helper. The [release checklist](Project%20understanding/deployment.md) covers Supabase, Razorpay, Vercel and live smoke tests. The older guides in test-documents describe previous versions.
