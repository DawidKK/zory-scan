# Lampy uliczne w Żorach – plan implementacji

> Instrukcja dla Claude Code. Przeczytaj całość przed rozpoczęciem pracy.
> Pracujemy etapami. Po każdym etapie zatrzymaj się, pokaż wynik i poczekaj na moją akceptację.
>
> **Plan zaktualizowany 2026-12-03** o decyzje podjęte po etapie 0. Ten plik jest samowystarczalny: nowa sesja
> (bez historii rozmowy) ma z niego wiedzieć wszystko, co potrzebne do dokończenia pracy.

## 0. Stan prac (czytaj najpierw)

| Etap | Stan |
|---|---|
| 0 – przegląd repo | **zrobiony 2026-12-03**, wynik w `lamp-extractor/ARCHITECTURE-AUDIT.md` i szkielet `lamp-extractor/SPEC.md` |
| 1 – rozpoznanie usługi WMS | **zrobiony 2026-12-03**, wynik w `lamp-extractor/RECON.md`. DXF i WFS odpadają, rekomendacja: detekcja na obrazie. `id` na razie z hasha współrzędnych (decyzja 13) |
| 2 – detektor | **zrobiony 2026-12-03**: na próbce 64 z 64 latarni, 0 fałszywych. Czeka na moją kontrolę wzrokową |
| 3 – współrzędne | **zrobiony 2026-12-03**: błąd do 0,11 m względem WMS w zbliżeniu i do 0,45 m względem `probka.tif` z QGIS |
| 4 – całe miasto | **zrobiony 2026-12-03**: 222 kafle, ok. 10 540 latarni (więcej niż zakładane kilka tysięcy, ważne dla etapu 7) |
| 5 – eksport GeoJSON | **zrobiony 2026-12-03**: 10 539 latarni w `lamp-extractor/data/lampy_zory.geojson` |
| 6 – import do słupów | **zrobiony 2026-12-03**: 10 539 słupów w lokalnej bazie; dane pokazowe w `backend/local-przed-czyszczeniem-2026-12-03.bak.db` |
| 7 – mapa | **zrobiony 2026-12-03**: grupowanie słupów, lista odświeżana co 5 min zamiast co 15 s |
| 8 – odświeżanie danych end-to-end | **zrobiony 2026-12-03** na już pobranych danych; ponowne pobranie z serwera do sprawdzenia przy najbliższym odświeżeniu |
| 9 – kontrola jakości | **częściowo 2026-12-03**: 20 latarni na ortofotomapie, bez błędów. Porównanie z OSM i Mapillary pominięte |

- **Branch:** `extractor` (utworzony przeze mnie). Nie pracujemy na `main`: migracje wykonują się na produkcji
  przy starcie backendu, więc zmiana schematu wejdzie tam dopiero po merge.
- **Nic nie jest zacommitowane** z etapu 0 (dwa nowe pliki w `lamp-extractor/` i ta aktualizacja planu).
  Commituję sam albo na wyraźne polecenie.
- Poza `lamp-extractor/*.md` i tym plikiem nic w repo nie zostało zmienione: bez zmian w kodzie, bazie,
  `package.json` i `.gitignore`. Projekt uv (`pyproject.toml`) jeszcze nie istnieje.
- **Zaakceptowane przeze mnie 2026-12-03** (propozycje z etapu 0, sekcja 8 audytu; nie pytaj ponownie):
  1. kolumny `source` i `source_id` w `points`,
  2. blokada importu, gdy baza nie jest lokalnym plikiem,
  3. skrypty `lamps:extract` / `lamps:import` w głównym `package.json` i wpisy w `.gitignore`,
  4. commitowanie `lampy_zory.geojson`.

## 1. Cel

Chcemy mieć w naszej aplikacji **wszystkie latarnie uliczne w mieście Żory jako słupy** na mapie Leaflet,
z możliwie dokładną lokalizacją (docelowo błąd ≤ 0,5 m), **bez ręcznego wpisywania kilku tysięcy słupów**.

Wynik końcowy:

- nowa aplikacja w repo: **`lamp-extractor`** (Python CLI), która wyciąga latarnie z publicznej usługi WMS
  i zapisuje je do `lampy_zory.geojson` (EPSG:4326),
- **backend (NestJS)**: skrypt importuje ten plik do **istniejącej tabeli słupów `points`**,
- **frontend (React + Leaflet)**: zaimportowane słupy widać na istniejącej mapie jako nieprzypisane (czerwone);
  urzędnik przypisuje je potem do szaf i obwodów,
- całość da się odświeżyć ponownie (np. za pół roku): uruchomienie extractora + import, który dodaje tylko nowe słupy.

## 2. Kontekst i ustalenia (co już wiemy)

