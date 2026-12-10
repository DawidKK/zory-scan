import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSearchParams } from 'react-router-dom';
import { MapContainer, Marker, Polyline, TileLayer, Tooltip, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import Supercluster, { type PointFeature } from 'supercluster';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronsLeft, ChevronsRight, ListChecks, PenLine, Search, X } from 'lucide-react';
import { api } from '../../lib/api';
import { useNetwork, useScans } from '../../lib/queries';
import { deviceLabel, fullDate, isFresh, timeAgo } from '../../lib/format';
import {
  cabinetLabel,
  circuitColor,
  circuitLabel,
  descendants,
  feedOrigin,
  lacks,
  matchesCabinet,
  MISSING_GROUPS,
  type MissingGroup,
  matchesPoint,
  pathBetween,
  pathFromCabinet,
  pointTitle,
  suggestNumber,
  suggestPhase,
  toRoman,
} from '../../lib/network';
import type { Cabinet, Point } from '../../lib/types';
import { PointPanel, type Coords, type PointDefaults } from '../../components/PointPanel';
import { CabinetPanel } from '../../components/CabinetPanel';
import { BulkPointPanel } from '../../components/BulkPointPanel';
import { NetworkTree } from '../../components/NetworkTree';
import { HeatLayer } from '../../components/HeatLayer';
import { useToast } from '../../components/Toast';

/* ---------- Preferencje widoku (per przeglądarka) ---------- */

function usePref<T extends string | boolean>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw == null) return initial;
      return (typeof initial === 'boolean' ? raw === '1' : raw) as T;
    } catch {
      return initial;
    }
  });
  const set = useCallback(
    (v: T) => {
      setValue(v);
      try {
        localStorage.setItem(key, typeof v === 'boolean' ? (v ? '1' : '0') : v);
      } catch {
        /* ignore */
      }
    },
    [key],
  );
  return [value, set] as const;
}

// Domyślny widok: Żory
const DEFAULT_CENTER: [number, number] = [50.0449, 18.7];
const DEFAULT_ZOOM = 14;
/** Od tego przybliżenia przy słupach widać numery. */
const LABEL_ZOOM = 17;
/** Powyżej tylu widocznych słupów łączymy je w grupy (do LABEL_ZOOM). */
const CLUSTER_FROM = 500;

/* ---------- Znaczniki ---------- */

// Słup (oprawa): pinezka w kolorze obwodu (zmienna --pin); bez obwodu czerwona (CSS).
const PIN_SVG =
  '<svg width="26" height="34" viewBox="-1 -1 26 34" aria-hidden="true">' +
  '<path class="pin-body" d="M12 0C5.4 0 0 5.3 0 11.9 0 20.8 12 32 12 32s12-11.2 12-20.1C24 5.3 18.6 0 12 0z"/>' +
  '<circle class="pin-eye" cx="12" cy="12" r="4.5"/></svg>';

const poleIcons = new Map<string, L.DivIcon>();
function poleIcon(
  state: 'normal' | 'fresh' | 'selected' | 'draft',
  planned: boolean,
  count: number,
  dim: boolean,
  color?: string,
) {
  const key = `${state}|${planned}|${count}|${dim}|${color ?? ''}`;
  let icon = poleIcons.get(key);
  if (!icon) {
    const cls = ['pin', state !== 'normal' && `pin-${state}`, planned && 'pin-planned', dim && 'pin-dim']
      .filter(Boolean)
      .join(' ');
    const badge = count > 1 ? `<span class="pin-count">${count}</span>` : '';
    icon = L.divIcon({
      className: '',
      html: `<span class="${cls}"${color ? ` style="--pin:${color}"` : ''}>${PIN_SVG}${badge}</span>`,
      iconSize: [26, 34],
      iconAnchor: [13, 33],
    });
    poleIcons.set(key, icon);
  }
  return icon;
}

const clusterIcon = (count: number, dim: boolean) =>
  L.divIcon({
    className: '',
    html: `<span class="cluster tabular${dim ? ' pin-dim' : ''}">${count}</span>`,
    iconSize: [40, 40],
  });

// Szafa SOU: niebieski kwadrat z błyskawicą — inny kształt niż pinezka słupa.
const SOU_SVG =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<path d="M13 2 4 14h7l-1 8 9-12h-7l1-8z"/></svg>';

const souIcons = new Map<string, L.DivIcon>();
function souIcon(state: 'normal' | 'selected' | 'draft', dim: boolean) {
  const key = `${state}|${dim}`;
  let icon = souIcons.get(key);
  if (!icon) {
    const cls = ['sou', state !== 'normal' && `sou-${state}`, dim && 'sou-dim'].filter(Boolean).join(' ');
    icon = L.divIcon({
      className: '',
      html: `<span class="${cls}">${SOU_SVG}</span>`,
      iconSize: [26, 26],
      iconAnchor: [13, 13],
    });
    souIcons.set(key, icon);
  }
  return icon;
}

/* ---------- Stan ---------- */

type Selection =
  | { kind: 'point'; mode: 'create'; coords: Coords; defaults?: PointDefaults }
  | { kind: 'point'; mode: 'edit'; id: string; coords: Coords }
  | { kind: 'cabinet'; mode: 'create'; coords: Coords }
  | { kind: 'cabinet'; mode: 'edit'; id: string; coords: Coords }
  | null;

type AddMode = 'point' | 'cabinet';
type Draw = { circuitId: string; fromId: string | null } | null;

