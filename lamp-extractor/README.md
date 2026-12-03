# lamp-extractor

Wyciąga lokalizacje latarni ulicznych w Żorach z geoportalu miasta i zapisuje je do `data/lampy_zory.geojson`.
Backend importuje ten plik jako słupy. Jak to działa i dlaczego: [SPEC.md](SPEC.md).

Wymagania: [uv](https://docs.astral.sh/uv/) (sam pobierze Pythona 3.14) oraz Node 20+ do importu.

## Odświeżenie danych

> ⚠️ **Przed drugim importem** zamień ID latarni na te z GESUT, inaczej w bazie pojawią się zdublowane słupy.
> Kroki: [SPEC.md, sekcja 13](SPEC.md#13-ograniczenia-i-znane-problemy).

W korzeniu repo:

1. `npm run lamps:extract` pobiera całe miasto (ok. 220 zapytań, 10 min). Po przerwaniu uruchom ponownie, dokończy resztę.
2. Sprawdź wynik: liczba latarni w konsoli (w grudniu 2026 było 10 539) i `data/lampy_zory.geojson` w QGIS.
3. Zatrzymaj backend i uruchom `npm run lamps:import`. Działa tylko na lokalnej bazie i robi jej kopię (`backend/*.bak.db`).

Żeby cofnąć import, zatrzymaj backend i skopiuj kopię na `backend/local.db`.

## Pozostałe komendy

W katalogu `lamp-extractor`:

```bash
uv run pytest                                      # testy
uv run lamp-extractor harvest --limit 3 --keep-tiles  # próba na 3 kaflach, obrazy w data/debug/tiles
uv run lamp-extractor export                       # sam zapis GeoJSON z pobranych danych
uv run lamp-extractor detect kafel.png wynik.png   # zaznacza latarnie na jednym kaflu
```
