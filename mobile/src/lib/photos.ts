import { type Category, fileUrl, type Pool } from '@/lib/api';

export type PhotoSubject = Pick<Pool, 'id' | 'title' | 'category'> & Partial<Pick<Pool, 'cover_url' | 'photo_urls'>>;

const ev = require('../../assets/photos/ev.jpg');
const solar = require('../../assets/photos/solar.jpg');

const byCategory: Record<Category, number[]> = {
  car: [
    require('../../assets/photos/car-1.jpg'),
    require('../../assets/photos/car-2.jpg'),
    require('../../assets/photos/car-3.jpg'),
  ],
  two_wheeler: [
    require('../../assets/photos/two-wheeler-1.jpg'),
    require('../../assets/photos/two-wheeler-2.jpg'),
  ],
  solar: [solar],
  farm: [require('../../assets/photos/farm-1.jpg'), require('../../assets/photos/farm-2.jpg')],
  flat: [
    require('../../assets/photos/flat-1.jpg'),
    require('../../assets/photos/flat-2.jpg'),
    require('../../assets/photos/flat-3.jpg'),
  ],
  materials: [
    require('../../assets/photos/materials-1.jpg'),
    require('../../assets/photos/materials-2.jpg'),
    require('../../assets/photos/materials-3.jpg'),
  ],
  other: [require('../../assets/photos/other-1.jpg'), require('../../assets/photos/other-2.jpg')],
};

export const categoryPhotos: Record<Category, number> = {
  car: byCategory.car[0],
  two_wheeler: byCategory.two_wheeler[0],
  flat: byCategory.flat[0],
  solar: byCategory.solar[0],
  materials: byCategory.materials[0],
  farm: byCategory.farm[0],
  other: byCategory.other[0],
};

export const heroPhoto = byCategory.car[2];

// The poster's own picture comes first. Without one, a pool gets a stock photo: the id
// keeps it stable between screens, and a word in the title beats the category.
export function photoFor({ id, title, category, cover_url, photo_urls }: PhotoSubject) {
  const uploaded = cover_url ?? photo_urls?.[0];
  if (uploaded) return { uri: fileUrl(uploaded) };
  if (/solar/i.test(title)) return solar;
  if (/\bev\b|electric/i.test(title)) return ev;
  const photos = byCategory[category];
  return photos[id % photos.length];
}
