const required = (name: string): string => {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
};

export const env = {
  get databaseUrl() {
    return required('DATABASE_URL');
  },
  /** Set to 'require' when the database enforces TLS (Neon, Supabase, Vercel Postgres). */
  get databaseSsl() {
    const v = process.env.DATABASE_SSL?.toLowerCase();
    if (v === 'require' || v === 'true') return true;
    if (v === 'disable' || v === 'false') return false;
    return process.env.NODE_ENV === 'production';
  },
  get appUrl() {
    return process.env.APP_URL?.replace(/\/$/, '') ?? '';
  },
  get restaurantSlug() {
    return process.env.RESTAURANT_SLUG ?? 'osteria-lumina';
  },
  get isProd() {
    return process.env.NODE_ENV === 'production';
  },
};

/** Absolute URL for QR codes and links; falls back to the request origin. */
export function absoluteUrl(path: string, origin?: string): string {
  const base = env.appUrl || origin || 'http://localhost:3000';
  return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}
