import { QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { type ErrorBoundaryProps, Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui';
import { CityProvider } from '@/lib/city';
import { queryClient } from '@/lib/queryClient';
import { SessionProvider } from '@/lib/session';
import { colors, fonts } from '@/lib/theme';
import { useColdStartLink } from '@/lib/useColdStartLink';

export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  return (
    <View style={styles.crash}>
      <Text accessibilityRole="header" style={styles.crashTitle}>
        Something went wrong
      </Text>
      <Text style={styles.crashText}>Toli hit a problem showing this screen.</Text>
      <Button label="Try again" onPress={retry} />
    </View>
  );
}

export default function RootLayout() {
  useColdStartLink();
  const [fontsLoaded, fontError] = useFonts({
    'Metropolis-Regular': require('../../assets/fonts/Metropolis-Regular.otf'),
    'Metropolis-Medium': require('../../assets/fonts/Metropolis-Medium.otf'),
    'Metropolis-SemiBold': require('../../assets/fonts/Metropolis-SemiBold.otf'),
    'Metropolis-Bold': require('../../assets/fonts/Metropolis-Bold.otf'),
    'Metropolis-ExtraBold': require('../../assets/fonts/Metropolis-ExtraBold.otf'),
    'Metropolis-BlackItalic': require('../../assets/fonts/Metropolis-BlackItalic.otf'),
  });

  // A failed font load falls back to the system font rather than a blank app.
  if (!fontsLoaded && !fontError) return null;

  // The navigator stays mounted while the session loads so a link that opened the
  // app keeps its route. Screens wait on `loading` before redirecting.
  return (
    <QueryClientProvider client={queryClient}>
      <SessionProvider>
        <CityProvider>
        <StatusBar style="dark" />
        <Stack screenOptions={{ contentStyle: { backgroundColor: colors.background }, headerShown: false }}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="sign-in" />
          <Stack.Screen name="create" options={{ presentation: 'modal' }} />
          <Stack.Screen name="cities" options={{ presentation: 'modal' }} />
          <Stack.Screen name="pools/[id]/live" options={{ gestureEnabled: false }} />
        </Stack>
        </CityProvider>
      </SessionProvider>
    </QueryClientProvider>
  );
}

const styles = StyleSheet.create({
  crash: { backgroundColor: colors.background, flex: 1, gap: 12, justifyContent: 'center', padding: 24 },
  crashTitle: { color: colors.text, fontFamily: fonts.heavy, fontSize: 24 },
  crashText: { color: colors.muted, fontFamily: fonts.regular, fontSize: 15, lineHeight: 22, marginBottom: 8 },
});
