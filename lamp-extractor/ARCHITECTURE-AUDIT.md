# lamp-extractor: audyt repozytorium (etap 0)

Stan na 2026-12-03, branch `extractor`. Wynik etapu 0 z [planu](../docs/lampy-zory-plan.md).
W etapach 6–7 trzymamy się ustaleń z tego pliku.

## 1. Struktura repo

```
zory-scan/
  .github/workflows/keepalive.yml   # jedyny workflow: ping /health co 10 min
  .sample/                          # próbki (commitowane, decyzja 2026-12-03)
  backend/                          # NestJS 11, Drizzle, SQLite (libsql) / Turso
  frontend/                         # React 19, Vite, react-leaflet 5, React Query
  docs/                             # PROJEKT.md (żywa dokumentacja), lampy-zory-plan.md
  package.json                      # tylko skrypty z `npm --prefix`
  render.yaml                       # deploy backendu, rootDir: backend
```

- **Menedżer paczek: npm.** Bez workspaces, bez Turborepo. Każda aplikacja ma własny `package-lock.json`,
  główny `package.json` woła je przez `npm --prefix`.
- **Deploy:** `render.yaml` buduje wyłącznie `backend/` (`rootDir`). Frontend idzie na Cloudflare Pages z `frontend/`.
  Nowy katalog w korzeniu nie trafi do żadnego z nich.
- **CI:** nie ma builda ani testów, tylko keepalive. Nowa aplikacja niczego nie spowolni.
- **Baza:** lokalnie plik `backend/local.db` (`DATABASE_URL=file:local.db`), produkcja to osobna baza Turso.
  Migracje (`backend/drizzle/*.sql`) wykonują się przy starcie backendu, więc **migracja z tego brancha wejdzie na
  produkcję dopiero po merge do `main`**. Dane nie są przenoszone nigdy.

## 2. Istniejące modele (backend/src/db/schema.ts)

| Tabela | Co to | Relacje |
|---|---|---|
| `cabinets` | szafa SOU (numer, lat/lng, adres, własność, eksploatacja) | 1 → N `circuits` |
| `circuits` | obwód szafy (numer, zabezpieczenie, kabel) | N → 1 `cabinets` (cascade) |
| `points` | **słup oświetleniowy** (lat/lng, adres, obwód, poprzednik, numer, stan, typ, wysięgnik, kabel) | `circuit_id` → `circuits` (set null), `parent_id` → `points` |
| `fixtures` | oprawa na słupie (faza, moc, typ) | N → 1 `points` (cascade) |
| `scans` | skan QR słupa | N → 1 `points` (cascade) |

Migracje: `0000`–`0009`, generowane przez `drizzle-kit generate`, nieedytowane ręcznie.

## 3. Istniejące API

Wszystko pod rolą `admin` (`@Roles('admin')`, JWT), poza skanerem.

- `GET/POST /points`, `GET/PATCH/DELETE /points/:id`, `PATCH /points/bulk`: słupy z oprawami i statystyką skanów.
  `GET /points` zwraca **wszystkie słupy naraz** (bez bbox, bez stronicowania).
- `/cabinets`, `/circuits/:id`: szafy i obwody.
- `/scans`: zapis i lista skanów. `/auth`, `/health`.
- `POST /points` przy zapisie pobiera adres z Nominatim (`GeocodeService`, ok. 1 zapytanie/s).

## 4. Frontend: typy i mapa

- Typy w `frontend/src/lib/types.ts` (`Point`, `Cabinet`, `Fixture`…). **Nie ma pakietu współdzielonych typów**
  między frontem a backendem; typy są powtórzone ręcznie.
- Dane: React Query (`lib/queries.ts`), `usePoints()` pobiera całą listę i odświeża ją **co 15 s**.
- Mapa: `pages/admin/MapPage.tsx`, `react-leaflet` (`MapContainer`, `TileLayer` OSM, `Marker` z `L.divIcon`,
  `Polyline`, `Tooltip`), plus `components/HeatLayer.tsx` (`leaflet.heat`). Nie ma `LayersControl` ani klastrowania.
- Słup bez obwodu jest rysowany na czerwono. Domyślnie mapa pokazuje tylko szafy; słupy nieprzypisane widać przy
  filtrze „nieprzypisane” albo „Słupy zawsze widoczne”.

## 5. Co już dotyczy lamp

Szukane: `lamp`, `latarn`, `street_light`, `oswietl`, `light`, `pole`, `slup`, `poi`, `marker`, `point`, `feature`.

- **`points` to dokładnie ten obiekt, którego szukamy**: słup oświetleniowy z lokalizacją. Latarnia z GESUT = słup.
- Poza tym nic: żadnej tabeli, endpointu ani warstwy „lamp” / „latarni”.

## 6. Konwencje kodu

- **Backend:** moduł = `*.module.ts` + `*.controller.ts` + `*.service.ts` + `*.dto.ts` (bez warstwy repository,
  serwis woła Drizzle wprost). Walidacja `class-validator` w DTO i reguły domeny w serwisie. Błędy przez wyjątki Nest
  (`NotFoundException`, `ConflictException`…) z komunikatem **po polsku**. Konfiguracja w `src/config.ts` z env.
  Skrypty jednorazowe przez `tsx` (wzór: `src/db/seed.ts` → `npm run db:seed`), bez `nest-commander`.
