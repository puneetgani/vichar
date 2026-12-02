import { File } from 'expo-file-system';
import { Platform } from 'react-native';
import { z } from 'zod';

const BASE_URL = `${process.env.EXPO_PUBLIC_API_URL ?? 'http://127.0.0.1:8020'}/api/v1`;

export type Category = 'car' | 'two_wheeler' | 'flat' | 'solar' | 'materials' | 'farm' | 'other';
export type PoolStatus = 'open' | 'ready' | 'closed';

export type User = { id: number; phone: string; name: string };

export type Pool = {
  id: number;
  title: string;
  description: string;
  category: Category;
  city: string;
  target_size: number;
  deadline: string | null;
  status: PoolStatus;
  share_code: string;
  creator_id: number;
  creator_name: string;
  member_count: number;
  joined: boolean;
  muted: boolean;
  member_preview: string[];
  cover_url: string | null;
  photo_urls: string[];
  document_count: number;
  created_at: string;
};

export type PoolPreview = Pick<
  Pool,
  'id' | 'title' | 'category' | 'city' | 'target_size' | 'status' | 'member_count' | 'creator_name' | 'deadline' | 'cover_url'
>;

export type FileKind = 'cover' | 'photo' | 'document';
export type PoolDocument = { id: number; kind: FileKind; filename: string; size: number };

export type Member = { id: number; name: string; is_creator: boolean; completed_pools: number };

export type SharedQuote = {
  id: number;
  category: Category;
  item: string;
  city: string;
  seller_name: string | null;
  amount_rupees: number;
  kind: 'quote' | 'final';
  mine: boolean;
  created_at: string;
};
export type QuoteSummary = {
  count: number;
  lowest_rupees: number | null;
  median_rupees: number | null;
  highest_rupees: number | null;
};
export type NewQuote = Pick<SharedQuote, 'category' | 'item' | 'city' | 'seller_name' | 'amount_rupees' | 'kind'> & {
  pool_id: number | null;
};
export type CoachRequest = {
  pool_id: number | null;
  category: Category;
  item: string;
  city: string;
  seller_name: string | null;
  offer_rupees: number | null;
};
export type CoachAdvice = { summary: string; next_steps: string[]; mention: string[]; script: string };
export type OutcomeSummary = {
  reported: number;
  bought: number;
  total_saved_rupees: number;
  mine: boolean | null;
};
export type SellerProfile = {
  id: number;
  business_name: string;
  city: string;
  categories: Category[];
  status: 'pending' | 'verified' | 'rejected';
};
export type InboxPool = {
  pool_id: number;
  title: string;
  category: Category;
  city: string;
  buyers: number;
  cover_url: string | null;
  my_offer_rupees: number | null;
};
export type Offer = { business_name: string; amount_rupees: number; terms: string; created_at: string };

export type City = { city: string; pool_count: number };

export type Message = {
  id: number;
  pool_id: number;
  user_id: number | null;
  author_name: string;
  is_ai: boolean;
  kind: 'chat' | 'join' | 'ready' | 'nudge' | 'report' | 'offer';
  report_id: number | null;
  body: string;
  created_at: string;
};

