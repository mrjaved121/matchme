import { Pressable, Text, View } from "react-native";
import { router } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useQuery } from "@tanstack/react-query";
import { useTheme } from "../theme/useTheme";
import { useAuthStore } from "../store/authStore";
import { fetchUnreadNotificationCount } from "../lib/notifications";

// Same header on Discover, Messages, and Profile: brand mark on the left,
// notifications + discovery filters on the right -- matching Tinder's own
// header rather than the avatar/logo/chat layout tried first. No avatar
// here (Profile already owns that via its own tab) and no messages icon
// (Messages already has its own tab + badge) -- each destination gets
// exactly one badge, one entry point.
export function AppHeader() {
  const theme = useTheme();
  const myId = useAuthStore((s) => s.session!.user.id);

  const { data: unreadNotifications } = useQuery({
    queryKey: ["notifications-unread", myId],
    queryFn: () => fetchUnreadNotificationCount(myId),
    refetchInterval: 30_000,
  });

  return (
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
        <Ionicons name="flame" size={22} color={theme.color.primary} />
        <Text style={{ fontSize: 18, fontWeight: "800", color: theme.color.textPrimary }}>Spark</Text>
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", gap: 18 }}>
        <Pressable
          onPress={() => router.push("/(app)/notifications")}
          accessibilityRole="button"
          accessibilityLabel="Notifications"
          style={{ width: 26, height: 26, alignItems: "center", justifyContent: "center" }}
        >
          <Ionicons name="notifications-outline" size={24} color={theme.color.textPrimary} />
          {unreadNotifications ? (
            <View
              style={{
                position: "absolute",
                top: -2,
                right: -2,
                width: 9,
                height: 9,
                borderRadius: 5,
                backgroundColor: theme.color.error,
                borderWidth: 1.5,
                borderColor: theme.color.background,
              }}
            />
          ) : null}
        </Pressable>

        <Pressable
          onPress={() => router.push("/(app)/discovery-preferences")}
          accessibilityRole="button"
          accessibilityLabel="Discovery filters"
          style={{ width: 26, height: 26, alignItems: "center", justifyContent: "center" }}
        >
          <Ionicons name="options-outline" size={24} color={theme.color.textPrimary} />
        </Pressable>
      </View>
    </View>
  );
}
