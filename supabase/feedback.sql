begin;
create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  query_id uuid references public.research_queries(id) on delete cascade,
  rating smallint,
  comment text not null default '' check (char_length(comment) <= 1000),
  updated_at timestamptz not null default now(),
  unique (user_id, query_id),
  check ((query_id is null and rating is null and btrim(comment) <> '') or
         (query_id is not null and rating is not null and rating in (-1, 1)))
);
create index feedback_latest on public.feedback(updated_at desc, id desc);
alter table public.feedback enable row level security;
revoke all on public.feedback from public, anon, authenticated;
grant select, insert, update on public.feedback to service_role;
commit;
