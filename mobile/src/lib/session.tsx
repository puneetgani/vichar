import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { api, ApiError, setAuthToken, setSessionEndedHandler, type User } from '@/lib/api';
import { queryClient } from '@/lib/queryClient';
import { tokenStore } from '@/lib/tokenStore';

const TOKEN_KEY = 'vichar.token';

type Session = {
  loading: boolean;
  token: string | null;
  user: User | null;
  signIn: (token: string) => Promise<User>;
  setUser: (user: User) => void;
  signOut: () => Promise<void>;
};

const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);

  const signOut = useCallback(async () => {
    await tokenStore.remove(TOKEN_KEY);
    setAuthToken(null);
    setToken(null);
    setUser(null);
    // Cached pools and chats belong to the person who just left.
    queryClient.clear();
  }, []);

  useEffect(() => {
    setSessionEndedHandler(() => {
      signOut();
    });
    return () => setSessionEndedHandler(null);
  }, [signOut]);

  const signIn = useCallback(async (newToken: string) => {
    setAuthToken(newToken);
    const me = await api.getMe();
    await tokenStore.set(TOKEN_KEY, newToken);
    setToken(newToken);
    setUser(me);
    return me;
  }, []);

  useEffect(() => {
    async function restore() {
      const saved = await tokenStore.get(TOKEN_KEY);
      if (!saved) return;
      setAuthToken(saved);
      try {
        setUser(await api.getMe());
        setToken(saved);
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          await signOut();
        } else {
          // Offline at launch: stay signed in and let screens show their own errors.
          setToken(saved);
        }
      }
    }
    restore().finally(() => setLoading(false));
  }, [signOut]);

  const value = useMemo(
    () => ({ loading, token, user, signIn, setUser, signOut }),
    [loading, token, user, signIn, signOut],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const session = useContext(SessionContext);
  if (!session) throw new Error('useSession must be used inside SessionProvider');
  return session;
}
