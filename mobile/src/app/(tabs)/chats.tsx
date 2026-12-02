import { router } from 'expo-router';
import { Search } from 'lucide-react-native';
import { memo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, ErrorText, Pill, PoolThumb } from '@/components/ui';
import { ApiError, type Chat, type Message } from '@/lib/api';
import { daysLeftLabel, timeAgo } from '@/lib/format';
import { useChats, useRefreshOnFocus } from '@/lib/queries';
import { colors, fonts } from '@/lib/theme';

function preview(message: Message | null) {
  if (!message) return { author: null, body: 'No messages yet' };
  if (message.kind === 'join') return { author: null, body: message.body };
  return { author: message.author_name, body: message.body.replace(/\s+/g, ' ') };
}

const ChatRow = memo(function ChatRow({ chat }: { chat: Chat }) {
  const { pool, last_message: last, unread_count: unread } = chat;
  const { author, body } = preview(last);
  const ready = pool.status === 'ready';
  const days = daysLeftLabel(pool.deadline);
  return (
    <Pressable
      accessibilityLabel={`${pool.title}, ${unread} unread`}
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/pools/[id]/chat', params: { id: pool.id } })}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <PoolThumb pool={pool} size={60} />
      <View style={styles.rowBody}>
        <View style={styles.rowTop}>
          <Text numberOfLines={1} style={styles.rowTitle}>
            {pool.title}
          </Text>
          {last && (
            <Text style={[styles.rowTime, unread > 0 && styles.rowTimeUnread]}>{timeAgo(last.created_at)}</Text>
          )}
        </View>
        <View style={styles.rowMiddle}>
          <Text numberOfLines={1} style={styles.rowPreview}>
            {author && <Text style={last?.is_ai ? styles.aiAuthor : undefined}>{author}: </Text>}
            {body}
          </Text>
          {unread > 0 && (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{unread}</Text>
            </View>
          )}
        </View>
        {ready ? (
          <Pill checked={false} label={`Group ready · ${pool.member_count}/${pool.target_size}`} tone="success" />
        ) : (
          <Text style={styles.rowMeta}>
            {pool.member_count}/{pool.target_size} joined{days ? ` · ${days}` : ''}
          </Text>
        )}
      </View>
    </Pressable>
  );
});

const renderChat = ({ item }: { item: Chat }) => <ChatRow chat={item} />;

export default function Chats() {
  const chatsQuery = useChats();
  const [search, setSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const chats = chatsQuery.data ?? [];
  const error = chatsQuery.isError
    ? chatsQuery.error instanceof ApiError
      ? chatsQuery.error.message
      : 'Could not load your chats.'
    : null;

  useRefreshOnFocus(chatsQuery.refetch);

  async function refresh() {
    setRefreshing(true);
    await chatsQuery.refetch();
    setRefreshing(false);
  }

  const term = search.trim().toLowerCase();
  const shown = term ? chats.filter((chat) => chat.pool.title.toLowerCase().includes(term)) : chats;

  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <FlatList
        contentContainerStyle={styles.content}
        data={shown}
        keyExtractor={(chat) => String(chat.pool.id)}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View style={styles.header}>
            <Text accessibilityRole="header" style={styles.title}>
              Chats
            </Text>
            <View style={styles.search}>
              <Search color={colors.muted} size={20} />
              <TextInput
                accessibilityLabel="Search your pool chats"
                onChangeText={setSearch}
                placeholder="Search your pool chats"
                placeholderTextColor={colors.muted}
                style={styles.searchInput}
                value={search}
              />
            </View>
            <ErrorText message={error} />
          </View>
        }
        ListFooterComponent={
          <View style={styles.more}>
            <Text style={styles.moreText}>Want more groups? Join a pool to chat with its buyers.</Text>
            <Button compact label="Find pools" onPress={() => router.navigate('/')} variant="outline" />
          </View>
        }
        refreshControl={<RefreshControl onRefresh={refresh} refreshing={refreshing} />}
        renderItem={renderChat}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1 },
  content: { padding: 16 },
  header: { gap: 14, marginBottom: 8 },
  title: { color: colors.text, fontFamily: fonts.heavy, fontSize: 28, letterSpacing: -0.5 },
  search: {
    alignItems: 'center',
    backgroundColor: colors.canvas,
    borderRadius: 12,
    flexDirection: 'row',
    gap: 10,
    minHeight: 46,
    paddingHorizontal: 12,
  },
  searchInput: { color: colors.text, flex: 1, fontFamily: fonts.regular, fontSize: 16, minHeight: 44 },
  row: {
    borderBottomColor: colors.border,
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 14,
  },
  pressed: { opacity: 0.7 },
  rowBody: { flex: 1, gap: 3 },
  rowTop: { alignItems: 'baseline', flexDirection: 'row', gap: 8 },
  rowTitle: { color: colors.text, flex: 1, fontFamily: fonts.bold, fontSize: 15.5 },
  rowTime: { color: colors.muted, fontFamily: fonts.regular, fontSize: 12.5 },
  rowTimeUnread: { color: colors.primary, fontFamily: fonts.bold },
  rowMiddle: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  rowPreview: { color: colors.muted, flex: 1, fontFamily: fonts.regular, fontSize: 14 },
  aiAuthor: { color: colors.primary, fontFamily: fonts.semibold },
  badge: {
    alignItems: 'center',
    backgroundColor: colors.primary,
    borderRadius: 11,
    height: 22,
    justifyContent: 'center',
    minWidth: 22,
    paddingHorizontal: 5,
  },
  badgeText: { color: '#FFFFFF', fontFamily: fonts.bold, fontSize: 12 },
  rowMeta: { color: colors.muted, fontFamily: fonts.regular, fontSize: 12.5 },
  more: {
    alignItems: 'center',
    backgroundColor: colors.canvas,
    borderRadius: 14,
    flexDirection: 'row',
    gap: 12,
    marginTop: 18,
    padding: 14,
  },
  moreText: { color: colors.text, flex: 1, fontFamily: fonts.regular, fontSize: 14, lineHeight: 20 },
});
