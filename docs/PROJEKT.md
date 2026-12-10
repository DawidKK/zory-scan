# Zory Scan: dokumentacja projektowa

Żywy dokument: co budujemy, po co i według jakich reguł. Aktualizujemy go przy każdej zmianie logiki biznesowej
(nowa funkcja, zmiana reguły, ważna decyzja). Szczegóły techniczne uruchomienia są w [README](../README.md),
a wygląd w [DESIGN.md](../DESIGN.md).

---

## 1. Cel projektu

Aplikacja webowa dla **urzędów (gmin, zarządców dróg)** do ewidencji **oświetlenia ulicznego** na mapie:
gdzie stoją słupy i oprawy oraz **jak są połączone w sieci energetycznej** (z której szafy i którego obwodu są zasilane).

Obecny etap: **proof of concept / MVP**, z danymi pokazowymi dla Żor.

Główne potrzeby użytkownika:
- zobaczyć na mapie całą sieć: szafy, obwody, linie kablowe, słupy;
- wprowadzać i poprawiać dane przez formularze (szafa, obwód, słup, oprawy);
- z numeru na tabliczce słupa (np. `84/I/8/2/1`) od razu wiedzieć, skąd jest zasilany;
- w terenie zeskanować kod QR na słupie i zobaczyć jego dane.

## 2. Użytkownicy i role

| Rola | Co robi | Gdzie |
|---|---|---|
| **Administrator** (urzędnik) | zarządza siecią: szafy, obwody, słupy, oprawy, kody QR; podgląd skanów | `/admin` |
| **Skaner** (pracownik w terenie) | skanuje QR na słupie i widzi dane słupa; skan zapisuje się w bazie | `/scan` (PWA) |

Logowanie przez dwa wspólne konta z env (`ADMIN_*`, `SCANNER_*`). Konto admina działa też w skanerze.
Nie ma kont imiennych (to jedna z rzeczy do zrobienia przed wdrożeniem produkcyjnym).

## 3. Słownik domeny

| Pojęcie | Znaczenie |
|---|---|
| **SOU** (szafa oświetlenia ulicznego, też SON / SO) | punkt zasilania i sterowania; z niej wychodzą obwody. Oznaczenie `SOU-84` |
| **Obwód** | linia oświetleniowa podpięta pod jedno zabezpieczenie w szafie. Zwykle **do ok. 6** na szafę. Oznaczenie cyframi rzymskimi: `Obw. I` |
| **Słup** | fizyczny słup z tabliczką i kodem QR. Ma lokalizację i miejsce w drzewie zasilania |
| **Oprawa** | lampa zamontowana na słupie. Na jednym słupie może być kilka (drogowa, chodnikowa, doświetlenie przejścia) |
| **Faza** | L1 / L2 / L3, czyli przewód fazowy, do którego podłączona jest oprawa |
| **Słup poprzedzający** („zasilany z”) | słup, od którego przychodzi kabel; brak = słup zasilany prosto z szafy |
| **Istniejący / projektowany** | stan słupa: już stoi albo jest w projekcie (na mapie biała pinezka i przerywana linia) |
| **Nieprzypisany** | słup bez obwodu (np. dodany przed wprowadzeniem sieci albo po usunięciu obwodu) |

## 4. Reguły biznesowe

### 4.1 Numeracja eksploatacyjna (tabliczki na słupach)

Pełne oznaczenie: **`<nr szafy>/<obwód rzymsko>/<numer słupa>`**, np. `84/I/8/2/1`.

- **Kierunek:** numer rośnie od szafy wzdłuż kabla: 1, 2, 3…
- **Odgałęzienia:** łamanie numerów. Od słupa `8` odchodzą `8/1`, `8/2`…, od `8/2` odchodzą `8/2/1`…
  „Dalej w linii” oznacza zwiększenie ostatniego segmentu (`8/2` → `8/3`), a „odgałęzienie” dopisanie `/1` (`8/2` → `8/2/1`).
- **Kilka opraw na słupie:** słup zachowuje numer, oprawy dostają indeksy literowe `a`, `b`… (`15a`, `15b`).
- **Numer jest unikalny w obrębie obwodu** (walidacja w API).
- **Numer jest podpowiadany, nigdy nie jest przenumerowywany automatycznie.** Dostawienie słupa w środku linii
  nie zmienia numerów pozostałych, bo numery w systemie muszą zgadzać się z fizycznymi tabliczkami.
- Unikalny **numer inwentarzowy** (np. `OU-14582`) jest osobnym polem, niezależnym od numeracji eksploatacyjnej.

### 4.2 Fazy

Oprawy podłącza się naprzemiennie, żeby równomiernie obciążyć sieć: **1 – L1, 2 – L2, 3 – L3, 4 – L1…**
Formularz i tryb rysowania podpowiadają fazę jako następną po ostatniej oprawie słupa poprzedzającego.
W panelu szafy widać bilans mocy na fazach dla każdego obwodu.

### 4.2a Zabezpieczenie obwodu

