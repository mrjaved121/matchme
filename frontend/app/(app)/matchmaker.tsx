import { useState } from "react";
import { Pressable, ScrollView, Share, Text, View } from "react-native";
import { Image } from "expo-image";
import { router } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import QRCode from "react-native-qrcode-svg";
import * as Clipboard from "expo-clipboard";
import { useQuery } from "@tanstack/react-query";
import { ScreenContainer } from "../../components/ScreenContainer";
import { Button } from "../../components/Button";
import { ErrorState, LoadingState } from "../../components/StateViews";
import { useTheme } from "../../theme/useTheme";
import { publicPhotoUrl } from "../../lib/photoUrl";
import { ensureMatchmakerCode, fetchMatchmakerRecommendationsForMe } from "../../lib/matchmaker";

// Matches the "Start a Matchmaker session?" prompt from the Tinder
// reference screens, then the invite share sheet + a running list of what
// friends have recommended -- reskinned onto Spark's own brand gradient
// instead of Tinder's pink/red, and placed as its own screen off Profile
// rather than a random mid-browse popup (there's no natural "browsing
// moment" to interrupt in this app's flow the way there is in Discover).
export default function Matchmaker() {
  const theme = useTheme();
  const [declined, setDeclined] = useState(false);
  const [copied, setCopied] = useState(false);

  const {
    data: code,
    isLoading: codeLoading,
    isError: codeError,
    refetch: refetchCode,
  } = useQuery({
    queryKey: ["matchmaker-code"],
    queryFn: ensureMatchmakerCode,
    enabled: false,
  });

  const { data: recommendations, isLoading: recsLoading } = useQuery({
    queryKey: ["matchmaker-recommendations-for-me"],
    queryFn: fetchMatchmakerRecommendationsForMe,
    enabled: !!code,
  });

  const link = code ? `spark://matchmaker/${code}` : null;

  async function copyLink() {
    if (!link) return;
    await Clipboard.setStringAsync(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function shareLink() {
    if (!link) return;
    try {
      await Share.share({ message: `Help me find a match on Spark — recommend someone for me: ${link}` });
    } catch {
      // User dismissed the native share sheet.
    }
  }

  if (declined) {
    router.back();
    return null;
  }

  return (
    <ScreenContainer>
      <ScrollView contentContainerStyle={{ paddingBottom: theme.spacing.xl }} showsVerticalScrollIndicator={false}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: theme.spacing.sm, marginTop: theme.spacing.sm, marginBottom: theme.spacing.md }}>
          <Pressable onPress={() => router.back()}>
            <Text style={{ color: theme.color.textPrimary, fontSize: 22 }}>‹</Text>
          </Pressable>
          <Text style={[theme.typography.title, { color: theme.color.textPrimary }]}>Matchmaker</Text>
        </View>

        {!code ? (
          <StartPrompt
            busy={codeLoading}
            error={codeError}
            onYes={() => refetchCode()}
            onNo={() => setDeclined(true)}
          />
        ) : (
          <>
            <View
              style={{
                alignItems: "center",
                backgroundColor: theme.color.surface,
                borderRadius: theme.radius.card,
                borderWidth: 1,
                borderColor: theme.color.border,
                padding: theme.spacing.lg,
              }}
            >
              <View style={{ backgroundColor: "#FFFFFF", padding: theme.spacing.md, borderRadius: theme.radius.card }}>
                <QRCode value={link!} size={160} />
              </View>
              <Text style={[theme.typography.caption, { color: theme.color.textSecondary, marginTop: theme.spacing.sm, textAlign: "center" }]}>
                Scan to become my Matchmaker
              </Text>
            </View>

            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                backgroundColor: theme.color.surface,
                borderRadius: theme.radius.card,
                borderWidth: 1,
                borderColor: theme.color.border,
                padding: theme.spacing.md,
                marginTop: theme.spacing.md,
              }}
            >
              <Text numberOfLines={1} style={[theme.typography.subtext, { color: theme.color.textSecondary, flex: 1 }]}>
                {link}
              </Text>
              <Button label={copied ? "Copied" : "Copy Link"} onPress={copyLink} style={{ paddingHorizontal: 16 }} />
            </View>

            <Button label="Share Invite" onPress={shareLink} style={{ marginTop: theme.spacing.md }} />

            <Text style={[theme.typography.caption, { color: theme.color.textSecondary, textAlign: "center", marginTop: theme.spacing.md }]}>
              Your friend needs the Spark app installed to open this link -- no account of their own required, they
              can continue as a guest.
            </Text>

            <View style={{ marginTop: theme.spacing.xl }}>
              <Text
                style={[
                  theme.typography.caption,
                  { color: theme.color.textSecondary, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: theme.spacing.sm },
                ]}
              >
                Recommended For You
              </Text>
              {recsLoading ? (
                <LoadingState />
              ) : recommendations && recommendations.length > 0 ? (
                <RecommendationsList candidateIds={recommendations.map((r) => r.candidateId)} recommendations={recommendations} />
              ) : (
                <Text style={[theme.typography.body, { color: theme.color.textSecondary }]}>
                  Nothing yet -- once a friend recommends someone, they'll show up here and in your Discover deck.
                </Text>
              )}
            </View>
          </>
        )}
      </ScrollView>
    </ScreenContainer>
  );
}

