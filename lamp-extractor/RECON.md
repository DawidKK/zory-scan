# Etap 1: rozpoznanie usługi WMS (2026-12-03)

10 zapytań do `geoportal.zory.pl`, jeden kafel na obszarze próbki.

## Wniosek

**Współrzędnych nie da się pobrać wprost. Latarnie trzeba wykryć na obrazie**, ale na podwarstwie punktowej symbole są
czyste (bez przewodów). `GetFeatureInfo` może potem potwierdzić każdą latarnię i dać jej stałe ID z GESUT.

| Ścieżka | Wynik |
|---|---|
| DXF (`GetMap`) | **odpada**: poprawny plik, ale bez żadnych obiektów, także z `FORMAT_OPTIONS=SCALE:700` |
| WFS | **odpada**: 6 warstw, żadna z uzbrojeniem terenu |
| `GetFeatureInfo` | **częściowo**: podaje rodzaj obiektu i ID, **bez geometrii** (JSON, XML i GML, także z `WITH_GEOMETRY=true`) |
| Obraz PNG | **działa**: symbole na przezroczystym tle |

## GetFeatureInfo

Warunek trafienia: `I`/`J` przy symbolu, `FI_POINT_TOLERANCE=8`. Sprawdzone na jednej latarni i jednym symbolu „e”.

| Symbol | `KOD_OBIEKTU` | `NAZWA_OBIEKTU` |
|---|---|---|
| latarnia | `SUEO (GUPELA)` | `Latarnia` |
| kropka „e” | `SUEU (GUPEUT)` | `Urządzenie techniczne` |

`ID_IIP` ma postać `PL.PZGiK.5119.GESUT:4FC4AEAC-…`. To kandydat na `id` w GeoJSON. Numer w polu `id` odpowiedzi
(`….8814337`) pomijamy: nie wiadomo, czy przetrwa odświeżenie danych.

Zapytanie o cały obszar (`FILTER_GEOM`) serwer odrzucił kodem **406**, prawdopodobnie filtrem bezpieczeństwa. Nie obchodzimy tego.

## Obraz

- `siec_elektroenergetyczna_urzadzenia_punkty`, PNG, `TRANSPARENT=TRUE`, EPSG:2177, 1024×1024 px, 0,2 m/px.
- Kolejność osi w BBOX (WMS 1.3.0): `minN,minE,maxN,maxE`, potwierdzona na kaflu.
- Na kaflu jest 25 całych latarni i jedna ucięta górną krawędzią (policzone wzrokowo), więc nakładka kafli jest potrzebna.
- Położenie zgadza się z `probka.tif` do ok. 1 px (0,2 m) na dwóch porównanych latarniach. Kontrola z QGIS: etap 3.
- **Symbol ma ok. 16 px, a w `probka.tif` ok. 24 px** (inne DPI w QGIS). Wzorzec trzeba wziąć z kafla WMS, nie z TIF-a.

## Usługa

Potwierdzone: WMS 1.3.0, `MaxWidth`/`MaxHeight` 3072, EPSG:2177, skala do 1:2001. `Fees`: „no conditions apply”,
`AccessConstraints`: „None”.

## Decyzja: skąd stałe `id` (2026-12-03)

Na razie **hash współrzędnych**. Przed drugim importem zamieniamy go na `ID_IIP` z GetFeatureInfo.
Powód, skutki i kroki: [SPEC.md](SPEC.md), sekcja 13.
