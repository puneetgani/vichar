import Constants from 'expo-constants';
import { router } from 'expo-router';
import { ChevronRight, CircleHelp, Lock, type LucideIcon, Shield, Store, Users } from 'lucide-react-native';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar, Button, ErrorText } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { maskPhone } from '@/lib/format';
import { useChats, useRefreshOnFocus } from '@/lib/queries';
import { queryClient } from '@/lib/queryClient';
import { useSession } from '@/lib/session';
import { colors, fonts } from '@/lib/theme';

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function Row({ icon: Icon, label, onPress, last }: { icon: LucideIcon; label: string; onPress: () => void; last?: boolean }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={[styles.row, !last && styles.rowDivider]}>
      <View style={styles.rowIcon}>
        <Icon color={colors.text} size={18} strokeWidth={1.9} />
      </View>
      <Text style={styles.rowLabel}>{label}</Text>
      <ChevronRight color={colors.muted} size={18} />
    </Pressable>
  );
}

export default function Profile() {
  const { user, setUser, signOut } = useSession();
  const chatsQuery = useChats();
  const chats = chatsQuery.data ?? [];
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [saveError, setError] = useState<string | null>(null);
  const error =
    saveError ?? (chatsQuery.error instanceof ApiError ? chatsQuery.error.message : chatsQuery.error ? 'Could not load your pools.' : null);

  useRefreshOnFocus(chatsQuery.refetch);

  function startEditing() {
    setName(user?.name ?? '');
    setEditing(true);
  }

  async function saveName() {
    setBusy(true);
    setError(null);
    try {
      setUser(await api.updateMe(name.trim()));
      setEditing(false);
      await queryClient.invalidateQueries();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Could not save your name.');
    } finally {
      setBusy(false);
    }
  }

  function confirmLogOut() {
    Alert.alert('Log out?', 'You can log back in with your phone number.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Log out', style: 'destructive', onPress: signOut },
    ]);
  }

  function confirmLogOutEverywhere() {
    Alert.alert('Log out on all devices?', 'You’ll need your phone number to log back in on each one.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Log out everywhere',
        style: 'destructive',
        onPress: async () => {
          setError(null);
          try {
            await api.logoutEverywhere();
            await signOut();
          } catch (caught) {
            setError(caught instanceof ApiError ? caught.message : 'Could not log out everywhere.');
          }
        },
      },
    ]);
  }

  const started = chats.filter((chat) => chat.pool.creator_id === user?.id).length;
  const ready = chats.filter((chat) => chat.pool.status === 'ready').length;

  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text accessibilityRole="header" style={styles.title}>
          Profile
        </Text>

        <View style={styles.card}>
          <View style={styles.identity}>
            <Avatar color={colors.ink} name={user?.name || 'T'} size={60} />
            {editing ? (
              <TextInput
                accessibilityLabel="Your name"
                autoFocus
                maxLength={80}
                onChangeText={setName}
                style={styles.nameInput}
                value={name}
              />
            ) : (
              <View style={styles.identityText}>
                <Text numberOfLines={1} style={styles.name}>
                  {user?.name}
                </Text>
                <View style={styles.phoneRow}>
                  <Lock color={colors.muted} size={12} />
                  <Text style={styles.phone}>{user ? maskPhone(user.phone) : ''} · only you see this</Text>
                </View>
              </View>
            )}
            <Button
              busy={busy}
              compact
              disabled={editing && !name.trim()}
              label={editing ? 'Save' : 'Edit'}
              onPress={editing ? saveName : startEditing}
              variant="secondary"
            />
          </View>
          <ErrorText message={error} />
          <View style={styles.stats}>
            <Stat label="Pools joined" value={chats.length} />
            <View style={styles.statDivider} />
            <Stat label="Started" value={started} />
            <View style={styles.statDivider} />
            <Stat label="Groups ready" value={ready} />
          </View>
        </View>

        <View style={styles.list}>
          <Row icon={Users} label="My pools" onPress={() => router.navigate('/my-pools')} />
          <Row icon={Store} label="For sellers" onPress={() => router.push('/seller')} />
          <Row icon={CircleHelp} label="How Toli works" onPress={() => router.push('/how-it-works')} />
          <Row icon={Shield} label="Privacy & terms" last onPress={() => router.push('/privacy')} />
        </View>

        <Button label="Log out" onPress={confirmLogOut} variant="outline" />
        <Pressable accessibilityRole="button" hitSlop={8} onPress={confirmLogOutEverywhere} style={styles.everywhere}>
          <Text style={styles.everywhereLabel}>Log out on all devices</Text>
        </Pressable>
        <Text style={styles.version}>Toli · version {Constants.expoConfig?.version}</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.canvas, flex: 1 },
  content: { gap: 14, padding: 16 },
  title: { color: colors.text, fontFamily: fonts.heavy, fontSize: 28, letterSpacing: -0.5 },
  card: { backgroundColor: colors.surface, borderRadius: 16, gap: 14, padding: 16 },
  identity: { alignItems: 'center', flexDirection: 'row', gap: 12 },
  identityText: { flex: 1, gap: 3 },
  name: { color: colors.text, fontFamily: fonts.heavy, fontSize: 21, letterSpacing: -0.4 },
  nameInput: {
    borderBottomColor: colors.primary,
    borderBottomWidth: 1.5,
    color: colors.text,
    flex: 1,
    fontFamily: fonts.bold,
    fontSize: 19,
    minHeight: 40,
  },
  phoneRow: { alignItems: 'center', flexDirection: 'row', gap: 4 },
  phone: { color: colors.muted, flexShrink: 1, fontFamily: fonts.regular, fontSize: 12.5 },
  stats: { borderTopColor: colors.border, borderTopWidth: 1, flexDirection: 'row', paddingTop: 14 },
  stat: { alignItems: 'center', flex: 1, gap: 4 },
  statDivider: { backgroundColor: colors.border, marginVertical: 4, width: 1 },
  statValue: { color: colors.text, fontFamily: fonts.heavy, fontSize: 22 },
  statLabel: { color: colors.muted, fontFamily: fonts.medium, fontSize: 12.5 },
  list: { backgroundColor: colors.surface, borderRadius: 16, paddingHorizontal: 16 },
  row: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 60 },
  rowDivider: { borderBottomColor: colors.canvas, borderBottomWidth: 1 },
  rowIcon: {
    alignItems: 'center',
    backgroundColor: colors.canvas,
    borderRadius: 18,
    height: 36,
    justifyContent: 'center',
    width: 36,
  },
  rowLabel: { color: colors.text, flex: 1, fontFamily: fonts.semibold, fontSize: 15 },
  everywhere: { alignItems: 'center', minHeight: 40, justifyContent: 'center' },
  everywhereLabel: { color: colors.muted, fontFamily: fonts.medium, fontSize: 14 },
  version: { color: colors.muted, fontFamily: fonts.regular, fontSize: 12.5, textAlign: 'center' },
});