- **Repozytorium `zory-scan`:** frontend (React) i backend (NestJS) w jednym repo, **npm bez workspaces i bez Turborepo**
  (główny `package.json` woła aplikacje przez `npm --prefix`):
  ```
  zory-scan/
    .github/      # tylko keepalive.yml (ping /health), brak builda i testów
    .sample/      # próbki do strojenia detekcji (patrz sekcja 3)
    backend/      # NestJS 11, Drizzle ORM, SQLite (libsql) lokalnie / Turso na produkcji
    docs/         # PROJEKT.md (żywa dokumentacja domeny), ten plan
    frontend/     # React 19, Vite, react-leaflet 5, React Query
    lamp-extractor/   # NOWE: na razie tylko ARCHITECTURE-AUDIT.md i SPEC.md
    .gitignore  .npmrc  CLAUDE.md  DESIGN.md  package.json  README.md  render.yaml
  ```
  `lamp-extractor` to **narzędzie uruchamiane okazjonalnie (batch/CLI)**, a nie serwis. Sprawdzone: `render.yaml`
  buduje tylko `backend/` (`rootDir`), frontend idzie z `frontend/` na Cloudflare Pages, więc nowy katalog
  nie trafi do deployu ani CI.
- **Źródło danych:** GESUT (geodezyjna ewidencja sieci uzbrojenia terenu) udostępniany przez Żory/GUGiK.
  W QGIS widać warstwę WMS **„Sieć elektroenergetyczna”**, w której legendzie jest osobny symbol **„latarnia”**.
  Na tej samej warstwie są też inne symbole urządzeń i linie przewodów.
- **WFS z tymi danymi raczej nie jest publiczny.** Publiczne WFS miasta (`https://geoportal.zory.pl/usluga/wfs`:
  EMUiA, komunikacja, środowisko, zagospodarowanie, inne zbiory) nie zawierają uzbrojenia terenu.
  WMS jest publiczny i darmowy, ale zwraca **obrazek**, nie współrzędne.
- **Kolejność ścieżek:** najpierw sprawdzamy, czy współrzędne da się dostać **bez rozpoznawania obrazu**
  (DXF z `GetMap` albo `GetFeatureInfo`, etap 1). **Rozpoznawanie symbolu na obrazie (OpenCV, bez machine learningu,
  bez trenowania) to plan B**, gdy obie ścieżki odpadną.
- **Układ współrzędnych:** PL-2000 strefa 6, **EPSG:2177** (Żory ~18,7°E). Leaflet potrzebuje EPSG:4326.
- **Alternatywy już sprawdzone:** OSM (`highway=street_lamp`) ma w Żorach tylko pojedyncze ulice.
  Mapillary to opcjonalne źródło uzupełniające (patrz etap 9). Urząd miasta odpada.

### Usługa WMS – ustalone (GetCapabilities sprawdzony przeze mnie 2026-12-02, do weryfikacji w etapie 1)

- **URL:** `https://geoportal.zory.pl/usluga/iip/wms/geodezja` (WMS **1.3.0**, `MaxWidth`/`MaxHeight` = **3072**).
- **CRS:** CRS:84, EPSG:4326, EPSG:3857, EPSG:2180, **EPSG:2177**.
- **Warstwa nadrzędna:** `siec_elektroenergetyczna` (tak jest podpięta w QGIS). Ma 4 podwarstwy:
  - **`siec_elektroenergetyczna_urzadzenia_punkty`** – urządzenia punktowe → **tu powinny być latarnie, używaj tej warstwy**
    (bez przewodów, więc mniej rzeczy do odfiltrowania),
  - `siec_elektroenergetyczna_urzadzenia_linie`, `siec_elektroenergetyczna_urzadzenia_wieloktay` (sic, literówka w nazwie),
    `siec_elektroenergetyczna_przewody`.
  - Podwarstwy są widoczne tylko w skalach **do 1:2001** (`MaxScaleDenominator=2001`). Przy 0,2 m/px skala WMS ≈ 1:714, więc jest OK.
    Nie zwiększaj rozmiaru piksela ponad ~0,5 m.
- Warstwy są **queryable**, `GetFeatureInfo` obsługuje m.in. `application/json` i `application/geo+json`.
- `GetMap` obsługuje też **`application/dxf`** (format wektorowy!). Test z mojej strony zwrócił dane binarne, nie błąd XML –
  zawartości nie dało się obejrzeć, **sprawdź w etapie 1**.
- **WFS** `https://geoportal.zory.pl/usluga/iip/wfs/geodezja` działa, ale ma tylko: `granice_obrebow`, `Osnowa_pozioma`,
  `Osnowa_wysokosciowa`, `budynki`, `dzialki`, **`granice_gminy`** – bez uzbrojenia terenu. **`granice_gminy` użyj jako granicy miasta w etapie 4.**

### Decyzje z 2026-12-03 (po etapie 0)

Mają pierwszeństwo przed wszystkim, co mogłoby sugerować inaczej. Uzasadnienia: `lamp-extractor/ARCHITECTURE-AUDIT.md`.

1. **Latarnia = słup.** Tabela `points` w backendzie to już słup oświetleniowy z lokalizacją. Importujemy latarnie
   **do `points`**. **Nie tworzymy** encji `Lamp`, tabeli `lamps`, endpointu `GET /lamps` ani osobnej warstwy „Latarnie”.
