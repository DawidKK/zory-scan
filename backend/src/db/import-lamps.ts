/**
 * Import latarni z GESUT (lamp-extractor/data/lampy_zory.geojson) jako słupów.
 *
 *   npm run db:import-lamps            # lokalna baza; przed zapisem robi jej kopię
 *   npm run db:import-lamps -- --prod  # baza zdalna z DATABASE_URL; kopię zrób wcześniej w Turso
 *
 * Dodaje tylko latarnie o nowym source_id i niczego nie kasuje. Słup dodany ręcznie do 20 m od nowej latarni
 * łączy z nią: przesuwa go na jej miejsce, a obwód, numer, oprawy i ID (kod QR) zostają.
 */
import { constants, copyFileSync, existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { and, eq, isNotNull, isNull } from 'drizzle-orm';
import type { BatchItem } from 'drizzle-orm/batch';
import { config } from '../config';
import { createDb } from './db.module';
import { runMigrations } from './migrate';
import { points } from './schema';

interface LampFeature {
  geometry: { coordinates: [lng: number, lat: number] };
  properties: { id: string; source: string };
}

type LatLng = { lat: number; lng: number };
const SAME_POLE_M = 20;
// Przybliżenie płaskie dla szerokości Żor (50,04°), przy kilkunastu metrach dokładne.
const meters = (a: LatLng, b: LatLng) =>
  Math.hypot((a.lat - b.lat) * 111_132, (a.lng - b.lng) * 111_320 * Math.cos((50.04 * Math.PI) / 180));

/** Łączy słupy z latarniami jeden do jednego, zaczynając od najbliższych par. */
export function pairLamps<P extends LatLng, L extends LatLng>(poles: P[], lamps: L[]): Map<L, P> {
  const near = poles
    .flatMap((pole) => lamps.map((lamp) => ({ pole, lamp, d: meters(pole, lamp) })).filter((x) => x.d <= SAME_POLE_M))
    .sort((a, b) => a.d - b.d);
  const pairs = new Map<L, P>();
  const used = new Set<P>();
  for (const { pole, lamp } of near) {
    if (pairs.has(lamp) || used.has(pole)) continue;
    pairs.set(lamp, pole);
    used.add(pole);
  }
  return pairs;
}

async function main() {
  const isLocal = config.databaseUrl.startsWith('file:');
  if (isLocal === process.argv.includes('--prod')) {
    throw new Error('Flaga --prod jest wymagana dla bazy zdalnej i tylko dla niej. Nic nie zmieniono.');
  }
  const file = resolve(process.cwd(), '../lamp-extractor/data/lampy_zory.geojson');
  const lamps = (JSON.parse(readFileSync(file, 'utf8')) as { features: LampFeature[] }).features;

  const dbFile = config.databaseUrl.replace(/^file:(\/\/)?/, '');
  if (isLocal && existsSync(dbFile)) {
    const backup = dbFile.replace(/(\.db)?$/, `-przed-importem-${new Date().toISOString().replace(/[:.]/g, '-')}.bak.db`);
    copyFileSync(dbFile, backup, constants.COPYFILE_EXCL);
    console.log(`Kopia bazy: ${backup}`);
  }

  await runMigrations();
  const db = createDb();
  const existing = await db.select({ sourceId: points.sourceId }).from(points).where(isNotNull(points.sourceId));
  const known = new Set(existing.map((p) => p.sourceId));
  const inFile = new Set(lamps.map((l) => l.properties.id));

  // Projektowanych nie ma jeszcze w ewidencji, więc nie mają swojej latarni.
  const manual = await db
    .select({ id: points.id, lat: points.lat, lng: points.lng })
    .from(points)
    .where(and(isNull(points.source), eq(points.status, 'existing')));

  const fresh = lamps
    .filter((l) => !known.has(l.properties.id))
    .map(({ geometry, properties }) => ({
      name: '',
      lat: geometry.coordinates[1],
      lng: geometry.coordinates[0],
      source: properties.source,
      sourceId: properties.id,
    }));
  if (known.size && fresh.length > lamps.length / 2) {
    throw new Error(
      `Przerwano, nic nie dodano: ${fresh.length} z ${lamps.length} latarni wygląda na nowe, choć w bazie są już słupy z importu. ` +
        'Prawdopodobnie zmieniły się ID latarni i import zdublowałby słupy. Zobacz lamp-extractor/SPEC.md, sekcja 13.',
    );
  }
  const pairs = pairLamps(manual, fresh);
  const rows = fresh.filter((l) => !pairs.has(l));
  const writes: BatchItem<'sqlite'>[] = [...pairs].map(([{ lat, lng, source, sourceId }, pole]) =>
    db.update(points).set({ lat, lng, source, sourceId, updatedAt: new Date() }).where(eq(points.id, pole.id)),
  );
  for (let i = 0; i < rows.length; i += 500) writes.push(db.insert(points).values(rows.slice(i, i + 500)));
  const [first, ...rest] = writes;
  // batch, nie transaction: leci jednym żądaniem, więc zdalna baza nie przerwie go po limicie czasu transakcji.
  if (first) await db.batch([first, ...rest]);

  const missing = [...known].filter((id) => !inFile.has(id!)).length;
  console.log(`Dodane: ${rows.length}, już były: ${lamps.length - fresh.length}, połączone ze słupami dodanymi ręcznie: ${pairs.size}, w bazie, ale nie w pliku: ${missing}`);
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
