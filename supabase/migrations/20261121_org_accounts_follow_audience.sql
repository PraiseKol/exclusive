-- Organizations become real accounts: own login, public profile, followable, with per-post audiences.
-- Organizations cannot send or receive mentor requests, messages or ratings.

-- 1) Account type ---------------------------------------------------------------------------
alter table public.profiles add column if not exists kind text not null default 'person';
alter table public.profiles add constraint profiles_kind_check check (kind in ('person', 'organization'));

-- 2) Organization profile fields ------------------------------------------------------------
alter table public.organizations
  add column if not exists handle text,
  add column if not exists avatar_url text,
  add column if not exists category text not null default '',
  add column if not exists website text not null default '';

-- Stage 3 (migration): give every existing organization a public handle so it can be found and followed.
update public.organizations
   set handle = trim(both '_' from left(regexp_replace(lower(name), '[^a-z0-9]+', '_', 'g'), 22)) || '_' || left(replace(id::text, '-', ''), 6)
 where handle is null;

alter table public.organizations add constraint organizations_handle_format check (handle is null or handle ~ '^[a-z0-9_]{3,30}$');
alter table public.organizations add constraint organizations_category_len check (char_length(category) <= 40);
alter table public.organizations add constraint organizations_website_fmt check (website = '' or (char_length(website) <= 200 and website ~* '^https?://[^[:space:]]+$'));
create unique index if not exists organizations_handle_key on public.organizations (lower(handle)) where handle is not null;
create index if not exists organizations_name_idx on public.organizations (lower(name));

-- 3) Follow (open to everyone, one way, no mentorship) --------------------------------------
create table if not exists public.org_follows (
  follower_id uuid not null references public.profiles (id) on delete cascade,
  org_id uuid not null references public.organizations (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, org_id)
);
create index if not exists org_follows_org_idx on public.org_follows (org_id);
alter table public.org_follows enable row level security;
create policy follows_read on public.org_follows for select to authenticated using (follower_id = (select auth.uid()));
create policy follows_add on public.org_follows for insert to authenticated
  with check (follower_id = (select auth.uid()) and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.kind = 'person'));
create policy follows_del on public.org_follows for delete to authenticated using (follower_id = (select auth.uid()));
grant select, insert, delete on public.org_follows to authenticated;

-- 4) Post audience ---------------------------------------------------------------------------
-- public = everyone, followers = followers + members and their circles, members = members and their circles (the old rule)
alter table public.posts add column if not exists audience text not null default 'members';
alter table public.posts add constraint posts_audience_check check (audience in ('public', 'followers', 'members'));
grant insert (audience) on public.posts to authenticated;

create or replace function private.follows_org(org uuid) returns boolean
 language sql stable security definer set search_path to ''
as $$ select exists (select 1 from public.org_follows f where f.org_id = org and f.follower_id = (select auth.uid())); $$;

create or replace function private.org_post_visible(org uuid, aud text) returns boolean
 language sql stable security definer set search_path to ''
as $$ select case aud
         when 'public' then true
         when 'followers' then private.org_visible(org) or private.follows_org(org)
         else private.org_visible(org) end; $$;

alter policy posts_read on public.posts using (
  (author_id = (select auth.uid()))
  or ((not is_disabled)
      and ((scheduled_for is null) or (scheduled_for <= now()))
      and (not private.is_blocked((select auth.uid()), author_id))
      and (is_global
           or ((org_id is null) and private.within_two((select auth.uid()), author_id))
           or ((org_id is not null) and private.org_post_visible(org_id, audience))))
);

