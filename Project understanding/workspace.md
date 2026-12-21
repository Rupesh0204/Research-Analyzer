# Workspace development

## Phase 1 — foundation

The app currently stores files in Storage, text and embeddings in Postgres, and each question and answer together in research_queries. History, Copy, exports, feedback and credits use the same query ID. We keep those IDs and reuse the answers as chat messages. No second copy of the paper or AI response is needed.

**Rollout is deferred.** Leave WORKSPACE_ENABLED unset or false. The new routes stay off and existing screens use their original database columns. The workspace SQL is deliberately separate from the existing billing release. After Phases 1–6, stop for review before the live migration and Phase 7. No CI/CD or deployment setup is part of this phase.

## How data fits together

- A project groups chats. A chat can also stand alone. Removing a project keeps its chats.
- Each imported document gets its own chat. Earlier questions follow their document. Questions with a deleted source appear in an Earlier research chat for their owner.
- Each saved question becomes a user message and its result becomes an assistant message. Failed questions keep their status. Deleting a chat detaches its files and answers so they stay available in Documents and History.
- A Free chat can hold one active file up to 5 MB. Premium allows three up to 20 MB each. PDF, TXT and Markdown share these slots. Processing and ready files count. Failed uploads need a free slot to retry. A downgrade never deletes existing files.
- Each answer uses one credit, including a combined answer. The first selected paper keeps the existing database link. The saved result lists every selected paper by ID and title.

## Files and functions

| File | Purpose |
|---|---|
| supabase/workspace.sql | Adds projects, chats and owner-matched links. workspace_document_limit locks a chat while checking available space. workspace_link_turn assigns each saved question to the source chat. Existing rows are imported once. |
| lib/workspace.ts | workspaceEnabled checks the setting. isWorkspaceId validates IDs. workspaceFields accepts only editable fields. chatMessages formats question and answer pairs for display. |
| app/api/workspace/[resource]/route.ts | workspace checks login and ownership. GET lists projects, chats or message pairs. POST creates a project or chat. PATCH renames, pins or moves a chat. DELETE removes the selected container. |
| app/api/documents | Upload and list accept chat_id. Retry reads the stored chat ID so it cannot use a different chat's free slot. Requests without a chat keep the original upload and listing behavior. |
| app/api/queries/generate/route.ts | An optional chat_id restricts the selected document before starting research or charging a credit. |
| test-documents/release.test.cjs | Exercises the disabled setting, owner checks, message order and compatibility with older document lists. |
| test-documents/workspace.sql | Disposable local test fixtures for import, reruns, ownership, plan limits, retries and preservation. Never paste this test file into Supabase. |

## Phase 2 workspace screens

Open Workspace from the dashboard after rollout. Start a chat, optionally put it in a project and attach files. Reopen the chat to see saved answers. Deleting a project leaves its chats under Unfiled.

| File | What it does and why |
|---|---|
| middleware.ts and app/workspace/page.tsx | Check sign-in, the workspace setting and the account profile before showing the page. |
| DashLayout.tsx and DashSidebar.tsx | Show the Workspace link only when enabled so existing users avoid an unavailable page. |
| components/workspace/Workspace.tsx | newChat creates a chat, visit opens it by URL and change saves edits. Search, pin, rename, move and delete help organize long chat lists. |
| components/workspace/client.ts | requestJson handles API errors. loadList fetches every page. visibleChats filters and sorts chats. newChatTitle avoids duplicate defaults. remainingSlots checks how many files fit. |
| components/workspace/ChatRoom.tsx | Shows saved messages and loads earlier ones with loadOlder. Submitting a question uses the selected file and keeps the existing downloads and feedback controls. |
| components/workspace/Papers.tsx | update handles uploads and file actions. Files upload in sequence so a failure can be shown separately. Preview opens a paper inside the chat. |
| app/api/documents/preview/route.ts | Checks the account, chat and file before returning a temporary link so the file can stay private. |
| lib/upload-paper.ts and DocumentsPage.tsx | uploadPaper sends the file to storage and starts indexing. Both screens share this code. The original Documents screen still works without a chat ID. |
| components/workspace/Workspace.module.css | Sizes the sidebar, chat and paper preview. Small screens can hide the sidebar to make room for messages. |
| test-documents/release.test.cjs | Local checks cover chat lists, file limits, upload failures, older uploads and preview permissions. |

## API notes for Phase 2

Use /api/workspace/projects and /api/workspace/chats. Create with a title. Use ?id= for edits and deletion. Set project_id to null to move a chat out of a project. Lists support search, offset and limit. Chats also support project_id=none for unfiled chats.

GET /api/workspace/messages?chat_id= returns the latest page in chronological order. Pagination counts question and answer pairs. Save new turns through the existing research endpoint. Use /api/documents/list?chat_id= to list attached files.

The future database rollout requires PostgreSQL 15 or newer, the existing ResearchAI schema and the Supabase roles. Before rollout, check the actual schema and backup. Enabling the flag before the tables exist will cause workspace requests to fail.

## Phase 3 combined answers and follow-ups

Premium chats start with all ready papers selected. Choose one paper to focus on it. Paper numbers follow upload order. Generate Insights puts each paper's findings in one report. Ask a question to compare studies, then follow up with a short question like “Why?”.

