import type { Pool } from '@/lib/api';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function maskPhone(phone: string) {
  return `${phone.slice(0, 3)} ••••• •••${phone.slice(-2)}`;
}

export function daysLeft(deadline: string | null) {
  if (!deadline) return null;
  return Math.ceil((new Date(deadline).getTime() - Date.now()) / MS_PER_DAY);
}

export function daysLeftLabel(deadline: string | null) {
  const days = daysLeft(deadline);
  if (days === null) return null;
  if (days <= 0) return 'Deadline passed';
  return days === 1 ? '1 day left' : `${days} days left`;
}

export function buyersToGo(pool: Pick<Pool, 'member_count' | 'target_size'>) {
  return Math.max(0, pool.target_size - pool.member_count);
}

export function daysAgoLabel(date: string) {
  const days = Math.floor((Date.now() - new Date(date).getTime()) / MS_PER_DAY);
  if (days <= 0) return 'today';
  return days === 1 ? 'yesterday' : `${days} days ago`;
}

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

export function isToday(date: string) {
  return startOfDay(new Date(date)) === startOfDay(new Date());
}

export function dayLabel(date: string) {
  const parsed = new Date(date);
  const days = Math.round((startOfDay(new Date()) - startOfDay(parsed)) / MS_PER_DAY);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return parsed.toLocaleDateString('en-IN', { weekday: 'short' });
  return parsed.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export function timeAgo(date: string) {
  const minutes = Math.floor((Date.now() - new Date(date).getTime()) / 60000);
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes}m`;
  if (isToday(date)) return `${Math.floor(minutes / 60)}h`;
  return dayLabel(date);
}

const WEB_URL = process.env.EXPO_PUBLIC_WEB_URL ?? process.env.EXPO_PUBLIC_API_URL ?? 'http://127.0.0.1:8020';

// A web page, so someone without the app can see the pool and join from WhatsApp.
export function shareLink(pool: Pick<Pool, 'share_code'>) {
  return `${WEB_URL}/p/${pool.share_code}`;
}

export function whatsappUrl(message: string) {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

export function formatRupees(amount: number) {
  return `₹${amount.toLocaleString('en-IN')}`;
}

export function inviteMessage(pool: Pick<Pool, 'title' | 'city' | 'target_size' | 'share_code'>) {
  return (
    `I'm getting ${pool.target_size} people together to buy ${pool.title} in ${pool.city} so we can ` +
    `ask sellers for a group price. Interested? Join here — no money needed:\n${shareLink(pool)}`
  );
}
