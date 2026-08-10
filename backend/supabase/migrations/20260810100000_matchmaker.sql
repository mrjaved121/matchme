-- Matchmaker: a user invites a friend (no Spark account required) to swipe
-- on candidate profiles on their behalf via a shareable link. The friend
-- signs in anonymously (Supabase anonymous auth -- a real auth.users row
-- and a real "authenticated" JWT, just flagged is_anonymous), so existing
-- "to authenticated" grants apply to them without change. A friend's swipe
-- is only ever a suggestion: it never touches the owner's own swipes
-- table directly. A "like" surfaces the candidate as a specially badged,
-- pinned card in the owner's own Discover deck (matchmaker_recommendations
-- _for_me); the owner still swipes on it themselves through the normal
-- record_swipe path, same as any other card, which is what actually can
-- create a match.

create table public.matchmaker_sessions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references public.profiles(id) on delete cascade,
  invite_code text not null unique,
  created_at timestamptz not null default now()
);

create index matchmaker_sessions_invite_code_idx on public.matchmaker_sessions(invite_code);

alter table public.matchmaker_sessions enable row level security;

create policy "matchmaker_sessions_select_own"
  on public.matchmaker_sessions for select
  using (owner_id = auth.uid());

grant select on public.matchmaker_sessions to authenticated;
-- No insert/update/delete policy: creation goes through
-- ensure_matchmaker_session() (security definer) below.

-- recommender_id intentionally has no FK to profiles: a guest recommender
-- may be a bare anonymous auth.users row with no profile at all.
create table public.matchmaker_recommendations (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.matchmaker_sessions(id) on delete cascade,
  recommender_id uuid not null,
  recommender_name text not null default 'A friend',
  candidate_id uuid not null references public.profiles(id) on delete cascade,
  action text not null check (action in ('like', 'pass')),
  created_at timestamptz not null default now(),
  unique (session_id, recommender_id, candidate_id)
);

create index matchmaker_recommendations_session_idx on public.matchmaker_recommendations(session_id);

alter table public.matchmaker_recommendations enable row level security;

create policy "matchmaker_recommendations_select_own_or_owner"
  on public.matchmaker_recommendations for select
  using (
    recommender_id = auth.uid()
    or exists (select 1 from public.matchmaker_sessions ms where ms.id = session_id and ms.owner_id = auth.uid())
  );

grant select on public.matchmaker_recommendations to authenticated;
-- No insert/update/delete policy: writes go through
-- record_matchmaker_recommendation() (security definer) below.

-- ============ START / RESOLVE A SESSION ============
-- One reusable invite code per owner (mirrors ensureReferralCode's
-- "return existing or create" shape), but done server-side since this
-- inserts a brand-new row rather than updating an existing one.
create or replace function public.ensure_matchmaker_session()
returns text
language plpgsql security definer set search_path = public
as $$
declare
  v_code text;
begin
  select invite_code into v_code from public.matchmaker_sessions where owner_id = auth.uid();
  if v_code is not null then
    return v_code;
  end if;

  loop
    v_code := upper(substr(md5(random()::text), 1, 6));
    begin
      insert into public.matchmaker_sessions (owner_id, invite_code) values (auth.uid(), v_code);
      return v_code;
    exception when unique_violation then
      -- code collision -- try another
    end;
  end loop;
end;
$$;

grant execute on function public.ensure_matchmaker_session() to authenticated;

