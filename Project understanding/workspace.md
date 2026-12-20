# Workspace development

## Phase 1 — foundation

The app currently stores files in Storage, text and embeddings in Postgres, and each question and answer together in research_queries. History, Copy, exports, feedback and credits use the same query ID. We keep those IDs and reuse the answers as chat messages. No second copy of the paper or AI response is needed.

**Rollout is deferred.** Leave WORKSPACE_ENABLED unset or false. The new routes stay off and existing screens use their original database columns. The workspace SQL is deliberately separate from the existing billing release. After Phases 1–6, stop for review before the live migration and Phase 7. No CI/CD or deployment setup is part of this phase.

## How data fits together

- A project groups chats. A chat can also stand alone. Removing a project keeps its chats.
- Each imported document gets its own chat. Earlier questions follow their document. Questions with a deleted source appear in an Earlier research chat for their owner.
- Each saved question becomes a user message and its result becomes an assistant message. Failed questions keep their status. Deleting a chat detaches its files and answers so they stay available in Documents and History.
- A Free chat can hold one active file up to 5 MB. Premium allows three up to 20 MB each. PDF, TXT and Markdown share these slots. Processing and ready files count. Failed uploads need a free slot to retry. A downgrade never deletes existing files.
- Research still uses one selected document in Phase 1. Combined answers and follow-up context belong to Phase 3. The credit rules are unchanged.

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

## API notes for Phase 2

Use /api/workspace/projects and /api/workspace/chats. Create with a title. Use ?id= for edits and deletion. Set project_id to null to move a chat out of a project. Lists support search, offset and limit. Chats also support project_id=none for unfiled chats.

GET /api/workspace/messages?chat_id= returns the latest page in chronological order. Pagination counts question and answer pairs. Save new turns through the existing research endpoint. Use /api/documents/list?chat_id= to list attached files.

The future database rollout requires PostgreSQL 15 or newer, the existing ResearchAI schema and the Supabase roles. Before rollout, check the actual schema and backup. Enabling the flag before the tables exist will cause workspace requests to fail.
