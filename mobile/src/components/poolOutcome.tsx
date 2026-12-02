import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button, ErrorText, Field } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { formatRupees } from '@/lib/format';
import { useOffers, useOutcomes } from '@/lib/queries';
import { queryClient } from '@/lib/queryClient';
import { colors, fonts } from '@/lib/theme';

function rupees(text: string) {
  const amount = Number(text.replace(/\D/g, ''));
  return amount > 0 ? amount : null;
}

export function PoolOffers({ poolId }: { poolId: number }) {
  const offers = useOffers(poolId, true).data ?? [];
  if (offers.length === 0) return null;
  return (
    <View style={styles.card}>
      <Text style={styles.heading}>Offers from verified sellers</Text>
      {offers.map((offer) => (
        <View key={offer.business_name} style={styles.offer}>
          <View style={styles.offerRow}>
            <Text style={styles.business}>{offer.business_name}</Text>
            <Text style={styles.amount}>{formatRupees(offer.amount_rupees)}</Text>
          </View>
          {!!offer.terms && <Text style={styles.meta}>{offer.terms}</Text>}
        </View>
      ))}
      <Text style={styles.meta}>Confirm the terms with the seller before you pay anything.</Text>
    </View>
  );
}

export function PoolOutcome({ poolId }: { poolId: number }) {
  const summary = useOutcomes(poolId, true).data;
  const [answer, setAnswer] = useState<boolean | null>(null);
  const [price, setPrice] = useState('');
  const [saved, setSaved] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(bought: boolean) {
    setBusy(true);
    setError(null);
    try {
      await api.reportOutcome(poolId, {
        bought,
        final_price_rupees: bought ? rupees(price) : null,
        saved_rupees: bought ? rupees(saved) : null,
      });
      setAnswer(null);
      await queryClient.invalidateQueries();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Could not save your answer.');
    } finally {
      setBusy(false);
    }
  }

  const answered = summary?.mine !== null && summary?.mine !== undefined;
  return (
    <View style={styles.card}>
      <Text style={styles.heading}>Did you buy?</Text>
      {!!summary && summary.reported > 0 && (
        <Text style={styles.meta}>
          {summary.bought} of {summary.reported} who answered bought
          {summary.total_saved_rupees > 0 ? `, saving ${formatRupees(summary.total_saved_rupees)} in total` : ''}.
        </Text>
      )}
      {answered && answer === null ? (
        <Text style={styles.meta}>Thanks for telling the group.</Text>
      ) : answer ? (
        <>
          <Field
            hint="Added to the city's prices without your name."
            keyboardType="number-pad"
            label="Final price (optional)"
            onChangeText={setPrice}
            placeholder="e.g. 1450000"
            value={price}
          />
          <Field
            keyboardType="number-pad"
            label="How much did you save? (optional)"
            onChangeText={setSaved}
            placeholder="e.g. 40000"
            value={saved}
          />
          <Button busy={busy} label="Save" onPress={() => send(true)} />
        </>
      ) : (
        <View style={styles.choices}>
          <View style={styles.choice}>
            <Button compact label="Yes, I bought" onPress={() => setAnswer(true)} />
          </View>
          <View style={styles.choice}>
            <Button busy={busy} compact label="Not yet" onPress={() => send(false)} variant="secondary" />
          </View>
        </View>
      )}
      <ErrorText message={error} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: 16, gap: 10, padding: 16 },
  heading: { color: colors.text, fontFamily: fonts.bold, fontSize: 16 },
  meta: { color: colors.muted, fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 19 },
  offer: { gap: 3 },
  offerRow: { alignItems: 'center', flexDirection: 'row', gap: 10, justifyContent: 'space-between' },
  business: { color: colors.text, flex: 1, fontFamily: fonts.semibold, fontSize: 15 },
  amount: { color: colors.text, fontFamily: fonts.bold, fontSize: 16 },
  choices: { flexDirection: 'row', gap: 8 },
  choice: { flex: 1 },
});
