# ResearchAI in plain English

**Phase 8.** See [the architecture, demo and interview guide](portfolio.md) and the [deployment checks](deployment.md). History now loads compact records and opens one full report on demand. This avoids sending long references and tables for every item in the list.

**Phase 7 is postponed.** The project uses the normal Next.js build again. Run `npm test` and `npm run build` locally before publishing. The daily billing schedule remains in `vercel.json`. Keep the checkout, webhook and cron secrets distinct even though deployment no longer checks them.

**Maintenance notice.** The shared layout in `app/layout.tsx` shows a short message above every page. It leaves all features available. The colors and spacing are in `app/globals.css`. The workspace adjusts to the message height so the chat controls stay visible.

**Workspace Phases 1–6 are ready for review.** The migration was rehearsed locally with sample data. The live workspace stays off until the database rollout. Free chats use one paper. Premium chats can combine up to three ready papers in one answer for one credit. Both plans support follow-ups and **Find** for searching saved answers in a chat. Open **Compare** in combined insights to review papers side by side at no extra cost. The [workspace guide](workspace.md) covers the features and migration checks.

Upload a text-based PDF, TXT or Markdown file. Once the document is ready, choose how to explore it.

- **Generate Insights** creates an overview with a summary, main purpose, specific objectives, findings and possible interpretations. The app checks that each purpose and objective appears in the selected passages. If it cannot find a statement, it says so. Open **What will I get?** above the button to preview the sections for free.
- **Custom Prompt** puts the direct answer first. You can ask for a number, one sentence or a list. Open **Supporting quotes** to check the source text. If no quote matches, new answers say the evidence could not be verified. This still counts as a completed request. Enter at least 10 characters and select **Ask Question**. A short Gemini request identifies up to three relevant sections, such as Methods and Results. This uses the existing AI quota and costs no extra app credit. If the request fails, the app checks keywords and still runs the usual search.

Documents and History share one report view. **Overview** covers the summary, purpose, methods and limitations. **Findings** separates key results from interpretations. **Data & figures** contains measurements and captions. **Sources** collects citations, references and related papers. Sections appear when their content is available. Copy and downloads include the whole insights report regardless of which section is open. For custom questions, Copy takes just the answer and downloads also include the saved evidence.

**History** starts with the newest 100 queries. Use **Load older queries** to add up to 25 at a time. Search checks loaded document titles, filenames, prompts and topics. Filters narrow the list by type and status. Reset clears them. The cards count all loaded queries. Average confidence excludes custom answers and missing scores.

**Data insights** appears only when the saved text contains recognizable measurements or comparable table rows. It shows up to five original excerpts and three table comparisons. Open **View source rows** to check the figures. The app compares values in the same column with matching units. It makes no extra AI request and spends no extra credit.

**Figure captions** lists the labels and descriptions found in the paper. Expand it to read them in document order. It appears only when a caption is recognized. The app extracts text only, so it cannot show the original images or read labels inside scans.

**Find related papers** is off by default. Check it before Generate Insights to share up to six keywords from the AI topic with Semantic Scholar and, if needed, Crossref. The topic can reveal the research subject. The search does not send the uploaded file. It costs no extra credit. Up to three title matches appear with links. Check their relevance before citing them. Search failures leave the report usable.

Generate Insights also copies the paper's reference list from the saved text. Open **References from the paper** to see it. These are the sources the authors listed. The separate Citations section supports the AI answer.

**Checking a report** - Select a number in brackets to open the supporting quote beside a statement. Select it again to close the quote. Passage numbers refer to the excerpts used for that answer, not PDF pages. New reports warn you if the app dropped a statement during its evidence checks. Older reports keep their original citations.

Both answer types use up to five passages per selected paper, so they can miss details in longer papers. Check citations against the original. The confidence score is an AI estimate. Reopen saved answers in History or export them as TXT or JSON.

**Credits and limits** - Each successful request costs one credit. Free has 10 credits and one file up to 5 MB. Premium allows three files up to 20 MB each. The dashboard and sidebar show the full Premium balance even when it exceeds 50.

**Billing today** — The default one-time upgrade sets the balance to 50. Checkout displays the configured price. See the [monthly billing plan](monthly-billing.md) for test settings and owner steps.