function ClickHandler({ onClick }: { onClick: (c: Coords) => void }) {
  useMapEvents({ click: (e) => onClick({ lat: e.latlng.lat, lng: e.latlng.lng }) });
  return null;
}

type View = { zoom: number; bbox: [west: number, south: number, east: number, north: number] };

function ViewWatcher({ onView }: { onView: (v: View) => void }) {
  const map = useMapEvents({ moveend: () => report() });
  const report = useCallback(() => {
    // zapas wokół kadru, żeby przy przesuwaniu mapy nie było pustych brzegów
    const b = map.getBounds().pad(0.3);
    onView({ zoom: map.getZoom(), bbox: [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()] });
  }, [map, onView]);
  useEffect(report, [report]);
  return null;
}

/** Podgląd odcinka kabla od słupa „zasilającego” do kursora w trybie rysowania. */
function DrawGhost({ from, color }: { from: Coords | null; color: string }) {
  const [cursor, setCursor] = useState<Coords | null>(null);
  useMapEvents({
    mousemove: (e) => setCursor({ lat: e.latlng.lat, lng: e.latlng.lng }),
    mouseout: () => setCursor(null),
  });
  if (!from || !cursor) return null;
  return (
    <Polyline
      positions={[
        [from.lat, from.lng],
        [cursor.lat, cursor.lng],
      ]}
      pathOptions={{ color, weight: 2, dashArray: '4 6', opacity: 0.9, interactive: false }}
    />
  );
}

function FitOnce({ coords, focus, ready }: { coords: Coords[]; focus: Coords | null; ready: boolean }) {
  const map = useMap();
  const done = useRef(false);
  useEffect(() => {
    if (done.current || !ready || coords.length === 0) return;
    done.current = true;
    if (focus) map.setView([focus.lat, focus.lng], 17);
    else if (coords.length === 1) map.setView([coords[0].lat, coords[0].lng], 16);
    else map.fitBounds(L.latLngBounds(coords.map((p) => [p.lat, p.lng])), { padding: [48, 48], maxZoom: 17 });
  }, [map, coords, focus, ready]);
  return null;
}