const WebLink = z.string().regex(/^https?:\/\//i);

const SourcedRatingSchema = z.object({
  platform: z.string(),
  value: z.number(),
  scale: z.number(),
  review_count: z.number().nullable(),
  source_url: WebLink,
});
const SourcedPriceSchema = z.object({
  item: z.string(),
  amount: z.string(),
  note: z.string().nullable(),
  scope: z.enum(['seller', 'market']).default('market'),
  source_url: WebLink,
});
const ReviewPointSchema = z.object({
  point: z.string(),
  seller_site: z.boolean().default(false),
  source_url: WebLink,
});
const SellerResearchSchema = z.object({
  name: z.string(),
  kind: z.string(),
  area: z.string().nullable(),
  website: WebLink.nullable(),
  ratings: z.array(SourcedRatingSchema),
  prices: z.array(SourcedPriceSchema),
  praise: z.array(ReviewPointSchema),
  complaints: z.array(ReviewPointSchema),
});
// Reports hold AI output and links people will tap, so they're checked on arrival.
const QuoteCheckSchema = z.object({
  readable: z.boolean(),
  item: z.string().nullable(),
  seller_name: z.string().nullable(),
  total_rupees: z.number().nullable(),
  summary: z.string(),
  charges: z.array(
    z.object({
      label: z.string(),
      amount_rupees: z.number().nullable(),
      explanation: z.string(),
      flag: z.enum(['fine', 'ask', 'high']),
      reason: z.string().nullable(),
    }),
  ),
  questions: z.array(z.string()),
  unexplained_rupees: z.number().nullable(),
});
export type QuoteCheck = z.infer<typeof QuoteCheckSchema>;

export const SellerReportSchema = z.object({
  id: z.number(),
  pool_id: z.number(),
  status: z.enum(['queued', 'running', 'ready', 'failed']),
  summary: z.string(),
  sellers: z.array(SellerResearchSchema),
  created_at: z.string(),
  finished_at: z.string().nullable(),
});

export type SourcedRating = z.infer<typeof SourcedRatingSchema>;
export type ReviewPoint = z.infer<typeof ReviewPointSchema>;
export type SellerResearch = z.infer<typeof SellerResearchSchema>;
export type SellerReport = z.infer<typeof SellerReportSchema>;

export type Chat = { pool: Pool; last_message: Message | null; unread_count: number };

export type Notification = {
  id: number;
  kind: 'join' | 'ready' | 'nudge' | 'answer' | 'mention' | 'report';
  actor_name: string | null;
  pool_id: number;
  pool_title: string;
  member_count: number;
  target_size: number;
  unread: boolean;
  created_at: string;
};

export type NewPool = {
  title: string;
  description: string;
  category: Category;
  city: string;
  target_size: number;
  deadline: string | null;
};

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}

async function appendFile(form: FormData, uri: string) {
  // Expo's fetch rejects React Native's { uri, name, type } shape, so phones send a File.
  if (Platform.OS === 'web') form.append('file', await (await fetch(uri)).blob(), 'upload');
  else form.append('file', new File(uri) as unknown as Blob);
}

export function fileUrl(path: string) {
  return `${BASE_URL}${path}`;
}

export function isNotFound(error: unknown) {
  return error instanceof ApiError && error.status === 404;
}

let authToken: string | null = null;
let onSessionEnded: (() => void) | null = null;

export function setSessionEndedHandler(handler: (() => void) | null) {
  onSessionEnded = handler;
}

export function setAuthToken(token: string | null) {
  authToken = token;
}

async function request<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      method,
      headers: {
        ...(body === undefined || body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      },
      body: body === undefined || body instanceof FormData ? body : JSON.stringify(body),
    });
  } catch (caught) {
    console.warn(`Request failed: ${method} ${path}`, caught);
    const detail = body instanceof FormData && caught instanceof Error ? ` (${caught.message})` : '';
    throw new ApiError(0, `Can't reach Toli. Check your connection and try again.${detail}`);
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    // Without a token this is a failed sign-in, which the sign-in screen explains.
    if (response.status === 401 && authToken) onSessionEnded?.();
    const message = typeof data?.error?.message === 'string' ? data.error.message : 'Something went wrong. Please try again.';
    throw new ApiError(response.status, message, data?.error?.code);
  }
  return data as T;
}