- **Wartość zabezpieczenia** (wkładka bezpiecznikowa w SOU) jest **cechą obwodu**, nie słupa: wszystkie słupy obwodu
  mają ją wspólną. Typowe wartości: 6, 10, 16, 20, 25, 32 A; „inna…” pozwala wpisać dowolną liczbę 1–630 A (walidacja w API).
- Edycja w dwóch miejscach: w panelu szafy (wiersz obwodu) i w formularzu słupa pod „Szafa SOU” (z podpowiedzią, że
  zmiana dotyczy całego obwodu; zapis przez `PATCH /circuits/:id`). Skaner pokazuje ją przy obwodzie („II · 16 A”).
- **Ostrzeżenie o przeciążeniu** (orientacyjne): prąd najbardziej obciążonej fazy = moc fazy / 230 V, a moc opraw bez
  fazy doliczamy do tej fazy. Ostrzegamy, gdy prąd przekracza wkładkę. Pomijamy cos φ, prąd rozruchowy i długość kabla.

### 4.2b Typ kabla

- Typ kabla ustawiamy **na obwodzie** (panel szafy, wiersz obwodu), np. `YAKXS 4x35`.
- Słup **bez własnego typu kabla dziedziczy kabel obwodu**; słup z wpisanym typem ma swój (np. odgałęzienie innym
  kablem). Wyczyszczenie pola na słupie przywraca dziedziczenie. Formularz słupa pokazuje kabel obwodu jako podpowiedź.
- Istniejących danych nie zmieniamy: słupy z wpisanym typem zostają przy swoim (także na produkcji).
- Typ kabla jest wolnym tekstem. Lista typowych kabli z przekrojem wejdzie razem z liczeniem spadku napięcia (backlog).

### 4.3 Topologia (drzewo zasilania)

- Każdy obwód to **drzewo**: korzenie to słupy zasilane z szafy, krawędź prowadzi od słupa poprzedzającego do słupa.
- Słup poprzedzający musi należeć do **tego samego obwodu**; **cykle są zabronione** (walidacja w API).
- Szafa słupa **wynika z obwodu** (słup nie ma osobnego pola szafy).
- **Usunięcie słupa:** słupy, które zasilał, są podpinane pod jego słup poprzedzający, żeby linia się nie zerwała.
- **Zmiana obwodu słupa:** słupy, które zasilał, zostają w starym obwodzie i są podpinane pod jego dotychczasowego poprzednika.
- **Usunięcie obwodu lub szafy:** słupy stają się nieprzypisane; nic nie jest kasowane.

### 4.4 Kabel

Przy słupie zapisujemy odcinek kabla **od słupa poprzedzającego (lub szafy)**: długość w metrach i typ (np. `YAKXS 4x35`).
Jeśli długość nie jest wpisana, UI pokazuje szacunek z odległości na mapie (oznaczony `≈`).
Na mapie kable to **proste odcinki** między słupami (bez rzeczywistego przebiegu).

### 4.5 Atrybuty szafy, słupa i oprawy

- **Szafa:** własność (`city` = Gmina Miejska Żory / `foreign` = obca) i eksploatacja (`own` = własna / `foreign` = obca).
  Obie wartości są opcjonalne (`null` = nie określono), wybierane radiobuttonami.
  Moc przyłączeniowa i typ zegara to opcjonalne pola tekstowe (na razie bez walidacji formatu).
- **Słup:** typ `aluminum` (aluminiowy) / `steel` (stalowy) / `concrete` (betonowy) / `other` (inny) i wysokość w metrach
  (0–100, wpisywana ręcznie). Oba pola są opcjonalne. Opis (`pole_type_other`) jest opcjonalny i zapisywany tylko przy
  „inny”; przy pozostałych typach API go czyści.
- **Wysięgnik:** jeden na słup; długość i wysokość w metrach (0–100) oraz typ jako wolny tekst. Wszystkie pola opcjonalne.
- **Oprawa:** typ `led` / `sodium` (sodowa) / `other` (inne). Opis tekstowy (`model`) jest opcjonalny i zapisywany tylko
  przy „inne”. Przy LED i sodowej API go czyści.
  Pozostałe pola oprawy (wszystkie opcjonalne):
  - **wysokość zawieszenia** (m, 0–100). Puste pole = wysokość słupa + wysokość wysięgnika (brak wysięgnika = 0),
    liczone w UI, nie zapisywane. Ręcznie wpisujemy tylko wyjątki (np. niżej zawieszona oprawa chodnikowa).
    Bez wysokości słupa UI nie podpowiada sumy.
  - **własność:** `gmina` (Gmina) / `tnt` (TNT) / `foreign` (obca). Osobny słownik niż własność szafy.
  - **barwa** (K, liczba), **strumień świetlny** (lm, liczba), **producent** (tekst, UI podpowiada już wpisanych).
  - **typ soczewki:** wolny tekst (na razie bez słownika).
  Nowe pola są tylko w panelu admina (bez skanera i eksportu). W edycji wielu słupów: własność, barwa, strumień,
  producent, typ soczewki; wysokość zawieszenia tylko na pojedynczym słupie.

