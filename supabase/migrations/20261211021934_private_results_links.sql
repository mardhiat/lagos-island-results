alter table election_private.results_viewers
  add column link_hash text check (link_hash ~ '^[a-f0-9]{64}$');
grant update (link_hash) on election_private.results_viewers to service_role;

create function public.issue_results_link(p_email text, p_link_hash text) returns boolean
language plpgsql set search_path = '' as $$
begin
  insert into election_private.results_viewers (email, link_hash) values (p_email, p_link_hash)
  on conflict (email) do update set link_hash = excluded.link_hash;
  return true;
end;
$$;

create function public.can_use_results_link(p_email text, p_link_hash text) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from election_private.results_viewers where email = p_email and link_hash = p_link_hash
  );
$$;

revoke execute on function public.issue_results_link(text,text), public.can_use_results_link(text,text)
  from public, anon, authenticated;
grant execute on function public.issue_results_link(text,text), public.can_use_results_link(text,text)
  to service_role;
