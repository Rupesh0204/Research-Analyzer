-- Reuse existing ResearchAI tables. Refresh functions without rewriting stored rows.
begin;

create table if not exists public.monthly_subscriptions (
  subscription_id text primary key check (btrim(subscription_id) <> ''),
  user_id uuid references public.profiles(id) on delete set null,
  plan_id text not null check (btrim(plan_id) <> ''),
  amount_paise integer not null check (amount_paise > 0),
  currency text not null default 'INR' check (currency = 'INR'),
  total_cycles integer not null check (total_cycles > 0),
  status text not null default 'created' check (status in
    ('created','authenticated','active','pending','halted','paused','cancelled','completed','expired')),
  cancel_at_cycle_end boolean not null default false,
  created_at timestamptz not null default now(),
  first_paid_at timestamptz,
  paid_until timestamptz,
  free_credits integer check (free_credits >= 0),
  closed_at timestamptz,
  check (user_id is not null or closed_at is not null),
  check ((first_paid_at is null and paid_until is null) or
         (first_paid_at is not null and paid_until is not null and paid_until > first_paid_at))
);

-- Earlier checkout installations predate webhook reconciliation.
alter table public.monthly_subscriptions add column if not exists checked_at timestamptz;

-- Keep the slot until the final paid period has ended, even after cancellation.
create unique index if not exists monthly_one_open_per_user on public.monthly_subscriptions(user_id)
  where closed_at is null;
create index if not exists monthly_due on public.monthly_subscriptions(paid_until)
  where closed_at is null and paid_until is not null;

create table if not exists public.monthly_charges (
  payment_id text primary key check (btrim(payment_id) <> ''),
  subscription_id text not null references public.monthly_subscriptions(subscription_id),
  period_start timestamptz not null,
  period_end timestamptz not null check (period_end > period_start),
  amount_paise integer not null check (amount_paise > 0),
  credits_before integer not null,
  credits_after integer not null,
  recorded_at timestamptz not null default now()
);
create unique index if not exists monthly_charges_subscription_id_period_start_key
  on public.monthly_charges(subscription_id, period_start);

-- The webhook handler should record an event only once its work succeeds.
create table if not exists public.monthly_events (
  event_id text primary key check (btrim(event_id) <> ''),
  subscription_id text not null references public.monthly_subscriptions(subscription_id),
  event_type text not null,
  occurred_at timestamptz not null,
  processed_at timestamptz not null default now()
);

alter table public.monthly_subscriptions enable row level security;
alter table public.monthly_charges enable row level security;
alter table public.monthly_events enable row level security;
revoke all on public.monthly_subscriptions, public.monthly_charges, public.monthly_events
  from public, anon, authenticated;
grant select, insert, update on public.monthly_subscriptions to service_role;
grant select, insert on public.monthly_charges, public.monthly_events to service_role;

-- Server only. Pass the verified captured payment and provider billing dates.
-- Never derive dates by adding 30 days or grant access for mandate approval alone.
create or replace function public.apply_monthly_charge(
  p_subscription_id text, p_user_id uuid, p_plan_id text, p_payment_id text,
  p_amount_paise integer, p_currency text, p_period_start timestamptz, p_period_end timestamptz
) returns text language plpgsql security invoker set search_path = '' as $$
declare
  sub public.monthly_subscriptions%rowtype;
  previous public.monthly_charges%rowtype;
  account public.profiles%rowtype;
  new_balance integer;
