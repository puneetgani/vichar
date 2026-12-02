import type { SellerResearch } from '@/lib/api';

function hasAmount(amount: string) {
  return /\d/.test(amount);
}

// The rating most people contributed to says the most about a seller.
export function mainRating(seller: SellerResearch) {
  return [...seller.ratings].sort((a, b) => (b.review_count ?? 0) - (a.review_count ?? 0))[0];
}

export function sellerPrices(seller: SellerResearch) {
  return seller.prices.filter((price) => price.scope === 'seller' && hasAmount(price.amount));
}

export function citywidePrices(sellers: SellerResearch[]) {
  const prices = sellers.flatMap((seller) => seller.prices).filter((price) => price.scope === 'market');
  return [...new Map(prices.filter((price) => hasAmount(price.amount)).map((price) => [price.amount, price])).values()];
}

export function shortPrice(amount: string) {
  return amount
    .split('(')[0]
    .replace(/rs\.?\s*/gi, '₹')
    .replace(/\s*-\s*/g, '–')
    .replace(/\blakh\b/gi, 'lakh')
    .replace(/\*/g, '')
    .trim();
}

export function shortPlatform(platform: string) {
  return platform.split('(')[0].trim();
}

export function ratingRange(sellers: SellerResearch[]) {
  const values = sellers.flatMap((seller) => {
    const rating = mainRating(seller);
    return rating ? [rating.value] : [];
  });
  if (values.length === 0) return 'None';
  const low = Number(Math.min(...values).toFixed(1));
  const high = Number(Math.max(...values).toFixed(1));
  return low === high ? String(low) : `${low}–${high}`;
}
