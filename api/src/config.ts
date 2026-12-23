export interface AppConfig {
  port: number;
  isProduction: boolean;
  databaseUrl: string;
  jwtSecret: string;
  sessionTtlSeconds: number;
  cookieSecure: boolean;
  corsOrigins: string[];
  /**
   * The Python import worker (importer/app.py) that processes uploaded files.
   * Null when IMPORTER_URL or IMPORTER_SECRET is missing: the API still runs, and uploads are refused.
   */
  importer: { url: string; secret: string } | null;
}

/** A setting's value, treating empty strings as unset (hosts can inject configured-but-empty variables as ""). */
function optional(name: string): string | undefined {
  return process.env[name]?.trim() || undefined;
}

function required(name: string): string {
  const value = optional(name);
  if (!value) throw new Error(`Missing required environment variable ${name}`);
  return value;
}

/** Reads and validates the environment once, at startup, so misconfiguration fails fast. */
export function loadConfig(): AppConfig {
  const isProduction = process.env.NODE_ENV === 'production';
  const jwtSecret = required('JWT_SECRET');
  if (jwtSecret.length < 32) throw new Error('JWT_SECRET must be at least 32 characters');
  const importerSecret = optional('IMPORTER_SECRET');
  if (importerSecret && importerSecret.length < 32) throw new Error('IMPORTER_SECRET must be at least 32 characters');
  const importerUrl = optional('IMPORTER_URL') ?? (isProduction ? undefined : 'http://localhost:5000');

  return {
    port: Number(optional('PORT') ?? 4000),
    isProduction,
    databaseUrl: required('DATABASE_URL'),
    jwtSecret,
    sessionTtlSeconds: Number(optional('SESSION_TTL_SECONDS') ?? 60 * 60 * 24),
    cookieSecure: (optional('COOKIE_SECURE') ?? String(isProduction)) === 'true',
    corsOrigins: (optional('CORS_ORIGINS') ?? 'http://localhost:3000')
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean),
    importer: importerUrl && importerSecret ? { url: importerUrl.replace(/\/$/, ''), secret: importerSecret } : null,
  };
}

/** Names of the settings that are present or missing, for the startup log. Never includes values. */
export function describeConfig(config: AppConfig): string {
  const set = (name: string) => (optional(name) ? `${name}=set` : `${name}=missing`);
  return [
    `env=${config.isProduction ? 'production' : 'development'}`,
    `port=${config.port}`,
    set('DATABASE_URL'),
    set('JWT_SECRET'),
    set('IMPORTER_URL'),
    set('IMPORTER_SECRET'),
    `importer=${config.importer ? config.importer.url : 'disabled'}`,
    `cors=${config.corsOrigins.join(',') || 'none'}`,
  ].join(' ');
}

export const APP_CONFIG = Symbol('APP_CONFIG');
