export const DEFAULT_API_URL = 'http://localhost:4000';
export const AUTH_TOKEN_KEY = 'resolveai.token';

export function getApiBaseUrl(): string {
  const fromEnv = process.env.NEXT_PUBLIC_API_URL?.trim();
  return fromEnv && fromEnv.length > 0 ? fromEnv.replace(/\/$/, '') : DEFAULT_API_URL;
}
