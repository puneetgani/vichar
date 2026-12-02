import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui';
import { colors, fonts } from '@/lib/theme';

export function NotFoundView() {
  return (
    <View style={styles.screen}>
      <Text accessibilityRole="header" style={styles.title}>
        This page doesn’t exist
      </Text>
      <Text style={styles.text}>The link may be wrong, or the pool may have been deleted.</Text>
      <Button label="Go to Explore" onPress={() => router.replace('/')} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1, gap: 12, justifyContent: 'center', padding: 24 },
  title: { color: colors.text, fontFamily: fonts.heavy, fontSize: 24 },
  text: { color: colors.muted, fontFamily: fonts.regular, fontSize: 15, lineHeight: 22, marginBottom: 8 },
});
