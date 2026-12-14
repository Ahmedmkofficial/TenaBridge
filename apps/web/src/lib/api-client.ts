import { ApiClientError } from '@/lib/error-messages';
import { MOCK_INVENTORY, MOCK_OFFERS, filterMockOffers } from '@/lib/mock-data';
import type {
  AuthSession,
  CreateReservationInput,
  MedicineSortOption,
  OfferDetail,
  OfferSummary,
  PaginatedResponse,
  PatientReservation,
  PharmacyInventoryItem,
  ReservationResult,
  ReservationStatus,
  StockMutationResult,
  UserSummary,
} from '@/lib/types';

type ApiEnvelope<T> =
  | { data: T }
  | { data: T[]; meta: PaginatedResponse<T>['meta'] }
  | {
      error: {
        code: string;
        messageKey: string;
        details?: Record<string, unknown>;
        requestId?: string;
      };
    };

interface RefreshTracker {
  publicPromise: Promise<AuthSession | null>;
  settledPromise: Promise<AuthSession | null>;
}

interface AuthActionTracker {
  epoch: number;
  publicPromise: Promise<AuthSession>;
  settledPromise: Promise<AuthSession | null>;
}

interface LogoutTracker {
  epoch: number;
  promise: Promise<void>;
}

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

export function isMockModeEnabled(): boolean {
  return process.env.NODE_ENV !== 'production' && process.env.NEXT_PUBLIC_MOCK_MODE === 'true';
}

// Keep the short-lived JWT access token strictly in memory (never localStorage).
let accessToken: string | null = null;
let currentUser: UserSummary | null = null;
let sessionEpoch = 0;
let isLoggingOut = false;
let pendingRefreshIdempotencyKey: string | null = null;

let activeRefresh: RefreshTracker | null = null;
let activeAuthAction: AuthActionTracker | null = null;
let activeLogout: LogoutTracker | null = null;

const sessionListeners = new Set<(session: AuthSession | null) => void>();

export function subscribeSession(listener: (session: AuthSession | null) => void): () => void {
  sessionListeners.add(listener);
  return () => {
    sessionListeners.delete(listener);
  };
}

function notifySession(session: AuthSession | null): void {
  for (const listener of sessionListeners) {
    listener(session);
  }
}

function applyClientSession(session: AuthSession | null): void {
  accessToken = session?.accessToken ?? null;
  currentUser = session?.user ?? null;
  notifySession(session);
}

export function setClientSession(session: AuthSession | null): void {
  sessionEpoch += 1;
  pendingRefreshIdempotencyKey = null;
  applyClientSession(session);
}

export function getAccessToken(): string | null {
  return accessToken;
}

export function getCurrentUser(): UserSummary | null {
  return currentUser;
}

export function getSessionEpoch(): number {
  return sessionEpoch;
}

export function setAccessToken(token: string | null): void {
  accessToken = token;
  if (!token) {
    sessionEpoch += 1;
    pendingRefreshIdempotencyKey = null;
    currentUser = null;
    notifySession(null);
  }
}

function generateRefreshIdempotencyKey(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

async function fetchRefreshTokenOnce(idempotencyKey: string): Promise<{
  ok: boolean;
  status: number;
  transientError: boolean;
  session: AuthSession | null;
}> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/api/v1/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Idempotency-Key': idempotencyKey,
      },
    });
  } catch {
    return { ok: false, status: 0, transientError: true, session: null };
  }
  if (!response.ok) {
    return {
      ok: false,
      status: response.status,
      transientError: response.status >= 500,
      session: null,
    };
  }
  const payload = (await response.json()) as { data?: AuthSession };
  if (!payload.data?.accessToken || !payload.data?.user) {
    return { ok: false, status: response.status, transientError: false, session: null };
  }
  return { ok: true, status: response.status, transientError: false, session: payload.data };
}

async function fetchRefreshTokenFromServer(
  idempotencyKey: string,
  canRetry: () => boolean = () => true,
): Promise<{
  ok: boolean;
  status: number;
  transientError: boolean;
  session: AuthSession | null;
}> {
  const first = await fetchRefreshTokenOnce(idempotencyKey);
  if (first.transientError && canRetry()) {
    return fetchRefreshTokenOnce(idempotencyKey);
  }
  return first;
}

