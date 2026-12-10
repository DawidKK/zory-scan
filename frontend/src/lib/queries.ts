import { useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api';
import { buildIndex } from './network';
import type { Point, PointsDelta } from './types';

// Cała lista słupów waży ponad 5 MB, więc pobieramy ją raz, a potem tylko zmiany (zwykle kilka słupów).
const POINTS_REFRESH_MS = 60_000;
/** Czas serwera z ostatniej odpowiedzi; następne pytanie dostaje zmiany od tej chwili. */
let pointsSince = 0;

/** Nakłada zmiany na listę. Bez zmian zwraca tę samą tablicę, żeby indeks sieci nie liczył się od nowa. */
export function mergePoints(old: Point[], { points, deleted }: Pick<PointsDelta, 'points' | 'deleted'>): Point[] {
  if (!points.length && !deleted.length) return old;
  const fresh = new Set(points.map((p) => p.id));
  const gone = new Set(deleted);
  // słup obecny w `points` istnieje teraz na serwerze, nawet jeśli wcześniej był na liście usuniętych
  const kept = old.filter((p) => !fresh.has(p.id) && !gone.has(p.id));
  return [...points, ...kept].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export const usePoints = () => {
  const qc = useQueryClient();
  return useQuery({
    queryKey: ['points'],
    queryFn: async () => {
      const old = qc.getQueryData<Point[]>(['points']);
      const res = await api.pointsChanges(old ? pointsSince : 0);
      pointsSince = res.serverTime;
      return old ? mergePoints(old, res) : res.points;
    },
    refetchInterval: POINTS_REFRESH_MS,
    staleTime: POINTS_REFRESH_MS,
  });
};

export const useScans = () =>
  useQuery({ queryKey: ['scans'], queryFn: () => api.scans(100), refetchInterval: 10_000 });

export const useCabinets = () =>
  useQuery({ queryKey: ['cabinets'], queryFn: api.cabinets, refetchInterval: 30_000 });

/** Szafy + słupy + zbudowany indeks sieci (drzewa obwodów). */
export function useNetwork() {
  const points = usePoints();
  const cabinets = useCabinets();
  const p = points.data;
  const c = cabinets.data;
  const idx = useMemo(() => buildIndex(c ?? [], p ?? []), [c, p]);
  return {
    idx,
    points: p ?? [],
    cabinets: c ?? [],
    isLoading: points.isLoading || cabinets.isLoading,
    error: points.error ?? cabinets.error,
  };
}