export function MapPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const { idx, points, cabinets, isLoading } = useNetwork();
  const { data: scans = [], isLoading: scansLoading } = useScans();
  const [params, setParams] = useSearchParams();
  const focusId = params.get('point');
  const [selection, setSelection] = useState<Selection>(null);
  const [map, setMap] = useState<L.Map | null>(null);
  const [view, setView] = useState<View | null>(null);
  const zoom = view?.zoom ?? DEFAULT_ZOOM;
  const [addMode, setAddMode] = useState<AddMode>('point');
  const [draw, setDraw] = useState<Draw>(null);
  const [pick, setPick] = useState<((p: Point) => void) | null>(null);
  /** Tryb zaznaczania wielu słupów (null = wyłączony). */
  const [multi, setMulti] = useState<Set<string> | null>(null);
  /** Ostatnio kliknięty słup w trybie wielu: początek odcinka przy Shift+klik. */
  const multiAnchor = useRef<string | null>(null);
  const [query, setQuery] = useState('');

  const [showHeat, setShowHeat] = usePref<boolean>('zs_map_heat', false);
  const [showLines, setShowLines] = usePref<boolean>('zs_map_lines', true);
  const [showLabels, setShowLabels] = usePref<boolean>('zs_map_labels', true);
  const [alwaysPoles, setAlwaysPoles] = usePref<boolean>('zs_map_poles', false);
  /** Filtr braków danych: zaznaczone grupy po przecinku (usePref trzyma tekst). */
  const [missingPref, setMissingPref] = usePref<string>('zs_map_missing', '');
  const missing = useMemo(
    () => missingPref.split(',').filter((g): g is MissingGroup => MISSING_GROUPS.some((m) => m.value === g)),
    [missingPref],
  );
  const toggleMissing = (g: MissingGroup) =>
    setMissingPref((missing.includes(g) ? missing.filter((x) => x !== g) : [...missing, g]).join(','));
  /** Szafa, której słupy widać, gdy „Słupy zawsze widoczne” jest wyłączone. Zostaje po zamknięciu panelu. */
  const [activeCabinetId, setActiveCabinetId] = useState<string | null>(null);
  const [scope, setScope] = usePref<string>('zs_map_scope', 'all');
  const [sideTab, setSideTab] = usePref<string>('zs_map_side', 'network');
  const [sideOpen, setSideOpen] = usePref<boolean>('zs_map_side_open', true);
  // Miejsce w lewym pasku (AdminLayout) na filtry; istnieje dopiero po zamontowaniu layoutu.
  const [sidebarSlot, setSidebarSlot] = useState<HTMLElement | null>(null);
  useEffect(() => setSidebarSlot(document.getElementById('sidebar-slot')), []);

  // Mapa zmienia szerokość po schowaniu panelu; Leaflet sam tego nie wykrywa.
  useEffect(() => {
    map?.invalidateSize();
  }, [map, sideOpen]);

  // Zakres widoczności: cała sieć / jedna szafa / nieprzypisane.
  const scopeValid = scope === 'all' || scope === 'unassigned' || idx.cabinets.has(scope);
  const activeScope = scopeValid ? scope : 'all';
  const visibleCabinets = useMemo(
    () => (activeScope === 'all' ? cabinets : cabinets.filter((c) => c.id === activeScope)),
    [activeScope, cabinets],
  );

  // Heatmapa: każdy słup ważony liczbą wszystkich swoich skanów (względem najczęściej skanowanego).
  const heatPoints = useMemo(() => {
    const max = Math.max(0, ...points.map((p) => p.scanCount));
    return points
      .filter((p) => p.scanCount > 0)
      .map((p) => [p.lat, p.lng, max ? p.scanCount / max : 0] as [number, number, number]);
  }, [points]);
  const totalScans = useMemo(() => points.reduce((sum, p) => sum + p.scanCount, 0), [points]);

  const selectedPoint = selection?.kind === 'point' && selection.mode === 'edit' ? idx.points.get(selection.id) ?? null : null;
  const selectedCabinet =
    selection?.kind === 'cabinet' && selection.mode === 'edit' ? idx.cabinets.get(selection.id) ?? null : null;
  const selectedId = selection && selection.mode === 'edit' ? selection.id : null;

  // Podświetlenie: droga zasilania i słupy zasilane z zaznaczonego / obwody zaznaczonej szafy / rysowany obwód /
  // wyniki wyszukiwania (zaznaczenie ma pierwszeństwo przed wyszukiwaniem).
  const q = query.trim().toLowerCase();
  const found = useMemo(
    () =>
      q
        ? {
            points: new Set(points.filter((p) => matchesPoint(p, idx, q)).map((p) => p.id)),
            cabinets: new Set(cabinets.filter((c) => matchesCabinet(c, q)).map((c) => c.id)),
          }
        : null,
    [q, points, cabinets, idx],
  );
  const highlight = useMemo((): {
    circuits: Set<string> | null;
    points: Set<string> | null;
    cabinets?: Set<string>;
  } | null => {
    if (draw) return { circuits: new Set([draw.circuitId]), points: null };
    if (multi?.size) return { circuits: null, points: multi };
    if (selectedPoint?.circuitId && idx.circuits.has(selectedPoint.circuitId)) {
      const set = descendants(selectedPoint.id, idx);
      for (const p of pathFromCabinet(selectedPoint, idx)) set.add(p.id);
      return { circuits: null, points: set };
    }
    if (selectedCabinet) return { circuits: new Set(selectedCabinet.circuits.map((c) => c.id)), points: null };
    if (found) return { circuits: null, ...found };
    return null;
  }, [draw, multi, selectedPoint, selectedCabinet, idx, found]);

  // Zaznaczenie szafy, jej słupa albo rysowanie obwodu ustawia szafę aktywną.
  const cabinetOf = useCallback(
    (circuitId: string | null | undefined) => (circuitId ? idx.circuits.get(circuitId)?.cabinetId : undefined),
    [idx],
  );
  const selectedCabinetId = selectedCabinet?.id ?? cabinetOf(selectedPoint?.circuitId) ?? cabinetOf(draw?.circuitId);
  useEffect(() => {
    if (selectedCabinetId) setActiveCabinetId(selectedCabinetId);
  }, [selectedCabinetId]);

  // Widoczne słupy: filtr zakresu, a przy „Cała sieć” bez „Słupy zawsze widoczne”: słupy aktywnej szafy,
  // zaznaczony słup i wyniki wyszukiwania.
  // Słupy w wybranym zakresie (cała sieć / szafa / nieprzypisane), bez reszty filtrów.
  const scopePoints = useMemo(
    () =>
      activeScope === 'unassigned'
        ? idx.unassigned
        : activeScope === 'all'
          ? points
          : points.filter((p) => cabinetOf(p.circuitId) === activeScope),
    [activeScope, points, idx, cabinetOf],
  );
  const missingCounts = useMemo(
    () => Object.fromEntries(MISSING_GROUPS.map((g) => [g.value, scopePoints.filter((p) => lacks(p, g.value)).length])),
    [scopePoints],
  );

  const visiblePoints = useMemo(() => {
    // Braki danych: wszystkie słupy zakresu z brakami (też przy wyłączonym „Słupy zawsze widoczne”), plus zaznaczone.
    if (missing.length)
      return scopePoints.filter((p) => p.id === selectedId || multi?.has(p.id) || missing.some((g) => lacks(p, g)));
    if (activeScope === 'unassigned') return idx.unassigned;
    if (activeScope !== 'all') return points.filter((p) => cabinetOf(p.circuitId) === activeScope);
    if (alwaysPoles) return points;
    return points.filter(
      (p) =>
        p.id === selectedId ||
        cabinetOf(p.circuitId) === activeCabinetId ||
        found?.points.has(p.id) ||
        multi?.has(p.id),
    );
  }, [missing, scopePoints, activeScope, alwaysPoles, points, idx, cabinetOf, selectedId, activeCabinetId, found, multi]);

  const isHighlighted = (p: Point) =>
    !highlight ||
    (highlight.points ? highlight.points.has(p.id) : !!p.circuitId && !!highlight.circuits?.has(p.circuitId));

  // Dużo słupów: grupy zamiast pinezek, a rysujemy tylko to, co jest w kadrze. Wyróżnione słupy zostają pinezkami.
  const { pins: pinned, clusters } = useMemo(() => {
    if (visiblePoints.length <= CLUSTER_FROM) return { pins: visiblePoints, clusters: null };
    const highlightAsPins = !!highlight && (!highlight.points || highlight.points.size <= CLUSTER_FROM);
    const pins: Point[] = [];
    const rest: PointFeature<{ point: Point }>[] = [];
    for (const p of visiblePoints) {
      if (p.id === selectedId || (highlightAsPins && isHighlighted(p))) pins.push(p);
      else rest.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [p.lng, p.lat] }, properties: { point: p } });
    }
    return { pins, clusters: new Supercluster<{ point: Point }, {}>({ radius: 60, extent: 256, maxZoom: LABEL_ZOOM - 1 }).load(rest) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visiblePoints, highlight, selectedId]);
  const inView = useMemo(() => (clusters && view ? clusters.getClusters(view.bbox, view.zoom) : []), [clusters, view]);
  const shownPoints = [...pinned, ...inView.flatMap((f) => ('point' in f.properties ? [f.properties.point] : []))];

  /* ---------- Akcje ---------- */

  const flyTo = useCallback(
    (c: Coords) => map?.flyTo([c.lat, c.lng], Math.max(map.getZoom(), 16), { duration: 0.4 }),
    [map],
  );

  const selectPoint = useCallback(
    (p: Point, pan = false) => {
      setMulti(null);
      setSelection({ kind: 'point', mode: 'edit', id: p.id, coords: { lat: p.lat, lng: p.lng } });
      if (pan) flyTo(p);
    },
    [flyTo],
  );

  const selectCabinet = useCallback(
    (c: Cabinet, pan = false) => {
      setMulti(null);
      setSelection({ kind: 'cabinet', mode: 'edit', id: c.id, coords: { lat: c.lat, lng: c.lng } });
      if (pan) flyTo(c);
    },
    [flyTo],
  );

  // ?point=<id> (np. z listy skanów) → otwórz panel słupa
  useEffect(() => {
    if (!focusId || points.length === 0) return;
    const p = idx.points.get(focusId);
    if (p) selectPoint(p);
    setParams({}, { replace: true });
  }, [focusId, points.length, idx, setParams, selectPoint]);

  const close = useCallback(() => {
    setSelection(null);
    setPick(null);
  }, []);

  const startDraw = useCallback(
    (circuitId: string) => {
      const poles = idx.byCircuit.get(circuitId) ?? [];
      // Kontynuujemy od ostatnio dodanego słupa obwodu (albo od szafy, gdy obwód jest pusty).
      const last = poles.reduce<Point | null>((a, p) => (!a || p.createdAt > a.createdAt ? p : a), null);
      setSelection(null);
      setPick(null);
      setMulti(null);
      setDraw({ circuitId, fromId: last?.id ?? null });
      const c = idx.circuits.get(circuitId);
      const target = last ?? c?.cabinet;
      if (target) flyTo(target);
    },
    [idx, flyTo],
  );

  /** Włącza zaznaczanie wielu słupów; otwarty słup trafia do zaznaczenia. */
  const startMulti = useCallback(
    (ids: string[] = []) => {
      const seed = selectedPoint && !ids.length ? [selectedPoint.id] : ids;
      setSelection(null);
      setPick(null);
      setDraw(null);
      setMulti(new Set(seed));
      multiAnchor.current = seed[seed.length - 1] ?? null;
    },
    [selectedPoint],
  );

  const selectCircuit = useCallback(
    (circuitId: string) => startMulti((idx.byCircuit.get(circuitId) ?? []).map((p) => p.id)),
    [idx, startMulti],
  );

  const drawCreate = useMutation({
    mutationFn: ({ coords, circuitId, fromId }: { coords: Coords; circuitId: string; fromId: string | null }) =>
      api.createPoint({
        name: '',
        content: '',
        lat: coords.lat,
        lng: coords.lng,
        circuitId,
        parentId: fromId,
        number: suggestNumber(circuitId, fromId, idx).preferred,
        inventoryId: null,
        status: 'existing',
        poleType: null,
        poleTypeOther: '',
        height: null,
        armLength: null,
        armHeight: null,
        armType: null,
        cableLength: null,
        cableType: null,
        fixtures: [{ suffix: null, phase: suggestPhase(fromId, idx), powerW: null, type: null, model: '' }],
      }),
    onSuccess: (saved) => {
      // Od razu do cache, żeby kolejna podpowiedź numeru uwzględniła nowy słup.
      qc.setQueryData<Point[]>(['points'], (old = []) => [{ ...saved, scanCount: 0, lastScanAt: null }, ...old]);
      qc.invalidateQueries({ queryKey: ['points'] });
      setDraw((d) => (d ? { ...d, fromId: saved.id } : d));
    },
    onError: (err) => toast(err.message, 'red'),
  });

  const onMapClick = useCallback(
    (coords: Coords) => {
      if (multi) return;
      if (pick) return setPick(null);
      if (draw) {
        if (!drawCreate.isPending) drawCreate.mutate({ coords, ...draw });
        return;
      }
      setSelection((s) => {
        if (s?.mode === 'create' && s.kind === addMode) return { ...s, coords };
        if (s) return null;
        return { kind: addMode, mode: 'create', coords };
      });
    },
    [multi, pick, draw, drawCreate, addMode],
  );

  const onPointClick = useCallback(
    (p: Point, ev?: MouseEvent) => {
      if (pick) {
        pick(p);
        setPick(null);
        return;
      }
      if (draw) {
        if (p.circuitId === draw.circuitId) setDraw({ ...draw, fromId: p.id });
        else toast('Ten słup należy do innego obwodu', 'red');
        return;
      }
      if (multi) {
        const anchor = multiAnchor.current ? idx.points.get(multiAnchor.current) : undefined;
        if (ev?.shiftKey && anchor) {
          // Shift+klik: cały odcinek linii od poprzednio klikniętego słupa
          const range = pathBetween(anchor, p, idx);
          if (!range) return toast('Odcinek można zaznaczyć tylko w jednym obwodzie', 'red');
          setMulti(new Set([...multi, ...range.map((x) => x.id)]));
        } else {
          const next = new Set(multi);
          if (next.has(p.id)) next.delete(p.id);
          else next.add(p.id);
          setMulti(next);
        }
        multiAnchor.current = p.id;
        return;
      }
      if (ev && (ev.ctrlKey || ev.metaKey)) return startMulti(selectedPoint ? [selectedPoint.id, p.id] : [p.id]);
      selectPoint(p);
    },
    [pick, draw, multi, idx, selectedPoint, startMulti, selectPoint, toast],
  );

  const onCabinetClick = useCallback(
    (c: Cabinet) => {
      if (pick || multi) return;
      if (draw) {
        if (c.circuits.some((x) => x.id === draw.circuitId)) setDraw({ ...draw, fromId: null });
        return;
      }
      selectCabinet(c);
    },
    [pick, multi, draw, selectCabinet],
  );

  // Esc: najpierw anuluje wskazywanie, potem kończy rysowanie.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (pick) setPick(null);
      else if (multi) setMulti(null);
      else if (draw) setDraw(null);
      // panel zamyka się sam; dopiero kolejne Esc chowa słupy aktywnej szafy
      else if (!selection) setActiveCabinetId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pick, multi, draw, selection]);

  const setCoords = useCallback((coords: Coords) => setSelection((s) => (s ? { ...s, coords } : s)), []);

  const dragHandlers = useMemo(
    () => ({
      dragend: (e: L.DragEndEvent) => {
        const { lat, lng } = (e.target as L.Marker).getLatLng();
        setCoords({ lat, lng });
      },
    }),
    [setCoords],
  );

  const requestPick = useCallback((cb: (p: Point) => void) => setPick(() => cb), []);
  const cancelPick = useCallback(() => setPick(null), []);

  /* ---------- Linie kablowe ---------- */

  const lines = useMemo(() => {
    if (!showLines) return [];
    return visiblePoints.flatMap((p) => {
      const c = p.circuitId ? idx.circuits.get(p.circuitId) : undefined;
      const origin = c && feedOrigin(p, idx);
      if (!c || !origin) return [];
      // Pozycja zaznaczonego słupa podąża za przeciąganiem.
      const pos = selection?.kind === 'point' && selection.mode === 'edit' && selection.id === p.id ? selection.coords : p;
      const parentSel =
        selection?.kind === 'point' && selection.mode === 'edit' && selection.id === p.parentId ? selection.coords : null;
      const cabSel =
        !p.parentId && selection?.kind === 'cabinet' && selection.mode === 'edit' && selection.id === c.cabinetId
          ? selection.coords
          : null;
      const from = parentSel ?? cabSel ?? origin;
      return [
        {
          id: p.id,
          positions: [
            [from.lat, from.lng],
            [pos.lat, pos.lng],
          ] as [number, number][],
          color: circuitColor(c.number),
          planned: p.status === 'planned',
          active: isHighlighted(p),
        },
      ];
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showLines, visiblePoints, idx, selection, highlight]);

  const labelsOn = showLabels && zoom >= LABEL_ZOOM;
  const drawCircuit = draw ? idx.circuits.get(draw.circuitId) : undefined;
  const drawFrom = draw?.fromId ? idx.points.get(draw.fromId) : undefined;
  const drawNext = draw ? suggestNumber(draw.circuitId, draw.fromId, idx).preferred : null;
  const drawOrigin: Coords | null = drawFrom ?? drawCircuit?.cabinet ?? null;

  // Rysowany obwód zniknął (np. usunięty w innej karcie) → kończymy rysowanie.
  useEffect(() => {
    if (draw && !isLoading && !drawCircuit) setDraw(null);
  }, [draw, drawCircuit, isLoading]);

  // Słup usunięty w międzyczasie po prostu wypada z zaznaczenia.
  const multiPoints = multi ? [...multi].flatMap((id) => idx.points.get(id) ?? []) : [];

  const fitCoords = useMemo<Coords[]>(() => [...points, ...cabinets], [points, cabinets]);
  const focusPoint = focusId ? idx.points.get(focusId) ?? null : null;

  const filterItems = (
    <>
      <label className="map-filter map-filter-select">
        <select className="select select-sm" value={activeScope} onChange={(e) => setScope(e.target.value)}>
          <option value="all">Cała sieć</option>
          {cabinets.map((c) => (
            <option key={c.id} value={c.id}>
              {cabinetLabel(c)}
              {c.name ? ` · ${c.name}` : ''}
            </option>
          ))}
          <option value="unassigned">Nieprzypisane słupy</option>
        </select>
      </label>
      <label className="map-filter" title="Wyłączone: widać szafy, a słupy tylko wybranej szafy">
        <input type="checkbox" checked={alwaysPoles} onChange={(e) => setAlwaysPoles(e.target.checked)} />
        Słupy zawsze widoczne
      </label>
      <label className="map-filter">
        <input type="checkbox" checked={showLines} onChange={(e) => setShowLines(e.target.checked)} />
        Linie kablowe
      </label>
      <label className="map-filter" title={`Widoczne od przybliżenia ${LABEL_ZOOM}`}>
        <input type="checkbox" checked={showLabels} onChange={(e) => setShowLabels(e.target.checked)} />
        Numery słupów
        {showLabels && zoom < LABEL_ZOOM && <span className="map-filter-meta">przybliż</span>}
      </label>
      <label className="map-filter">
        <input type="checkbox" checked={showHeat} onChange={(e) => setShowHeat(e.target.checked)} />
        Heatmapa skanów
        <span className="map-filter-meta tabular">{totalScans}</span>
      </label>
      <div className="map-filter-group" role="group" aria-label="Braki danych">
        <span className="map-filter-group-title">Braki danych</span>
        {MISSING_GROUPS.map((g) => (
          <label key={g.value} className="map-filter" title={`Słupy: ${g.hint}`}>
            <input type="checkbox" checked={missing.includes(g.value)} onChange={() => toggleMissing(g.value)} />
            {g.label}
            <span className="map-filter-meta tabular">{missingCounts[g.value]}</span>
          </label>
        ))}
      </div>
    </>
  );

  return (
    <div className="page page-full">
      <header className="topbar">
        <h1 className="topbar-title">Mapa</h1>
        <span className="topbar-meta tabular">
          {isLoading ? '…' : `${cabinets.length} SOU · ${points.length} słupów`}
        </span>
        <span className="spacer" />
        <label className="search">
          <Search size={14} strokeWidth={1.75} />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && setQuery('')}
            placeholder="Szukaj szaf / słupów"
            aria-label="Szukaj szaf i słupów na mapie"
          />
        </label>
        <span className="spacer" />
        <button
          className={`btn btn-secondary btn-sm ${multi ? 'btn-active' : ''}`}
          aria-pressed={!!multi}
          onClick={() => (multi ? setMulti(null) : startMulti())}
          title="Zaznacz kilka słupów i edytuj je razem (albo Ctrl+klik na słupie)"
        >
          <ListChecks size={14} strokeWidth={1.75} />
          Zaznacz wiele
        </button>
        <span className="topbar-hint">Kliknij na mapie, aby dodać</span>
        <div className="segmented" role="group" aria-label="Co dodaje kliknięcie na mapie">
          <button
            className={`segmented-item ${addMode === 'point' ? 'segmented-item-active' : ''}`}
            aria-pressed={addMode === 'point'}
            onClick={() => setAddMode('point')}
          >
            <span className="seg-pin" aria-hidden="true" />
            Słup
          </button>
          <button
            className={`segmented-item ${addMode === 'cabinet' ? 'segmented-item-active' : ''}`}
            aria-pressed={addMode === 'cabinet'}
            onClick={() => setAddMode('cabinet')}
          >
            <span className="sou-swatch" aria-hidden="true" />
            SOU
          </button>
        </div>
      </header>

      <div className="map-layout">
        <div className={`map-wrap ${draw || pick ? 'map-wrap-crosshair' : ''}`}>
          <MapContainer ref={setMap} center={DEFAULT_CENTER} zoom={DEFAULT_ZOOM} className="map" zoomControl>
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
              url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
              maxZoom={19}
            />
            <ClickHandler onClick={onMapClick} />
            <ViewWatcher onView={setView} />
            <FitOnce coords={fitCoords} focus={focusPoint} ready={!isLoading} />
            {showHeat && heatPoints.length > 0 && <HeatLayer points={heatPoints} />}

            {lines.map((l) => (
              <Polyline
                key={`${l.id}-${l.active}-${l.planned}`}
                positions={l.positions}
                pathOptions={{
                  color: l.color,
                  weight: highlight && l.active ? 5 : 3,
                  opacity: l.active ? 0.95 : 0.3,
                  dashArray: l.planned ? '7 6' : undefined,
                  lineCap: 'round',
                  interactive: false,
                }}
              />
            ))}

            {draw && drawCircuit && <DrawGhost from={drawOrigin} color={circuitColor(drawCircuit.number)} />}

            {visibleCabinets.map((c) => {
              const isSelected = selection?.kind === 'cabinet' && selection.mode === 'edit' && selection.id === c.id;
              const pos: [number, number] = isSelected ? [selection.coords.lat, selection.coords.lng] : [c.lat, c.lng];
              const dim = highlight?.cabinets
                ? !highlight.cabinets.has(c.id)
                : !!highlight && !highlight.points && !c.circuits.some((x) => highlight.circuits?.has(x.id)) && !isSelected;
              return (
                <Marker
                  key={c.id}
                  position={pos}
                  icon={souIcon(isSelected ? 'selected' : 'normal', dim)}
                  draggable={isSelected}
                  zIndexOffset={isSelected ? 1100 : 500}
                  eventHandlers={{ click: () => onCabinetClick(c), ...(isSelected ? dragHandlers : {}) }}
                >
                  <Tooltip
                    permanent
                    direction="right"
                    offset={[14, 0]}
                    className="map-label map-label-sou"
                    interactive={false}
                  >
                    {cabinetLabel(c)}
                  </Tooltip>
                </Marker>
              );
            })}

            {inView.map((f) => {
              if (!('cluster' in f.properties)) return null;
              const { cluster_id: id, point_count: count } = f.properties;
              const [lng, lat] = f.geometry.coordinates;
              return (
                <Marker
                  key={`cluster-${id}`}
                  position={[lat, lng]}
                  icon={clusterIcon(count, !!highlight)}
                  title={`Słupy: ${count}. Kliknij, aby przybliżyć`}
                  eventHandlers={{ click: () => map?.flyTo([lat, lng], clusters!.getClusterExpansionZoom(id), { duration: 0.4 }) }}
                />
              );
            })}

            {shownPoints.map((p) => {
              const isSelected = selection?.kind === 'point' && selection.mode === 'edit' && selection.id === p.id;
              const pos: [number, number] = isSelected ? [selection.coords.lat, selection.coords.lng] : [p.lat, p.lng];
              const state = isSelected || multi?.has(p.id) ? 'selected' : draw?.fromId === p.id ? 'selected' : isFresh(p.lastScanAt) ? 'fresh' : 'normal';
              const title = pointTitle(p, idx);
              const circuit = p.circuitId ? idx.circuits.get(p.circuitId) : undefined;
              return (
                <Marker
                  key={p.id}
                  position={pos}
                  icon={poleIcon(state, p.status === 'planned', p.fixtures.length,
                    !isHighlighted(p) && !isSelected,
                    circuit && circuitColor(circuit.number),
                  )}
                  draggable={isSelected}
                  zIndexOffset={isSelected ? 1000 : 0}
                  eventHandlers={{
                    click: (e) => onPointClick(p, e.originalEvent),
                    ...(isSelected ? dragHandlers : {}),
                  }}
                >
                  {labelsOn && p.number ? (
                    <Tooltip
                      key="label"
                      permanent
                      direction="right"
                      offset={[10, -20]}
                      className="map-label"
                      interactive={false}
                    >
                      <span className="tabular">{p.number}</span>
                      {p.fixtures.some((f) => f.phase) && (
                        <span className="map-label-phase">{p.fixtures.map((f) => f.phase ?? '—').join(' ')}</span>
                      )}
                    </Tooltip>
                  ) : (
                    <Tooltip key="hover" direction="top" offset={[0, -32]} className="map-tooltip">
                      {title}
                      {(p.name || p.address) && (
                        <span className="map-tooltip-address">{[p.name, p.address].filter(Boolean).join(' · ')}</span>
                      )}
                    </Tooltip>
                  )}
                </Marker>
              );
            })}

            {selection?.mode === 'create' && (
              <Marker
                position={[selection.coords.lat, selection.coords.lng]}
                icon={selection.kind === 'cabinet' ? souIcon('draft', false) : poleIcon('draft', false, 0, false)}
                draggable
                zIndexOffset={1200}
                eventHandlers={dragHandlers}
              />
            )}
          </MapContainer>

          {draw && drawCircuit && (
            <div className="draw-bar" role="status">
              <span className="circuit-swatch" style={{ background: circuitColor(drawCircuit.number) }} />
              <div className="draw-bar-text">
                <div className="draw-bar-title">
                  Rysowanie: {cabinetLabel(drawCircuit.cabinet)} · {circuitLabel(drawCircuit)}
                </div>
                <div className="draw-bar-meta">
                  Następny słup{' '}
                  <strong className="tabular">
                    {drawCircuit.cabinet.number}/{toRoman(drawCircuit.number)}/{drawNext ?? '?'}
                  </strong>{' '}
                  zasilany z{' '}
                  <strong className="tabular">{drawFrom ? drawFrom.number ?? '?' : cabinetLabel(drawCircuit.cabinet)}</strong>
                  <span className="draw-bar-hint">
                    {' '}
                    · klik na mapie dodaje słup · klik na słup obwodu = odgałęzienie od niego · Esc kończy
                  </span>
                </div>
              </div>
              {draw.fromId && (
                <button className="btn btn-secondary btn-sm" onClick={() => setDraw({ ...draw, fromId: null })}>
                  Od szafy
                </button>
              )}
              <button className="btn btn-secondary btn-sm" onClick={() => setDraw(null)}>
                <X size={14} strokeWidth={1.75} />
                Zakończ
              </button>
            </div>
          )}

          {multi && (
            <div className="draw-bar" role="status">
              <div className="draw-bar-text">
                <div className="draw-bar-title">
                  Zaznaczanie słupów · <span className="tabular">{multi.size}</span>
                </div>
                <div className="draw-bar-meta">
                  Klik dodaje lub odznacza słup · Shift+klik zaznacza odcinek linii od ostatniego · Esc kończy
                </div>
              </div>
              {multi.size > 0 && (
                <button className="btn btn-secondary btn-sm" onClick={() => setMulti(new Set())}>
                  Wyczyść
                </button>
              )}
              <button className="btn btn-secondary btn-sm" onClick={() => setMulti(null)}>
                <X size={14} strokeWidth={1.75} />
                Zakończ
              </button>
            </div>
          )}

          {pick && (
            <div className="draw-bar" role="status">
              <div className="draw-bar-text">
                <div className="draw-bar-title">Wskaż słup zasilający</div>
                <div className="draw-bar-meta">Kliknij słup na mapie · Esc anuluje</div>
              </div>
              <button className="btn btn-secondary btn-sm" onClick={cancelPick}>
                Anuluj
              </button>
            </div>
          )}

          {/* Na telefonie filtry zostają na mapie; na szerokim ekranie są w lewym pasku (portal niżej). */}
          <div className="map-filters">{filterItems}</div>
        </div>

        <aside className={`map-side ${sideOpen ? '' : 'map-side-collapsed'}`} aria-label="Sieć i skany">
          <button
            className="map-side-toggle"
            onClick={() => setSideOpen(!sideOpen)}
            aria-expanded={sideOpen}
            aria-label={sideOpen ? 'Schowaj panel sieci' : 'Pokaż panel sieci'}
            title={sideOpen ? 'Schowaj panel' : 'Pokaż panel'}
          >
            {sideOpen ? <ChevronsRight size={14} strokeWidth={1.75} /> : <ChevronsLeft size={14} strokeWidth={1.75} />}
          </button>
          <div className="side-tabs" role="tablist">
            <button
              role="tab"
              aria-selected={sideTab === 'network'}
              className={`side-tab ${sideTab === 'network' ? 'side-tab-active' : ''}`}
              onClick={() => setSideTab('network')}
            >
              Sieć
              <span className="tabular side-tab-count">{cabinets.length}</span>
            </button>
            <button
              role="tab"
              aria-selected={sideTab === 'scans'}
              className={`side-tab ${sideTab === 'scans' ? 'side-tab-active' : ''}`}
              onClick={() => setSideTab('scans')}
            >
              <span className="dot dot-teal live-dot" />
              Ostatnie skany
              <span className="tabular side-tab-count">{scans.length}</span>
            </button>
          </div>

          <div className="map-side-list">
            {sideTab === 'network' ? (
              isLoading ? (
                <div className="empty">Wczytywanie…</div>
              ) : (
                <NetworkTree
                  idx={idx}
                  cabinets={cabinets}
                  selectedId={selectedId}
                  activeCabinetId={activeCabinetId}
                  drawingCircuitId={draw?.circuitId ?? null}
                  onSelectPoint={(p) => (draw || pick || multi ? onPointClick(p) : selectPoint(p, true))}
                  onSelectCabinet={(c) => {
                    setDraw(null);
                    selectCabinet(c, true);
                  }}
                  onDrawCircuit={startDraw}
                />
              )
            ) : (
              <>
                {scansLoading && <div className="empty">Wczytywanie…</div>}
                {!scansLoading && scans.length === 0 && <div className="empty">Brak skanów</div>}
                {scans.map((s) => {
                  const p = idx.points.get(s.pointId);
                  const active = selectedId === s.pointId;
                  return (
                    <button
                      key={s.id}
                      className={`scan-item ${active ? 'scan-item-active' : ''}`}
                      onClick={() => p && selectPoint(p, true)}
                    >
                      <span className={`dot ${isFresh(s.scannedAt) ? 'dot-teal' : 'dot-muted'}`} />
                      <span className="scan-item-title">
                        {p ? pointTitle(p, idx) : s.pointLabel ?? (s.pointName || 'Słup')}
                      </span>
                      <span className="scan-item-time tabular" title={fullDate(s.scannedAt)}>
                        {timeAgo(s.scannedAt)}
                      </span>
                      <span className="scan-item-meta">{deviceLabel(s.userAgent)}</span>
                    </button>
                  );
                })}
              </>
            )}
          </div>
          {sideTab === 'network' && cabinets.length > 0 && !draw && (
            <div className="side-foot">
              <PenLine size={12} strokeWidth={1.75} />
              Ikona przy obwodzie włącza rysowanie: każde kliknięcie na mapie to kolejny słup.
            </div>
          )}
        </aside>

        {selection?.kind === 'point' && (selection.mode === 'create' || selectedPoint) && (
          <PointPanel
            key={selection.mode === 'edit' ? selection.id : 'new'}
            point={selectedPoint}
            coords={selection.coords}
            defaults={selection.mode === 'create' ? selection.defaults : undefined}
            onCoordsChange={setCoords}
            onClose={close}
            onSelectPoint={(p) => selectPoint(p, true)}
            onRequestPick={requestPick}
            onCancelPick={cancelPick}
            picking={!!pick}
            onSaved={(p) =>
              // Po dodaniu nowego słupa zamykamy formularz; po edycji zostajemy w panelu.
              selection.mode === 'create'
                ? close()
                : setSelection({ kind: 'point', mode: 'edit', id: p.id, coords: { lat: p.lat, lng: p.lng } })
            }
          />
        )}

        {multi && multiPoints.length > 0 && (
          <BulkPointPanel
            points={multiPoints}
            onRemove={(id) => setMulti((m) => m && new Set([...m].filter((x) => x !== id)))}
            onClose={() => setMulti(null)}
          />
        )}

        {selection?.kind === 'cabinet' && (selection.mode === 'create' || selectedCabinet) && (
          <CabinetPanel
            key={selection.mode === 'edit' ? selection.id : 'new-cabinet'}
            cabinet={selectedCabinet}
            coords={selection.coords}
            onCoordsChange={setCoords}
            onClose={close}
            onDrawCircuit={startDraw}
            onSelectCircuit={selectCircuit}
            onSaved={(c) => setSelection({ kind: 'cabinet', mode: 'edit', id: c.id, coords: { lat: c.lat, lng: c.lng } })}
          />
        )}
      </div>
      {sidebarSlot &&
        createPortal(
          <>
            <div className="sidebar-section">Filtry mapy</div>
            <div className="sidebar-filters">{filterItems}</div>
          </>,
          sidebarSlot,
        )}
    </div>
  );
}