export async function refreshSession(): Promise<AuthSession | null> {
  if (isMockModeEnabled()) {
    if (accessToken && currentUser && !isLoggingOut) {
      return { accessToken, expiresInSeconds: 900, user: currentUser };
    }
    return null;
  }

  if (isLoggingOut || activeLogout || activeAuthAction) {
    return null;
  }

  if (activeRefresh) {
    return activeRefresh.publicPromise;
  }

  const refreshEpoch = sessionEpoch;
  const refreshIdempotencyKey = pendingRefreshIdempotencyKey ?? generateRefreshIdempotencyKey();
  pendingRefreshIdempotencyKey = refreshIdempotencyKey;

  let resolveSettled!: (value: AuthSession | null) => void;
  const settledPromise = new Promise<AuthSession | null>((resolve) => {
    resolveSettled = resolve;
  });

  const publicPromise = (async (): Promise<AuthSession | null> => {
    let settledSession: AuthSession | null = null;
    try {
      const result = await fetchRefreshTokenFromServer(
        refreshIdempotencyKey,
        () => sessionEpoch === refreshEpoch && !isLoggingOut,
      );
      settledSession = result.session;

      if (!result.transientError && pendingRefreshIdempotencyKey === refreshIdempotencyKey) {
        pendingRefreshIdempotencyKey = null;
      }

      // Never restore or overwrite session if logout or another auth transition happened in flight.
      if (sessionEpoch !== refreshEpoch || isLoggingOut) {
        return null;
      }

      if (!result.ok || !settledSession) {
        applyClientSession(null);
        return null;
      }

      applyClientSession(settledSession);
      return settledSession;
    } catch {
      return null;
    } finally {
      activeRefresh = null;
      resolveSettled(settledSession);
    }
  })();

  activeRefresh = { publicPromise, settledPromise };
  return publicPromise;
}

export async function initializeSession(): Promise<AuthSession | null> {
  if (isLoggingOut || activeLogout) {
    return null;
  }
  if (accessToken && currentUser) {
    return { accessToken, expiresInSeconds: 900, user: currentUser };
  }
  return refreshSession();
}

async function parseJsonSafe(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

function toApiError(status: number, payload: unknown): ApiClientError {
  if (
    typeof payload === 'object' &&
    payload !== null &&
    'error' in payload &&
    typeof (payload as { error?: unknown }).error === 'object' &&
    (payload as { error: unknown }).error !== null
  ) {
    const err = (
      payload as {
        error: {
          code?: string;
          messageKey?: string;
          details?: Record<string, unknown>;
          requestId?: string;
        };
      }
    ).error;
    return new ApiClientError(
      status,
      err.code ?? 'REQUEST_FAILED',
      err.messageKey ?? 'errors.requestFailed',
      err.details,
      err.requestId,
    );
  }
  if (status === 429) {
    return new ApiClientError(429, 'RATE_LIMITED', 'errors.rateLimited');
  }
  return new ApiClientError(status, 'REQUEST_FAILED', 'errors.requestFailed');
}

export async function apiRequestRaw<TEnvelope>(
  path: string,
  init: RequestInit = {},
  options: { retryOnUnauthorized?: boolean; skipAuthHeader?: boolean } = {},
): Promise<TEnvelope> {
  const { retryOnUnauthorized = true, skipAuthHeader = false } = options;
  const requestEpoch = sessionEpoch;

  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (!skipAuthHeader && accessToken) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers,
      credentials: 'include',
    });
  } catch {
    throw new ApiClientError(0, 'NETWORK_ERROR', 'errors.networkError');
  }

  if (response.status === 401 && retryOnUnauthorized) {
    if (requestEpoch !== sessionEpoch || isLoggingOut || activeLogout) {
      throw new ApiClientError(401, 'UNAUTHORIZED', 'errors.unauthorized');
    }
    const refreshed = await refreshSession();
    if (refreshed && sessionEpoch === requestEpoch && !isLoggingOut) {
      return apiRequestRaw<TEnvelope>(path, init, {
        retryOnUnauthorized: false,
        skipAuthHeader,
      });
    }
  }

  const payload = await parseJsonSafe(response);
  if (!response.ok) {
    throw toApiError(response.status, payload);
  }

  if (!payload || typeof payload !== 'object' || !('data' in payload)) {
    throw new ApiClientError(response.status, 'INVALID_RESPONSE', 'errors.invalidResponse');
  }

  return payload as TEnvelope;
}

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
  options: { retryOnUnauthorized?: boolean; skipAuthHeader?: boolean } = {},
): Promise<T> {
  const envelope = await apiRequestRaw<ApiEnvelope<T>>(path, init, options);
  if (!('data' in envelope)) {
    throw new ApiClientError(500, 'INVALID_RESPONSE', 'errors.invalidResponse');
  }
  return envelope.data as T;
}

