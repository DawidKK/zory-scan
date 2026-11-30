import { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import { useNetwork } from '../../lib/queries';
import { cabinetLabel, toRoman } from '../../lib/network';
import { CabinetPanel } from '../../components/CabinetPanel';
import type { Coords } from '../../components/PointPanel';

export function CabinetsPage() {
  const { idx, cabinets, isLoading, error } = useNetwork();
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<{ id: string; coords: Coords } | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return cabinets;
    return cabinets.filter((c) =>
      [cabinetLabel(c), c.name, c.notes, c.address ?? '', ...c.circuits.map((o) => o.description)].some((t) =>
        t.toLowerCase().includes(q),
      ),
    );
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
