# lamp-extractor: specyfikacja

Żywy, samowystarczalny opis aplikacji. Ma wystarczyć do zbudowania wersji 2.0 bez czytania kodu i bez znajomości
historii projektu. Codzienne użycie: [README.md](README.md).

## 1. Cel i problem

Aplikacja Zory Scan to ewidencja oświetlenia ulicznego dla urzędu: mapa szaf zasilających, obwodów, słupów i opraw.
Słupów w Żorach jest ponad 10 tysięcy i nikt nie chce wpisywać ich ręcznie.

`lamp-extractor` to narzędzie wiersza poleceń (Python), uruchamiane okazjonalnie, które wyciąga lokalizacje
wszystkich latarni ulicznych w Żorach z publicznej usługi mapowej miasta i zapisuje je do pliku
`data/lampy_zory.geojson` (EPSG:4326). Docelowa dokładność: błąd do 0,5 m.

Dalsze użycie wyniku: skrypt w backendzie importuje plik do tabeli słupów (`points`). **Latarnia z ewidencji
geodezyjnej = słup w aplikacji.** Zaimportowane słupy pojawiają się na mapie jako nieprzypisane do obwodu; urzędnik
przypisuje je potem do szaf i obwodów.

Całość ma dać się powtórzyć (np. za pół roku): ekstrakcja, potem import, który dodaje tylko nowe słupy.

## 2. Źródła danych

Sprawdzone 2026-12-03 (etap 1, szczegóły w [RECON.md](RECON.md)).

- **GESUT** (geodezyjna ewidencja sieci uzbrojenia terenu) miasta Żory.
- **WMS:** `https://geoportal.zory.pl/usluga/iip/wms/geodezja`, wersja 1.3.0, `MaxWidth`/`MaxHeight` = 3072 px.
  - CRS: CRS:84, EPSG:4326, EPSG:3857, EPSG:2180, **EPSG:2177** (PL-2000 strefa 6, układ roboczy).
  - Warstwa nadrzędna `siec_elektroenergetyczna`, podwarstwy:
    `siec_elektroenergetyczna_urzadzenia_punkty` (**tu są latarnie**), `siec_elektroenergetyczna_urzadzenia_linie`,
    `siec_elektroenergetyczna_urzadzenia_wieloktay` (literówka w nazwie po stronie serwera),
    `siec_elektroenergetyczna_przewody`.
  - Podwarstwy widoczne tylko do skali 1:2001. Przy 0,2 m/px skala to ok. 1:714. Piksel nie większy niż ok. 0,5 m.
  - Warstwy są queryable; `GetFeatureInfo` (JSON) zwraca rodzaj obiektu
    (latarnia: `KOD_OBIEKTU` = `SUEO (GUPELA)`) i stałe `ID_IIP`, ale bez geometrii.
  - `GetMap` obsługuje też `application/dxf`, ale plik nie zawiera żadnych obiektów.
  - Oś współrzędnych: w WMS 1.3.0 dla EPSG:2177 BBOX to `minN,minE,maxN,maxE` (najpierw północ).
- **WFS:** `https://geoportal.zory.pl/usluga/iip/wfs/geodezja`. Warstwy: `granice_obrebow`, `Osnowa_pozioma`,
  `Osnowa_wysokosciowa`, `budynki`, `dzialki`, `granice_gminy`. Bez uzbrojenia terenu. `granice_gminy` służy jako
  granica miasta.
- Dostęp: publiczny, bez logowania. Dane są do przeglądania; nie publikujemy surowych kafli, tempo zapytań umiarkowane.

## 3. Sprawdzone i odrzucone podejścia

| Podejście | Wynik |
|---|---|
| OpenStreetMap (`highway=street_lamp`) | odrzucone: w Żorach tylko pojedyncze ulice |
| Publiczny WFS miasta (`https://geoportal.zory.pl/usluga/wfs`: EMUiA, komunikacja, środowisko…) | odrzucone: brak uzbrojenia terenu |
| WFS geodezji (adres wyżej) | odrzucone jako źródło latarni: brak warstw sieci; używany tylko do granicy miasta |
| Ortofotomapa + uczenie maszynowe | odrzucone: latarnia to 1–3 piksele |
| Urząd miasta (eksport danych) | odpada |
| Mapillary | tylko opcjonalne uzupełnienie i kontrola jakości |
| DXF z `GetMap` | odrzucone: plik bez obiektów |
| `GetFeatureInfo` | samo nie wystarcza (brak geometrii); może potwierdzić latarnię i dać stałe ID |
| `GetFeatureInfo` z `FILTER_GEOM` (cały obszar naraz) | odrzucone przez serwer (406); nie obchodzimy |
| Rozpoznawanie symbolu na obrazie WMS (OpenCV, bez ML) | **wybrane**: jedyne źródło współrzędnych |