async function runSerializedAuthAction(
  execute: () => Promise<AuthSession>,
): Promise<AuthSession> {
  const actionEpoch = ++sessionEpoch;
  const priorLogout = activeLogout?.promise ?? null;
  const priorRefresh = activeRefresh?.settledPromise ?? null;
  const priorAuth = activeAuthAction?.settledPromise ?? null;

  let resolveSettled!: (value: AuthSession | null) => void;
  const settledPromise = new Promise<AuthSession | null>((resolve) => {
    resolveSettled = resolve;
  });

  const publicPromise = (async (): Promise<AuthSession> => {
    let settledSession: AuthSession | null = null;
    try {
      if (priorLogout) await priorLogout.catch(() => undefined);
      if (priorAuth) await priorAuth.catch(() => null);
      if (priorRefresh) await priorRefresh.catch(() => null);

      if (sessionEpoch !== actionEpoch || isLoggingOut) {
        throw new ApiClientError(401, 'UNAUTHORIZED', 'errors.unauthorized');
      }

      const session = await execute();
      settledSession = session;

      // If logout or a newer login occurred while this request was in flight, do not apply stale state.
      if (sessionEpoch !== actionEpoch || isLoggingOut) {
        throw new ApiClientError(401, 'UNAUTHORIZED', 'errors.unauthorized');
      }

      applyClientSession(session);
      return session;
    } finally {
      if (activeAuthAction?.epoch === actionEpoch) {
        activeAuthAction = null;
      }
      resolveSettled(settledSession);
    }
  })();

  activeAuthAction = { epoch: actionEpoch, publicPromise, settledPromise };
  return publicPromise;
}

export async function login(identifier: string, password: string): Promise<AuthSession> {
  if (isMockModeEnabled()) {
    const isPharmacist = identifier.toLowerCase().includes('pharmacist');
    const session: AuthSession = {
      accessToken: 'mock-access-token',
      expiresInSeconds: 900,
      user: {
        id: '00000000-0000-4000-8000-000000000001',
        firstName: isPharmacist ? 'Senait' : 'Mulu',
        lastName: isPharmacist ? 'Kebede' : 'Tesfaye',
        role: isPharmacist ? 'PHARMACIST' : 'PATIENT',
        status: 'ACTIVE',
        preferredLocale: 'en',
        phone: null,
        email: identifier,
        createdAt: new Date().toISOString(),
      },
    };
    setClientSession(session);
    return session;
  }

  return runSerializedAuthAction(() =>
    apiRequest<AuthSession>(
      '/api/v1/auth/login',
      {
        method: 'POST',
        body: JSON.stringify({ identifier: identifier.trim(), password }),
      },
      { retryOnUnauthorized: false, skipAuthHeader: true },
    ),
  );
}

export async function registerPatient(input: {
  email?: string;
  phone?: string;
  password: string;
  firstName: string;
  lastName: string;
  subCity?: string;
  preferredLocale?: 'en' | 'am';
}): Promise<AuthSession> {
  if (isMockModeEnabled()) {
    const session: AuthSession = {
      accessToken: 'mock-access-token',
      expiresInSeconds: 900,
      user: {
        id: '00000000-0000-4000-8000-000000000002',
        firstName: input.firstName,
        lastName: input.lastName,
        role: 'PATIENT',
        status: 'ACTIVE',
        preferredLocale: input.preferredLocale ?? 'en',
        phone: input.phone ?? null,
        email: input.email ?? null,
        createdAt: new Date().toISOString(),
      },
    };
    setClientSession(session);
    return session;
  }

  return runSerializedAuthAction(() =>
    apiRequest<AuthSession>(
      '/api/v1/auth/register',
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
      { retryOnUnauthorized: false, skipAuthHeader: true },
    ),
  );
}

function clearLogoutTracker(epoch: number): void {
  if (activeLogout?.epoch === epoch) {
    activeLogout = null;
  }
}