-- Resolves an invite code to the inviting owner's display info, before the
-- friend has signed in at all -- callable by the bare "anon" role (the
-- landing screen hasn't called signInAnonymously() yet at this point).
create or replace function public.matchmaker_session_info(p_code text)
returns table(owner_id uuid, owner_first_name text, owner_photo_path text)
language sql stable security definer set search_path = public
as $$
  select
    p.id,
    p.first_name,
    (select pp.storage_path from public.profile_photos pp
      where pp.profile_id = p.id order by pp.position asc limit 1)
  from public.matchmaker_sessions ms
  join public.profiles p on p.id = ms.owner_id
  where ms.invite_code = upper(p_code);
$$;

grant execute on function public.matchmaker_session_info(text) to anon, authenticated;

-- ============ CANDIDATES FOR A SESSION ============
-- Same shape as discover_candidates, but scored against the session
-- owner's own preferences/location/exclusions rather than auth.uid()'s,
-- since the caller here is the friend, not the owner.
create or replace function public.matchmaker_candidates(p_code text, p_limit int default 10)
returns setof public.profiles
language plpgsql stable security definer set search_path = public
as $$
declare
  v_session_id uuid;
  v_owner_id uuid;
  v_owner public.profiles;
begin
  select id, owner_id into v_session_id, v_owner_id
  from public.matchmaker_sessions where invite_code = upper(p_code);

  if v_session_id is null then
    return;
  end if;

  select * into v_owner from public.profiles where id = v_owner_id;
  if v_owner.id is null then
    return;
  end if;

  return query
  select p.*
  from public.profiles p
  where p.id <> v_owner.id
    and p.status = 'active'
    and p.onboarding_completed = true
    and p.birthdate is not null
    and (v_owner.interested_in = '{}' or p.gender = any(v_owner.interested_in))
    and (p.interested_in = '{}' or v_owner.gender = any(p.interested_in))
    and extract(year from age(p.birthdate)) between v_owner.min_age_pref and v_owner.max_age_pref
    and not exists (
      select 1 from public.swipes s where s.swiper_id = v_owner.id and s.swiped_id = p.id
    )
    and not exists (
      select 1 from public.matchmaker_recommendations mr
      where mr.session_id = v_session_id and mr.recommender_id = auth.uid() and mr.candidate_id = p.id
    )
    and (
      v_owner.latitude is null or p.latitude is null
      or public.haversine_km(v_owner.latitude, v_owner.longitude, p.latitude, p.longitude) <= v_owner.max_distance_km
    )
  order by random()
  limit p_limit;
end;
$$;

grant execute on function public.matchmaker_candidates(text, int) to authenticated;

-- ============ RECORD A RECOMMENDATION ============
create or replace function public.record_matchmaker_recommendation(
  p_code text, p_candidate_id uuid, p_action text, p_recommender_name text default null
)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_session_id uuid;
  v_owner_id uuid;
  v_name text;
begin
  if p_action not in ('like', 'pass') then
    raise exception 'invalid matchmaker action: %', p_action;
  end if;

  select id, owner_id into v_session_id, v_owner_id
  from public.matchmaker_sessions where invite_code = upper(p_code);

  if v_session_id is null then
    raise exception 'invalid matchmaker code';
  end if;

  if v_owner_id = auth.uid() then
    raise exception 'cannot recommend for your own session';
  end if;

  select coalesce(nullif(trim(p_recommender_name), ''), (select first_name from public.profiles where id = auth.uid()), 'A friend')
    into v_name;

  insert into public.matchmaker_recommendations (session_id, recommender_id, recommender_name, candidate_id, action)
  values (v_session_id, auth.uid(), v_name, p_candidate_id, p_action)
  on conflict (session_id, recommender_id, candidate_id)
  do update set action = excluded.action, recommender_name = excluded.recommender_name;
end;
$$;

grant execute on function public.record_matchmaker_recommendation(text, uuid, text, text) to authenticated;

-- ============ SURFACING RECOMMENDATIONS TO THE OWNER ============
-- Pending "liked for you" recommendations Discover should badge and pin
-- to the top of the deck. A recommendation stops being "pending" the
-- moment the owner has swiped that candidate themselves either way.
create or replace function public.matchmaker_recommendations_for_me()
returns table(candidate_id uuid, recommender_name text, created_at timestamptz)
language sql stable security definer set search_path = public
as $$
  select mr.candidate_id, mr.recommender_name, mr.created_at
  from public.matchmaker_recommendations mr
  join public.matchmaker_sessions ms on ms.id = mr.session_id
  where ms.owner_id = auth.uid()
    and mr.action = 'like'
    and not exists (
      select 1 from public.swipes s where s.swiper_id = auth.uid() and s.swiped_id = mr.candidate_id
    )
  order by mr.created_at desc;
$$;

grant execute on function public.matchmaker_recommendations_for_me() to authenticated;
