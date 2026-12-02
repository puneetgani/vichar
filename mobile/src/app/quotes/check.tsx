import { Redirect, router } from 'expo-router';
import { Camera, FileText, Image as ImageIcon, type LucideIcon } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, ErrorText, Pill, ScreenHeader } from '@/components/ui';
import { api, type QuoteCheck } from '@/lib/api';
import { formatRupees } from '@/lib/format';
import { type PickedFile, pickDocuments, pickImages, takePhoto } from '@/lib/media';
import { useSession } from '@/lib/session';
import { colors, fonts } from '@/lib/theme';

const FLAGS = {
  fine: { label: 'Looks normal', tone: 'success' },
  ask: { label: 'Ask about this', tone: 'primary' },
  high: { label: 'Check this', tone: 'primary' },
} as const;

function Source({ icon: Icon, label, onPress }: { icon: LucideIcon; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.source}>
      <Icon color={colors.text} size={22} strokeWidth={1.8} />
      <Text style={styles.sourceLabel}>{label}</Text>
    </Pressable>
  );
}

export default function CheckQuote() {
  const { loading, token } = useSession();
  const [result, setResult] = useState<QuoteCheck | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (loading) return null;
  if (!token) return <Redirect href="/sign-in" />;

  async function check(pick: () => Promise<PickedFile | null>) {
    setError(null);
    try {
      const file = await pick();
      if (!file) return;
      setBusy(true);
      setResult(await api.checkQuote(file.uri, null));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not read that file. Try another one.');
    } finally {
      setBusy(false);
    }
  }

  const fromPhotos = () => check(async () => (await pickImages(1))[0] ?? null);
  const fromFiles = () => check(async () => (await pickDocuments())[0] ?? null);

  const params = result
    ? {
        item: result.item ?? '',
        seller: result.seller_name ?? '',
        amount: result.total_rupees ? String(result.total_rupees) : '',
      }
    : {};

  return (
    <SafeAreaView style={styles.screen}>
      <ScreenHeader title="Check a quote" />
      <ScrollView contentContainerStyle={styles.content}>
        {busy ? (
          <View style={styles.busy}>
            <ActivityIndicator color={colors.primary} size="large" />
            <Text style={styles.body}>Toli AI is reading your quote. This can take a minute.</Text>
          </View>
        ) : !result ? (
          <>
            <Text style={styles.lead}>See what each charge means, and what to ask before you pay.</Text>
            <View style={styles.sources}>
              <Source icon={Camera} label="Take a photo" onPress={() => check(takePhoto)} />
              <Source icon={ImageIcon} label="Choose a photo" onPress={fromPhotos} />
              <Source icon={FileText} label="Choose a PDF" onPress={fromFiles} />
            </View>
            <Text style={styles.note}>
              Your quote goes to Toli AI to be read, and Toli doesn’t keep it. Cover personal details such as your
              address first if you can.
            </Text>
          </>
        ) : (
          <>
            {result.total_rupees !== null && <Text style={styles.total}>{formatRupees(result.total_rupees)}</Text>}
            {!!result.item && <Text style={styles.item}>{result.item}</Text>}
            <Text style={styles.body}>{result.summary}</Text>
            {!!result.unexplained_rupees && (
              <View style={styles.mismatch}>
                <Text style={styles.mismatchTitle}>The numbers don’t add up</Text>
                <Text style={styles.body}>
                  The total is {formatRupees(Math.abs(result.unexplained_rupees))}{' '}
                  {result.unexplained_rupees > 0 ? 'more' : 'less'} than the listed charges. Ask the seller to explain
                  the difference. Toli AI may also have misread a number, so check the original.
                </Text>
              </View>
            )}

            {result.charges.map((charge, index) => (
              <View key={`${charge.label}-${index}`} style={styles.charge}>
                <View style={styles.chargeTop}>
                  <Text style={styles.chargeLabel}>{charge.label}</Text>
                  {charge.amount_rupees !== null && (
                    <Text style={styles.chargeAmount}>{formatRupees(charge.amount_rupees)}</Text>
                  )}
                </View>
                <Text style={styles.body}>{charge.explanation}</Text>
                {charge.flag !== 'fine' && (
                  <>
                    <Pill label={FLAGS[charge.flag].label} tone={FLAGS[charge.flag].tone} />
                    {!!charge.reason && <Text style={styles.reason}>{charge.reason}</Text>}
                  </>
                )}
              </View>
            ))}

            {result.questions.length > 0 && (
              <View style={styles.questions}>
                <Text style={styles.heading}>Ask the seller</Text>
                {result.questions.map((question) => (
                  <Text key={question} style={styles.body}>
                    • {question}
                  </Text>
                ))}
              </View>
            )}

            <Text style={styles.note}>
              Toli AI can misread a document. Check against the original, and confirm anything important with the
              seller.
            </Text>
            {result.readable && (
              <>
                <Button
                  label="Get negotiation advice"
                  onPress={() => router.push({ pathname: '/coach', params })}
                />
                <Button
                  label="Share this price anonymously"
                  onPress={() => router.push({ pathname: '/quotes/add', params })}
                  variant="secondary"
                />
              </>
            )}
            <Button label="Check another quote" onPress={() => setResult(null)} variant="secondary" />
          </>
        )}
        <ErrorText message={error} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1 },
  content: { gap: 14, padding: 18 },
  lead: { color: colors.text, fontFamily: fonts.bold, fontSize: 21, lineHeight: 28 },
  sources: { gap: 10 },
  source: {
    alignItems: 'center',
    backgroundColor: colors.canvas,
    borderRadius: 14,
    flexDirection: 'row',
    gap: 12,
    minHeight: 60,
    paddingHorizontal: 16,
  },
  sourceLabel: { color: colors.text, fontFamily: fonts.semibold, fontSize: 16 },
  note: { color: colors.muted, fontFamily: fonts.regular, fontSize: 13, lineHeight: 18 },
  busy: { alignItems: 'center', gap: 16, paddingVertical: 80 },
  body: { color: colors.text, fontFamily: fonts.regular, fontSize: 15, lineHeight: 22 },
  total: { color: colors.text, fontFamily: fonts.heavy, fontSize: 32, letterSpacing: -0.6 },
  item: { color: colors.muted, fontFamily: fonts.medium, fontSize: 15 },
  mismatch: { backgroundColor: colors.primarySoft, borderRadius: 14, gap: 4, padding: 14 },
  mismatchTitle: { color: colors.primary, fontFamily: fonts.bold, fontSize: 15.5 },
  charge: { borderTopColor: colors.border, borderTopWidth: 1, gap: 6, paddingTop: 12 },
  chargeTop: { flexDirection: 'row', gap: 10, justifyContent: 'space-between' },
  chargeLabel: { color: colors.text, flex: 1, fontFamily: fonts.bold, fontSize: 15.5 },
  chargeAmount: { color: colors.text, fontFamily: fonts.semibold, fontSize: 15 },
  reason: { color: colors.text, fontFamily: fonts.medium, fontSize: 14, lineHeight: 20 },
  questions: { backgroundColor: colors.canvas, borderRadius: 14, gap: 6, padding: 14 },
  heading: { color: colors.text, fontFamily: fonts.bold, fontSize: 16 },
});
