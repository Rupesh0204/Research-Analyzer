# ResearchAI

**A research workspace for asking questions across papers and checking the evidence behind an answer.**

A reader can organize papers by project, compare study methods and limitations, and open a citation to inspect its supporting passage. Saved reports retain their sources and can be exported as TXT or JSON.

**Next.js · TypeScript · Supabase Auth and Storage · PostgreSQL with pgvector · Gemini · Groq · Razorpay**

[Architecture and interview notes](Project%20understanding/portfolio.md) · [Workspace guide](Project%20understanding/workspace.md) · [Deployment checklist](Project%20understanding/deployment.md)

## Try a research question

1. Sign in, open **Workspace** and start a chat. **Documents** also supports individual papers.
2. Upload the [sample paper](test-documents/sample-research-paper.txt) and wait for it to finish indexing. Treat this text as a demo fixture.
3. Ask “How many researchers participated in the survey mentioned in the introduction?” The sample says **1,200**. Open **Supporting quotes** and check the surrounding sentence.
4. Ask “Across how many institutions?” in the same chat. The sample says **45**. Reopen the answer in **History** or find it by keyword in the chat.
5. With Premium, add a second paper, select all ready papers and choose **Generate Insights → Compare**. Check how the table handles a paper with no stated limitations.

## How a report is built

```mermaid
flowchart LR
  Reader[Browser] -->|Sign in| Auth[Supabase Auth]
  Reader -->|Upload| Files[Private Storage]
  Reader -->|Ask| API[Next.js server]
  Files -->|Extract and split text| API
  API -->|Embed text and question| Emb[Gemini embeddings]
  Emb -->|768 dimensions| API
  API <-->|Search each paper| DB[(PostgreSQL and pgvector)]
  API <-->|Selected passages| AI[Gemini or Groq]
  API -->|Check quotes and numbers| Check[Evidence checks]
  Check -->|Save one answer| DB
  Check -->|Report and citations| Reader
```

- **Retrieval.** One question embedding is shared across independent paper searches. Each paper contributes up to five passages. Follow-ups can use four recent matching exchanges to clarify the question.
- **Evidence.** The app checks quote matches against the retrieved text. Structured reports also check numbers and wording. A matched quote helps a reader verify a claim. It cannot guarantee that the interpretation is correct.
- **Privacy.** File access is restricted by account. AI services process the text needed for embeddings and answers. Optional related-paper search sends topic keywords to Semantic Scholar and Crossref. Use documents you are permitted to share with these services.
- **Limits.** PDF files need extractable text. TXT and Markdown are supported. Citations identify passages rather than PDF page numbers. Search can miss a relevant section.

## Plans and payments

| Workspace feature | Free | Premium |
|---|---|---|
| Active files per chat | 1 | 3 |
| Size per file | 5 MB | 20 MB |
| Credits | 10 initially | 50 added each verified monthly payment |
| Saved answers, follow-ups and exports | Yes | Yes |
| Combined answers and comparison | Single paper | Up to three papers |

A completed request costs one credit, including a combined report. The legacy one-time checkout sets the balance to 50. Monthly billing is optional. See [billing behavior](Project%20understanding/monthly-billing.md) for renewals, cancellation and expiry.

## Local setup

1. Use Node.js 22 and run `npm ci`.
2. Copy [.env.template](.env.template) to `.env.local` for a new environment. Supply Supabase and Gemini credentials. Configure Groq for fallback. Keep server secrets private. Use Razorpay test keys for checkout development.
3. For a **new database only**, apply [the base schema](supabase/SUPABASE_SETUP.sql). For billing and feedback, run `npm run release:sql`, review the generated file and follow the [deployment guide](Project%20understanding/deployment.md).
4. For projects and chats, follow the [workspace migration checklist](Project%20understanding/workspace.md). Enable `WORKSPACE_ENABLED=true` only after the migration checks pass. Leave an already configured database intact.
5. Run `npm run dev` and visit [localhost:3000](http://localhost:3000).

## Verification

| Command | Purpose |
|---|---|
| `npm test` | Run application tests with local data and simulated provider responses |
| `npx tsc --noEmit --incremental false` | Check TypeScript |
| `npm run lint` | Check Next.js and React code |
| `npm run build` | Produce a production build |

Use only disposable PostgreSQL databases for the SQL fixtures in `test-documents`. Hosted payment authorization, delivery of emails and live deployment checks require separate verification.

See the [plain-English code guide](Project%20understanding/README.md) for implementation details.
