export interface AppConfig {
  port: number;
  isProduction: boolean;
  databaseUrl: string;
  jwtSecret: string;
  sessionTtlSeconds: number;
  cookieSecure: boolean;
  corsOrigins: string[];
  /** The Python import worker (importer/app.py) that processes uploaded files. */
  importerUrl: string;
  importerSecret: string;
}

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing required environment variable ${name}`);
  return value;
}

/** Reads and validates the environment once, at startup, so misconfiguration fails fast. */
export function loadConfig(): AppConfig {
  const isProduction = process.env.NODE_ENV === 'production';
  const jwtSecret = required('JWT_SECRET');
  if (jwtSecret.length < 32) throw new Error('JWT_SECRET must be at least 32 characters');
  const importerSecret = required('IMPORTER_SECRET');
  if (importerSecret.length < 32) throw new Error('IMPORTER_SECRET must be at least 32 characters');

  return {
    port: Number(process.env.PORT ?? 4000),
    isProduction,
    databaseUrl: required('DATABASE_URL'),
    jwtSecret,
    sessionTtlSeconds: Number(process.env.SESSION_TTL_SECONDS ?? 60 * 60 * 24),
    cookieSecure: (process.env.COOKIE_SECURE ?? String(isProduction)) === 'true',
    corsOrigins: (process.env.CORS_ORIGINS ?? 'http://localhost:3000')
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean),
    importerUrl: (isProduction ? required('IMPORTER_URL') : (process.env.IMPORTER_URL ?? 'http://localhost:5000')).replace(/\/$/, ''),
    importerSecret,
  };
}

export const APP_CONFIG = Symbol('APP_CONFIG');
