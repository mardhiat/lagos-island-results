create function public.voter_email_used(p_voter_key text)
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select 1 from election_private.voter_claims where phone_key = p_voter_key
  );
$$;

revoke execute on function public.voter_email_used(text) from public, anon, authenticated;
grant execute on function public.voter_email_used(text) to service_role;
