import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Bell, ChevronDown, ChevronRight, LayoutGrid, MapPin, Search, Users } from 'lucide-react-native';
import { memo, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar, AvatarStack, ErrorText, Pill, PoolPhoto, PressScale, Progress } from '@/components/ui';
import { ApiError, type Category, type Pool } from '@/lib/api';
import { useCity } from '@/lib/city';
import { buyersToGo, daysLeftLabel } from '@/lib/format';
import { categoryPhotos } from '@/lib/photos';
import { useNotifications, usePools, useRefreshOnFocus } from '@/lib/queries';
import { useSession } from '@/lib/session';
import { categories, categoryLabels, colors, fonts, shadows } from '@/lib/theme';

const SEARCH_DELAY_MS = 300;
const NEARLY_FULL = 0.6;
const MIN_RAIL_POOLS = 2;

export function openPool(pool: Pool) {
  if (pool.joined) router.push({ pathname: '/pools/[id]/chat', params: { id: pool.id } });
  else router.push({ pathname: '/pools/[id]', params: { id: pool.id } });
}

export function CountBadge({ value, target }: { value: number; target: number }) {
  return (
    <View style={styles.count}>
      <Text style={styles.countText}>
        {value}/{target}
      </Text>
      <Users color="#FFFFFF" size={11} strokeWidth={2.6} />
    </View>
  );
}

const PoolCard = memo(function PoolCard({ pool }: { pool: Pool }) {
  const ready = pool.status === 'ready';
  const days = daysLeftLabel(pool.deadline);
  const extraMembers = pool.member_count - pool.member_preview.length;
  return (
    <PressScale
      accessibilityLabel={`${pool.title}, ${pool.member_count} of ${pool.target_size} buyers`}
      accessibilityRole="button"
      onPress={() => openPool(pool)}
      style={styles.card}>
      <PoolPhoto height={172} pool={pool}>
        {pool.joined && <Pill checked label="Joined" style={styles.joined} tone="light" />}
        {days && <Text style={styles.days}>{days}</Text>}
      </PoolPhoto>
      <View style={styles.cardBody}>
        <View style={styles.titleRow}>
          <Text numberOfLines={2} style={styles.cardTitle}>
            {pool.title}
          </Text>
          <CountBadge target={pool.target_size} value={pool.member_count} />
        </View>
        <Text numberOfLines={1} style={styles.cardMeta}>
          {categoryLabels[pool.category]} · {pool.city} · by {pool.creator_name}
        </Text>
        <View style={styles.progressRow}>
          <Progress target={pool.target_size} tone={ready ? 'success' : 'primary'} value={pool.member_count} />
        </View>
        <View style={styles.cardFooter}>
          <AvatarStack extra={Math.max(0, extraMembers)} names={pool.member_preview} />
          <Text numberOfLines={1} style={[styles.toGo, ready && styles.toGoReady]}>
            {ready ? 'Group ready' : `${buyersToGo(pool)} more to go`}
          </Text>
          <Text style={styles.cardAction}>{pool.joined ? 'Open chat' : 'View pool'}</Text>
          <ChevronRight color={colors.primary} size={16} strokeWidth={2.4} />
        </View>
      </View>
    </PressScale>
  );
});

function NearlyFullRail({ pools }: { pools: Pool[] }) {
  return (
    <View style={styles.railSection}>
      <Text style={styles.railTitle}>Almost full</Text>
      <ScrollView contentContainerStyle={styles.rail} horizontal showsHorizontalScrollIndicator={false}>
        {pools.map((pool) => (
          <PressScale
            accessibilityLabel={`${pool.title}, ${buyersToGo(pool)} more to go`}
            accessibilityRole="button"
            key={pool.id}
            onPress={() => openPool(pool)}
            style={styles.railCard}>
            <PoolPhoto height={176} pool={pool}>
              <View style={styles.railText}>
                <Text numberOfLines={2} style={styles.railName}>
                  {pool.title}
                </Text>
                <Text style={styles.railMeta}>{buyersToGo(pool)} more to go</Text>
              </View>
            </PoolPhoto>
          </PressScale>
        ))}
      </ScrollView>
    </View>
  );
}

