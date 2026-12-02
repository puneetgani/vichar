import { Redirect, router } from 'expo-router';
import { BadgeCheck, Bell, ChevronRight, Share2 } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Share, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { NotFoundView } from '@/components/notFound';
import { PoolOffers, PoolOutcome } from '@/components/poolOutcome';
import { PoolDocuments, PoolPhotos } from '@/components/poolMedia';
import { Avatar, Button, ErrorText, Pill, PoolPhoto, Progress, ScreenHeader } from '@/components/ui';
import { api, ApiError, isNotFound, type Pool } from '@/lib/api';
import { buyersToGo, daysLeftLabel, inviteMessage } from '@/lib/format';
import { useIdParam } from '@/lib/params';
import { useMembers, usePool, useRefreshOnFocus } from '@/lib/queries';
import { queryClient } from '@/lib/queryClient';
import { useSession } from '@/lib/session';
import { categoryLabels, colors, fonts } from '@/lib/theme';

const MEMBERS_SHOWN = 4;

export default function PoolInfo() {
  const poolId = useIdParam('id');
  const { loading, token, user } = useSession();
  const poolQuery = usePool(poolId);
  const membersQuery = useMembers(poolId);
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useRefreshOnFocus(poolQuery.refetch);
  useRefreshOnFocus(membersQuery.refetch);

  if (!poolId) return <NotFoundView />;
  if (loading) return null;
  if (!token) return <Redirect href="/sign-in" />;

  const pool = poolQuery.data;
  const members = membersQuery.data ?? [];
  const loadError = poolQuery.error ?? membersQuery.error;
  const error =
    actionError ??
    (loadError ? (loadError instanceof ApiError ? loadError.message : 'Could not load this pool.') : null);

  if (isNotFound(poolQuery.error)) return <NotFoundView />;

  if (!pool) {
    return (
      <View style={styles.centered}>
        {error ? <ErrorText message={error} /> : <ActivityIndicator color={colors.primary} />}
      </View>
    );
  }

  const current = pool;
  const isPoster = current.creator_id === user?.id;
  const closed = current.status === 'closed';
  const ready = current.status === 'ready';
  const days = daysLeftLabel(current.deadline);
  const shown = showAll ? members : members.slice(0, MEMBERS_SHOWN);

  async function act(action: () => Promise<Pool>, then?: () => void) {
    setBusy(true);
    setActionError(null);
    try {
      await action();
      await queryClient.invalidateQueries();
      then?.();
    } catch (caught) {
      setActionError(caught instanceof ApiError ? caught.message : 'That did not work. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  function confirmLeave() {
    Alert.alert('Leave this pool?', 'You can join again later if it is still open.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Leave pool',
        style: 'destructive',
        onPress: () => act(() => api.leavePool(poolId), () => router.replace('/')),
      },
    ]);
  }

  function confirmClose() {
    Alert.alert('Close this pool?', 'No one will be able to join or send messages.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Close pool', style: 'destructive', onPress: () => act(() => api.closePool(poolId)) },
    ]);
  }

  async function deletePool() {
    setBusy(true);
    setActionError(null);
    try {
      await api.deletePool(poolId);
      if (router.canDismiss()) router.dismissAll();
      router.replace('/');
      queryClient.removeQueries({ queryKey: ['pool', poolId] });
      await Promise.all(
        ['pools', 'chats', 'notifications', 'cities'].map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
      );
    } catch (caught) {
      setActionError(caught instanceof ApiError ? caught.message : 'Could not delete this pool. Please try again.');
      setBusy(false);
    }
  }

  function confirmDelete() {
    Alert.alert(
      'Delete this pool?',
      `This removes the pool, its chat, reports and files for all ${current.member_count} members. You can’t undo this.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete pool', style: 'destructive', onPress: deletePool },
      ],
    );
  }

  return (
    <SafeAreaView style={styles.screen}>
      <ScreenHeader title="Pool info" />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.summaryCard}>
          <PoolPhoto height={130} pool={current} scrim={false} />
          <View style={styles.summary}>
          <Text style={styles.title}>{current.title}</Text>
          <Text style={styles.meta}>
            {categoryLabels[current.category]} · {current.city} · started by {current.creator_name}
            {days ? ` · ${days}` : ''}
          </Text>
          <View style={styles.progress}>
            <Progress height={8} target={current.target_size} tone={ready ? 'success' : 'primary'} value={current.member_count} />
          </View>
          <Text style={styles.joined}>
            {current.member_count} of {current.target_size} joined
            {ready ? ' · Group ready' : ` · ${buyersToGo(current)} to go`}
          </Text>
          </View>
        </View>

        {pool.photo_urls.length > 0 && (
          <View style={styles.mediaCard}>
            <PoolPhotos pool={current} />
          </View>
        )}
        {pool.document_count > 0 && (
          <View style={styles.mediaCard}>
            <PoolDocuments pool={current} />
          </View>
        )}

        {current.joined && current.status !== 'open' && <PoolOffers poolId={poolId} />}
        {current.joined && current.status !== 'open' && <PoolOutcome poolId={poolId} />}

        <View style={styles.card}>
          <View style={styles.membersHeader}>
            <Text style={styles.heading}>Members · {current.member_count}</Text>
            <Text style={styles.private}>Names only, numbers stay private</Text>
          </View>
          {shown.map((member) => (
            <View key={member.id} style={styles.member}>
              <Avatar name={member.name} />
              <View style={styles.memberText}>
                <Text style={styles.memberName}>
                  {member.name}
                  {member.id === user?.id && <Text style={styles.you}> (you)</Text>}
                </Text>
                <View style={styles.verified}>
                  <BadgeCheck color={colors.success} size={13} />
                  <Text style={styles.verifiedLabel}>
                    Verified phone
                    {member.completed_pools > 0
                      ? `, ${member.completed_pools} ${member.completed_pools === 1 ? 'pool' : 'pools'} completed`
                      : ''}
                  </Text>
                </View>
              </View>
              {member.is_creator && <Pill label="Started pool" style={styles.startedPill} tone="primary" />}
            </View>
          ))}
          {!showAll && members.length > MEMBERS_SHOWN && (
            <Pressable accessibilityRole="button" onPress={() => setShowAll(true)} style={styles.seeAll}>
              <Text style={styles.seeAllLabel}>See all {current.member_count} members</Text>
            </Pressable>
          )}
        </View>

        <View style={styles.settings}>
          {!closed && (
            <Pressable
              accessibilityRole="button"
              onPress={() => Share.share({ message: inviteMessage(current) })}
              style={[styles.setting, styles.settingDivider]}>
              <Share2 color={colors.text} size={20} />
              <Text style={styles.settingLabel}>Share invite link</Text>
              <ChevronRight color={colors.muted} size={18} />
            </Pressable>
          )}
          <View style={styles.setting}>
            <Bell color={colors.text} size={20} />
            <Text style={styles.settingLabel}>Mute this chat</Text>
            <Switch
              accessibilityLabel="Mute this chat"
              disabled={busy}
              onValueChange={(muted) => act(() => api.setMuted(poolId, muted))}
              thumbColor="#FFFFFF"
              trackColor={{ false: colors.border, true: colors.primary }}
              value={current.muted}
            />
          </View>
        </View>

        <ErrorText message={error} />
        {!closed && (
          <>
            {isPoster ? (
              <Button busy={busy} label="Close pool" onPress={confirmClose} variant="outline" />
            ) : (
              <Button busy={busy} label="Leave pool" onPress={confirmLeave} variant="outline" />
            )}
            <Text style={styles.note}>
              {isPoster
                ? 'Closing stops new members and messages. Nothing is owed by anyone.'
                : 'Leaving just removes your interest. Nothing is owed — you were never charged.'}
            </Text>
          </>
        )}
        {isPoster && (
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            hitSlop={8}
            onPress={confirmDelete}
            style={styles.delete}>
            <Text style={styles.deleteLabel}>Delete pool</Text>
          </Pressable>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.canvas, flex: 1 },
  centered: { alignItems: 'center', flex: 1, justifyContent: 'center', padding: 24 },
  content: { gap: 12, padding: 16 },
  card: { backgroundColor: colors.surface, borderRadius: 16, padding: 16 },
  mediaCard: { backgroundColor: colors.surface, borderRadius: 16 },
  summaryCard: { backgroundColor: colors.surface, borderRadius: 16, overflow: 'hidden' },
  summary: { alignItems: 'center', gap: 8, padding: 16 },
  title: { color: colors.text, fontFamily: fonts.heavy, fontSize: 21, letterSpacing: -0.4, textAlign: 'center' },
  meta: { color: colors.muted, fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 19, textAlign: 'center' },
  progress: { alignSelf: 'stretch', flexDirection: 'row', marginTop: 4 },
  joined: { color: colors.text, fontFamily: fonts.medium, fontSize: 13.5 },
  membersHeader: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  heading: { color: colors.text, fontFamily: fonts.bold, fontSize: 16 },
  private: { color: colors.muted, flexShrink: 1, fontFamily: fonts.regular, fontSize: 12 },
  member: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 52 },
  memberText: { flex: 1, gap: 2 },
  memberName: { color: colors.text, fontFamily: fonts.semibold, fontSize: 15 },
  verified: { alignItems: 'center', flexDirection: 'row', gap: 4 },
  verifiedLabel: { color: colors.muted, fontFamily: fonts.regular, fontSize: 12.5 },
  you: { color: colors.muted, fontFamily: fonts.regular },
  startedPill: { alignSelf: 'center' },
  seeAll: { alignItems: 'center', minHeight: 44, justifyContent: 'center' },
  seeAllLabel: { color: colors.primary, fontFamily: fonts.bold, fontSize: 14.5 },
  settings: { backgroundColor: colors.surface, borderRadius: 16, paddingHorizontal: 16 },
  setting: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 54, paddingVertical: 8 },
  settingDivider: { borderBottomColor: colors.border, borderBottomWidth: 1 },
  settingLabel: { color: colors.text, flex: 1, fontFamily: fonts.semibold, fontSize: 15 },
  delete: { alignItems: 'center', minHeight: 44, justifyContent: 'center' },
  deleteLabel: { color: colors.danger, fontFamily: fonts.semibold, fontSize: 15 },
  note: { color: colors.muted, fontFamily: fonts.regular, fontSize: 13, lineHeight: 19, textAlign: 'center' },
});
