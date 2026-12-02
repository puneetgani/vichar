import type { SellerResearch } from '@/lib/api';
import { citywidePrices, mainRating, ratingRange, sellerPrices, shortPlatform, shortPrice } from '@/lib/report';

const rating = (value: number, review_count: number | null) => ({
  platform: 'Justdial',
  value,
  scale: 5,
  review_count,
  source_url: 'https://example.com',
});
const price = (amount: string, scope: 'seller' | 'market') => ({
  item: 'Car',
  amount,
  note: null,
  scope,
  source_url: 'https://example.com',
});
const seller = (overrides: Partial<SellerResearch>): SellerResearch => ({
  name: 'Seller',
  kind: 'Dealer',
  area: null,
  website: null,
  ratings: [],
  prices: [],
  praise: [],
  complaints: [],
  ...overrides,
});

test('the main rating is the one with the most reviews', () => {
  expect(mainRating(seller({ ratings: [rating(1.2, null), rating(4.1, 4340)] }))?.value).toBe(4.1);
});

test('prices read cleanly', () => {
  expect(shortPrice('Rs.10.91 - 20.46 Lakh*')).toBe('₹10.91–20.46 lakh');
  expect(shortPrice('₹12.91 Lakh (starting on-road price)')).toBe('₹12.91 lakh');
  expect(shortPlatform('JustDial (Camp branch)')).toBe('JustDial');
});

test('a seller price needs a number, and citywide prices appear once', () => {
  const first = seller({ prices: [price('Contact dealer', 'seller'), price('₹10 lakh', 'market')] });
  const second = seller({ prices: [price('₹10 lakh', 'market')] });
  expect(sellerPrices(first)).toEqual([]);
  expect(citywidePrices([first, second])).toHaveLength(1);
});

test('the rating range uses each seller once', () => {
  expect(ratingRange([seller({ ratings: [rating(3.7, 2)] }), seller({ ratings: [rating(5, 1)] })])).toBe('3.7–5');
  expect(ratingRange([seller({})])).toBe('None');
});
