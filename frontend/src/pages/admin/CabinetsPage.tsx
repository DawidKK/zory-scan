import { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, Plus, Search } from 'lucide-react';
import { useNetwork } from '../../lib/queries';
import { cabinetLabel, matchesCabinet, toRoman } from '../../lib/network';
import { CabinetPanel } from '../../components/CabinetPanel';
import { useToast } from '../../components/Toast';
import { cabinetRows, download, exportFileName, toCsv, toXlsx } from '../../lib/export';
import type { Coords } from '../../components/PointPanel';

export function CabinetsPage() {
  const { idx, cabinets, isLoading, error } = useNetwork();
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<{ id: string; coords: Coords } | null>(null);
  const [exporting, setExporting] = useState(false);
  const toast = useToast();

  // Eksport zawsze całej sieci (bez filtra wyszukiwania).
  async function exportAs(ext: 'xlsx' | 'csv') {
    setExporting(true);
    try {
      const rows = cabinetRows(cabinets, idx);
      const blob =
        ext === 'csv' ? new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' }) : await toXlsx(rows);
      download(blob, exportFileName(ext));
    } catch (err) {
      toast(`Nie udało się wyeksportować: ${(err as Error).message}`, 'red');
    } finally {
      setExporting(false);
    }
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return cabinets;
    return cabinets.filter((c) => matchesCabinet(c, q));
  }, [cabinets, query]);

  const selectedCabinet = selected ? cabinets.find((c) => c.id === selected.id) ?? null : null;
  const close = useCallback(() => setSelected(null), []);
  const setCoords = useCallback((coords: Coords) => setSelected((s) => (s ? { ...s, coords } : s)), []);

  return (
    <div className="page">
      <header className="topbar">
        <h1 className="topbar-title">Szafy SOU</h1>
        <span className="topbar-meta tabular">{cabinets.length}</span>
        <span className="spacer" />
        <label className="search">
          <Search size={14} strokeWidth={1.75} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Szukaj, np. SOU-84" />
        </label>
        <div className="segmented" role="group" aria-label="Eksport zestawienia wszystkich szaf">
          <button
            className="segmented-item"
            onClick={() => exportAs('xlsx')}
            disabled={exporting || !cabinets.length}
            title="Zestawienie wszystkich szaf do Excela"
          >
            <Download size={14} strokeWidth={1.75} />
            Excel
          </button>
          <button
            className="segmented-item"
            onClick={() => exportAs('csv')}
            disabled={exporting || !cabinets.length}
            title="Zestawienie wszystkich szaf do CSV (separator ;)"
          >
            CSV
          </button>
        </div>
        <Link className="btn btn-secondary btn-sm" to="/admin">
          <Plus size={14} strokeWidth={1.75} />
          Dodaj na mapie
        </Link>
      </header>

      <div className="list">
        {isLoading && <div className="empty">Wczytywanie…</div>}
        {error && <div className="empty form-error">{error.message}</div>}
        {!isLoading && !error && cabinets.length === 0 && (
          <div className="empty">
            <p className="empty-title">Brak szaf</p>
            <p>
              Dodaj pierwszą szafę SOU na <Link to="/admin">mapie</Link>.
            </p>
          </div>
        )}

        {filtered.map((c) => {
          const poles = c.circuits.reduce((n, o) => n + (idx.byCircuit.get(o.id)?.length ?? 0), 0);
          return (
            <button
              key={c.id}
              className={`row ${selected?.id === c.id ? 'row-active' : ''}`}
              onClick={() => setSelected({ id: c.id, coords: { lat: c.lat, lng: c.lng } })}
            >
              <span className="dot" style={{ background: 'var(--sou-blue)' }} />
              <span className="row-title tabular">{cabinetLabel(c)}</span>
              <span className="row-meta row-content">{[c.name, c.address].filter(Boolean).join(' · ')}</span>
              <span className="row-meta row-hide-sm tabular" title="Obwody">
                {c.circuits.map((o) => toRoman(o.number)).join(' ') || 'brak obwodów'}
              </span>
              <span className="spacer" />
              <span className="row-meta tabular" title="Liczba słupów">
                {poles} słup.
              </span>
            </button>
          );
        })}
      </div>

      {selected && selectedCabinet && (
        <CabinetPanel
          key={selected.id}
          cabinet={selectedCabinet}
          coords={selected.coords}
          onCoordsChange={setCoords}
          onClose={close}
        />
      )}
    </div>
  );
}