2. **Zaimportowany słup:** stan „istniejący”, bez obwodu (czyli „nieprzypisany”, czerwony na mapie), bez numeru,
   bez opraw, bez nazwy. Tych danych w GESUT nie ma.
3. **Import bez adresów.** Zwykły zapis słupa pobiera adres z Nominatim (limit ok. 1 zapytanie/s); przy kilku tysiącach
   słupów trwałoby to ponad godzinę. Import zostawia `address = null`. Słupy są na mapie w dobrych miejscach,
   puste jest tylko pole „adres”. Uzupełnianie adresów w tle to osobny krok na później (nie w tym zakresie).
4. **Ponowny import dodaje tylko nowe słupy.** Już zaimportowanych nie zmienia (mogły być ręcznie przesunięte lub
   przypisane do obwodu), nawet gdy w GESUT mają inną pozycję. Różnice i słupy, których nie ma już w pliku,
   trafiają do raportu; nic nie kasujemy.
5. **Tylko lokalnie.** Import i wszystkie eksperymenty idą na lokalną bazę `backend/local.db`
   (`DATABASE_URL=file:local.db`). Produkcja (Turso) to osobna baza; **nic na niej nie uruchamiamy** bez mojego
   wyraźnego polecenia.
6. **Lokalną bazę czyścimy przed pierwszym importem** (szafy, obwody, słupy, oprawy, skany – fikcyjne dane pokazowe
   nie są potrzebne), **po zrobieniu kopii pliku `local.db`**. Robimy to dopiero w etapie 6, nie wcześniej.
7. **Cofanie importu:** lokalnie wystarcza kopia `local.db` robiona przed importem. Komendę cofania (usunięcie słupów
   po źródle) zrobimy dopiero przed wejściem na produkcję. Uwaga: Drizzle w tym projekcie nie ma migracji „w dół”,
   a import to dane, nie migracja.
8. **Testy tylko w Pythonie** (pytest w `lamp-extractor`). Backend i frontend nie mają frameworka testów ani lintera
   i **nie dodajemy ich**; kontrola to `npm run typecheck` w obu aplikacjach.
9. **Bez `package.json` w `lamp-extractor/`** (nie ma workspaces). Integracja przez dwa skrypty w głównym `package.json`.
10. **Baza to SQLite/Turso**, więc bez PostGIS. Wystarczają istniejące kolumny `lat` / `lng`.
11. **`.sample/` zostaje w repo** (już zacommitowany w `d2087a4`); ewentualne usunięcie później.
12. **Dokumentacja aplikacji** (`SPEC.md`, `RECON.md`, `README.md`) w `lamp-extractor/`, po polsku.
    `docs/PROJEKT.md` aktualizujemy w etapie 6, gdy import zmieni model danych (wymóg z `CLAUDE.md`).
13. **`id` latarni w pierwszej wersji to hash współrzędnych.** ⚠️ **Przed drugim importem trzeba zamienić je na ID z GESUT**,
    inaczej import może zdublować słupy. Kroki: `lamp-extractor/SPEC.md`, sekcja 13.

## 3. Próbki i symbol latarni (ustalone)

- **Próbki są w `.sample/` w katalogu głównym repo.** Nie przenoś ani nie zmieniaj tych plików; odwołuj się do ścieżki
  albo kopiuj.
  - `.sample/probka.tif` – GeoTIFF RGBA, **2566 × 1553 px, 0,2 m/px, EPSG:2177**, z warstwy nadrzędnej
    `siec_elektroenergetyczna` (z przewodami). Lewy górny róg: E 6549238,99, N 5546295,09; zakres
    **E 6549238,99–6549752,20, N 5545984,50–5546295,09**. (Wcześniejszy zakres w planie był błędny; ten jest odczytany z pliku.)
  - `.sample/symbol_1.png` … `symbol_6.png` – wycinki symbolu.
- **Wszystkie sześć wycinków to latarnia** (potwierdzone). `symbol_1` to symbol na czystym tle, pozostałe pięć to ten sam
  symbol z nachodzącymi przewodami i etykietami – są po to, żeby było wiadomo, że symbol nie zawsze stoi na czystym tle.
- **Wygląd latarni:** czerwone wypełnione kółko z czterema czarnymi ukośnymi kreskami (kształt „X” z kropką w środku).
  Na `probka.tif` cały symbol ma ok. **24 px (ok. 5 m)**, kółko ok. 7 px.
- **Wycinki są powiększone ok. 4×** względem TIF-a (ok. 100 px), więc **nie nadają się wprost jako wzorzec**.
  Jeśli dojdzie do detekcji obrazu, wzorzec wycinamy z `probka.tif` albo z kafla WMS (mam na to zgodę).
- **Inne obiekty na próbce, które NIE są latarniami** (także nie „latarniami projektowanymi”): czerwona kropka bez kresek
  z literą „e”, kropka z „Tr”, małe puste kółko z napisem „proj.”, czerwone linie przewodów z etykietami („eN”, „eNA”…).
  Ignorujemy je. Wyróżnikiem latarni są czarne kreski; reszta warstwy jest czerwona.
