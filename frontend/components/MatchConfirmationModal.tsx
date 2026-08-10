import { useEffect, useState } from "react";
import { Modal, Pressable, View } from "react-native";
import { router } from "expo-router";
import { ActivityIndicator } from "react-native";
import { supabase } from "../lib/supabase";
import { useAuthStore } from "../store/authStore";
import { useTheme } from "../theme/useTheme";
import { MatchConfirmationCard, type MatchPerson } from "./MatchConfirmationCard";

// The Discover-triggered "It's a Match!" moment as a dismissible popup
// instead of a route push -- swiping shouldn't knock you out of the deck.
// Liked-you-triggered matches still use the full-screen route
// (app/(app)/match-confirmation/[matchId].tsx), which shares this same
// MatchConfirmationCard so the two only differ in how they're presented.
export function MatchConfirmationModal({
  visible,
  matchId,
  mutual,
  dismissLabel,
  onClose,
}: {
  visible: boolean;
  matchId: string | null;
  mutual: boolean;
  dismissLabel?: string;
  onClose: () => void;
}) {
  const theme = useTheme();
  const myId = useAuthStore((s) => s.session!.user.id);

  const [me, setMe] = useState<MatchPerson | null>(null);
  const [other, setOther] = useState<MatchPerson | null>(null);
  const [otherName, setOtherName] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!visible || !matchId) return;
    let cancelled = false;
    setLoading(true);

    async function load() {
      const { data: match } = await supabase
        .from("matches")
        .select("user_a_id, user_b_id")
        .eq("id", matchId)
        .single();

      if (cancelled || !match) return;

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

      setMe({ firstName: myProfile?.first_name ?? null, photoPath: photoById.get(myId) ?? null, interestTags: myProfile?.interest_tags ?? [] });
      setOther({ firstName: otherProfile?.first_name ?? null, photoPath: photoById.get(otherId) ?? null, interestTags: otherProfile?.interest_tags ?? [] });
      setOtherName(otherProfile?.first_name ?? null);
      setLoading(false);
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [visible, matchId, myId]);

  function sendMessage() {
    if (!matchId) return;
    onClose();
    router.push({ pathname: "/(app)/matches/[matchId]", params: { matchId } });
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <Pressable
        onPress={onClose}
        style={{ flex: 1, backgroundColor: "rgba(10,6,10,0.7)", alignItems: "center", justifyContent: "center", padding: theme.spacing.lg }}
      >
        {/* Swallows taps so they don't bubble to the backdrop Pressable above. */}
        <Pressable onPress={() => {}} style={{ width: "100%", maxWidth: 380 }}>
          <View
            style={{
              width: "100%",
              backgroundColor: theme.color.background,
              borderRadius: theme.radius.card,
              padding: theme.spacing.lg,
              ...theme.shadow.floating,
            }}
          >
            {loading ? (
              <ActivityIndicator color={theme.color.primary} style={{ paddingVertical: theme.spacing.xl }} />
            ) : (
              <MatchConfirmationCard
                me={me}
                other={other}
                otherName={otherName}
                isMutual={mutual}
                avatarSize={88}
                dismissLabel={dismissLabel}
                onSendMessage={sendMessage}
                onKeepSwiping={onClose}
              />
            )}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
