import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { ShieldCheck } from 'lucide-react-native';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, ErrorText, Field, PhoneField, Progress, ScreenHeader } from '@/components/ui';
import { api, ApiError, type PoolPreview } from '@/lib/api';
import { daysLeftLabel, maskPhone } from '@/lib/format';
import { parseShareCode } from '@/lib/params';
import { heroPhoto, photoFor } from '@/lib/photos';
import { keyboardBehavior } from '@/lib/platform';
import { useSession } from '@/lib/session';
import { colors, fonts } from '@/lib/theme';

type Step = 'phone' | 'code' | 'name';

const CODE_LENGTH = 6;
const RESEND_SECONDS = 30;

function errorMessage(error: unknown) {
  return error instanceof ApiError ? error.message : 'Something went wrong. Please try again.';
}

function CodeBoxes({ value, onChange }: { value: string; onChange: (code: string) => void }) {
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  return (
    <Pressable accessibilityLabel="One-time code" onPress={() => input.current?.focus()} style={styles.codeRow}>
      {Array.from({ length: CODE_LENGTH }, (_, index) => {
        const current = index === value.length;
        const filled = index < value.length;
        return (
          <View key={index} style={[styles.codeBox, filled && styles.codeBoxFilled, current && styles.codeBoxCurrent]}>
            <Text style={styles.codeDigit}>{value[index] ?? ''}</Text>
          </View>
        );
      })}
      <TextInput
        accessibilityLabel="One-time code"
        autoComplete="sms-otp"
        autoFocus
        caretHidden
        keyboardType="number-pad"
        maxLength={CODE_LENGTH}
        onChangeText={(text) => onChange(text.replace(/\D/g, ''))}
        ref={input}
        style={styles.codeInput}
        textContentType="oneTimeCode"
        value={value}
      />
    </Pressable>
  );
}

