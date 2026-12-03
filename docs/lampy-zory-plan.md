# Lampy uliczne w Żorach – plan implementacji

> Instrukcja dla Claude Code. Przeczytaj całość przed rozpoczęciem pracy.
> Pracujemy etapami. Po każdym etapie zatrzymaj się, pokaż wynik i poczekaj na moją akceptację.

## 1. Cel

Chcemy mieć na mapie Leaflet w naszej aplikacji **markery wszystkich latarni ulicznych w mieście Żory**
z możliwie dokładną lokalizacją (docelowo błąd ≤ 0,5 m).

Wynik końcowy:

- nowa aplikacja w repo: **`lamp-extractor`** (Python CLI), która wyciąga latarnie z publicznej usługi WMS
  i zapisuje je do `lampy_zory.geojson` (EPSG:4326),
- **backend (NestJS)** importuje ten plik do bazy i udostępnia lampy przez API,
- **frontend (React + Leaflet)** pobiera lampy z API i wyświetla je jako markery,
- całość da się odświeżyć ponownie (np. za pół roku): uruchomienie extractora + import.

## 2. Kontekst i ustalenia (co już wiemy)

- **Repozytorium `zory-scan`:** frontend (React) i backend (NestJS) są już w jednym repo. Obecny układ katalogu głównego:
  ```
  zory-scan/
    .github/      # CI
    .sample/      # próbki do strojenia detekcji (patrz sekcja 3)
    backend/      # NestJS
    docs/
    frontend/     # React + Leaflet
    .gitignore  .npmrc  CLAUDE.md  DESIGN.md  package.json  README.md  render.yaml
  ```
  Dodajemy trzecią aplikację: `lamp-extractor`. Domyślnie obok istniejących: **`lamp-extractor/`** w katalogu głównym
  (do potwierdzenia w etapie 0). To **narzędzie uruchamiane okazjonalnie (batch/CLI)**, a nie serwis działający cały czas –
  **nie może trafić do deployu** (`render.yaml`) ani spowalniać CI dla frontu/backendu.
- **Źródło danych:** GESUT (geodezyjna ewidencja sieci uzbrojenia terenu) udostępniany przez Żory/GUGiK.
  W QGIS widać warstwę WMS **„Sieć elektroenergetyczna”**, w której legendzie jest osobny symbol **„latarnia”**.
  Na tej samej warstwie są też inne symbole urządzeń (np. „projektowany”, „pozostały”) i linie przewodów.
  **Dokładny wygląd symbolu latarni nie jest jeszcze ustalony.** Wycinki symboli są w `.sample/`
  (patrz sekcja 3). Nie zakładaj z góry koloru ani kształtu.
- **WFS z tymi danymi raczej nie jest publiczny.** Publiczne WFS miasta (`https://geoportal.zory.pl/usluga/wfs`:
  EMUiA, komunikacja, środowisko, zagospodarowanie, inne zbiory) nie zawierają uzbrojenia terenu.
  WMS jest publiczny i darmowy, ale zwraca **obrazek**, nie współrzędne.
- **Dlatego plan główny to:** pobierać z WMS obrazki kawałek po kawałku, rozpoznawać na nich symbol latarni
  **klasycznym dopasowaniem wzorca w OpenCV (bez machine learningu, bez trenowania)**, przeliczać piksele
  na współrzędne i zapisywać do GeoJSON. Mapa WMS jest renderowana komputerowo, więc symbol zawsze wygląda identycznie.
- **Układ współrzędnych:** PL-2000 strefa 6, **EPSG:2177** (Żory ~18,7°E). Leaflet potrzebuje EPSG:4326.
- **Alternatywy już sprawdzone:** OSM (`highway=street_lamp`) ma w Żorach tylko pojedyncze ulice.
  Mapillary to opcjonalne źródło uzupełniające (patrz etap 9). Urząd miasta odpada.