**Monthly checkout** — Off by default. Each verified paid month adds 50 credits, so 7 becomes 57. In Settings, check billing history and stop future payments. The current paid period remains available. See the [release checklist](deployment.md) before publishing.

**Feedback** — Choose Yes or No below a report, optionally add a comment and save. The same rating can be edited in History. Send general suggestions in Settings. Only the configured administrator can review them. Feedback never retrains a model.

## Long papers

New uploads save the full cleaned text, including sections after 50,000 characters. The index covers the extracted text, while each answer still uses up to five passages. Existing papers stay unchanged. If an older backup looks cut off and the original is unavailable, Retry asks you to upload the file again.

## Screens and buttons

The page files below are under `app/`. Each row explains what you would lose if that part were missing.

| File | What it does |
|---|---|
| layout.tsx, globals.css | RootLayout wraps every page and displays pop-up messages. The CSS supplies shared styling. |
| page.tsx | Home introduces the product, shows features available under the workspace setting and links to sign-in and registration. Test payment guidance stays on Upgrade. |
| signup/page.tsx | handleSignup opens InboxCard when Supabase requires confirmation. An immediate session still opens the dashboard. |
| login/page.tsx | handleLogin signs you in. Unconfirmed accounts can request a new email. |
| components/SignupConfirmation.tsx and its CSS module | InboxCard shows the registered address. ResendButton waits between requests. ConfirmationNotice explains success or a failed link. |
| auth/confirm/route.ts | GET checks the signup link, then redirects to login without saving a browser session. Password recovery keeps its separate callback. |
| supabase/emails/confirm-signup-design-only.html | Copy into Supabase's Confirm signup email template to change the inbox design immediately. Both links use the built-in confirmation URL. |
| supabase/emails/confirm-signup.html | After deploying /auth/confirm, use this version instead to confirm and return to login. Set the Supabase Site URL to the published origin without a trailing slash and allow the full /auth/confirm redirect URL. |
| reset-password/page.tsx | ResetPasswordPage and handleReset send a recovery link. |
| auth/callback/route.ts | GET exchanges the email code for a login session. Recovery goes to Settings so you can change the password. |
| dashboard/page.tsx | DashboardPage counts all ready documents without fetching their contents. It displays the per-chat limit when enabled and averages scored reports among the six recent queries. |
| documents/page.tsx | Page loads your files and plan limits without downloading every paper's text. |
| history/page.tsx | Page loads your profile and recent queries together. It checks for an extra row to see whether older queries are available. |
| settings/page.tsx | Page loads your account. billingFor finds only your monthly plan and combines its payments with older purchases. |
| admin/feedback/page.tsx | Page checks the configured administrator ID and shows 25 ratings and suggestions per page. It leaves out user identities, papers and answers. |
| upgrade/page.tsx | Page loads your plan, checkout mode and price. It hides monthly checkout when Razorpay cannot confirm the offer. |
| dashboard, documents, history, settings, workspace and upgrade / loading.tsx | Each route shows PageSkeleton while data arrives. Otherwise the wait has no placeholder. |
| error.tsx, not-found.tsx | Error offers recovery when a screen fails. NotFound handles missing addresses. |

### Interactive parts in components/

