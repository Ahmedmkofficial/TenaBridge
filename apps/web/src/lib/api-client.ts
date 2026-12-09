type ApiEnvelope<T> = { data: T } | { error: { code: string; messageKey: string; details?: unknown; requestId?: string } };

let accessToken: string | null =
  typeof window !== 'undefined' ? window.localStorage.getItem('accessToken') ?? null : null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
  if (typeof window === 'undefined') return;
  if (token) window.localStorage.setItem('accessToken', token);
  else window.localStorage.removeItem('accessToken');
}

export function getAccessToken(): string | null {
  return accessToken;
}

async function refreshSession(): Promise<boolean> {
  const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000'}/api/v1/auth/refresh`, {
    method: 'POST',
    credentials: 'include',
  });
  if (!response.ok) return false;
  const payload = (await response.json()) as { data: { accessToken: string } };
  setAccessToken(payload.data.accessToken);
  return true;
}

export async function apiRequest<T>(path: string, init: RequestInit = {}, retry = true): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Content-Type', 'application/json');
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);

  const response = await fetch(
    `${process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000'}${path}`,
    { ...init, headers, credentials: 'include' },
  );

  if (response.status === 401 && retry) {
    if (await refreshSession()) {
      return apiRequest<T>(path, init, false);
    }
  }

  const payload = (await response.json()) as ApiEnvelope<T>;
  if (!response.ok) {
    if ('error' in payload) throw new Error(payload.error.messageKey);
    throw new Error('errors.requestFailed');
  }
  if (!('data' in payload)) throw new Error('errors.invalidResponse');
  return payload.data;
}

export async function login(identifier: string, password: string) {
  if (process.env.NEXT_PUBLIC_MOCK_MODE === 'true') {
    const user = {
      id: '00000000-0000-4000-8000-000000000001',
      firstName: 'Demo',
      lastName: 'Patient',
      role: identifier.includes('pharmacist') ? 'PHARMACIST' : 'PATIENT',
      status: 'ACTIVE',
      preferredLocale: 'am',
      phone: null,
      email: identifier,
      createdAt: new Date().toISOString(),
    };
    setAccessToken('mock-access-token');
    return { accessToken: 'mock-access-token', expiresInSeconds: 900, user };
  }
  const data = await apiRequest<{ accessToken: string; expiresInSeconds: number; user: unknown }>(
    '/api/v1/auth/login',
    { method: 'POST', body: JSON.stringify({ identifier, password }) },
  );
  setAccessToken(data.accessToken);
  return data;
}

export async function register(input: {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
}) {
  if (process.env.NEXT_PUBLIC_MOCK_MODE === 'true') {
    return login(input.email, input.password);
  }
  const data = await apiRequest<{ accessToken: string; expiresInSeconds: number; user: unknown }>(
    '/api/v1/auth/register',
    { method: 'POST', body: JSON.stringify(input) },
  );
  setAccessToken(data.accessToken);
  return data;
}
