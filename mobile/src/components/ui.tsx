import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Check, ChevronLeft, type LucideIcon, MapPin, X } from 'lucide-react-native';
import { type ReactNode, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Pressable,
  type PressableProps,
  type StyleProp,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  View,
  type ViewStyle,
} from 'react-native';

import { prefersReducedMotion } from '@/lib/motion';
import { type PhotoSubject, photoFor } from '@/lib/photos';
import { avatarColor, colors, fonts } from '@/lib/theme';

// Presses settle slightly inward, so a tap on a card or button visibly lands.
export function PressScale({
  style,
  children,
  ...props
}: Omit<PressableProps, 'style' | 'children'> & { style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const [scale] = useState(() => new Animated.Value(1));
  const settle = (toValue: number) =>
    !prefersReducedMotion() &&
    Animated.spring(scale, { toValue, speed: 40, bounciness: 0, useNativeDriver: true }).start();
  return (
    <Pressable onPressIn={() => settle(0.97)} onPressOut={() => settle(1)} {...props}>
      <Animated.View style={[style, { transform: [{ scale }] }]}>{children}</Animated.View>
    </Pressable>
  );
}

type ButtonProps = {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'outline';
  icon?: LucideIcon;
  compact?: boolean;
  busy?: boolean;
  disabled?: boolean;
};

export function Button({ label, onPress, variant = 'primary', icon: Icon, compact, busy, disabled }: ButtonProps) {
  const primary = variant === 'primary';
  const tint = primary ? colors.primaryText : variant === 'outline' ? colors.primary : colors.text;
  return (
    <PressScale
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled || !!busy, busy: !!busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={[
        styles.button,
        compact && styles.buttonCompact,
        primary && styles.buttonPrimary,
        variant === 'secondary' && styles.buttonSecondary,
        variant === 'outline' && styles.buttonOutline,
        primary && disabled && styles.buttonPrimaryDisabled,
      ]}>
      {busy ? (
        <ActivityIndicator color={tint} />
      ) : (
        <>
          {Icon && <Icon color={tint} size={compact ? 16 : 18} strokeWidth={2.2} />}
          <Text style={[styles.buttonLabel, compact && styles.buttonLabelCompact, { color: tint }]}>{label}</Text>
        </>
      )}
    </PressScale>
  );
}

type FieldProps = TextInputProps & { label?: string; hint?: string; icon?: LucideIcon };

export function Field({ label, hint, icon: Icon, style, onFocus, onBlur, ...props }: FieldProps) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.field}>
      {label && <Text style={styles.fieldLabel}>{label}</Text>}
      <View style={[styles.inputRow, focused && styles.inputFocused]}>
        {Icon && <Icon color={colors.primary} size={18} />}
        <TextInput
          accessibilityLabel={label ?? props.placeholder}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          placeholderTextColor="#9A9A9A"
          style={[styles.input, style]}
          {...props}
        />
      </View>
      {hint && <Text style={styles.hint}>{hint}</Text>}
    </View>
  );
}

export function CityField(props: Omit<FieldProps, 'icon'>) {
  return <Field icon={MapPin} {...props} />;
}

export function PhoneField({ value, onChange }: { value: string; onChange: (digits: string) => void }) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={[styles.phone, focused && styles.inputFocused]}>
      <Text style={styles.flag}>🇮🇳</Text>
      <Text style={styles.countryCode}>+91</Text>
      <View style={styles.phoneDivider} />
      <TextInput
        accessibilityLabel="Phone number"
        autoComplete="tel"
        keyboardType="number-pad"
        maxLength={10}
        onBlur={() => setFocused(false)}
        onChangeText={(text) => onChange(text.replace(/\D/g, ''))}
        onFocus={() => setFocused(true)}
        placeholder="Enter phone number"
        placeholderTextColor="#9A9A9A"
        style={styles.input}
        value={value}
      />
    </View>
  );
}

export function Progress({
  value,
  target,
  tone = 'primary',
  height = 4,
}: {
  value: number;
  target: number;
  tone?: 'primary' | 'success';
  height?: number;
}) {
  const percent = Math.min(100, Math.round((value / target) * 100));
  return (
    <View
      accessibilityLabel={`${value} of ${target} buyers`}
      accessibilityRole="progressbar"
      style={[styles.progressTrack, { height, borderRadius: height / 2 }]}>
      <View
        style={[
          styles.progressFill,
          { backgroundColor: tone === 'success' ? colors.success : colors.primary, width: `${percent}%` },
        ]}
      />
    </View>
  );
}

export function ErrorText({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <Text accessibilityLiveRegion="polite" style={styles.error}>
      {message}
    </Text>
  );
}

export function Avatar({ name, size = 40, color }: { name: string; size?: number; color?: string }) {
  return (
    <View
      style={[
        styles.avatar,
        { backgroundColor: color ?? avatarColor(name), borderRadius: size / 2, height: size, width: size },
      ]}>
      <Text style={[styles.avatarLetter, { fontSize: size * 0.4 }]}>{name.charAt(0).toUpperCase()}</Text>
    </View>
  );
}

export function AvatarStack({ names, extra = 0, size = 24 }: { names: string[]; extra?: number; size?: number }) {
  return (
    <View style={styles.stack}>
      {names.map((name, index) => (
        <View key={`${name}-${index}`} style={[styles.stackItem, index > 0 && { marginLeft: -size / 3 }]}>
          <Avatar name={name} size={size} />
        </View>
      ))}
      {extra > 0 && (
        <View
          style={[
            styles.stackItem,
            styles.stackExtra,
            { borderRadius: size / 2 + 2, height: size + 4, marginLeft: -size / 3, minWidth: size + 4 },
          ]}>
          <Text style={styles.stackExtraText}>+{extra}</Text>
        </View>
      )}
    </View>
  );
}