| File | What it does |
|---|---|
| DashLayout.tsx, DashSidebar.tsx | DashLayout puts navigation beside each screen. DashSidebar shows links and credits. logout signs you out. |
| PageSkeleton.tsx | PageSkeleton shows a loading status, hides the placeholder sidebar on small screens and respects reduced motion. |
| DocumentsPage.tsx | DocumentsPage selects files. fmtBytes displays size and StatusDot shows readiness. onDrop uploads, retryDoc restarts failed processing and deleteDoc removes a file. |
| ReportEvidence.tsx | CitedText opens a supporting quote next to a claim. ReportEvidence lists the numbered passages under Sources. |
| CustomAnswer.tsx | CustomAnswer displays the answer and expandable quotes in Documents and History. Copy takes only the answer. Older answers keep their saved quotes. |
| ResearchPanel.tsx | The expandable guide explains the report without contacting the AI. submit sends your choice. New results receive focus so you can start reading immediately. |
| ResultView.tsx, ResultView.module.css | ResultView displays both new and saved results. The section buttons organize reports and copy puts text on the clipboard. The CSS sets the layout, spacing and keyboard focus styles. |
| HistoryView.tsx | HistoryView searches and filters saved answers. loadOlder adds earlier queries. SavedAnswer fetches one report, stops loading when closed and offers Retry on failure. |
| ../lib/history.ts and ../app/api/queries/history/route.ts | historyPage reads list fields and one extra row for pagination. GET checks the account before returning a page or one saved answer. Older API callers can still request full pages. |
| ../lib/operations.ts | trackOperation starts a timer. Calling finish records the operation, duration and status for the dashboard, History or research generation. |
| ExportButtons.tsx | ExportButtons offers TXT and JSON. download checks the response before saving a file so errors appear on screen. |
| SettingsView.tsx | SettingsView shows your profile, payments and suggestions. cancel asks for confirmation before stopping autopay. saveName, changePw and deleteAccount handle account changes. |
| FeedbackForm.tsx | FeedbackForm reads a saved rating when a result opens. submit saves a new or edited rating, or a general suggestion from Settings. |
| UpgradeView.tsx | UpgradeView compares plans. feat draws each benefit. handleUpgrade opens Razorpay. confirmPayment lets you retry confirmation without paying again. ondismiss releases the button when checkout closes. |

## Behind the screens

These routes live in `app/api/`. GET reads, POST starts an action, PATCH edits and DELETE removes.

| File | Why it matters |
|---|---|
| documents/upload/route.ts | POST checks the stored file, plan and size, then reads and indexes it. removeStoredFile cleans up rejected uploads. Direct upload keeps large files out of the API request. |
| documents/retry/route.tsx | POST rebuilds a failed index from the saved file or text so you can retry without uploading again. |
| documents/list/route.ts | GET lists your documents. DELETE removes the document and attempts to remove its stored file. |
| queries/generate/route.ts | POST checks ownership and readiness, uses a built-in question for insights or your own prompt, then saves the answer in research_queries. changeCredit checks the latest balance before charging or refunding so overlapping requests do not overwrite each other. |
| queries/history/route.ts | GET checks the requested range and returns your next batch. Sorting by date and ID keeps tied dates in a consistent order. |
| queries/export/route.ts | GET checks ownership and file type. TXT is readable text. JSON keeps the full result, original filename, report date and mode. Both filenames include the date and a short ID. |
| lib/query-document.ts | queryDocument reads the linked paper whether it arrives alone or in a list. Missing papers leave the saved answer available. |
| lib/report-text.ts | reportText builds the saved sections for TXT and insights Copy. Sharing this function keeps both versions consistent. |
| user/profile/route.ts | GET reads your account, PATCH edits the name and DELETE stops before removing the login if the profile cannot be deleted, including during an open subscription. |
| payment/subscription/route.ts | POST checks your login and starts or confirms a monthly checkout. A pending response means the payment has not been confirmed. |
| lib/monthly-checkout.ts | monthlyEnabled selects the mode. credentials checks the keys and live opt-in. razorpay calls the provider. monthlyOffer checks price and frequency. startCheckout reserves or reuses checkout. verifyCheckout checks the signature. matchesSubscription, currentInvoice and paidInvoice check the plan, paid period and captured amount. CheckoutError supplies messages for the screen. |
| test-documents/checkout.test.cjs | fixture supplies fake Razorpay and database replies. Run npm test to check price changes, checkout reuse and payment confirmation offline. |
| payment/create-order/route.ts | POST checks the configured one-time price and saves the order before opening checkout. |
| payment/verify/route.ts, lib/one-time-payment.ts | POST verifies the signature and captured payment. confirmOrder checks the owner, amount and currency before the database grants Premium once. |
| payment/cancel/route.ts | POST uses the signed-in account to request cancellation. It does not accept another account's subscription ID. |
| webhook/route.ts | POST verifies the separate webhook signature, then processes one-time payments or subscription events even if checkout closes. |
| lib/monthly-events.ts | handleSubscriptionEvent skips duplicate notifications. syncSubscription checks the current status and paid invoice. checkDueAccess checks an ended paid period before paid work. cancelAutopay stops renewal while keeping paid time. |
| billing/reconcile/route.ts, vercel.json | The scheduled GET checks for missed changes and expires unfinished checkout reservations. A private scheduler secret protects the job. |
| feedback/route.ts | GET reads your own rating. POST checks the report belongs to you before saving a rating. Suggestions have no report attached. |
| admin/reset-credits/route.ts | POST resets test balances only in development with the configured secret. It is disabled in production. |

