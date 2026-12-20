-- Future workspace rollout only. PostgreSQL 15+ supports SET NULL on one FK column.
-- Run after the base schema. Do not include this in the current billing release.
begin;

-- Only accept a clean first install or a previous ResearchAI workspace.
-- Never apply grants or policies to unrelated tables with the same names.
do $$
declare
  folders regclass := to_regclass('public.projects');
  rooms regclass := to_regclass('public.chats');
  links integer;
begin
  if current_setting('server_version_num')::integer < 150000 then
    raise exception 'Workspace requires PostgreSQL 15 or later';
  end if;
  select count(*) into links from information_schema.columns
    where table_schema = 'public' and table_name in ('documents','research_queries')
      and column_name = 'chat_id';
  if folders is null and rooms is null and links = 0 then
    if exists (select 1 from public.research_queries q join public.documents d on d.id = q.document_id
      where d.user_id is distinct from q.user_id) then
      raise exception 'Review question and document ownership before importing chats.';
    end if;
    return;
  end if;
  if links <> 2 or folders is null or rooms is null
     or not exists (select 1 from pg_constraint where conrelid = 'public.documents'::regclass
       and conname = 'documents_chat_owner_fk' and confrelid = rooms and contype = 'f')
     or not exists (select 1 from pg_constraint where conrelid = 'public.research_queries'::regclass
       and conname = 'queries_chat_owner_fk' and confrelid = rooms and contype = 'f')
     or not exists (select 1 from pg_constraint where conrelid = rooms
       and confrelid = folders and contype = 'f') then
    raise exception 'Workspace schema conflict. Check existing projects, chats and chat_id columns before continuing.';
  end if;
end;
$$;

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id)
);
create table if not exists public.chats (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  project_id uuid,
  title text not null default 'New chat' check (char_length(btrim(title)) between 1 and 120),
  pinned boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  foreign key (user_id, project_id) references public.projects(user_id, id) on delete set null (project_id)
);
create index if not exists projects_recent on public.projects(user_id, updated_at desc);
create index if not exists chats_recent on public.chats(user_id, pinned desc, updated_at desc);
create index if not exists chats_project on public.chats(user_id, project_id);

alter table public.projects enable row level security;
alter table public.chats enable row level security;
revoke all on public.projects, public.chats from public, anon, authenticated;
grant select on public.projects, public.chats to authenticated;
grant select, insert, update, delete on public.projects, public.chats to service_role;
drop policy if exists project_owner on public.projects;
create policy project_owner on public.projects for select to authenticated using (user_id = auth.uid());
drop policy if exists chat_owner on public.chats;
create policy chat_owner on public.chats for select to authenticated using (user_id = auth.uid());

-- Import only once. Later reruns must not recreate a deliberately deleted chat.
do $$
declare
  touch_enabled boolean;
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public'
                 and table_name = 'documents' and column_name = 'chat_id') then
    alter table public.documents add column chat_id uuid,
      add constraint documents_chat_owner_fk foreign key (user_id, chat_id)
      references public.chats(user_id, id) on delete set null (chat_id);
    alter table public.research_queries add column chat_id uuid,
      add constraint queries_chat_owner_fk foreign key (user_id, chat_id)
      references public.chats(user_id, id) on delete set null (chat_id);

    -- Reuse document IDs for imported chats. Do not copy files, vectors or results.
    insert into public.chats(id, user_id, title, created_at, updated_at)
      select id, user_id, left(coalesce(nullif(btrim(title),''),'Imported paper'),120), created_at, updated_at
      from public.documents;
    select exists (select 1 from pg_trigger where tgrelid = 'public.documents'::regclass
      and tgname = 'documents_updated_at' and tgenabled = 'O') into touch_enabled;
    if touch_enabled then alter table public.documents disable trigger documents_updated_at; end if;
    update public.documents set chat_id = id;
    if touch_enabled then alter table public.documents enable trigger documents_updated_at; end if;
    update public.research_queries q set chat_id = d.chat_id from public.documents d
      where q.document_id = d.id and q.user_id = d.user_id;

    with archive as (
      insert into public.chats(user_id,title,created_at,updated_at)
        select user_id,'Earlier research',min(created_at),max(created_at)
        from public.research_queries where chat_id is null group by user_id
        returning id,user_id
    )
    update public.research_queries q set chat_id = a.id from archive a
      where q.user_id = a.user_id and q.chat_id is null;
    update public.chats c set updated_at = latest.at from (
      select chat_id,max(created_at) as at from public.research_queries group by chat_id
    ) latest where c.id = latest.chat_id and latest.at > c.updated_at;
  end if;
end;
$$;
create index if not exists documents_chat on public.documents(user_id, chat_id, status);
create index if not exists queries_chat on public.research_queries(user_id, chat_id, created_at desc, id desc);

-- Browser reads still use existing owner policies. Upload, retry and query writes
-- already run on the server. Only those routes may choose the file and chat IDs.
revoke insert, update on public.documents, public.research_queries from public, anon, authenticated;
grant select, insert, update, delete on public.documents, public.research_queries to service_role;

create or replace function public.workspace_document_limit()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  max_files integer;
  max_bytes integer;
begin
  -- Existing clients can still upload a standalone paper after migration.
  if tg_op = 'INSERT' and new.chat_id is null then
    insert into public.chats(user_id,title)
      values(new.user_id,left(coalesce(nullif(btrim(new.title),''),'New chat'),120))
      returning id into new.chat_id;
  end if;
  if new.chat_id is null or new.status = 'error' then return new; end if;
  if tg_op = 'UPDATE' and old.chat_id = new.chat_id and old.status <> 'error'
     and old.file_size = new.file_size then return new; end if;

  -- Lock before counting, so concurrent uploads and retries cannot share a slot.
  perform 1 from public.chats where id = new.chat_id and user_id = new.user_id for update;
  if not found then raise exception 'Chat unavailable' using errcode = '23503'; end if;
  select case when plan = 'premium' then 3 else 1 end,
         case when plan = 'premium' then 20 else 5 end * 1048576
    into strict max_files, max_bytes from public.profiles where id = new.user_id;
  if new.file_size > max_bytes then raise exception 'chat_file_size' using errcode = '23514'; end if;
  if (select count(*) from public.documents where user_id = new.user_id and chat_id = new.chat_id
      and status in ('ready','processing') and id <> new.id) >= max_files then
    raise exception 'chat_file_limit' using errcode = '23514';
  end if;
  update public.chats set updated_at = now() where id = new.chat_id;
  return new;
end;
$$;
create or replace trigger check_workspace_document before insert or update of status, chat_id, file_size
  on public.documents for each row execute function public.workspace_document_limit();

create or replace function public.workspace_link_turn()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  source_chat uuid;
begin
  if new.document_id is not null then
    select chat_id into strict source_chat from public.documents
      where id = new.document_id and user_id = new.user_id;
    if new.chat_id is not null and new.chat_id is distinct from source_chat then
      raise exception 'Document belongs to another chat' using errcode = '23503';
    end if;
    new.chat_id := source_chat;
  end if;
  update public.chats set updated_at = now() where id = new.chat_id and user_id = new.user_id;
  return new;
end;
$$;
create or replace trigger link_workspace_turn before insert on public.research_queries
  for each row execute function public.workspace_link_turn();
revoke execute on function public.workspace_document_limit(), public.workspace_link_turn()
  from public, anon, authenticated;
grant execute on function public.workspace_document_limit(), public.workspace_link_turn() to service_role;
commit;
