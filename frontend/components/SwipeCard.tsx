import { forwardRef, useImperativeHandle, useRef, useState } from "react";
import { Animated, Dimensions, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { LinearGradient } from "expo-linear-gradient";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTheme } from "../theme/useTheme";
import { useAuthStore } from "../store/authStore";
import { addFavorite, isFavorited, removeFavorite } from "../lib/favorites";
import type { SwipeAction } from "../lib/discover";
import { interestIcon } from "../lib/interestIcon";

const { width: SCREEN_WIDTH } = Dimensions.get("window");
const SWIPE_THRESHOLD = SCREEN_WIDTH * 0.28;
const OFFSCREEN_DISTANCE = SCREEN_WIDTH * 1.4;

export type SwipeCardHandle = {
  swipe: (action: SwipeAction) => void;
};

export type SwipeCardProfile = {
  id: string;
  first_name: string | null;
  bio: string;
  age: number | null;
  distanceLabel: string | null;
  job_title: string | null;
  loveLanguage: string | null;
  interest_tags: string[];
  is_verified: boolean;
  isOnline: boolean;
  matchScore: number;
  photoUrls: string[];
  /** Set when a friend recommended this profile via Matchmaker -- shows a
   * badge and pins the card to the top of the deck (see discover.tsx). */
  recommendedBy?: string | null;
};

type Props = {
  profile: SwipeCardProfile;
  isTop: boolean;
  onSwiped: (action: SwipeAction) => void;
  onViewProfile?: () => void;
  /** Set by guest-preview hosts (see app/browse.tsx) in place of
   * onViewProfile and the built-in favorite toggle -- a guest has no
   * profiles row, so favoriting would hit a foreign-key violation and
   * viewing a full profile isn't part of the free preview. Anything
   * beyond the card itself routes here instead. */
  guestGate?: () => void;
};