## How a paper becomes an answer

These files are in `lib/ai/`.

1. **document-processor.ts** - validateFileSize checks the plan limit. extractTextFromFile chooses the reader. extractFromPDF reads all pages. renderPage separates words using their positions. cleanText removes stray characters and keeps line breaks. Image-only scans still need OCR.
2. **chunker.ts** - chunkText keeps short headings and table rows in overlapping passages. chunkEnd looks for a natural break within 2,400 characters. safeOffset avoids splitting Unicode characters. estimateTokens estimates passage length.
3. **embeddings.ts** - buildRequest prepares text for Gemini. postToGemini sends it and sleep pauses between retries. checkVector checks the 768 numbers and normalize scales them. generateEmbeddingBatches sends up to 20 passages at a time and generateEmbedding processes a question. These numbers let search match meaning.
4. **rag-pipeline.ts** - indexDocument saves each batch before processing the next to reduce memory use. It clears partial work if a batch fails. runRAGPipeline finds relevant text and asks for a report. For Custom Prompt, targetedPassages reads your selected document while semanticSearch looks for related passages. For insights, it checks the opening passages if search misses aim keywords. If nothing matches, it tries the opening pieces, which can miss later details.
5. **llm.ts** - buildResearchPrompt combines the question and excerpts for a full report or a focused answer. callGemini and callGroq use send to contact each provider. callGeminiWithRetry and sleep handle temporary failures. customAnswer keeps unique quotes found in the retrieved passages and assigns their passage numbers. A wording match alone cannot prove the answer is correct. generateResearchReport tries backup models and checks the returned report before displaying it.

6. **references.ts** - headingText cleans section labels and isReferenceHeading recognizes common English bibliography headings. extractReferences copies the original lines until the next recognized section. Unusual layouts can cause missing or extra lines. paperEvidence in the generation route tries the original file if the saved text is missing or looks cut off.

7. **data-insights.ts** - extractDataInsights scans text before the reference list. collectMeasurements selects sentences containing quantities. cells separates columns and readTable compares the smallest and largest values with their row labels. It can miss scanned tables, unusual units or layouts that lose their columns during PDF extraction.

8. **figures.ts** - captionLine cleans Markdown formatting. extractFigures looks for numbered Figure or Fig. labels, joins wrapped caption lines and skips repeated labels and common mentions. Unusual formats can lead to missing or shortened captions.

9. **related-papers.ts** - words selects short topic terms. lookup requests paper titles, years and IDs with a timeout. findRelatedPapers filters duplicates, checks title overlap and uses the paper opening locally to reduce self-matches.

10. **sections.ts** - selectSections checks the section names returned by classifySections in llm.ts. sectionNames recognizes common English headings. sectionPassages uses consider to pick a passage per requested section, giving preference to passages that contain question terms. Unusual headings or missing text can limit these matches. The regular search still contributes passages, up to five in total.

11. **grounded-report.ts** - groundedReport builds the report from checked statements. clean and verifiedQuote match quoted wording within a passage. numbers checks numerical values, sharesTerm looks for a common subject word and conflicts flags some reversed findings. claim and claims attach citation numbers and remove unsupported items. These checks can miss changes in meaning or reject valid paraphrases. If no summary passes, the app tries the next model.

## Accounts, data and setup