### Usługa WMS – ustalone (GetCapabilities sprawdzony 2026-12-02)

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
- Próbny GeoTIFF został wyeksportowany z warstwy nadrzędnej `siec_elektroenergetyczna` (obszar ok. E 6548989–6549995, N 5545842–5546451).

## 3. Czego jeszcze brakuje (dostarczę albo ustalimy w trakcie)

- [x] **URL usługi WMS** i **nazwa warstwy** – ustalone, patrz wyżej.
- [x] **Próbki są w katalogu `.sample/` w katalogu głównym repo:**
  - `.sample/probka.tif` – próbny GeoTIFF (warstwa `siec_elektroenergetyczna`, 0,2 m/piksel, EPSG:2177),
  - `.sample/symbol_1.png` … `.sample/symbol_6.png` – wycinki symboli z tej próbki.
- [ ] **Które z `symbol_*.png` to latarnia, a które to inne symbole – NIE jest opisane w nazwach plików.**
      Obejrzyj wszystkie, opisz mi każdy (kolor, kształt, rozmiar w px) i **zapytaj mnie, które oznaczają latarnię**
      (może być kilka wariantów, np. latarnia istniejąca/projektowana). Nie zgaduj.
- Nie przenoś ani nie zmieniaj plików w `.sample/`. Jeśli potrzebujesz ich w innym miejscu (np. w testach), odwołuj się do ścieżki
  albo skopiuj. W etapie 0 zapytaj, czy `.sample/` ma być commitowany, czy dodany do `.gitignore`.

Jeśli czegoś brakuje, **zapytaj mnie**, zamiast zgadywać adresów usług.

## 4. Stos technologiczny

### lamp-extractor (nowa aplikacja)

- **Python 3.14**, zarządzanie projektem i zależnościami przez **uv** (nie `venv`/`pip`):
  - `uv init` w katalogu aplikacji, `.python-version` = `3.14`, zależności w `pyproject.toml`, `uv.lock` w repo,
  - dodawanie paczek: `uv add ...`, uruchamianie: `uv run ...`, testy: `uv run pytest`.
- Biblioteki: `requests`, `numpy`, `opencv-python-headless`, `pyproj`, `shapely`, `tqdm`, (dev) `pytest`.
  Opcjonalnie `rasterio` do wczytania próbnego GeoTIFF.
- Przed startem sprawdź, czy wszystkie biblioteki mają gotowe paczki (wheels) dla Pythona 3.14.
  Jeśli któraś nie ma, powiedz mi, zanim zaczniesz kombinować z kompilacją.
- CLI z podkomendami, np. `uv run lamp-extractor recon | detect | harvest | export`.

### Backend (istniejący NestJS)

- Nowy moduł `lamps` (import + API). Sposób zapisu zależy od bazy, której już używa backend – **sprawdź i opisz mi to w etapie 0**.
  Jeśli to PostgreSQL: zaproponuj PostGIS (kolumna geometry(Point, 4326) + indeks GiST) do zapytań „lampy w obszarze mapy”.

### Frontend (istniejący React + Leaflet)

- Warstwa lamp z `leaflet.markercluster` (lamp będą tysiące) – w sposób zgodny z tym, jak projekt już używa Leafleta
  (np. jeśli jest `react-leaflet`, to przez niego).

## 5. Etapy

### Etap 0 – Przegląd repozytorium i struktura monorepo

1. Przejrzyj obecną strukturę repo: gdzie jest frontend, gdzie backend, jaki menedżer paczek (npm/pnpm/yarn),
   czy są workspaces, jak są zdefiniowane skrypty, jaka baza i ORM w backendzie, jak front używa Leafleta.
   Przeczytaj też `CLAUDE.md`, `DESIGN.md`, `README.md`, katalog `docs/`, `render.yaml` i workflowy w `.github/` –
   to istniejące ustalenia projektu, plan ich nie zastępuje. Jeśli coś w tym planie jest z nimi sprzeczne, powiedz mi.