export const api = {
  requestOtp: (phone: string) => request<{ status: string }>('/auth/request-otp', 'POST', { phone }),
  verifyOtp: (phone: string, code: string) =>
    request<{ access_token: string }>('/auth/verify-otp', 'POST', { phone, code }),
  logoutEverywhere: () => request<null>('/auth/logout-all', 'POST'),
  getMe: () => request<User>('/me'),
  updateMe: (name: string) => request<User>('/me', 'PATCH', { name }),

  listPools: (filters: {
    category?: Category;
    mine?: boolean;
    city?: string | null;
    q?: string;
    limit?: number;
    offset?: number;
  }) => {
    const params = new URLSearchParams();
    if (filters.category) params.set('category', filters.category);
    if (filters.mine) params.set('mine', 'true');
    if (filters.city) params.set('city', filters.city);
    if (filters.q) params.set('q', filters.q);
    if (filters.limit) params.set('limit', String(filters.limit));
    if (filters.offset) params.set('offset', String(filters.offset));
    return request<Pool[]>(`/pools?${params.toString()}`);
  },
  listCities: () => request<City[]>('/cities'),
  getPool: (id: number) => request<Pool>(`/pools/${id}`),
  previewPool: (code: string) => request<PoolPreview>(`/public/pools/${encodeURIComponent(code)}`),
  createPool: (pool: NewPool) => request<Pool>('/pools', 'POST', pool),
  joinPool: (id: number) => request<Pool>(`/pools/${id}/join`, 'POST'),
  leavePool: (id: number) => request<Pool>(`/pools/${id}/leave`, 'POST'),
  closePool: (id: number) => request<Pool>(`/pools/${id}/close`, 'POST'),
  deletePool: (id: number) => request<null>(`/pools/${id}`, 'DELETE'),

  listMembers: (id: number) => request<Member[]>(`/pools/${id}/members`),
  getSellerDraft: (id: number) => request<{ body: string }>(`/pools/${id}/seller-draft`),
  setMuted: (id: number, muted: boolean) => request<Pool>(`/pools/${id}/mute`, 'PUT', { muted }),

  startReport: (poolId: number) => request<unknown>(`/pools/${poolId}/reports`, 'POST'),
  getReport: async (poolId: number, reportId: number) =>
    SellerReportSchema.parse(await request<unknown>(`/pools/${poolId}/reports/${reportId}`)),

  uploadFile: async (poolId: number, kind: FileKind, uri: string) => {
    const form = new FormData();
    form.append('kind', kind);
    await appendFile(form, uri);
    return request<PoolDocument>(`/pools/${poolId}/files`, 'POST', form);
  },
  listDocuments: (poolId: number) => request<PoolDocument[]>(`/pools/${poolId}/documents`),
  getDocumentLink: (poolId: number, fileId: number) =>
    request<{ url: string }>(`/pools/${poolId}/documents/${fileId}/link`, 'POST'),

  checkQuote: async (uri: string, category: Category | null) => {
    const form = new FormData();
    if (category) form.append('category', category);
    await appendFile(form, uri);
    return QuoteCheckSchema.parse(await request<unknown>('/quotes/check', 'POST', form));
  },
  listQuotes: (filters: { category?: Category; city?: string | null; q?: string }) => {
    const params = new URLSearchParams();
    if (filters.category) params.set('category', filters.category);
    if (filters.city) params.set('city', filters.city);
    if (filters.q) params.set('q', filters.q);
    return request<{ summary: QuoteSummary; items: SharedQuote[] }>(`/quotes?${params.toString()}`);
  },
  shareQuote: (quote: NewQuote) => request<SharedQuote>('/quotes', 'POST', quote),
  deleteQuote: (id: number) => request<null>(`/quotes/${id}`, 'DELETE'),
  getCoaching: (details: CoachRequest) => request<CoachAdvice>('/quotes/coach', 'POST', details),

  getOutcomes: (poolId: number) => request<OutcomeSummary>(`/pools/${poolId}/outcomes`),
  reportOutcome: (
    poolId: number,
    outcome: { bought: boolean; final_price_rupees: number | null; saved_rupees: number | null },
  ) => request<OutcomeSummary>(`/pools/${poolId}/outcomes/mine`, 'PUT', outcome),

  getSellerProfile: () => request<SellerProfile | null>('/sellers/me'),
  applyAsSeller: (profile: { business_name: string; city: string; categories: Category[] }) =>
    request<SellerProfile>('/sellers/me', 'PUT', profile),
  getSellerInbox: () => request<InboxPool[]>('/sellers/inbox'),
  makeOffer: (poolId: number, offer: { amount_rupees: number; terms: string }) =>
    request<Offer>(`/pools/${poolId}/offers/mine`, 'PUT', offer),
  listOffers: (poolId: number) => request<Offer[]>(`/pools/${poolId}/offers`),

  listChats: () => request<Chat[]>('/chats'),
  markRead: (poolId: number, lastId: number) =>
    request<null>(`/pools/${poolId}/read`, 'POST', { last_id: lastId }),
  listMessages: (poolId: number, page: { afterId?: number; beforeId?: number; limit?: number }) => {
    const params = new URLSearchParams();
    if (page.afterId) params.set('after_id', String(page.afterId));
    if (page.beforeId) params.set('before_id', String(page.beforeId));
    if (page.limit) params.set('limit', String(page.limit));
    return request<Message[]>(`/pools/${poolId}/messages?${params.toString()}`);
  },
  postMessage: (poolId: number, body: string) =>
    request<Message>(`/pools/${poolId}/messages`, 'POST', { body }),

  listNotifications: () => request<Notification[]>('/notifications'),
  markNotificationsRead: () => request<null>('/notifications/read', 'POST'),
};