| File | What depends on it |
|---|---|
| middleware.ts | middleware checks login state and routes visitors. Protected pages verify the user before loading private information. |
| lib/supabase/client.ts | The browser client supports login, password changes and file uploads. |
| lib/supabase/server.ts | createServerSupabase reads login cookies. getAll and setAll read and refresh them. getOrCreateProfile restores a missing profile. createAdminSupabase handles privileged server work. |
| supabase/SUPABASE_SETUP.sql | For a fresh database only. Defines tables, access rules and private file storage. handle_new_user creates profiles, handle_updated_at records edits and match_document_chunks finds similar text. HNSW speeds up search. |
| types/index.ts | Defines the data shapes, plan limits, credit cost and price settings used by the app. |
| components/RelatedPapers.tsx, lib/paper-links.ts | RelatedPapers shows saved matches in reports and History. paperUrl builds links from database IDs. relatedPaperLines adds them to Copy and TXT. JSON includes the saved matches. |
| components/FigureList.tsx, lib/figure-lines.ts | FigureList shows expandable captions in new insights and History. figureLines formats them for Copy and TXT. JSON keeps each label and caption together. |
| components/DataInsightsView.tsx, lib/data-insight-lines.ts | DataInsightsView displays measurements and source rows in reports and History. dataInsightLines formats the same information for Copy and TXT. JSON keeps the structured data. |
| components/PaperReferences.tsx, lib/reference-text.ts | PaperReferences shows the expandable list in reports and History. referenceText supplies the same text for Copy and TXT downloads, including a warning if the original was unavailable. JSON preserves the saved fields. |
| lib/aim-sections.ts | aimSections formats the purpose and objectives for the report, History, Copy and TXT export. Older reports keep their original layout. |
| lib/utils.ts, lib/styles.ts | Optional helpers. cn combines styles, formatDate and formatFileSize make values readable, truncate shortens text, getConfidenceLabel and getConfidenceBarColor explain scores. C stores colors. Current screens mostly style themselves. |
| package.json, package-lock.json | Define commands and packages and pin versions for repeatable installs. |
| next.config.js, next-env.d.ts, tsconfig.json | Configure PDF support, Next.js types, TypeScript checks and import paths. |
| tailwind.config.ts, postcss.config.js | Configure the tools that build the site's styles. |
| .eslintrc.json, .gitignore | Set code checks and keep local secrets, dependencies and build output out of Git. |
| README.md, test-documents/SETUP_GUIDE.md, HOW_TO_RUN.md, CHANGES_NEEDED.md | Setup and older project notes. Check them against current code before following old instructions. |
| test-documents/sample-research-paper.txt | Practice file for testing upload, search and answers without using personal research. |
| test-documents/research.test.cjs | Run `npm test` with Node 20 or newer. The ask helper uses fixed AI replies to check prompts, section selection and citations. The tests also check figures, tables and references. |
| supabase/monthly_billing.sql | sync_monthly_subscription saves events and plan changes together. apply_monthly_charge adds 50 credits once per paid period. expire_monthly_access checks the end date before returning an account to Free. |
| supabase/profile_permissions.sql | Restricts direct profile edits to the display name. one_time_checkout_ready checks the payment function is installed before a user pays. confirm_one_time_order saves the payment and updates Premium together. |
| supabase/feedback.sql | Stores suggestions and one editable rating per user and report. Only the server accesses these rows. |
| scripts/release-sql.cjs | Combines three migrations into release.sql. Rerunning the current release reuses existing tables and indexes, refreshes functions and permissions, and keeps saved rows. |
| test-documents/release.test.cjs | load runs modules with local substitutes. setup supplies fake accounts and provider data. webhook builds signed sample events for offline tests. |
| .env.template | Lists the configuration names for a new deployment. Keep real values outside Git. |
| test-documents/monthly-billing.sql | Creates fake accounts in an empty test database and checks renewals, rollover, duplicate payments, cancellation and expiry. Never run this test on Supabase. |

**Checking numbers in quotes** — Both custom answers and insights use quotePassage in grounded-report.ts. It checks where a quote starts and ends so that 5.5% cannot be taken from 15.5%. If a later passage contains the complete value, that passage can still support the quote.

**Offline test coverage** — The sample survey and two fictional papers about bus routes and library interviews cover numerical and written answers, missing evidence and misleading quotes. These tests run without credits or a database. Live model accuracy still needs a separate check.

**Final live check** - Test real sign-in, upload, retry, answers, balances, exports and payment in test mode. Check Vercel and Supabase timings together. A server interruption between a charge and a saved result still needs reconciliation.
