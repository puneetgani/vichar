import type { Category } from '@/lib/api';

// From the brand guide: Cranberry, Peppercorn, Tyrolean and Feta. Green is the one
// addition, kept for what a rating badge means on Zomato: a good, positive number.
export const colors = {
  background: '#FFFFFF',
  canvas: '#F4F4F2',
  surface: '#FFFFFF',
  text: '#2D2D2D',
  muted: '#6E6E6E',
  border: '#E8E8E6',
  primary: '#E23744',
  primaryText: '#FFFFFF',
  primarySoft: '#FDECEE',
  success: '#257E3E',
  successSoft: '#E7F3EA',
  ink: '#2D2D2D',
  danger: '#E23744',
};

export const fonts = {
  regular: 'Metropolis-Regular',
  medium: 'Metropolis-Medium',
  semibold: 'Metropolis-SemiBold',
  bold: 'Metropolis-Bold',
  heavy: 'Metropolis-ExtraBold',
  wordmark: 'Metropolis-BlackItalic',
};

export const shadows = {
  card: '0 4px 16px rgba(45, 45, 45, 0.08)',
  raised: '0 -4px 16px rgba(45, 45, 45, 0.06)',
  control: '0 2px 8px rgba(45, 45, 45, 0.08)',
};

export const categoryLabels: Record<Category, string> = {
  car: 'Cars',
  two_wheeler: 'Two-wheelers',
  flat: 'Flats',
  solar: 'Solar',
  materials: 'Materials',
  farm: 'Farm',
  other: 'Other',
};

export const categories = Object.keys(categoryLabels) as Category[];

// Who sellers get a message about, used in the pool's suggested questions.
export const sellerNames: Record<Category, string> = {
  car: 'dealer',
  two_wheeler: 'dealer',
  flat: 'builder',
  solar: 'installer',
  materials: 'supplier',
  farm: 'supplier',
  other: 'seller',
};

const avatarColors = [colors.primary, colors.ink, colors.success, '#8A5A44', '#5C6B73'];

export function avatarColor(name: string) {
  const total = [...name].reduce((sum, letter) => sum + letter.charCodeAt(0), 0);
  return avatarColors[total % avatarColors.length];
}