### 4.6 Kody QR i skany

- Kod QR słupa zawiera link `https://<frontend>/scan?p=<id słupa>`, więc działa też aparatem systemowym.
- Skan zapisuje: słup, czas, user-agent i (opcjonalnie) lokalizację telefonu.
- Po skanie skaner pokazuje: oznaczenie słupa, szafę, obwód (z zabezpieczeniem), numer, nr inwentarzowy, oprawy (faza, moc, typ), adres i treść.

### 4.7 Import latarni z GESUT

- Latarnie z ewidencji geodezyjnej miasta importujemy **jako słupy** (`npm run lamps:import`, plik z `lamp-extractor`).
- Nowy słup jest istniejący i nieprzypisany: bez obwodu, numeru, opraw, nazwy i adresu.
- **Ponowny import dodaje tylko nowe słupy** (po `source_id`). Niczego nie kasuje.
- Słup dodany ręcznie do 20 m od nowej latarni import **łączy z nią** (1:1, od najbliższych): słup przesuwa się na miejsce latarni,
  a obwód, numer, oprawy i ID (kod QR) zostają. Słupów projektowanych nie łączy.
- Adresów słupów z importu nie uzupełniamy automatycznie (10 tys. zapytań do Nominatim). Adres pojawia się po edycji słupa.
- Import na lokalnej bazie robi przed zapisem jej kopię. Baza zdalna wymaga flagi `--prod` i kopii zrobionej wcześniej w Turso.
- Usunięte słupy przywracamy z kopii bazy (`npm run db:restore-points`), nie ponownym importem: zachowują ID (kody QR), oprawy i skany.
- Import przerywa pracę, gdy ponad połowa latarni wygląda na nowe,
  choć w bazie są już słupy z importu (zmieniły się ID, import zdublowałby słupy).

## 5. Model danych

```
cabinets (SOU)   id, number (unikalny, tekst np. "84"), name, lat, lng, address, notes,
                 ownership? (city|foreign), operation? (own|foreign), connection_power, clock_type,
                 photo_key? (zdjęcie w R2: cabinets/<id>/<uuid>.jpg)
circuits         id, cabinet_id, number (int, unikalny w szafie), description, fuse_a? (zabezpieczenie, A),
                 cable_type? (kabel obwodu, dziedziczony przez słupy)
points (słup)    id, name (opis/lokalizacja, opcjonalny), lat, lng, address, content (treść po skanie),
                 circuit_id?, parent_id? (słup poprzedzający), number? ("8/2/1"), inventory_id?,
                 status (existing|planned), cable_length?, cable_type?,
                 pole_type? (aluminum|steel|concrete|other), pole_type_other (opis tylko dla other), height? (m),
                 arm_length? (m), arm_height? (m), arm_type? (wysięgnik),
                 source? (np. gesut_wms), source_id? (unikalny; null = słup dodany ręcznie),
                 photo_key? (zdjęcie w R2: points/<id>/<uuid>.jpg)
fixtures         id, point_id, suffix? ("a"), phase? (L1|L2|L3), power_w?, type? (led|sodium|other),
                 model (opis tylko dla other), mount_height? (m; null = słup + wysięgnik),
                 ownership? (gmina|tnt|foreign), color_temp_k?, lumens?, manufacturer?,
                 lens_type?, position
scans            id, point_id, scanned_at, user_agent, lat?, lng?
changes          id, entity_type (point|cabinet), entity_id, action (create|update|delete), role,
                 changed_at, diff (JSON: [{ field, group?, from, to }])
```

**Historia zmian** (`changes`): każdy zapis słupa lub szafy (formularz, edycja wielu, zdjęcie, zabezpieczenie obwodu
z formularza słupa) dopisuje wpis z rolą z tokena (do czasu kont imiennych) i listą zmienionych pól „było → jest”.
Porównujemy stan przed i po zapisie: oprawy po kolejności (zapis formularza tworzy je od nowa), obwody po id (zmiana
numeru zachowuje id), położenie jako jedno pole, pusty tekst = brak wartości. Zapis bez zmian nie tworzy wpisu.
Zmiany pośrednie (przepięcie słupów po usunięciu poprzednika, odpięcie słupów przy usunięciu obwodu lub szafy) **nie**
trafiają do historii. Wpisy nie mają klucza obcego, więc zostają po usunięciu obiektu. API: `GET /points|cabinets/:id/history`
(ostatnie 100). Historia działa od 2026-12-10, starsze zmiany nie są znane.

**Pobieranie samych zmian słupów** (`GET /points/changes?since=<ms>`): odpowiedź `{ serverTime, points, deleted }`.
`since` = 0 → cała lista; inaczej słupy z `updated_at` lub skanem po `since − 5 s` (zapas na zapisy w toku) oraz id
usuniętych (wpisy `delete` w `changes`). Klient odsyła `serverTime` z poprzedniej odpowiedzi, więc zegar telefonu nie
ma znaczenia. Każda zmiana słupa, także pośrednia, podbija `updated_at`. Słupy zmienione bez serwisu (seed, import,
`restore-points` ze starą datą) nie dotrą jako zmiana: wymagają odświeżenia strony.