create or replace view public.post_feed as
 select p.id, p.author_id, p.org_id, p.body, p.image_url, p.is_global, p.is_disabled, p.global_since, p.scheduled_for, p.created_at, p.edited_at,
    a.display_name as author_name, a.headline as author_headline, a.avatar_url as author_avatar, a.grade as author_grade,
    (select count(*) from public.post_likes l where l.post_id = p.id)::integer as like_count,
    (select count(*) from public.reflections r where r.post_id = p.id)::integer as reflection_count,
    (select count(*) from public.comments c where c.post_id = p.id)::integer as comment_count,
    (exists (select 1 from public.post_likes l where l.post_id = p.id and l.user_id = (select auth.uid()))) as liked_by_me,
    (exists (select 1 from public.reflections r where r.post_id = p.id and r.user_id = (select auth.uid()))) as reflected_by_me,
    (exists (select 1 from public.noted n where n.post_id = p.id and n.user_id = (select auth.uid()))) as noted_by_me,
    p.images, o.name as org_name, a.premium_tier as author_tier, p.audience
   from public.posts p
   join public.profiles a on a.id = p.author_id
   left join public.organizations o on o.id = p.org_id;
alter view public.post_feed set (security_invoker = true);

-- Home shows posts from your network, from organizations you belong to, and from organizations you follow.
create or replace function public.home_feed(p_before timestamptz default null, p_before_id uuid default null, p_limit integer default 15)
 returns table(kind text, id uuid, t timestamptz)
 language sql stable set search_path to ''
as $function$
  with net as (select m as uid from public.my_network() m)
  select k, i, ts from (
    select 'p'::text as k, p.id as i, p.created_at as ts from public.posts p
      where (p.author_id in (select uid from net)
             or (p.org_id is not null and private.org_post_visible(p.org_id, p.audience)
                 and (private.org_visible(p.org_id) or private.follows_org(p.org_id))))
        and not p.is_disabled and (p.scheduled_for is null or p.scheduled_for <= now())
        and (p_before is null or (p.created_at, p.id) < (p_before, p_before_id))
    union all
    select 'r'::text, r.id, r.created_at from public.reflections r
      where r.user_id in (select uid from net)
        and (p_before is null or (r.created_at, r.id) < (p_before, p_before_id))
  ) u order by ts desc, i desc limit least(greatest(p_limit, 1), 50);
$function$;

-- Only organizations you follow.
create or replace function public.following_feed(p_before timestamptz default null, p_before_id uuid default null, p_limit integer default 15)
 returns table(kind text, id uuid, t timestamptz)
 language sql stable set search_path to ''
as $function$
  select 'p'::text, p.id, p.created_at from public.posts p
   where p.org_id in (select f.org_id from public.org_follows f where f.follower_id = (select auth.uid()))
     and private.org_post_visible(p.org_id, p.audience)
     and not p.is_disabled and (p.scheduled_for is null or p.scheduled_for <= now())
     and (p_before is null or (p.created_at, p.id) < (p_before, p_before_id))
   order by p.created_at desc, p.id desc limit least(greatest(p_limit, 1), 50);
$function$;
grant execute on function public.following_feed(timestamptz, uuid, integer) to authenticated;

-- 5) Directory, follow info, profile editing -----------------------------------------------
create or replace function public.search_orgs(p_query text default '', p_limit integer default 20, p_offset integer default 0)
 returns table(id uuid, name text, handle text, avatar_url text, category text, description text, followers bigint, followed boolean, tier smallint)
 language sql stable security definer set search_path to ''
as $function$
  select o.id, o.name, o.handle, o.avatar_url, o.category, o.description,
         (select count(*) from public.org_follows f where f.org_id = o.id) as followers,
         exists (select 1 from public.org_follows f where f.org_id = o.id and f.follower_id = (select auth.uid())) as followed,
         o.tier
    from public.organizations o
   where (select auth.uid()) is not null
     and (coalesce(btrim(p_query), '') = ''
          or o.name ilike '%' || replace(replace(btrim(p_query), '%', ''), '_', '\_') || '%'
          or o.handle ilike '%' || replace(replace(btrim(p_query), '%', ''), '_', '\_') || '%'
          or o.category ilike '%' || replace(replace(btrim(p_query), '%', ''), '_', '\_') || '%')
   order by 7 desc, o.name
   limit least(greatest(p_limit, 1), 50) offset greatest(p_offset, 0);
