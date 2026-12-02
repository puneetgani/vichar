import * as Linking from 'expo-linking';
import { router, usePathname } from 'expo-router';
import { useEffect } from 'react';

let handled = false;

// On iOS, Expo Router reads the launch URL from getLinkingURL(), which is null when a
// link cold-starts Expo Go, so the app opens at `/` and +native-intent never runs.
// getInitialURL() still has the link. Where the router got it right, the pathname
// isn't `/` and this does nothing.
export function useColdStartLink() {
  const pathname = usePathname();

  useEffect(() => {
    if (handled) return;
    handled = true;
    if (pathname !== '/') return;

    Linking.getInitialURL().then((url) => {
      const path = url ? Linking.parse(url).path : null;
      // Push, not replace, so Back still leads to the home screen.
      if (path) router.push(`/${path}` as never);
    });
  }, [pathname]);
}