Tabela słupów historycznie nazywa się `points` (projekt zaczynał jako „punkty z QR”). W UI mówimy „słup”.
Adres jest pobierany z Nominatim (OSM) przy zapisie, gdy obiekt jest nowy albo zmienił położenie.

**Zdjęcia** leżą w Cloudflare R2 (prywatny bucket, jurysdykcja EU; osobny bucket na produkcję, staging i dev).
Słup i szafa mają po jednym zdjęciu, w jednym buckecie (folder `points/` albo `cabinets/`), zapisanym w dwóch plikach: całe zdjęcie (`<uuid>.jpg`, dłuższy bok max 2048 px) i miniatura
(`<uuid>_thumb.jpg`, max 480 px), czyli dowolny prostokąt zaznaczony przez użytkownika po wyborze pliku
(`react-image-crop`). Przyjmujemy JPG, PNG, WebP i HEIC (iPhone) do 25 MB. Przeglądarka zapisuje oba pliki jako JPEG
(jakość 0,82, bez EXIF) i wysyła prosto do R2 przez podpisane linki (`POST /points|cabinets/:id/photo-upload`), potem
`PUT …/:id/photo` sprawdza oba pliki w R2 (JPEG, do 4 MB) i zapisuje klucz całego zdjęcia. Poprzednie zdjęcie
i zdjęcie usuwanego słupa lub szafy są kasowane z R2. `DELETE …/:id/photo` usuwa zdjęcie (pliki z R2 i klucz z bazy).
Obiekt zawsze ma najwyżej jedno zdjęcie. Podgląd: `GET …/:id/photo` zwraca linki do obu plików, podpisane
od północy UTC (te same przez dobę, więc działa cache przeglądarki).
W panelu słupa i szafy: miniatura, „Kliknij, aby powiększyć” (okno z całym zdjęciem), ołówek do zmiany i kosz do
usunięcia (drugi klik potwierdza).
W skanerze: wynik skanu (`POST /scans`) zawiera linki do zdjęcia słupa; miniatura po kliknięciu otwiera zdjęcie na cały
ekran. Gdy R2 nie odpowiada, skan działa dalej, tylko bez zdjęcia.
Przy tworzeniu słupa lub szafy zdjęcie czeka w przeglądarce i wysyła się zaraz po zapisie (klucz w R2 wymaga id).
Anulowanie formularza niczego nie wysyła. Jeśli zapis się uda, a zdjęcie nie, obiekt zostaje zapisany, a komunikat
prosi o ponowne dodanie zdjęcia.
Zmienne: `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`; bez nich zdjęcia zwracają 503, reszta działa.

## 6. Interfejs (najważniejsze zachowania)

- **Kolory:** szafa SOU = **niebieski** (wyłącznie dla szaf), słup = **kolor jego obwodu** (jak linia kabla),
  słup bez obwodu = **czerwony**. Paleta obwodów jest **bez czerwieni i niebieskiego** (kolor wynika z numeru obwodu). Szczegóły w DESIGN.md.
- **Mapa:** przełącznik „Słup / SOU” decyduje, co tworzy kliknięcie. Po kliknięciu słupa podświetla się droga od szafy
  i słupy zasilane dalej. Numery słupów są widoczne od przybliżenia 17. Filtry: zakres (cała sieć / szafa / nieprzypisane),
  linie, numery, heatmapa skanów, **braki danych**: Zasilanie (bez obwodu lub numeru), Oprawy (brak oprawy albo oprawa
  bez mocy, fazy lub typu), Słup (bez typu lub wysokości), Zdjęcie. Słup pasuje, gdy brakuje mu czegokolwiek
  z zaznaczonych grup; przy grupie liczba takich słupów w wybranym zakresie. Z filtrem braków widać wszystkie słupy
  zakresu z brakami, także przy wyłączonym „Słupy zawsze widoczne”.
- **Historia zmian na karcie** słupa i szafy: osobna zwijana sekcja na końcu karty (wpisy od najnowszych: data, rola,
  „pole: było → jest”). Pobiera się dopiero po rozwinięciu. **Nie trafia do wydruku / PDF.**
- **Odświeżanie listy słupów:** po pierwszym pobraniu całej listy co minutę tylko zmiany (`GET /points/changes`).
- **Tryb rysowania obwodu** (ołówek przy obwodzie): każde kliknięcie mapy tworzy słup z podpowiedzianym numerem i fazą;
  kliknięcie słupa obwodu zaczyna od niego odgałęzienie; „Od szafy” zaczyna nową linię z szafy; Esc kończy.
- **Widoczność słupów:** domyślnie mapa pokazuje tylko szafy SOU. Zaznaczenie szafy, jej słupa albo rysowanie obwodu
  pokazuje słupy **tej jednej szafy** (aktywna szafa zostaje po zamknięciu panelu; kolejne Esc ją czyści). Widoczne są też
  zaznaczony słup i wyniki wyszukiwania. Checkbox „Słupy zawsze widoczne” pokazuje całą sieć. Filtr zakresu
  (konkretna szafa / nieprzypisane) ma pierwszeństwo. Drzewo sieci startuje zwinięte do poziomu SOU.
