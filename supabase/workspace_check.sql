-- Read only. Run on the existing ResearchAI schema before and after workspace.sql.
-- Compare the totals during a quiet period. No names, questions or paper text are returned.
with layout as (
  select current_setting('server_version_num')::integer >= 150000 as version_ok,
    to_regclass('public.projects') as folders, to_regclass('public.chats') as rooms,
    (select count(*) from information_schema.columns
     where table_schema = 'public' and table_name in ('documents','research_queries')
       and column_name = 'chat_id') as links
), checks as (
  select *,
    (select count(*) from pg_class where oid in (folders,rooms) and relrowsecurity) as protected_tables,
    (select count(*) from pg_constraint where contype = 'f' and convalidated and confrelid = rooms and (
      (conrelid = 'public.documents'::regclass and conname = 'documents_chat_owner_fk') or
      (conrelid = 'public.research_queries'::regclass and conname = 'queries_chat_owner_fk')
    )) as owner_links,
    (select count(*) from pg_trigger where tgenabled = 'O' and (
      (tgrelid = 'public.documents'::regclass and tgname = 'check_workspace_document') or
      (tgrelid = 'public.research_queries'::regclass and tgname = 'link_workspace_turn')
    )) as enabled_triggers
  from layout
)
select case
  when not version_ok then 'requires_postgres_15'
  when rooms is null and folders is null and links = 0 and enabled_triggers = 0 then 'not_installed'
  when links = 2 and protected_tables = 2 and owner_links = 2 and enabled_triggers = 2
    and exists (select 1 from pg_constraint where conrelid = rooms and confrelid = folders
      and contype = 'f' and convalidated)
    and exists (select 1 from pg_policy where polrelid = folders and polname = 'project_owner')
    and exists (select 1 from pg_policy where polrelid = rooms and polname = 'chat_owner')
    then 'installed'
  else 'review_required' end as workspace_state,
  (select count(*) from public.profiles) as accounts,
  (select coalesce(sum(credits),0) from public.profiles) as credits,
  (select count(*) from public.documents) as documents,
  (select count(*) from public.research_queries) as questions,
  (select count(result) from public.research_queries) as saved_results,
  (select count(*) from public.research_queries q join public.documents d on d.id = q.document_id
    where d.user_id is distinct from q.user_id) as ownership_mismatches
from checks;
