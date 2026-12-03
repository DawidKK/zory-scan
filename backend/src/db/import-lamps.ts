/**
 * Import latarni z GESUT (lamp-extractor/data/lampy_zory.geojson) jako słupów.
 *
 *   npm run db:import-lamps
 *
 * Dodaje tylko słupy o nowym source_id; istniejących nie zmienia i nie kasuje.
 * Działa wyłącznie na lokalnej bazie plikowej i przed zapisem robi jej kopię.
 */
import { constants, copyFileSync, existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { isNotNull } from 'drizzle-orm';
import { config } from '../config';
import { createDb } from './db.module';
import { runMigrations } from './migrate';
import { points } from './schema';

interface LampFeature {
  geometry: { coordinates: [lng: number, lat: number] };
  properties: { id: string; source: string };
}

async function main() {
  if (!config.databaseUrl.startsWith('file:')) {
    throw new Error('Import działa tylko na lokalnej bazie (DATABASE_URL=file:…). Nic nie zmieniono.');
  }
  const file = resolve(process.cwd(), '../lamp-extractor/data/lampy_zory.geojson');
  const lamps = (JSON.parse(readFileSync(file, 'utf8')) as { features: LampFeature[] }).features;

  const dbFile = config.databaseUrl.replace(/^file:(\/\/)?/, '');
  if (existsSync(dbFile)) {
    const backup = dbFile.replace(/(\.db)?$/, `-przed-importem-${new Date().toISOString().replace(/[:.]/g, '-')}.bak.db`);
    copyFileSync(dbFile, backup, constants.COPYFILE_EXCL);
    console.log(`Kopia bazy: ${backup}`);
  }

  await runMigrations();
  const db = createDb();
  const existing = await db.select({ sourceId: points.sourceId }).from(points).where(isNotNull(points.sourceId));
  const known = new Set(existing.map((p) => p.sourceId));
  const inFile = new Set(lamps.map((l) => l.properties.id));

  const rows = lamps
    .filter((l) => !known.has(l.properties.id))
    .map(({ geometry, properties }) => ({
      name: '',
      lat: geometry.coordinates[1],
      lng: geometry.coordinates[0],
      source: properties.source,
      sourceId: properties.id,
    }));
  if (known.size && rows.length > lamps.length / 2) {
    throw new Error(
      `Przerwano, nic nie dodano: ${rows.length} z ${lamps.length} latarni wygląda na nowe, choć w bazie są już słupy z importu. ` +
        'Prawdopodobnie zmieniły się ID latarni i import zdublowałby słupy. Zobacz lamp-extractor/SPEC.md, sekcja 13.',
    );
  }
  await db.transaction(async (tx) => {
    for (let i = 0; i < rows.length; i += 500) await tx.insert(points).values(rows.slice(i, i + 500));
  });

  const missing = [...known].filter((id) => !inFile.has(id!)).length;
  console.log(`Dodane: ${rows.length}, już były: ${lamps.length - rows.length}, w bazie, ale nie w pliku: ${missing}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