- **Grupowanie słupów:** gdy widocznych słupów jest ponad 500, poniżej przybliżenia 17 łączą się w kółka z liczbą
  (klik przybliża), a z bliska są pinezkami. Zaznaczony słup, rysowany obwód i podświetlone słupy zawsze są pinezkami.
  Podświetlenie powyżej 500 słupów (np. szerokie wyszukiwanie) też się grupuje.
- **Odświeżanie listy słupów:** co 5 minut i od razu po własnym zapisie. Liczba skanów przy słupach i zmiany innych osób
  pojawiają się z opóźnieniem do 5 minut; „Ostatnie skany” odświeżają się co 10 s.
- **Wyszukiwarka na mapie** (górna belka): wyniki (szafy i słupy) zostają w kolorze, reszta się wyszarza, tak jak przy
  zaznaczeniu. Zaznaczenie obiektu ma pierwszeństwo przed wyszukiwaniem. Esc czyści pole.
- **Edycja wielu słupów:** przycisk „Zaznacz wiele” na górnej belce (albo Ctrl/Cmd+klik na słupie) włącza tryb
  zaznaczania: klik dodaje lub odznacza słup, **Shift+klik zaznacza cały odcinek linii** od ostatnio klikniętego słupa
  (po drzewie zasilania, tylko w jednym obwodzie). W panelu szafy „zaznacz słupy” przy obwodzie zaznacza cały obwód.
  Panel boczny pozwala zmienić razem: typ oprawy (+ opis dla „inne”), moc, własność, producent, barwę, strumień i typ soczewki oprawy;
  stan, typ (+ opis dla „inny”) i wysokość słupa, typ kabla; długość, wysokość i typ wysięgnika (ustawiany na wszystkich
  zaznaczonych słupach, także tych bez wysięgnika — takie słupy odznacz przed zapisem). Pole z różnymi
  wartościami pokazuje „— różne —”; zapisywane są **tylko zmienione pola**. Zmiana oprawy obejmuje **wszystkie oprawy**
  zaznaczonych słupów (15a, 15b), słup bez oprawy dostaje nową. Faza, numer, nr inwentarzowy i topologia są edytowane
  tylko pojedynczo. API: `PATCH /points/bulk`, jedna transakcja. Esc kończy tryb.
- **Karta zamiast formularza:** kliknięcie słupa lub szafy otwiera kartę do czytania (`PointCard`, `CabinetCard`):
  wszystkie pola w sekcjach jak w formularzu, puste jako „—”; sekcje zwijane jak w formularzu, przy otwarciu karty
  zawsze wszystkie zwinięte (ze streszczeniem w nagłówku, stan nie jest pamiętany), na wydruku zawsze rozwinięte; linki do słupa poprzedzającego, zasilanych dalej
  i najbliższego. „Edytuj” (na dole, tam gdzie w formularzu jest „Zapisz”) przełącza na formularz, „Anuluj” wraca
  bez zapisu (formularz montuje się od nowa). Przeciągnięcie pinezki otwiera formularz. Nowy obiekt od razu w formularzu.
- **Wydruk / PDF kart:** przycisk „PDF” na karcie słupa i szafy oraz „PDF (N)” w edycji wielu słupów (`PrintButton`).
  Druk z przeglądarki (`window.print()`, PDF przez „Zapisz jako PDF”), bez biblioteki i endpointu. Czarno-biały,
  bez zdjęć i QR, jedna karta na stronę A4, te same sekcje co karta (`PointSpec`, `CabinetSpec`). Limit **150 kart**
  naraz (tylko UI, eksport nie dotyka API). Kolejność wydruku wg oznaczenia słupa.
- **Panel słupa (edycja):** na górze karta słupa (oznaczenie, stan, adres, kafelki: oprawy, fazy, zabezpieczenie z ostrzeżeniem,
  skany). Niżej zwijane sekcje ze streszczeniem w nagłówku: Zasilanie, Oprawy, Wysięgnik, Słup, Lokalizacja, Szczegóły. Przy każdym
  otwarciu słupa wszystkie zwinięte, bez pamiętania między słupami (nowy słup: Zasilanie + Oprawy; szafa tak samo, nowa: Szafa + Obwody). Pasek „Zapisz”
  jest przyklejony na dole i pokazuje „niezapisane”, gdy coś zmieniono.
- **Panel szafy:** ten sam układ. Karta: adres, kafelki Obwody (z ostrzeżeniem o przeciążeniu), Słupy (i oprawy),
  Moc opraw (i moc przyłączeniowa), linia: własność, eksploatacja, zegar. Sekcje: Szafa, Obwody (domyślnie rozwinięte),
  Lokalizacja, Szczegóły (notatki). Nowa szafa: Szafa + Obwody.
