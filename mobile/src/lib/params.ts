import { useLocalSearchParams } from 'expo-router';
import { z } from 'zod';

// Route values can come from a link anyone wrote, so they're checked before use.
const Id = z.coerce.number().int().positive();
const ShareCode = z.string().regex(/^[\w-]{1,32}$/);

export function parseId(value: unknown) {
  const parsed = Id.safeParse(Array.isArray(value) ? value[0] : value);
  return parsed.success ? parsed.data : 0;
}

export function parseShareCode(value: unknown) {
  const parsed = ShareCode.safeParse(Array.isArray(value) ? value[0] : value);
  return parsed.success ? parsed.data : null;
}

// 0 means the link was invalid. Screens show the not-found view for it.
export function useIdParam(name: string) {
  return parseId(useLocalSearchParams()[name]);
}