2. Zaproponuj miejsce dla `lamp-extractor`, **dopasowując się do istniejącego układu**. Repo ma `frontend/` i `backend/`
   w katalogu głównym, więc domyślnie **`lamp-extractor/`** obok nich. **Nie przenoś ani nie zmieniaj struktury istniejących aplikacji
   (np. na `apps/`) bez mojej zgody.**
   Sprawdź, czy `render.yaml` i CI w `.github/` nie zaczną przypadkiem budować/deployować nowej aplikacji.
3. Ustal integrację z resztą repo:
   - skrypty w głównym `package.json`, np. `lamps:extract` → `uv run --project lamp-extractor lamp-extractor harvest`,
     `lamps:import` → komenda importu w backendzie,
   - wpisy w `.gitignore` (`.venv/`, kafle debug, `harvest_state.json`, duże pliki pośrednie),
   - czy wynikowy `lampy_zory.geojson` commitujemy (proponuję tak, jeśli ma rozsądny rozmiar), czy nie.
   - aplikacja Pythonowa dostaje mały `package.json` (tylko `name`, `private`, `scripts` wołające `uv run ...`),
     żeby pnpm/npm workspaces i ewentualnie Turborepo mogły uruchamiać jej skrypty (`extract`, `test`)
     tak samo jak w innych aplikacjach. Zależności Pythona nadal zarządza wyłącznie uv.
4. **Inwentaryzacja istniejących modeli i funkcji – żeby niczego nie zdublować.** Zanim zaprojektujesz cokolwiek nowego, wypisz:
   - wszystkie encje/modele/tabele w backendzie (i migracje) oraz relacje między nimi,
   - istniejące endpointy API związane z mapą, punktami, obiektami infrastruktury,
   - istniejące typy/interfejsy we froncie i we wspólnych pakietach,
   - istniejące warstwy, markery i komponenty mapy we froncie.
     Przeszukaj kod pod kątem wszystkiego, co może już dotyczyć lamp lub podobnych obiektów, np.:
     `lamp`, `latarn`, `street_light`, `streetlight`, `oswietl`/`oświetl`, `light`, `pole`, `slup`/`słup`, `poi`, `marker`, `point`, `feature`.
     **Jeśli istnieje model, który już opisuje lampy albo ogólne obiekty punktowe na mapie** (np. „Point”, „Infrastructure”, „MapObject”),
     **nie twórz nowego** – zaproponuj rozszerzenie istniejącego (np. nowy typ/kategoria) i uzasadnij wybór.
     To samo dotyczy endpointów, typów i komponentów mapy: najpierw użycie/rozszerzenie istniejących, nowe tylko gdy nic nie pasuje.
5. **Audyt konwencji kodu**, którym będziesz się kierować w etapach 6–7:
   - backend: budowa modułów Nest (controller/service/repository/DTO), walidacja (np. class-validator), obsługa błędów,
     ORM i sposób pisania migracji, konfiguracja (env), framework testów,
   - frontend: struktura katalogów, sposób użycia Leafleta (np. `react-leaflet`), pobieranie danych i stan (np. React Query, Redux, fetch),
     stylowanie, framework testów,
   - wspólne: linter, formatter, nazewnictwo plików i symboli, konwencja commitów, CI.
6. Wspólny typ danych lampy (pola GeoJSON `properties`) – jeśli w repo jest pakiet ze współdzielonymi typami, dodaj go tam
   (albo rozszerz istniejący typ, jeśli punkt 4 coś znalazł).

7. Utwórz szkielet `lamp-extractor/SPEC.md` (sekcja 6a) i wypełnij to, co już wiadomo (cel, źródła danych, odrzucone podejścia).

**Wynik etapu:** plik `ARCHITECTURE-AUDIT.md` w katalogu nowej aplikacji z: opisem struktury repo, listą istniejących modeli/endpointów/typów/komponentów
mapy, znalezionymi elementami związanymi z lampami (albo informacją, że nic nie ma), konwencjami kodu i propozycją zmian.
Czekasz na akceptację. **W etapach 6–7 trzymaj się ustaleń z tego pliku.**