export const SwipeCard = forwardRef<SwipeCardHandle, Props>(function SwipeCard(
  { profile, isTop, onSwiped, onViewProfile, guestGate },
  ref,
) {
  const theme = useTheme();
  const position = useRef(new Animated.ValueXY()).current;
  const [photoIndex, setPhotoIndex] = useState(0);
  const myId = useAuthStore((s) => s.session!.user.id);
  const queryClient = useQueryClient();
  const [favoriteBusy, setFavoriteBusy] = useState(false);
  const favoriteScale = useRef(new Animated.Value(1)).current;
  const infoScale = useRef(new Animated.Value(1)).current;

  // Only the top card can actually be interacted with, so only it needs to
  // know its favorited state -- the two cards stacked behind it don't fetch
  // or render this until they become top. Skipped entirely in guest
  // preview mode: there's no profiles row to look up a favorite against.
  const { data: favorited } = useQuery({
    queryKey: ["is-favorited", myId, profile.id],
    queryFn: () => isFavorited(myId, profile.id),
    enabled: isTop && !guestGate,
  });

  async function toggleFavorite() {
    if (favoriteBusy) return;
    setFavoriteBusy(true);
    try {
      if (favorited) {
        await removeFavorite(myId, profile.id);
      } else {
        await addFavorite(myId, profile.id);
      }
      await queryClient.invalidateQueries({ queryKey: ["is-favorited", myId, profile.id] });
      await queryClient.invalidateQueries({ queryKey: ["favorites", myId] });
    } finally {
      setFavoriteBusy(false);
    }
  }

  function flingOut(action: SwipeAction) {
    const target =
      action === "pass"
        ? { x: -OFFSCREEN_DISTANCE, y: 40 }
        : action === "superlike"
          ? { x: 0, y: -OFFSCREEN_DISTANCE }
          : { x: OFFSCREEN_DISTANCE, y: 40 };

    Animated.timing(position, {
      toValue: target,
      duration: 240,
      useNativeDriver: true,
    }).start(() => onSwiped(action));
  }

  useImperativeHandle(ref, () => ({
    swipe: (action) => flingOut(action),
  }));

  const pan = Gesture.Pan()
    .enabled(isTop)
    .onUpdate((e) => {
      position.setValue({ x: e.translationX, y: e.translationY });
    })
    .onEnd((e) => {
      if (e.translationX > SWIPE_THRESHOLD) {
        flingOut("like");
      } else if (e.translationX < -SWIPE_THRESHOLD) {
        flingOut("pass");
      } else if (e.translationY < -SWIPE_THRESHOLD) {
        flingOut("superlike");
      } else {
        Animated.spring(position, { toValue: { x: 0, y: 0 }, useNativeDriver: true, friction: 6 }).start();
      }
    });

  // The favorite and info buttons are plain Views sitting inside the
  // card's own GestureDetector, so without this the card's Tap would win
  // the gesture arena and swallow every tap on them (they'd open the
  // profile / cycle photos instead of doing their own thing). Each button
  // gets its own Tap gesture on its own nested GestureDetector, and the
  // card's tap below waits for both of those to fail before it claims the
  // touch -- so a tap that lands on a button always goes to the button.
  function pressAnim(value: Animated.Value, toValue: number) {
    Animated.spring(value, { toValue, useNativeDriver: true, speed: 50, bounciness: 0 }).start();
  }

  const favoriteTap = Gesture.Tap()
    .enabled(isTop && !favoriteBusy)
    .onBegin(() => pressAnim(favoriteScale, 0.82))
    .onFinalize(() => pressAnim(favoriteScale, 1))
    .onEnd(() => (guestGate ? guestGate() : toggleFavorite()));

  const infoTap = Gesture.Tap()
    .enabled(isTop)
    .onBegin(() => pressAnim(infoScale, 0.82))
    .onFinalize(() => pressAnim(infoScale, 1))
    .onEnd(() => (guestGate ? guestGate() : onViewProfile?.()));

  // A single-photo card has nothing to cycle to, so the tap would
  // otherwise do nothing at all -- open the full profile instead, same as
  // tapping the dedicated info button does for multi-photo cards.
  const tap = Gesture.Tap()
    .enabled(isTop)
    .requireExternalGestureToFail(favoriteTap, infoTap)
    .onEnd((e) => {
      if (profile.photoUrls.length > 1) {
        setPhotoIndex((prev) => {
          const goingBack = e.x < SCREEN_WIDTH / 2;
          const next = goingBack ? prev - 1 : prev + 1;
          return Math.max(0, Math.min(profile.photoUrls.length - 1, next));
        });
      } else if (guestGate) {
        guestGate();
      } else {
        onViewProfile?.();
      }
    });

  const composed = Gesture.Race(pan, tap);

  const rotate = position.x.interpolate({
    inputRange: [-SCREEN_WIDTH / 2, 0, SCREEN_WIDTH / 2],
    outputRange: ["-12deg", "0deg", "12deg"],
  });
  const likeOpacity = position.x.interpolate({ inputRange: [20, SWIPE_THRESHOLD], outputRange: [0, 1], extrapolate: "clamp" });
  const passOpacity = position.x.interpolate({ inputRange: [-SWIPE_THRESHOLD, -20], outputRange: [1, 0], extrapolate: "clamp" });
  const superlikeOpacity = position.y.interpolate({ inputRange: [-SWIPE_THRESHOLD, -20], outputRange: [1, 0], extrapolate: "clamp" });

  // Absolutely-positioned siblings need their own numeric insets — a
  // parent's `padding` has no effect on an absolutely-positioned child in
  // React Native/Yoga, so the margin and the bottom clearance for the
  // Discover action-button row both live here instead.
  const cardPosition = {
    position: "absolute" as const,
    left: theme.spacing.md,
    right: theme.spacing.md,
    top: isTop ? theme.spacing.md : theme.spacing.md + 10,
    bottom: 130,
  };

  const cardStyle = isTop
    ? {
        transform: [{ translateX: position.x }, { translateY: position.y }, { rotate }],
      }
    : { transform: [{ scale: 0.96 }] };

  const currentPhoto = profile.photoUrls[photoIndex];

  // Split into a shadow-casting outer box and a rounded-and-clipped inner
  // box: `overflow: "hidden"` (needed to clip the photo to the rounded
  // corners) also clips the shadow on Android if it's on the same View as
  // `elevation`, which is why the card was rendering flat instead of
  // floating like the design.
  const content = (
    <Animated.View
      style={[
        styles.cardShadow,
        { borderRadius: 24, backgroundColor: theme.color.surface, ...theme.shadow.floating },
        cardPosition,
        cardStyle,
      ]}
    >
    <View style={[styles.card, { backgroundColor: theme.color.surface }]}>
      {currentPhoto ? (
        <Image source={{ uri: currentPhoto }} style={styles.photo} cachePolicy="memory-disk" transition={150} />
      ) : (
        <View style={[styles.photo, { alignItems: "center", justifyContent: "center", backgroundColor: theme.color.border }]}>
          <Text style={{ fontSize: 64, color: theme.color.textSecondary }}>
            {profile.first_name?.[0]?.toUpperCase() ?? "?"}
          </Text>
        </View>
      )}

      {profile.photoUrls.length > 1 ? (
        <View style={styles.photoProgressRow}>
          {profile.photoUrls.map((_, i) => (
            <View
              key={i}
              style={[
                styles.photoProgressSegment,
                { backgroundColor: i === photoIndex ? "#FFFFFF" : "rgba(255,255,255,0.35)" },
              ]}
            />
          ))}
        </View>
      ) : null}

      {profile.recommendedBy ? (
        <View style={styles.matchmakerBadge}>
          <Ionicons name="people" size={13} color="#FFFFFF" />
          <Text style={styles.matchmakerBadgeText} numberOfLines={1}>
            {profile.recommendedBy} recommended this profile for you
          </Text>
        </View>
      ) : null}

      {isTop ? (
        <GestureDetector gesture={favoriteTap}>
          <Animated.View style={[styles.favoriteButton, { opacity: favoriteBusy ? 0.5 : 1, transform: [{ scale: favoriteScale }] }]}>
            <Ionicons name={favorited ? "bookmark" : "bookmark-outline"} size={18} color="#FFFFFF" />
          </Animated.View>
        </GestureDetector>
      ) : null}

      {isTop ? (
        <>
          <Animated.View style={[styles.stamp, styles.likeStamp, { opacity: likeOpacity }]}>
            <Text style={[styles.stampText, { color: theme.swipe.like, borderColor: theme.swipe.like }]}>LIKE</Text>
          </Animated.View>
          <Animated.View style={[styles.stamp, styles.passStamp, { opacity: passOpacity }]}>
            <Text style={[styles.stampText, { color: theme.swipe.pass, borderColor: theme.swipe.pass }]}>NOPE</Text>
          </Animated.View>
          <Animated.View style={[styles.stamp, styles.superlikeStamp, { opacity: superlikeOpacity }]}>
            <Text style={[styles.stampText, { color: theme.swipe.superlike, borderColor: theme.swipe.superlike }]}>SUPER LIKE</Text>
          </Animated.View>
        </>
      ) : null}

      <LinearGradient colors={["transparent", "rgba(0,0,0,0.75)"]} style={styles.gradientOverlay} pointerEvents="none" />

      <View style={styles.infoOverlay}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text style={styles.name}>
            {profile.first_name ?? "Spark user"}{profile.age ? `, ${profile.age}` : ""}
          </Text>
          {profile.is_verified ? (
            <Ionicons name="checkmark-circle" size={22} color={theme.swipe.superlike} />
          ) : null}
        </View>
        {profile.job_title || profile.distanceLabel ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14, marginTop: 2 }}>
            {profile.job_title ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                <Ionicons name="briefcase-outline" size={16} color="rgba(255,255,255,0.9)" />
                <Text style={styles.subline}>{profile.job_title}</Text>
              </View>
            ) : null}
            {profile.distanceLabel ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                <Ionicons name="location-outline" size={16} color="rgba(255,255,255,0.9)" />
                <Text style={styles.subline}>{profile.distanceLabel}</Text>
              </View>
            ) : null}
          </View>
        ) : null}
        <View style={{ flexDirection: "row", alignItems: "flex-end", marginTop: 12 }}>
          <View style={{ flex: 1, flexDirection: "row", flexWrap: "wrap", gap: 6, maxHeight: 38, overflow: "hidden" }}>
            {profile.interest_tags.slice(0, 3).map((tag) => {
              const icon = interestIcon(tag);
              return (
                <View key={tag} style={styles.cardTag}>
                  {icon ? <Ionicons name={icon} size={14} color="#FFFFFF" /> : null}
                  <Text style={styles.cardTagText}>{tag.charAt(0).toUpperCase() + tag.slice(1)}</Text>
                </View>
              );
            })}
          </View>
          {onViewProfile || guestGate ? (
            <GestureDetector gesture={infoTap}>
              <Animated.View style={[styles.infoButton, { transform: [{ scale: infoScale }] }]}>
                <Ionicons name="information-outline" size={18} color="#FFFFFF" />
              </Animated.View>
            </GestureDetector>
          ) : null}
        </View>
      </View>
    </View>
    </Animated.View>
  );

  if (!isTop) {
    return content;
  }

  return <GestureDetector gesture={composed}>{content}</GestureDetector>;
});

