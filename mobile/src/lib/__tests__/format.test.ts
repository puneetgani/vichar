import { buyersToGo, daysLeftLabel, formatRupees, maskPhone, shareLink, whatsappUrl } from '@/lib/format';

test('phone numbers only show the last two digits', () => {
  expect(maskPhone('+919800000010')).toBe('+91 ••••• •••10');
});

test('deadlines read as days left', () => {
  const inDays = (days: number) => new Date(Date.now() + days * 86_400_000 - 1000).toISOString();
  expect(daysLeftLabel(null)).toBeNull();
  expect(daysLeftLabel(inDays(1))).toBe('1 day left');
  expect(daysLeftLabel(inDays(5))).toBe('5 days left');
  expect(daysLeftLabel(inDays(-1))).toBe('Deadline passed');
});

test('a pool past its target has nobody left to find', () => {
  expect(buyersToGo({ member_count: 22, target_size: 20 })).toBe(0);
  expect(buyersToGo({ member_count: 15, target_size: 20 })).toBe(5);
});

test('rupees use Indian grouping', () => {
  expect(formatRupees(1450000)).toBe('₹14,50,000');
});

test('invites open a web page and pre-fill WhatsApp', () => {
  expect(shareLink({ share_code: 'abc' })).toMatch(/\/p\/abc$/);
  expect(whatsappUrl('Join here & save')).toBe('https://wa.me/?text=Join%20here%20%26%20save');
});