function CategoryRow({ value, onChange }: { value?: Category; onChange: (category?: Category) => void }) {
  return (
    <ScrollView contentContainerStyle={styles.categories} horizontal showsHorizontalScrollIndicator={false}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: !value }}
        onPress={() => onChange(undefined)}
        style={styles.category}>
        <View style={[styles.categoryRing, !value && styles.categoryRingSelected]}>
          <View style={styles.categoryAll}>
            <LayoutGrid color={colors.primary} size={26} strokeWidth={1.8} />
          </View>
        </View>
        <Text style={[styles.categoryLabel, !value && styles.categoryLabelSelected]}>All</Text>
      </Pressable>
      {categories.map((item) => (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: value === item }}
          key={item}
          onPress={() => onChange(value === item ? undefined : item)}
          style={styles.category}>
          <View style={[styles.categoryRing, value === item && styles.categoryRingSelected]}>
            <Image contentFit="cover" source={categoryPhotos[item]} style={styles.categoryPhoto} />
          </View>
          <Text style={[styles.categoryLabel, value === item && styles.categoryLabelSelected]}>
            {categoryLabels[item]}
          </Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

function SectionLabel({ label }: { label: string }) {
  return (
    <View style={styles.section}>
      <LinearGradient
        colors={['rgba(45,45,45,0)', 'rgba(45,45,45,0.16)']}
        end={{ x: 1, y: 0 }}
        start={{ x: 0, y: 0 }}
        style={styles.sectionLine}
      />
      <Text style={styles.sectionLabel}>{label}</Text>
      <LinearGradient
        colors={['rgba(45,45,45,0.16)', 'rgba(45,45,45,0)']}
        end={{ x: 1, y: 0 }}
        start={{ x: 0, y: 0 }}
        style={styles.sectionLine}
      />
    </View>
  );
}

function Tabs({ mine, onChange }: { mine: boolean; onChange: (mine: boolean) => void }) {
  return (
    <View style={styles.tabs}>
      {[false, true].map((option) => (
        <Pressable
          accessibilityRole="tab"
          accessibilityState={{ selected: mine === option }}
          key={String(option)}
          onPress={() => onChange(option)}
          style={styles.tab}>
          <Text style={[styles.tabLabel, mine === option && styles.tabLabelActive]}>
            {option ? 'My pools' : 'All pools'}
          </Text>
          <View style={[styles.tabLine, mine === option && styles.tabLineActive]} />
        </Pressable>
      ))}
    </View>
  );
}

function CardPlaceholder() {
  return (
    <View style={styles.card}>
      <View style={styles.placeholderPhoto} />
      <View style={styles.cardBody}>
        <View style={[styles.placeholderLine, styles.placeholderWide]} />
        <View style={[styles.placeholderLine, styles.placeholderNarrow]} />
      </View>
    </View>
  );
}

const renderPool = ({ item }: { item: Pool }) => <PoolCard pool={item} />;

export function PoolBrowser({ onlyMine = false }: { onlyMine?: boolean }) {
  const { user } = useSession();
  const { city } = useCity();
  const [category, setCategory] = useState<Category | undefined>();
  const [mineSelected, setMineSelected] = useState(false);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const mine = onlyMine || mineSelected;

  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [search]);

  const poolsQuery = usePools({ category, mine, city, q: query });
  const notifications = useNotifications();
  const pools = useMemo(() => poolsQuery.data?.pages.flat() ?? [], [poolsQuery.data]);
  const hasUnread = notifications.data?.some((item) => item.unread) ?? false;
  const loaded = !poolsQuery.isPending;
  const error = poolsQuery.isError
    ? poolsQuery.error instanceof ApiError
      ? poolsQuery.error.message
      : 'Could not load pools.'
    : null;

  useRefreshOnFocus(poolsQuery.refetch);
  useRefreshOnFocus(notifications.refetch);

  async function refresh() {
    setRefreshing(true);
    await Promise.all([poolsQuery.refetch(), notifications.refetch()]);
    setRefreshing(false);
  }

  function loadMore() {
    if (poolsQuery.hasNextPage && !poolsQuery.isFetchingNextPage) poolsQuery.fetchNextPage();
  }

  const emptyMessage = query
    ? `No pools match "${query}". Try another name, or start this pool yourself.`
    : mine
      ? "You haven't joined a pool yet. Find one in Explore, or start your own."
      : `No pools ${city ? `in ${city} ` : ''}yet. Start the first one with the + button.`;

  const browsing = !mine && !query && !category;
  const nearlyFull = browsing
    ? pools.filter((pool) => pool.status === 'open' && !pool.joined && pool.member_count / pool.target_size >= NEARLY_FULL)
    : [];

  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <FlatList
        contentContainerStyle={styles.list}
        data={pools}
        keyExtractor={(pool) => String(pool.id)}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          loaded ? error ? undefined : <Text style={styles.empty}>{emptyMessage}</Text> : <CardPlaceholder />
        }
        ListHeaderComponent={
          <View style={styles.listHeader}>
            <View style={styles.topBar}>
              <Pressable
                accessibilityLabel={`Choose a city. Showing ${city ?? 'all cities'}`}
                accessibilityRole="button"
                onPress={() => router.push('/cities')}
                style={styles.cityButton}>
                <MapPin color="#FFFFFF" fill={colors.primary} size={26} strokeWidth={1.6} />
                <View style={styles.cityText}>
                  <View style={styles.cityRow}>
                    <Text numberOfLines={1} style={styles.cityName}>
                      {city ?? 'All cities'}
                    </Text>
                    <ChevronDown color={colors.text} size={18} strokeWidth={2.4} />
                  </View>
                  <Text numberOfLines={1} style={styles.citySub}>
                    Showing pools {city ? `in ${city}` : 'across India'}
                  </Text>
                </View>
              </Pressable>
              <Pressable
                accessibilityLabel={hasUnread ? 'Notifications, new activity' : 'Notifications'}
                accessibilityRole="button"
                hitSlop={6}
                onPress={() => router.push('/notifications')}
                style={styles.bell}>
                <Bell color={colors.text} size={22} strokeWidth={1.8} />
                {hasUnread && <View style={styles.bellDot} />}
              </Pressable>
              <Pressable
                accessibilityLabel="Profile"
                accessibilityRole="button"
                onPress={() => router.navigate('/profile')}>
                <Avatar color={colors.ink} name={user?.name || 'T'} size={38} />
              </Pressable>
            </View>
            <View style={styles.search}>
              <Search color={colors.primary} size={20} strokeWidth={2.2} />
              <TextInput
                accessibilityLabel="Search pools by name"
                onChangeText={setSearch}
                placeholder="Search pools by name"
                placeholderTextColor="#9A9A9A"
                returnKeyType="search"
                style={styles.searchInput}
                value={search}
              />
            </View>
            {!onlyMine && <Tabs mine={mineSelected} onChange={setMineSelected} />}
            <SectionLabel label="WHAT ARE YOU BUYING?" />
            <CategoryRow onChange={setCategory} value={category} />
            {nearlyFull.length >= MIN_RAIL_POOLS && <NearlyFullRail pools={nearlyFull} />}
            <SectionLabel
              label={`${pools.length}${poolsQuery.hasNextPage ? '+' : ''} ${
                mine ? 'OF YOUR POOLS' : pools.length === 1 ? 'POOL' : 'POOLS'
              }`}
            />
            <ErrorText message={error} />
          </View>
        }
        ListFooterComponent={poolsQuery.isFetchingNextPage ? <ActivityIndicator color={colors.primary} /> : undefined}
        onEndReached={loadMore}
        onEndReachedThreshold={0.6}
        refreshControl={<RefreshControl onRefresh={refresh} refreshing={refreshing} tintColor={colors.primary} />}
        renderItem={renderPool}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1 },
  list: { gap: 20, paddingBottom: 24, paddingHorizontal: 16, paddingTop: 8 },
  listHeader: { gap: 16 },
  topBar: { alignItems: 'center', flexDirection: 'row', gap: 12 },
  cityButton: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: 6 },
  cityText: { flex: 1, gap: 1 },
  cityRow: { alignItems: 'center', flexDirection: 'row', gap: 2 },
  cityName: { color: colors.text, flexShrink: 1, fontFamily: fonts.heavy, fontSize: 19, letterSpacing: -0.2 },
  citySub: { color: colors.muted, fontFamily: fonts.regular, fontSize: 13 },
  bell: { alignItems: 'center', height: 38, justifyContent: 'center', width: 32 },
  bellDot: {
    backgroundColor: colors.primary,
    borderColor: colors.surface,
    borderRadius: 5,
    borderWidth: 1.5,
    height: 10,
    position: 'absolute',
    right: 4,
    top: 6,
    width: 10,
  },
  search: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: 12,
    borderWidth: 1,
    boxShadow: shadows.control,
    flexDirection: 'row',
    gap: 10,
    minHeight: 50,
    paddingHorizontal: 14,
  },
  searchInput: { color: colors.text, flex: 1, fontFamily: fonts.medium, fontSize: 16, minHeight: 48 },
  tabs: { borderBottomColor: colors.border, borderBottomWidth: 1, flexDirection: 'row', gap: 28 },
  tab: { gap: 10, paddingTop: 2 },
  tabLabel: { color: colors.muted, fontFamily: fonts.medium, fontSize: 15 },
  tabLabelActive: { color: colors.text, fontFamily: fonts.bold },
  tabLine: { backgroundColor: 'transparent', borderTopLeftRadius: 3, borderTopRightRadius: 3, height: 3, marginBottom: -1 },
  tabLineActive: { backgroundColor: colors.primary },
  section: { alignItems: 'center', flexDirection: 'row', gap: 12 },
  sectionLine: { flex: 1, height: 1 },
  sectionLabel: { color: colors.muted, fontFamily: fonts.semibold, fontSize: 12, letterSpacing: 1.6 },
  categories: { gap: 10, paddingRight: 8 },
  category: { alignItems: 'center', gap: 6 },
  categoryRing: { borderColor: 'transparent', borderRadius: 40, borderWidth: 2, padding: 2 },
  categoryRingSelected: { borderColor: colors.primary },
  categoryPhoto: { borderRadius: 32, height: 64, width: 64 },
  categoryAll: {
    alignItems: 'center',
    backgroundColor: colors.primarySoft,
    borderRadius: 32,
    height: 64,
    justifyContent: 'center',
    width: 64,
  },
  categoryLabel: { color: colors.text, fontFamily: fonts.medium, fontSize: 13 },
  categoryLabelSelected: { color: colors.primary, fontFamily: fonts.bold },
  railSection: { gap: 12 },
  railTitle: { color: colors.text, fontFamily: fonts.heavy, fontSize: 20, letterSpacing: -0.3 },
  rail: { gap: 12, paddingRight: 16 },
  railCard: { borderRadius: 14, overflow: 'hidden', width: 142 },
  railText: { bottom: 10, gap: 3, left: 10, position: 'absolute', right: 10 },
  railName: { color: '#FFFFFF', fontFamily: fonts.bold, fontSize: 14.5, lineHeight: 18 },
  railMeta: { color: '#FFFFFF', fontFamily: fonts.medium, fontSize: 12 },
  card: { backgroundColor: colors.surface, borderRadius: 16, boxShadow: shadows.card, overflow: 'hidden' },
  joined: { position: 'absolute', right: 12, top: 12 },
  days: {
    bottom: 12,
    color: '#FFFFFF',
    fontFamily: fonts.bold,
    fontSize: 14,
    left: 14,
    position: 'absolute',
  },
  cardBody: { gap: 5, padding: 14 },
  titleRow: { alignItems: 'flex-start', flexDirection: 'row', gap: 10, justifyContent: 'space-between' },
  cardTitle: { color: colors.text, flex: 1, fontFamily: fonts.bold, fontSize: 18, lineHeight: 23 },
  count: {
    alignItems: 'center',
    backgroundColor: colors.success,
    borderRadius: 6,
    flexDirection: 'row',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  countText: { color: '#FFFFFF', fontFamily: fonts.bold, fontSize: 12.5 },
  cardMeta: { color: colors.muted, fontFamily: fonts.regular, fontSize: 14 },
  progressRow: { flexDirection: 'row', marginTop: 8 },
  cardFooter: { alignItems: 'center', flexDirection: 'row', gap: 6, marginTop: 8 },
  toGo: { color: colors.muted, flex: 1, fontFamily: fonts.medium, fontSize: 13, marginLeft: 2 },
  toGoReady: { color: colors.success, fontFamily: fonts.semibold },
  cardAction: { color: colors.primary, fontFamily: fonts.semibold, fontSize: 14 },
  placeholderPhoto: { backgroundColor: colors.canvas, height: 172 },
  placeholderLine: { backgroundColor: colors.canvas, borderRadius: 4, height: 14 },
  placeholderWide: { width: '70%' },
  placeholderNarrow: { width: '45%' },
  empty: { color: colors.muted, fontFamily: fonts.regular, fontSize: 15, lineHeight: 22, marginTop: 24, textAlign: 'center' },
});