function StartPrompt({
  busy,
  error,
  onYes,
  onNo,
}: {
  busy: boolean;
  error: boolean;
  onYes: () => void;
  onNo: () => void;
}) {
  const theme = useTheme();
  return (
    <View
      style={{
        alignItems: "center",
        gap: theme.spacing.md,
        backgroundColor: theme.color.surface,
        borderRadius: theme.radius.card,
        padding: theme.spacing.xl,
        marginTop: theme.spacing.lg,
        ...theme.shadow.floating,
      }}
    >
      <Text style={{ fontSize: 40 }}>🎯</Text>
      <Text style={[theme.typography.title, { color: theme.color.textPrimary, textAlign: "center" }]}>
        Start a Matchmaker session?
      </Text>
      <Text style={[theme.typography.body, { color: theme.color.textSecondary, textAlign: "center" }]}>
        Invite a friend to recommend potential matches for you. They swipe, you decide.
      </Text>
      {error ? (
        <Text style={[theme.typography.caption, { color: theme.color.error, textAlign: "center" }]}>
          Couldn't start a session. Try again.
        </Text>
      ) : null}
      <View style={{ width: "100%", gap: theme.spacing.sm, marginTop: theme.spacing.sm }}>
        <Button label="Yes, invite friends" onPress={onYes} loading={busy} fullWidth />
        <Button label="No thanks" variant="ghost" onPress={onNo} fullWidth />
      </View>
    </View>
  );
}

function RecommendationsList({
  candidateIds,
  recommendations,
}: {
  candidateIds: string[];
  recommendations: { candidateId: string; recommenderName: string }[];
}) {
  const theme = useTheme();
  const { data: profiles, isLoading, isError } = useQuery({
    queryKey: ["matchmaker-recommendation-profiles", candidateIds],
    queryFn: async () => {
      const { supabase } = await import("../../lib/supabase");
      const [{ data: profileRows }, { data: photoRows }] = await Promise.all([
        supabase.from("profiles").select("id, first_name").in("id", candidateIds),
        supabase.from("profile_photos").select("profile_id, storage_path").in("profile_id", candidateIds).eq("position", 0),
      ]);
      const photoById = new Map((photoRows ?? []).map((p) => [p.profile_id, p.storage_path]));
      return (profileRows ?? []).map((p) => ({ id: p.id, firstName: p.first_name, photoPath: photoById.get(p.id) ?? null }));
    },
  });

  if (isLoading) return <LoadingState />;
  if (isError) return <ErrorState message="Couldn't load these." />;

  return (
    <View style={{ gap: theme.spacing.sm }}>
      {recommendations.map((rec) => {
        const profile = profiles?.find((p) => p.id === rec.candidateId);
        return (
          <View
            key={rec.candidateId}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: theme.spacing.md,
              backgroundColor: theme.color.surface,
              borderRadius: theme.radius.card,
              padding: theme.spacing.md,
              ...theme.shadow.card,
            }}
          >
            <View style={{ width: 48, height: 48, borderRadius: 24, overflow: "hidden", backgroundColor: theme.color.surfaceSecondary }}>
              {profile?.photoPath ? (
                <Image source={{ uri: publicPhotoUrl(profile.photoPath) }} style={{ width: "100%", height: "100%" }} cachePolicy="memory-disk" />
              ) : (
                <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
                  <Text style={{ fontSize: 18 }}>{profile?.firstName?.[0]?.toUpperCase() ?? "?"}</Text>
                </View>
              )}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[theme.typography.body, { color: theme.color.textPrimary, fontWeight: "700" }]}>
                {profile?.firstName ?? "Spark user"}
              </Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 }}>
                <Ionicons name="people" size={13} color={theme.color.primary} />
                <Text style={[theme.typography.caption, { color: theme.color.primary, fontWeight: "600" }]}>
                  {rec.recommenderName} recommended this profile
                </Text>
              </View>
            </View>
          </View>
        );
      })}
    </View>
  );
}
