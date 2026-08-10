import { useEffect, useRef } from "react";
import { Animated, Text, View } from "react-native";
import { Image } from "expo-image";
import * as Haptics from "expo-haptics";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Button } from "./Button";
import { useTheme } from "../theme/useTheme";
import { publicPhotoUrl } from "../lib/photoUrl";

export type MatchPerson = { firstName: string | null; photoPath: string | null; interestTags: string[] };

const ICEBREAKERS = [
  "If you could live anywhere for a month, where? 🌍",
  "What's your go-to order at your favorite restaurant?",
  "Coffee or tea person? Defend your answer.",
  "What's the best trip you've ever taken?",
  "Dogs, cats, or neither?",
];

export function pickIcebreaker() {
  return ICEBREAKERS[Math.floor(Math.random() * ICEBREAKERS.length)];
}

function Avatar({ person, size, borderColor }: { person: MatchPerson | null; size: number; borderColor: string }) {
  return person?.photoPath ? (
    <Image
      source={{ uri: publicPhotoUrl(person.photoPath) }}
      style={{ width: size, height: size, borderRadius: size / 2, borderWidth: 3, borderColor }}
      cachePolicy="memory-disk"
    />
  ) : (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        borderWidth: 3,
        borderColor,
        backgroundColor: "rgba(255,255,255,0.12)",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text style={{ fontSize: size * 0.4, fontWeight: "800", color: "#FFFFFF" }}>
        {person?.firstName?.[0]?.toUpperCase() ?? "?"}
      </Text>
    </View>
  );
}

// The "It's a Match!" celebration content -- shared by the full-screen
// route (still used when a match happens from the Liked-You list) and the
// Discover popup (a match from swiping shouldn't leave the deck). Owns its
// own mount-in animation so either host just renders it once its data is
// ready.
export function MatchConfirmationCard({
  me,
  other,
  otherName,
  isMutual,
  avatarSize = 104,
  dismissLabel = "Keep Swiping 🔥",
  onSendMessage,
  onKeepSwiping,
}: {
  me: MatchPerson | null;
  other: MatchPerson | null;
  otherName: string | null;
  isMutual: boolean;
  avatarSize?: number;
  /** "Keep Swiping" only makes sense coming from the Discover deck --
   * other hosts (e.g. viewing a profile directly) pass their own label. */
  dismissLabel?: string;
  onSendMessage: () => void;
  onKeepSwiping: () => void;
}) {
  const theme = useTheme();
  const leftSlide = useRef(new Animated.Value(-140)).current;
  const rightSlide = useRef(new Animated.Value(140)).current;
  const textOpacity = useRef(new Animated.Value(0)).current;
  const icebreaker = useRef(pickIcebreaker()).current;

  useEffect(() => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    Animated.parallel([
      Animated.spring(leftSlide, { toValue: 0, useNativeDriver: true, friction: 6 }),
      Animated.spring(rightSlide, { toValue: 0, useNativeDriver: true, friction: 6 }),
      Animated.timing(textOpacity, { toValue: 1, duration: 400, delay: 150, useNativeDriver: true }),
    ]).start();
    // Runs once, when this card first appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sharedTags = (me?.interestTags ?? []).filter((tag) => (other?.interestTags ?? []).includes(tag));

  return (
    <View style={{ alignItems: "center", gap: theme.spacing.md, width: "100%" }}>
      <Ionicons name="heart" size={40} color={theme.color.primary} />

      <View style={{ flexDirection: "row" }}>
        <Animated.View style={{ marginRight: -22, zIndex: 1, transform: [{ translateX: leftSlide }, { rotate: "-6deg" }] }}>
          <Avatar person={me} size={avatarSize} borderColor={theme.color.primary} />
        </Animated.View>
        <Animated.View style={{ transform: [{ translateX: rightSlide }, { rotate: "6deg" }] }}>
          <Avatar person={other} size={avatarSize} borderColor={theme.color.primary} />
        </Animated.View>
      </View>

      <Animated.Text
        style={[
          theme.typography.display,
          { color: theme.color.primaryGradient[1], textAlign: "center", fontSize: 34, fontWeight: "800", opacity: textOpacity },
        ]}
      >
        {isMutual ? "It's a Match!" : "You Can Chat Now!"}
      </Animated.Text>
      <Animated.Text style={{ color: theme.color.textSecondary, fontSize: 16, textAlign: "center", opacity: textOpacity }}>
        {isMutual
          ? `You and ${otherName ?? "your match"} liked each other`
          : `Say hi to ${otherName ?? "them"} — your conversation is open`}
      </Animated.Text>

      {sharedTags.length > 0 ? (
        <Animated.View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "center", opacity: textOpacity }}>
          {sharedTags.slice(0, 4).map((tag) => (
            <View
              key={tag}
              style={{
                backgroundColor: theme.color.primary + "22",
                borderRadius: theme.radius.pill,
                paddingHorizontal: 14,
                paddingVertical: 6,
              }}
            >
              <Text style={{ color: theme.color.primary, fontWeight: "700", fontSize: 13 }}>
                {tag.charAt(0).toUpperCase() + tag.slice(1)}
              </Text>
            </View>
          ))}
        </Animated.View>
      ) : null}

      <Animated.View
        style={{
          width: "100%",
          backgroundColor: theme.color.surface,
          borderRadius: theme.radius.card,
          padding: theme.spacing.md,
          marginTop: theme.spacing.sm,
          opacity: textOpacity,
        }}
      >
        <Text style={[theme.typography.caption, { color: theme.color.textSecondary, fontWeight: "700", letterSpacing: 0.5 }]}>
          TRY AN ICEBREAKER 🧊
        </Text>
        <Text style={[theme.typography.body, { color: theme.color.textPrimary, marginTop: 4 }]}>"{icebreaker}"</Text>
      </Animated.View>

      <Animated.View style={{ width: "100%", gap: theme.spacing.sm, marginTop: theme.spacing.md, opacity: textOpacity }}>
        <Button label="Send a Message 💬" variant="primary" onPress={onSendMessage} />
        <Button label={dismissLabel} variant="ghost" onPress={onKeepSwiping} />
      </Animated.View>
    </View>
  );
}
