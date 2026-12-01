import { useState, type ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';

/**
 * Rozwinięte sekcje panelu. Przy edycji pamiętane w przeglądarce pod `storageKey`;
 * przy tworzeniu (`fresh`) zawsze `initial` i bez zapisu, bo nowy obiekt ma otwarte to, co trzeba wypełnić.
 */
export function useOpenSections(storageKey: string, initial: string[], fresh: boolean) {
  const [open, setOpen] = useState<string[]>(() => {
    if (fresh) return initial;
    try {
      const raw = localStorage.getItem(storageKey);
      return raw ? (JSON.parse(raw) as string[]) : initial;
    } catch {
      return initial;
    }
  });
  const toggle = (id: string) =>
    setOpen((list) => {
      const next = list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
      if (!fresh) {
        try {
          localStorage.setItem(storageKey, JSON.stringify(next));
        } catch {
          /* ignore */
        }
      }
      return next;
    });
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
