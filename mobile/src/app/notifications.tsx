import { Redirect, router } from 'expo-router';
import { Check, Sparkles } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, SectionList, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar, ErrorText, ScreenHeader } from '@/components/ui';
import { api, ApiError, type Notification } from '@/lib/api';
import { dayLabel, isToday, timeAgo } from '@/lib/format';
import { useNotifications, useRefreshOnFocus } from '@/lib/queries';
import { queryClient } from '@/lib/queryClient';
import { useSession } from '@/lib/session';
import { colors, fonts } from '@/lib/theme';

function Bold({ children }: { children: string }) {
  return <Text style={styles.bold}>{children}</Text>;
}

function Sentence({ item }: { item: Notification }) {
  const toGo = item.target_size - item.member_count;
  const pool = <Bold>{item.pool_title}</Bold>;
  switch (item.kind) {
    case 'ready':
      return (
        <>
          {pool} reached its target — {item.member_count} of {item.target_size} buyers.
        </>
      );
    case 'join':
      return (
        <>
          <Bold>{item.actor_name ?? 'Someone'}</Bold> joined {pool}.{toGo > 0 ? ` ${toGo} more to go.` : ''}
        </>
      );
    case 'answer':
      return <>Toli AI answered your question in {pool}.</>;
    case 'nudge':
      return <>Toli AI checked in on {pool}.</>;
    case 'report':
      return <>Toli AI shared a seller report in {pool}.</>;
    case 'mention':
      return (
        <>
          <Bold>{item.actor_name ?? 'Someone'}</Bold> mentioned you in {pool}.
        </>
      );
  }
}

function Icon({ item }: { item: Notification }) {
  if (item.kind === 'ready') {
    return (
      <View style={[styles.icon, styles.iconReady]}>
        <Check color="#FFFFFF" size={20} strokeWidth={3} />
      </View>
    );
  }
  if (item.kind === 'answer' || item.kind === 'nudge' || item.kind === 'report') {
    return (
      <View style={[styles.icon, styles.iconAi]}>
        <Sparkles color="#FFFFFF" size={18} strokeWidth={2} />
      </View>
    );
  }
  return <Avatar name={item.actor_name ?? 'T'} />;
}

export default function Notifications() {
  const { loading, token } = useSession();
  const query = useNotifications();
  const [actionError, setActionError] = useState<string | null>(null);
  const items = query.data ?? [];
  const loaded = query.isSuccess;
  const error =
    actionError ?? (query.error instanceof ApiError ? query.error.message : query.error ? 'Could not load notifications.' : null);

  useRefreshOnFocus(query.refetch);

  if (loading) return null;
  if (!token) return <Redirect href="/sign-in" />;

  async function markAllRead() {
    setActionError(null);
    try {
      await api.markNotificationsRead();
      queryClient.setQueryData<Notification[]>(['notifications'], (current) =>
        current?.map((item) => ({ ...item, unread: false })),
      );
    } catch (caught) {
      setActionError(caught instanceof ApiError ? caught.message : 'Could not mark these as read.');
    }
  }

  const today = items.filter((item) => isToday(item.created_at));
  const earlier = items.filter((item) => !isToday(item.created_at));
  const sections = [
    { title: 'TODAY', data: today },
    { title: 'EARLIER', data: earlier },
  ].filter((section) => section.data.length > 0);

  return (
    <SafeAreaView style={styles.screen}>
      <ScreenHeader
        right={
          <Pressable accessibilityRole="button" hitSlop={8} onPress={markAllRead}>
            <Text style={styles.markRead}>Mark all read</Text>
          </Pressable>
        }
        title="Notifications"
      />
      <ErrorText message={error} />
      <SectionList
        keyExtractor={(item) => String(item.id)}
        ListEmptyComponent={
          loaded ? <Text style={styles.empty}>Joins, mentions and group updates from your pools show up here.</Text> : undefined
        }
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push({ pathname: '/pools/[id]/chat', params: { id: item.pool_id } })}
            style={[styles.row, item.unread && styles.rowUnread]}>
            <Icon item={item} />
            <View style={styles.rowBody}>
              <Text style={styles.sentence}>
                <Sentence item={item} />
              </Text>
              <Text style={styles.time}>
                {isToday(item.created_at) ? `${timeAgo(item.created_at)} ago` : dayLabel(item.created_at)}
              </Text>
            </View>
            {item.unread && <View style={styles.dot} />}
          </Pressable>
        )}
        renderSectionHeader={({ section }) => <Text style={styles.section}>{section.title}</Text>}
        sections={sections}
        stickySectionHeadersEnabled={false}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1 },
  markRead: { color: colors.primary, fontFamily: fonts.semibold, fontSize: 14 },
  section: {
    color: colors.muted,
    fontFamily: fonts.semibold,
    fontSize: 12,
    letterSpacing: 1,
    paddingBottom: 8,
    paddingHorizontal: 16,
    paddingTop: 18,
  },
  row: { flexDirection: 'row', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  rowUnread: { backgroundColor: '#FEF7F7' },
  rowBody: { flex: 1, gap: 4 },
  sentence: { color: colors.text, fontFamily: fonts.regular, fontSize: 14.5, lineHeight: 21 },
  bold: { fontFamily: fonts.bold },
  time: { color: colors.muted, fontFamily: fonts.regular, fontSize: 12.5 },
  dot: { backgroundColor: colors.primary, borderRadius: 4, height: 8, marginTop: 6, width: 8 },
  icon: { alignItems: 'center', borderRadius: 20, height: 40, justifyContent: 'center', width: 40 },
  iconReady: { backgroundColor: colors.success },
  iconAi: { backgroundColor: colors.ink },
  empty: {
    color: colors.muted,
    fontFamily: fonts.regular,
    fontSize: 15,
    lineHeight: 22,
    padding: 32,
    textAlign: 'center',
  },
});