async function sendBackendLogout(token: string): Promise<number> {
  const response = await fetch(`${API_BASE_URL}/api/v1/auth/logout`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  return response.status;
}

export async function logout(): Promise<void> {
  if (isMockModeEnabled()) {
    sessionEpoch += 1;
    applyClientSession(null);
    return;
  }

  if (activeLogout) {
    return activeLogout.promise;
  }

  // Immediately invalidate frontend authenticated state before awaiting any network I/O.
  const logoutEpoch = ++sessionEpoch;
  pendingRefreshIdempotencyKey = null;
  const capturedToken = accessToken;
  const pendingRefresh = activeRefresh;
  const pendingAuthAction = activeAuthAction;

  isLoggingOut = true;
  applyClientSession(null);

  const logoutPromise = (async (): Promise<void> => {
    try {
      // Wait for any in-flight refresh or auth mutation to settle so browser Set-Cookie
      // finishes before we revoke the latest rotated refresh cookie.
      const [authActionSession, refreshedSession] = await Promise.all([
        pendingAuthAction ? pendingAuthAction.settledPromise.catch(() => null) : Promise.resolve(null),
        pendingRefresh ? pendingRefresh.settledPromise.catch(() => null) : Promise.resolve(null),
      ]);

      // If a brand-new login started after this logout began, do not revoke the newer session.
      if (sessionEpoch !== logoutEpoch) {
        return;
      }

      const tokenForLogout =
        authActionSession?.accessToken ?? refreshedSession?.accessToken ?? capturedToken;

      if (tokenForLogout) {
        const status = await sendBackendLogout(tokenForLogout);
        // If our captured access token had expired while idle (no refresh was in flight),
        // rotate once solely for logout revocation without restoring client state.
        if (
          status === 401 &&
          !refreshedSession &&
          !authActionSession &&
          sessionEpoch === logoutEpoch
        ) {
          const rotatedForLogout = await fetchRefreshTokenFromServer(
            generateRefreshIdempotencyKey(),
            () => sessionEpoch === logoutEpoch,
          );
          if (rotatedForLogout.ok && rotatedForLogout.session && sessionEpoch === logoutEpoch) {
            await sendBackendLogout(rotatedForLogout.session.accessToken);
          }
        }
      }
    } catch {
      // Local authenticated state is already cleared; swallow logout network failures.
    } finally {
      isLoggingOut = false;
      clearLogoutTracker(logoutEpoch);
      if (sessionEpoch === logoutEpoch) {
        accessToken = null;
        currentUser = null;
      }
    }
  })();

  activeLogout = { epoch: logoutEpoch, promise: logoutPromise };
  return logoutPromise;
}

export async function updateMyLocale(preferredLocale: 'am' | 'en'): Promise<void> {
  if (isMockModeEnabled() || !accessToken) return;
  const updateEpoch = sessionEpoch;
  try {
    const updated = await apiRequest<UserSummary>('/api/v1/auth/me', {
      method: 'PATCH',
      body: JSON.stringify({ preferredLocale }),
    });
    if (accessToken && sessionEpoch === updateEpoch && !isLoggingOut) {
      applyClientSession({ accessToken, expiresInSeconds: 900, user: updated });
    }
  } catch {
    // Non-blocking UI preference sync; cookie already updated locally.
  }
}

export async function searchMedicines(params: {
  q: string;
  subCity?: string;
  lat?: number;
  lng?: number;
  sort?: MedicineSortOption;
  page?: number;
  limit?: number;
}): Promise<PaginatedResponse<OfferSummary>> {
  if (isMockModeEnabled()) {
    const items = filterMockOffers(params.q, params.subCity);
    return {
      data: items,
      meta: {
        page: 1,
        limit: params.limit ?? 20,
        total: items.length,
        totalPages: items.length > 0 ? 1 : 0,
      },
    };
  }

  const search = new URLSearchParams();
  search.set('q', params.q.trim());
  if (params.subCity) search.set('subCity', params.subCity);
  if (params.lat !== undefined && params.lng !== undefined) {
    search.set('lat', String(params.lat));
    search.set('lng', String(params.lng));
  }
  if (params.sort) search.set('sort', params.sort);
  if (params.page) search.set('page', String(params.page));
  if (params.limit) search.set('limit', String(params.limit));

  return apiRequestRaw<PaginatedResponse<OfferSummary>>(
    `/api/v1/medicines/search?${search.toString()}`,
  );
}

export async function getOfferDetail(inventoryId: string): Promise<OfferDetail> {
  if (isMockModeEnabled()) {
    return MOCK_OFFERS.find((item) => item.inventoryId === inventoryId) ?? MOCK_OFFERS[0]!;
  }
  return apiRequest<OfferDetail>(`/api/v1/offers/${encodeURIComponent(inventoryId)}`);
}

export async function createReservation(
  input: CreateReservationInput,
): Promise<ReservationResult> {
  if (isMockModeEnabled()) {
    return {
      id: crypto.randomUUID(),
      code: `TB-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      status: 'ACTIVE',
      quantity: input.quantity,
      price: '0.00',
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    };
  }

  return apiRequest<ReservationResult>('/api/v1/patient/reservations', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}


export async function cancelReservation(
  reservationId: string,
): Promise<{
  id: string;
  code: string;
  status: ReservationStatus;
  cancelledAt: string | null;
}> {
  return apiRequest<{
  id: string;
  code: string;
  status: ReservationStatus;
  cancelledAt: string | null;
}>(
  `/api/v1/patient/reservations/${reservationId}/cancel`,
  {
    method: 'POST',
  },
);
}

export async function getPatientReservations(): Promise<PatientReservation[]> {
  return apiRequest<PatientReservation[]>(
    '/api/v1/patient/reservations',
    {
      method: 'GET',
    },
  );
}


export async function listPharmacyInventory(params?: {
  q?: string;
  page?: number;
  limit?: number;
}): Promise<PaginatedResponse<PharmacyInventoryItem>> {
  if (isMockModeEnabled()) {
    const q = params?.q?.trim().toLowerCase() ?? '';
    const filtered = q
      ? MOCK_INVENTORY.filter((item) =>
          (item.medicine?.genericName ?? '').toLowerCase().includes(q),
        )
      : MOCK_INVENTORY;
    return {
      data: filtered,
      meta: { page: 1, limit: 100, total: filtered.length, totalPages: 1 },
    };
  }

  const search = new URLSearchParams();
  if (params?.q?.trim()) search.set('q', params.q.trim());
  search.set('page', String(params?.page ?? 1));
  search.set('limit', String(params?.limit ?? 100));

  return apiRequestRaw<PaginatedResponse<PharmacyInventoryItem>>(
    `/api/v1/pharmacy/inventory?${search.toString()}`,
  );
}

export async function updatePharmacyInventoryItem(
  medicineId: string,
  input: {
    quantityTotal: number;
    price: string;
    isListed: boolean;
    movementType?: 'RESTOCK' | 'ADJUSTMENT';
    note?: string;
  },
): Promise<PharmacyInventoryItem> {
  if (isMockModeEnabled()) {
    const existing = MOCK_INVENTORY[0]!;
    return { ...existing, ...input, updatedAt: new Date().toISOString() };
  }

  return apiRequest<PharmacyInventoryItem>(
    `/api/v1/pharmacy/inventory/${encodeURIComponent(medicineId)}`,
    {
      method: 'PUT',
      body: JSON.stringify(input),
    },
  );
}

export async function restockPharmacyInventory(
  medicineId: string,
  input: { quantity: number; reason: string },
): Promise<StockMutationResult> {
  if (isMockModeEnabled()) {
    const existing = MOCK_INVENTORY[0]!;
    return {
      id: existing.id,
      quantityTotal: existing.quantityTotal + input.quantity,
      quantityReserved: existing.quantityReserved,
      price: existing.price,
      isListed: existing.isListed,
    };
  }

  return apiRequest<StockMutationResult>(
    `/api/v1/pharmacy/inventory/${encodeURIComponent(medicineId)}/restock`,
    {
      method: 'POST',
      body: JSON.stringify(input),
    },
  );
}

export async function adjustPharmacyInventory(
  medicineId: string,
  input: { quantityTotal: number; reason: string },
): Promise<StockMutationResult> {
  if (isMockModeEnabled()) {
    const existing = MOCK_INVENTORY[0]!;
    return {
      id: existing.id,
      quantityTotal: input.quantityTotal,
      quantityReserved: existing.quantityReserved,
      price: existing.price,
      isListed: existing.isListed,
    };
  }

  return apiRequest<StockMutationResult>(
    `/api/v1/pharmacy/inventory/${encodeURIComponent(medicineId)}/adjust`,
    {
      method: 'POST',
      body: JSON.stringify(input),
    },
  );
}
