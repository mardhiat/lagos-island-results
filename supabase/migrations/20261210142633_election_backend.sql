create schema election_private;

create table election_private.reports (
  ward text not null check (ward in ('D1','D2','D3','E1','E2','E3','F1','F2','G1','G2')),
  unit text not null check (unit ~ '^[0-9]{3}$' and unit between '001' and '036'),
  scores integer[] not null check (
    array_ndims(scores) = 1 and cardinality(scores) = 9
    and array_position(scores, null) is null
    and 0 <= all(scores) and 999999999 >= all(scores)
  ),
  revision integer not null check (revision > 0),
  entered_by text not null,
  updated_at timestamptz not null default now(),
  primary key (ward, unit, revision)
);

create table election_private.voter_claims (
  phone_key text primary key check (phone_key ~ '^[a-f0-9]{64}$')
);

create table election_private.ballots (
  id uuid primary key default gen_random_uuid(),
  ward text not null check (ward in ('D1','D2','D3','E1','E2','E3','F1','F2','G1','G2')),
  unit text not null check (unit ~ '^[0-9]{3}$' and unit between '001' and '036'),
  party text not null check (party in ('AAC','ADC','APC','APM','NRM','NDC','PDP','SDP','YP'))
);
create index ballot_totals_idx on election_private.ballots (ward, unit, party);

create table election_private.voting_limits (
  key text primary key check (key ~ '^[a-f0-9]{64}$'),
  bucket bigint not null,
  attempts integer not null check (attempts > 0)
);

alter table election_private.reports enable row level security;
alter table election_private.voter_claims enable row level security;
alter table election_private.ballots enable row level security;
alter table election_private.voting_limits enable row level security;

revoke all on schema election_private from public, anon, authenticated;
grant usage on schema election_private to service_role;
grant select, insert on election_private.reports, election_private.ballots, election_private.voter_claims to service_role;
grant select, insert, update on election_private.voting_limits to service_role;

create function public.save_unit_report(
  p_ward text, p_unit text, p_scores integer[], p_revision integer, p_owner text
) returns jsonb language plpgsql set search_path = '' as $$
declare previous election_private.reports;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('unit:' || p_ward || ':' || p_unit, 0));
  select * into previous from election_private.reports
    where ward = p_ward and unit = p_unit order by revision desc limit 1;
  if p_owner is null and previous.revision is not null then
    return null;
  end if;
  if p_owner is not null and previous.scores = p_scores then
    return to_jsonb(previous) - 'entered_by';
  end if;
  if p_owner is not null and p_revision is distinct from coalesce(previous.revision, 0) then
    return null;
  end if;
  insert into election_private.reports (ward, unit, scores, revision, entered_by)
    values (p_ward, p_unit, p_scores, coalesce(previous.revision, 0) + 1, coalesce(p_owner, 'public submission'))
    returning * into previous;
  return to_jsonb(previous) - 'entered_by';
end;
$$;

create function public.latest_unit_reports() returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(report) order by ward, unit), '[]'::jsonb)
  from (
    select distinct on (ward, unit) ward, unit, scores, revision, updated_at
    from election_private.reports order by ward, unit, revision desc
  ) report;
$$;

create function public.ballot_totals() returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(tally) order by ward, unit, party), '[]'::jsonb)
  from (
    select ward, unit, party, count(*) as votes
    from election_private.ballots group by ward, unit, party
  ) tally;
$$;

create function public.cast_verified_ballot(p_phone_key text, p_ward text, p_unit text, p_party text)
returns boolean language plpgsql set search_path = '' as $$
begin
  insert into election_private.voter_claims (phone_key) values (p_phone_key) on conflict do nothing;
  if not found then return false; end if;
  insert into election_private.ballots (ward, unit, party) values (p_ward, p_unit, p_party);
  return true;
end;
$$;

create function public.allow_voting_attempt(p_key text, p_window bigint, p_maximum integer)
returns boolean language plpgsql set search_path = '' as $$
declare used integer;
begin
  insert into election_private.voting_limits as limits (key, bucket, attempts) values (p_key, p_window, 1)
  on conflict (key) do update set
    bucket = excluded.bucket,
    attempts = case when limits.bucket = excluded.bucket then limits.attempts + 1 else 1 end
  returning attempts into used;
  return used <= p_maximum;
end;
$$;

revoke execute on function public.save_unit_report(text,text,integer[],integer,text),
  public.latest_unit_reports(), public.ballot_totals(),
  public.cast_verified_ballot(text,text,text,text), public.allow_voting_attempt(text,bigint,integer)
  from public, anon, authenticated;
grant execute on function public.save_unit_report(text,text,integer[],integer,text),
  public.latest_unit_reports(), public.ballot_totals(),
  public.cast_verified_ballot(text,text,text,text), public.allow_voting_attempt(text,bigint,integer)
  to service_role;
