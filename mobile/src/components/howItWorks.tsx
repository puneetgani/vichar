import { StyleSheet, Text, View } from 'react-native';

import { colors, fonts } from '@/lib/theme';

export function HowItWorks({ target, poster }: { target?: number; poster?: string }) {
  const steps = [
    ['Join = “I’m interested.”', ' No money, no commitment yet.'],
    ['Chat with the group', ' and ask @ai for help with models, prices and questions.'],
    [
      target ? `At ${target} buyers,` : 'When the group fills,',
      ` ${poster ?? 'the person who started it'} gets an AI-drafted message to send to sellers. Each buyer closes their own deal.`,
    ],
  ];
  return (
    <View style={styles.steps}>
      {steps.map(([lead, rest], index) => (
        <View key={lead} style={styles.step}>
          <View style={styles.number}>
            <Text style={styles.numberText}>{index + 1}</Text>
          </View>
          <Text style={styles.text}>
            <Text style={styles.lead}>{lead}</Text>
            {rest}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  steps: { gap: 14 },
  step: { flexDirection: 'row', gap: 12 },
  number: {
    alignItems: 'center',
    backgroundColor: colors.primarySoft,
    borderRadius: 13,
    height: 26,
    justifyContent: 'center',
    width: 26,
  },
  numberText: { color: colors.primary, fontFamily: fonts.bold, fontSize: 13 },
  text: { color: colors.text, flex: 1, fontFamily: fonts.regular, fontSize: 15, lineHeight: 22 },
  lead: { fontFamily: fonts.bold },
});