### Etap 1 – Rozpoznanie usługi (bez pisania detektora)

0. **Najpierw sprawdź dwie ścieżki, które mogą dać dokładne współrzędne bez rozpoznawania obrazu:**
   - **DXF:** `GetMap` z `FORMAT=application/dxf` dla `siec_elektroenergetyczna_urzadzenia_punkty` na obszarze próbki.
     Sprawdź, czy plik zawiera encje (POINT/INSERT) ze współrzędnymi w metrach PL-2000 i czy da się po nich (warstwa DXF, nazwa bloku,
     tekst, kolor) odróżnić latarnie od innych urządzeń. **Jeśli tak – to jest główna ścieżka**: pobieranie DXF kafel po kaflu,
     parsowanie (np. `ezdxf`), filtr latarni, eksport. Detektor obrazu (etap 2) staje się zbędny.
   - **GetFeatureInfo (JSON):** kliknij (I/J) w kilka latarni z próbki. Sprawdź, czy odpowiedź zawiera rodzaj obiektu
     (np. „latarnia”), identyfikator i/lub geometrię ze współrzędnymi.
     Jeśli tak, przyda się to w wariancie z detekcją: **detektor znajduje kandydatów (dowolne symbole punktowe), a GetFeatureInfo
     potwierdza, że to latarnia, i daje dokładne współrzędne** (wtedy dokładność nie zależy od piksela).
     Wyniki obu testów opisz w `RECON.md` i zaproponuj ścieżkę. Czekasz na moją decyzję.
1. Pobierz `GetCapabilities` usługi WMS (podstawowe dane są już w sekcji 2 – zweryfikuj je). Wypisz:
   - listę warstw i podwarstw (szukamy osobnej warstwy tylko z latarniami / urządzeniami),
   - obsługiwane CRS (czy jest EPSG:2177),
   - formaty (`image/png` z przezroczystością?),
   - `MaxWidth`/`MaxHeight`, `MinScaleDenominator`/`MaxScaleDenominator` (GESUT często jest widoczny tylko w dużych skalach).
2. Sprawdź, czy ten sam serwer udostępnia **WFS** (podmiana `WMS`→`WFS` w adresie, `GetCapabilities`).
   **Jeśli WFS z latarniami działa bez logowania → pomiń etapy 2–4** i zrób wariant WFS w etapie 5
   (pobranie obiektów, przeliczenie do 4326, GeoJSON). Detekcja obrazu nie będzie potrzebna.
3. Sprawdź `GetFeatureInfo` na jednej latarni z próbki – czy zwraca atrybuty/współrzędne.
4. Pobierz testowo jeden kafel `GetMap` dla obszaru próbki i porównaj z próbnym GeoTIFF.

**Wynik etapu:** krótki raport w `lamp-extractor/RECON.md` + decyzja: WFS czy detekcja z WMS.

> ⚠️ **Pułapka z kolejnością osi:** w WMS **1.3.0** dla EPSG:2177 BBOX podaje się jako
> `minN,minE,maxN,maxE` (najpierw północ!). W WMS **1.1.1** (`SRS=`) jest zawsze `minE,minN,maxE,maxN`.
> Zweryfikuj na kaflu testowym, czy obraz trafia we właściwe miejsce.

### Etap 2 – Detektor symbolu latarni (na próbce)

Moduł: `detect.py`

> **Nie zaczynaj tego etapu, zanim nie potwierdzę, które z `.sample/symbol_*.png` to latarnia.**

1. Na podstawie potwierdzonych wzorców i `.sample/probka.tif` opisz, jakie inne obiekty na próbce są podobne do latarni.
2. Wczytaj `.sample/probka.tif` / kafel PNG.
3. Jeśli symbol ma charakterystyczny kolor: maska koloru (HSV), żeby odrzucić tło i inne sieci.
4. Rozróżnij symbole:
   - **latarnia** (wg wzorca) → to chcemy,
   - inne symbole urządzeń z tej warstwy → odrzucić (albo zapisać z innym typem),
   - **linie przewodów** → odrzucić.
     Podejście: `cv2.matchTemplate` z dostarczonym wzorcem (z progiem dobranym na próbce)
     **albo** connected components + cechy kształtu. Wybierz prostsze, które działa. Bez trenowania modelu ML.
