-- Local, disposable PostgreSQL only. Start with an empty database.
create role anon;
create role authenticated;
create role service_role bypassrls;
create table public.profiles(id uuid primary key, plan text not null, credits integer not null, full_name text);
create table public.research_queries(id uuid primary key);
create table public.transactions(razorpay_order_id text primary key, user_id uuid, status text, amount integer,
  currency text, plan_upgraded_to text, razorpay_payment_id text, credits_added integer);
grant select, insert, update on public.transactions to service_role;
grant select, update on public.profiles to service_role;
insert into public.profiles(id, plan, credits) values
  ('00000000-0000-0000-0000-000000000001','free',4),
  ('00000000-0000-0000-0000-000000000002','premium',17),
  ('00000000-0000-0000-0000-000000000003','premium',7);

\ir ../supabase/monthly_billing.sql
\ir ../supabase/profile_permissions.sql
\ir ../supabase/feedback.sql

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
  assert public.one_time_checkout_ready();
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
  assert not has_column_privilege('authenticated','public.profiles','credits','update');
  assert has_column_privilege('authenticated','public.profiles','full_name','update');
  assert not has_table_privilege('authenticated','public.feedback','select');
  insert into public.feedback(user_id,comment) values (uid,'A suggestion');
  begin
    insert into public.feedback(user_id,rating,comment) values (uid,1,'Missing report');
    assert false, 'Rating with no report';
  exception when check_violation then null;
  end;

  -- Check a separate subscription with a webhook arriving before checkout.
  insert into public.monthly_subscriptions(subscription_id,user_id,plan_id,amount_paise,total_cycles)
    values ('next',uid,'test',100,12);
  outcome := public.sync_monthly_subscription('next','active',now(),
    jsonb_build_object('id','evt1','type','subscription.charged','at',now()),
    jsonb_build_object('payment_id','pay5','amount',100,'currency','INR','starts',starts,'ends',ends));
  assert outcome = 'synced';
  assert (select credits = 54 from public.profiles where id = uid);
  outcome := public.sync_monthly_subscription('next','pending',now(),
    jsonb_build_object('id','evt1','type','subscription.charged','at',now()),null);
  assert outcome = 'duplicate';
  assert public.sync_monthly_subscription('next','halted',starts,null,null) = 'superseded';
  assert (select status = 'active' from public.monthly_subscriptions where subscription_id = 'next');
  assert public.apply_monthly_charge('next',uid,'test','pay5',100,'INR',starts,ends) = 'already_applied';
  assert public.sync_monthly_subscription('next','cancelled',now(),null,null) = 'synced';
  assert (select credits = 54 and plan = 'premium' from public.profiles where id = uid);

  insert into public.profiles(id,plan,credits) values ('00000000-0000-0000-0000-000000000004','free',2);
  insert into public.transactions(razorpay_order_id,user_id,status,amount,currency,plan_upgraded_to)
    values ('order_a','00000000-0000-0000-0000-000000000004','created',100,'INR','premium');
  assert public.confirm_one_time_order('order_a','payment_a','00000000-0000-0000-0000-000000000004',100,'INR');
  assert (select credits_added = 48 from public.transactions where razorpay_order_id = 'order_a');
  update public.profiles set credits = 32 where id = '00000000-0000-0000-0000-000000000004';
  assert public.confirm_one_time_order('order_a','payment_a','00000000-0000-0000-0000-000000000004',100,'INR');
  assert (select credits = 32 from public.profiles where id = '00000000-0000-0000-0000-000000000004');
end;
$$;
rollback;
