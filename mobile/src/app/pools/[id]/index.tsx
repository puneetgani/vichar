import { Redirect, router } from 'expo-router';
import { ChevronLeft, Share2 } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { HowItWorks } from '@/components/howItWorks';
import { NotFoundView } from '@/components/notFound';
import { PoolDocuments, PoolPhotos } from '@/components/poolMedia';
import { CountBadge } from '@/components/pools';
import { AvatarStack, Button, ErrorText, Pill, PoolPhoto, Progress } from '@/components/ui';
import { api, ApiError, isNotFound, type Member } from '@/lib/api';
import { buyersToGo, daysAgoLabel, daysLeft, daysLeftLabel, inviteMessage } from '@/lib/format';
import { useIdParam } from '@/lib/params';
import { useMembers, usePool, useRefreshOnFocus } from '@/lib/queries';
import { queryClient } from '@/lib/queryClient';
import { useSession } from '@/lib/session';
import { categoryLabels, colors, fonts, shadows } from '@/lib/theme';

const NAMES_SHOWN = 4;

function memberSummary(members: Member[]) {
  const names = members.slice(0, NAMES_SHOWN).map((member) => member.name);
  const others = members.length - names.length;
  if (others > 0) return `${names.join(', ')} and ${others} ${others === 1 ? 'other' : 'others'}`;
  return names.join(', ');
}

