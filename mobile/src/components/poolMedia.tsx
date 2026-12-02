import { Image } from 'expo-image';
import * as Linking from 'expo-linking';
import { FileText, X } from 'lucide-react-native';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ErrorText } from '@/components/ui';
import { api, ApiError, fileUrl, type Pool, type PoolDocument } from '@/lib/api';
import { useDocuments } from '@/lib/queries';
import { colors, fonts } from '@/lib/theme';

function fileSize(bytes: number) {
  const megabytes = bytes / (1024 * 1024);
  return megabytes >= 1 ? `${megabytes.toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function PoolPhotos({ pool }: { pool: Pool }) {
  const [open, setOpen] = useState<string | null>(null);
  if (pool.photo_urls.length === 0) return null;
  return (
    <View style={styles.section}>
      <Text style={styles.heading}>Photos</Text>
      <ScrollView contentContainerStyle={styles.photos} horizontal showsHorizontalScrollIndicator={false}>
        {pool.photo_urls.map((url, index) => (
          <Pressable
            accessibilityLabel={`Open photo ${index + 1}`}
            accessibilityRole="imagebutton"
            key={url}
            onPress={() => setOpen(url)}>
            <Image contentFit="cover" source={{ uri: fileUrl(url) }} style={styles.photo} />
          </Pressable>
        ))}
      </ScrollView>
      <Modal animationType="fade" onRequestClose={() => setOpen(null)} transparent visible={!!open}>
        <View style={styles.viewer}>
          {open && <Image contentFit="contain" source={{ uri: fileUrl(open) }} style={StyleSheet.absoluteFill} />}
          <Pressable
            accessibilityLabel="Close photo"
            accessibilityRole="button"
            hitSlop={10}
            onPress={() => setOpen(null)}
            style={styles.close}>
            <X color="#FFFFFF" size={22} />
          </Pressable>
        </View>
      </Modal>
    </View>
  );
}

export function PoolDocuments({ pool }: { pool: Pool }) {
  const documentsQuery = useDocuments(pool.id, pool.joined && pool.document_count > 0);
  const documents = documentsQuery.data ?? [];
  const [openError, setError] = useState<string | null>(null);
  const error =
    openError ?? (documentsQuery.error instanceof ApiError ? documentsQuery.error.message : documentsQuery.error ? 'Could not load documents.' : null);

  if (pool.document_count === 0) return null;

  async function open(document: PoolDocument) {
    setError(null);
    try {
      const { url } = await api.getDocumentLink(pool.id, document.id);
      await Linking.openURL(fileUrl(url));
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Could not open this document.');
    }
  }

  return (
    <View style={styles.section}>
      <Text style={styles.heading}>Documents</Text>
      {!pool.joined && (
        <Text style={styles.meta}>
          {pool.document_count} {pool.document_count === 1 ? 'document' : 'documents'} for members. Join to read them.
        </Text>
      )}
      {documents.map((document) => (
        <Pressable
          accessibilityLabel={`Open ${document.filename}`}
          accessibilityRole="link"
          key={document.id}
          onPress={() => open(document)}
          style={styles.document}>
          <View style={styles.documentIcon}>
            <FileText color={colors.primary} size={20} />
          </View>
          <View style={styles.documentText}>
            <Text numberOfLines={1} style={styles.documentName}>
              {document.filename}
            </Text>
            <Text style={styles.meta}>PDF, {fileSize(document.size)}</Text>
          </View>
        </Pressable>
      ))}
      <ErrorText message={error} />
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 10, padding: 18 },
  heading: { color: colors.text, fontFamily: fonts.bold, fontSize: 18 },
  meta: { color: colors.muted, fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 19 },
  photos: { gap: 10 },
  photo: { backgroundColor: colors.canvas, borderRadius: 12, height: 112, width: 148 },
  viewer: { backgroundColor: '#000000', flex: 1 },
  close: {
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 20,
    height: 40,
    justifyContent: 'center',
    position: 'absolute',
    right: 16,
    top: 60,
    width: 40,
  },
  document: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 56 },
  documentIcon: {
    alignItems: 'center',
    backgroundColor: colors.primarySoft,
    borderRadius: 10,
    height: 42,
    justifyContent: 'center',
    width: 42,
  },
  documentText: { flex: 1, gap: 2 },
  documentName: { color: colors.text, fontFamily: fonts.semibold, fontSize: 15 },
});