$function$;
revoke execute on function public.search_orgs(text, integer, integer) from public, anon;
grant execute on function public.search_orgs(text, integer, integer) to authenticated;

create or replace function public.org_follow_info(p_org uuid)
 returns jsonb
 language sql stable security definer set search_path to ''
as $function$
  select jsonb_build_object(
    'followers', (select count(*) from public.org_follows f where f.org_id = p_org),
    'followed', exists (select 1 from public.org_follows f where f.org_id = p_org and f.follower_id = (select auth.uid())));
$function$;
revoke execute on function public.org_follow_info(uuid) from public, anon;
grant execute on function public.org_follow_info(uuid) to authenticated;

create or replace function public.update_org_profile(p_org uuid, p_name text, p_handle text, p_category text, p_website text, p_description text, p_avatar text default null)
 returns void
 language plpgsql security definer set search_path to ''
as $function$
declare uid uuid := auth.uid(); h text; w text; nm text := left(btrim(coalesce(p_name, '')), 60);
begin
  if uid is null then raise exception 'Not signed in'; end if;
  if not exists (select 1 from public.organizations where id = p_org and owner_id = uid) then raise exception 'Only the owner can edit this organization'; end if;
  if char_length(nm) < 2 then raise exception 'The name needs at least 2 characters'; end if;
  h := lower(btrim(coalesce(p_handle, '')));
  if h <> '' then
    if h !~ '^[a-z0-9_]{3,30}$' then raise exception 'The handle can use 3 to 30 letters, numbers and underscores'; end if;
    if exists (select 1 from public.organizations where lower(handle) = h and id <> p_org)
       or exists (select 1 from public.profiles where lower(username) = h) then raise exception 'That handle is taken'; end if;
  end if;
  w := btrim(coalesce(p_website, ''));
  if w <> '' and w !~* '^https?://' then w := 'https://' || w; end if;
  if w <> '' and (char_length(w) > 200 or w !~* '^https?://[^[:space:]]+$') then raise exception 'That website address does not look right'; end if;
  update public.organizations set
      name = nm,
      handle = case when h <> '' then h else handle end,
      category = left(btrim(coalesce(p_category, '')), 40),
      website = w,
      description = left(btrim(coalesce(p_description, '')), 300),
      avatar_url = case when p_avatar is null then avatar_url when p_avatar = '' then null else left(p_avatar, 500) end
   where id = p_org;
end $function$;
revoke execute on function public.update_org_profile(uuid, text, text, text, text, text, text) from public, anon;
grant execute on function public.update_org_profile(uuid, text, text, text, text, text, text) to authenticated;

-- An organization account's profile mirrors its organization (name and logo), so feeds show them everywhere.
create or replace function private.sync_org_profile() returns trigger
 language plpgsql security definer set search_path to ''
as $$ begin
  update public.profiles set first_name = left(new.name, 60), last_name = '', avatar_url = new.avatar_url
   where id = new.owner_id and kind = 'organization';
  return new;
end $$;
create trigger organizations_sync_profile after update of name, avatar_url on public.organizations
  for each row execute function private.sync_org_profile();

-- 6) Sign-up creates the organization together with its account ------------------------------
create or replace function private.handle_new_user() returns trigger
 language plpgsql security definer set search_path to ''
as $function$
declare m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb); org_name text;
begin
  if m->>'account_type' = 'organization' then
    org_name := left(btrim(coalesce(m->>'org_name', '')), 60);
    if char_length(org_name) < 2 then raise exception 'Organization name is too short'; end if;
    insert into public.profiles (id, first_name, last_name, kind) values (new.id, org_name, '', 'organization');
    insert into public.organizations (id, owner_id, name) values (new.id, new.id, org_name);
  else
    insert into public.profiles (id, first_name, last_name, interests)
    values (new.id, left(coalesce(m->>'first_name',''), 60), left(coalesce(m->>'last_name',''), 60),
      case when jsonb_typeof(m->'interests') = 'array' then array(select jsonb_array_elements_text(m->'interests')) else '{}'::text[] end);
  end if;
  insert into public.profile_private (id, phone, gender, accepted_terms_at, terms_version, age_confirmed_at)
  values (new.id, left(m->>'phone', 30), case when m->>'gender' in ('Male','Female') then m->>'gender' end,
    case when m->>'terms_accepted' = 'true' then now() end, left(m->>'terms_version', 20),
    case when m->>'age_confirmed' = 'true' then now() end);
  return new;
