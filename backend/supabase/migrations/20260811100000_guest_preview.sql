-- Guest browsing: a first-time visitor can look through a small, capped
-- set of profiles from Welcome without creating an account at all (via
-- Supabase anonymous auth, same mechanism Matchmaker's guest flow uses).
-- There's no profile to personalize against, so this is an unfiltered
-- random sample rather than the real preference-matched discover feed --
-- and nothing here writes to swipes/favorites, since an anonymous
-- identity has no profiles row for those tables' foreign keys to
-- reference. Liking, messaging, and viewing a full profile all prompt a
-- real signup client-side instead of calling this at all.
create or replace function public.preview_candidates(p_limit int default 10)
returns setof public.profiles
language sql stable security definer set search_path = public
as $$
  select *
  from public.profiles
  where status = 'active'
    and onboarding_completed = true
    and birthdate is not null
  order by random()
  limit p_limit;
$$;

grant execute on function public.preview_candidates(int) to authenticated;
