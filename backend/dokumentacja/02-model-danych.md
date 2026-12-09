# Model danych

Sieć oświetleniowa to drzewo: **szafa** zasila kilka **obwodów**, obwód zasila **słupy** połączone kablem jeden za drugim,
a na słupie wiszą **oprawy**. Diagramy poniżej pokazują formularze dokładnie tak, jak są zbudowane w panelu:
sekcje w tej samej kolejności, nazwy pól jak w formularzu i wszystkie opcje list wyboru.

**Legenda pól**

| Znak | Rodzaj pola |
|---|---|
| ▾ | lista wyboru (opcje rozdzielone `\|`) |
| ◉ | przyciski wyboru, jedna opcja |
| 123 | liczba |
| Aa | tekst |
| ¶ | dłuższy tekst |
| 👁 | tylko podgląd, liczone automatycznie |
| *kursywa* | kiedy pole się pojawia albo co oznacza puste |

## Jak formularze są ze sobą powiązane

```mermaid
flowchart LR
  subgraph FS["Formularz szafy"]
    direction TB
    sNum["Numer szafy 123<br/>np. 84 → SOU-84"]
    sObw["Obwody (wiersze)<br/>Obw. 123 · opis Aa<br/>zabezpieczenie ▾ · kabel obwodu Aa"]
    sNum --> sObw
  end
  subgraph FP["Formularz słupa"]
    direction TB
    pSou["Szafa SOU ▾"]
    pObw["Obwód ▾"]
    pFuse["Wartość zabezpieczenia ▾"]
    pPar["Zasilany z ▾"]
    pNum["Numer słupa w obwodzie Aa"]
    pCab["Typ kabla Aa"]
    pFx["Oprawy (wiersze)<br/>faza ▾ · moc · typ ◉ …"]
    pSou --> pObw --> pFuse
    pObw --> pPar --> pNum
    pObw --> pCab
  end
  sNum -- "lista szaf" --> pSou
  sObw -- "obwody wybranej szafy" --> pObw
  sObw <-- "to samo zabezpieczenie,<br/>zmiana w jednym miejscu zmienia oba" --> pFuse
  sObw -. "kabel obwodu,<br/>gdy pole słupa jest puste" .-> pCab
  pPar -- "inny słup<br/>tego samego obwodu" --> FP
  pNum -. "84/I/ + numer<br/>= tabliczka 84/I/8/2/1" .-> sNum
```

Słup nie ma osobnego pola szafy w bazie: **szafa wynika z obwodu**. Lista „Szafa SOU” w formularzu słupa służy tylko
do zawężenia listy obwodów.

## Formularz szafy

```mermaid
flowchart TB
  subgraph TOP["Góra panelu"]
    direction LR
    sPhoto["🖼 Zdjęcie szafy<br/>miniatura (zaznaczony fragment)<br/>+ całe zdjęcie po kliknięciu"]
    sCard["👁 Karta szafy<br/>adres · Obwody (przeciążenie)<br/>Słupy i oprawy · Moc opraw"]
  end
  subgraph SZ["1. Szafa"]
    direction TB
    s1["Numer szafy 123<br/><i>unikalny, np. 84</i>"]
    s2["Opis / lokalizacja Aa<br/><i>np. ul. Wodzisławska</i>"]
    s3["Własność ◉<br/>Gmina Miejska Żory | Obca"]
    s4["Eksploatacja ◉<br/>Własna | Obca"]
    s5["Moc przyłączeniowa Aa<br/><i>np. 15 kW</i>"]
    s6["Typ zegara Aa<br/><i>np. astronomiczny</i>"]
    s1 --- s2
    s3 --- s4
    s5 --- s6
  end
  subgraph OB["2. Obwody (lista, przycisk + Dodaj obwód)"]
    direction TB
    o1["Obw. 123<br/><i>1–99, unikalny w szafie, wyświetlany I, II…</i>"]
    o2["Opis Aa<br/><i>np. kier. Chopina</i>"]
    o3["Zabezpieczenie ▾<br/>— | 6 | 10 | 16 | 20 | 25 | 32 A | inna… → 123 A (1–630)"]
    o4["Kabel obwodu Aa<br/><i>np. YAKXS 4x35; słupy bez własnego kabla dziedziczą ten</i>"]
    o5["👁 Statystyki obwodu<br/>słupy · oprawy · moc · m kabla<br/>obciążenie L1 / L2 / L3 · przeciążenie"]
    o6["Akcje: ✏ rysuj obwód na mapie · zaznacz słupy · ✕ usuń obwód"]
    o1 --- o2 --- o3
    o4 --- o5 --- o6
  end
  subgraph LOK["3. Lokalizacja"]
    direction LR
    l1["👁 Adres<br/><i>z mapy (OpenStreetMap)</i>"]
    l2["Szerokość 123"]
    l3["Długość 123"]
  end
  subgraph SZC["4. Szczegóły"]
    direction LR
    d1["Notatki ¶<br/><i>np. typ szafy, sterownik</i>"]
    d2["👁 Utworzono · ID"]
  end
  TOP --> SZ --> OB --> LOK --> SZC
```

## Formularz słupa