5. Środek symbolu = punkt wstawienia symbolu (zwykle jego środek geometryczny – zweryfikuj na próbce w etapie 3).
6. Zapisz obraz debug z zaznaczonymi wykryciami (`lamp-extractor/data/debug/probka_detections.png`), żebym mógł to obejrzeć.

**Kryterium akceptacji:** na próbce wykryte wszystkie latarnie, zero fałszywych (sprawdzam wizualnie).
Policz precision/recall względem ręcznie policzonych latarni na próbce.

### Etap 3 – Piksele → współrzędne

Moduł: `geo.py`

- Dla kafla o znanym BBOX (EPSG:2177) i rozmiarze W×H:
  `E = minE + (col + 0.5) * (maxE - minE) / W`, `N = maxN - (row + 0.5) * (maxN - minN) / H`.
- Przeliczenie do 4326: `pyproj.Transformer.from_crs("EPSG:2177", "EPSG:4326", always_xy=True)`
  (uwaga: `always_xy=True` → wejście (E, N), wyjście (lon, lat)).
- Test: kilka wykrytych latarni z próbki porównaj z pozycją w QGIS (narzędzie „Identyfikuj” / współrzędne kursora).
  Różnica ma być ≤ 0,5 m.

### Etap 4 – Pobieranie całego miasta kafel po kaflu

Moduł: `harvest.py`

1. **Obszar:** granica miasta z WFS `https://geoportal.zory.pl/usluga/iip/wfs/geodezja`, warstwa `granice_gminy`
   (zapasowo: Overpass, relacja `name=Żory`, `admin_level=8`). Przelicz do EPSG:2177. Siatkę kafli generuj tylko dla kafli przecinających granicę.
2. **Kafle:** 1024 × 1024 px przy 0,2 m/px (≈ 205 × 205 m), z **nakładką ~10 m** między kaflami,
   żeby symbol na krawędzi nie został ucięty. Limit serwera to 3072 px na bok, a warstwa znika powyżej skali 1:2001.
3. Dla każdego kafla: `GetMap` (PNG, przezroczyste tło, tylko warstwa z latarniami) → detekcja w pamięci →
   zapis wykryć → **obrazek wyrzucamy** (nie trzymamy gigabajtów na dysku).
   Opcja `--keep-tiles` zapisuje kafle do debugowania.
4. **Wznawianie:** postęp w `data/harvest_state.json` (lista zrobionych kafli). Po przerwaniu kontynuujemy od miejsca przerwania.
5. **Grzeczność wobec serwera:** max 1–2 zapytania na sekundę, retry z backoff na błędy/timeouty,
   nagłówek `User-Agent` z nazwą projektu. Serwer jest publiczny i miejski – nie zarzynamy go.
6. **Kafle puste:** jeśli obraz jest w całości przezroczysty, pomiń detekcję.

### Etap 5 – Scalanie i eksport GeoJSON

Moduł: `export.py`

1. **Deduplikacja:** wykrycia z nakładających się kafli → łącz punkty bliżej niż ~1 m (średnia pozycja).
2. Odfiltruj punkty spoza granicy miasta.
3. Zapisz `data/lampy_zory.geojson` (EPSG:4326). Atrybuty każdej latarni:
   `id` (stabilne, np. hash zaokrąglonych współrzędnych), `source` (`gesut_wms` / `gesut_wfs` / `osm` / `mapillary`),
   `confidence` (wynik dopasowania), `tile_id`, `extracted_at`.
4. Podsumowanie w konsoli: liczba latarni, liczba kafli, czas, kafle z błędami.

### Etap 6 – Backend: import i API (NestJS)

