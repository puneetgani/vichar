import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScreenHeader } from '@/components/ui';
import { colors, fonts } from '@/lib/theme';

const points = [
  ['Your number stays private', 'Other members only see your name, never your phone number.'],
  ['No money moves through Toli', 'Joining is free and is not a commitment. Leave any time.'],
  ['You close your own deal', 'Toli brings buyers together. Each buyer deals with the seller directly.'],
  ['Toli AI reads pool chats', 'It uses recent messages in a pool to answer questions and suggest next steps.'],
];

export default function Privacy() {
  return (
    <SafeAreaView style={styles.screen}>
      <ScreenHeader title="Privacy & terms" />
      <ScrollView contentContainerStyle={styles.content}>
        {points.map(([title, body]) => (
          <View key={title} style={styles.point}>
            <Text style={styles.title}>{title}</Text>
            <Text style={styles.body}>{body}</Text>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1 },
  content: { gap: 18, padding: 20 },
  point: { gap: 4 },
  title: { color: colors.text, fontFamily: fonts.bold, fontSize: 16 },
  body: { color: colors.text, fontFamily: fonts.regular, fontSize: 15, lineHeight: 22 },
});
