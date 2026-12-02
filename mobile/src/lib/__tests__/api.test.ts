import { File } from 'expo-file-system';

import { api, ApiError, fileUrl, setAuthToken, setSessionEndedHandler } from '@/lib/api';

jest.mock('expo-file-system', () => ({
  File: function File(this: { uri: string }, uri: string) {
    this.uri = uri;
  },
}));

function respond(status: number, body: unknown) {
  return { ok: status < 400, status, json: async () => body };
}

const fetchMock = jest.fn();
const report = {
  id: 1,
  pool_id: 2,
  status: 'ready',
  summary: 'Summary',
  created_at: '2026-11-01T00:00:00Z',
  finished_at: null,
  sellers: [
    {
      name: 'Seller',
      kind: 'Dealer',
      area: null,
      website: null,
      ratings: [],
      prices: [],
      praise: [{ point: 'Good', seller_site: false, source_url: 'https://example.com/a' }],
      complaints: [],
    },
  ],
};

beforeEach(() => {
  fetchMock.mockReset();
  globalThis.fetch = fetchMock as never;
  setAuthToken('token');
  setSessionEndedHandler(null);
});

afterEach(() => setAuthToken(null));

test('every request goes to the versioned API with the sign-in token', async () => {
  fetchMock.mockResolvedValue(respond(200, []));
  await api.listChats();
  const [url, options] = fetchMock.mock.calls[0];
  expect(url).toMatch(/\/api\/v1\/chats$/);
  expect(options.headers.Authorization).toBe('Bearer token');
});

test('uploads send a File, because Expo fetch rejects the { uri } shape', async () => {
  fetchMock.mockResolvedValue(respond(201, { id: 1 }));
  const append = jest.spyOn(FormData.prototype, 'append');
  await api.uploadFile(3, 'photo', 'file:///photo.jpg');

  const [, sent] = append.mock.calls.find(([name]) => name === 'file')!;
  expect(sent).toBeInstanceOf(File);
  const [, options] = fetchMock.mock.calls[0];
  expect(options.body).toBeInstanceOf(FormData);
  // fetch adds the multipart boundary itself, so this must stay unset.
  expect(options.headers['Content-Type']).toBeUndefined();
  append.mockRestore();
});

test('server errors keep their message and code', async () => {
  fetchMock.mockResolvedValue(
    respond(429, { error: { code: 'rate_limited', message: 'Try again tomorrow.' } }),
  );
  const error: ApiError = await api.getMe().catch((caught) => caught);
  expect(error).toBeInstanceOf(ApiError);
  expect(error.status).toBe(429);
  expect(error.code).toBe('rate_limited');
  expect(error.message).toBe('Try again tomorrow.');
});

test('an ended session signs the user out', async () => {
  const ended = jest.fn();
  setSessionEndedHandler(ended);
  fetchMock.mockResolvedValue(respond(401, { error: { code: 'unauthorized', message: 'Not signed in' } }));
  await api.getMe().catch(() => undefined);
  expect(ended).toHaveBeenCalledTimes(1);
});

test('a wrong code at sign-in is not an ended session', async () => {
  const ended = jest.fn();
  setSessionEndedHandler(ended);
  setAuthToken(null);
  fetchMock.mockResolvedValue(respond(401, { error: { code: 'unauthorized', message: 'Wrong code' } }));
  await api.verifyOtp('+919800000001', '000000').catch(() => undefined);
  expect(ended).not.toHaveBeenCalled();
});

test('network failures read as a connection problem', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  fetchMock.mockRejectedValue(new Error('offline'));
  await expect(api.getMe()).rejects.toMatchObject({ status: 0 });
  warn.mockRestore();
});

test('reports are checked, and unsafe links are refused', async () => {
  fetchMock.mockResolvedValue(respond(200, report));
  await expect(api.getReport(2, 1)).resolves.toMatchObject({ summary: 'Summary' });

  const unsafe = structuredClone(report);
  unsafe.sellers[0].praise[0].source_url = 'javascript:alert(1)';
  fetchMock.mockResolvedValue(respond(200, unsafe));
  await expect(api.getReport(2, 1)).rejects.toThrow();
});

test('paging and file paths use the API base', async () => {
  fetchMock.mockResolvedValue(respond(200, []));
  await api.listMessages(5, { beforeId: 20, limit: 50 });
  expect(fetchMock.mock.calls[0][0]).toMatch(/\/pools\/5\/messages\?before_id=20&limit=50$/);
  expect(fileUrl('/public/files/a.jpg')).toMatch(/\/api\/v1\/public\/files\/a\.jpg$/);
});
