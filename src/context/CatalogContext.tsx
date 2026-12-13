import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { precomputeAllScores, type PrecomputedGameScores } from '../lib/compatibility/fastCatalog';
import type { CatalogStats, GameDetail, GameIndexItem } from '../types/catalog';

interface CatalogContextValue {
  games: GameIndexItem[];
  stats: CatalogStats | null;
  scoreMap: Map<string, PrecomputedGameScores>;
  loading: boolean;
  error: string | null;
  getGameDetail: (slug: string, shardId: number) => Promise<GameDetail | null>;
  prefetchShard: (shardId: number) => void;
}

const CatalogContext = createContext<CatalogContextValue | null>(null);

export function CatalogProvider({ children }: { children: React.ReactNode }) {
  const [games, setGames] = useState<GameIndexItem[]>([]);
  const [stats, setStats] = useState<CatalogStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const shardCacheRef = useRef<Map<number, Map<string, GameDetail>>>(new Map());
  const pendingShardsRef = useRef<Map<number, Promise<Map<string, GameDetail>>>>(new Map());

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const [idxRes, statsRes] = await Promise.all([
          fetch('/data/catalog-index.json'),
          fetch('/data/stats.json'),
        ]);
        if (!idxRes.ok) throw new Error(`Failed to load catalog (${idxRes.status})`);
        const [idxData, statsData] = await Promise.all([
          idxRes.json() as Promise<GameIndexItem[]>,
          statsRes.ok ? (statsRes.json() as Promise<CatalogStats>) : Promise.resolve(null),
        ]);
        if (!cancelled) {
          setGames(idxData);
          setStats(statsData);
          setLoading(false);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load game catalog');
          setLoading(false);
        }
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  const scoreMap = useMemo(() => precomputeAllScores(games), [games]);

  const loadShard = useCallback(async (shardId: number): Promise<Map<string, GameDetail>> => {
    const cached = shardCacheRef.current.get(shardId);
    if (cached) return cached;

    const inflight = pendingShardsRef.current.get(shardId);
    if (inflight) return inflight;

    const padded = String(shardId).padStart(3, '0');
    const promise = fetch(`/data/shards/shard-${padded}.json`)
      .then((res) => {
        if (!res.ok) throw new Error(`Shard ${shardId} load failed`);
        return res.json() as Promise<GameDetail[]>;
      })
      .then((items) => {
        const map = new Map<string, GameDetail>();
        for (const item of items) {
          map.set(item.id, item);
        }
        shardCacheRef.current.set(shardId, map);
        pendingShardsRef.current.delete(shardId);
        return map;
      })
      .catch(() => {
        pendingShardsRef.current.delete(shardId);
        return new Map<string, GameDetail>();
      });

    pendingShardsRef.current.set(shardId, promise);
    return promise;
  }, []);

  const prefetchShard = useCallback(
    (shardId: number) => {
      if (!shardCacheRef.current.has(shardId) && !pendingShardsRef.current.has(shardId)) {
        void loadShard(shardId);
      }
    },
    [loadShard]
  );

  const getGameDetail = useCallback(
    async (slug: string, shardId: number): Promise<GameDetail | null> => {
      const shardMap = await loadShard(shardId);
      return shardMap.get(slug) ?? null;
    },
    [loadShard]
  );

  const value = useMemo<CatalogContextValue>(
    () => ({
      games,
      stats,
      scoreMap,
      loading,
      error,
      getGameDetail,
      prefetchShard,
    }),
    [games, stats, scoreMap, loading, error, getGameDetail, prefetchShard]
  );

  return <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>;
}

export function useCatalog(): CatalogContextValue {
  const ctx = useContext(CatalogContext);
  if (!ctx) throw new Error('useCatalog must be used inside CatalogProvider');
  return ctx;
}