// A square photo for lists and headers, where the pool needs a face but not a banner.
export function PoolThumb({ pool, size = 48 }: { pool: PhotoSubject; size?: number }) {
  return (
    <Image
      contentFit="cover"
      source={photoFor(pool)}
      style={{ backgroundColor: colors.canvas, borderRadius: size * 0.24, height: size, width: size }}
    />
  );
}

export function PoolPhoto({
  pool,
  height,
  children,
  scrim = true,
}: {
  pool: PhotoSubject;
  height: number;
  children?: ReactNode;
  scrim?: boolean;
}) {
  return (
    <View style={[styles.photo, { height }]}>
      <Image contentFit="cover" source={photoFor(pool)} style={StyleSheet.absoluteFill} transition={180} />
      {scrim && (
        <LinearGradient
          colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.62)']}
          locations={[0.45, 1]}
          style={StyleSheet.absoluteFill}
        />
      )}
      {children}
    </View>
  );
}

export function Pill({
  label,
  tone = 'dark',
  checked,
  style,
}: {
  label: string;
  tone?: 'dark' | 'primary' | 'success' | 'neutral' | 'light';
  checked?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const palette = {
    dark: { background: 'rgba(0,0,0,0.62)', text: '#FFFFFF' },
    light: { background: '#FFFFFF', text: colors.text },
    primary: { background: colors.primarySoft, text: colors.primary },
    success: { background: colors.successSoft, text: colors.success },
    neutral: { background: colors.canvas, text: colors.text },
  }[tone];
  return (
    <View style={[styles.pill, { backgroundColor: palette.background }, style]}>
      {checked && <Check color={palette.text} size={12} strokeWidth={3} />}
      <Text style={[styles.pillLabel, { color: palette.text }]}>{label}</Text>
    </View>
  );
}

export function ScreenHeader({
  title,
  close,
  right,
  onBack,
}: {
  title?: string;
  close?: boolean;
  right?: ReactNode;
  onBack?: () => void;
}) {
  const Icon = close ? X : ChevronLeft;
  function leave() {
    if (onBack) onBack();
    else if (router.canGoBack()) router.back();
    else router.replace('/');
  }
  return (
    <View style={styles.header}>
      <Pressable accessibilityLabel={close ? 'Close' : 'Back'} accessibilityRole="button" hitSlop={10} onPress={leave}>
        <Icon color={colors.text} size={24} />
      </Pressable>
      <Text accessibilityRole="header" numberOfLines={1} style={styles.headerTitle}>
        {title}
      </Text>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    borderRadius: 12,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    minHeight: 52,
    paddingHorizontal: 18,
  },
  buttonCompact: { borderRadius: 10, minHeight: 40, paddingHorizontal: 14 },
  buttonPrimary: { backgroundColor: colors.primary },
  buttonPrimaryDisabled: { backgroundColor: '#F1A9AF' },
  buttonSecondary: { backgroundColor: colors.canvas },
  buttonOutline: { backgroundColor: colors.surface, borderColor: colors.primary, borderWidth: 1 },
  buttonLabel: { fontFamily: fonts.semibold, fontSize: 16 },
  buttonLabelCompact: { fontSize: 14 },
  field: { gap: 8 },
  fieldLabel: { color: colors.text, fontFamily: fonts.semibold, fontSize: 14 },
  inputRow: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 10,
    minHeight: 52,
    paddingHorizontal: 14,
  },
  inputFocused: { borderColor: colors.primary },
  input: { color: colors.text, flex: 1, fontFamily: fonts.medium, fontSize: 16, minHeight: 50 },
  hint: { color: colors.muted, fontFamily: fonts.regular, fontSize: 13, lineHeight: 18 },
  phone: {
    alignItems: 'center',
    borderColor: colors.border,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    minHeight: 52,
    paddingHorizontal: 14,
  },
  flag: { fontSize: 18 },
  countryCode: { color: colors.text, fontFamily: fonts.semibold, fontSize: 16 },
  phoneDivider: { backgroundColor: colors.border, height: 24, marginHorizontal: 4, width: 1 },
  progressTrack: { backgroundColor: '#ECECEA', flex: 1, overflow: 'hidden' },
  progressFill: { borderRadius: 4, height: '100%' },
  error: { color: colors.danger, fontFamily: fonts.medium, fontSize: 14, lineHeight: 19 },
  avatar: { alignItems: 'center', justifyContent: 'center' },
  avatarLetter: { color: '#FFFFFF', fontFamily: fonts.semibold },
  stack: { alignItems: 'center', flexDirection: 'row' },
  stackItem: { backgroundColor: colors.surface, borderColor: colors.surface, borderRadius: 99, borderWidth: 2 },
  stackExtra: { alignItems: 'center', backgroundColor: colors.canvas, justifyContent: 'center' },
  stackExtraText: { color: colors.text, fontFamily: fonts.semibold, fontSize: 10.5 },
  photo: { backgroundColor: colors.canvas, overflow: 'hidden' },
  pill: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderRadius: 6,
    flexDirection: 'row',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  pillLabel: { fontFamily: fonts.semibold, fontSize: 12 },
  header: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 56, paddingHorizontal: 16 },
  headerTitle: { color: colors.text, flex: 1, fontFamily: fonts.bold, fontSize: 18 },
});
