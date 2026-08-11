import { useEffect, useRef, useState } from "react";
import { Modal, Pressable, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { ScreenContainer } from "../components/ScreenContainer";
import { Button } from "../components/Button";
import { ErrorState, LoadingState } from "../components/StateViews";
import { SwipeCard, type SwipeCardHandle, type SwipeCardProfile } from "../components/SwipeCard";
import { useTheme } from "../theme/useTheme";
import { supabase } from "../lib/supabase";
import { useAuthStore } from "../store/authStore";
import { publicPhotoUrl } from "../lib/photoUrl";
import { calculateAge, fetchPreviewCandidates, formatDistance, isRecentlyOnline, type SwipeAction } from "../lib/discover";

const PREVIEW_CAP = 10;

type Stage = "confirm" | "loading" | "ready" | "load-error";

// The "check the app before you commit" path off Welcome -- distinct from
// Matchmaker's guest flow (that one recommends matches FOR an existing
// user; this one lets a brand-new visitor look around for themselves).
// Reuses the same Supabase anonymous auth mechanism. The deck itself
// (photo, name, age, bio, interests) is free to browse; anything past
// that -- liking, messaging, a full profile, favoriting -- routes to
// signup instead, via SwipeCard's guestGate prop.
export default function Browse() {
  const theme = useTheme();
  const session = useAuthStore((s) => s.session);

  // A real account landing here skips straight to "loading" so the
  // redirect effect below fires immediately with no flash of the confirm
  // screen. An already-anonymous session (e.g. coming back to this
  // screen) also skips it -- no need to re-confirm what's already true.
  // Everyone else sees an explicit "Continue as Guest" tap before
  // anything happens, instead of a network call firing silently the
  // moment this screen appears.
  const [stage, setStage] = useState<Stage>(session ? "loading" : "confirm");
  const [deck, setDeck] = useState<SwipeCardProfile[]>([]);
  const [seenCount, setSeenCount] = useState(0);
  const [gateVisible, setGateVisible] = useState(false);
  const topCardRef = useRef<SwipeCardHandle>(null);

  useEffect(() => {
    if (session && !session.user.is_anonymous) {
      router.replace("/(app)/discover");
    }
  }, [session]);

  useEffect(() => {
    if (stage !== "loading") return;
    let cancelled = false;

    async function load() {
      try {
        if (!session) {
          const { error } = await supabase.auth.signInAnonymously();
          if (error) throw error;
        }

        const candidates = await fetchPreviewCandidates(PREVIEW_CAP);
        if (cancelled) return;

        const ids = candidates.map((c) => c.id);
        const { data: photos } =
          ids.length > 0
            ? await supabase.from("profile_photos").select("profile_id, storage_path").in("profile_id", ids).order("position", { ascending: true })
            : { data: [] };

        const photosByProfile = new Map<string, string[]>();
        for (const p of photos ?? []) {
          const list = photosByProfile.get(p.profile_id) ?? [];
          list.push(publicPhotoUrl(p.storage_path));
          photosByProfile.set(p.profile_id, list);
        }

        if (cancelled) return;
        setDeck(
          candidates.map((c) => ({
            id: c.id,
            first_name: c.first_name,
            bio: c.bio,
            age: c.show_age && c.birthdate ? calculateAge(c.birthdate) : null,
            distanceLabel: c.show_distance ? formatDistance({ latitude: null, longitude: null }, c) : null,
            job_title: c.job_title,
            loveLanguage: c.love_language,
            interest_tags: c.interest_tags ?? [],
            is_verified: c.is_verified,
            isOnline: isRecentlyOnline(c.last_active_at),
            matchScore: 0,
            photoUrls: photosByProfile.get(c.id) ?? [],
          })),
        );
        setStage("ready");
      } catch (e) {
        if (!cancelled) {
          console.error("browse: failed to start guest session", e);
          setStage("load-error");
        }
      }
    }

    load();
    return () => {
      cancelled = true;
    };
    // Deliberately keyed on `stage` alone, not `session` -- re-checking
    // session on every change would re-trigger this right after
    // signInAnonymously's own update fires.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage]);

  function startBrowsing() {
    setStage("loading");
  }

  function goSignUp() {
    router.push({ pathname: "/sign-in", params: { mode: "signup" } });
  }

  function handleSwiped(profileId: string, action: SwipeAction) {
    setDeck((prev) => prev.filter((p) => p.id !== profileId));
    setSeenCount((c) => c + 1);
    if (action !== "pass") {
      setGateVisible(true);
    }
  }

  if (stage === "confirm") {
    return (
      <ScreenContainer>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: theme.spacing.md }}>
          <Ionicons name="eye-outline" size={40} color={theme.color.primary} />
          <Text style={[theme.typography.title, { color: theme.color.textPrimary, textAlign: "center" }]}>
            Ready to look around?
          </Text>
          <Text style={[theme.typography.body, { color: theme.color.textSecondary, textAlign: "center" }]}>
            Browse up to {PREVIEW_CAP} profiles free, no account needed. You can create one anytime to like, message,
            or see more.
          </Text>
          <Button label="Continue as Guest" onPress={startBrowsing} fullWidth style={{ marginTop: theme.spacing.sm }} />
        </View>
      </ScreenContainer>
    );
  }

  if (stage === "loading") {
    return (
      <ScreenContainer>
        <LoadingState label="Finding people nearby…" />
      </ScreenContainer>
    );
  }

  if (stage === "load-error") {
    return (
      <ScreenContainer>
        <ErrorState onRetry={() => setStage("loading")} />
      </ScreenContainer>
    );
  }

  const visible = deck.slice(0, 3);
  const deckDone = deck.length === 0;

  return (
    <ScreenContainer padded={false}>
      <View style={{ flex: 1 }}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: theme.spacing.screen,
            paddingTop: theme.spacing.sm,
            paddingBottom: theme.spacing.sm,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Ionicons name="flame" size={20} color={theme.color.primary} />
            <Text style={{ fontSize: 16, fontWeight: "800", color: theme.color.textPrimary }}>Just Browsing</Text>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Text style={[theme.typography.caption, { color: theme.color.textSecondary }]}>
              {Math.min(seenCount, PREVIEW_CAP)}/{PREVIEW_CAP}
            </Text>
            <Pressable onPress={goSignUp} style={{ backgroundColor: theme.color.primary, borderRadius: theme.radius.pill, paddingHorizontal: 14, paddingVertical: 7 }}>
              <Text style={{ color: "#FFFFFF", fontWeight: "700", fontSize: 13 }}>Sign Up</Text>
            </Pressable>
          </View>
        </View>

        <View style={{ flex: 1 }}>
          {deckDone ? (
            <DeckDone onSignUp={goSignUp} />
          ) : (
            [...visible].reverse().map((p, i) => {
              const isTop = i === visible.length - 1;
              return (
                <SwipeCard
                  key={p.id}
                  ref={isTop ? topCardRef : undefined}
                  profile={p}
                  isTop={isTop}
                  onSwiped={(action) => handleSwiped(p.id, action)}
                  guestGate={() => setGateVisible(true)}
                />
              );
            })
          )}
        </View>

        {!deckDone ? (
          <View
            style={{
              position: "absolute",
              bottom: theme.spacing.lg,
              left: 0,
              right: 0,
              paddingHorizontal: theme.spacing.xxl,
              flexDirection: "row",
              justifyContent: "space-around",
              alignItems: "center",
              zIndex: 20,
            }}
          >
            <Pressable
              onPress={() => topCardRef.current?.swipe("pass")}
              style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: theme.color.surface, alignItems: "center", justifyContent: "center", ...theme.shadow.card }}
            >
              <Ionicons name="close" size={30} color={theme.swipe.pass} />
            </Pressable>
            <Pressable
              onPress={() => setGateVisible(true)}
              style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: theme.swipe.like, alignItems: "center", justifyContent: "center", ...theme.shadow.card }}
            >
              <Ionicons name="heart" size={30} color="#FFFFFF" />
            </Pressable>
          </View>
        ) : null}

        <GateModal visible={gateVisible} onClose={() => setGateVisible(false)} onSignUp={goSignUp} />
      </View>
    </ScreenContainer>
  );
}

