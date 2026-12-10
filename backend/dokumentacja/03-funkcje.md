# Funkcje

## Mapa

- **Dodawanie:** przełącznik „Słup / SOU” na górze decyduje, co tworzy kliknięcie w mapę.
- **Zaznaczenie słupa** podświetla drogę zasilania od szafy i słupy zasilane dalej.
- **Widoczność:** domyślnie widać tylko szafy. Kliknięcie szafy lub jej słupa pokazuje słupy tej szafy.
  „Słupy zawsze widoczne” pokazuje całą sieć.
- **Grupowanie:** przy ponad 500 widocznych słupach dalekie przybliżenie łączy je w kółka z liczbą.
- **Filtry:** zakres (cała sieć / szafa / nieprzypisane), linie kabli, numery słupów, heatmapa skanów.
- **Braki danych:** zaznacz Zasilanie, Oprawy, Słup lub Zdjęcie, a mapa pokaże tylko słupy, którym tego brakuje
  (np. oprawa bez mocy, słup bez wysokości). Liczba obok mówi, ile takich słupów jest w wybranym zakresie.
  Dobre do uzupełniania danych: zaznacz brakujące słupy i popraw je razem w edycji wielu słupów.
- **Wyszukiwarka** w górnej belce: wyniki zostają w kolorze, reszta się wyszarza. Esc czyści pole.

## Rysowanie obwodu

Ołówek przy obwodzie (w panelu szafy albo w zakładce „Sieć”) włącza rysowanie:

- każde kliknięcie mapy dodaje **kolejny słup** z podpowiedzianym numerem i fazą;
- kliknięcie istniejącego słupa obwodu zaczyna od niego **odgałęzienie**;
- „Od szafy” zaczyna nową linię prosto z szafy;
- Esc kończy.

## Karta słupa i szafy

Kliknięcie słupa albo szafy otwiera **kartę**: wszystkie dane do przeczytania, pogrupowane jak w formularzu, a puste pola
oznaczone „—”. Sekcje są na start **zwinięte**, w nagłówku widać ich skrót; kliknięcie nagłówka rozwija sekcję. Przycisk **Edytuj** na dole przełącza na formularz, a **Anuluj** wraca do karty bez zapisywania zmian.
Przeciągnięcie pinezki na mapie od razu otwiera formularz, żeby zapisać nowe położenie. Nowy słup i nowa szafa
otwierają się od razu w formularzu.

Z karty można też: zmienić zdjęcie (ołówek przy miniaturze), przejść do słupa poprzedzającego, zasilanego dalej
albo najbliższego, a w karcie szafy rysować obwód i zaznaczyć jego słupy.

### Historia zmian

Na końcu karty jest sekcja **Historia zmian**: kto (na razie rola, np. „admin”) i kiedy zmienił słup lub szafę oraz
co dokładnie: „pole: było → jest”, także oprawy, obwody i zdjęcie. Historia działa od 10.12.2026 i nie trafia do PDF.

### Wydruk i PDF

Przycisk **PDF** na karcie słupa lub szafy otwiera okno drukowania. Wydrukuj kartę albo wybierz „Zapisz jako PDF”.
Wydruk jest czarno-biały, bez zdjęcia, jedna karta na stronę A4, z tymi samymi sekcjami co karta.
Kilka słupów naraz: zaznacz je (patrz „Edycja wielu słupów”) i kliknij **PDF (N)** w panelu, najwyżej **150 słupów**.

## Panel słupa (edycja)

- Na górze **zdjęcie** (miniatura, kliknięcie powiększa) i **karta słupa**: oznaczenie, stan, adres, oprawy, fazy,
  zabezpieczenie z ostrzeżeniem, skany.
- Niżej zwijane sekcje: Zasilanie, Oprawy, Wysięgnik, Słup, Lokalizacja, Szczegóły. Po otwarciu słupa wszystkie są zwinięte (nowy słup: Zasilanie i Oprawy rozwinięte).
- **„Wskaż”** przy słupie poprzedzającym: kliknij słup na mapie, a formularz ustawi też szafę i obwód.
- Pasek „Zapisz” na dole pokazuje „niezapisane”, gdy coś zmieniono.

## Panel szafy (edycja)

Ten sam układ: zdjęcie, karta (obwody z ostrzeżeniem o przeciążeniu, liczba słupów i opraw, moc), sekcje Szafa, Obwody,
Lokalizacja, Szczegóły. W wierszu obwodu: zabezpieczenie, typ kabla, ołówek do rysowania i „zaznacz słupy”.

## Edycja wielu słupów

„Zaznacz wiele” (albo Ctrl/Cmd + klik) włącza zaznaczanie:

- klik dodaje lub odznacza słup, **Shift + klik zaznacza cały odcinek linii**;
- w panelu szafy „zaznacz słupy” przy obwodzie zaznacza cały obwód.

Razem można zmienić m.in. typ i moc opraw, własność, producenta, barwę, strumień, typ soczewki, stan, typ i wysokość
słupa, kabel i wysięgnik. Pole z różnymi wartościami pokazuje „— różne —”, a zapisują się **tylko zmienione pola**.
Fazy, numery i połączenia zmienia się tylko na pojedynczym słupie.
Przycisk **PDF (N)** drukuje karty zaznaczonych słupów (najwyżej 150).

## Zdjęcia

- Słup i szafa mają po jednym zdjęciu. Przyjmowane formaty: JPG, PNG, WebP, HEIC (iPhone), do 25 MB.
- Po wyborze pliku zaznaczasz fragment na **miniaturę**. **Całe zdjęcie** też się zapisuje i otwiera się po kliknięciu.
- Zdjęcie można wybrać już przy tworzeniu słupa lub szafy, a wyśle się po zapisaniu.
- Zdjęcie zmienia się ołówkiem obok miniatury, a usuwa koszem (drugi klik „Usuń zdjęcie” potwierdza).
- Każdy słup i szafa mają najwyżej jedno zdjęcie.

## Kody QR i skaner

- Zakładka **QR Code** generuje kody słupów. Kod zawiera link do skanera, więc działa też zwykłym aparatem w telefonie.
- Skaner po zeskanowaniu pokazuje: oznaczenie, szafę, obwód z zabezpieczeniem, numer, nr inwentarzowy, oprawy, adres,
  treść i zdjęcie (miniatura, kliknięcie otwiera je na cały ekran).
- Każdy skan zapisuje się z czasem, urządzeniem i (jeśli telefon pozwoli) lokalizacją. Lista „Ostatnie skany”
  odświeża się co 10 s.

## Listy i eksport

- **Słupy** i **Szafy SOU** w menu: listy z wyszukiwaniem, kliknięcie otwiera ten sam formularz co na mapie.
- **Eksport zestawienia szaf** (Excel / CSV) w układzie ewidencji urzędu: wiersz = szafa, liczba słupów i opraw,
  moc i charakterystyka opraw. Liczone są tylko słupy istniejące.

## Import latarni z GESUT

Latarnie z ewidencji geodezyjnej miasta trafiają do systemu jako słupy (bez obwodu i numeru, do uzupełnienia).
Ponowny import dodaje tylko nowe, niczego nie kasuje, a słup dodany ręcznie do 20 m od latarni łączy się z nią.