export default function SignIn() {
  const params = useLocalSearchParams();
  const shareCode = parseShareCode(params.code);
  const { signIn, setUser, user } = useSession();
  const insets = useSafeAreaInsets();

  const [step, setStep] = useState<Step>(params.step === 'name' ? 'name' : 'phone');
  const [digits, setDigits] = useState('');
  const [otp, setOtp] = useState('');
  const [name, setName] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(RESEND_SECONDS);
  const [preview, setPreview] = useState<PoolPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!shareCode) return;
    api.previewPool(shareCode).then(setPreview).catch(() => setPreview(null));
  }, [shareCode]);

  useEffect(() => {
    if (step !== 'code' || secondsLeft === 0) return;
    const timer = setTimeout(() => setSecondsLeft(secondsLeft - 1), 1000);
    return () => clearTimeout(timer);
  }, [secondsLeft, step]);

  const phone = `+91${digits}`;

  function finish() {
    // Clear sign-in from the stack so Back leads home, not to this screen.
    if (router.canDismiss()) router.dismissAll();
    router.replace('/');
    if (preview) router.push({ pathname: '/pools/[id]', params: { id: preview.id } });
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  const sendCode = () =>
    run(async () => {
      await api.requestOtp(phone);
      setSecondsLeft(RESEND_SECONDS);
      setStep('code');
    });

  const verify = () =>
    run(async () => {
      const { access_token } = await api.verifyOtp(phone, otp);
      const me = await signIn(access_token);
      if (me.name) finish();
      else setStep('name');
    });

  const saveName = () =>
    run(async () => {
      setUser(await api.updateMe(name.trim()));
      finish();
    });

  if (step === 'code') {
    const seconds = String(secondsLeft).padStart(2, '0');
    return (
      <SafeAreaView style={styles.plain}>
        <KeyboardAvoidingView behavior={keyboardBehavior} style={styles.plain}>
          <View style={styles.bareHeader}>
            <ScreenHeader onBack={() => setStep('phone')} />
          </View>
          <View style={styles.stepBody}>
            <Text accessibilityRole="header" style={styles.stepTitle}>
              Enter the code
            </Text>
            <Text style={styles.stepText}>
              We sent a {CODE_LENGTH}-digit code to <Text style={styles.strong}>{maskPhone(phone)}</Text>.{' '}
              <Text onPress={() => setStep('phone')} style={styles.link}>
                Change
              </Text>
            </Text>
            <CodeBoxes onChange={setOtp} value={otp} />
            {secondsLeft > 0 ? (
              <Text style={styles.stepText}>
                Didn’t get it? Resend in <Text style={styles.strong}>0:{seconds}</Text>
              </Text>
            ) : (
              <Text onPress={sendCode} style={[styles.stepText, styles.link]}>
                Resend code
              </Text>
            )}
            <ErrorText message={error} />
          </View>
          <View style={styles.stepFooter}>
            <Button busy={busy} disabled={otp.length < CODE_LENGTH} label="Verify and continue" onPress={verify} />
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    );
  }

  if (step === 'name') {
    return (
      <SafeAreaView style={styles.plain}>
        <KeyboardAvoidingView behavior={keyboardBehavior} style={styles.plain}>
          <ScrollView contentContainerStyle={styles.stepBody} keyboardShouldPersistTaps="handled">
                <Text accessibilityRole="header" style={styles.stepTitle}>
              What should others call you?
            </Text>
            <Text style={styles.stepText}>This is the name pool members see in chats.</Text>
            <Field
              autoComplete="name"
              autoFocus
              label="Your name"
              maxLength={80}
              onChangeText={setName}
              placeholder="e.g. Priya Sharma"
              value={name}
            />
            <View style={styles.privateNote}>
              <ShieldCheck color={colors.success} size={20} />
              <View style={styles.privateText}>
                <Text style={styles.privateTitle}>Your number stays private</Text>
                <Text style={styles.privateBody}>Members only see your name — never your phone number.</Text>
              </View>
            </View>
            <ErrorText message={error} />
          </ScrollView>
          <View style={styles.stepFooter}>
            <Button busy={busy} disabled={!name.trim() || !user} label="Continue to Toli" onPress={saveName} />
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    );
  }

  const days = preview && daysLeftLabel(preview.deadline);

  return (
    <KeyboardAvoidingView behavior={keyboardBehavior} style={styles.plain}>
      <ScrollView bounces={false} contentContainerStyle={styles.phoneScroll} keyboardShouldPersistTaps="handled">
        <View style={styles.heroPhoto}>
          <Image contentFit="cover" source={preview ? photoFor(preview) : heroPhoto} style={StyleSheet.absoluteFill} />
          <LinearGradient
            colors={['rgba(0,0,0,0.25)', 'rgba(0,0,0,0.05)', 'rgba(0,0,0,0.78)']}
            locations={[0, 0.35, 1]}
            style={StyleSheet.absoluteFill}
          />
          <View style={[styles.hero, { paddingTop: insets.top + 16 }]}>
            <Text style={styles.wordmarkSmall}>toli</Text>
            {preview ? (
              <View style={styles.inviteText}>
                <Text style={styles.inviteLead}>{preview.creator_name} invited you to join</Text>
                <Text style={styles.heroTitle}>{preview.title}</Text>
                <Text style={styles.heroMeta}>
                  {preview.city}
                  {days ? ` · ${days}` : ''} · {preview.member_count} of {preview.target_size} joined
                </Text>
                <View style={styles.inviteProgress}>
                  <Progress target={preview.target_size} value={preview.member_count} />
                </View>
              </View>
            ) : (
              <View style={styles.inviteText}>
                <Text style={styles.heroTitle}>Go to sellers as a group, not alone.</Text>
                <Text style={styles.heroMeta}>Find people buying the same thing.</Text>
              </View>
            )}
          </View>
        </View>

        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]}>
          {preview ? (
            <>
              <Text accessibilityRole="header" style={styles.sheetTitle}>
                Sign up to join this pool
              </Text>
              <Text style={styles.stepText}>
                After you verify your number, you’ll land right inside {preview.creator_name}’s pool.
              </Text>
            </>
          ) : (
            <View style={styles.dividerRow}>
              <View style={styles.dividerLine} />
              <Text style={styles.dividerLabel}>Log in or sign up</Text>
              <View style={styles.dividerLine} />
            </View>
          )}
          <PhoneField onChange={setDigits} value={digits} />
          <ErrorText message={error} />
          <Button
            busy={busy}
            disabled={digits.length !== 10}
            label={preview ? 'Continue' : 'Send one-time code'}
            onPress={sendCode}
          />
          {preview ? (
            <Text style={styles.finePrint}>Already on Toli? Use the same number to log in.</Text>
          ) : (
            <>
              <Text style={styles.finePrint}>Other members only ever see your name. Your number stays private.</Text>
              <Text style={styles.finePrint}>
                By continuing, you agree to our{' '}
                <Text onPress={() => router.push('/privacy')} style={styles.link}>
                  Terms
                </Text>{' '}
                and{' '}
                <Text onPress={() => router.push('/privacy')} style={styles.link}>
                  Privacy Policy
                </Text>
              </Text>
            </>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  plain: { backgroundColor: colors.background, flex: 1 },
  phoneScroll: { flexGrow: 1 },
  heroPhoto: { flex: 1, minHeight: 340 },
  hero: { flex: 1, justifyContent: 'space-between', paddingBottom: 40, paddingHorizontal: 20 },
  wordmarkSmall: { color: '#FFFFFF', fontFamily: fonts.wordmark, fontSize: 34, letterSpacing: -1 },
  heroTitle: { color: '#FFFFFF', fontFamily: fonts.heavy, fontSize: 34, letterSpacing: -0.6, lineHeight: 40 },
  heroMeta: { color: '#FFFFFF', fontFamily: fonts.medium, fontSize: 15, lineHeight: 21 },
  inviteLead: { color: '#FFFFFF', fontFamily: fonts.semibold, fontSize: 15 },
  inviteText: { gap: 8 },
  inviteProgress: { flexDirection: 'row', marginTop: 4 },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    gap: 14,
    marginTop: -24,
    padding: 20,
    paddingTop: 24,
  },
  sheetTitle: { color: colors.text, fontFamily: fonts.heavy, fontSize: 22, letterSpacing: -0.3 },
  dividerRow: { alignItems: 'center', flexDirection: 'row', gap: 12 },
  dividerLine: { backgroundColor: colors.border, flex: 1, height: 1 },
  dividerLabel: { color: colors.text, fontFamily: fonts.semibold, fontSize: 15 },
  finePrint: { color: colors.muted, fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, textAlign: 'center' },
  link: { color: colors.primary, fontFamily: fonts.semibold },
  bareHeader: { marginBottom: -1 },
  stepBody: { flexGrow: 1, gap: 14, padding: 20 },
  stepFooter: { padding: 20 },
  stepTitle: { color: colors.text, fontFamily: fonts.heavy, fontSize: 28, letterSpacing: -0.5, lineHeight: 34 },
  stepText: { color: colors.text, fontFamily: fonts.regular, fontSize: 15, lineHeight: 22 },
  stepCount: { color: colors.muted, fontFamily: fonts.medium, fontSize: 13.5 },
  strong: { fontFamily: fonts.bold },
  codeRow: { flexDirection: 'row', gap: 10, marginVertical: 12 },
  codeBox: {
    alignItems: 'center',
    backgroundColor: colors.canvas,
    borderColor: 'transparent',
    borderRadius: 12,
    borderWidth: 1.5,
    flex: 1,
    height: 58,
    justifyContent: 'center',
  },
  codeBoxFilled: { backgroundColor: colors.surface, borderColor: colors.border },
  codeBoxCurrent: { backgroundColor: colors.surface, borderColor: colors.primary },
  codeDigit: { color: colors.text, fontFamily: fonts.bold, fontSize: 22 },
  codeInput: { color: 'transparent', height: '100%', left: 0, opacity: 0.02, position: 'absolute', top: 0, width: '100%' },
  privateNote: { backgroundColor: colors.successSoft, borderRadius: 12, flexDirection: 'row', gap: 10, padding: 14 },
  privateText: { flex: 1, gap: 3 },
  privateTitle: { color: colors.success, fontFamily: fonts.bold, fontSize: 14 },
  privateBody: { color: colors.text, fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 19 },
});
