import { Redirect, router } from 'expo-router';
import { BadgeCheck } from 'lucide-react-native';
import { useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, CityField, ErrorText, Field, Pill, ScreenHeader } from '@/components/ui';
import { api, ApiError, type Category } from '@/lib/api';
import { formatRupees } from '@/lib/format';
import { keyboardBehavior } from '@/lib/platform';
import { useSellerInbox, useSellerProfile } from '@/lib/queries';
import { queryClient } from '@/lib/queryClient';
import { useSession } from '@/lib/session';
import { categories, categoryLabels, colors, fonts } from '@/lib/theme';

function ApplyForm() {
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [chosen, setChosen] = useState<Category[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggle(category: Category) {
    setChosen(chosen.includes(category) ? chosen.filter((item) => item !== category) : [...chosen, category]);
  }

  async function apply() {
    setBusy(true);
    setError(null);
    try {
      await api.applyAsSeller({ business_name: name.trim(), city: city.trim(), categories: chosen });
      await queryClient.invalidateQueries({ queryKey: ['seller'] });
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Could not send your application.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Text style={styles.lead}>Send your best price to buyers already in a group.</Text>
      <Text style={styles.note}>You’ll see filled pools in your city. Buyers’ names and numbers stay private.</Text>
      <Field label="Business name" maxLength={120} onChangeText={setName} value={name} />
      <CityField label="City" maxLength={80} onChangeText={setCity} value={city} />
      <View style={styles.group}>
        <Text style={styles.label}>What do you sell?</Text>
        <View style={styles.chips}>
          {categories.map((category) => (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: chosen.includes(category) }}
              key={category}
              onPress={() => toggle(category)}
              style={[styles.chip, chosen.includes(category) && styles.chipOn]}>
              <Text style={[styles.chipLabel, chosen.includes(category) && styles.chipLabelOn]}>
                {categoryLabels[category]}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>
      <ErrorText message={error} />
      <Button
        busy={busy}
        disabled={name.trim().length < 2 || !city.trim() || chosen.length === 0}
        label="Apply to be a verified seller"
        onPress={apply}
      />
    </>
  );
}

function Inbox() {
  const inbox = useSellerInbox(true);
  const pools = inbox.data ?? [];
  return (
    <>
      <View style={styles.badge}>
        <BadgeCheck color={colors.success} size={18} />
        <Text style={styles.badgeLabel}>Verified seller</Text>
      </View>
      <Text style={styles.heading}>Groups ready for an offer</Text>
      {inbox.isSuccess && pools.length === 0 && (
        <Text style={styles.note}>No filled pools in your city yet. New ones will appear here.</Text>
      )}
      {pools.map((pool) => (
        <Pressable
          accessibilityRole="button"
          key={pool.pool_id}
          onPress={() =>
            router.push({
              pathname: '/seller/offer/[id]',
              params: { id: pool.pool_id, title: pool.title, buyers: pool.buyers },
            })
          }
          style={styles.pool}>
          <Text style={styles.poolTitle}>{pool.title}</Text>
          <Text style={styles.note}>
            {pool.buyers} buyers in {pool.city}
          </Text>
          {pool.my_offer_rupees !== null && <Pill label={`You offered ${formatRupees(pool.my_offer_rupees)}`} tone="success" />}
        </Pressable>
      ))}
    </>
  );
}

export default function Seller() {
  const { loading, token } = useSession();
  const profile = useSellerProfile();

  if (loading) return null;
  if (!token) return <Redirect href="/sign-in" />;

  const seller = profile.data;

  return (
    <SafeAreaView style={styles.screen}>
      <ScreenHeader title="For sellers" />
      <KeyboardAvoidingView behavior={keyboardBehavior} style={styles.screen}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {profile.isPending ? null : seller?.status === 'verified' ? (
            <Inbox />
          ) : seller?.status === 'pending' ? (
            <>
              <Text style={styles.lead}>We’re reviewing {seller.business_name}.</Text>
              <Text style={styles.note}>You’ll be able to send offers once a person has checked your business.</Text>
            </>
          ) : seller?.status === 'rejected' ? (
            <Text style={styles.note}>We couldn’t verify this business. Update your details to apply again.</Text>
          ) : (
            <ApplyForm />
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1 },
  content: { gap: 16, padding: 18 },
  lead: { color: colors.text, fontFamily: fonts.bold, fontSize: 21, lineHeight: 28 },
  note: { color: colors.muted, fontFamily: fonts.regular, fontSize: 14, lineHeight: 20 },
  group: { gap: 8 },
  label: { color: colors.text, fontFamily: fonts.semibold, fontSize: 14 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { backgroundColor: colors.canvas, borderRadius: 18, justifyContent: 'center', minHeight: 38, paddingHorizontal: 14 },
  chipOn: { backgroundColor: colors.ink },
  chipLabel: { color: colors.text, fontFamily: fonts.medium, fontSize: 14 },
  chipLabelOn: { color: '#FFFFFF' },
  badge: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  badgeLabel: { color: colors.success, fontFamily: fonts.semibold, fontSize: 14 },
  heading: { color: colors.text, fontFamily: fonts.bold, fontSize: 18 },
  pool: { borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth, gap: 4, paddingVertical: 12 },
  poolTitle: { color: colors.text, fontFamily: fonts.semibold, fontSize: 16 },
});