const styles = StyleSheet.create({
  cardShadow: {},
  card: {
    flex: 1,
    borderRadius: 24,
    overflow: "hidden",
  },
  photo: {
    width: "100%",
    height: "100%",
  },
  photoProgressRow: {
    position: "absolute",
    top: 10,
    left: 10,
    right: 10,
    flexDirection: "row",
    gap: 4,
  },
  photoProgressSegment: {
    flex: 1,
    height: 3,
    borderRadius: 2,
  },
  gradientOverlay: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: "60%",
  },
  infoOverlay: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    padding: 20,
    paddingTop: 60,
  },
  name: {
    fontSize: 26,
    fontWeight: "800",
    color: "#FFFFFF",
  },
  cardTag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(255,255,255,0.2)",
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
  },
  cardTagText: {
    color: "#FFFFFF",
    fontWeight: "700",
    fontSize: 13,
  },
  infoButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.2)",
    marginLeft: 8,
  },
  favoriteButton: {
    position: "absolute",
    top: 18,
    right: 12,
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.4)",
    zIndex: 15,
  },
  matchmakerBadge: {
    position: "absolute",
    top: 18,
    left: 12,
    right: 58,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#1DB954",
    borderRadius: 999,
    paddingVertical: 6,
    paddingHorizontal: 12,
    zIndex: 15,
  },
  matchmakerBadgeText: {
    color: "#FFFFFF",
    fontWeight: "700",
    fontSize: 11,
    flexShrink: 1,
  },
  subline: {
    fontSize: 14,
    color: "rgba(255,255,255,0.85)",
  },
  stamp: {
    position: "absolute",
    top: 48,
    zIndex: 10,
  },
  likeStamp: { left: 24, transform: [{ rotate: "-18deg" }] },
  passStamp: { right: 24, transform: [{ rotate: "18deg" }] },
  superlikeStamp: { alignSelf: "center", top: 24 },
  stampText: {
    fontSize: 30,
    fontWeight: "800",
    borderWidth: 3,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
    letterSpacing: 1,
  },
});
