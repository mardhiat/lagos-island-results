create table election_private.results_viewers (
  email text primary key check (
    email = lower(btrim(email)) and length(email) <= 254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
  )
);
alter table election_private.results_viewers enable row level security;
grant select, insert, delete on election_private.results_viewers to service_role;

create function public.results_viewers() returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(email order by email), '[]'::jsonb)
  from election_private.results_viewers;
$$;

create function public.can_view_results(p_email text) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from election_private.results_viewers where email = p_email);
$$;

create function public.set_results_viewer(p_email text, p_allow boolean) returns boolean
language plpgsql set search_path = '' as $$
begin
  if p_allow then
    insert into election_private.results_viewers (email) values (p_email) on conflict do nothing;
  else
    delete from election_private.results_viewers where email = p_email;
  end if;
  return true;
end;
$$;

revoke execute on function public.results_viewers(), public.can_view_results(text),
  public.set_results_viewer(text,boolean) from public, anon, authenticated;
grant execute on function public.results_viewers(), public.can_view_results(text),
  public.set_results_viewer(text,boolean) to service_role;

create or replace function public.save_unit_report(
  p_ward text, p_unit text, p_scores integer[], p_revision integer, p_owner text
) returns jsonb language plpgsql set search_path = '' as $$
declare saved election_private.reports;
begin
  if p_owner is not null or p_revision is distinct from 0 then
    return null;
  end if;
  insert into election_private.reports (ward, unit, scores, revision, entered_by)
    values (p_ward, p_unit, p_scores, 1, 'public submission')
    on conflict (ward, unit, revision) do nothing returning * into saved;
  if not found then return null; end if;
  return to_jsonb(saved) - 'entered_by';
end;
$$;
