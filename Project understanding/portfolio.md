# ResearchAI demo and interview guide

## A two-minute demo

1. Open Workspace, create a project and start a chat. Upload the [sample text](../test-documents/sample-research-paper.txt). Use sample material you can show publicly.
2. Ask how many researchers participated in the survey. Open the quote and point out the difference between the sample size of 1,200 and the 45 institutions. Ask a short follow-up about the institutions.
3. With Premium, add another paper, generate one combined report and open Compare. Show a method, a limitation and one source quote. Explain that a blank finding means the retrieved text did not support it.
4. Reopen the report in History, filter by topic and export it. Explain which data the app fetched before opening the report.

Keep a saved example ready in case a free model reaches its quota. Use a test account and avoid showing keys, payment details or private papers.

## Architecture

The [README diagram](../README.md#how-a-report-is-built) follows a research request. This diagram shows how stored records relate.

```mermaid
erDiagram
  PROFILES ||--o{ PROJECTS : owns
  PROFILES ||--o{ CHATS : owns
  PROJECTS o|--o{ CHATS : groups
  CHATS o|--o{ DOCUMENTS : holds
  DOCUMENTS ||--o{ DOCUMENT_CHUNKS : contains
  CHATS o|--o{ RESEARCH_QUERIES : records
  DOCUMENTS o|--o{ RESEARCH_QUERIES : anchors
  RESEARCH_QUERIES o|--o{ FEEDBACK : receives
  PROFILES ||--o{ MONTHLY_SUBSCRIPTIONS : starts
  MONTHLY_SUBSCRIPTIONS ||--o{ MONTHLY_CHARGES : records
```

| Component | Responsibility and trade-off |
|---|---|
| Browser and Next.js | The browser uploads to private storage. Server routes check identity, ownership, file readiness and plan limits before working with a paper. |
| Postgres and pgvector | Each index entry belongs to a document. The first paper anchors a saved query. Its JSON result retains all selected paper IDs and titles so the comparison can be reopened. |
| Retrieval and generation | Search each selected paper independently with one question embedding. This gives every paper space in the prompt, but a five-passage limit can miss details. |
| History and search | History fetches titles and statistics first. Opening a report adds one account-scoped request. Find searches batches of saved chat text in the browser. |
| Billing | Confirm payment details before adding credits. A recorded payment ID prevents repeat credit grants. The scheduled reconciliation job checks delayed events. |
| Monitoring | The server logs operation names, status codes and durations. These help locate slow or failed requests without logging the contents of a paper. |

## Resume bullets

- Built a Next.js and TypeScript research workspace with Supabase authentication, private file uploads and persistent project chats.
- Implemented retrieval-augmented generation with Gemini embeddings and pgvector, combining up to three papers in a single cited report with per-paper evidence checks.
- Developed Razorpay subscription handling with signed webhook verification, duplicate payment protection and scheduled reconciliation. Tested billing behavior with simulated payments.
- Reduced initial History data transfer by fetching report details on demand. Added automated tests for pagination, user isolation and error handling.

## Interview questions

**Why search each paper separately?** A single ranking across all documents can return every passage from one paper. Independent searches reserve space for each study while sharing one question embedding.

**How do you handle a wrong answer?** Quotes must match retrieved text. Structured claims also pass number and wording checks. These checks can miss errors in interpretation, so the reader can inspect the supporting quote.

**What stops one user from reading another user's report?** The server derives the account from the authenticated session and filters by both account ID and report ID. Database policies provide another layer. The detail response is private and is not cached.

**What did the History optimization cost?** Previously the initial page requested 100 complete reports plus a look-ahead row. It now requests compact fields for those rows. Opening one report needs an extra request. Measure both list and open times before quoting a speed improvement.

**How would you measure performance?** Compare the same account and report set before and after deployment. Record History transfer size in browser developer tools, then compare median and slow requests in the server logs. Separate model generation time from page loading time.

**What remains unverified?** Automated tests use fixtures. Describe hosted payment authorisation, visual device checks and live performance only after testing them. CI/CD remains deferred.
