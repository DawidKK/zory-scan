import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { and, asc, count, eq, getTableColumns, gt, inArray, isNull, max, ne, sql } from 'drizzle-orm';
import type { SQLiteTable } from 'drizzle-orm/sqlite-core';
import type { Role } from '../auth/roles.decorator';
import { DB, Database } from '../db/db.module';
import { circuits, fixtures, points, scans, type Fixture } from '../db/schema';
import { ChangesService, diffPoint } from '../history/changes.service';
import { PhotosService } from '../storage/photos.service';
import { GeocodeService } from './geocode.service';
import { BulkUpdatePointsDto, CreatePointDto, FixtureInputDto, UpdatePointDto } from './points.dto';

const emptyToNull = (s: string | null | undefined) => (s == null ? s : s.trim() || null);

/** Zapas na zapisy, które trwały w chwili poprzedniego pobrania; słup pobrany dwa razy niczego nie psuje. */
const SYNC_OVERLAP_MS = 5_000;
/** Powyżej tylu id taniej przeczytać całą tabelę niż budować ogromne `IN (...)`. */
const MAX_IDS_QUERY = 2_000;

/**
 * Cała tabela jednym tekstem JSON: przy 10 tys. słupów odbieranie z Turso każdej komórki osobno
 * zużywa ok. 3 razy więcej procesora.
 */
async function readAll<T extends SQLiteTable>(db: Database, table: T): Promise<T['$inferSelect'][]> {
  const cols = Object.entries(getTableColumns(table));
  const cells = sql.join(cols.map(([, c]) => sql`${c}`), sql`, `);
  const [{ json }] = await db.select({ json: sql<string>`json_group_array(json_array(${cells}))` }).from(table);
  return (JSON.parse(json) as unknown[][]).map((row) =>
    Object.fromEntries(cols.map(([key, c], i) => [key, row[i] === null ? null : c.mapFromDriverValue(row[i])])),
  ) as T['$inferSelect'][];
}