1. Model/encja `Lamp` (id, geometria punktu, source, confidence, extracted_at) + migracja – zgodnie z ORM-em używanym w projekcie.
   **Tylko jeśli audyt z etapu 0 nie znalazł istniejącego modelu do rozszerzenia.** W przeciwnym razie rozszerz istniejący zgodnie z zaakceptowaną propozycją.
2. **Import:** komenda CLI w Nest (albo skrypt seed), która wczytuje `lampy_zory.geojson` i robi **upsert po `id`**
   (ponowny import nie duplikuje lamp). Na końcu raport: dodane / zaktualizowane / bez zmian.
   Lamp, których nie ma w nowym pliku, nie kasujemy automatycznie – oznacz je albo wypisz w raporcie.
3. **API:** `GET /lamps?bbox=minLon,minLat,maxLon,maxLat` → GeoJSON FeatureCollection lamp w widocznym obszarze.
   Walidacja parametru bbox, limit liczby wyników.
4. Testy: import (w tym ponowny import tego samego pliku) i endpoint z bbox.

### Etap 7 – Frontend: warstwa na mapie (React + Leaflet)

1. Dopasuj się do wzorców z `ARCHITECTURE-AUDIT.md`. Jeśli istnieje już komponent warstwy/markerów do ponownego użycia, użyj go zamiast pisać nowy.
2. Pobieranie lamp z `GET /lamps?bbox=...` dla aktualnego widoku mapy (z debounce przy przesuwaniu),
   wyświetlanie z `leaflet.markercluster`.
3. Osobna nakładka „Latarnie” w kontrolce warstw (włącz/wyłącz).
4. Popup markera: id, źródło, confidence.
5. Opcjonalnie: podkład ortofotomapy z Geoportalu do weryfikacji
   (`https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/StandardResolution`, `layers: 'Raster'`, atrybucja „© GUGiK”).

### Etap 8 – Odświeżanie danych end-to-end

- Udokumentuj w `lamp-extractor/README.md` pełną procedurę:
  `pnpm lamps:extract` (lub odpowiednik) → kontrola wyniku → `pnpm lamps:import`.
- Sprawdź całość od zera na czystym środowisku.
- Dokończ `SPEC.md` (sekcja 6a): uzupełnij wyniki jakości, ograniczenia i pomysły na v2, przeczytaj go jako nowy agent i załataj luki.

### Etap 9 – (Opcjonalnie) Uzupełnienie i kontrola jakości

- Porównaj wynik z latarniami z OSM (Overpass `node["highway"="street_lamp"]` w Żorach) i, jeśli zdecyduję,
  z Mapillary (`map_features`, `object_values=object--street-light`, potrzebny token).
  Raport: ile latarni pokrywa się (< 3 m), ile jest tylko w jednym źródle.
- Losowa kontrola: 20 losowych latarni – sprawdzenie na ortofotomapie/w QGIS.

## 6. Struktura nowej aplikacji

(Lokalizacja do potwierdzenia w etapie 0 – domyślnie `lamp-extractor/` w katalogu głównym, obok `frontend/` i `backend/`.)

```
lamp-extractor/
  package.json         # tylko skrypty wołające uv (integracja z workspaces/Turborepo)
  ARCHITECTURE-AUDIT.md # wynik etapu 0
  pyproject.toml       # uv, Python 3.14, entry point CLI
  uv.lock
  .python-version      # 3.14
  README.md            # instalacja (uv sync), komendy, procedura odświeżania
  SPEC.md              # żywa specyfikacja aplikacji (sekcja 6a) – podstawa do budowy v2
  RECON.md             # wyniki etapu 1
  src/lamp_extractor/
    __init__.py
    cli.py             # podkomendy: recon, detect, harvest, export
    config.py          # URL WMS, nazwa warstwy, CRS, rozdzielczość, rozmiar kafla, rate limit
    detect.py
    geo.py
    harvest.py
    export.py
  tests/               # testy detektora na próbce, testy przeliczeń współrzędnych
  data/
    debug/             # obrazy debug z wykryciami (gitignore)
    harvest_state.json # (gitignore)
    lampy_zory.geojson
```

