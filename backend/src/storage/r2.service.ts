import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { AwsClient } from 'aws4fetch';
import { config } from '../config';

const { endpoint, accessKeyId, secretAccessKey, bucket } = config.r2;

/** Pliki w Cloudflare R2 (API S3). Przeglądarka wysyła i pobiera je przez podpisane linki, nie przez backend. */
@Injectable()
export class R2Service {
  private readonly client =
    endpoint && accessKeyId && secretAccessKey && bucket
      ? new AwsClient({ accessKeyId, secretAccessKey, service: 's3', region: 'auto' })
      : null;

  private get aws() {
    if (!this.client) throw new ServiceUnavailableException('Zdjęcia nie są skonfigurowane (brak zmiennych R2_*)');
    return this.client;
  }

  private url(key: string, expiresSec?: number) {
    const url = new URL(`${endpoint}/${bucket}/${key.split('/').map(encodeURIComponent).join('/')}`);
    if (expiresSec) url.searchParams.set('X-Amz-Expires', String(expiresSec));
    return url;
  }

  /** Link do wysłania pliku (PUT), ważny 10 min. Content-Type jest podpisany, więc przeglądarka musi wysłać ten sam. */
  async uploadUrl(key: string, contentType: string) {
    const req = await this.aws.sign(this.url(key, 600), {
      method: 'PUT',
      headers: { 'content-type': contentType },
      aws: { signQuery: true, allHeaders: true },
    });
    return req.url;
  }

  /**
   * Link do podglądu (GET). Podpis liczony od północy UTC i ważny 2 doby: przez cały dzień link jest ten sam,
   * więc przeglądarka trzyma zdjęcie w cache.
   */
  async viewUrl(key: string) {
    const datetime = new Date().toISOString().slice(0, 10).replace(/-/g, '') + 'T000000Z';
    const req = await this.aws.sign(this.url(key, 2 * 86_400), { method: 'GET', aws: { signQuery: true, datetime } });
    return req.url;
  }

  /** Rozmiar i typ pliku albo null, gdy go nie ma. */
  async head(key: string) {
    const res = await this.aws.fetch(this.url(key), { method: 'HEAD' });
    if (res.status === 404) return null;
    if (!res.ok) throw new ServiceUnavailableException(`R2 odpowiedziało ${res.status}`);
    return { size: Number(res.headers.get('content-length')), contentType: res.headers.get('content-type') ?? '' };
  }

  async delete(key: string) {
    const res = await this.aws.fetch(this.url(key), { method: 'DELETE' });
    if (!res.ok && res.status !== 404) throw new ServiceUnavailableException(`R2 odpowiedziało ${res.status}`);
  }
}
