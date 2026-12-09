import 'dotenv/config';

const isProd = process.env.NODE_ENV === 'production';

function env(name: string, devDefault: string): string {
  const value = process.env[name];
  if (value) return value;
  if (isProd) throw new Error(`Missing required env variable: ${name}`);
  return devDefault;
}

export const config = {
  port: Number(process.env.PORT ?? 3000),
  databaseUrl: env('DATABASE_URL', 'file:local.db'),
  databaseAuthToken: process.env.DATABASE_AUTH_TOKEN || undefined,
  jwtSecret: env('JWT_SECRET', 'dev-secret'),
  accounts: {
    scanner: {
      login: env('SCANNER_LOGIN', 'scanner'),
      password: env('SCANNER_PASSWORD', 'scanner'),
    },
    admin: {
      login: env('ADMIN_LOGIN', 'admin'),
      password: env('ADMIN_PASSWORD', 'admin'),
    },
  },
  /** Zdjęcia w Cloudflare R2. Bez tych zmiennych zdjęcia są wyłączone (API zwraca 503), reszta działa. */
  r2: {
    endpoint: process.env.R2_ENDPOINT?.replace(/\/$/, '') ?? '',
    accessKeyId: process.env.R2_ACCESS_KEY_ID ?? '',
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY ?? '',
    bucket: process.env.R2_BUCKET ?? '',
  },
  corsOrigins: (process.env.CORS_ORIGIN ?? 'http://localhost:5173')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
};
