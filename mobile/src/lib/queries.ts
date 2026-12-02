import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { useCallback, useRef } from 'react';

import { api, type Category } from '@/lib/api';
import { useSession } from '@/lib/session';

const POOLS_PER_PAGE = 30;

// Stack screens stay mounted underneath, so a screen refreshes when it's shown again.
export function useRefreshOnFocus(refetch: () => unknown) {
  const firstFocus = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) {
        firstFocus.current = false;
        return;
      }
      refetch();
    }, [refetch]),
  );
}

function useSignedIn() {
  return !!useSession().token;
}

export function usePools(filters: { category?: Category; mine: boolean; city: string | null; q: string }) {
  const signedIn = useSignedIn();
  return useInfiniteQuery({
    queryKey: ['pools', filters],
    queryFn: ({ pageParam }) => api.listPools({ ...filters, limit: POOLS_PER_PAGE, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (lastPage, pages) =>
      lastPage.length === POOLS_PER_PAGE ? pages.length * POOLS_PER_PAGE : undefined,
    placeholderData: keepPreviousData,
    enabled: signedIn,
  });
}

export function useQuotes(filters: { category?: Category; city: string | null; q?: string }) {
  const signedIn = useSignedIn();
  return useQuery({
    queryKey: ['quotes', filters],
    queryFn: () => api.listQuotes(filters),
    placeholderData: keepPreviousData,
    enabled: signedIn,
  });
}

export function useOutcomes(poolId: number, enabled: boolean) {
  return useQuery({ queryKey: ['outcomes', poolId], queryFn: () => api.getOutcomes(poolId), enabled });
}

export function useOffers(poolId: number, enabled: boolean) {
  return useQuery({ queryKey: ['offers', poolId], queryFn: () => api.listOffers(poolId), enabled });
}

export function useSellerProfile() {
  const signedIn = useSignedIn();
  return useQuery({ queryKey: ['seller'], queryFn: api.getSellerProfile, enabled: signedIn });
}

export function useSellerInbox(enabled: boolean) {
  return useQuery({ queryKey: ['seller-inbox'], queryFn: api.getSellerInbox, enabled });
}

export function usePool(id: number) {
  const signedIn = useSignedIn();
  return useQuery({ queryKey: ['pool', id], queryFn: () => api.getPool(id), enabled: signedIn && id > 0 });
}

export function useMembers(id: number) {
  const signedIn = useSignedIn();
  return useQuery({ queryKey: ['members', id], queryFn: () => api.listMembers(id), enabled: signedIn && id > 0 });
}

export function useChats() {
  const signedIn = useSignedIn();
  return useQuery({ queryKey: ['chats'], queryFn: api.listChats, enabled: signedIn });
}

export function useNotifications() {
  const signedIn = useSignedIn();
  return useQuery({ queryKey: ['notifications'], queryFn: api.listNotifications, enabled: signedIn });
}

export function useCities() {
  const signedIn = useSignedIn();
  return useQuery({ queryKey: ['cities'], queryFn: api.listCities, enabled: signedIn });
}

export function useReport(poolId: number, reportId: number) {
  const signedIn = useSignedIn();
  return useQuery({
    queryKey: ['report', poolId, reportId],
    queryFn: () => api.getReport(poolId, reportId),
    enabled: signedIn && poolId > 0 && reportId > 0,
  });
}

export function useDocuments(poolId: number, enabled: boolean) {
  return useQuery({ queryKey: ['documents', poolId], queryFn: () => api.listDocuments(poolId), enabled });
}