- **Wskazanie poprzednika:** przycisk „Wskaż” w formularzu słupa, potem kliknięcie słupa na mapie (ustawia też szafę i obwód).
- **Listy:** „Słupy” i „Szafy SOU” w menu, z wyszukiwaniem; kliknięcie otwiera ten sam formularz edycji co na mapie.
- **Eksport zestawienia szaf** (strona „Szafy SOU”, przyciski Excel / CSV): zawsze cała sieć, wiersz = szafa.
  Kolumny jak w ewidencji urzędu: Lp, nr ewid. szafy (`SOU-84`), lokalizacja szafy (nazwa albo ulica z adresu), ulice
  (ze słupów szafy), liczba opraw, liczba słupów, moc oprawy, charakterystyka opraw, charakterystyka słupów, dzielnica,
  uwagi, termin gwarancji. Liczymy **tylko słupy istniejące** (projektowane pomijamy), słupy bez szafy nie trafiają do
  zestawienia. Różne wartości mocy/typu są podsumowane, np. `100 ×6, 70 ×2`. Charakterystyka słupów, dzielnica, uwagi
  i gwarancja są na razie puste (nie zbieramy tych danych). CSV: separator `;` i UTF-8 z BOM (polski Excel).
  Plik generuje przeglądarka (`frontend/src/lib/export.ts`, `exceljs` ładowany dopiero przy eksporcie).
