import { ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { HowItWorks } from '@/components/howItWorks';
import { ScreenHeader } from '@/components/ui';
import { colors, fonts } from '@/lib/theme';

export default function HowToliWorks() {
  return (
    <SafeAreaView style={styles.screen}>
      <ScreenHeader title="How Toli works" />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.lead}>Find people buying the same thing, then go to sellers as a group, not alone.</Text>
        <HowItWorks />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1 },
  content: { gap: 20, padding: 20 },
  lead: { color: colors.text, fontFamily: fonts.bold, fontSize: 20, letterSpacing: -0.3, lineHeight: 27 },
});
