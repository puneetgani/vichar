import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, CityField, ErrorText, Field, ScreenHeader } from '@/components/ui';
import { api, ApiError, type Category } from '@/lib/api';
import { useCity } from '@/lib/city';
import { parseId } from '@/lib/params';
import { keyboardBehavior } from '@/lib/platform';
import { queryClient } from '@/lib/queryClient';
import { useSession } from '@/lib/session';
import { categories, categoryLabels, colors, fonts } from '@/lib/theme';

function text(value: string | string[] | undefined) {
  return (Array.isArray(value) ? value[0] : value) ?? '';
}

export default function AddPrice() {
  const params = useLocalSearchParams();
  const { loading, token } = useSession();
  const { city: chosenCity } = useCity();
  const [item, setItem] = useState(text(params.item));
  const [city, setCity] = useState(chosenCity ?? '');
  const [seller, setSeller] = useState(text(params.seller));
  const [amount, setAmount] = useState(text(params.amount).replace(/\D/g, ''));
  const [category, setCategory] = useState<Category>('car');
  const [kind, setKind] = useState<'quote' | 'final'>('quote');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (loading) return null;
  if (!token) return <Redirect href="/sign-in" />;

  const value = Number(amount);
  const valid = item.trim().length >= 2 && city.trim().length > 0 && value > 0;

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await api.shareQuote({
        pool_id: parseId(params.poolId) || null,
        category,
        item: item.trim(),
        city: city.trim(),
        seller_name: seller.trim() || null,
        amount_rupees: value,
        kind,
      });
      await queryClient.invalidateQueries({ queryKey: ['quotes'] });
      router.back();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Could not share this price.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.screen}>
      <ScreenHeader title="Add a price" />
      <KeyboardAvoidingView behavior={keyboardBehavior} style={styles.screen}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.note}>Buyers see the price, never your name or number.</Text>
          <Field label="What is it for?" maxLength={120} onChangeText={setItem} placeholder="e.g. Honda Activa 6G" value={item} />
          <View style={styles.group}>
            <Text style={styles.label}>Category</Text>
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
          </View>
          <Field
            keyboardType="number-pad"
            label="Price in rupees"
            maxLength={12}
            onChangeText={(next) => setAmount(next.replace(/\D/g, ''))}
            placeholder="e.g. 92000"
            value={amount}
          />
          <View style={styles.group}>
            <Text style={styles.label}>Is this a quote, or what you paid?</Text>
            <View style={styles.kinds}>
              {(['quote', 'final'] as const).map((option) => (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: kind === option }}
                  key={option}
                  onPress={() => setKind(option)}
                  style={[styles.kind, kind === option && styles.chipOn]}>
                  <Text style={[styles.chipLabel, kind === option && styles.chipLabelOn]}>
                    {option === 'quote' ? 'A quote' : 'What I paid'}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
          <CityField label="City" maxLength={80} onChangeText={setCity} placeholder="e.g. Hubli" value={city} />
          <Field label="Seller (optional)" maxLength={120} onChangeText={setSeller} value={seller} />
          <ErrorText message={error} />
        </ScrollView>
        <View style={styles.footer}>
          <Button busy={busy} disabled={!valid} label="Share price" onPress={save} />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1 },
  content: { gap: 18, padding: 16 },
  note: { color: colors.muted, fontFamily: fonts.regular, fontSize: 14, lineHeight: 20 },
  group: { gap: 8 },
  label: { color: colors.text, fontFamily: fonts.semibold, fontSize: 14 },
  chips: { gap: 8 },
  chip: { backgroundColor: colors.canvas, borderRadius: 18, justifyContent: 'center', minHeight: 38, paddingHorizontal: 14 },
  chipOn: { backgroundColor: colors.ink },
  chipLabel: { color: colors.text, fontFamily: fonts.medium, fontSize: 14 },
  chipLabelOn: { color: '#FFFFFF' },
  kinds: { flexDirection: 'row', gap: 8 },
  kind: { alignItems: 'center', backgroundColor: colors.canvas, borderRadius: 12, flex: 1, justifyContent: 'center', minHeight: 44 },
  footer: { padding: 16 },
});