@Injectable()
export class PointsService implements OnApplicationBootstrap {
  private readonly logger = new Logger(PointsService.name);

  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly geocode: GeocodeService,
    private readonly photos: PhotosService,
    private readonly changes: ChangesService,
  ) {}

  /** Słupy z oprawami i statystyką skanów; z `ids` tylko te słupy (pobieranie samych zmian). */
  async list(ids?: string[]) {
    if (!ids || ids.length <= MAX_IDS_QUERY) return this.load(ids);
    const wanted = new Set(ids);
    return (await this.load()).filter((p) => wanted.has(p.id));
  }

  private async load(ids?: string[]) {
    const [rows, allFixtures, stats] = await Promise.all([
      ids ? this.db.select().from(points).where(inArray(points.id, ids)) : readAll(this.db, points),
      ids ? this.db.select().from(fixtures).where(inArray(fixtures.pointId, ids)) : readAll(this.db, fixtures),
      this.db
        .select({ pointId: scans.pointId, scanCount: count(), lastScanAt: max(scans.scannedAt) })
        .from(scans)
        .where(ids ? inArray(scans.pointId, ids) : undefined)
        .groupBy(scans.pointId),
    ]);
    rows.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    allFixtures.sort((a, b) => a.position - b.position);
    const statsByPoint = new Map(stats.map((s) => [s.pointId, s]));

    const byPoint = new Map<string, Fixture[]>();
    for (const f of allFixtures) {
      const list = byPoint.get(f.pointId) ?? [];
      list.push(f);
      byPoint.set(f.pointId, list);
    }

    return rows.map((p) => ({
      ...p,
      fixtures: byPoint.get(p.id) ?? [],
      scanCount: statsByPoint.get(p.id)?.scanCount ?? 0,
      lastScanAt: statsByPoint.get(p.id)?.lastScanAt ?? null,
    }));
  }

  /**
   * Zmiany listy słupów od `since` (ms, czas serwera z poprzedniej odpowiedzi): słupy zmienione lub zeskanowane
   * i id usuniętych. `since` = 0 → cała lista. Klient odsyła `serverTime` przy następnym pytaniu.
   */
  async changesSince(since: number) {
    const serverTime = Date.now();
    if (!since) return { serverTime, points: await this.list(), deleted: [] as string[] };
    const from = new Date(since - SYNC_OVERLAP_MS);
    const [changed, scanned, deleted] = await Promise.all([
      this.db.select({ id: points.id }).from(points).where(gt(points.updatedAt, from)),
      this.db.selectDistinct({ id: scans.pointId }).from(scans).where(gt(scans.scannedAt, from)),
      this.changes.deletedSince('point', from),
    ]);
    const ids = [...new Set([...changed, ...scanned].map((r) => r.id))];
    return { serverTime, points: ids.length ? await this.list(ids) : [], deleted };
  }

  history(id: string) {
    return this.changes.history('point', id);
  }

  async get(id: string) {
    const point = await this.db.query.points.findFirst({ where: eq(points.id, id) });
    if (!point) throw new NotFoundException('Nie znaleziono słupa');
    const fx = await this.db.select().from(fixtures).where(eq(fixtures.pointId, id)).orderBy(asc(fixtures.position));
    return { ...point, fixtures: fx };
  }

  async create(dto: CreatePointDto, role: Role) {
    const network = await this.resolveNetwork(null, {
      circuitId: dto.circuitId ?? null,
      parentId: dto.parentId ?? null,
      number: emptyToNull(dto.number) ?? null,
    });
    const address = await this.geocode.reverse(dto.lat, dto.lng);
    const [point] = await this.db
      .insert(points)
      .values({
        name: dto.name?.trim() ?? '',
        lat: dto.lat,
        lng: dto.lng,
        content: dto.content ?? '',
        address,
        ...network,
        inventoryId: emptyToNull(dto.inventoryId) ?? null,
        status: dto.status ?? 'existing',
        poleType: dto.poleType ?? null,
        // opis ma sens tylko dla „inny”
        poleTypeOther: dto.poleType === 'other' ? (dto.poleTypeOther?.trim() ?? '') : '',
        height: dto.height ?? null,
        armLength: dto.armLength ?? null,
        armHeight: dto.armHeight ?? null,
        armType: emptyToNull(dto.armType) ?? null,
        cableLength: dto.cableLength ?? null,
        cableType: emptyToNull(dto.cableType) ?? null,
      })
      .returning();
    if (dto.fixtures) await this.replaceFixtures(point.id, dto.fixtures);
    await this.changes.log({ entityType: 'point', entityId: point.id, action: 'create', role });
    return this.get(point.id);
  }

  async update(id: string, dto: UpdatePointDto, role: Role) {
    const current = await this.get(id);
    const moved =
      (dto.lat !== undefined && dto.lat !== current.lat) || (dto.lng !== undefined && dto.lng !== current.lng);
    // Adres pobieramy ponownie tylko wtedy, gdy słup się przesunął (albo jeszcze go nie ma).
    const address =
      moved || current.address == null
        ? await this.geocode.reverse(dto.lat ?? current.lat, dto.lng ?? current.lng)
        : current.address;

    const network = await this.resolveNetwork(current, {
      circuitId: dto.circuitId !== undefined ? dto.circuitId : current.circuitId,
      parentId: dto.parentId !== undefined ? dto.parentId : current.parentId,
      number: dto.number !== undefined ? emptyToNull(dto.number) ?? null : current.number,
    });

    // Słup przechodzi do innego obwodu → słupy, które zasilał, podpinamy pod jego dotychczasowego poprzednika.
    if (network.circuitId !== current.circuitId) {
      await this.db
        .update(points)
        .set({ parentId: current.parentId, updatedAt: new Date() })
        .where(eq(points.parentId, id));
    }

    const { fixtures: fixtureList, ...fields } = dto;
    const poleType = fields.poleType !== undefined ? fields.poleType : current.poleType;
    await this.db
      .update(points)
      .set({
        ...fields,
        ...(fields.name !== undefined ? { name: fields.name.trim() } : {}),
        ...(fields.inventoryId !== undefined ? { inventoryId: emptyToNull(fields.inventoryId) } : {}),
        ...(fields.cableType !== undefined ? { cableType: emptyToNull(fields.cableType) } : {}),
        ...(fields.armType !== undefined ? { armType: emptyToNull(fields.armType) } : {}),
        poleTypeOther: poleType === 'other' ? (fields.poleTypeOther ?? current.poleTypeOther).trim() : '',
        ...network,
        address,
        updatedAt: new Date(),
      })
      .where(eq(points.id, id));

    if (fixtureList) await this.replaceFixtures(id, fixtureList);
    const after = await this.get(id);
    await this.changes.log({ entityType: 'point', entityId: id, action: 'update', role, diff: diffPoint(current, after) });
    return after;
  }

  async photoUpload(id: string) {
    await this.get(id);
    return this.photos.uploadUrls('points', id);
  }

  async setPhoto(id: string, key: string, role: Role) {
    const current = await this.get(id);
    await this.photos.verify('points', id, key);
    await this.db.update(points).set({ photoKey: key, updatedAt: new Date() }).where(eq(points.id, id));
    if (current.photoKey && current.photoKey !== key) await this.photos.delete(current.photoKey);
    await this.logPhoto(id, current.photoKey, key, role);
    return { photoKey: key, ...(await this.photos.urls(key)) };
  }

  /** Usuwa zdjęcie (plik z R2 i klucz z bazy). Słup bez zdjęcia → nic nie robi. */
  async deletePhoto(id: string, role: Role) {
    const current = await this.get(id);
    if (!current.photoKey) return;
    await this.db.update(points).set({ photoKey: null, updatedAt: new Date() }).where(eq(points.id, id));
    await this.photos.delete(current.photoKey);
    await this.logPhoto(id, current.photoKey, null, role);
  }

  private logPhoto(id: string, from: string | null, to: string | null, role: Role) {
    return this.changes.log({ entityType: 'point', entityId: id, action: 'update', role, diff: [{ field: 'photoKey', from, to }] });
  }

  async photo(id: string) {
    return this.photos.urls((await this.get(id)).photoKey);
  }

  /**
   * Wspólna edycja wielu słupów w jednej transakcji. Zmienia tylko podane pola; parametry oprawy trafiają
   * do wszystkich opraw zaznaczonych słupów, a słup bez oprawy dostaje nową. Topologii i numerów nie dotyka.
   */
  async bulkUpdate(dto: BulkUpdatePointsDto, role: Role) {
    const ids = [...new Set(dto.ids)];
    const before = await this.list(ids);
    if (before.length !== ids.length) throw new NotFoundException('Część zaznaczonych słupów już nie istnieje');

    const pointSet = {
      ...(dto.status !== undefined ? { status: dto.status } : {}),
      ...(dto.cableType !== undefined ? { cableType: emptyToNull(dto.cableType) } : {}),
      // opis ma sens tylko dla „inny”
      ...(dto.poleType !== undefined
        ? { poleType: dto.poleType, poleTypeOther: dto.poleType === 'other' ? (dto.poleTypeOther?.trim() ?? '') : '' }
        : {}),
      ...(dto.height !== undefined ? { height: dto.height } : {}),
      ...(dto.armLength !== undefined ? { armLength: dto.armLength } : {}),
      ...(dto.armHeight !== undefined ? { armHeight: dto.armHeight } : {}),
      ...(dto.armType !== undefined ? { armType: emptyToNull(dto.armType) } : {}),
    };
    // Sam opis typu bez zmiany typu → tylko słupy, które już są „inny”.
    const poleTypeOtherOnly = dto.poleType === undefined && dto.poleTypeOther !== undefined;
    const fx = dto.fixture ?? {};
    const fixtureSet = {
      ...(fx.powerW !== undefined ? { powerW: fx.powerW } : {}),
      ...(fx.mountHeight !== undefined ? { mountHeight: fx.mountHeight } : {}),
      ...(fx.ownership !== undefined ? { ownership: fx.ownership } : {}),
      ...(fx.colorTempK !== undefined ? { colorTempK: fx.colorTempK } : {}),
      ...(fx.lumens !== undefined ? { lumens: fx.lumens } : {}),
      ...(fx.manufacturer !== undefined ? { manufacturer: emptyToNull(fx.manufacturer) } : {}),
      ...(fx.lensType !== undefined ? { lensType: emptyToNull(fx.lensType) } : {}),
      // opis ma sens tylko dla „inne”
      ...(fx.type !== undefined ? { type: fx.type, model: fx.type === 'other' ? (fx.model?.trim() ?? '') : '' } : {}),
    };
    // Sam opis bez zmiany typu → tylko oprawy, które już są „inne”.
    const modelOnly = fx.type === undefined && fx.model !== undefined;

    const queries = [];
    if (Object.keys(fixtureSet).length) {
      queries.push(this.db.update(fixtures).set(fixtureSet).where(inArray(fixtures.pointId, ids)));
      const withFixtures = await this.db
        .selectDistinct({ pointId: fixtures.pointId })
        .from(fixtures)
        .where(inArray(fixtures.pointId, ids));
      const has = new Set(withFixtures.map((f) => f.pointId));
      const bare = ids.filter((id) => !has.has(id));
      if (bare.length)
        queries.push(
          this.db
            .insert(fixtures)
            .values(bare.map((pointId) => ({ pointId, model: '', ...fixtureSet, position: 0 }))),
        );
    }
    if (modelOnly)
      queries.push(
        this.db
          .update(fixtures)
          .set({ model: fx.model!.trim() })
          .where(and(inArray(fixtures.pointId, ids), eq(fixtures.type, 'other'))),
      );
    if (poleTypeOtherOnly)
      queries.push(
        this.db
          .update(points)
          .set({ poleTypeOther: dto.poleTypeOther!.trim() })
          .where(and(inArray(points.id, ids), eq(points.poleType, 'other'))),
      );
    if (!queries.length && !Object.keys(pointSet).length) throw new BadRequestException('Brak zmian do zapisania');
    // updatedAt słupa także wtedy, gdy zmieniły się tylko oprawy
    const touch = this.db.update(points).set({ ...pointSet, updatedAt: new Date() }).where(inArray(points.id, ids));

    await this.db.batch([touch, ...queries]);
    const after = new Map((await this.list(ids)).map((p) => [p.id, p]));
    await this.changes.log(
      ...before.map((b) => ({ entityType: 'point' as const, entityId: b.id, action: 'update' as const, role, diff: diffPoint(b, after.get(b.id)!) })),
    );
    return { updated: ids.length };
  }

  /** Sprawdza spójność drzewa zasilania: obwód istnieje, poprzednik w tym samym obwodzie, brak cykli, numer wolny. */
  private async resolveNetwork(
    current: { id: string } | null,
    next: { circuitId: string | null; parentId: string | null; number: string | null },
  ) {
    const { circuitId } = next;
    if (!circuitId) return { circuitId: null, parentId: null, number: next.number };

    const circuit = await this.db.query.circuits.findFirst({ where: eq(circuits.id, circuitId) });
    if (!circuit) throw new BadRequestException('Wybrany obwód nie istnieje');

    let { parentId } = next;
    if (parentId) {
      if (current && parentId === current.id) throw new BadRequestException('Słup nie może zasilać sam siebie');
      const circuitPoles = await this.db
        .select({ id: points.id, parentId: points.parentId, circuitId: points.circuitId })
        .from(points)
        .where(eq(points.circuitId, circuitId));
      const parent = circuitPoles.find((p) => p.id === parentId);
      if (!parent) throw new BadRequestException('Słup poprzedzający musi należeć do tego samego obwodu');
      if (current) {
        // Idziemy od poprzednika w górę drzewa — jeśli trafimy na edytowany słup, powstałby cykl.
        const byId = new Map(circuitPoles.map((p) => [p.id, p]));
        let cursor: string | null = parentId;
        for (let guard = 0; cursor && guard < 10_000; guard++) {
          if (cursor === current.id) throw new BadRequestException('Nie można podpiąć słupa pod słup, który sam zasila');
          cursor = byId.get(cursor)?.parentId ?? null;
        }
      }
    } else {
      parentId = null;
    }

    if (next.number) {
      const clash = await this.db.query.points.findFirst({
        where: and(
          eq(points.circuitId, circuitId),
          eq(points.number, next.number),
          ...(current ? [ne(points.id, current.id)] : []),
        ),
      });
      if (clash) throw new ConflictException(`Numer ${next.number} jest już zajęty w tym obwodzie`);
    }

    return { circuitId, parentId, number: next.number };
  }

  private async replaceFixtures(pointId: string, list: FixtureInputDto[]) {
    const del = this.db.delete(fixtures).where(eq(fixtures.pointId, pointId));
    if (!list.length) {
      await del;
      return;
    }
    await this.db.batch([
      del,
      this.db.insert(fixtures).values(
        list.map((f, i) => ({
          pointId,
          suffix: emptyToNull(f.suffix) ?? null,
          phase: f.phase ?? null,
          powerW: f.powerW ?? null,
          type: f.type ?? null,
          // opis ma sens tylko dla „inne”
          model: f.type === 'other' ? (f.model?.trim() ?? '') : '',
          mountHeight: f.mountHeight ?? null,
          ownership: f.ownership ?? null,
          colorTempK: f.colorTempK ?? null,
          lumens: f.lumens ?? null,
          manufacturer: emptyToNull(f.manufacturer) ?? null,
          lensType: emptyToNull(f.lensType) ?? null,
          position: i,
        })),
      ),
    ]);
  }

  /**
   * Uzupełnia adresy słupów, które ich nie mają (np. dodanych przed tą funkcją). Leci w tle.
   * Słupy z importu pomijamy: jest ich ponad 10 tys., a Nominatim pozwala na 1 zapytanie/s.
   */
  async backfillAddresses() {
    const missing = await this.db.select().from(points).where(and(isNull(points.address), isNull(points.source)));
    if (missing.length === 0) return;
    this.logger.log(`Uzupełniam adresy dla ${missing.length} słupów…`);
    for (const p of missing) {
      const address = await this.geocode.reverse(p.lat, p.lng);
      if (address) await this.db.update(points).set({ address }).where(eq(points.id, p.id));
    }
  }

  onApplicationBootstrap() {
    void this.backfillAddresses().catch((err) => this.logger.warn(`Backfill: ${err.message}`));
  }

  async remove(id: string, role: Role) {
    const current = await this.get(id);
    // FK nie muszą być egzekwowane na każdym połączeniu — sprzątamy jawnie.
    // Słupy zasilane z usuwanego podpinamy pod jego poprzednika, żeby nie zerwać linii.
    const [, , , deleted] = await this.db.batch([
      this.db.update(points).set({ parentId: current.parentId, updatedAt: new Date() }).where(eq(points.parentId, id)),
      this.db.delete(scans).where(eq(scans.pointId, id)),
      this.db.delete(fixtures).where(eq(fixtures.pointId, id)),
      this.db.delete(points).where(eq(points.id, id)).returning({ id: points.id }),
    ]);
    if (deleted.length === 0) throw new NotFoundException('Nie znaleziono słupa');
    // wpis „delete” mówi też klientom pobierającym same zmiany, że słup zniknął
    await this.changes.log({ entityType: 'point', entityId: id, action: 'delete', role });
    if (current.photoKey) await this.photos.delete(current.photoKey);
  }
}
