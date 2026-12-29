alter table election_private.results_viewers
  add column access_role text not null default 'viewer' check (access_role in ('viewer','counter'));
grant update (access_role) on election_private.results_viewers to service_role;

-- Retire the public write paths, including on earlier deployments.
revoke execute on function public.cast_verified_ballot(text,text,text,text),
  public.save_unit_report(text,text,integer[],integer,text),
  public.issue_results_link(text,text), public.can_view_results(text)
  from service_role;

create function public.staff_access(p_email text, p_link_hash text) returns text
language sql stable set search_path = '' as $$
  select access_role from election_private.results_viewers
  where email = p_email and link_hash = p_link_hash;
$$;

create or replace function public.can_use_results_link(p_email text, p_link_hash text) returns boolean
language sql stable set search_path = '' as $$
  select coalesce(public.staff_access(p_email, p_link_hash) = 'viewer', false);
$$;

create function public.results_staff() returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('email', email, 'role', access_role) order by email), '[]'::jsonb)
  from election_private.results_viewers;
$$;

create function public.issue_staff_link(p_email text, p_link_hash text, p_role text) returns boolean
language plpgsql set search_path = '' as $$
begin
  insert into election_private.results_viewers (email, link_hash, access_role)
    values (p_email, p_link_hash, p_role)
    on conflict (email) do update set link_hash = excluded.link_hash, access_role = excluded.access_role;
  return true;
end;
$$;

create function public.submit_counted_report(p_email text, p_link_hash text, p_ward text, p_unit text, p_scores integer[])
returns boolean language plpgsql set search_path = '' as $$
begin
  perform 1 from election_private.results_viewers
    where email = p_email and link_hash = p_link_hash and access_role = 'counter' for share;
  if not found then return false; end if;
  insert into election_private.reports (ward, unit, scores, revision, entered_by)
    values (p_ward, p_unit, p_scores, 1, 'authorized counter')
    on conflict (ward, unit, revision) do nothing;
  return found;
end;
$$;

revoke execute on function public.staff_access(text,text), public.results_staff(),
  public.issue_staff_link(text,text,text), public.submit_counted_report(text,text,text,text,integer[])
  from public, anon, authenticated;
grant execute on function public.staff_access(text,text), public.results_staff(),
  public.issue_staff_link(text,text,text), public.submit_counted_report(text,text,text,text,integer[])
  to service_role;
