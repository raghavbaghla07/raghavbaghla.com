begin;

alter table public.rb_email_subscriptions add column welcome_claimed_at timestamptz;

create or replace function public.rb_follow_afterthoughts_with_welcome(p_email text,p_sender text,p_visit uuid,p_visitor uuid)
returns table(active boolean,welcome_token uuid)
language plpgsql security definer set search_path='' as $$
begin
  active := public.rb_follow_afterthoughts(p_email,p_sender,p_visit,p_visitor);
  if active then
    -- UPDATE rechecks the predicate after a concurrent claimant releases the row.
    -- A failed delivery can be retried with the same provider idempotency key.
    update public.rb_email_subscriptions s set welcome_claimed_at=now()
    where s.email=p_email and s.welcome_pending and s.confirmed_at > now() - interval '23 hours'
      and (s.welcome_claimed_at is null or s.welcome_claimed_at < now() - interval '15 minutes')
    returning s.unsubscribe into welcome_token;
  end if;
  return next;
end $$;

commit;
