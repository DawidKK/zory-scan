import { useState, type ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';

/**
 * Rozwinięte sekcje panelu. Bez pamiętania: każde otwarcie słupa / szafy zaczyna od `initial`
 * (edycja i karta: wszystko zwinięte, nowy obiekt: to, co trzeba wypełnić).
 */
export function useOpenSections(initial: string[] = []) {
  const [open, setOpen] = useState(initial);
  const toggle = (id: string) => setOpen((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));
  return { open, toggle };
}

/** Zwijana sekcja; zwinięta pokazuje jednolinijkowe streszczenie. */
export function Section({
  id,
  title,
  summary,
  open,
  toggle,
  children,
}: {
  id: string;
  title: string;
  summary: string;
  open: string[];
  toggle: (id: string) => void;
  children: ReactNode;
}) {
  const expanded = open.includes(id);
  return (
    <section className={`fold ${expanded ? 'fold-open' : ''}`}>
      <button
        type="button"
        className="fold-head"
        aria-expanded={expanded}
        aria-controls={`fold-${id}`}
        onClick={() => toggle(id)}
      >
        <ChevronRight size={14} strokeWidth={1.75} className="fold-chevron" />
        <span className="fold-title">{title}</span>
        {!expanded && <span className="fold-summary">{summary}</span>}
      </button>
      {expanded && (
        <div className="fold-body" id={`fold-${id}`}>
          {children}
        </div>
      )}
    </section>
  );
}