## 4. Przepływ działania

```mermaid
flowchart TD
  A[Granica miasta: WFS granice_gminy] --> B[Siatka kafli 614 × 614 m, nakładka 10 m]
  B --> C[Pobranie kafla PNG z WMS, 1 zapytanie/s]
  C --> D[Detekcja symbolu latarni]
  D --> E[Piksel → EPSG:2177]
  E --> F[(harvest_state.json)]
  F --> G[Scalenie powtórzeń bliższych niż 1 m]
  G --> H[Odrzucenie latarni spoza granicy]
  H --> I[lampy_zory.geojson, EPSG:4326]
  I --> J[Import do tabeli points]
```

Kroki do `harvest_state.json` wykonuje `harvest`, dalsze `export`, a import backend. Przy błędach serwera zapytanie jest
ponawiane do 4 razy, a trzy nieudane kafle z rzędu przerywają pobieranie.

## 5. Komponenty

| Moduł | Zadanie |
|---|---|
| `cli` | podkomendy `detect`, `harvest`, `export` |
| `config` | parametry |
| `harvest` | granica miasta, siatka kafli, pobieranie, wznawianie |
| `detect` | latarnie na jednym kaflu |
| `geo` | piksel → EPSG:2177 → EPSG:4326 |
| `export` | scalanie powtórzeń, filtr granicy, GeoJSON |

Biblioteki: `requests`, `opencv-python-headless`, `numpy`, `pyproj`, `shapely`.

## 6. Wejścia i wyjścia

- **Próbki** (`.sample/` w korzeniu repo, tylko do odczytu):
  - `probka.tif`: GeoTIFF RGBA, 2566×1553 px, 0,2 m/px, EPSG:2177, warstwa nadrzędna `siec_elektroenergetyczna`,
    zakres E 6549238,99–6549752,20, N 5545984,50–5546295,09.
  - `symbol_1.png` … `symbol_6.png`: wycinki symbolu latarni. `symbol_1` na czystym tle, pozostałe z nachodzącymi
    przewodami i etykietami. Wycinki są powiększone ok. 4× względem TIF-a, więc nie są wzorcem w skali 1:1.
- **Wynik:** `data/lampy_zory.geojson` (ok. 2 MB), FeatureCollection punktów w EPSG:4326, jedna latarnia na linię.

  | Pole `properties` | Znaczenie |
  |---|---|
  | `id` | hash współrzędnych EPSG:2177 zaokrąglonych do 0,1 m (⚠️ sekcja 13) |
  | `source` | `gesut_wms` |
  | `confidence` | jaka część kresek symbolu była widoczna (0–1) |
  | `tile_id` | kafel, `wiersz_kolumna` |
  | `extracted_at` | data pobrania |

  ```json
  {"type":"Feature","geometry":{"type":"Point","coordinates":[18.6026036,50.0312675]},"properties":{"id":"ce76d4fb1096930e","source":"gesut_wms","confidence":0.94,"tile_id":"6_0","extracted_at":"2026-12-03"}}
  ```
- **Pliki pośrednie:** `data/harvest_state.json` (wznawianie), `data/debug/` (obrazy kontrolne); oba poza repo.

## 7. Algorytm rozpoznawania

Rozmiary poniżej dotyczą `probka.tif`. Na kaflach WMS (0,2 m/px) symbol jest mniejszy, ok. 16 px,
więc wzorzec bierzemy z kafla WMS.

- **Symbol latarni:** czerwone wypełnione kółko (średnica ok. 7 px przy 0,2 m/px) z czterema czarnymi ukośnymi
  kreskami w kształcie „X”; cały symbol ok. 24 px (ok. 5 m).
- **Inne obiekty na tej warstwie:** czerwona kropka bez kresek z literą „e”, kropka z „Tr”, puste kółko z „proj.”,
  czerwone linie przewodów z etykietami („eN”, „eNA”…). Nie są latarniami; często nachodzą na symbol latarni.
- Wyróżnik: czarne kreski (reszta warstwy jest czerwona).

**Metoda** (`detect.py`): wzorzec to symbol wycięty z kafla WMS (`latarnia.png`, 18×18 px, tylko dla 0,2 m/px).
Dla każdego miejsca liczymy, jaka część czarnych kresek i czerwonej kropki wzorca jest widoczna. Latarnia to lokalne maksimum
z co najmniej 40% kresek i 30% kropki. Pozycja to środek symbolu.

