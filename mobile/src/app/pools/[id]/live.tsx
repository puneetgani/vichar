import * as Clipboard from 'expo-clipboard';
import * as Linking from 'expo-linking';
import { router, useLocalSearchParams } from 'expo-router';
import { Check, Copy, Share2, X } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { NotFoundView } from '@/components/notFound';
import { Button, ErrorText, PoolThumb } from '@/components/ui';
import { ApiError, isNotFound } from '@/lib/api';
import { daysLeft, inviteMessage, shareLink, whatsappUrl } from '@/lib/format';
import { useIdParam } from '@/lib/params';
import { usePool } from '@/lib/queries';
import { colors, fonts, shadows } from '@/lib/theme';

export default function PoolLive() {
  const { failed, reason } = useLocalSearchParams<{ failed?: string; reason?: string }>();
  const poolId = useIdParam('id');
  const poolQuery = usePool(poolId);
  const [copied, setCopied] = useState(false);
  const pool = poolQuery.data;
  const error = poolQuery.error instanceof ApiError ? poolQuery.error.message : poolQuery.error ? 'Could not load this pool.' : null;

  if (!poolId || isNotFound(poolQuery.error)) return <NotFoundView />;

  function goToPool() {
    router.replace({ pathname: '/pools/[id]/chat', params: { id: poolId } });
  }

  if (!pool) {
    return (
      <View style={styles.centered}>
        {error ? <ErrorText message={error} /> : <ActivityIndicator color={colors.primary} />}
      </View>
    );
  }

  const days = daysLeft(pool.deadline);
  const message = inviteMessage(pool);
  const link = shareLink(pool);

  async function copy() {
    await Clipboard.setStringAsync(link);
    setCopied(true);
  }

  return (
    <SafeAreaView style={styles.screen}>
      <Pressable
        accessibilityLabel="Close"
        accessibilityRole="button"
        hitSlop={10}
        onPress={() => router.replace('/')}
        style={styles.close}>
        <X color={colors.text} size={24} />
      </Pressable>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.check}>
          <Check color="#FFFFFF" size={34} strokeWidth={3} />
        </View>
        <Text accessibilityRole="header" style={styles.title}>
          Your pool is live
        </Text>
        <Text style={styles.text}>
          It’s visible to everyone on Toli. Share it with friends, neighbours or your society group to fill it faster.
        </Text>
        <View style={styles.summary}>
          <PoolThumb pool={pool} size={56} />
          <View style={styles.summaryText}>
            <Text style={styles.summaryTitle}>{pool.title}</Text>
            <Text style={styles.summaryMeta}>
              {pool.city} · {pool.member_count} of {pool.target_size} joined
              {days ? ` · ${days} days to fill` : ''}
            </Text>
          </View>
        </View>
        {!!failed && (
          <Text style={styles.warning}>
            {failed === '1' ? '1 file' : `${failed} files`} didn’t upload. The pool is live without them.
            {reason ? ` ${reason}` : ''}
          </Text>
        )}
        <View style={styles.preview}>
          <Text style={styles.previewLabel}>MESSAGE PREVIEW</Text>
          <Text style={styles.previewBody}>{message.slice(0, message.length - link.length).trimEnd()}</Text>
          <Text numberOfLines={1} style={styles.previewLink}>
            {link}
          </Text>
        </View>
      </ScrollView>
      <View style={styles.footer}>
        <Button label="Share on WhatsApp" onPress={() => Linking.openURL(whatsappUrl(message))} />
        <Button icon={Share2} label="Share another way" onPress={() => Share.share({ message })} variant="secondary" />
        <View style={styles.row}>
          <View style={styles.half}>
            <Button icon={Copy} label={copied ? 'Copied' : 'Copy link'} onPress={copy} variant="secondary" />
          </View>
          <View style={styles.half}>
            <Button label="Go to pool" onPress={goToPool} variant="secondary" />
          </View>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1 },
  centered: { alignItems: 'center', flex: 1, justifyContent: 'center', padding: 24 },
  close: { alignSelf: 'flex-end', padding: 16 },
  content: { alignItems: 'center', gap: 14, paddingHorizontal: 20 },
  check: {
    alignItems: 'center',
    backgroundColor: colors.success,
    borderRadius: 36,
    height: 72,
    justifyContent: 'center',
    width: 72,
  },
  title: { color: colors.text, fontFamily: fonts.heavy, fontSize: 28, letterSpacing: -0.5 },
  text: { color: colors.text, fontFamily: fonts.regular, fontSize: 15.5, lineHeight: 23, textAlign: 'center' },
  summary: {
    alignItems: 'center',
    alignSelf: 'stretch',
    backgroundColor: colors.surface,
    borderRadius: 14,
    boxShadow: shadows.card,
    flexDirection: 'row',
    gap: 12,
    marginTop: 8,
    padding: 12,
  },
  summaryText: { flex: 1, gap: 2 },
  summaryTitle: { color: colors.text, fontFamily: fonts.bold, fontSize: 15.5 },
  summaryMeta: { color: colors.muted, fontFamily: fonts.regular, fontSize: 13 },
  preview: { alignSelf: 'stretch', backgroundColor: colors.canvas, borderRadius: 14, gap: 8, padding: 14 },
  warning: { alignSelf: 'stretch', color: colors.danger, fontFamily: fonts.medium, fontSize: 14, lineHeight: 19 },
  previewLabel: { color: colors.muted, fontFamily: fonts.semibold, fontSize: 11.5, letterSpacing: 1.2 },
  previewBody: { color: colors.text, fontFamily: fonts.regular, fontSize: 14.5, lineHeight: 21 },
  previewLink: { color: colors.primary, fontFamily: fonts.semibold, fontSize: 14 },
  footer: { gap: 10, padding: 16 },
  row: { flexDirection: 'row', gap: 10 },
  half: { flex: 1 },
});
