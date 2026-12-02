import * as Clipboard from 'expo-clipboard';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, CityField, ErrorText, Field, ScreenHeader } from '@/components/ui';
import { api, ApiError, type Category, type CoachAdvice } from '@/lib/api';
import { useCity } from '@/lib/city';
import { parseId } from '@/lib/params';
import { keyboardBehavior } from '@/lib/platform';
import { usePool } from '@/lib/queries';
import { useSession } from '@/lib/session';
import { categories, categoryLabels, colors, fonts } from '@/lib/theme';

function text(value: string | string[] | undefined) {
  return (Array.isArray(value) ? value[0] : value) ?? '';
}

export default function Coach() {
  const params = useLocalSearchParams();
  const poolId = parseId(params.poolId);
  const { loading, token } = useSession();
  const { city: chosenCity } = useCity();
  const pool = usePool(poolId).data;
  const [typedItem, setItem] = useState<string | null>(text(params.item) || null);
  const [typedCity, setCity] = useState<string | null>(null);
  const [chosenCategory, setCategory] = useState<Category>('car');
  const [seller, setSeller] = useState(text(params.seller));
  const [offer, setOffer] = useState(text(params.amount).replace(/\D/g, ''));
  const [advice, setAdvice] = useState<CoachAdvice | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const item = typedItem ?? pool?.title ?? '';
  const city = typedCity ?? pool?.city ?? chosenCity ?? '';

  if (loading) return null;
  if (!token) return <Redirect href="/sign-in" />;

  const category = pool?.category ?? chosenCategory;

  async function ask() {
    setBusy(true);
    setError(null);
    try {
      setAdvice(
        await api.getCoaching({
          pool_id: poolId || null,
          category,
          item: item.trim(),
          city: city.trim(),
          seller_name: seller.trim() || null,
          offer_rupees: Number(offer) || null,
        }),
      );
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Could not get advice right now.');
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    if (!advice) return;
    await Clipboard.setStringAsync(advice.script);
    setCopied(true);
  }

  return (
    <SafeAreaView style={styles.screen}>
      <ScreenHeader title="Negotiation coach" />
      <KeyboardAvoidingView behavior={keyboardBehavior} style={styles.screen}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {advice ? (
            <>
              <Text style={styles.lead}>{advice.summary}</Text>
              <View style={styles.group}>
                <Text style={styles.heading}>What to do next</Text>
                {advice.next_steps.map((step, index) => (
                  <Text key={step} style={styles.body}>
                    {index + 1}. {step}
                  </Text>
                ))}
              </View>
              {advice.mention.length > 0 && (
                <View style={styles.group}>
                  <Text style={styles.heading}>Prices you can mention</Text>
                  {advice.mention.map((point) => (
                    <Text key={point} style={styles.body}>
                      • {point}
                    </Text>
                  ))}
                </View>
              )}
              <View style={styles.script}>
                <Text style={styles.heading}>What you could say</Text>
                <Text selectable style={styles.body}>
                  {advice.script}
                </Text>
                <Button compact label={copied ? 'Copied' : 'Copy'} onPress={copy} variant="secondary" />
              </View>
              <Text style={styles.note}>Advice from Toli AI. The decision is yours, and no deal is promised.</Text>
              <Button label="Start again" onPress={() => setAdvice(null)} variant="secondary" />
            </>
          ) : (
            <>
              <Text style={styles.note}>Toli AI uses prices buyers have shared, and any seller report from your pool.</Text>
              <Field label="What are you buying?" maxLength={120} onChangeText={setItem} value={item} />
              {!poolId && (
                <ScrollView contentContainerStyle={styles.chips} horizontal showsHorizontalScrollIndicator={false}>
                  {categories.map((option) => (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ selected: category === option }}
                      key={option}
                      onPress={() => setCategory(option)}
                      style={[styles.chip, category === option && styles.chipOn]}>
                      <Text style={[styles.chipLabel, category === option && styles.chipLabelOn]}>
                        {categoryLabels[option]}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
              )}
              <CityField label="City" maxLength={80} onChangeText={setCity} value={city} />
              <Field label="Seller (optional)" maxLength={120} onChangeText={setSeller} value={seller} />
              <Field
                keyboardType="number-pad"
                label="Their current offer in rupees (optional)"
                maxLength={12}
                onChangeText={(next) => setOffer(next.replace(/\D/g, ''))}
                value={offer}
              />
              <Button busy={busy} disabled={item.trim().length < 2 || !city.trim()} label="Get advice" onPress={ask} />
            </>
          )}
          <ErrorText message={error} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1 },
  content: { gap: 16, padding: 18 },
  lead: { color: colors.text, fontFamily: fonts.bold, fontSize: 20, lineHeight: 27 },
  chips: { gap: 8 },
  chip: { backgroundColor: colors.canvas, borderRadius: 18, justifyContent: 'center', minHeight: 38, paddingHorizontal: 14 },
  chipOn: { backgroundColor: colors.ink },
  chipLabel: { color: colors.text, fontFamily: fonts.medium, fontSize: 14 },
  chipLabelOn: { color: '#FFFFFF' },
  group: { gap: 6 },
  heading: { color: colors.text, fontFamily: fonts.bold, fontSize: 16 },
  body: { color: colors.text, fontFamily: fonts.regular, fontSize: 15, lineHeight: 22 },
  script: { backgroundColor: colors.canvas, borderRadius: 14, gap: 8, padding: 14 },
  note: { color: colors.muted, fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 19 },
});