- **Dlaczego kropka jest wymagana:** w regularnych rzędach kreski sąsiadów układają się w fałszywą latarnię w pustym miejscu.
- **Dlaczego liczymy pokrycie, a nie korelację:** przy latarniach co ok. 1,5 m kreski nachodzą na siebie i korelacja je gubi.
- Kropka bywa przesunięta o 1 px względem kresek, więc dopuszczamy takie przesunięcie.

**Współrzędne:** środek piksela → EPSG:2177 (z zakresu kafla) → EPSG:4326 przez `pyproj` (`geo.py`).

## 8. Konfiguracja

Wszystko w `config.py`:

- `MIN_DOT` = 0,3 i `MIN_STROKES` = 0,4: progi detekcji (sekcja 7).
- `PIXEL_M` = 0,2, `TILE_PX` = 3072 (limit serwera), `OVERLAP_M` = 10 (więcej niż symbol, ok. 3,2 m).
- `REQUEST_INTERVAL_S` = 1: przerwa między zapytaniami.
- `MERGE_M` = 1: z wykryć bliższych niż tyle metrów zostaje jedno, najlepiej dopasowane.

## 9. Uruchamianie i odświeżanie danych

Python 3.14, zależności wyłącznie przez `uv`.

`npm run lamps:extract` w korzeniu repo pobiera całe miasto (ok. 10 min) i zapisuje GeoJSON.

- Po przerwaniu uruchom tę samą komendę: dokończy brakujące kafle.
- Gdy poprzednie pobieranie było kompletne, komenda zaczyna od nowa (odświeżenie danych).
- Niepełnego pobierania nie da się wyeksportować.

Potem `npm run lamps:import` dodaje nowe latarnie do lokalnej bazy jako słupy. ⚠️ Przed **drugim** importem: sekcja 13.

## 10. Integracja z resztą repo

- Skrypty w głównym `package.json`: `lamps:extract`, `lamps:import`.
- Kontrakt z backendem: skrypt importu czyta `data/lampy_zory.geojson`, dla każdego punktu sprawdza `id`
  (kolumna `points.source_id`) i **dodaje tylko nowe słupy**; istniejących nie zmienia ani nie usuwa.
  Nowy słup: stan „istniejący”, bez obwodu, numeru, opraw i adresu.
- Import działa tylko na lokalnej bazie plikowej i robi przed zapisem jej kopię.
- Import przerywa pracę, gdy w bazie są już słupy z importu, a ponad połowa latarni z pliku wygląda na nowe (zmieniły się ID).
- Nie ma osobnego endpointu ani warstwy lamp: słupy widać przez istniejące `GET /points` i mapę.

Szczegóły i uzasadnienie: [ARCHITECTURE-AUDIT.md](ARCHITECTURE-AUDIT.md).

## 11. Jakość i wyniki

- **Całe miasto (2026-12-03):** 222 kafle, 0 błędów, 10 min. 10 815 wykryć, po scaleniu bliższych niż 1 m ok. **10 540 latarni**
  w granicach miasta. Obejrzane 18 najsłabszych dopasowań: wszystkie to latarnie. Latarnie stojące bliżej niż 1 m od siebie
  liczą się jako jedna.
- **Detekcja na próbce (2026-12-03):** 64 z 64 całych latarni, 0 fałszywych (precision i recall 100%). Trzy latarnie ucięte
  krawędzią obrazu nie są wykrywane; na mieście rozwiązuje to nakładka kafli.
- **Dokładność pozycji (2026-12-03):** do 0,11 m względem tego samego WMS w 4× większym zbliżeniu (12 latarni) i do 0,45 m
  względem `probka.tif` wyeksportowanej z QGIS (58 latarni).
- Kontrola niezależna od wzorca: wszystkie czarne piksele próbki należą do wykrytych albo uciętych latarni.
- **Ortofotomapa (2026-12-03):** 20 losowych latarni, co najmniej 1 km od siebie. Na 15 widać słup w zaznaczonym miejscu, na 5 miejsce
  zasłaniają drzewa, żywopłot albo cień. Żadna nie stoi w miejscu, które wykluczałoby latarnię.
  Źródło: WMS `https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/HighResolution` (widać słup, cień i oprawę).
- Porównania z OSM i Mapillary nie robiono.

## 12. Decyzje projektowe

