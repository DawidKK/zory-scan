import type { ReactNode } from 'react';

/** Sekcja karty (słupa, szafy): nagłówek i lista „etykieta – wartość”. */
export function SpecSection({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="spec">
      <h3 className="spec-title">
        {title}
        {aside && <span className="spec-title-aside">{aside}</span>}
      </h3>
      {children}
    </section>
  );
}

export function SpecList({ children }: { children: ReactNode }) {
  return <dl className="spec-list">{children}</dl>;
}

/** Wiersz karty. Pusta wartość = „—”, żeby było widać, że pole istnieje, ale nie jest uzupełnione. */
export function SpecRow({ label, children, hint }: { label: string; children?: ReactNode; hint?: ReactNode }) {
  const empty = children == null || children === '' || children === false;
  return (
    <div className="spec-row">
      <dt>{label}</dt>
      <dd className={empty ? 'spec-empty' : undefined}>
        {empty ? '—' : children}
        {hint && <span className="spec-hint"> {hint}</span>}
      </dd>
    </div>
  );
}

/** 8.5 → „8,5 m” */
export const withUnit = (v: number | null | undefined, unit: string) =>
  v == null ? null : `${String(v).replace('.', ',')} ${unit}`;
