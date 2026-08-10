import { useEffect, useState } from "react";
import { Alert, Pressable, Text, View } from "react-native";
import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { ScreenContainer } from "../../components/ScreenContainer";
import { Button } from "../../components/Button";
import { TextField } from "../../components/TextField";
import { Avatar } from "../../components/Avatar";
import { ErrorState, LoadingState } from "../../components/StateViews";
import { useTheme } from "../../theme/useTheme";
import { supabase } from "../../lib/supabase";
import { calculateAge } from "../../lib/discover";
import { publicPhotoUrl } from "../../lib/photoUrl";
import {
  fetchMatchmakerCandidates,
  fetchMatchmakerSessionInfo,
  recordMatchmakerRecommendation,
  type MatchmakerCandidate,
  type MatchmakerSessionInfo,
} from "../../lib/matchmaker";

type Stage = "loading" | "invalid" | "load-error" | "landing" | "recommending" | "done";

// No auth required to land here: this is the "friend taps a Matchmaker
// invite link" entry point (spark://matchmaker/CODE). They either sign in
// anonymously and recommend as a guest, or bail to a real sign-in -- either
// way they never see the real tabbed app itself (see the is_anonymous
// guards in app/index.tsx and app/(app)/_layout.tsx).
export default function MatchmakerGuest() {
  const theme = useTheme();
  const { code } = useLocalSearchParams<{ code: string }>();

  const [stage, setStage] = useState<Stage>("loading");
  const [sessionInfo, setSessionInfo] = useState<MatchmakerSessionInfo | null>(null);
  const [guestName, setGuestName] = useState("");
  const [signingIn, setSigningIn] = useState(false);
  const [retryKey, setRetryKey] = useState(0);

  const [candidates, setCandidates] = useState<MatchmakerCandidate[]>([]);
  const [photoByCandidate, setPhotoByCandidate] = useState<Map<string, string>>(new Map());
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!code) return;
      setStage("loading");
      try {
        const info = await fetchMatchmakerSessionInfo(code);
        if (cancelled) return;
        if (!info) {
          setStage("invalid");
          return;
        }
        setSessionInfo(info);
        setStage("landing");
      } catch {
        if (!cancelled) setStage("load-error");
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [code, retryKey]);

  async function loadCandidates() {
    const list = await fetchMatchmakerCandidates(code, 10);
    const ids = list.map((c) => c.id);
    const { data: photos } =
      ids.length > 0
        ? await supabase.from("profile_photos").select("profile_id, storage_path").in("profile_id", ids).order("position", { ascending: true })
        : { data: [] };

    const map = new Map<string, string>();
    for (const p of photos ?? []) {
      if (!map.has(p.profile_id)) map.set(p.profile_id, publicPhotoUrl(p.storage_path));
    }

    setCandidates(list);
    setPhotoByCandidate(map);
    setIndex(0);
    setStage(list.length === 0 ? "done" : "recommending");
  }

  async function continueAsGuest() {
    if (!guestName.trim() || signingIn) return;
    setSigningIn(true);
    try {
      const { error } = await supabase.auth.signInAnonymously();
      if (error) throw error;
      await loadCandidates();
    } catch {
      Alert.alert("Couldn't continue", "Please check your connection and try again.");
    } finally {
      setSigningIn(false);
    }
  }

  async function act(action: "like" | "pass") {
    if (busy || index >= candidates.length) return;
    setBusy(true);
    const candidate = candidates[index];
    try {
      await recordMatchmakerRecommendation(code, candidate.id, action, guestName);
    } catch {
      // Best-effort -- still advance so a transient error doesn't strand the guest.
    } finally {
      setBusy(false);
      const next = index + 1;
      if (next >= candidates.length) setStage("done");
      else setIndex(next);
    }
  }

  if (stage === "loading") {
    return (
      <ScreenContainer>
        <LoadingState label="Loading invite…" />
      </ScreenContainer>
    );
  }

  if (stage === "invalid") {
    return (
      <ScreenContainer>
        <ErrorState message="This Matchmaker invite link isn't valid." />
      </ScreenContainer>
    );
  }

  if (stage === "load-error") {
    return (
      <ScreenContainer>
        <ErrorState onRetry={() => setRetryKey((k) => k + 1)} />
      </ScreenContainer>
    );
  }

  if (stage === "landing") {
    return (
      <ScreenContainer>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: theme.spacing.md }}>
          <Avatar uri={sessionInfo?.ownerPhotoPath ? publicPhotoUrl(sessionInfo.ownerPhotoPath) : null} name={sessionInfo?.ownerFirstName} size={96} />
          <Text style={[theme.typography.display, { color: theme.color.textPrimary, textAlign: "center", fontSize: 26 }]}>
            {sessionInfo?.ownerFirstName ?? "A friend"} invited you to be their Matchmaker
          </Text>
          <Text style={[theme.typography.body, { color: theme.color.textSecondary, textAlign: "center" }]}>
            Help find great matches for {sessionInfo?.ownerFirstName ?? "them"} by swiping through a few profiles.
            You don't need a Spark account.
          </Text>

          <View style={{ width: "100%", marginTop: theme.spacing.md }}>
            <TextField
              label="Your name"
              placeholder="So they know who to thank"
              value={guestName}
              onChangeText={setGuestName}
              autoCapitalize="words"
            />
          </View>

          <View style={{ width: "100%", gap: theme.spacing.sm, marginTop: theme.spacing.sm }}>
            <Button label="Continue as Guest" onPress={continueAsGuest} loading={signingIn} disabled={!guestName.trim()} fullWidth />
            <Pressable onPress={() => router.push("/sign-in")} style={{ alignItems: "center", paddingVertical: theme.spacing.sm }}>
              <Text style={[theme.typography.subtext, { color: theme.color.primary, fontWeight: "700" }]}>
                Already have a Spark account? Log in instead
              </Text>
            </Pressable>
          </View>
        </View>
      </ScreenContainer>
    );
  }

  if (stage === "done") {
    return (
      <ScreenContainer>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: theme.spacing.md }}>
          <Text style={{ fontSize: 40 }}>💕</Text>
          <Text style={[theme.typography.title, { color: theme.color.textPrimary, textAlign: "center" }]}>
            That's everyone for now!
          </Text>
          <Text style={[theme.typography.body, { color: theme.color.textSecondary, textAlign: "center" }]}>
            Thanks for helping {sessionInfo?.ownerFirstName ?? "your friend"} find a great match. You can close this
            page now.
          </Text>
        </View>
      </ScreenContainer>
    );
  }

  const candidate = candidates[index];
  const age = candidate?.birthdate ? calculateAge(candidate.birthdate) : null;
  const photoUri = candidate ? photoByCandidate.get(candidate.id) : null;

  return (
    <ScreenContainer padded={false}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: theme.spacing.screen, paddingTop: theme.spacing.sm }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Ionicons name="flame" size={20} color={theme.color.primary} />
          <Text style={{ fontSize: 16, fontWeight: "800", color: theme.color.textPrimary }}>Matchmaker</Text>
        </View>
        <Text style={[theme.typography.caption, { color: theme.color.textSecondary }]}>
          {candidates.length - index} left
        </Text>
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: theme.spacing.screen, marginTop: theme.spacing.sm }}>
        <Avatar uri={sessionInfo?.ownerPhotoPath ? publicPhotoUrl(sessionInfo.ownerPhotoPath) : null} name={sessionInfo?.ownerFirstName} size={28} />
        <Text style={[theme.typography.subtext, { color: theme.color.textSecondary }]}>
          Recommending for <Text style={{ fontWeight: "700", color: theme.color.textPrimary }}>{sessionInfo?.ownerFirstName ?? "your friend"}</Text>
        </Text>
      </View>

      <View style={{ flex: 1, paddingHorizontal: theme.spacing.screen, paddingTop: theme.spacing.md, paddingBottom: theme.spacing.md }}>
        <View style={{ flex: 1, borderRadius: 24, overflow: "hidden", backgroundColor: theme.color.surfaceSecondary, ...theme.shadow.floating }}>
          {photoUri ? (
            <Image source={{ uri: photoUri }} style={{ width: "100%", height: "100%" }} cachePolicy="memory-disk" />
          ) : (
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ fontSize: 64, color: theme.color.textSecondary }}>{candidate?.first_name?.[0]?.toUpperCase() ?? "?"}</Text>
            </View>
          )}

          <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, padding: 20, backgroundColor: "rgba(0,0,0,0.45)" }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Text style={{ fontSize: 24, fontWeight: "800", color: "#FFFFFF" }}>
                {candidate?.first_name ?? "Spark user"}
                {age ? `, ${age}` : ""}
              </Text>
              {candidate?.is_verified ? <Ionicons name="checkmark-circle" size={20} color={theme.swipe.superlike} /> : null}
            </View>
            {candidate?.job_title || candidate?.city ? (
              <Text style={{ color: "rgba(255,255,255,0.9)", marginTop: 2 }}>
                {[candidate?.job_title, candidate?.city].filter(Boolean).join(" · ")}
              </Text>
            ) : null}
            {candidate?.bio ? (
              <Text numberOfLines={2} style={{ color: "rgba(255,255,255,0.85)", marginTop: 6 }}>
                {candidate.bio}
              </Text>
            ) : null}
          </View>
        </View>
      </View>

      <View style={{ flexDirection: "row", justifyContent: "center", gap: theme.spacing.xl, paddingBottom: theme.spacing.lg }}>
        <Pressable
          onPress={() => act("pass")}
          disabled={busy}
          style={{
            width: 64,
            height: 64,
            borderRadius: 32,
            backgroundColor: theme.color.surface,
            alignItems: "center",
            justifyContent: "center",
            opacity: busy ? 0.5 : 1,
            ...theme.shadow.card,
          }}
        >
          <Ionicons name="close" size={30} color={theme.swipe.pass} />
        </Pressable>
        <Pressable
          onPress={() => act("like")}
          disabled={busy}
          style={{
            width: 64,
            height: 64,
            borderRadius: 32,
            backgroundColor: theme.swipe.like,
            alignItems: "center",
            justifyContent: "center",
            opacity: busy ? 0.5 : 1,
            ...theme.shadow.card,
          }}
        >
          <Ionicons name="heart" size={30} color="#FFFFFF" />
        </Pressable>
      </View>
    </ScreenContainer>
  );
}