- Próbka pochodzi z warstwy nadrzędnej, a pracować mamy na `..._urzadzenia_punkty` – w etapie 1 sprawdź,
  czy symbol renderuje się tam tak samo.

Jeśli czegoś brakuje, **zapytaj mnie**, zamiast zgadywać adresów usług.

## 4. Stos technologiczny

### lamp-extractor (nowa aplikacja)

- **Python 3.14**, zarządzanie projektem i zależnościami przez **uv** (nie `venv`/`pip`):
  - `uv init` w katalogu aplikacji, `.python-version` = `3.14`, zależności w `pyproject.toml`, `uv.lock` w repo,
  - dodawanie paczek: `uv add ...`, uruchamianie: `uv run ...`, testy: `uv run pytest`.
- Biblioteki: `requests`, `numpy`, `opencv-python-headless`, `pyproj`, `shapely`, `tqdm`, (dev) `pytest`.
  Opcjonalnie `rasterio` (próbny GeoTIFF) i `ezdxf` (jeśli wygra ścieżka DXF). Dodawaj tylko te, których faktycznie używasz.
- **Sprawdzone 2026-12-03:** wszystkie powyższe (z `ezdxf` i `rasterio`) mają gotowe paczki (wheels) dla Pythona 3.14
  na macOS arm64. Lokalnie jest Python 3.14.5 (Homebrew) i uv 0.7.3.
- CLI z podkomendami, np. `uv run lamp-extractor recon | detect | harvest | export`.

### Backend (istniejący NestJS)

- **Bez nowego modułu.** Zmiana w `backend/src/db/schema.ts` (tabela `points`) + skrypt importu uruchamiany przez `tsx`,
  wzorowany na `backend/src/db/seed.ts` (`npm run db:seed`). Szczegóły w etapie 6.
- Zmiana schematu zgodnie z `CLAUDE.md`: edycja `schema.ts` → `npm run db:generate` → commit wygenerowanego SQL.
  Wygenerowanych migracji nie edytujemy ręcznie.

### Frontend (istniejący React + Leaflet)

- **Bez nowej warstwy.** Słupy pokazuje istniejąca mapa (`frontend/src/pages/admin/MapPage.tsx`, `react-leaflet`).
- `leaflet.markercluster` albo inne zmiany wydajnościowe **tylko wtedy, gdy pomiar po imporcie pokaże problem** (etap 7).

## 5. Etapy

### Etap 0 – Przegląd repozytorium ✅ (zrobiony 2026-12-03)

Wynik: `lamp-extractor/ARCHITECTURE-AUDIT.md` (struktura repo, modele, API, typy i mapa we froncie, konwencje kodu,
sprzeczności planu z repo, propozycja zmian) oraz szkielet `lamp-extractor/SPEC.md`. Najważniejsze wnioski są
wpisane w ten plan (sekcja 2 „Decyzje”, etapy 6–7). **W etapach 6–7 trzymaj się audytu.**

Konwencje w skrócie: moduł Nest = `module` + `controller` + `service` + `dto` (bez repository, serwis woła Drizzle wprost),
walidacja `class-validator`, komunikaty błędów po polsku, konfiguracja w `backend/src/config.ts`, styl: 2 spacje,
pojedyncze cudzysłowy, średniki, do ok. 120 znaków, commity krótkie po angielsku („Add …”), UI i dokumentacja po polsku,
w UI mówimy „słup”.

### Etap 1 – Rozpoznanie usługi (bez pisania detektora) ✅ (zrobiony 2026-12-03)

> **Przed pierwszym zapytaniem do serwera miasta poproś mnie o zgodę.** Zakres: kilkanaście pojedynczych zapytań
> na obszarze próbki. `User-Agent` z nazwą projektu (np. `lamp-extractor`), **bez moich danych osobowych**.
> Nie wiadomo jeszcze, czy serwer jest osiągalny ze środowiska agenta – okaże się przy pierwszym zapytaniu.

0. **Najpierw sprawdź dwie ścieżki, które mogą dać dokładne współrzędne bez rozpoznawania obrazu:**
   - **DXF:** `GetMap` z `FORMAT=application/dxf` dla `siec_elektroenergetyczna_urzadzenia_punkty` na obszarze próbki.
     Sprawdź, czy plik zawiera encje (POINT/INSERT) ze współrzędnymi w metrach PL-2000 i czy da się po nich (warstwa DXF, nazwa bloku,
     tekst, kolor) odróżnić latarnie od innych urządzeń. **Jeśli tak – to jest główna ścieżka**: pobieranie DXF kafel po kaflu,
     parsowanie (np. `ezdxf`), filtr latarni, eksport. Detektor obrazu (etap 2) staje się zbędny.
   - **GetFeatureInfo (JSON):** „kliknij” (I/J) w kilka latarni z próbki; ich pozycje wylicz z `probka.tif`
     (piksel → współrzędne, wzór w etapie 3). Sprawdź, czy odpowiedź zawiera rodzaj obiektu
     (np. „latarnia”), identyfikator i/lub geometrię ze współrzędnymi.
     Jeśli tak, przyda się to w wariancie z detekcją: **detektor znajduje kandydatów (dowolne symbole punktowe), a GetFeatureInfo
     potwierdza, że to latarnia, i daje dokładne współrzędne** (wtedy dokładność nie zależy od piksela).
     Wyniki obu testów opisz w `RECON.md` i zaproponuj ścieżkę. Czekasz na moją decyzję.
