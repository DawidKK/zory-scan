import { randomUUID } from 'node:crypto';
import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { R2Service } from './r2.service';

/** Folder w buckecie = rodzaj obiektu; jeden bucket na wszystkie zdjęcia. */
export type PhotoFolder = 'points' | 'cabinets';

/** Przeglądarka zapisuje JPEG max 2048 px (ok. 0,4–1 MB); limit odrzuca oryginał z aparatu wysłany z pominięciem UI. */
const PHOTO_MAX_BYTES = 4 * 1024 * 1024;
const PHOTO_TYPE = 'image/jpeg';
/** Miniatura (wycinek wybrany przez użytkownika) leży obok całego zdjęcia, więc w bazie wystarczy jeden klucz. */
const thumbKey = (key: string) => key.replace(/\.jpg$/, '_thumb.jpg');

/** Zdjęcie obiektu (słupa, szafy) w R2: całe zdjęcie + miniatura. Zapis klucza w bazie robi serwis obiektu. */
@Injectable()
export class PhotosService {
  private readonly logger = new Logger(PhotosService.name);

  constructor(private readonly r2: R2Service) {}

  /** Krok 1: nowy klucz i podpisane linki do wysłania obu plików. */
  async uploadUrls(folder: PhotoFolder, id: string) {
    const key = `${folder}/${id}/${randomUUID()}.jpg`;
    const [uploadUrl, thumbUploadUrl] = await Promise.all([
      this.r2.uploadUrl(key, PHOTO_TYPE),
      this.r2.uploadUrl(thumbKey(key), PHOTO_TYPE),
    ]);
    return { key, uploadUrl, thumbUploadUrl, contentType: PHOTO_TYPE };
  }

  /** Krok 2: klucz musi być z folderu tego obiektu, a oba pliki w R2 to JPEG-i w limicie. Przy błędzie sprząta pliki. */
  async verify(folder: PhotoFolder, id: string, key: string) {
    if (!new RegExp(`^${folder}/${id}/[0-9a-f-]{36}\\.jpg$`).test(key))
      throw new BadRequestException('Nieprawidłowy klucz zdjęcia');
    const files = await Promise.all([this.r2.head(key), this.r2.head(thumbKey(key))]);
    if (files.some((f) => !f)) {
      await this.delete(key);
      throw new BadRequestException('Zdjęcie nie dotarło do magazynu, spróbuj ponownie');
    }
    if (files.some((f) => f!.size > PHOTO_MAX_BYTES || f!.contentType !== PHOTO_TYPE)) {
      await this.delete(key);
      throw new BadRequestException('Zdjęcie musi być plikiem JPEG do 4 MB');
    }
  }

  async urls(key: string | null) {
    if (!key) return { url: null, thumbUrl: null };
    const [url, thumbUrl] = await Promise.all([this.r2.viewUrl(key), this.r2.viewUrl(thumbKey(key))]);
    return { url, thumbUrl };
  }

  /** Plik bez wiersza w bazie tylko zajmuje miejsce, więc błąd R2 logujemy, a zmiana w bazie zostaje. */
  async delete(key: string) {
    for (const k of [key, thumbKey(key)])
      await this.r2.delete(k).catch((err) => this.logger.warn(`Nie usunięto ${k} z R2: ${err.message}`));
  }
}
