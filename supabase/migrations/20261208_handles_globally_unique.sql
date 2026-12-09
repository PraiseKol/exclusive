-- One namespace for @handles: a person's username and an organization's handle can never be the same (case-insensitive).
-- Each side is already unique on its own (profiles_username_key, organizations_handle_key); this closes the gap between them.
create or replace function private.set_username() returns trigger language plpgsql security definer set search_path = '' as $$
declare base text; cand text; n int := 0;
begin
  if new.username is null and btrim(new.first_name || new.last_name) <> '' then
    base := lower(regexp_replace(new.first_name || new.last_name, '[^a-zA-Z0-9]', '', 'g'));
    if base = '' then base := 'user'; end if;
    cand := left(base, 20);
    while (exists (select 1 from public.profiles where lower(username) = cand and id <> new.id)
        or exists (select 1 from public.organizations where lower(handle) = cand)) and n < 20 loop
      cand := left(base, 16) || (floor(random() * 9000) + 1000)::int;
      n := n + 1;
    end loop;
    new.username := cand;
  end if;
  return new;
end $$;

create or replace function private.username_not_org_handle() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.username is not null and exists (select 1 from public.organizations o where lower(o.handle) = lower(new.username) and o.id <> new.id) then
    raise exception 'That username is already taken' using errcode = '23505';
  end if;
  return new;
end $$;
drop trigger if exists username_not_org_handle on public.profiles;
create trigger username_not_org_handle before insert or update of username on public.profiles
  for each row execute function private.username_not_org_handle();