1. Pobierz `GetCapabilities` usługi WMS (podstawowe dane są już w sekcji 2 – zweryfikuj je). Wypisz:
   - listę warstw i podwarstw (szukamy osobnej warstwy tylko z latarniami / urządzeniami),
   - obsługiwane CRS (czy jest EPSG:2177),
   - formaty (`image/png` z przezroczystością?),
   - `MaxWidth`/`MaxHeight`, `MinScaleDenominator`/`MaxScaleDenominator` (GESUT często jest widoczny tylko w dużych skalach).
2. Sprawdź, czy ten sam serwer udostępnia **WFS** z uzbrojeniem (podmiana `WMS`→`WFS` w adresie, `GetCapabilities`).
   **Jeśli WFS z latarniami działa bez logowania → pomiń etapy 2–4** i zrób wariant WFS w etapie 5
   (pobranie obiektów, przeliczenie do 4326, GeoJSON). Detekcja obrazu nie będzie potrzebna.
3. Pobierz testowo jeden kafel `GetMap` (PNG) z podwarstwy `..._urzadzenia_punkty` dla obszaru próbki i porównaj
   z `probka.tif`: czy obraz trafia we właściwe miejsce i czy symbol latarni wygląda tak samo.

**Wynik etapu:** raport w `lamp-extractor/RECON.md` + rekomendacja ścieżki (DXF / GetFeatureInfo / WFS / detekcja z WMS),
aktualizacja `SPEC.md` (sekcje 2 i 3). Czekasz na moją decyzję.

> ⚠️ **Pułapka z kolejnością osi:** w WMS **1.3.0** dla EPSG:2177 BBOX podaje się jako
> `minN,minE,maxN,maxE` (najpierw północ!). W WMS **1.1.1** (`SRS=`) jest zawsze `minE,minN,maxE,maxN`.
> Zweryfikuj na kaflu testowym, czy obraz trafia we właściwe miejsce.

### Etap 2 – Detektor symbolu latarni (na próbce) – tylko jeśli etap 1 nie da współrzędnych

Moduł: `detect.py`

1. Wzorzec wytnij z `.sample/probka.tif` (albo z kafla WMS), nie z `symbol_*.png` (są powiększone ok. 4×).
   Wycinki `symbol_2`…`symbol_6` traktuj jako przypadki testowe „symbol na zabrudzonym tle”.
2. Wczytaj `.sample/probka.tif` / kafel PNG.
3. Wykorzystaj kolor: czarne kreski latarni odróżniają ją od reszty warstwy (czerwonej). Maska koloru odrzuca tło i inne sieci.
4. Rozróżnij symbole:
   - **latarnia** („X” z czerwoną kropką) → to chcemy,
   - inne symbole (kropka „e”, „Tr”, puste kółko „proj.”) → odrzucić,
   - **linie przewodów** i etykiety → odrzucić.
     Podejście: `cv2.matchTemplate` z progiem dobranym na próbce
     **albo** connected components + cechy kształtu. Wybierz prostsze, które działa. Bez trenowania modelu ML.
5. Środek symbolu = punkt wstawienia symbolu (zwykle środek czerwonego kółka – zweryfikuj na próbce w etapie 3).
6. Zapisz obraz debug z zaznaczonymi wykryciami (`lamp-extractor/data/debug/probka_detections.png`), żebym mógł to obejrzeć.

**Kryterium akceptacji:** na próbce wykryte wszystkie latarnie, zero fałszywych (sprawdzam wizualnie).
Policz precision/recall względem ręcznie policzonych latarni na próbce.

### Etap 3 – Piksele → współrzędne

Moduł: `geo.py`

- Dla kafla o znanym BBOX (EPSG:2177) i rozmiarze W×H:
  `E = minE + (col + 0.5) * (maxE - minE) / W`, `N = maxN - (row + 0.5) * (maxN - minN) / H`.
- Przeliczenie do 4326: `pyproj.Transformer.from_crs("EPSG:2177", "EPSG:4326", always_xy=True)`
  (uwaga: `always_xy=True` → wejście (E, N), wyjście (lon, lat)).
- Test: kilka latarni z próbki porównaj z pozycją w QGIS (narzędzie „Identyfikuj” / współrzędne kursora).
  **Poproś mnie o te współrzędne.** Różnica ma być ≤ 0,5 m.
- Przeliczenie 2177 → 4326 i test dokładności są potrzebne w każdej ścieżce (także DXF / GetFeatureInfo).