```mermaid
flowchart TB
  subgraph TOP["Góra panelu"]
    direction LR
    pPhoto["🖼 Zdjęcie słupa<br/>miniatura (zaznaczony fragment)<br/>+ całe zdjęcie po kliknięciu"]
    pCard["👁 Karta słupa<br/>adres · Oprawy · Fazy<br/>Zabezpieczenie (przeciążenie) · skany"]
  end
  subgraph ZAS["1. Zasilanie"]
    direction TB
    z1["Szafa SOU ▾<br/>— brak — | SOU-84 · opis | …"]
    z2["Obwód ▾<br/>— | Obw. I · opis | …<br/><i>tylko obwody wybranej szafy</i>"]
    z3["Wartość zabezpieczenia ▾<br/>— | 6 | 10 | 16 | 20 | 25 | 32 A | inna… → 123 A<br/><i>wspólna dla całego obwodu</i>"]
    z4["Zasilany z ▾ + przycisk Wskaż<br/>Bezpośrednio z szafy SOU-84 | słupy tego obwodu"]
    z5["Numer słupa w obwodzie Aa<br/>84/I/ + np. 8/2/1<br/><i>podpowiedzi: dalej w linii · odgałęzienie</i>"]
    z6["Kabel — długość (m) 123<br/><i>puste = ≈ odległość z mapy</i>"]
    z7["Typ kabla Aa<br/><i>puste = kabel obwodu</i>"]
    z8["👁 Droga zasilania<br/>SOU-84 › Obw. I › 1 › 8 › 8/2"]
    z1 --> z2 --> z3
    z2 -- "po wyborze obwodu" --> z4
    z4 --> z5 --> z8
    z2 -- "po wyborze obwodu" --> z6
    z6 --- z7
  end
  subgraph OPR["2. Oprawy (lista, przycisk + Dodaj oprawę)"]
    direction TB
    f1["Indeks Aa<br/><i>a, b… przy kilku oprawach</i>"]
    f2["Faza ▾<br/>— | L1 | L2 | L3<br/><i>podpowiedź: następna po słupie poprzedzającym</i>"]
    f3["Moc W 123"]
    f4["Typ ◉<br/>LED | Sodowa | Inne"]
    f5["Jaki typ? Aa<br/><i>tylko przy Inne</i>"]
    f6["Wys. zawieszenia (m) 123<br/><i>puste = wysokość słupa + wysięgnika</i>"]
    f7["Własność ▾<br/>— | Gmina | TNT | Obca"]
    f8["Barwa (K) 123"]
    f9["Strumień (lm) 123"]
    f10["Producent Aa<br/><i>podpowiada już wpisanych</i>"]
    f11["Typ soczewki Aa"]
    f1 --- f2 --- f3 --- f4
    f4 -- "Inne" --> f5
    f6 --- f7 --- f8
    f9 --- f10 --- f11
  end
  subgraph WYS["3. Wysięgnik"]
    direction LR
    w1["Długość (m) 123"]
    w2["Wysokość (m) 123"]
    w3["Typ Aa<br/><i>np. jednoramienny</i>"]
  end
  subgraph SL["4. Słup"]
    direction TB
    c1["Stan ▾<br/>Istniejący | Projektowany"]
    c2["Nr inwentarzowy Aa<br/><i>np. OU-14582</i>"]
    c3["Typ słupa ▾<br/>— | Aluminiowy | Stalowy | Betonowy | Inny"]
    c4["Wysokość (m) 123"]
    c5["Jaki typ słupa? Aa<br/><i>tylko przy Inny</i>"]
    c6["Opis / lokalizacja Aa<br/><i>np. ul. Wodzisławska, przy przejściu</i>"]
    c1 --- c2
    c3 --- c4
    c3 -- "Inny" --> c5
    c4 --- c6
  end
  subgraph LOK["5. Lokalizacja"]
    direction LR
    l1["👁 Adres<br/><i>z mapy (OpenStreetMap)</i>"]
    l2["👁 Najbliższy słup<br/><i>z odległością</i>"]
    l3["Szerokość 123"]
    l4["Długość 123"]
  end
  subgraph SZC["6. Szczegóły"]
    direction LR
    d1["Treść wyświetlana po skanie ¶"]
    d2["👁 Utworzono · Ostatni skan · ID"]
  end
  TOP --> ZAS --> OPR --> WYS --> SL --> LOK --> SZC
```

Na dole formularza: **Zapisz** (przy nowym słupie „Dodaj słup”), **kod QR** słupa i **usuwanie**.

## Numeracja słupów

Pełne oznaczenie: **`<szafa>/<obwód>/<numer słupa>`**, np. **`84/I/8/2/1`**:
szafa SOU-84, obwód I, słup `8/2/1`.

- Numer rośnie od szafy wzdłuż kabla: `1`, `2`, `3`…
- **Odgałęzienie** od słupa `8` dostaje `8/1`, `8/2`…, a odgałęzienie od `8/2` dostaje `8/2/1`.
- Numer jest **unikalny w obwodzie**.
- Dostawienie słupa w środku linii **nie zmienia** numerów pozostałych, bo muszą zgadzać się z tabliczkami.

```mermaid
flowchart LR
  S[SOU-84 · obwód I] --> P1[1] --> P2[2] --> P8[8] --> P9[9]
  P8 --> P81[8/1]
  P8 --> P82[8/2] --> P821[8/2/1]
```

## Fazy

Oprawy podłącza się na zmianę, żeby równo obciążyć sieć: **L1, L2, L3, L1…** Formularz podpowiada fazę jako następną
po ostatniej oprawie słupa poprzedzającego. Panel szafy pokazuje bilans mocy na fazach i ostrzega, gdy prąd
najbardziej obciążonej fazy przekracza zabezpieczenie obwodu (orientacyjnie: moc / 230 V).

## Co się dzieje przy zmianach

| Akcja | Skutek |
|---|---|
| Usunięcie słupa | słupy, które zasilał, podpinają się pod jego poprzednika (linia się nie zrywa) |
| Zmiana obwodu słupa | słupy, które zasilał, zostają w starym obwodzie, podpięte pod jego dawnego poprzednika |
| Usunięcie obwodu lub szafy | słupy stają się nieprzypisane, nic nie jest kasowane |
| Przesunięcie słupa lub szafy | adres pobiera się ponownie |
