-- Run after the election backend migration. This check leaves no test records.
begin;

do $$
begin
  if has_function_privilege('anon', 'public.latest_unit_reports()', 'execute')
      or has_function_privilege('authenticated', 'public.ballot_totals()', 'execute')
      or has_function_privilege('authenticated', 'public.cast_verified_ballot(text,text,text,text)', 'execute') then
    raise exception 'The election backend exposes privileged operations';
  end if;
  if not has_function_privilege('service_role', 'public.latest_unit_reports()', 'execute')
      or not has_function_privilege('service_role', 'public.cast_verified_ballot(text,text,text,text)', 'execute') then
    raise exception 'The site backend lacks required access';
  end if;
end;
$$;

rollback;
