import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { NotFoundView } from '@/components/notFound';
import { Button, ErrorText, Field, ScreenHeader } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { useIdParam } from '@/lib/params';
import { keyboardBehavior } from '@/lib/platform';
import { queryClient } from '@/lib/queryClient';
import { useSession } from '@/lib/session';
import { colors, fonts } from '@/lib/theme';

export default function MakeOffer() {
  const poolId = useIdParam('id');
  const { title, buyers } = useLocalSearchParams<{ title?: string; buyers?: string }>();
  const { loading, token } = useSession();
  const [amount, setAmount] = useState('');
  const [terms, setTerms] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!poolId) return <NotFoundView />;
  if (loading) return null;
  if (!token) return <Redirect href="/sign-in" />;

  async function send() {
    setBusy(true);
    setError(null);
    try {
      await api.makeOffer(poolId, { amount_rupees: Number(amount), terms: terms.trim() });
      await queryClient.invalidateQueries({ queryKey: ['seller-inbox'] });
      router.back();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Could not send your offer.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.screen}>
      <ScreenHeader title="Send an offer" />
      <KeyboardAvoidingView behavior={keyboardBehavior} style={styles.screen}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {!!title && <Text style={styles.lead}>{title}</Text>}
          {!!buyers && <Text style={styles.note}>{buyers} buyers. Your offer is posted in their group chat.</Text>}
          <Field
            keyboardType="number-pad"
            label="Price per buyer in rupees"
            maxLength={12}
            onChangeText={(next) => setAmount(next.replace(/\D/g, ''))}
            value={amount}
          />
          <Field
            label="Terms (optional)"
            maxLength={1000}
            multiline
            onChangeText={setTerms}
            placeholder="What's included, delivery, how long this price lasts"
            value={terms}
          />
          <ErrorText message={error} />
        </ScrollView>
        <View style={styles.footer}>
          <Button busy={busy} disabled={!(Number(amount) > 0)} label="Send offer" onPress={send} />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1 },
  content: { gap: 16, padding: 18 },
  lead: { color: colors.text, fontFamily: fonts.bold, fontSize: 21, lineHeight: 28 },
  note: { color: colors.muted, fontFamily: fonts.regular, fontSize: 14, lineHeight: 20 },
  footer: { padding: 16 },
});
