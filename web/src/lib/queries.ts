"use client";

import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { api, json } from "./api";
import type { Brief, BriefLevel, ImportFile, ImportJob, ImportJobDetail, Instrument, Page, User, WatchlistItem } from "./types";

export const keys = {
  me: ["me"] as const,
  brief: (date: string | null, page: number, levels: BriefLevel[], sectors: string[]) =>
    ["brief", date ?? "latest", page, levels.join(","), sectors.join(",")] as const,
  dates: ["brief-dates"] as const,
  watchlist: (page: number) => ["watchlist", page] as const,
  instruments: (search: string) => ["instruments", search] as const,
  imports: (page: number) => ["imports", page] as const,
  importJob: (id: number) => ["import-job", id] as const,
  importFile: (id: number) => ["import-file", id] as const,
};

const qs = (params: Record<string, string | number | null | undefined>) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value != null && value !== "") search.set(key, String(value));
  const text = search.toString();
  return text ? `?${text}` : "";
};

export const BRIEF_PAGE_SIZE = 12;
export const WATCHLIST_PAGE_SIZE = 8;
const INSTRUMENT_PAGE_SIZE = 20;

export function useMe() {
  return useQuery({ queryKey: keys.me, queryFn: () => api<User>("/auth/me"), staleTime: 5 * 60_000 });
}

export function useBrief(date: string | null, page: number, levels: BriefLevel[] = [], sectors: string[] = []) {
  return useQuery({
    queryKey: keys.brief(date, page, levels, sectors),
    queryFn: () => api<Brief>(`/brief${qs({ date, page, level: levels.join(","), sector: sectors.join(","), limit: BRIEF_PAGE_SIZE })}`),
    // Keep showing the previous date's cards while the next one loads, so the page never blanks.
    placeholderData: keepPreviousData,
  });
}

export function useTradingDates(enabled: boolean) {
  return useQuery({
    queryKey: keys.dates,
    queryFn: () => api<{ dates: string[] }>("/brief/dates").then((r) => r.dates),
    staleTime: Infinity,
    enabled,
  });
}

export function useWatchlist(page: number) {
  return useQuery({
    queryKey: keys.watchlist(page),
    queryFn: () => api<Page<WatchlistItem>>(`/watchlist${qs({ page, limit: WATCHLIST_PAGE_SIZE })}`),
    placeholderData: keepPreviousData,
  });
}

export function useInstrumentSearch(search: string, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: keys.instruments(search),
    queryFn: ({ pageParam }) =>
      api<Page<Instrument>>(`/instruments${qs({ search, page: pageParam, limit: INSTRUMENT_PAGE_SIZE })}`),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.meta.hasNextPage ? last.meta.page + 1 : undefined),
    enabled,
  });
}

/** Anything derived from the watchlist is stale after a change. */
function useInvalidateWatchlist() {
  const client = useQueryClient();
  return () =>
    Promise.all([
      client.invalidateQueries({ queryKey: ["watchlist"] }),
      client.invalidateQueries({ queryKey: ["brief"] }),
      client.invalidateQueries({ queryKey: ["instruments"] }),
    ]);
}

export function useAddToWatchlist() {
  const invalidate = useInvalidateWatchlist();
  return useMutation({
    mutationFn: (symbol: string) => api<WatchlistItem>("/watchlist", { method: "POST", body: json({ symbol }) }),
    onSettled: invalidate,
  });
}

export function useRemoveFromWatchlist(page: number) {
  const client = useQueryClient();
  const invalidate = useInvalidateWatchlist();
  const key = keys.watchlist(page);

  return useMutation({
    mutationFn: (symbol: string) => api<void>(`/watchlist/${encodeURIComponent(symbol)}`, { method: "DELETE" }),
    // Optimistic: the row leaves immediately; it comes back if the server refuses.
    onMutate: async (symbol) => {
      await client.cancelQueries({ queryKey: key });
      const previous = client.getQueryData<Page<WatchlistItem>>(key);
      if (previous) {
        client.setQueryData<Page<WatchlistItem>>(key, {
          data: previous.data.filter((item) => item.symbol !== symbol),
          meta: { ...previous.meta, total: previous.meta.total - 1 },
        });
      }
      return { previous };
    },
    onError: (_error, _symbol, context) => {
      if (context?.previous) client.setQueryData(key, context.previous);
    },
    onSettled: invalidate,
  });
}

export const IMPORTS_PAGE_SIZE = 5;
const isActive = (job?: ImportJob) => job?.status === "queued" || job?.status === "running";

export function useImports(page: number) {
  return useQuery({
    queryKey: keys.imports(page),
    queryFn: () => api<Page<ImportJob>>(`/imports${qs({ page, limit: IMPORTS_PAGE_SIZE })}`),
    placeholderData: keepPreviousData,
  });
}

/** Polls the job while it is queued or running, then stops and refreshes everything built from market data. */
export function useImportJob(id: number | null) {
  const client = useQueryClient();
  return useQuery({
    queryKey: keys.importJob(id ?? 0),
    queryFn: async () => {
      const job = await api<ImportJobDetail>(`/imports/${id}`);
      if (!isActive(job)) {
        await Promise.all(
          ["imports", "brief", "brief-dates", "instruments", "watchlist"].map((key) => client.invalidateQueries({ queryKey: [key] })),
        );
      }
      return job;
    },
    enabled: id !== null,
    refetchInterval: (query) => (isActive(query.state.data) ? 700 : false),
  });
}

/** The file a past web upload was made from, to repair and import again. */
export function useImportFile(id: number | null) {
  return useQuery({
    queryKey: keys.importFile(id ?? 0),
    queryFn: () => api<ImportFile>(`/imports/${id}/file`),
    enabled: id !== null,
    staleTime: Infinity,
  });
}

export function useUploadImport() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => {
      const body = new FormData();
      body.append("file", file);
      return api<ImportJob>("/imports", { method: "POST", body });
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ["imports"] }),
  });
}

export function useAuthMutation<TBody>(path: "/auth/login" | "/auth/register") {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: TBody) => api<User>(path, { method: "POST", body: json(body ?? {}) }),
    onSuccess: (user) => {
      client.clear();
      client.setQueryData(keys.me, user);
    },
  });
}

export function useLogout() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => api<void>("/auth/logout", { method: "POST" }),
    onSettled: () => client.clear(),
  });
}
