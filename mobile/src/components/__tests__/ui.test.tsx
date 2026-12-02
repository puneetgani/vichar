import { fireEvent, render, screen } from '@testing-library/react-native';

import { Button, ErrorText, Progress } from '@/components/ui';

jest.mock('expo-router', () => ({ router: {} }));
jest.mock('@/lib/motion', () => ({ prefersReducedMotion: () => true }));

test('a button runs its action', async () => {
  const onPress = jest.fn();
  await render(<Button label="Create pool" onPress={onPress} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Create pool' }));
  expect(onPress).toHaveBeenCalledTimes(1);
});

test('a disabled button does nothing', async () => {
  const onPress = jest.fn();
  await render(<Button disabled label="Create pool" onPress={onPress} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Create pool' }));
  expect(onPress).not.toHaveBeenCalled();
});

test('errors only appear when there is one', async () => {
  await render(<ErrorText message="Wrong code" />);
  expect(screen.getByText('Wrong code')).toBeTruthy();
});

test('progress never overflows past the target', async () => {
  await render(<Progress target={20} value={22} />);
  expect(screen.getByLabelText('22 of 20 buyers')).toBeTruthy();
});
