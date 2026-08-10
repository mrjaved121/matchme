import { useEffect, useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { ScreenContainer } from "../../../components/ScreenContainer";
import { ErrorState, LoadingState } from "../../../components/StateViews";
import { MatchConfirmationCard, type MatchPerson } from "../../../components/MatchConfirmationCard";
import { useTheme } from "../../../theme/useTheme";
import { supabase } from "../../../lib/supabase";
import { useAuthStore } from "../../../store/authStore";

// Still used when a match happens from the Liked-You list (there's no
// swipe deck to pop a popup over there). A match from Discover itself
// uses MatchConfirmationModal instead so it doesn't knock you out of the
// deck -- both share MatchConfirmationCard for the actual celebration UI.
export default function MatchConfirmation() {
  const theme = useTheme();
  const { matchId, mutual } = useLocalSearchParams<{ matchId: string; mutual?: string }>();
  const isMutual = mutual !== "0";
  const myId = useAuthStore((s) => s.session!.user.id);

  const [me, setMe] = useState<MatchPerson | null>(null);
  const [other, setOther] = useState<MatchPerson | null>(null);
  const [otherName, setOtherName] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setLoadError(false);

      const { data: match } = await supabase
        .from("matches")
        .select("user_a_id, user_b_id")
        .eq("id", matchId)
        .single();

      if (cancelled) return;
      if (!match) {
        setLoadError(true);
        setLoading(false);
        return;
      }

      const otherId = match.user_a_id === myId ? match.user_b_id : match.user_a_id;

      const [{ data: profiles }, { data: photos }] = await Promise.all([
        supabase.from("profiles").select("id, first_name, interest_tags").in("id", [myId, otherId]),
        supabase
          .from("profile_photos")
          .select("profile_id, storage_path")
          .in("profile_id", [myId, otherId])
          .eq("position", 0),
      ]);

      if (cancelled) return;

      const profileById = new Map((profiles ?? []).map((p) => [p.id, p]));
      const photoById = new Map((photos ?? []).map((p) => [p.profile_id, p.storage_path]));

      const myProfile = profileById.get(myId);
      const otherProfile = profileById.get(otherId);

      setMe({
        firstName: myProfile?.first_name ?? null,
        photoPath: photoById.get(myId) ?? null,
        interestTags: myProfile?.interest_tags ?? [],
      });
      setOther({
        firstName: otherProfile?.first_name ?? null,
        photoPath: photoById.get(otherId) ?? null,
        interestTags: otherProfile?.interest_tags ?? [],
      });
      setOtherName(otherProfile?.first_name ?? null);
      setLoading(false);
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [matchId, myId, retryKey]);

  if (loading) {
    return (
      <ScreenContainer>
        <LoadingState />
      </ScreenContainer>
    );
  }

  if (loadError) {
    return (
      <ScreenContainer>
        <ErrorState message="Couldn't load this match." onRetry={() => setRetryKey((k) => k + 1)} />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer padded={false}>
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: theme.spacing.lg }}>
        <MatchConfirmationCard
          me={me}
          other={other}
          otherName={otherName}
          isMutual={isMutual}
          onSendMessage={() => router.replace({ pathname: "/(app)/matches/[matchId]", params: { matchId } })}
          onKeepSwiping={() => router.replace("/(app)/discover")}
        />
      </View>
    </ScreenContainer>
  );
}