### Etap 4 – Pobieranie całego miasta kafel po kaflu

Moduł: `harvest.py`

> **Nie uruchamiaj pełnego pobierania bez mojej zgody.**

1. **Obszar:** granica miasta z WFS `https://geoportal.zory.pl/usluga/iip/wfs/geodezja`, warstwa `granice_gminy`
   (zapasowo: Overpass, relacja `name=Żory`, `admin_level=8`). Przelicz do EPSG:2177. Siatkę kafli generuj tylko dla kafli przecinających granicę.
2. **Kafle:** 1024 × 1024 px przy 0,2 m/px (≈ 205 × 205 m), z **nakładką ~10 m** między kaflami,
   żeby symbol na krawędzi nie został ucięty. Limit serwera to 3072 px na bok, a warstwa znika powyżej skali 1:2001.
   (W ścieżce DXF rozmiar kafla dobierz na podstawie etapu 1; zasada nakładki i deduplikacji zostaje.)
3. Dla każdego kafla: `GetMap` (PNG z przezroczystym tłem albo DXF, tylko warstwa z latarniami) → detekcja/parsowanie w pamięci →
   zapis wykryć → **surowy kafel wyrzucamy** (nie trzymamy gigabajtów na dysku).
   Opcja `--keep-tiles` zapisuje kafle do debugowania.
4. **Wznawianie:** postęp w `data/harvest_state.json` (lista zrobionych kafli). Po przerwaniu kontynuujemy od miejsca przerwania.
5. **Grzeczność wobec serwera:** max 1–2 zapytania na sekundę, retry z backoff na błędy/timeouty,
   nagłówek `User-Agent` z nazwą projektu (bez danych osobowych). Serwer jest publiczny i miejski – nie zarzynamy go.
6. **Kafle puste:** jeśli obraz jest w całości przezroczysty, pomiń detekcję.

### Etap 5 – Scalanie i eksport GeoJSON

Moduł: `export.py`

1. **Deduplikacja:** wykrycia z nakładających się kafli → łącz punkty bliżej niż ~1 m (średnia pozycja).
2. Odfiltruj punkty spoza granicy miasta.
3. Zapisz `data/lampy_zory.geojson` (EPSG:4326). Atrybuty każdej latarni:
   `id` (na razie hash współrzędnych zaokrąglonych w EPSG:2177; przed drugim importem zamiana na ID z GESUT, decyzja 13),
   `source` (`gesut_wms` / `gesut_wfs` / `osm` / `mapillary`),
   `confidence` (wynik dopasowania; 1 dla danych wektorowych), `tile_id`, `extracted_at`.
4. Podsumowanie w konsoli: liczba latarni, liczba kafli, czas, kafle z błędami.

### Etap 6 – Backend: import do słupów (NestJS)

1. **Schemat:** w `points` dwie nowe opcjonalne kolumny: `source` (np. `gesut_wms`) i `source_id` (`id` z GeoJSON,
   unikalny indeks). Słupy dodane ręcznie mają `null`. Migracja przez `npm run db:generate`.
   **Nie tworzymy encji `Lamp`.**
2. **Skrypt importu** `backend/src/db/import-lamps.ts` (wzór: `seed.ts`), `npm run db:import-lamps`,
   czyta `lamp-extractor/data/lampy_zory.geojson`:
   - **odmawia pracy, gdy `DATABASE_URL` nie zaczyna się od `file:`** (ochrona produkcji),
   - przed zapisem **kopiuje plik bazy** (`local.db` → kopia z datą w nazwie),
   - **dodaje tylko słupy o nowym `source_id`**; istniejących nie zmienia i nie kasuje,
   - nowy słup: `status = existing`, `name = ''`, bez obwodu, poprzednika, numeru, opraw, **`address = null`
     (bez wywołań Nominatim)**,
   - raport na końcu: dodane / już były / są w bazie, a nie ma ich w pliku.
3. **Jednorazowo przed pierwszym importem:** wyczyść lokalną sieć pokazową (szafy, obwody, słupy, oprawy, skany)
   po zrobieniu kopii `local.db`. Tylko lokalnie.
4. **Bez nowego API:** słupy zwraca istniejące `GET /points`. Bez `GET /lamps`.
5. **Bez testów w backendzie** (decyzja 8). Kontrola: `npm run typecheck`, import na kopii bazy, ponowny import tego
   samego pliku ma dać „dodane: 0”.
6. Zaktualizuj `docs/PROJEKT.md` (model danych, reguły importu, decyzje z datą, historia zmian) i `README.md`.

### Etap 7 – Frontend: słupy z importu na mapie

1. Zaimportowane słupy mają się pokazać na istniejącej mapie jako nieprzypisane (filtr „nieprzypisane” albo
   „Słupy zawsze widoczne”). **Bez osobnej nakładki „Latarnie”, bez nowego endpointu.**
