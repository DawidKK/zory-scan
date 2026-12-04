/**
 * Przywraca z kopii bazy słupy, których brakuje w bazie docelowej (DATABASE_URL), razem z oprawami i skanami.
 *
 *   BACKUP_DATABASE_URL=… BACKUP_DATABASE_AUTH_TOKEN=… npm run db:restore-points            # tylko pokazuje, ile ich jest
 *   BACKUP_DATABASE_URL=… BACKUP_DATABASE_AUTH_TOKEN=… npm run db:restore-points -- --apply # zapisuje
 *
 * Słupy zachowują ID, więc wydrukowane kody QR działają dalej. Kopii nie zmienia.
 */
import { createClient, type Client, type InStatement, type Row } from '@libsql/client';
import { config } from '../config';

type Data = Record<string, Row[string]>;

// Surowe wiersze zamiast schematu Drizzle: kopia może być starsza niż ostatnia migracja.
const readAll = async (db: Client, table: string): Promise<Data[]> => {
  const { rows, columns } = await db.execute(`SELECT * FROM ${table}`);
  return rows.map((r) => Object.fromEntries(columns.map((c) => [c, r[c]])));
};

function inserts(table: string, rows: Data[]): InStatement[] {
  if (!rows.length) return [];
  const cols = Object.keys(rows[0]);
  const tuple = `(${cols.map(() => '?').join(', ')})`;
  const out: InStatement[] = [];
  for (let i = 0; i < rows.length; i += 500) {
    const part = rows.slice(i, i + 500);
    out.push({
      sql: `INSERT INTO ${table} (${cols.join(', ')}) VALUES ${part.map(() => tuple).join(', ')}`,
      args: part.flatMap((r) => cols.map((c) => r[c])),
    });
  }
  return out;
}

export async function restorePoints(backup: Client, target: Client, apply: boolean) {
  const [old, oldFixtures, oldScans] = await Promise.all(['points', 'fixtures', 'scans'].map((t) => readAll(backup, t)));
  const [current, circuits] = await Promise.all(['points', 'circuits'].map((t) => readAll(target, t)));

  const circuitIds = new Set(circuits.map((c) => c.id));
  const sourceIds = new Set(current.map((p) => p.source_id).filter(Boolean));
  const numbers = new Set(current.map((p) => `${p.circuit_id}|${p.number}`));
  const currentById = new Map(current.map((p) => [p.id, p]));
  const oldById = new Map(old.map((p) => [p.id, p]));

  const missing = old.filter((p) => !currentById.has(p.id));
  // Ta sama latarnia wróciła już ponownym importem: drugi słup byłby duplikatem.
  const restored = missing
    .filter((p) => !p.source_id || !sourceIds.has(p.source_id))
    .map((p): Data => {
      const circuit_id = circuitIds.has(p.circuit_id) ? p.circuit_id : null;
      const taken = circuit_id && p.number && numbers.has(`${circuit_id}|${p.number}`);
      return { ...p, circuit_id, parent_id: null, number: taken ? null : p.number };
    });
  const restoredIds = new Set(restored.map((p) => p.id));
  const after = new Map([...currentById, ...restored.map((p) => [p.id, p] as const)]);

  /** Najbliższy poprzednik z kopii, który spełnia warunek. */
  const ancestor = (p: Data, ok: (id: Row[string]) => boolean) => {
    let id = oldById.get(p.id)!.parent_id;
    while (id && !ok(id)) id = oldById.get(id)?.parent_id ?? null;
    return id ?? null;
  };
  const links: InStatement[] = [];
  for (const p of after.values()) {
    if (!oldById.has(p.id) || !p.circuit_id) continue;
    const parent = ancestor(p, (id) => after.has(id));
    if (!parent || after.get(parent)!.circuit_id !== p.circuit_id) continue;
    // Usunięcie słupa przepięło następniki pod jego poprzednika. Cofamy to, o ile nikt ich potem nie przepiął.
    const bypassed = restoredIds.has(parent) && p.parent_id === ancestor(p, (id) => currentById.has(id));
    if (restoredIds.has(p.id) || bypassed) {
      links.push({ sql: 'UPDATE points SET parent_id = ? WHERE id = ?', args: [parent, p.id] });
    }
  }

  if (apply && restored.length) {
    const ofRestored = (r: Data) => restoredIds.has(r.point_id);
    await target.batch(
      [
        ...inserts('points', restored),
        ...links,
        ...inserts('fixtures', oldFixtures.filter(ofRestored)),
        ...inserts('scans', oldScans.filter(ofRestored)),
      ],
      'write',
    );
  }
  return { restored: restored.length, skipped: missing.length - restored.length };
}

async function main() {
  const url = process.env.BACKUP_DATABASE_URL;
  if (!url) throw new Error('Ustaw BACKUP_DATABASE_URL (adres kopii bazy). Nic nie zmieniono.');
  const apply = process.argv.includes('--apply');
  const backup = createClient({ url, authToken: process.env.BACKUP_DATABASE_AUTH_TOKEN });
  const target = createClient({ url: config.databaseUrl, authToken: config.databaseAuthToken });
  const { restored, skipped } = await restorePoints(backup, target, apply);
  console.log(`Baza docelowa: ${config.databaseUrl}`);
  console.log(`${apply ? 'Przywrócone' : 'Do przywrócenia'}: ${restored}, pominięte (latarnia jest już w bazie): ${skipped}`);
  if (!apply && restored) console.log('Nic nie zapisano. Dodaj --apply, żeby przywrócić.');
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
