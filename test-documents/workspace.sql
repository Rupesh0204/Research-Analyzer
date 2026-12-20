-- Disposable PostgreSQL only. Never run this fixture in Supabase.
create role anon;
create role authenticated;
create role service_role bypassrls;
create schema auth;
create function auth.uid() returns uuid language sql as $$
  select '00000000-0000-0000-0000-000000000001'::uuid
$$;
grant usage on schema auth to authenticated;
create table profiles(id uuid primary key, plan text, credits integer);
grant select on profiles to service_role;
create table documents(id uuid primary key default gen_random_uuid(), user_id uuid references profiles,
  title text, status text default 'ready', file_size int default 500, raw_text text,
  created_at timestamptz default now(), updated_at timestamptz default now());
create function touch() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end; $$;
create trigger documents_updated_at before update on documents for each row execute function touch();
create table research_queries(id uuid primary key default gen_random_uuid(), user_id uuid references profiles,
  document_id uuid references documents on delete set null, query text, result jsonb, created_at timestamptz default now());
insert into profiles values (auth.uid(),'free',6), ('00000000-0000-0000-0000-000000000002','premium',57);
insert into documents(id,user_id,title,raw_text,updated_at)
  values ('10000000-0000-0000-0000-000000000001',auth.uid(),'Old paper','Keep this','2024-01-01');
insert into research_queries(user_id,document_id,query,result)
  select user_id,id,'Existing question','{"summary":"Keep answer"}' from documents;
insert into research_queries(user_id,query) values(auth.uid(),'Deleted source');

\ir ../supabase/workspace.sql
\ir ../supabase/workspace.sql

set role service_role;
do $$
declare
  f uuid := '00000000-0000-0000-0000-000000000001';
  p uuid := '00000000-0000-0000-0000-000000000002';
  room uuid;
  other uuid;
  folder uuid;
  paper uuid;
  retry uuid;
begin
  assert (select count(*)=2 from chats);
  assert (select bool_and(chat_id is not null) from research_queries);
  assert (select count(*)=1 from documents d join research_queries q on d.chat_id=q.chat_id
    where d.updated_at='2024-01-01' and d.raw_text='Keep this' and q.result->>'summary'='Keep answer');
  insert into projects(user_id,title) values(f,'Reading') returning id into folder;
  insert into chats(user_id,project_id) values(f,folder) returning id into room;
  begin
    insert into chats(user_id,project_id) values(p,folder);
    assert false, 'Cross-account project';
  exception when foreign_key_violation then null; end;
  delete from projects where id=folder;
  assert (select project_id is null from chats where id=room);
  insert into documents(user_id,title,chat_id,status,file_size) values(f,'First',room,'processing',5242880)
    returning id into paper;
  begin
    insert into documents(user_id,chat_id) values(f,room);
    assert false, 'Second active Free document';
  exception when check_violation then assert sqlerrm='chat_file_limit'; end;
  insert into documents(user_id,chat_id,status) values(f,room,'error') returning id into retry;
  begin
    update documents set status='processing' where id=retry;
    assert false, 'Retry bypassed limit';
  exception when check_violation then assert sqlerrm='chat_file_limit'; end;
  update documents set status='error' where id=paper;
  update documents set status='processing' where id=retry;
  begin
    insert into documents(user_id,chat_id,file_size) values(f,room,5242881);
    assert false, 'Free size';
  exception when check_violation then assert sqlerrm='chat_file_size'; end;
  insert into chats(user_id) values(p) returning id into other;
  begin
    insert into documents(user_id,chat_id) values(f,other);
    assert false, 'Cross-account upload';
  exception when foreign_key_violation then null; end;
  insert into documents(user_id,chat_id,file_size) select p,other,20971520 from generate_series(1,3);
  begin
    insert into documents(user_id,chat_id) values(p,other);
    assert false, 'Fourth Premium document';
  exception when check_violation then assert sqlerrm='chat_file_limit'; end;
  begin
    insert into documents(user_id,chat_id,file_size) values(p,other,20971521);
    assert false, 'Premium size';
  exception when check_violation then assert sqlerrm='chat_file_size'; end;
  begin
    insert into research_queries(user_id,chat_id,document_id) values(f,other,paper);
    assert false, 'Wrong chat for document';
  exception when foreign_key_violation then null; end;
  insert into research_queries(user_id,document_id,query) values(f,retry,'Linked');
  assert (select chat_id=room from research_queries where query='Linked');
  delete from chats where id=room;
  assert (select chat_id is null from research_queries where query='Linked');
  assert (select count(*)=2 from documents where chat_id is null);
  insert into documents(user_id,title) values(f,'Standalone');
  assert (select chat_id is not null from documents where title='Standalone');
  assert (select sum(credits)=63 from profiles);
end;
$$;
reset role;
-- Downgrading must keep all three existing papers but block further uploads.
update profiles set plan='free' where plan='premium';
set role service_role;
do $$
declare
  p uuid := '00000000-0000-0000-0000-000000000002';
  room uuid;
  paper uuid;
  saved jsonb;
begin
  select id,chat_id into strict paper,room from documents where user_id=p order by id limit 1;
  assert (select count(*)=3 from documents where chat_id=room);
  begin
    insert into documents(user_id,chat_id) values(p,room);
    assert false, 'Downgraded account added another paper';
  exception when check_violation then assert sqlerrm='chat_file_limit'; end;
  select jsonb_build_object('summary','Combined answer','papers',
    jsonb_agg(jsonb_build_object('id',id,'title','Study') order by id))
    into saved from documents where chat_id=room;
  insert into research_queries(user_id,document_id,chat_id,query,result)
    values(p,paper,room,'Compare papers',saved);
  delete from documents where id=paper;
  assert exists (select 1 from research_queries where user_id=p and chat_id=room
    and document_id is null and result=saved);
  delete from chats where id=room;
  assert exists (select 1 from research_queries where user_id=p and chat_id is null and result=saved);
  assert (select count(*)=2 from documents where user_id=p and chat_id is null);
  assert (select credits=57 from profiles where id=p);
  insert into chats(user_id,title) values(p,'Other account');
end;
$$;
reset role;
\ir ../supabase/workspace.sql
set role authenticated;
do $$
begin
  assert (select count(*)=3 from chats);
  assert not exists (select 1 from chats where user_id <> auth.uid());
  assert not has_table_privilege('authenticated','public.chats','insert');
end;
$$;
reset role;