2. **Zmierz wydajność po imporcie** (znane ryzyko): `GET /points` zwraca wszystkie słupy naraz i jest odpytywany
   co 15 s (`frontend/src/lib/queries.ts`), a każdy słup to osobny `Marker` z `L.divIcon`. Sprawdź mapę z filtrem
   „nieprzypisane”, listę „Słupy” i drzewo sieci przy kilku tysiącach słupów.
3. **Tylko jeśli pomiar pokaże problem**, zaproponuj mi rozwiązanie (klastrowanie `leaflet.markercluster` przez
   `react-leaflet`, renderowanie na canvas, rzadsze odświeżanie) i poczekaj na decyzję. Trzymaj się `DESIGN.md`.
4. Typ `Point` we froncie dostaje `source` / `sourceId` tylko wtedy, gdy UI ma je pokazywać (np. „źródło: GESUT” w panelu słupa).
5. Opcjonalnie: podkład ortofotomapy z Geoportalu do weryfikacji
   (`https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/StandardResolution`, `layers: 'Raster'`, atrybucja „© GUGiK”).

### Etap 8 – Odświeżanie danych end-to-end

- Udokumentuj w `lamp-extractor/README.md` pełną procedurę:
  `npm run lamps:extract` → kontrola wyniku → `npm run lamps:import`.
- Sprawdź całość od zera na czystym środowisku (lokalnie).
- Dokończ `SPEC.md` (sekcja 6a): uzupełnij wyniki jakości, ograniczenia i pomysły na v2, przeczytaj go jako nowy agent i załataj luki.

### Etap 9 – (Opcjonalnie) Uzupełnienie i kontrola jakości

- Porównaj wynik z latarniami z OSM (Overpass `node["highway"="street_lamp"]` w Żorach) i, jeśli zdecyduję,
  z Mapillary (`map_features`, `object_values=object--street-light`, potrzebny token).
  Raport: ile latarni pokrywa się (< 3 m), ile jest tylko w jednym źródle.
- Losowa kontrola: 20 losowych latarni – sprawdzenie na ortofotomapie/w QGIS.

### Poza zakresem (na później)

- **Przed drugim importem:** zamiana `id` z hasha na ID z GESUT (decyzja 13).
- Uzupełnianie adresów zaimportowanych słupów w tle (Nominatim, ok. 1 zapytanie/s).
- Komenda cofania importu i sam import na produkcję (Turso).
- Usunięcie `.sample/` z repo.

## 6. Struktura nowej aplikacji

```
lamp-extractor/
  ARCHITECTURE-AUDIT.md # wynik etapu 0 (jest)
  SPEC.md              # żywa specyfikacja aplikacji (sekcja 6a) – szkielet jest
  RECON.md             # wyniki etapu 1
  README.md            # instalacja (uv sync), komendy, procedura odświeżania
  pyproject.toml       # uv, Python 3.14, entry point CLI
  uv.lock
  .python-version      # 3.14
  src/lamp_extractor/
    __init__.py
    cli.py             # podkomendy: recon, detect, harvest, export
    config.py          # URL WMS, nazwa warstwy, CRS, rozdzielczość, rozmiar kafla, rate limit
    detect.py          # tylko w ścieżce z detekcją obrazu
    geo.py
    harvest.py
    export.py
  tests/               # testy przeliczeń współrzędnych, detektora/parsera (na próbce)
  data/
    debug/             # obrazy debug z wykryciami (gitignore)
    harvest_state.json # (gitignore)
    lampy_zory.geojson # commitowany (kilka tysięcy punktów, < 1 MB)
```

**Bez `package.json` w tym katalogu.** Integracja z repo (zaakceptowana 2026-12-03):

```json
// główny package.json
"lamps:extract": "uv run --project lamp-extractor lamp-extractor harvest",
"lamps:import": "npm --prefix backend run db:import-lamps"
```

`.gitignore`: `.venv/`, `__pycache__/`, `.pytest_cache/`, `lamp-extractor/data/debug/`, `lamp-extractor/data/harvest_state.json`.

## 6a. Dokumentacja aplikacji – `lamp-extractor/SPEC.md` (żywy dokument)

Równolegle z kodem prowadź **jeden samowystarczalny dokument opisujący aplikację**: `lamp-extractor/SPEC.md`
(szkielet z 15 sekcjami już istnieje, część jest wypełniona).

**Cel tego dokumentu:** za jakiś czas dam go innemu agentowi (bez dostępu do tej rozmowy, planu ani historii), żeby zbudował
**wersję 2.0** – np. z inną architekturą, innym językiem albo innym źródłem danych. Dokument musi więc wystarczyć,
żeby zrozumieć problem i odtworzyć działanie aplikacji **bez czytania kodu**. Opisuj **co i dlaczego**, a nie linijki kodu.

**Wymagane sekcje:**

1. **Cel i problem** – co aplikacja ma osiągnąć (lokalizacje latarni w Żorach jako słupy w ewidencji), dla kogo, jaki problem rozwiązuje
   i jak wynik jest używany dalej (import do tabeli słupów w backendzie → istniejąca mapa we froncie).
2. **Źródła danych** – dokładne adresy usług, nazwy warstw, CRS, limity serwera (MaxWidth, skale), format odpowiedzi,
   warunki dostępu. Z datą sprawdzenia.
