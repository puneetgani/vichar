import * as Linking from 'expo-linking';
import { Redirect, router } from 'expo-router';
import { ChevronDown, ChevronLeft, ExternalLink, Minus, Plus, Star } from 'lucide-react-native';
import { type ReactNode, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { NotFoundView } from '@/components/notFound';
import { ErrorText, PoolPhoto } from '@/components/ui';
import { ApiError, isNotFound, type ReviewPoint, type SellerResearch, type SourcedRating } from '@/lib/api';
import { animateLayout } from '@/lib/motion';
import { useIdParam } from '@/lib/params';
import { usePool, useReport } from '@/lib/queries';
import { citywidePrices, mainRating, ratingRange, sellerPrices, shortPlatform, shortPrice } from '@/lib/report';
import { useSession } from '@/lib/session';
import { colors, fonts, shadows } from '@/lib/theme';

// Green reads as a good score, so only a good score gets it.
const GOOD_RATING = 0.7;
const POINTS_SHOWN = 2;
const LONG_SUMMARY = 150;

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function RatingBadge({ rating }: { rating: SourcedRating }) {
  return (
    <View style={[styles.badge, rating.value / rating.scale < GOOD_RATING && styles.badgeLow]}>
      <Text maxFontSizeMultiplier={1.3} style={styles.badgeText}>{Number(rating.value.toFixed(1))}</Text>
      <Star color="#FFFFFF" fill="#FFFFFF" size={10} />
    </View>
  );
}

function SourceRow({ url, label, children }: { url: string; label: string; children: ReactNode }) {
  return (
    <Pressable
      accessibilityLabel={`${label}. Open source`}
      accessibilityRole="link"
      onPress={() => Linking.openURL(url)}
      style={styles.sourceRow}>
      {children}
      <ExternalLink color="#A3A3A3" size={13} />
    </Pressable>
  );
}

function Reviews({ points, tone }: { points: ReviewPoint[]; tone: 'good' | 'bad' }) {
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? points : points.slice(0, POINTS_SHOWN);
  const Icon = tone === 'good' ? Plus : Minus;
  return (
    <>
      {shown.map((item) => (
        <SourceRow key={`${item.point}-${item.source_url}`} label={item.point} url={item.source_url}>
          <View style={[styles.mark, tone === 'good' ? styles.markGood : styles.markBad]}>
            <Icon color={tone === 'good' ? colors.success : colors.primary} size={12} strokeWidth={3} />
          </View>
          <Text numberOfLines={3} style={styles.pointText}>
            {item.point}
            {item.seller_site && <Text style={styles.ownSite}> (seller’s site)</Text>}
          </Text>
        </SourceRow>
      ))}
      {!showAll && points.length > POINTS_SHOWN && (
        <Pressable
          accessibilityRole="button"
          hitSlop={8}
          onPress={() => {
            animateLayout();
            setShowAll(true);
          }}>
          <Text style={styles.more}>Show {points.length - POINTS_SHOWN} more</Text>
        </Pressable>
      )}
    </>
  );
}

function SellerDetails({ seller }: { seller: SellerResearch }) {
  const prices = sellerPrices(seller);
  return (
    <View style={styles.details}>
      {seller.ratings.length > 0 && (
        <View style={styles.ratings}>
          {seller.ratings.map((rating) => (
            <SourceRow key={`${rating.platform}-${rating.source_url}`} label={rating.platform} url={rating.source_url}>
              <RatingBadge rating={rating} />
              <Text numberOfLines={1} style={styles.ratingText}>
                {shortPlatform(rating.platform)}
                {rating.review_count ? ` (${rating.review_count.toLocaleString('en-IN')})` : ''}
              </Text>
            </SourceRow>
          ))}
        </View>
      )}
      {prices.map((price) => (
        <SourceRow key={`${price.amount}-${price.source_url}`} label={price.amount} url={price.source_url}>
          <Text style={styles.detailPrice}>{shortPrice(price.amount)}</Text>
        </SourceRow>
      ))}
      <Reviews points={seller.praise} tone="good" />
      <Reviews points={seller.complaints} tone="bad" />
      {seller.website && (
        <SourceRow label="Seller website" url={seller.website}>
          <Text style={styles.website}>Seller website</Text>
        </SourceRow>
      )}
    </View>
  );
}

function SellerRow({ seller, open, onToggle }: { seller: SellerResearch; open: boolean; onToggle: () => void }) {
  const rating = mainRating(seller);
  const [price] = sellerPrices(seller);
  return (
    <View style={styles.seller}>
      <Pressable
        accessibilityLabel={seller.name}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={onToggle}
        style={styles.sellerRow}>
        <View style={styles.sellerColumn}>
          <Text maxFontSizeMultiplier={1.4} numberOfLines={2} style={styles.sellerName}>
            {seller.name}
          </Text>
          {!!seller.area && (
            <Text numberOfLines={1} style={styles.sellerArea}>
              {seller.area}
            </Text>
          )}
        </View>
        <View style={styles.ratingColumn}>
          {rating ? <RatingBadge rating={rating} /> : <Text style={styles.empty}>None</Text>}
        </View>
        <View style={styles.priceColumn}>
          <Text maxFontSizeMultiplier={1.3} numberOfLines={2} style={price ? styles.rowPrice : styles.empty}>
            {price ? shortPrice(price.amount) : 'Not listed'}
          </Text>
        </View>
        <ChevronDown color={colors.muted} size={18} style={open ? styles.chevronOpen : undefined} />
      </Pressable>
      {open && <SellerDetails seller={seller} />}
    </View>
  );
}

export default function Report() {
  const poolId = useIdParam('id');
  const reportId = useIdParam('reportId');
  const { loading, token } = useSession();
  const insets = useSafeAreaInsets();
  const reportQuery = useReport(poolId, reportId);
  const poolQuery = usePool(poolId);
  const [openSeller, setOpenSeller] = useState<string | null>(null);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [citywideOpen, setCitywideOpen] = useState(false);

  if (!poolId || !reportId) return <NotFoundView />;
  if (loading) return null;
  if (!token) return <Redirect href="/sign-in" />;

  function back() {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }

  const report = reportQuery.data;
  const pool = poolQuery.data;
  const failure = reportQuery.error ?? poolQuery.error;
  const error = failure ? (failure instanceof ApiError ? failure.message : 'Could not load this report.') : null;

  if (isNotFound(failure)) return <NotFoundView />;

  if (!report || !pool) {
    return (
      <View style={styles.centered}>
        {error ? <ErrorText message={error} /> : <ActivityIndicator color={colors.primary} />}
      </View>
    );
  }

  const collected = new Date(report.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  const citywide = citywidePrices(report.sellers);
  const listing = report.sellers.filter((seller) => sellerPrices(seller).length > 0).length;
  const longSummary = report.summary.length > LONG_SUMMARY;

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}>
        <PoolPhoto height={132 + insets.top} pool={pool}>
          <View style={styles.heroText}>
            <Text accessibilityRole="header" style={styles.heroTitle}>
              Seller report
            </Text>
            <Text numberOfLines={1} style={styles.heroMeta}>
              {pool.title}, {pool.city}
            </Text>
          </View>
        </PoolPhoto>
        <Pressable
          accessibilityLabel="Back"
          accessibilityRole="button"
          onPress={back}
          style={[styles.back, { top: insets.top + 10 }]}>
          <ChevronLeft color={colors.text} size={22} />
        </Pressable>

        <View style={styles.sheet}>
          <View style={styles.stats}>
            <Stat label={report.sellers.length === 1 ? 'seller' : 'sellers'} value={String(report.sellers.length)} />
            <View style={styles.statLine} />
            <Stat label="list a price" value={String(listing)} />
            <View style={styles.statLine} />
            <Stat label="main ratings" value={ratingRange(report.sellers)} />
          </View>

          <View style={styles.intro}>
            <Text numberOfLines={summaryOpen ? undefined : 3} style={styles.summary}>
              {report.summary}
            </Text>
            {longSummary && !summaryOpen && (
              <Pressable
                accessibilityRole="button"
                hitSlop={8}
                onPress={() => {
                  animateLayout();
                  setSummaryOpen(true);
                }}>
                <Text style={styles.more}>Read more</Text>
              </Pressable>
            )}
            <Text style={styles.notice}>Public web data from {collected}. Confirm prices with the seller.</Text>
          </View>

          <View style={styles.band} />
          <View style={styles.table}>
            <View style={styles.tableHead}>
              <Text maxFontSizeMultiplier={1.3} style={[styles.columnLabel, styles.sellerColumn]}>Seller</Text>
              <Text maxFontSizeMultiplier={1.3} style={[styles.columnLabel, styles.ratingColumn]}>Rating</Text>
              <Text maxFontSizeMultiplier={1.3} style={[styles.columnLabel, styles.priceColumn]}>Their price</Text>
              <View style={styles.chevronSpace} />
            </View>
            {report.sellers.map((seller) => (
              <SellerRow
                key={seller.name}
                onToggle={() => {
                  animateLayout();
                  setOpenSeller(openSeller === seller.name ? null : seller.name);
                }}
                open={openSeller === seller.name}
                seller={seller}
              />
            ))}
          </View>

          {citywide.length > 0 && (
            <>
              <View style={styles.band} />
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: citywideOpen }}
                onPress={() => {
                  animateLayout();
                  setCitywideOpen(!citywideOpen);
                }}
                style={styles.citywideHead}>
                <View style={styles.citywideText}>
                  <Text style={styles.citywideTitle}>Citywide prices</Text>
                  <Text style={styles.sellerArea}>Not any one seller’s quote</Text>
                </View>
                <ChevronDown color={colors.muted} size={18} style={citywideOpen ? styles.chevronOpen : undefined} />
              </Pressable>
              {citywideOpen && (
                <View style={styles.citywideBody}>
                  {citywide.map((price) => (
                    <SourceRow key={price.amount} label={price.amount} url={price.source_url}>
                      <Text style={styles.detailPrice}>{shortPrice(price.amount)}</Text>
                    </SourceRow>
                  ))}
                </View>
              )}
            </>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1 },
  centered: { alignItems: 'center', backgroundColor: colors.background, flex: 1, justifyContent: 'center', padding: 24 },
  heroText: { bottom: 34, gap: 2, left: 18, position: 'absolute', right: 18 },
  heroTitle: { color: '#FFFFFF', fontFamily: fonts.heavy, fontSize: 26, letterSpacing: -0.4 },
  heroMeta: { color: '#FFFFFF', fontFamily: fonts.medium, fontSize: 14 },
  back: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 19,
    boxShadow: shadows.control,
    height: 38,
    justifyContent: 'center',
    left: 16,
    position: 'absolute',
    width: 38,
  },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: 22, borderTopRightRadius: 22, marginTop: -22 },
  stats: { flexDirection: 'row', paddingBottom: 4, paddingHorizontal: 18, paddingTop: 20 },
  stat: { alignItems: 'center', flex: 1, gap: 2 },
  statValue: { color: colors.text, fontFamily: fonts.heavy, fontSize: 21 },
  statLabel: { color: colors.muted, fontFamily: fonts.medium, fontSize: 12.5 },
  statLine: { backgroundColor: colors.border, marginVertical: 4, width: 1 },
  intro: { gap: 8, padding: 18 },
  summary: { color: colors.text, fontFamily: fonts.regular, fontSize: 15.5, lineHeight: 23 },
  more: { color: colors.primary, fontFamily: fonts.semibold, fontSize: 14 },
  notice: { color: colors.muted, fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 17 },
  band: { backgroundColor: colors.canvas, height: 8 },
  table: { paddingHorizontal: 18, paddingTop: 14 },
  tableHead: { alignItems: 'center', flexDirection: 'row', gap: 10, paddingBottom: 8 },
  columnLabel: { color: colors.muted, fontFamily: fonts.medium, fontSize: 12.5 },
  chevronSpace: { width: 18 },
  seller: { borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth },
  sellerRow: { alignItems: 'center', flexDirection: 'row', gap: 10, minHeight: 66, paddingVertical: 10 },
  sellerColumn: { flex: 1.35, gap: 2 },
  ratingColumn: { flex: 0.62 },
  priceColumn: { flex: 1 },
  sellerName: { color: colors.text, fontFamily: fonts.semibold, fontSize: 14.5, lineHeight: 19 },
  sellerArea: { color: colors.muted, fontFamily: fonts.regular, fontSize: 12.5 },
  rowPrice: { color: colors.text, fontFamily: fonts.semibold, fontSize: 13.5, lineHeight: 18 },
  empty: { color: colors.muted, fontFamily: fonts.regular, fontSize: 13 },
  chevronOpen: { transform: [{ rotate: '180deg' }] },
  details: { gap: 11, paddingBottom: 18 },
  ratings: { gap: 8 },
  sourceRow: { alignItems: 'center', flexDirection: 'row', gap: 8, minHeight: 26 },
  ratingText: { color: colors.text, flex: 1, fontFamily: fonts.regular, fontSize: 14 },
  detailPrice: { color: colors.text, flex: 1, fontFamily: fonts.semibold, fontSize: 15 },
  mark: { alignItems: 'center', borderRadius: 10, height: 20, justifyContent: 'center', width: 20 },
  markGood: { backgroundColor: colors.successSoft },
  markBad: { backgroundColor: colors.primarySoft },
  pointText: { color: colors.text, flex: 1, fontFamily: fonts.regular, fontSize: 14, lineHeight: 20 },
  ownSite: { color: colors.muted, fontSize: 12.5 },
  website: { color: colors.text, flex: 1, fontFamily: fonts.medium, fontSize: 14 },
  badge: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: colors.success,
    borderRadius: 6,
    flexDirection: 'row',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
  badgeLow: { backgroundColor: colors.muted },
  badgeText: { color: '#FFFFFF', fontFamily: fonts.bold, fontSize: 13 },
  citywideHead: { alignItems: 'center', flexDirection: 'row', gap: 10, minHeight: 66, paddingHorizontal: 18 },
  citywideText: { flex: 1, gap: 2 },
  citywideTitle: { color: colors.text, fontFamily: fonts.semibold, fontSize: 15 },
  citywideBody: { gap: 8, paddingBottom: 16, paddingHorizontal: 18 },
});