- **Panel boczny:** zakładki „Sieć” (drzewo SOU › obwód › słupy) i „Ostatnie skany”.
- **Dokumentacja** (menu admina, `/admin/dokumentacja`): opis dla użytkownika (wprowadzenie, model danych z diagramami,
  funkcje, słownik). Treść to pliki `backend/dokumentacja/NN-slug.md` (kolejność z numeru, tytuł z `# `), podawane przez
  `GET /docs` tylko adminowi, więc nie trafiają do publicznej paczki frontendu. Diagramy: bloki ```mermaid
  (biblioteka ładowana dopiero na tej stronie). Linki między stronami: `[Słownik](slownik)`.

## 7. Środowiska i dane

| | Lokalnie | Produkcja |
|---|---|---|
| Frontend | Vite `:5173` | Cloudflare Pages |
| Backend | Nest `:3000` | Render (free, usypia; keepalive w GitHub Actions) |
| Baza | SQLite `backend/local.db` (`DATABASE_URL=file:local.db`) | **Turso**, osobna baza |

- To są **dwie niezależne bazy**. Push wdraża kod i migracje, **nie dane**.
- Migracje (`backend/drizzle/*.sql`) wykonują się automatycznie przy starcie backendu.
- **Dane pokazowe:** `npm run db:seed` (`--reset` czyści sieć). 3 szafy, 13 obwodów, ok. 200 słupów wzdłuż prawdziwych
  ulic Żor (geometria OSM w `backend/src/db/seed-streets.json`). **Sieć jest fikcyjna.** Nazwane punkty i punkty ze skanami
  są zachowywane i podpinane do najbliższego słupa.

### Bazy w Turso (stan na 2026-12-04)

| Baza | Co zawiera | Do czego |
|---|---|---|
| `zory-scan` | 128 szaf, 135 obwodów, 10 539 słupów z importu GESUT (jeszcze bez obwodów, numerów i opraw) | **produkcja** |
| `zory-scan-backup-2026-12-04` | kopia produkcji z tym samym stanem | **backup, nie kasować**; z niej przywracamy usunięte słupy |
| `zory-scan-przed-wdrozeniem` | produkcja sprzed importu: te same szafy i obwody, 297 słupów pokazowych i testowych | powrót do stanu sprzed wdrożenia; do usunięcia, gdy produkcja się sprawdzi. Nie przywracać z niej pojedynczych słupów |

- Kopia (branch) jest niezależna od produkcji i nie obejmuje późniejszych zmian. Nową robimy po większej porcji pracy:
  Turso → `zory-scan` → `⋮` → **Create Branch → From Now**, nazwa `zory-scan-backup-RRRR-MM-DD`, i dopisujemy ją do tabeli.
- Usunięcie zauważone w ciągu 24 h: **Create Branch → From Point-in-Time** (limit darmowego planu).
- Przywracanie słupów z kopii: [README](../README.md#przywracanie-usuniętych-słupów).

## 8. Decyzje

| Data | Decyzja | Powód |
|---|---|---|
| 2026-12-10 | Historia zmian w jednej tabeli `changes` (JSON różnic), rola zamiast osoby | prosto i bez migracji przy nowych polach; kont imiennych jeszcze nie ma, kolumnę uzupełnimy, gdy powstaną |
| 2026-12-10 | Odświeżanie słupów przez zmiany od `serverTime`, usunięcia z wpisów `delete` historii | cała lista ma 5,4 MB; historia i tak zapisuje usunięcia, więc bez osobnej tabeli „nagrobków”; czas serwera, bo zegar telefonu bywa przesunięty |
| 2026-11-24 | Topologia jako drzewo (`parent_id` na słupie) zamiast samych atrybutów tekstowych | z jednego pola wynika numeracja, linie na mapie, droga zasilania i walidacja |
| 2026-11-24 | Słup i oprawa jako osobne encje od początku | tabliczka/QR są na słupie, a faza i moc należą do oprawy; na słupie bywa kilka opraw |
| 2026-11-24 | Numer zapisany w bazie, tylko podpowiadany | zgodność z fizycznymi tabliczkami; przenumerowanie ma być osobną, świadomą akcją |
| 2026-11-24 | Obwody numerowane liczbą, wyświetlane rzymsko (`I`, `II`) | zgodnie z praktyką na schematach (`84/I/…`) |
| 2026-11-24 | Szafy na niebiesko, oprawy na czerwono (wymaganie klienta); inny kształt znacznika SOU | czytelność, nie tylko kolor (daltonizm) |
| 2026-11-30 | Słupy w kolorze obwodu zamiast czerwieni; czerwień tylko dla słupów bez obwodu | od razu widać, do którego obwodu należy słup; nieprzypisane słupy wyróżniają się |
| 2026-11-24 | Kable jako proste odcinki | wystarczające dla MVP; rzeczywisty przebieg kabla to osobna funkcja |
| 2026-12-03 | Grupowanie słupów przez `supercluster`, nie `leaflet.markercluster` | liczy tylko grupy w kadrze; markercluster wymagałby utworzenia wszystkich 10 tys. pinezek w React |
| 2026-12-03 | Latarnie z GESUT jako słupy w `points`, bez osobnej tabeli | celem jest uniknięcie ręcznego wpisywania słupów; osobna tabela dublowałaby model |
| 2026-12-01 | Typ kabla na obwodzie jako domyślny, słup może go nadpisać | typowo cały obwód jednym kablem (jedno pole), a odgałęzienia innym kablem nadal da się opisać |
| 2026-12-01 | Zabezpieczenie jako pole obwodu (`circuits.fuse_a`), edytowalne też z formularza słupa | wkładka fizycznie zabezpiecza cały obwód; pole przy słupie pozwalałoby na sprzeczne wartości w jednym obwodzie |
| 2026-12-01 | Eksport zestawienia: wiersz = szafa, tylko słupy istniejące, generowany w przeglądarce | format z ewidencji urzędu; front ma już całą sieć, więc bez endpointu; `.xlsx` zamiast starego `.xls` |
| 2026-12-01 | Edycja wielu słupów bez fazy, numeru i topologii; oprawa zmieniana na wszystkich oprawach słupa | fazy na odcinku idą na zmianę L1/L2/L3, numery są unikalne, a zmiana obwodu wymaga walidacji drzewa; prosty model „wszystkie oprawy” pokrywa typowy przypadek (te same oprawy w rzędzie) |
| 2026-12-07 | Wysokość zawieszenia oprawy: `null` = suma słupa i wysięgnika liczona w UI, zapisujemy tylko ręczne wyjątki | po poprawce wysokości słupa lub wysięgnika oprawy nie mają nieaktualnych kopii sumy; wyjątki są rzadkie |
| 2026-12-09 | Zdjęcia w Cloudflare R2, upload z przeglądarki przez podpisany link, jedno zdjęcie na słup i szafę (`photo_key`); jeden bucket, folder na rodzaj obiektu | darmowy transfer i 10 GB za darmo; plik nie przechodzi przez backend (512 MB RAM); kolumna zamiast tabeli, bo na razie tylko podmiana zdjęcia; osobny bucket na szafy dałby tylko więcej tokenów i konfiguracji przy tych samych zasadach dostępu |
| 2026-12-10 | PDF kart przez druk z przeglądarki, nie generator PDF w JS; limit 150 | bez nowej zależności i problemów z polskimi fontami; przeglądarka sama dzieli strony; powyżej ~150 kart przygotowanie wydruku robi się wolne |
| 2026-11-30 | Typ oprawy jako słownik (LED / sodowa / inne) + opcjonalny opis tylko dla „inne” | raporty wg typu (np. sodowe do wymiany); istniejące opisy przypisane do typu migracją `0004` |

## 9. Backlog / pomysły

- **Przed drugim importem latarni z GESUT:** zamienić ich `id` z hasha współrzędnych na ID z GESUT, inaczej import może
  zdublować słupy. Kroki: [lamp-extractor/SPEC.md](../lamp-extractor/SPEC.md), sekcja 13.
- Przenumerowanie odcinka lub obwodu z podglądem zmian.
- Import z istniejącej ewidencji (CSV / Excel / GIS).
- Eksport: dzielnica (jest w adresie z OSM; lepiej zapisywać osobno przy geokodowaniu), charakterystyka słupów, gwarancja, uwagi; wybór szaf / zakresu.
- Rzeczywisty przebieg kabla (polilinia z punktami załamania) i odcinki kabli jako osobna encja.
- Analiza awarii: „co zgaśnie”, gdy padnie zabezpieczenie obwodu albo kabel między słupami.
- Ostrzeżenie o niezbalansowanych fazach w obwodzie.
- Spadek napięcia w obwodzie na fazach (z przekroju kabla, długości odcinków i obciążenia za odcinkiem); lista typowych kabli.
- Edycja wielu słupów: „rozłóż fazy L1→L2→L3 kolejno” na zaznaczonym odcinku.
- Imienne konta użytkowników, role, historia zmian (kto, co, kiedy).
- Zgłoszenia awarii ze skanera (zdjęcie, opis) przypięte do słupa.
- Raporty: moc zainstalowana, liczba opraw wg typu, oprawy sodowe do wymiany na LED.

## 10. Historia zmian

- **2026-12-10:** filtr „braki danych” na mapie; historia zmian słupa i szafy (sekcja na karcie, bez PDF); usuwanie
  zdjęcia; odświeżanie słupów przez same zmiany (co minutę zamiast całej listy co 5 min); testy reguł domeny w API.

- **2026-12-10:** formularz słupa i szafy: sekcje zwinięte przy każdym otwarciu, bez zapamiętywania w przeglądarce.
- **2026-12-10:** formularz słupa i szafy: jedno pole w wierszu (też w oprawach i obwodach, każda jako osobny blok), spójnie z kartą.
- **2026-12-10:** karta słupa i szafy: sekcje zwinięte na start, jak w formularzu.
- **2026-12-10:** wydruk / PDF karty słupa i szafy, także wielu zaznaczonych słupów (max 150), czarno-biały, jedna karta na stronę.

- **2026-12-09:** słup i szafa otwierają się jako karta do czytania, formularz po kliknięciu „Edytuj” (PoC).

- **2026-12-09:** zakładka „Dokumentacja” w adminie (opis funkcji i modelu danych dla użytkownika).

- **2026-12-09:** słup i szafa: zdjęcie (całe + miniatura z zaznaczonego fragmentu) na górze panelu, podgląd w oknie, ołówek zmienia zdjęcie, zdjęcie można wybrać już przy tworzeniu; skaner pokazuje miniaturę i zdjęcie na cały ekran; pliki w Cloudflare R2.

- **2026-12-07:** oprawa: typ soczewki (tekst).

- **2026-12-07:** edycja wielu słupów: typ i wysokość słupa oraz wysięgnik (długość, wysokość, typ).
- **2026-12-07:** oprawa: wysokość zawieszenia (domyślnie słup + wysięgnik), własność (Gmina / TNT / obca), barwa (K), strumień świetlny (lm), producent.

- **2026-12-04:** z produkcji usunięte słupy pokazowe i testowe (297); zostały słupy z importu, szafy i obwody.
- **2026-12-04:** import latarni na produkcję (`--prod`) i przywracanie usuniętych słupów z kopii bazy.
- **2026-12-03:** lista słupów odświeża się co 5 minut zamiast co 15 s.
- **2026-12-03:** mapa grupuje słupy w kółka z liczbą (płynna przy 10 tys. słupów).
- **2026-12-03:** import latarni z GESUT jako słupów (10 539 w Żorach), kolumny `source` i `source_id`.
- **2026-12-03:** słup: sekcja „Wysięgnik” (długość, wysokość, typ).
- **2026-12-03:** słup: typ (aluminiowy / stalowy / betonowy / inny) i wysokość.

- **2026-12-01:** typ kabla obwodu; słupy bez własnego typu go dziedziczą.

- **2026-12-01:** panel szafy w układzie panelu słupa (karta, zwijane sekcje, przyklejony pasek akcji).
- **2026-12-01:** panel słupa: karta z najważniejszymi danymi, zwijane sekcje, przyklejony pasek akcji; panel sieci chowany; filtry mapy w lewym pasku.

- **2026-12-01:** wartość zabezpieczenia obwodu (6–32 A lub inna) w panelu szafy, formularzu słupa i skanerze; ostrzeżenie o przeciążeniu fazy.
- **2026-12-01:** eksport zestawienia szaf do Excela (`.xlsx`) i CSV.
- **2026-12-01:** edycja wielu słupów naraz (tryb „Zaznacz wiele”, Ctrl+klik, Shift+klik = odcinek linii, zaznaczenie obwodu z panelu szafy); endpoint `PATCH /points/bulk`.

- **2026-11-30:** pinezki słupów (mapa, drzewo) w kolorze obwodu.
- **2026-11-30:** szafa: moc przyłączeniowa i typ zegara (pola tekstowe).
- **2026-11-30:** domyślnie na mapie tylko szafy (słupy po wybraniu szafy, checkbox „Słupy zawsze widoczne”); wyszukiwarka szaf i słupów na mapie; lista szaf SOU z wyszukiwaniem; szafa: własność i eksploatacja; oprawa: typ LED / sodowa / inne.

- **2026-11-24:** sieć oświetleniowa: szafy SOU, obwody, słupy w drzewie zasilania, oprawy z fazami, numeracja
  eksploatacyjna, linie na mapie, tryb rysowania, drzewo sieci, dane w skanerze, seed danych pokazowych dla Żor.
- **Wcześniej (init):** PoC skanera QR + dashboard z mapą punktów, heatmapa skanów, reverse geocoding.