3. **Sprawdzone i odrzucone podejścia** – co próbowaliśmy i dlaczego odpadło (OSM – za mało danych, publiczny WFS – brak uzbrojenia,
   ortofotomapa + ML – lampa to 1–3 piksele, wynik testów DXF / GetFeatureInfo z etapu 1 itd.). To najważniejsza sekcja dla v2:
   ma oszczędzić powtarzania ślepych uliczek.
4. **Przepływ działania krok po kroku** – od wejścia do wyjścia (np. granica miasta → siatka kafli → pobranie → detekcja/parsowanie
   → przeliczenie współrzędnych → deduplikacja → GeoJSON), z diagramem (Mermaid) i parametrami każdego kroku.
5. **Komponenty** – moduły aplikacji, odpowiedzialność każdego, zależności między nimi, zewnętrzne biblioteki i po co.
6. **Wejścia i wyjścia** – pełny **schemat `lampy_zory.geojson`** (pola, typy, znaczenie, CRS, przykład jednego obiektu),
   pliki pośrednie (stan wznawiania, obrazy debug), format próbek i wzorców symboli.
7. **Algorytm rozpoznawania** (jeśli używany) – jak wygląda symbol latarni, czym różni się od innych symboli, metoda, progi,
   jak je dobrano; jak liczona jest pozycja i jaką ma dokładność.
8. **Konfiguracja** – wszystkie parametry (`config.py`, zmienne środowiskowe), wartości domyślne i wpływ na wynik.
9. **Uruchamianie i odświeżanie danych** – komendy, kolejność, czas trwania, jak wznowić po przerwaniu, jak zaimportować do backendu.
10. **Integracja z resztą repo** – kontrakt z backendem (format importu, dodawanie tylko nowych po `id` → `points.source_id`),
    skrypty w `package.json`.
11. **Jakość i wyniki** – liczba znalezionych latarni, precision/recall na próbce, wyniki kontroli losowej, porównanie z OSM/Mapillary.
12. **Decyzje projektowe** – krótka lista „decyzja → powód → rozważane alternatywy”.
13. **Ograniczenia i znane problemy** – czego aplikacja nie wykrywa, gdzie się myli, zależność od serwera miasta, kwestie prawne.
14. **Pomysły na v2** – co zrobić lepiej, jeśli zmieni się wizja/architektura lub źródło danych.
15. **Historia zmian** – data, etap, co się zmieniło.

**Zasady prowadzenia:**

- Uzupełniaj **na koniec każdego etapu** (część „podsumowania etapu” to aktualizacja SPEC.md).
- Pisz tak, jakby czytelnik nie znał tego projektu ani tej rozmowy. Konkretne wartości (URL-e, nazwy warstw, progi, liczby), nie ogólniki.
- Gdy kod i SPEC.md się rozjadą, SPEC.md trzeba poprawić w tym samym kroku.
- Po etapie 8 przeczytaj SPEC.md „oczami nowego agenta” i uzupełnij luki: czy dałoby się z niego zbudować aplikację od zera?

## 7. Zasady pracy

- Etapami. Po każdym etapie: krótkie podsumowanie, co działa, co nie, **aktualizacja `lamp-extractor/SPEC.md`
  i tabeli stanu w sekcji 0 tego planu**, i czekasz na moje „OK”.
- **Niczego nie zakładaj z góry.** Przy wątpliwościach pytaj; nie zgaduj URL-i ani nazw warstw – sprawdzaj w `GetCapabilities` albo pytaj mnie.
- Najpierw próbka, potem całe miasto. **Nie uruchamiaj pełnego pobierania (etap 4) bez mojej zgody.**
- **Tylko lokalnie.** Nic na produkcji (Turso) bez mojego wyraźnego polecenia. Operacje niszczące na `local.db`
  (czyszczenie, import) zawsze po zrobieniu kopii pliku.
- Pracujemy na branchu `extractor`. Commity i push tylko na moje polecenie.
- Nie zmieniaj struktury istniejących aplikacji (frontend/backend) bez mojej zgody.
- Nie duplikuj modeli, tabel, endpointów, typów ani komponentów. **Lampa = słup (`points`).**
- Trzymaj się `CLAUDE.md`, `DESIGN.md` i `docs/PROJEKT.md`: UI i dokumentacja po polsku, „słup” zamiast „punkt”,
  reguły domeny walidowane w API, słupów nie przenumerowujemy automatycznie.
- Python tylko przez `uv` (żadnego ręcznego `pip install` ani `python -m venv`).
- Konfiguracja w `config.py` / zmiennych środowiskowych, nie na sztywno w kodzie.
- Testy (pytest) dla przeliczeń współrzędnych i detektora/parsera na próbce. Bez testów w backendzie i froncie.
- Uwaga prawna: dane GESUT przez WMS są do przeglądania; to projekt na mój użytek. Nie publikujemy surowych kafli,
  a tempo zapytań trzymamy umiarkowane.
