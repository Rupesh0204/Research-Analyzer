# Phase 7 automated checks

GitHub checks the code on pushes and pull requests. Vercel runs the same checks independently before publishing a new build. A failed check stops that build. GitHub branch protection is a separate owner setting that prevents merging a failed pull request.

## First rollout

1. Commit the changes on a feature branch, push it and open a pull request into `main`. Include the hidden `.github/workflows/ci.yml` file and both package files. Keep private environment files out of Git.
2. In GitHub, open **Actions → ResearchAI CI**. Wait for **ResearchAI checks** to pass. If Actions is disabled, enable GitHub Actions for this repository. The workflow uses only GitHub's checkout and setup-node actions. No GitHub secrets or Vercel token are needed.
3. In Vercel, check that the existing project is connected to this repository and uses `main` for production. Open the pull request's Preview deployment build logs. Look for `npm run verify`, the SQL checks and a successful Next.js build. Keep development dependencies installed. Avoid exposing production secrets to untrusted preview branches.
4. After the first GitHub run, open **Settings → Branches → Add classic branch protection rule** for `main`, or edit the existing rule. Enable **Require a pull request before merging**, **Require status checks to pass before merging**, **Require branches to be up to date before merging** and **Do not allow bypassing the above settings**. Select **ResearchAI checks** from GitHub Actions. If you work alone, leave required approvals off. Save the rule. If branch protection is unavailable on a private Free repository, keep it private and review both checks manually before merging.
5. Merge after the checks and Preview pass. Verify that Vercel builds the merged commit and marks it Ready. Check the production logs for the same command, then sign in and reopen a saved answer. Do not promote a preview with test credentials to production.

## What runs

| File or command | Purpose |
|---|---|
| `.github/workflows/ci.yml` | Uses Node 22 and a read-only repository token. Rejects tracked environment files except the blank template. Runs `npm ci` with the lockfile and then `npm run verify`. Also supports manual runs and merge queues. |
| `package.json` and `package-lock.json` | Define the shared checks and pin the local PostgreSQL test dependency. Use `npm ci` for a fresh installation. |
| `scripts/check-environment.cjs` | configurationErrors checks for server keys exposed as public settings. When Vercel supplies VERCEL_ENV=production it also checks core keys, boolean flags and enabled monthly billing configuration. It reports setting names only. It cannot verify remote credentials. |
| `npm test` | Runs the application test suites with fixtures. Includes checks for invalid deployment settings and private AI error details. |
| `npm run test:sql` | Runs billing and workspace checks in disposable PostgreSQL databases. No live migrations or Supabase credentials are used. |
| `npm run typecheck`, `npm run lint`, `npm run build` | Check TypeScript, lint rules and production compilation. The first failed command stops verification. |
| `vercel.json` | Runs `npm run verify` on Vercel and retains the existing daily billing schedule. Vercel does not wait for the GitHub job. |
| `.gitignore` | Keeps local environment variants and Vercel project files out of new Git changes. It cannot remove secrets already committed. |
| `lib/ai/embeddings.ts` and `lib/ai/document-processor.ts` | Keep raw provider responses and parser details out of normal error messages. |
| Upload, retry and research API routes | Return safe errors for unexpected failures. RetryMessage keeps file recovery advice and ResearchMessage preserves credit refund notices. |

## When a check fails

If **Install locked dependencies** fails with a `picomatch` version conflict, check the committed `package-lock.json`. The current tree uses 4.0.7 for `fdir` and `tinyglobby`, with 2.3.2 nested under `anymatch`, `micromatch` and `readdirp`. Verify changes in a fresh folder with `npm ci`, then `npm ls picomatch --all` and `npm run verify`. A dry run alone can miss dependency conflicts.

Read the first failed command. Fix it on your branch and push again. Run `npm run verify` locally to reproduce code failures. Production-only configuration checks use Vercel's build environment. Check the named variables there and rebuild. Never paste secret values into GitHub logs or issues.

The repository still uses Next.js 14.2.5. Plan a separate upgrade to a supported release and retest authentication, uploads and billing. A passing build does not certify framework security or external services.
