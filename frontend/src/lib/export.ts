import { cabinetLabel, type NetworkIndex } from './network';
import type { Cabinet, FixtureType } from './types';

/** Kolumny zestawienia szaf (jak w ewidencji urzędu). Puste kolumny: dane, których jeszcze nie zbieramy. */
export const EXPORT_COLUMNS = [
  { header: 'Lp', width: 6 },
  { header: 'nr ewid. Szafy', width: 16 },
  { header: 'lokalizacja szafy', width: 26 },
  { header: 'Ulica', width: 36 },
  { header: 'liczba opraw', width: 12 },
  { header: 'liczba słupów', width: 12 },
  { header: 'moc oprawy', width: 18 },
  { header: 'charakterystyka opraw', width: 22 },
  { header: 'charakterystyka słupów', width: 22 },
  { header: 'dzielnica', width: 18 },
  { header: 'uwagi', width: 24 },
  { header: 'termin obowiązywania gwarancji', width: 18 },
] as const;

type Cell = string | number;

const TYPE_TEXT: Record<FixtureType, string> = { led: 'LED', sodium: 'sodowe', other: 'inne' };

/** "Tadeusza Kościuszki 11, Śródmieście, Żory" → "Tadeusza Kościuszki" (adres z Nominatim, patrz geocode.service). */
export function streetOf(address: string | null): string | null {
  const first = address?.split(',')[0].trim();
  return first ? first.replace(/^ul\.\s*/i, '').replace(/\s+\d+[a-z]?(\/\d+[a-z]?)?$/i, '') || null : null;
}

/** Jedna wartość → ona sama; różne → „100 ×6, 70 ×2” (najczęstsze pierwsze). Brak danych = „b.d.”. */
function summarize<T>(values: (T | null)[], text: (v: T) => Cell): Cell {
  if (!values.length || values.every((v) => v == null)) return '';
  const counts = new Map<T | null, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  if (counts.size === 1) return text(values[0] as T);
  return [...counts]
    .sort((a, b) => b[1] - a[1])
    .map(([v, n]) => `${v == null ? 'b.d.' : text(v)} ×${n}`)
    .join(', ');
}

/** Wiersz na szafę. Liczymy tylko słupy istniejące (projektowane pomijamy); słupy bez szafy nie trafiają do zestawienia. */
export function cabinetRows(cabinets: Cabinet[], idx: NetworkIndex): Cell[][] {
  return [...cabinets]
    .sort((a, b) => a.number.localeCompare(b.number, 'pl', { numeric: true }))
    .map((c, i) => {
      const poles = c.circuits
        .flatMap((o) => idx.byCircuit.get(o.id) ?? [])
        .filter((p) => p.status === 'existing');
      const fixtures = poles.flatMap((p) => p.fixtures);
      const streets = [...new Set(poles.map((p) => streetOf(p.address)).filter((s): s is string => !!s))].sort(
        (a, b) => a.localeCompare(b, 'pl'),
      );
      return [
        i + 1,
        cabinetLabel(c),
        c.name || streetOf(c.address) || '',
        streets.join(', '),
        fixtures.length,
        poles.length,
        summarize(fixtures.map((f) => f.powerW), (w) => w),
        summarize(fixtures.map((f) => f.type), (t) => TYPE_TEXT[t]),
        '',
        '',
        '',
        '',
      ];
    });
}

export function exportFileName(ext: 'xlsx' | 'csv') {
  return `zory-ewidencja-SOU-${new Date().toISOString().slice(0, 10)}.${ext}`;
}

/** CSV pod polskiego Excela: separator „;” (przecinek to separator dziesiętny) i BOM, żeby nie psuć polskich znaków. */
export function toCsv(rows: Cell[][]): string {
  const esc = (v: Cell) => {
    const s = String(v);
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [EXPORT_COLUMNS.map((c) => c.header), ...rows].map((r) => r.map(esc).join(';'));
  return '﻿' + lines.join('\r\n') + '\r\n';
}

export async function toXlsx(rows: Cell[][]): Promise<Blob> {
  // Ładowane dopiero przy eksporcie: exceljs jest duży.
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Szafy SOU', { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = EXPORT_COLUMNS.map((c) => ({ header: c.header, width: c.width }));
  ws.addRows(rows);
  const head = ws.getRow(1);
  head.font = { bold: true };
  head.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: EXPORT_COLUMNS.length } };
  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
