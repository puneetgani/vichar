import { parseId, parseShareCode } from '@/lib/params';

jest.mock('expo-router', () => ({ useLocalSearchParams: jest.fn() }));

test.each([
  ['12', 12],
  [['7', '8'], 7],
  ['abc', 0],
  ['-1', 0],
  ['1.5', 0],
  ['0', 0],
  [undefined, 0],
])('parseId(%j) is %d', (value, expected) => {
  expect(parseId(value)).toBe(expected);
});

test.each([
  ['demo-nexon', 'demo-nexon'],
  ['abc_123', 'abc_123'],
  ['../etc/passwd', null],
  ['', null],
  [undefined, null],
])('parseShareCode(%j)', (value, expected) => {
  expect(parseShareCode(value)).toBe(expected);
});
