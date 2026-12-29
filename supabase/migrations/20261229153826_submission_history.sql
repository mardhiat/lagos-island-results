alter table election_private.reports
  add column submission_id uuid not null default gen_random_uuid() unique,
  add column first_name text,
  add column surname text,
  add column phone text,
  add column removed_at timestamptz,
  add column removed_by text;
grant update (removed_at, removed_by) on election_private.reports to service_role;
create unique index one_active_report on election_private.reports (ward, unit) where removed_at is null;

create function public.record_submission(p_first text, p_surname text, p_phone text,
  p_ward text, p_unit text, p_scores integer[]) returns boolean
language plpgsql set search_path = '' as $$
begin
  if coalesce(length(trim(p_first)), 0) not between 1 and 70
    or coalesce(length(trim(p_surname)), 0) not between 1 and 70
    or p_phone is null or p_phone !~ '^[+]234[789][0-9]{9}$' then
    return false;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('unit:' || p_ward || ':' || p_unit, 0));
  insert into election_private.reports (ward, unit, scores, revision, entered_by, first_name, surname, phone)
    select p_ward, p_unit, p_scores, coalesce(max(revision),0)+1, 'counter', p_first, p_surname, p_phone
    from election_private.reports where ward = p_ward and unit = p_unit
    on conflict (ward, unit) where removed_at is null do nothing;
  return found;
end;
$$;

create function public.remove_submission(p_id uuid, p_actor text) returns boolean
language plpgsql set search_path = '' as $$
begin
  update election_private.reports set removed_at = clock_timestamp(), removed_by = p_actor
    where submission_id = p_id and removed_at is null;
  return found;
end;
$$;

create function public.submission_history() returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(entry) order by updated_at desc, id), '[]'::jsonb)
  from (
    select submission_id as id, ward, unit, scores, first_name, surname, phone, updated_at, removed_at, removed_by
    from election_private.reports
  ) entry;
$$;

create or replace function public.latest_unit_reports() returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(report) order by ward, unit), '[]'::jsonb)
  from (
    select ward, unit, scores, revision, updated_at from election_private.reports where removed_at is null
  ) report;
$$;

revoke execute on function public.record_submission(text,text,text,text,text,integer[]),
  public.remove_submission(uuid,text), public.submission_history() from public, anon, authenticated;
grant execute on function public.record_submission(text,text,text,text,text,integer[]),
  public.remove_submission(uuid,text), public.submission_history() to service_role;
revoke execute on function public.submit_counted_report(text,text,text,text,integer[]) from service_role;
