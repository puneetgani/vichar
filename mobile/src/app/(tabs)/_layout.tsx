import { Redirect, router, Tabs } from 'expo-router';
import { House, IndianRupee, type LucideIcon, MessageSquare, Plus, User } from 'lucide-react-native';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useSession } from '@/lib/session';
import { colors, fonts, shadows } from '@/lib/theme';

type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

const tabs: Record<string, { label: string; icon: LucideIcon }> = {
  index: { label: 'Explore', icon: House },
  prices: { label: 'Prices', icon: IndianRupee },
  chats: { label: 'Chats', icon: MessageSquare },
  profile: { label: 'Profile', icon: User },
};

function TabBar({ state }: TabBarProps) {
  const insets = useSafeAreaInsets();

  function renderTab(name: string) {
    const index = state.routes.findIndex((route) => route.name === name);
    const focused = state.index === index;
    const { label, icon: Icon } = tabs[name];
    const tint = focused ? colors.primary : colors.muted;
    return (
      <Pressable
        accessibilityLabel={label}
        accessibilityRole="tab"
        accessibilityState={{ selected: focused }}
        key={name}
        onPress={() => router.navigate(name === 'index' ? '/' : (`/${name}` as never))}
        style={styles.tab}>
        <View style={[styles.indicator, focused && styles.indicatorActive]} />
        <Icon color={tint} fill={focused && name !== 'prices' ? colors.primary : 'none'} size={22} strokeWidth={focused ? 2 : 1.7} />
        <Text style={[styles.label, { color: tint }, focused && styles.labelActive]}>{label}</Text>
      </Pressable>
    );
  }

  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 8) }]}>
      {renderTab('index')}
      {renderTab('prices')}
      <View style={styles.startSlot}>
        <Pressable
          accessibilityLabel="Start a pool"
          accessibilityRole="button"
          onPress={() => router.push('/create')}
          style={({ pressed }) => [styles.start, pressed && styles.startPressed]}>
          <Plus color={colors.primaryText} size={26} strokeWidth={2.6} />
        </Pressable>
      </View>
      {renderTab('chats')}
      {renderTab('profile')}
    </View>
  );
}

export default function TabsLayout() {
  const { loading, token, user } = useSession();

  if (loading) return null;
  if (!token) return <Redirect href="/sign-in" />;
  if (user && !user.name) return <Redirect href={{ pathname: '/sign-in', params: { step: 'name' } }} />;

  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <TabBar {...props} />}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="prices" />
      <Tabs.Screen name="my-pools" />
      <Tabs.Screen name="chats" />
      <Tabs.Screen name="profile" />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  bar: { backgroundColor: colors.surface, boxShadow: shadows.raised, flexDirection: 'row' },
  tab: { alignItems: 'center', flex: 1, gap: 3, minHeight: 56, paddingBottom: 4 },
  indicator: {
    backgroundColor: 'transparent',
    borderBottomLeftRadius: 3,
    borderBottomRightRadius: 3,
    height: 3,
    marginBottom: 7,
    width: 44,
  },
  indicatorActive: { backgroundColor: colors.primary },
  label: { fontFamily: fonts.medium, fontSize: 11.5 },
  labelActive: { fontFamily: fonts.semibold },
  startSlot: { alignItems: 'center', flex: 1 },
  start: {
    alignItems: 'center',
    backgroundColor: colors.primary,
    borderColor: colors.surface,
    borderRadius: 29,
    borderWidth: 3,
    boxShadow: '0 4px 12px rgba(226, 55, 68, 0.32)',
    height: 58,
    justifyContent: 'center',
    marginTop: -20,
    width: 58,
  },
  startPressed: { opacity: 0.85 },
});
