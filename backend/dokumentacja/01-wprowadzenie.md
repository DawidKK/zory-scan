# Wprowadzenie

**Zory Scan** to ewidencja oświetlenia ulicznego na mapie. Pokazuje, gdzie stoją szafy, słupy i oprawy,
a przede wszystkim **jak są połączone w sieci**: z której szafy i którego obwodu zasilany jest każdy słup.

Aplikacja ma dwie części:

| Część | Dla kogo | Adres |
|---|---|---|
| **Panel administratora** | urzędnik: zarządza siecią, kodami QR, ogląda skany | `/admin` |
| **Skaner** | pracownik w terenie: skanuje kod QR na słupie i widzi jego dane | `/scan` |

Konto administratora działa też w skanerze.

## Najważniejsze zasady

- **Szafa → obwód → słup → oprawa.** Słup należy do obwodu, a szafa wynika z obwodu. Szczegóły: [Model danych](model-danych).
- **Numer słupa zgadza się z tabliczką** (np. `84/I/8/2/1`). System go podpowiada, ale **nigdy nie przenumerowuje** słupów sam.
- **Reguły pilnuje serwer**, nie tylko formularz: nie da się zapisać słupa z cyklem w linii, z poprzednikiem z innego obwodu
  ani z numerem zajętym w obwodzie.
- **Nic nie znika przypadkiem.** Usunięcie obwodu lub szafy nie kasuje słupów, tylko robi z nich słupy nieprzypisane.

## Kolory na mapie

| Element | Kolor |
|---|---|
| Szafa SOU | niebieski (tylko szafy) |
| Słup | kolor swojego obwodu, taki sam jak linia kabla |
| Słup bez obwodu | czerwony |
| Słup projektowany | biała pinezka, przerywana linia |
| Świeżo zeskanowany słup | pulsuje na turkusowo |

Dalej: [Funkcje](funkcje) · [Słownik](slownik)