## 6a. Dokumentacja aplikacji – `lamp-extractor/SPEC.md` (żywy dokument)

Równolegle z kodem prowadź **jeden samowystarczalny dokument opisujący aplikację**: `lamp-extractor/SPEC.md`
(jeśli konwencja repo z etapu 0 każe trzymać dokumentację w `docs/`, zaproponuj tam i dodaj link w README aplikacji).

**Cel tego dokumentu:** za jakiś czas dam go innemu agentowi (bez dostępu do tej rozmowy, planu ani historii), żeby zbudował
**wersję 2.0** – np. z inną architekturą, innym językiem albo innym źródłem danych. Dokument musi więc wystarczyć,
żeby zrozumieć problem i odtworzyć działanie aplikacji **bez czytania kodu**. Opisuj **co i dlaczego**, a nie linijki kodu.

**Wymagane sekcje:**

1. **Cel i problem** – co aplikacja ma osiągnąć (lokalizacje latarni w Żorach na mapie), dla kogo, jaki problem rozwiązuje
   i jak wynik jest używany dalej (import do backendu → API → mapa w froncie).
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
10. **Integracja z resztą monorepo** – kontrakt z backendem (format importu, upsert po `id`, endpoint), skrypty w `package.json`.
11. **Jakość i wyniki** – liczba znalezionych latarni, precision/recall na próbce, wyniki kontroli losowej, porównanie z OSM/Mapillary.
12. **Decyzje projektowe** – krótka lista „decyzja → powód → rozważane alternatywy” (np. CV zamiast ML, rozmiar kafla, 0,2 m/px).
13. **Ograniczenia i znane problemy** – czego aplikacja nie wykrywa, gdzie się myli, zależność od serwera miasta, kwestie prawne.
14. **Pomysły na v2** – co zrobić lepiej, jeśli zmieni się wizja/architektura lub źródło danych.
15. **Historia zmian** – data, etap, co się zmieniło.

**Zasady prowadzenia:**

- Utwórz szkielet z sekcjami już w etapie 0, uzupełniaj **na koniec każdego etapu** (część „podsumowania etapu” to aktualizacja SPEC.md).
- Pisz tak, jakby czytelnik nie znał tego projektu ani tej rozmowy. Konkretne wartości (URL-e, nazwy warstw, progi, liczby), nie ogólniki.
- Gdy kod i SPEC.md się rozjadą, SPEC.md trzeba poprawić w tym samym kroku.
- Po etapie 8 przeczytaj SPEC.md „oczami nowego agenta” i uzupełnij luki: czy dałoby się z niego zbudować aplikację od zera?

## 7. Zasady pracy

- Etapami. Po każdym etapie: krótkie podsumowanie, co działa, co nie, **aktualizacja `lamp-extractor/SPEC.md`**, i czekasz na moje „OK”.
- Nie zgaduj URL-i ani nazw warstw – sprawdzaj w `GetCapabilities` albo pytaj mnie.
- Najpierw próbka, potem całe miasto. **Nie uruchamiaj pełnego pobierania (etap 4) bez mojej zgody.**
- Nie zmieniaj struktury istniejących aplikacji (frontend/backend) bez mojej zgody.
- Nie duplikuj modeli, tabel, endpointów, typów ani komponentów. Zanim coś stworzysz, sprawdź, czy już istnieje (etap 0, punkt 4).
- Python tylko przez `uv` (żadnego ręcznego `pip install` ani `python -m venv`).
- Konfiguracja w `config.py` / zmiennych środowiskowych, nie na sztywno w kodzie.
- Testy dla przeliczeń współrzędnych, detektora (na próbce), importu i API.
- Uwaga prawna: dane GESUT przez WMS są do przeglądania; to projekt na mój użytek. Nie publikujemy surowych kafli,
  a tempo zapytań trzymamy umiarkowane.
