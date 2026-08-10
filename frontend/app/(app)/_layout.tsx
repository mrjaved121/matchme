import { useEffect } from "react";
import { Redirect, Tabs } from "expo-router";
import { ColorValue } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useQuery } from "@tanstack/react-query";
import { useAuthStore } from "../../store/authStore";
import { useTheme } from "../../theme/useTheme";
import { registerPushToken } from "../../lib/registerPushToken";
import { fetchMatches } from "../../lib/queries";

function TabIcon({
  name,
  focused,
  color,
}: {
  name: keyof typeof Ionicons.glyphMap;
  focused: boolean;
  color: ColorValue;
}) {
  return <Ionicons name={name} size={22} style={{ opacity: focused ? 1 : 0.6 }} color={color as string} />;
}

export default function AppLayout() {
  const session = useAuthStore((s) => s.session);
  const profile = useAuthStore((s) => s.profile);
  const theme = useTheme();

  // Anonymous Matchmaker-guest sessions (see app/matchmaker/[code].tsx)
  // must never unlock the real tabbed app.
  if (!session || session.user.is_anonymous) {
    return <Redirect href="/sign-in" />;
  }

  if (!profile?.onboarding_completed) {
    return <Redirect href="/onboarding" />;
  }

  return <AppTabs userId={session.user.id} theme={theme} />;
}

function AppTabs({ userId, theme }: { userId: string; theme: ReturnType<typeof useTheme> }) {
  useEffect(() => {
    registerPushToken(userId).catch(() => {});
  }, [userId]);

  // Shares the "matches" query cache with the Matches screen, so reading a
  // chat there clears this badge without a dedicated endpoint.
  const { data: matches } = useQuery({
    queryKey: ["matches", userId],
    queryFn: () => fetchMatches(userId),
    refetchInterval: 30_000,
  });
  const unreadCount = matches?.filter((m) => m.unread).length ?? 0;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.color.primary,
        tabBarInactiveTintColor: theme.color.textSecondary,
        tabBarStyle: {
          backgroundColor: theme.color.surface,
          borderTopColor: theme.color.border,
        },
      }}
    >
      <Tabs.Screen
        name="discover"
        options={{
          title: "Discover",
          tabBarIcon: (p) => <TabIcon name={p.focused ? "compass" : "compass-outline"} {...p} />,
        }}
      />
      <Tabs.Screen
        name="matches/index"
        options={{
          title: "Messages",
          tabBarIcon: (p) => <TabIcon name={p.focused ? "chatbubble" : "chatbubble-outline"} {...p} />,
          tabBarBadge: unreadCount > 0 ? unreadCount : undefined,
          tabBarBadgeStyle: { backgroundColor: theme.color.primary },
        }}
      />
      <Tabs.Screen
        name="profile/index"
        options={{ title: "Profile", tabBarIcon: (p) => <TabIcon name="person-outline" {...p} /> }}
      />

      {/* Reachable via router.push, hidden from the tab bar */}
      <Tabs.Screen name="match-confirmation/[matchId]" options={{ href: null }} />
      <Tabs.Screen name="matches/[matchId]" options={{ href: null }} />
      <Tabs.Screen name="profile/edit" options={{ href: null }} />
      <Tabs.Screen name="profile/preview" options={{ href: null }} />
      <Tabs.Screen name="profile/share" options={{ href: null }} />
      <Tabs.Screen name="profile/[userId]" options={{ href: null }} />
      <Tabs.Screen name="settings/index" options={{ href: null }} />
      <Tabs.Screen name="settings/notifications" options={{ href: null }} />
      <Tabs.Screen name="settings/privacy" options={{ href: null }} />
      <Tabs.Screen name="settings/verification" options={{ href: null }} />
      <Tabs.Screen name="settings/blocked" options={{ href: null }} />
      <Tabs.Screen name="settings/safety" options={{ href: null }} />
      <Tabs.Screen name="settings/subscription" options={{ href: null }} />
      <Tabs.Screen name="settings/help" options={{ href: null }} />
      <Tabs.Screen name="report/[targetUserId]" options={{ href: null }} />
      <Tabs.Screen name="gold" options={{ href: null }} />
      <Tabs.Screen name="gold-success" options={{ href: null }} />
      <Tabs.Screen name="boost-active" options={{ href: null }} />
      <Tabs.Screen name="passport" options={{ href: null }} />
      <Tabs.Screen name="boost" options={{ href: null }} />
      <Tabs.Screen name="liked-you" options={{ href: null }} />
      <Tabs.Screen name="discovery-preferences" options={{ href: null }} />
      <Tabs.Screen name="out-of-likes" options={{ href: null }} />
      <Tabs.Screen name="invite-friends" options={{ href: null }} />
      <Tabs.Screen name="matchmaker" options={{ href: null }} />
      <Tabs.Screen name="favorites" options={{ href: null }} />
      <Tabs.Screen name="notifications" options={{ href: null }} />
      <Tabs.Screen name="my-likes" options={{ href: null }} />
    </Tabs>
  );
}