export default function PoolDetail() {
  const poolId = useIdParam('id');
  const { loading, token } = useSession();
  const insets = useSafeAreaInsets();
  const poolQuery = usePool(poolId);
  const membersQuery = useMembers(poolId);
  const [busy, setBusy] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  useRefreshOnFocus(poolQuery.refetch);
  useRefreshOnFocus(membersQuery.refetch);

  if (!poolId) return <NotFoundView />;
  if (loading) return null;
  if (!token) return <Redirect href="/sign-in" />;

  const pool = poolQuery.data;
  const members = membersQuery.data ?? [];
  const loadError = poolQuery.error ?? membersQuery.error;
  const error =
    joinError ??
    (loadError ? (loadError instanceof ApiError ? loadError.message : 'Could not load this pool.') : null);

  if (isNotFound(poolQuery.error)) return <NotFoundView />;

  if (!pool) {
    return (
      <View style={styles.centered}>
        {error ? <ErrorText message={error} /> : <ActivityIndicator color={colors.primary} />}
      </View>
    );
  }

  const ready = pool.status === 'ready';
  const days = daysLeftLabel(pool.deadline);
  const remainingDays = daysLeft(pool.deadline);
  const expired = remainingDays !== null && remainingDays <= 0;
  const closed = pool.status === 'closed';

  function openChat() {
    router.replace({ pathname: '/pools/[id]/chat', params: { id: poolId } });
  }

  async function join() {
    setBusy(true);
    setJoinError(null);
    try {
      await api.joinPool(poolId);
      await queryClient.invalidateQueries();
      openChat();
    } catch (caught) {
      setJoinError(caught instanceof ApiError ? caught.message : 'Could not join this pool. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  function back() {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }

  const remaining = buyersToGo(pool);

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <PoolPhoto height={250 + insets.top} pool={pool} scrim={false} />
        <View style={[styles.floating, { top: insets.top + 10 }]}>
          <Pressable accessibilityLabel="Back" accessibilityRole="button" onPress={back} style={styles.roundButton}>
            <ChevronLeft color={colors.text} size={22} />
          </Pressable>
          <Pressable
            accessibilityLabel="Share this pool"
            accessibilityRole="button"
            onPress={() => Share.share({ message: inviteMessage(pool) })}
            style={styles.roundButton}>
            <Share2 color={colors.text} size={18} />
          </Pressable>
        </View>

        <View style={styles.sheet}>
          <View style={styles.section}>
            <View style={styles.pills}>
              <Pill label={categoryLabels[pool.category]} tone="primary" />
              {days && <Pill label={days} tone="neutral" />}
              {closed && <Pill label="Closed" tone="neutral" />}
            </View>
            <View style={styles.titleRow}>
              <Text accessibilityRole="header" style={styles.title}>
                {pool.title}
              </Text>
              <CountBadge target={pool.target_size} value={pool.member_count} />
            </View>
            <Text style={styles.meta}>
              {pool.city} · started by {pool.creator_name} · {daysAgoLabel(pool.created_at)}
            </Text>
            {!!pool.description && <Text style={styles.description}>{pool.description}</Text>}
            <View style={styles.progress}>
              <Progress height={6} target={pool.target_size} tone={ready ? 'success' : 'primary'} value={pool.member_count} />
            </View>
            <Text style={[styles.meta, ready && styles.toGoReady]}>
              {ready ? 'Group ready' : `${remaining} more to go`}
            </Text>
          </View>

          {pool.photo_urls.length > 0 && <View style={styles.band} />}
          <PoolPhotos pool={pool} />
          {pool.document_count > 0 && <View style={styles.band} />}
          <PoolDocuments pool={pool} />

          <View style={styles.band} />
          <View style={styles.section}>
            <Text style={styles.heading}>Who’s in</Text>
            <View style={styles.who}>
              <AvatarStack
                extra={Math.max(0, members.length - NAMES_SHOWN)}
                names={members.slice(0, NAMES_SHOWN).map((member) => member.name)}
                size={32}
              />
              <Text style={styles.whoNames}>{memberSummary(members)}</Text>
            </View>
          </View>

          <View style={styles.band} />
          <View style={styles.section}>
            <Text style={styles.heading}>How this pool works</Text>
            <HowItWorks poster={pool.creator_name} target={pool.target_size} />
          </View>
        </View>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <ErrorText message={error} />
        {pool.joined ? (
          <Button label="Open chat" onPress={openChat} />
        ) : closed || expired ? (
          <Button disabled label={closed ? 'This pool is closed' : 'This pool’s deadline has passed'} onPress={back} />
        ) : (
          <>
            <Button busy={busy} label="I’m interested — join pool" onPress={join} />
            <Text style={styles.free}>Free to join. Leave any time.</Text>
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1 },
  centered: { alignItems: 'center', flex: 1, justifyContent: 'center', padding: 24 },
  content: { paddingBottom: 16 },
  floating: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    left: 16,
    position: 'absolute',
    right: 16,
  },
  roundButton: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 19,
    boxShadow: shadows.control,
    height: 38,
    justifyContent: 'center',
    width: 38,
  },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: 22, borderTopRightRadius: 22, marginTop: -22 },
  section: { gap: 10, padding: 18 },
  band: { backgroundColor: colors.canvas, height: 8 },
  pills: { flexDirection: 'row', gap: 6 },
  titleRow: { alignItems: 'flex-start', flexDirection: 'row', gap: 12, marginTop: 2 },
  title: { color: colors.text, flex: 1, fontFamily: fonts.heavy, fontSize: 24, letterSpacing: -0.4, lineHeight: 30 },
  meta: { color: colors.muted, fontFamily: fonts.regular, fontSize: 14, lineHeight: 19 },
  description: { color: colors.text, fontFamily: fonts.regular, fontSize: 15, lineHeight: 22 },
  toGoReady: { color: colors.success, fontFamily: fonts.semibold },
  progress: { flexDirection: 'row', marginTop: 6 },
  heading: { color: colors.text, fontFamily: fonts.bold, fontSize: 18 },
  who: { alignItems: 'center', flexDirection: 'row', gap: 12 },
  whoNames: { color: colors.muted, flex: 1, fontFamily: fonts.regular, fontSize: 14, lineHeight: 20 },
  footer: { backgroundColor: colors.surface, boxShadow: shadows.raised, gap: 8, paddingHorizontal: 16, paddingTop: 12 },
  free: { color: colors.muted, fontFamily: fonts.regular, fontSize: 13, textAlign: 'center' },
});
