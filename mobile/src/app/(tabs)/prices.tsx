import { router } from 'expo-router';
import { Camera, MapPin, Plus } from 'lucide-react-native';
import { memo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, ErrorText, Pill } from '@/components/ui';
import { api, ApiError, type Category, type SharedQuote } from '@/lib/api';
import { useCity } from '@/lib/city';
import { dayLabel, formatRupees } from '@/lib/format';
import { useQuotes, useRefreshOnFocus } from '@/lib/queries';
import { queryClient } from '@/lib/queryClient';
import { categories, categoryLabels, colors, fonts } from '@/lib/theme';

const PriceRow = memo(function PriceRow({ quote }: { quote: SharedQuote }) {
  async function remove() {
    await api.deleteQuote(quote.id);
    await queryClient.invalidateQueries({ queryKey: ['quotes'] });
  }
  return (
    <View style={styles.row}>
      <View style={styles.rowText}>
        <Text numberOfLines={2} style={styles.rowItem}>
          {quote.item}
        </Text>
        <Text numberOfLines={1} style={styles.rowMeta}>
          {[quote.seller_name, quote.city, dayLabel(quote.created_at)].filter(Boolean).join(' · ')}
        </Text>
        {quote.mine && (
          <Pressable accessibilityRole="button" hitSlop={8} onPress={remove}>
            <Text style={styles.remove}>Remove my price</Text>
          </Pressable>
        )}
      </View>
      <View style={styles.rowPrice}>
        <Text style={styles.amount}>{formatRupees(quote.amount_rupees)}</Text>
        <Pill label={quote.kind === 'final' ? 'Paid' : 'Quoted'} tone={quote.kind === 'final' ? 'success' : 'neutral'} />
      </View>
    </View>
  );
});

const renderQuote = ({ item }: { item: SharedQuote }) => <PriceRow quote={item} />;

