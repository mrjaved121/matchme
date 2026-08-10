import { Redirect } from "expo-router";
import { useAuthStore } from "../store/authStore";

export default function RootIndex() {
  const session = useAuthStore((s) => s.session);
  const profile = useAuthStore((s) => s.profile);

  // An anonymous Matchmaker-guest session (see app/matchmaker/[code].tsx)
  // is a real session, but it isn't a Spark account -- it must never land
  // on onboarding or the main tabs.
  if (!session || session.user.is_anonymous) {
    return <Redirect href="/welcome" />;
  }

  if (!profile?.onboarding_completed) {
    return <Redirect href="/onboarding" />;
  }

  return <Redirect href="/(app)/discover" />;
}
