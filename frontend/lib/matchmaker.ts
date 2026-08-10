import { supabase } from "./supabase";

/** Creates the caller's Matchmaker invite code if they don't have one yet,
 * otherwise returns their existing one -- same "ensure" shape as
 * ensureReferralCode. */
export async function ensureMatchmakerCode(): Promise<string> {
  const { data, error } = await supabase.rpc("ensure_matchmaker_session");
  if (error) throw error;
  return data as string;
}

export type MatchmakerSessionInfo = {
  ownerId: string;
  ownerFirstName: string | null;
  ownerPhotoPath: string | null;
};

/** Resolves an invite code before the friend has signed in at all (the
 * "X invited you to be their Matchmaker" landing copy needs this). Returns
 * null for an unknown/mistyped code. */
export async function fetchMatchmakerSessionInfo(code: string): Promise<MatchmakerSessionInfo | null> {
  const { data, error } = await supabase.rpc("matchmaker_session_info", { p_code: code }).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const row = data as { owner_id: string; owner_first_name: string | null; owner_photo_path: string | null };
  return { ownerId: row.owner_id, ownerFirstName: row.owner_first_name, ownerPhotoPath: row.owner_photo_path };
}

export type MatchmakerCandidate = {
  id: string;
  first_name: string | null;
  bio: string;
  birthdate: string | null;
  city: string | null;
  job_title: string | null;
  interest_tags: string[];
  is_verified: boolean;
};

/** Candidates scored against the session owner's own preferences, not the
 * calling (guest) recommender's -- there's nothing on an anonymous guest
 * to score against anyway. */
export async function fetchMatchmakerCandidates(code: string, limit = 10): Promise<MatchmakerCandidate[]> {
  const { data, error } = await supabase.rpc("matchmaker_candidates", { p_code: code, p_limit: limit });
  if (error) throw error;
  return data ?? [];
}

/** Never touches the session owner's own swipe history directly -- a
 * "like" just queues the candidate to show up as a badged, pinned pick in
 * the owner's own Discover deck (see fetchMatchmakerRecommendationsForMe),
 * where the owner still swipes on it themselves. A "pass" only keeps this
 * candidate from reappearing for this recommender. */
export async function recordMatchmakerRecommendation(
  code: string,
  candidateId: string,
  action: "like" | "pass",
  recommenderName?: string,
): Promise<void> {
  const { error } = await supabase.rpc("record_matchmaker_recommendation", {
    p_code: code,
    p_candidate_id: candidateId,
    p_action: action,
    p_recommender_name: recommenderName ?? null,
  });
  if (error) throw error;
}

export type MatchmakerRecommendationForOwner = {
  candidateId: string;
  recommenderName: string;
  createdAt: string;
};

/** Pending "a friend liked this for you" picks, for Discover to badge and
 * pin to the top of the deck. */
export async function fetchMatchmakerRecommendationsForMe(): Promise<MatchmakerRecommendationForOwner[]> {
  const { data, error } = await supabase.rpc("matchmaker_recommendations_for_me");
  if (error) throw error;
  return (data ?? []).map((r: { candidate_id: string; recommender_name: string; created_at: string }) => ({
    candidateId: r.candidate_id,
    recommenderName: r.recommender_name,
    createdAt: r.created_at,
  }));
}
