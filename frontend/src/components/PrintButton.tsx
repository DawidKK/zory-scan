import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer } from 'lucide-react';
import { cabinetLabel, poleLabel } from '../lib/network';
import { useNetwork } from '../lib/queries';
import type { Cabinet, Point } from '../lib/types';
import { CabinetSpec } from './CabinetCard';
import { PointSpec } from './PointCard';

/** Więcej kart naraz przeglądarka renderuje do druku za długo. */
export const PRINT_LIMIT = 150;

interface Props {
  points?: Point[];
  cabinets?: Cabinet[];
}

/**
 * Karty do druku (czarno-białe, jedna na stronę A4). PDF przez „Zapisz jako PDF” w oknie drukowania.
 * Arkusze istnieją w DOM tylko na czas drukowania, poza wydrukiem są ukryte (styl @media print).
 */
export function PrintButton({ points = [], cabinets = [] }: Props) {
  const { idx } = useNetwork();
  const [printing, setPrinting] = useState(false);
  const count = points.length + cabinets.length;
  const tooMany = count > PRINT_LIMIT;

  const docTitle =
    count === 1
      ? points[0]
        ? `Karta słupa ${poleLabel(points[0], idx) ?? points[0].name}`
        : `Karta szafy ${cabinetLabel(cabinets[0])}`
      : `Karty słupów (${count})`;

  useEffect(() => {
    if (!printing) return;
    const prev = document.title;
    document.title = docTitle; // przeglądarka podpowiada go jako nazwę pliku PDF
    const done = () => setPrinting(false);
    window.addEventListener('afterprint', done);
    window.print();
    return () => {
      window.removeEventListener('afterprint', done);
      document.title = prev;
    };
  }, [printing, docTitle]);

  const printedAt = new Date().toLocaleString('pl-PL', { dateStyle: 'short', timeStyle: 'short' });

  return (
    <>
      <button
        type="button"
        className="btn btn-secondary"
        disabled={count === 0 || tooMany || printing}
        onClick={() => setPrinting(true)}
        title={tooMany ? `Najwyżej ${PRINT_LIMIT} kart naraz` : 'Drukuj albo zapisz jako PDF'}
      >
        <Printer size={14} strokeWidth={1.75} />
        PDF{count > 1 && <span className="tabular"> ({count})</span>}
      </button>
      {printing &&
        createPortal(
          <div className="print-root">
            {cabinets.map((c) => (
              <article key={c.id} className="print-sheet">
                <PrintHead kind="Karta szafy SOU" title={cabinetLabel(c)} meta={[c.address, c.name.trim()]} printedAt={printedAt} />
                <CabinetSpec cabinet={c} />
              </article>
            ))}
            {points.map((p) => (
              <article key={p.id} className="print-sheet">
                <PrintHead
                  kind="Karta słupa"
                  title={poleLabel(p, idx) ?? (p.name || 'Słup')}
                  meta={[p.status === 'planned' ? 'Projektowany' : 'Istniejący', p.address]}
                  printedAt={printedAt}
                />
                <PointSpec point={p} />
              </article>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}

function PrintHead({ kind, title, meta, printedAt }: { kind: string; title: string; meta: (string | null)[]; printedAt: string }) {
  return (
    <header className="print-head">
      <div className="print-kind">
        <span>{kind}</span>
        <span className="tabular">Wydruk {printedAt}</span>
      </div>
      <h1 className="print-title tabular">{title}</h1>
      <div className="print-meta">{meta.filter(Boolean).join(' · ')}</div>
    </header>
  );
}
