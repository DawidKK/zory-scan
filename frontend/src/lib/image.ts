/** Formaty z aparatu i z komputera. HEIC/HEIF to zdjęcia z iPhone'a. */
const TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
const EXTENSIONS = /\.(jpe?g|png|webp|heic|heif)$/i;
/** Oryginał z telefonu to zwykle 2–12 MB; większe pliki to raczej skany albo zdjęcia RAW. */
export const PHOTO_MAX_INPUT_MB = 25;

/**
 * Atrybut `accept` pola pliku. HEIC celowo poza listą: iPhone sam zamienia wtedy zdjęcie na JPEG,
 * a Chrome i Firefox nie potrafią odczytać HEIC.
 */
export const PHOTO_ACCEPT = 'image/jpeg,image/png,image/webp';

/** Całe zdjęcie: dłuższy bok 2048 px wystarcza na podgląd na pełnym ekranie (ok. 0,4–1 MB). */
const FULL_MAX_SIDE = 2048;
/** Miniatura w panelu ma ok. 72 px wysokości; 480 px zostawia zapas na ekrany retina i większy podgląd. */
const THUMB_MAX_SIDE = 480;
const QUALITY = 0.82;

/** Sprawdza format i rozmiar pliku, potem go dekoduje (błąd = przeglądarka nie odczyta tego formatu). */
export async function loadPhoto(file: File): Promise<ImageBitmap> {
  // HEIC z dysku często ma pusty typ MIME, dlatego sprawdzamy też rozszerzenie.
  if (!TYPES.includes(file.type) && !EXTENSIONS.test(file.name))
    throw new Error('Nieobsługiwany format. Dozwolone: JPG, PNG, WebP, HEIC');
  if (file.size > PHOTO_MAX_INPUT_MB * 1024 * 1024)
    throw new Error(`Zdjęcie jest za duże (max ${PHOTO_MAX_INPUT_MB} MB)`);
  try {
    return await createImageBitmap(file);
  } catch {
    throw new Error(
      /\.hei[cf]$/i.test(file.name) || file.type.startsWith('image/hei')
        ? 'Ta przeglądarka nie odczyta HEIC. Wybierz zdjęcie z telefonu albo zapisz je jako JPG'
        : 'Nie da się odczytać tego pliku jako zdjęcia',
    );
  }
}

export interface CropArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Wycinek w procentach (z okna kadrowania) → piksele zdjęcia. */
export const percentToArea = (b: ImageBitmap, c: { x: number; y: number; width: number; height: number }): CropArea => ({
  x: (c.x / 100) * b.width,
  y: (c.y / 100) * b.height,
  width: (c.width / 100) * b.width,
  height: (c.height / 100) * b.height,
});

/**
 * Wycina fragment (w pikselach oryginału; domyślnie całe zdjęcie) i zapisuje go jako JPEG z dłuższym bokiem max `maxSide`.
 * Canvas nie przenosi metadanych EXIF, więc znika też lokalizacja GPS z telefonu.
 * JPEG, bo Safari nie zapisuje WebP z canvasa.
 */
export async function cropToJpeg(
  bitmap: ImageBitmap,
  maxSide: number,
  area: CropArea = { x: 0, y: 0, width: bitmap.width, height: bitmap.height },
): Promise<Blob> {
  const scale = Math.min(1, maxSide / Math.max(area.width, area.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(area.width * scale));
  canvas.height = Math.max(1, Math.round(area.height * scale));
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff'; // przezroczystość z PNG w JPEG-u byłaby czarna
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, area.x, area.y, area.width, area.height, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', QUALITY));
  if (!blob) throw new Error('Nie udało się przygotować zdjęcia');
  return blob;
}

/** Zdjęcie gotowe do wysłania: całe (max 2048 px) i miniatura z zaznaczonego fragmentu (max 480 px). */
export interface PreparedPhoto {
  full: Blob;
  thumb: Blob;
}

/** Robi oba pliki i zwalnia bitmapę (zajmuje w pamięci kilkadziesiąt MB przy zdjęciu z telefonu). */
export async function preparePhoto(bitmap: ImageBitmap, crop: CropArea): Promise<PreparedPhoto> {
  try {
    const [full, thumb] = await Promise.all([
      cropToJpeg(bitmap, FULL_MAX_SIDE),
      cropToJpeg(bitmap, THUMB_MAX_SIDE, percentToArea(bitmap, crop)),
    ]);
    return { full, thumb };
  } finally {
    bitmap.close();
  }
}
