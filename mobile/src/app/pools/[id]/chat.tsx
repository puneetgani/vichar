import { Redirect, router, useFocusEffect } from 'expo-router';
import { Check, ChevronLeft, Send, UserPlus } from 'lucide-react-native';
import { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  FlatList,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  Share,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { Bubble, EventPill, NudgeCard, OfferCard, ReadyCard, ReportCard, SellerDraft } from '@/components/chatCards';
import { chatStyles as styles } from '@/components/chatStyles';
import { NotFoundView } from '@/components/notFound';
import { ErrorText, PoolThumb, Progress } from '@/components/ui';
import { api, ApiError, isNotFound, type Message, type Pool } from '@/lib/api';
import { buyersToGo, dayLabel, daysLeftLabel, inviteMessage } from '@/lib/format';
import { keyboardBehavior } from '@/lib/platform';
import { useSession } from '@/lib/session';
import { useIdParam } from '@/lib/params';
import { colors } from '@/lib/theme';

const POLL_INTERVAL_MS = 3000;
const PAGE_SIZE = 50;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const QUIET_DAYS = 2;

export default function PoolChat() {
  const poolId = useIdParam('id');
  const { loading, token, user } = useSession();
  const insets = useSafeAreaInsets();

  const [pool, setPool] = useState<Pool | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const lastId = useRef(0);
  const lastRead = useRef(0);
  const list = useRef<FlatList<Message>>(null);
  const [hasOlder, setHasOlder] = useState(true);
  const loadingOlder = useRef(false);
  const keepPosition = useRef(false);

  const addMessages = useCallback((incoming: Message[]) => {
    if (incoming.length === 0) return;
    setMessages((current) => {
      const known = new Set(current.map((message) => message.id));
      return [...current, ...incoming.filter((message) => !known.has(message.id))];
    });
    lastId.current = Math.max(lastId.current, ...incoming.map((message) => message.id));
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (!token) return;
      let polling = false;
      async function poll() {
        // Timers can keep running in the background on Android.
        if (polling || !poolId || AppState.currentState !== 'active') return;
        polling = true;
        try {
          const latest = await api.getPool(poolId);
          setPool(latest);
          setLoadError(null);
          if (!latest.joined) return;
          const firstLoad = lastId.current === 0;
          const incoming = await api.listMessages(
            poolId,
            firstLoad ? { limit: PAGE_SIZE } : { afterId: lastId.current },
          );
          if (firstLoad && incoming.length < PAGE_SIZE) setHasOlder(false);
          addMessages(incoming);
          if (lastId.current > lastRead.current) {
            await api.markRead(poolId, lastId.current);
            lastRead.current = lastId.current;
          }
        } catch (caught) {
          // Later polls retry, so a dropped connection only shows while nothing has loaded.
          setMissing(isNotFound(caught));
          setLoadError(caught instanceof ApiError ? caught.message : 'Could not load this chat.');
        } finally {
          polling = false;
        }
      }
      poll();
      const timer = setInterval(poll, POLL_INTERVAL_MS);
      return () => clearInterval(timer);
    }, [addMessages, poolId, token]),
  );

  if (!poolId || missing) return <NotFoundView />;
  if (loading) return null;
  if (!token) return <Redirect href="/sign-in" />;

  if (!pool) {
    return (
      <View style={styles.centered}>
        {loadError ? <ErrorText message={loadError} /> : <ActivityIndicator color={colors.primary} />}
      </View>
    );
  }

  if (!pool.joined) return <Redirect href={{ pathname: '/pools/[id]', params: { id: poolId } }} />;

  const current = pool;
  const isPoster = current.creator_id === user?.id;
  const ready = current.status === 'ready';
  const closed = current.status === 'closed';
  const lastReadyId = [...messages].reverse().find((message) => message.kind === 'ready')?.id;
  const days = daysLeftLabel(current.deadline);

  // Runs on layout too: the list can shrink after its messages render, which pushes
  // the newest one out of view. FlatList's own scrollToEnd estimates from measured
  // rows, so this uses the native scroll view.
  function scrollToLatest() {
    if (keepPosition.current) {
      keepPosition.current = false;
      return;
    }
    list.current?.getNativeScrollRef()?.scrollToEnd({ animated: true });
  }

  async function sendBody(text: string) {
    const body = text.trim();
    if (!body) return;
    setSending(true);
    setError(null);
    try {
      addMessages([await api.postMessage(poolId, body)]);
      setDraft('');
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Message not sent.');
    } finally {
      setSending(false);
    }
  }

  async function loadOlder() {
    const oldest = messages[0];
    if (!hasOlder || !oldest || loadingOlder.current) return;
    loadingOlder.current = true;
    try {
      const older = await api.listMessages(poolId, { beforeId: oldest.id, limit: PAGE_SIZE });
      if (older.length < PAGE_SIZE) setHasOlder(false);
      keepPosition.current = older.length > 0;
      setMessages((current) => [...older, ...current]);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Could not load older messages.');
    } finally {
      loadingOlder.current = false;
    }
  }

  async function startReport() {
    setError(null);
    try {
      await api.startReport(poolId);
      addMessages(await api.listMessages(poolId, { afterId: lastId.current }));
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Could not start the research.');
    }
  }

  function back() {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }

  function openInfo() {
    router.push({ pathname: '/pools/[id]/info', params: { id: poolId } });
  }

  function renderMessage({ item, index }: { item: Message; index: number }) {
    const previous = messages[index - 1];
    const quietDays = previous
      ? Math.floor((new Date(item.created_at).getTime() - new Date(previous.created_at).getTime()) / MS_PER_DAY)
      : 0;
    const quiet = quietDays >= QUIET_DAYS && <EventPill label={`No messages for ${quietDays} days`} />;

    if (item.kind === 'join') {
      const own = item.user_id === user?.id;
      return (
        <>
          {quiet}
          <EventPill label={`${own ? 'You joined the pool' : item.body} · ${dayLabel(item.created_at)}`} />
        </>
      );
    }
    if (item.kind === 'ready') {
      return (
        <>
          {quiet}
          <ReadyCard message={item} />
          {isPoster && ready && item.id === lastReadyId && (
            <SellerDraft memberCount={current.member_count} poolId={poolId} />
          )}
        </>
      );
    }
    if (item.kind === 'report') {
      return (
        <>
          {quiet}
          <ReportCard message={item} poolId={poolId} />
        </>
      );
    }
    if (item.kind === 'offer') {
      return (
        <>
          {quiet}
          <OfferCard message={item} poolId={poolId} />
        </>
      );
    }
    if (item.kind === 'nudge') {
      return (
        <>
          {quiet}
          <NudgeCard message={item} onAsk={sendBody} pool={current} />
        </>
      );
    }
    return (
      <>
        {quiet}
        <Bubble message={item} own={item.user_id === user?.id} />
      </>
    );
  }

  const status = ready
    ? `${current.member_count}/${current.target_size} · Group ready`
    : `${current.member_count}/${current.target_size} · ${days ?? `${buyersToGo(current)} to go`}`;

  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <KeyboardAvoidingView behavior={keyboardBehavior} style={styles.screen}>
        <View style={styles.header}>
          <Pressable accessibilityLabel="Back" accessibilityRole="button" hitSlop={10} onPress={back}>
            <ChevronLeft color={colors.text} size={26} />
          </Pressable>
          <Pressable
            accessibilityLabel={`${current.title}, pool info`}
            accessibilityRole="button"
            onPress={openInfo}
            style={styles.headerInfo}>
            <PoolThumb pool={current} size={40} />
            <View style={styles.headerText}>
              <Text numberOfLines={1} style={styles.headerTitle}>
                {current.title}
              </Text>
              <Text numberOfLines={1} style={styles.headerMeta}>
                {current.member_count} members · {isPoster ? 'You started this pool' : current.city}
              </Text>
            </View>
          </Pressable>
          <Pressable
            accessibilityLabel="Invite people"
            accessibilityRole="button"
            hitSlop={10}
            onPress={() => Share.share({ message: inviteMessage(current) })}>
            <UserPlus color={colors.text} size={22} />
          </Pressable>
        </View>
        <View style={styles.status}>
          <Progress target={current.target_size} tone={ready ? 'success' : 'primary'} value={current.member_count} />
          <Text style={[styles.statusLabel, ready && styles.statusReady]}>{status}</Text>
        </View>

        <FlatList
          contentContainerStyle={styles.messages}
          data={messages}
          keyExtractor={(message) => String(message.id)}
          keyboardShouldPersistTaps="handled"
          maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
          onStartReached={loadOlder}
          onContentSizeChange={scrollToLatest}
          onLayout={scrollToLatest}
          ref={list}
          renderItem={renderMessage}
          style={styles.list}
        />

        {!!error && (
          <View style={styles.error}>
            <ErrorText message={error} />
          </View>
        )}
        {closed ? (
          <Text style={[styles.closed, { paddingBottom: Math.max(insets.bottom, 12) }]}>
            This pool is closed. You can still read the chat.
          </Text>
        ) : (
          <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 10) }]}>
            <ScrollView
              contentContainerStyle={styles.suggestions}
              horizontal
              keyboardShouldPersistTaps="handled"
              showsHorizontalScrollIndicator={false}>
              <Pressable accessibilityRole="button" onPress={startReport} style={[styles.suggestion, styles.research]}>
                <Text style={[styles.suggestionLabel, styles.researchLabel]}>Research sellers</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push({ pathname: '/coach', params: { poolId } })}
                style={styles.suggestion}>
                <Text style={styles.suggestionLabel}>Coach me</Text>
              </Pressable>
              {['Compare variants', 'Summarise chat'].map((label) => (
                <Pressable
                  accessibilityRole="button"
                  key={label}
                  onPress={() => setDraft(`@ai ${label.toLowerCase()}`)}
                  style={styles.suggestion}>
                  <Text style={styles.suggestionLabel}>@ai {label}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <View style={styles.composer}>
              <TextInput
                accessibilityLabel="Message"
                maxLength={2000}
                multiline
                onChangeText={setDraft}
                placeholder="Message, or type @ai for help"
                placeholderTextColor={colors.muted}
                style={styles.input}
                value={draft}
              />
              <Pressable
                accessibilityLabel="Send"
                accessibilityRole="button"
                disabled={sending || !draft.trim()}
                onPress={() => sendBody(draft)}
                style={[styles.send, (sending || !draft.trim()) && styles.sendDisabled]}>
                {sending ? <Check color="#FFFFFF" size={20} /> : <Send color="#FFFFFF" size={20} />}
              </Pressable>
            </View>
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