function DeckDone({ onSignUp }: { onSignUp: () => void }) {
  const theme = useTheme();
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: theme.spacing.md, paddingHorizontal: theme.spacing.xl }}>
      <Text style={{ fontSize: 40 }}>👀</Text>
      <Text style={[theme.typography.title, { color: theme.color.textPrimary, textAlign: "center" }]}>
        That's {PREVIEW_CAP} profiles!
      </Text>
      <Text style={[theme.typography.body, { color: theme.color.textSecondary, textAlign: "center" }]}>
        Create your free account to keep browsing, like people back, and start matching for real.
      </Text>
      <Button label="Create Account" onPress={onSignUp} style={{ marginTop: theme.spacing.sm }} fullWidth />
    </View>
  );
}

function GateModal({ visible, onClose, onSignUp }: { visible: boolean; onClose: () => void; onSignUp: () => void }) {
  const theme = useTheme();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: "rgba(10,6,10,0.7)", alignItems: "center", justifyContent: "center", padding: theme.spacing.lg }}>
        <Pressable onPress={() => {}} style={{ width: "100%", maxWidth: 380 }}>
          <View style={{ width: "100%", backgroundColor: theme.color.background, borderRadius: theme.radius.card, padding: theme.spacing.lg, alignItems: "center", gap: theme.spacing.sm, ...theme.shadow.floating }}>
            <Text style={{ fontSize: 36 }}>💬</Text>
            <Text style={[theme.typography.title, { color: theme.color.textPrimary, textAlign: "center" }]}>
              Ready to connect?
            </Text>
            <Text style={[theme.typography.body, { color: theme.color.textSecondary, textAlign: "center" }]}>
              Create your free account to like, message, and see full profiles.
            </Text>
            <View style={{ width: "100%", gap: theme.spacing.sm, marginTop: theme.spacing.sm }}>
              <Button label="Create Account" onPress={onSignUp} fullWidth />
              <Button label="Keep Browsing" variant="ghost" onPress={onClose} fullWidth />
            </View>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