- **Frontend:** `pages/`, `components/`, `lib/`; czysty CSS na tokenach (`styles/`), ikony `lucide-react`,
  wygląd wg `DESIGN.md`.
- **Wspólne:** brak lintera, formattera i frameworka testów w obu aplikacjach; kontrola to `npm run typecheck`.
  Styl: 2 spacje, pojedyncze cudzysłowy, średniki, do ok. 120 znaków. Commity: krótkie, po angielsku („Add …”).
  UI i dokumentacja po polsku. Po zmianie logiki biznesowej aktualizujemy `docs/PROJEKT.md`.

## 7. Sprzeczności planu z repo i ustalenia (2026-12-03)

| Plan | Stan faktyczny / decyzja |
|---|---|
| pnpm, workspaces, Turborepo, mały `package.json` w aplikacji Pythonowej | npm bez workspaces. **Bez `package.json` w `lamp-extractor/`**, dwa skrypty w głównym `package.json` |
| PostgreSQL + PostGIS | SQLite/Turso. Zwykłe kolumny `lat`/`lng`, które już są |
| Nowa encja `Lamp`, `GET /lamps?bbox=`, warstwa „Latarnie” z markercluster | **Lampa = słup.** Import do `points`, bez nowej tabeli, endpointu i warstwy |
| Testy importu i API | **Testy tylko w Pythonie** (pytest). Backend nie ma frameworka testów i go nie dodajemy |
| Pytanie, czy commitować `.sample/` | Już w repo (commit `d2087a4`), zostaje |
| Próbka: E 6548989–6549995, N 5545842–5546451 | Plik ma E 6549239–6549752, N 5545984–5546295 (2566×1553 px, 0,2 m/px). To właściwy plik |
| Wzorce `symbol_*.png` | Wszystkie to latarnia („X” z czerwoną kropką). Wycinki są powiększone ok. 4×; wzorzec wycinamy z TIF-a. Detekcja obrazu to plan B, najpierw DXF / GetFeatureInfo |

## 8. Zmiany do wprowadzenia (zaakceptowane 2026-12-03)

### lamp-extractor

- Lokalizacja: `lamp-extractor/` w korzeniu, układ jak w sekcji 6 planu, bez `package.json`.
- Python 3.14 przez uv. **Sprawdzone 2026-12-03:** `requests`, `numpy`, `opencv-python-headless`, `pyproj`,
  `shapely`, `tqdm`, `pytest`, `ezdxf`, `rasterio` mają gotowe paczki (wheels) dla 3.14 na macOS arm64.
  Lokalnie jest Python 3.14.5 i uv 0.7.3.
- Dokumentacja (`SPEC.md`, `RECON.md`, `README.md`) w katalogu aplikacji, po polsku. Link z `docs/PROJEKT.md`.
- Wynik: `lamp-extractor/data/lampy_zory.geojson`, **commitowany** (kilka tysięcy punktów, poniżej 1 MB).

### Główny `package.json` i `.gitignore`

```json
"lamps:extract": "uv run --project lamp-extractor lamp-extractor harvest",
"lamps:import": "npm --prefix backend run db:import-lamps"
```

`.gitignore`: `.venv/`, `__pycache__/`, `.pytest_cache/`, `lamp-extractor/data/debug/`,
`lamp-extractor/data/harvest_state.json`.

### Backend (etap 6)

- `points`: dwie nowe opcjonalne kolumny, `source` (np. `gesut_wms`) i `source_id` (stabilne id z GeoJSON, unikalny
  indeks). Słupy dodane ręcznie mają `null`. Migracja przez `npm run db:generate`.
- Skrypt `backend/src/db/import-lamps.ts` (wzór: `seed.ts`), `npm run db:import-lamps`:
  - odmawia pracy, gdy `DATABASE_URL` nie zaczyna się od `file:` (ochrona produkcji),
  - przed zapisem kopiuje plik bazy (`local.db` → kopia z datą),
  - **dodaje tylko nowe** `source_id`; istniejących słupów nie zmienia (mogły być poprawione ręcznie),
  - raport: dodane / już były / w bazie, a brak ich w pliku (nie kasujemy),
  - nowy słup: stan „istniejący”, bez obwodu, numeru, opraw i **bez adresu** (Nominatim pomijamy; uzupełnianie
    adresów to osobny krok na później).
- Jednorazowo przed pierwszym importem czyścimy lokalną sieć pokazową (szafy, obwody, słupy, oprawy, skany),
  po zrobieniu kopii bazy.
- Cofanie importu na produkcji (komenda usuwająca słupy po `source`) odkładamy do momentu wdrożenia.

### Frontend (etap 7)

- Bez nowej warstwy: zaimportowane słupy pokazuje istniejąca mapa jako nieprzypisane.
- Typ `Point` dostaje `source` / `sourceId` tylko wtedy, gdy UI ma je pokazywać.
- **Ryzyko wydajności, do zmierzenia po imporcie:** `GET /points` zwraca całość i jest odpytywany co 15 s, a każdy
  słup to osobny `Marker` z `divIcon`. Przy kilku tysiącach słupów filtr „nieprzypisane” / „Słupy zawsze widoczne”
  i lista „Słupy” mogą zwolnić. Dopiero jeśli pomiar to potwierdzi: klastrowanie albo renderowanie na canvas
  i rzadsze odświeżanie.
