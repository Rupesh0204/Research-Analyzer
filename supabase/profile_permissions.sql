-- The app uses the server role for new profiles, plan changes and credit updates.
-- Signed-in users can still read their own profile and change their display name.
begin;
revoke insert, update, delete on public.profiles from public, anon, authenticated;
grant select, update (full_name) on public.profiles to authenticated;
grant select, insert, update, delete on public.profiles to service_role;

-- Keep legacy one-time purchases atomic when checkout and webhook overlap.
create or replace function public.confirm_one_time_order(
  p_order text, p_payment text, p_user uuid, p_amount integer, p_currency text
) returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  tx public.transactions%rowtype;
  account public.profiles%rowtype;
  added integer := 0;
begin
  select * into strict tx from public.transactions
    where razorpay_order_id = p_order and user_id = p_user and amount = p_amount
      and currency = p_currency and plan_upgraded_to = 'premium' for update;
  if tx.status = 'paid' then return tx.razorpay_payment_id = p_payment; end if;
  if tx.status <> 'created' or nullif(p_payment, '') is null then return false; end if;
  select * into strict account from public.profiles where id = p_user for update;
  if account.plan = 'free' then
    added := greatest(0, 50 - account.credits);
    update public.profiles set plan = 'premium', credits = credits + added where id = p_user;
  end if;
  update public.transactions set status = 'paid', razorpay_payment_id = p_payment,
    credits_added = added where razorpay_order_id = p_order;
  return true;
end;
$$;
revoke execute on function public.confirm_one_time_order(text,text,uuid,integer,text) from public, anon, authenticated;
grant execute on function public.confirm_one_time_order(text,text,uuid,integer,text) to service_role;
create or replace function public.one_time_checkout_ready()
returns boolean language sql stable security invoker set search_path = '' as $$
  select has_function_privilege('public.confirm_one_time_order(text,text,uuid,integer,text)', 'execute');
$$;
revoke execute on function public.one_time_checkout_ready() from public, anon, authenticated;
grant execute on function public.one_time_checkout_ready() to service_role;
commit;