| File | What it does and why |
|---|---|
| components/workspace/ChatRoom.tsx and client.ts | submit sends the paper IDs. askPapers reads progress updates and displays the saved response once checks finish. Unchecked model text stays hidden. |
| app/api/queries/generate/route.ts | generate checks the plan, ownership, chat and readiness of every paper before charging once. combinedEvidence labels figures, measurements, tables and references by paper. Older clients still receive ordinary JSON. |
| lib/ai/chat-context.ts | recentTurns keeps up to four matching exchanges from the last twelve completed requests in the same chat. Changing papers keeps unrelated answers out. combineReports renumbers citations so each link points to the right quote. |
| lib/ai/rag-pipeline.ts | runRAGPipeline prepares one search vector. retrieve finds up to five passages independently per paper so one study cannot take all the space. |
| lib/ai/llm.ts | generateResearchReport requests one response. Each insight report is checked against its own paper. customAnswer checks quotes against newly retrieved passages. A warning identifies papers without verified quotes. Earlier answers only help interpret the question. |
| types/index.ts, ResultView.tsx and HistoryView.tsx | ResearchResult keeps paper names and IDs. Readers can identify paper numbers and find saved answers by any included title. |
| lib/report-text.ts and app/api/queries/export/route.ts | Keep the paper names with copied and downloaded reports so readers can trace the evidence later. |
| test-documents/research.test.cjs and release.test.cjs | Local tests use simulated responses to check citations, memory, access, progress and credit use without live accounts. |

## Phase 4 paper comparison

Choose **Generate Insights** with two or three ready papers, then open **Compare** in the answer or in History. Each paper gets a column for its summary, purpose, objectives, methods, findings and limitations. Select a citation to see the quote. A missing entry means the selected passages did not provide that detail. The full paper may still contain it.

**Copy comparison** includes the supporting quotes. The usual Copy and download controls still give the full report. Opening or copying the table uses the saved answer and costs no extra credit.

| File | What it does and why |
|---|---|
| lib/paper-comparison.ts | comparisonRows groups entries by their saved paper numbers. It leaves missing cells in place so findings stay with the correct paper. comparisonText prepares the labelled rows and quotes for copying. |
| components/ResultView.tsx | Shows Compare only for combined insights with labelled summaries. Single-paper reports and custom answers keep their usual layout. |
| components/PaperComparison.tsx | PaperComparison displays the table and clickable citations. copyComparison copies the comparison and shows whether copying succeeded. |
| components/ResultView.module.css | Keeps paper names and row labels visible while scrolling through a wide table. |
| test-documents/release.test.cjs | comparisonFixture builds example reports. Tests check missing fields, quote numbering, headers and older report formats. |

## Phase 5 search within a chat

Open a chat and choose **Find** beside the title. Search for words in saved questions, summaries, topics, paper titles, findings, methods or limitations. Choose **Insights** or **Questions** to narrow the results. Open a match to see the saved answer and its sources. Choose **Results** to return to the list or **Close** to resume your draft.

Both plans can search completed answers for free. The sidebar still searches chat titles. Find searches the current conversation, including older messages. It does not search the original PDF text.

| File | What it does and why |
|---|---|
| components/workspace/Workspace.tsx | Places Find in the chat header. Switching chats resets the search. |
| components/workspace/ChatSearch.tsx | ChatSearch opens the dialog. SearchDialog keeps the filters and shows more matches on request. read opens one saved answer without changing the conversation. |
| components/workspace/search.ts | loadSearchEntries loads 50 records at a time, removes duplicate IDs and stops on close. searchMatches filters the text in the browser and shows a short excerpt. |
| app/api/workspace/[resource]/route.ts | Returns searchable fields or a single full answer. Both requests check the signed-in user and chat. Search words stay in the browser. |
| components/workspace/Workspace.module.css | Keeps the close button visible while scrolling and lets search controls wrap on small screens. |
| test-documents/release.test.cjs | Checks search terms, filters, older pages, duplicate entries, cancellation and user and chat restrictions. |

## Phase 6 migration rehearsal and review

The rehearsal used disposable local PostgreSQL databases with sample accounts. It did not connect to Supabase, Vercel, storage or an AI provider. Keep WORKSPACE_ENABLED unset or false until the live migration has been reviewed and verified. Phase 7 and CI/CD are on hold.

| File | What it does and why |
|---|---|
| supabase/workspace_check.sql | A read-only query reports the workspace state, account count, total credits, document count, questions, saved results and mismatched owners. It returns no paper text or account names. |
| supabase/workspace.sql | Checks the PostgreSQL version and existing table names before applying changes. Stops on an unrecognized partial installation or conflicting ownership during import. |
| test-documents/workspace.sql | Uses sample accounts to test imports, file limits, ownership, downgrades and saved answers after deleting a paper or chat. Never run this fixture on Supabase. |
| test-documents/workspace-rehearsal.cjs | rehearse runs the fixture and a second test using the three base table definitions from SUPABASE_SETUP.sql. state reads the check, snapshot compares original rows and expectStop confirms conflicts stop the migration. Run locally with `node test-documents/workspace-rehearsal.cjs` when the optional test package `@electric-sql/pglite@0.3.14` is available to Node. The app does not depend on this package. |

### Owner checklist for a later rollout

1. Review and back up the existing database. Use a quiet period so normal account activity does not change totals during the checks.
2. Run [workspace_check.sql](../supabase/workspace_check.sql) in the existing project's SQL Editor and save the results. A first installation should show `not_installed` and zero ownership mismatches. If already `installed`, verify the existing setup first. Stop for review on any other state, mismatch or error.
3. After approval, run only [workspace.sql](../supabase/workspace.sql) for the workspace change. Leave billing, base setup and test scripts alone.
4. Repeat the read-only check. Expect `installed`, unchanged totals and zero mismatches. These counts help spot problems but cannot prove that every live row is unchanged. Resolve unexpected differences before enabling the workspace.
5. Once verified, enable WORKSPACE_ENABLED=true in the intended Vercel environment and redeploy the matching code. Check earlier documents, History, credits, Free and Premium limits, combined answers and chat search with test accounts. If the interface needs to be hidden again, disable the setting and redeploy. This keeps the migrated data in place.
