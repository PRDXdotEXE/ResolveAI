export const LOCAL_API_URL = 'http://localhost:4000';
export const PRODUCTION_API_URL = 'https://resolveai-api-oej8.onrender.com';
export const AUTH_TOKEN_KEY = 'resolveai.token';

export function getApiBaseUrl(): string {
  const fromEnv = process.env.NEXT_PUBLIC_API_URL?.trim();
  if (fromEnv && fromEnv.length > 0) {
    return fromEnv.replace(/\/$/, '');
  }

  return process.env.NODE_ENV === 'production' ? PRODUCTION_API_URL : LOCAL_API_URL;
}
