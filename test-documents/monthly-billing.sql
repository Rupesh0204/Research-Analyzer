-- Local, disposable PostgreSQL only. Start with an empty database.
create role anon;
create role authenticated;
create role service_role bypassrls;
create table public.profiles(id uuid primary key, plan text not null, credits integer not null);
grant select, update on public.profiles to service_role;
insert into public.profiles values
  ('00000000-0000-0000-0000-000000000001','free',4),
  ('00000000-0000-0000-0000-000000000002','premium',17),
  ('00000000-0000-0000-0000-000000000003','premium',7);

\ir ../supabase/monthly_billing.sql

begin;
set local role service_role;
do $$
declare
  uid uuid := '00000000-0000-0000-0000-000000000001';
  legacy uuid := '00000000-0000-0000-0000-000000000002';
  renewing uuid := '00000000-0000-0000-0000-000000000003';
  starts timestamptz := now() - interval '1 day';
  ends timestamptz := starts + interval '1 month';
  outcome text;
begin
  assert not has_table_privilege('authenticated','public.monthly_charges','insert');
  assert not has_function_privilege('anon','public.expire_monthly_access(text,timestamptz)','execute');
  insert into public.monthly_subscriptions(subscription_id,user_id,plan_id,amount_paise,total_cycles)
    values ('first',uid,'test',100,12), ('legacy',legacy,'test',100,12), ('renew',renewing,'test',100,12);
  begin
    insert into public.monthly_subscriptions(subscription_id,user_id,plan_id,amount_paise,total_cycles)
      values ('duplicate',uid,'test',100,12);
    assert false, 'Second open subscription';
  exception when unique_violation then null;
  end;
  begin
    perform public.apply_monthly_charge('legacy',legacy,'test','old',100,'INR',starts,ends);
    assert false, 'Legacy plan changed';
  exception when raise_exception then assert sqlerrm = 'Existing Premium access requires review';
  end;
  assert (select credits = 17 from public.profiles where id = legacy);
  begin
    perform public.apply_monthly_charge('first',uid,'test','pay1',101,'INR',starts,ends);
    assert false, 'Wrong amount';
  exception when raise_exception then assert sqlerrm = 'Subscription details do not match';
  end;
  outcome := public.apply_monthly_charge('first',uid,'test','pay1',100,'INR',starts,ends);
  assert outcome = 'applied';
  assert (select credits = 54 and plan = 'premium' from public.profiles where id = uid);
  update public.profiles set credits = 42 where id = uid;
  outcome := public.apply_monthly_charge('first',uid,'test','pay1',100,'INR',starts,ends);
  assert outcome = 'already_applied';
  begin
    perform public.apply_monthly_charge('first',uid,'test','pay2',100,'INR',starts,ends);
    assert false, 'Second payment in same cycle';
  exception when raise_exception then assert sqlerrm like 'Closed,%';
  end;
  update public.monthly_subscriptions set status = 'cancelled' where subscription_id = 'first';
  assert not public.expire_monthly_access('first',ends);
  assert (select credits = 42 and plan = 'premium' from public.profiles where id = uid);

  -- Simulate a previous paid period with seven credits left.
  update public.monthly_subscriptions set first_paid_at = starts - interval '1 month',
    paid_until = starts, free_credits = 3, status = 'active' where subscription_id = 'renew';
  outcome := public.apply_monthly_charge('renew',renewing,'test','pay3',100,'INR',starts,ends);
  assert outcome = 'applied';
  assert not public.expire_monthly_access('renew',starts);
  assert (select credits = 57 and plan = 'premium' from public.profiles where id = renewing);
  assert (select credits_before = 7 and credits_after = 57 from public.monthly_charges where payment_id = 'pay3');

  -- Advance the test subscriptions past their paid period without changing the system clock.
  update public.monthly_subscriptions set first_paid_at = starts - interval '1 month',
    paid_until = starts where subscription_id in ('first','renew');
  update public.monthly_subscriptions set status = 'pending' where subscription_id = 'renew';
  update public.profiles set credits = 1 where id = renewing;
  assert public.expire_monthly_access('first',starts);
  assert not public.expire_monthly_access('first',starts);
  assert (select plan = 'free' and credits = 4 from public.profiles where id = uid);
  assert public.expire_monthly_access('renew',starts);
  assert (select plan = 'free' and credits = 1 from public.profiles where id = renewing);
  assert (select closed_at is null from public.monthly_subscriptions where subscription_id = 'renew');
  outcome := public.apply_monthly_charge('renew',renewing,'test','pay4',100,'INR',now(),ends + interval '1 day');
  assert outcome = 'applied';
  assert (select plan = 'premium' and credits = 51 from public.profiles where id = renewing);
end;
$$;
rollback;