end $function$;

-- An organization account always posts as itself.
create or replace function private.posts_org_account() returns trigger
 language plpgsql security definer set search_path to ''
as $$ begin
  if exists (select 1 from public.profiles where id = new.author_id and kind = 'organization') then new.org_id := new.author_id; end if;
  return new;
end $$;
create trigger posts_org_account before insert on public.posts for each row execute function private.posts_org_account();

-- 7) Organizations stay out of mentoring, messaging and ratings -----------------------------
create or replace function private.messages_people_only() returns trigger
 language plpgsql security definer set search_path to ''
as $$ begin
  if exists (select 1 from public.profiles where id in (new.sender_id, new.recipient_id) and kind = 'organization') then
    raise exception 'Organizations cannot send or receive messages';
  end if;
  return new;
end $$;
create trigger messages_people_only before insert on public.messages for each row execute function private.messages_people_only();

create or replace function public.send_mentor_request(p_mentor uuid, p_goal text DEFAULT ''::text)
 returns uuid
 language plpgsql security definer set search_path to ''
as $function$
declare uid uuid := auth.uid(); n int; rid uuid;
begin
  if uid is null then raise exception 'Not signed in'; end if;
  if p_mentor = uid then raise exception 'You cannot mentor yourself'; end if;
  if not exists (select 1 from public.profiles where id = p_mentor) then raise exception 'Person not found'; end if;
  if exists (select 1 from public.profiles where id in (uid, p_mentor) and kind = 'organization') then raise exception 'Organizations cannot send or receive mentor requests'; end if;
  if private.is_blocked(uid, p_mentor) then raise exception 'You can''t send a request to this person'; end if;
  if private.direct(uid, p_mentor) then raise exception 'You are already connected'; end if;
  select count(*) into n from public.mentor_requests where requester_id = uid and created_at > now() - interval '1 hour';
  if n >= 10 then raise exception 'You have sent a lot of requests. Please try again in a little while.'; end if;
  select count(*) into n from public.mentor_requests where requester_id = uid and status = 'pending';
  if n >= 25 then raise exception 'You have too many pending requests. Cancel some or wait for replies.'; end if;
  select count(*) into n from public.connections where mentee_id = uid and status = 'active' and expires_at > now();
  if n >= private.mentor_cap(uid) then raise exception 'Your mentor slots are full'; end if;
  insert into public.mentor_requests (requester_id, mentor_id, goal) values (uid, p_mentor, left(coalesce(p_goal, ''), 200)) returning id into rid;
  insert into public.notifications (user_id, actor_id, type, ref_id, body) values (p_mentor, uid, 'request', rid, 'sent you a mentorship request');
  return rid;
end $function$;

create or replace function public.rate_user(p_ratee uuid, p_value integer)
 returns void
 language plpgsql security definer set search_path to ''
as $function$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Not signed in'; end if;
  if p_ratee = uid then raise exception 'You cannot rate yourself'; end if;
  if not exists (select 1 from public.profiles where id = p_ratee) then raise exception 'Person not found'; end if;
  if exists (select 1 from public.profiles where id in (uid, p_ratee) and kind = 'organization') then raise exception 'Organizations cannot rate or be rated'; end if;
  if p_value = 0 then
    delete from public.ratings where rater_id = uid and ratee_id = p_ratee;
  elsif p_value in (-1, 1) then
    insert into public.ratings (rater_id, ratee_id, value) values (uid, p_ratee, p_value)
    on conflict (rater_id, ratee_id) do update set value = excluded.value;
  else
    raise exception 'Invalid rating';
  end if;
end $function$;
