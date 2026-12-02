import { Image } from 'expo-image';
import { Redirect, router } from 'expo-router';
import { FileText, ImagePlus, Minus, Plus, X } from 'lucide-react-native';
import { useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, CityField, ErrorText, Field, ScreenHeader } from '@/components/ui';
import { api, ApiError, type Category, type FileKind } from '@/lib/api';
import { MAX_DOCUMENT_MB, type PickedFile, pickDocuments, pickImages } from '@/lib/media';
import { categoryPhotos } from '@/lib/photos';
import { keyboardBehavior } from '@/lib/platform';
import { queryClient } from '@/lib/queryClient';
import { useSession } from '@/lib/session';
import { categories, categoryLabels, colors, fonts, shadows } from '@/lib/theme';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MIN_TARGET = 2;
const MAX_TARGET = 1000;
const MAX_PHOTOS = 8;
const MAX_DOCUMENTS = 5;

export default function CreatePool() {
  const { loading, token } = useSession();
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<Category>('car');
  const [city, setCity] = useState('');
  const [target, setTarget] = useState(20);
  const [days, setDays] = useState('');
  const [cover, setCover] = useState<PickedFile | null>(null);
  const [photos, setPhotos] = useState<PickedFile[]>([]);
  const [documents, setDocuments] = useState<PickedFile[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (loading) return null;
  if (!token) return <Redirect href="/sign-in" />;

  const valid = title.trim().length >= 3 && city.trim().length > 0;

  async function choose(action: () => Promise<void>) {
    setError(null);
    try {
      await action();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not add that file. Try another one.');
    }
  }

  const chooseCover = () =>
    choose(async () => {
      const [picked] = await pickImages(1);
      if (picked) setCover(picked);
    });

  const choosePhotos = () =>
    choose(async () => {
      const picked = await pickImages(MAX_PHOTOS - photos.length);
      setPhotos([...photos, ...picked].slice(0, MAX_PHOTOS));
    });

  const chooseDocuments = () =>
    choose(async () => {
      const picked = await pickDocuments();
      setDocuments([...documents, ...picked].slice(0, MAX_DOCUMENTS));
    });

  async function uploadAll(poolId: number) {
    const uploads: [FileKind, PickedFile][] = [
      ...(cover ? ([['cover', cover]] as [FileKind, PickedFile][]) : []),
      ...photos.map((file): [FileKind, PickedFile] => ['photo', file]),
      ...documents.map((file): [FileKind, PickedFile] => ['document', file]),
    ];
    let failed = 0;
    let reason: string | undefined;
    for (const [kind, file] of uploads) {
      try {
        await api.uploadFile(poolId, kind, file.uri);
      } catch (caught) {
        console.warn(`Could not upload ${file.name}`, caught);
        failed += 1;
        reason ??= caught instanceof Error ? caught.message : String(caught);
      }
    }
    return { failed, reason };
  }

  async function publish() {
    setBusy(true);
    setError(null);
    try {
      const pool = await api.createPool({
        title: title.trim(),
        description: '',
        category,
        city: city.trim(),
        target_size: target,
        deadline: days ? new Date(Date.now() + Number(days) * MS_PER_DAY).toISOString() : null,
      });
      const { failed, reason } = await uploadAll(pool.id);
      await queryClient.invalidateQueries();
      router.replace({
        pathname: '/pools/[id]/live',
        params: { id: pool.id, ...(failed > 0 ? { failed, reason } : {}) },
      });
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Could not create this pool.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.screen}>
      <ScreenHeader close title="Start a pool" />
      <KeyboardAvoidingView behavior={keyboardBehavior} style={styles.screen}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Pressable
            accessibilityLabel={cover ? 'Change group picture' : 'Add a group picture'}
            accessibilityRole="button"
            onPress={chooseCover}
            style={styles.cover}>
            {cover ? (
              <>
                <Image contentFit="cover" source={{ uri: cover.uri }} style={StyleSheet.absoluteFill} />
                <View style={styles.coverChange}>
                  <Text style={styles.coverChangeLabel}>Change picture</Text>
                </View>
              </>
            ) : (
              <>
                <ImagePlus color={colors.primary} size={26} strokeWidth={1.8} />
                <Text style={styles.coverTitle}>Add a group picture</Text>
                <Text style={styles.coverHint}>Shown on your pool card. Optional.</Text>
              </>
            )}
          </Pressable>
          <Field
            hint="This becomes the pool name people search for."
            label="What do you want to buy?"
            maxLength={120}
            onChangeText={setTitle}
            placeholder="e.g. Tata Nexon EV, 2BHK in Wakad"
            value={title}
          />
          <View style={styles.group}>
            <Text style={styles.label}>Category</Text>
            <ScrollView contentContainerStyle={styles.options} horizontal showsHorizontalScrollIndicator={false}>
              {categories.map((item) => (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: category === item }}
                  key={item}
                  onPress={() => setCategory(item)}
                  style={styles.option}>
                  <Image
                    contentFit="cover"
                    source={categoryPhotos[item]}
                    style={[styles.optionPhoto, category === item && styles.optionPhotoSelected]}
                  />
                  <Text style={[styles.optionLabel, category === item && styles.optionLabelSelected]}>
                    {categoryLabels[item]}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
          <CityField label="City" maxLength={80} onChangeText={setCity} placeholder="e.g. Pune" value={city} />
          <View style={styles.group}>
            <Text style={styles.label}>How many buyers do you want?</Text>
            <View style={styles.stepper}>
              <Pressable
                accessibilityLabel="Fewer buyers"
                accessibilityRole="button"
                disabled={target <= MIN_TARGET}
                onPress={() => setTarget(target - 1)}
                style={[styles.stepButton, styles.stepMinus]}>
                <Minus color={colors.primary} size={20} strokeWidth={2.6} />
              </Pressable>
              <View accessibilityLiveRegion="polite" style={styles.stepValue}>
                <Text style={styles.stepNumber}>{target}</Text>
                <Text style={styles.stepUnit}>buyers incl. you</Text>
              </View>
              <Pressable
                accessibilityLabel="More buyers"
                accessibilityRole="button"
                disabled={target >= MAX_TARGET}
                onPress={() => setTarget(target + 1)}
                style={[styles.stepButton, styles.stepPlus]}>
                <Plus color={colors.primaryText} size={20} strokeWidth={2.6} />
              </Pressable>
            </View>
          </View>
          <Field
            hint="Leave empty for no deadline. The group can always go past the target."
            keyboardType="number-pad"
            label="Days to fill the group (optional)"
            maxLength={3}
            onChangeText={(text) => setDays(text.replace(/\D/g, ''))}
            placeholder="e.g. 14"
            value={days}
          />
          <View style={styles.group}>
            <Text style={styles.label}>Photos of what you’re buying (optional)</Text>
            <ScrollView contentContainerStyle={styles.thumbs} horizontal showsHorizontalScrollIndicator={false}>
              {photos.map((photo, index) => (
                <View key={photo.uri}>
                  <Image contentFit="cover" source={{ uri: photo.uri }} style={styles.thumb} />
                  <Pressable
                    accessibilityLabel={`Remove photo ${index + 1}`}
                    accessibilityRole="button"
                    hitSlop={8}
                    onPress={() => setPhotos(photos.filter((item) => item !== photo))}
                    style={styles.remove}>
                    <X color="#FFFFFF" size={13} strokeWidth={3} />
                  </Pressable>
                </View>
              ))}
              {photos.length < MAX_PHOTOS && (
                <Pressable accessibilityLabel="Add photos" accessibilityRole="button" onPress={choosePhotos} style={styles.addThumb}>
                  <ImagePlus color={colors.muted} size={22} strokeWidth={1.8} />
                  <Text style={styles.addThumbLabel}>Add</Text>
                </Pressable>
              )}
            </ScrollView>
            <Text style={styles.hint}>Up to {MAX_PHOTOS}. Anyone browsing Toli can see these.</Text>
          </View>
          <View style={styles.group}>
            <Text style={styles.label}>Documents (optional)</Text>
            {documents.map((document) => (
              <View key={document.uri} style={styles.document}>
                <FileText color={colors.primary} size={20} />
                <Text numberOfLines={1} style={styles.documentName}>
                  {document.name}
                </Text>
                <Pressable
                  accessibilityLabel={`Remove ${document.name}`}
                  accessibilityRole="button"
                  hitSlop={10}
                  onPress={() => setDocuments(documents.filter((item) => item !== document))}>
                  <X color={colors.muted} size={18} />
                </Pressable>
              </View>
            ))}
            {documents.length < MAX_DOCUMENTS && (
              <Button compact icon={FileText} label="Add a PDF" onPress={chooseDocuments} variant="secondary" />
            )}
            <Text style={styles.hint}>
              Brochures, price lists or plans, up to {MAX_DOCUMENTS} at {MAX_DOCUMENT_MB} MB each. Only pool members can open these, so remove any
              personal details first.
            </Text>
          </View>
          <ErrorText message={error} />
        </ScrollView>
        <View style={styles.footer}>
          <Button busy={busy} disabled={!valid} label="Create pool" onPress={publish} />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background, flex: 1 },
  content: { gap: 20, padding: 16 },
  group: { gap: 8 },
  label: { color: colors.text, fontFamily: fonts.semibold, fontSize: 14 },
  hint: { color: colors.muted, fontFamily: fonts.regular, fontSize: 13, lineHeight: 18 },
  cover: {
    alignItems: 'center',
    backgroundColor: colors.canvas,
    borderRadius: 16,
    gap: 4,
    height: 150,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  coverTitle: { color: colors.text, fontFamily: fonts.semibold, fontSize: 15, marginTop: 4 },
  coverHint: { color: colors.muted, fontFamily: fonts.regular, fontSize: 13 },
  coverChange: {
    backgroundColor: 'rgba(0,0,0,0.62)',
    borderRadius: 6,
    bottom: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    position: 'absolute',
    right: 10,
  },
  coverChangeLabel: { color: '#FFFFFF', fontFamily: fonts.semibold, fontSize: 12.5 },
  thumbs: { gap: 10, paddingTop: 6 },
  thumb: { backgroundColor: colors.canvas, borderRadius: 12, height: 84, width: 84 },
  remove: {
    alignItems: 'center',
    backgroundColor: colors.ink,
    borderRadius: 11,
    height: 22,
    justifyContent: 'center',
    position: 'absolute',
    right: -6,
    top: -6,
    width: 22,
  },
  addThumb: {
    alignItems: 'center',
    backgroundColor: colors.canvas,
    borderRadius: 12,
    gap: 2,
    height: 84,
    justifyContent: 'center',
    width: 84,
  },
  addThumbLabel: { color: colors.muted, fontFamily: fonts.medium, fontSize: 12.5 },
  document: { alignItems: 'center', flexDirection: 'row', gap: 10, minHeight: 40 },
  documentName: { color: colors.text, flex: 1, fontFamily: fonts.medium, fontSize: 14.5 },
  options: { gap: 10 },
  option: { alignItems: 'center', gap: 6, width: 84 },
  optionPhoto: { aspectRatio: 1, borderColor: 'transparent', borderRadius: 14, borderWidth: 2.5, width: '100%' },
  optionPhotoSelected: { borderColor: colors.primary },
  optionLabel: { color: colors.text, fontFamily: fonts.medium, fontSize: 13.5 },
  optionLabelSelected: { color: colors.primary, fontFamily: fonts.bold },
  stepper: {
    alignItems: 'center',
    backgroundColor: colors.canvas,
    borderRadius: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: 6,
  },
  stepButton: { alignItems: 'center', borderRadius: 10, height: 46, justifyContent: 'center', width: 46 },
  stepMinus: { backgroundColor: colors.surface },
  stepPlus: { backgroundColor: colors.primary },
  stepValue: { alignItems: 'center' },
  stepNumber: { color: colors.text, fontFamily: fonts.heavy, fontSize: 26, letterSpacing: -0.5 },
  stepUnit: { color: colors.muted, fontFamily: fonts.regular, fontSize: 12.5 },
  footer: { backgroundColor: colors.surface, boxShadow: shadows.raised, padding: 16 },
});
