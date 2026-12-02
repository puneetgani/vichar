import * as DocumentPicker from 'expo-document-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

export type PickedFile = { uri: string; name: string; mimeType: string };

const MAX_IMAGE_WIDTH = 1600;
const JPEG_QUALITY = 0.8;
export const MAX_DOCUMENT_MB = 50;

// iPhones can return HEIC originals, which most other devices can't show. Every photo
// becomes a JPEG here, which also keeps uploads small on mobile data.
async function toJpeg(uri: string, width: number, index: number): Promise<PickedFile> {
  const context = ImageManipulator.manipulate(uri);
  if (width > MAX_IMAGE_WIDTH) context.resize({ width: MAX_IMAGE_WIDTH });
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: JPEG_QUALITY });
  return { uri: saved.uri, name: `photo-${index + 1}.jpg`, mimeType: 'image/jpeg' };
}

export async function pickImages(limit: number): Promise<PickedFile[]> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: limit > 1,
    selectionLimit: limit,
  });
  if (result.canceled) return [];
  return Promise.all(result.assets.map((asset, index) => toJpeg(asset.uri, asset.width, index)));
}

export async function takePhoto(): Promise<PickedFile | null> {
  const { granted } = await ImagePicker.requestCameraPermissionsAsync();
  if (!granted) throw new Error('Allow camera access in Settings, or choose a saved photo.');
  const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'] });
  if (result.canceled) return null;
  return toJpeg(result.assets[0].uri, result.assets[0].width, 0);
}

export async function pickDocuments(): Promise<PickedFile[]> {
  const result = await DocumentPicker.getDocumentAsync({ type: 'application/pdf', multiple: true });
  if (result.canceled) return [];
  const tooLarge = result.assets.find((asset) => (asset.size ?? 0) > MAX_DOCUMENT_MB * 1024 * 1024);
  if (tooLarge) throw new Error(`${tooLarge.name} is over ${MAX_DOCUMENT_MB} MB. Choose a smaller PDF.`);
  return result.assets.map((asset) => ({
    uri: asset.uri,
    name: asset.name,
    mimeType: asset.mimeType ?? 'application/pdf',
  }));
}