function Stat({ label, value }: { label: string; value: number | null }) {
  return (
    <View style={styles.stat}>
      <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={styles.statValue}>
        {value === null ? '-' : formatRupees(value)}
      </Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

export default function Prices() {
  const { city } = useCity();
  const [category, setCategory] = useState<Category | undefined>();
  const query = useQuotes({ category, city });
  const [refreshing, setRefreshing] = useState(false);
  const data = query.data;
  const error = query.error instanceof ApiError ? query.error.message : query.error ? 'Could not load prices.' : null;

  useRefreshOnFocus(query.refetch);

  async function refresh() {
    setRefreshing(true);
    await query.refetch();
    setRefreshing(false);
  }

  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <FlatList
        contentContainerStyle={styles.content}
        data={data?.items ?? []}
        keyExtractor={(quote) => String(quote.id)}
        ListEmptyComponent={
          query.isPending ? undefined : (
            <Text style={styles.empty}>No prices here yet. Add the first one to help the next buyer.</Text>
          )
        }
        ListHeaderComponent={
          <View style={styles.header}>
            <Text accessibilityRole="header" style={styles.title}>
              Prices
            </Text>
            <Pressable
              accessibilityLabel="Check a quote"
              accessibilityRole="button"
              onPress={() => router.push('/quotes/check')}
              style={styles.check}>
              <Camera color="#FFFFFF" size={24} />
              <View style={styles.checkText}>
                <Text style={styles.checkTitle}>Check a quote</Text>
                <Text style={styles.checkBody}>Photograph it and see what each charge means.</Text>
              </View>
            </Pressable>
            <ScrollView contentContainerStyle={styles.chips} horizontal showsHorizontalScrollIndicator={false}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: !category }}
                onPress={() => setCategory(undefined)}
                style={[styles.chip, !category && styles.chipOn]}>
                <Text style={[styles.chipLabel, !category && styles.chipLabelOn]}>All</Text>
              </Pressable>
              {categories.map((item) => (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: category === item }}
                  key={item}
                  onPress={() => setCategory(category === item ? undefined : item)}
                  style={[styles.chip, category === item && styles.chipOn]}>
                  <Text style={[styles.chipLabel, category === item && styles.chipLabelOn]}>
                    {categoryLabels[item]}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
            <Pressable accessibilityRole="button" onPress={() => router.push('/cities')} style={styles.city}>
              <MapPin color={colors.primary} size={16} />
              <Text style={styles.cityLabel}>{city ?? 'All cities'}</Text>
            </Pressable>
            {!!data && data.summary.count > 0 && (
              <View style={styles.stats}>
                <Stat label="Lowest" value={data.summary.lowest_rupees} />
                <Stat label="Middle" value={data.summary.median_rupees} />
                <Stat label="Highest" value={data.summary.highest_rupees} />
              </View>
            )}
            {!!data && data.summary.count > 0 && (
              <Text style={styles.note}>
                From {data.summary.count} {data.summary.count === 1 ? 'price' : 'prices'} buyers shared. Different models
                can sit in one list, so compare like with like.
              </Text>
            )}
            <ErrorText message={error} />
          </View>
        }
        ListFooterComponent={
          <View style={styles.footer}>
            <Button icon={Plus} label="Add a price" onPress={() => router.push('/quotes/add')} variant="secondary" />
          </View>
        }
        refreshControl={<RefreshControl onRefresh={refresh} refreshing={refreshing} tintColor={colors.primary} />}
        renderItem={renderQuote}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1 },
  content: { padding: 16 },
  header: { gap: 14, marginBottom: 6 },
  title: { color: colors.text, fontFamily: fonts.heavy, fontSize: 28, letterSpacing: -0.5 },
  check: {
    alignItems: 'center',
    backgroundColor: colors.primary,
    borderRadius: 16,
    flexDirection: 'row',
    gap: 14,
    padding: 16,
  },
  checkText: { flex: 1, gap: 2 },
  checkTitle: { color: '#FFFFFF', fontFamily: fonts.bold, fontSize: 18 },
  checkBody: { color: '#FFFFFF', fontFamily: fonts.regular, fontSize: 14, lineHeight: 19 },
  chips: { gap: 8 },
  chip: { backgroundColor: colors.canvas, borderRadius: 18, justifyContent: 'center', minHeight: 36, paddingHorizontal: 14 },
  chipOn: { backgroundColor: colors.ink },
  chipLabel: { color: colors.text, fontFamily: fonts.medium, fontSize: 13.5 },
  chipLabelOn: { color: '#FFFFFF' },
  city: { alignItems: 'center', alignSelf: 'flex-start', flexDirection: 'row', gap: 4 },
  cityLabel: { color: colors.text, fontFamily: fonts.semibold, fontSize: 14 },
  stats: { flexDirection: 'row', gap: 8 },
  stat: { backgroundColor: colors.canvas, borderRadius: 12, flex: 1, gap: 2, padding: 10 },
  statValue: { color: colors.text, fontFamily: fonts.bold, fontSize: 14.5 },
  statLabel: { color: colors.muted, fontFamily: fonts.medium, fontSize: 12 },
  note: { color: colors.muted, fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 17 },
  row: {
    borderTopColor: colors.border,
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 13,
  },
  rowText: { flex: 1, gap: 3 },
  rowItem: { color: colors.text, fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20 },
  rowMeta: { color: colors.muted, fontFamily: fonts.regular, fontSize: 13 },
  remove: { color: colors.primary, fontFamily: fonts.medium, fontSize: 13 },
  rowPrice: { alignItems: 'flex-end', gap: 5 },
  amount: { color: colors.text, fontFamily: fonts.bold, fontSize: 15.5 },
  empty: { color: colors.muted, fontFamily: fonts.regular, fontSize: 15, lineHeight: 22, paddingVertical: 16 },
  footer: { marginTop: 12 },
});