| Decyzja | Powód | Alternatywy |
|---|---|---|
| Latarnia = słup w istniejącej tabeli `points` | celem jest uniknięcie ręcznego wpisywania słupów; osobna tabela dublowałaby model | osobna warstwa referencyjna `lamps` |
| Import dodaje tylko nowe, nie nadpisuje | słupy mogły zostać ręcznie poprawione lub przypisane do obwodu | upsert z nadpisaniem pozycji |
| Import bez adresów | geokodowanie ma limit ok. 1 zapytania/s, 10 tysięcy słupów to ok. 3 godziny | geokodowanie przy imporcie |
| Testy tylko w Pythonie | backend i frontend nie mają frameworka testów | dodanie runnera w backendzie |
| Najpierw DXF / GetFeatureInfo, detekcja obrazu jako plan B | współrzędne z danych wektorowych są dokładne i nie wymagają strojenia | od razu dopasowanie wzorca |
| `id` z hasha współrzędnych w pierwszej wersji | drugi import będzie dopiero w przyszłości; zamiana na ID z GESUT przed nim (sekcja 13) | od razu `ID_IIP` z `GetFeatureInfo` |
| CV bez uczenia maszynowego | mapa jest renderowana komputerowo, symbol wygląda zawsze tak samo | model ML |

## 13. Ograniczenia i znane problemy

- GESUT nie mówi, czyja jest latarnia. Wśród wykrytych są latarnie, które raczej nie należą do miasta:
  w kontroli na ortofotomapie 4 z 20 (plac dla TIR-ów, stacja elektroenergetyczna, kolej, zakład).
- Część latarni ma obok podpis „proj.” (urządzenie projektowane w tym samym miejscu). Traktujemy je jako istniejące, bo mają pełną
  kropkę, ale nie potwierdziliśmy tego w `GetFeatureInfo`.

### Do zrobienia PRZED drugim importem: zamiana `id` z hasha na ID z GESUT

Decyzja z 2026-12-03: w pierwszej wersji `id` latarni to hash współrzędnych. Docelowo ma to być `ID_IIP` z GESUT.

**Problem, jeśli tego nie zrobimy:** hash zmienia się, gdy latarnia wyjdzie na obrazie choćby o piksel (0,2 m) dalej
albo geodeta poprawi jej położenie. Ponowny import uzna ją wtedy za nową i **doda drugi słup w tym samym miejscu**.
Stary słup (być może już przypisany do obwodu) zostanie, a duplikaty trzeba będzie usuwać ręcznie.
Pierwszego importu to nie dotyczy.

**Najgorszy przypadek:** siatka kafli zaczyna się od skrajnego punktu granicy miasta. Jeśli miasto poprawi granicę, przesuną się
wszystkie piksele, więc **wszystkie** latarnie dostaną nowe `id` i import zdubluje cały zbiór (ponad 10 tys. słupów).

**Jak to zrobić:**

1. Dla każdej latarni z `lampy_zory.geojson` **z pierwszego importu** zapytać `GetFeatureInfo` o `ID_IIP`
   (opis w [RECON.md](RECON.md); jedno zapytanie na latarnię, ok. 3 h). Nie brać pozycji z tabeli `points`,
   bo słup mógł zostać ręcznie przesunięty.
2. W bazie podmienić `points.source_id` ze starego hasha na `ID_IIP`.
3. W extractorze zapisywać `ID_IIP` jako `id`. Dopiero potem uruchomić drugi import.

Plik z pierwszego importu musi więc zostać w repo do czasu tej zamiany.

## 14. Pomysły na v2

- `ID_IIP` z GESUT jako `id` (sekcja 13) i przy okazji potwierdzenie, które latarnie z podpisem „proj.” już stoją.
- Porównanie z OSM lub Mapillary.
- Oddzielenie latarni miejskich od prywatnych (np. po działkach należących do gminy).
- Raport zmian między pobraniami: nowe, usunięte i przesunięte latarnie.
- Dane wektorowe, gdyby miasto udostępniło je w WFS. Detekcja obrazu byłaby wtedy zbędna.

## 15. Historia zmian

- **2026-12-03, etap 9:** kontrola 20 latarni na ortofotomapie; import przerywa, gdy zmieniły się ID.
- **2026-12-03, etap 8:** README i test procedury od zera na pobranych danych (bez ponownego pobierania z serwera).
- **2026-12-03, etap 6:** import do tabeli słupów (`lamps:import`), 10 539 słupów w lokalnej bazie.
- **2026-12-03, etap 5:** eksport do `lampy_zory.geojson` (`export`), 10 539 latarni.
- **2026-12-03, etap 4:** pobieranie całego miasta (`harvest`), detektor poprawiony dla gęstych rzędów latarni.
- **2026-12-03, etap 3:** przeliczanie pikseli na współrzędne (`geo.py`), błąd poniżej 0,5 m.
- **2026-12-03, etap 2:** detektor latarni (`detect`), na próbce 64 z 64.
- **2026-12-03, etap 1:** rozpoznanie usługi (`RECON.md`): DXF i WFS odpadają, zostaje detekcja na obrazie.
- **2026-12-03, etap 0:** szkielet dokumentu; cel, źródła danych, odrzucone podejścia, opis próbek i symbolu,
  kontrakt z backendem (lampa = słup).