begin
  select * into strict sub from public.monthly_subscriptions
    where subscription_id = p_subscription_id for update;
  if sub.user_id is distinct from p_user_id or sub.plan_id is distinct from p_plan_id
     or sub.amount_paise is distinct from p_amount_paise or sub.currency is distinct from p_currency then
    raise exception 'Subscription details do not match';
  end if;

  select * into previous from public.monthly_charges where payment_id = p_payment_id;
  if found then
    if previous.subscription_id = p_subscription_id and previous.period_start = p_period_start
       and previous.period_end = p_period_end then
      return 'already_applied';
    end if;
    raise exception 'Payment is already linked to another billing period';
  end if;

  if sub.closed_at is not null or sub.status = 'expired'
     or p_period_start is null or p_period_end is null
     or not (p_period_start <= now() and now() < p_period_end)
     or p_period_start < sub.paid_until then
    raise exception 'Closed, overlapping or non-current billing period';
  end if;
  if (select count(*) from public.monthly_charges where subscription_id = p_subscription_id)
     >= sub.total_cycles then
    raise exception 'All billing cycles have been used';
  end if;

  select * into strict account from public.profiles where id = sub.user_id for update;
  if account.plan = 'premium' and sub.free_credits is null then
    raise exception 'Existing Premium access requires review';
  end if;
  -- Add the monthly allowance once, including on the first successful payment.
  new_balance := account.credits + 50;
  insert into public.monthly_charges
    (payment_id, subscription_id, period_start, period_end, amount_paise, credits_before, credits_after)
    values (p_payment_id, sub.subscription_id, p_period_start, p_period_end,
            sub.amount_paise, account.credits, new_balance);
  update public.monthly_subscriptions set
    first_paid_at = coalesce(first_paid_at, p_period_start),
    paid_until = p_period_end, free_credits = coalesce(free_credits, account.credits)
    where subscription_id = sub.subscription_id;
  update public.profiles set plan = 'premium', credits = new_balance where id = sub.user_id;
  return 'applied';
end;
$$;

-- Call after checking the current provider state for missed renewals. A stale
-- expiry job must not undo a payment that committed while the job was waiting.
create or replace function public.expire_monthly_access(p_subscription_id text, p_expected_end timestamptz)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  sub public.monthly_subscriptions%rowtype;
begin
  select * into strict sub from public.monthly_subscriptions
    where subscription_id = p_subscription_id for update;
  if sub.closed_at is not null or sub.paid_until is distinct from p_expected_end
     or sub.paid_until > now() then
    return false;
  end if;
  if sub.free_credits is not null then
    -- Spend Premium credits first. Do not restore Free credits that were spent.
    update public.profiles set plan = 'free', credits = least(credits, sub.free_credits)
      where id = sub.user_id;
    update public.monthly_subscriptions set free_credits = null where subscription_id = sub.subscription_id;
  end if;
  if sub.status in ('cancelled','completed','expired') then
    update public.monthly_subscriptions set closed_at = now() where subscription_id = sub.subscription_id;
    return true;
  end if;
  return sub.free_credits is not null;
end;
$$;

-- Record the event, charge and access change together. Retries after a failed
-- transaction can safely process the same event again.
create or replace function public.sync_monthly_subscription(
  p_subscription_id text, p_status text, p_checked_at timestamptz,
  p_event jsonb, p_charge jsonb
) returns text language plpgsql security invoker set search_path = '' as $$
declare
  sub public.monthly_subscriptions%rowtype;
begin
  select * into strict sub from public.monthly_subscriptions
    where subscription_id = p_subscription_id for update;
  if sub.closed_at is not null then return 'closed'; end if;
  if p_event is not null then
    insert into public.monthly_events(event_id, subscription_id, event_type, occurred_at)
      values (p_event->>'id', p_subscription_id, p_event->>'type', (p_event->>'at')::timestamptz)
      on conflict (event_id) do nothing;
    if not found then return 'duplicate'; end if;
  end if;
  if sub.checked_at > p_checked_at then return 'superseded'; end if;

  if p_charge is not null then
    perform public.apply_monthly_charge(
      sub.subscription_id, sub.user_id, sub.plan_id, p_charge->>'payment_id',
      (p_charge->>'amount')::integer, p_charge->>'currency',
      (p_charge->>'starts')::timestamptz, (p_charge->>'ends')::timestamptz
    );
  end if;
  update public.monthly_subscriptions set status = p_status, checked_at = p_checked_at
    where subscription_id = p_subscription_id;
  if p_charge is null then
    perform public.expire_monthly_access(p_subscription_id, sub.paid_until);
  end if;
  return 'synced';
end;
$$;

revoke execute on function public.sync_monthly_subscription(text,text,timestamptz,jsonb,jsonb),
  public.apply_monthly_charge(text,uuid,text,text,integer,text,timestamptz,timestamptz),
  public.expire_monthly_access(text,timestamptz) from public, anon, authenticated;
grant execute on function public.sync_monthly_subscription(text,text,timestamptz,jsonb,jsonb),
  public.apply_monthly_charge(text,uuid,text,text,integer,text,timestamptz,timestamptz),
  public.expire_monthly_access(text,timestamptz) to service_role;

commit;
