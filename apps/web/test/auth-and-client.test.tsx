import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PHASE_DEVELOPMENT_SERVER, PHASE_PRODUCTION_BUILD, PHASE_PRODUCTION_SERVER } from 'next/constants';
import nextConfig from '../next.config';
import LoginPage from '@/app/(auth)/login/page';
import RegisterPage from '@/app/(auth)/register/page';
import { AuthProvider, useAuth } from '@/components/auth-provider';
import { ToastProvider } from '@/components/toast-provider';
import * as apiClient from '@/lib/api-client';
import { ApiClientError } from '@/lib/error-messages';
import type { UserSummary } from '@/lib/types';
import { IntlTestWrapper } from './test-utils';

const replaceMock = vi.fn();
const refreshMock = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: replaceMock,
    refresh: refreshMock,
  }),
  usePathname: () => '/login',
}));

function createDeferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function flushMicrotasks(turns = 6): Promise<void> {
  for (let i = 0; i < turns; i += 1) {
    await Promise.resolve();
  }
}

function makeUser(overrides: Partial<UserSummary> = {}): UserSummary {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    phone: null,
    email: 'patient1@tenabridge.test',
    firstName: 'Mulu',
    lastName: 'Tesfaye',
    role: 'PATIENT',
    status: 'ACTIVE',
    preferredLocale: 'en',
    createdAt: '2026-12-09T00:00:00.000Z',
    ...overrides,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderWithProviders(ui: React.ReactElement) {
  return render(
    <IntlTestWrapper locale="en">
      <AuthProvider>
        <ToastProvider>{ui}</ToastProvider>
      </AuthProvider>
    </IntlTestWrapper>,
  );
}

describe('api client session security, refresh/logout concurrency & auth forms', () => {
  beforeEach(() => {
    replaceMock.mockReset();
    refreshMock.mockReset();
    apiClient.setClientSession(null);
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('deduplicates concurrent 401 refresh requests using a single shared refresh', async () => {
    const refreshDeferred = createDeferred<Response>();
    let refreshCount = 0;
    let protectedAttempt = 0;

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith('/api/v1/auth/refresh')) {
        refreshCount += 1;
        return refreshDeferred.promise;
      }

      protectedAttempt += 1;
      if (protectedAttempt <= 2) {
        return Promise.resolve(
          jsonResponse(
            { error: { code: 'UNAUTHORIZED', messageKey: 'errors.unauthorized', requestId: 'r1' } },
            401,
          ),
        );
      }
      return Promise.resolve(jsonResponse({ data: { ok: true } }, 200));
    });

    const reqA = apiClient.apiRequest<{ ok: boolean }>('/api/v1/test-a');
    const reqB = apiClient.apiRequest<{ ok: boolean }>('/api/v1/test-b');

    await flushMicrotasks();
    expect(refreshCount).toBe(1);

    refreshDeferred.resolve(
      jsonResponse({
        data: {
          accessToken: 'fresh-memory-token',
          expiresInSeconds: 900,
          user: makeUser(),
        },
      }),
    );

    const [resA, resB] = await Promise.all([reqA, reqB]);

    expect(resA.ok).toBe(true);
    expect(resB.ok).toBe(true);
    expect(refreshCount).toBe(1);
    expect(apiClient.getAccessToken()).toBe('fresh-memory-token');
    expect(window.localStorage.getItem('accessToken')).toBeNull();
    expect(fetchSpy).toHaveBeenCalled();
  });

  it('preserves and reuses the same Idempotency-Key across transient refresh failures and rotates keys after completion', async () => {
    const seenKeys: Array<string | null> = [];
    let attempt = 0;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (!url.endsWith('/api/v1/auth/refresh')) {
        throw new Error(`Unexpected URL: ${url}`);
      }
      const key = new Headers(init?.headers).get('Idempotency-Key');
      seenKeys.push(key);
      attempt += 1;

      if (attempt === 1) {
        throw new TypeError('Network dropped after server commit');
      }
      if (attempt === 2) {
        return jsonResponse(
          { error: { code: 'INTERNAL_ERROR', messageKey: 'errors.internal', requestId: 'r503' } },
          503,
        );
      }
      if (attempt === 3) {
        return jsonResponse({
          data: {
            accessToken: 'recovered-access-v1',
            expiresInSeconds: 900,
            user: makeUser(),
          },
        });
      }
      return jsonResponse({
        data: {
          accessToken: 'rotated-access-v2',
          expiresInSeconds: 900,
          user: makeUser(),
        },
      });
    });

    // First refreshSession hits TypeError then automatic 503 retry using the same key.
    const failedOutcome = await apiClient.refreshSession();
    expect(failedOutcome).toBeNull();
    expect(seenKeys).toHaveLength(2);
    expect(seenKeys[0]).toBeTruthy();
    expect(seenKeys[0]!.length).toBeGreaterThanOrEqual(8);
    expect(seenKeys[1]).toBe(seenKeys[0]);

    // Subsequent caller retry still reuses the exact same Idempotency-Key until terminal response.
    const recovered = await apiClient.refreshSession();
    expect(recovered?.accessToken).toBe('recovered-access-v1');
    expect(seenKeys).toHaveLength(3);
    expect(seenKeys[2]).toBe(seenKeys[0]);

    // After a successful 200 completion, the next refresh operation uses a brand-new key.
    const nextCycle = await apiClient.refreshSession();
    expect(nextCycle?.accessToken).toBe('rotated-access-v2');
    expect(seenKeys).toHaveLength(4);
    expect(seenKeys[3]).toBeTruthy();
    expect(seenKeys[3]).not.toBe(seenKeys[0]);
  });

  it('immediately invalidates state on logout while refresh is in flight and revokes the latest rotated cookie', async () => {
    const user = makeUser();
    apiClient.setClientSession({ accessToken: 'old-access-token', expiresInSeconds: 900, user });

    const refreshDeferred = createDeferred<Response>();
    let browserRefreshCookie = 'refresh-cookie-v1';
    const revokedCookies: string[] = [];
    const logoutAuthHeaders: Array<string | null> = [];
    let logoutCalls = 0;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith('/api/v1/auth/refresh')) {
        const res = await refreshDeferred.promise;
        // Simulate browser applying Set-Cookie from refresh rotation before resolving.
        browserRefreshCookie = 'refresh-cookie-v2';
        return res;
      }
      if (url.endsWith('/api/v1/auth/logout')) {
        logoutCalls += 1;
        const headers = new Headers(init?.headers);
        logoutAuthHeaders.push(headers.get('Authorization'));
        revokedCookies.push(browserRefreshCookie);
        browserRefreshCookie = '';
        return jsonResponse({ data: { success: true } }, 200);
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const inFlightRefresh = apiClient.refreshSession();
    await flushMicrotasks();

    // Start logout while refresh is still in flight.
    const logoutPromise = apiClient.logout();

    // 1. Frontend authenticated state must be invalidated synchronously.
    expect(apiClient.getAccessToken()).toBeNull();
    expect(apiClient.getCurrentUser()).toBeNull();
    // 2. Logout must wait for the in-flight refresh before calling /auth/logout.
    expect(logoutCalls).toBe(0);

    // Resolve the in-flight refresh with a rotated access token + cookie.
    refreshDeferred.resolve(
      jsonResponse({
        data: {
          accessToken: 'rotated-access-v2',
          expiresInSeconds: 900,
          user,
        },
      }),
    );

    const refreshOutcome = await inFlightRefresh;
    await logoutPromise;

    // In-flight refresh must not restore authenticated state or leave a valid cookie.
    expect(refreshOutcome).toBeNull();
    expect(apiClient.getAccessToken()).toBeNull();
    expect(apiClient.getCurrentUser()).toBeNull();
    expect(logoutCalls).toBe(1);
    expect(logoutAuthHeaders).toEqual(['Bearer rotated-access-v2']);
    expect(revokedCookies).toEqual(['refresh-cookie-v2']);
    expect(browserRefreshCookie).toBe('');
  });

  it('prevents refresh completing while logout is underway from restoring AuthProvider state', async () => {
    const refreshDeferred = createDeferred<Response>();
    const logoutDeferred = createDeferred<Response>();
    let browserRefreshCookie = 'refresh-cookie-v1';
    const logoutHeaders: Array<string | null> = [];
    const revokedCookies: string[] = [];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith('/api/v1/auth/refresh')) {
        const res = await refreshDeferred.promise;
        browserRefreshCookie = 'refresh-cookie-v2';
        return res;
      }
      if (url.endsWith('/api/v1/auth/logout')) {
        const headers = new Headers(init?.headers);
        logoutHeaders.push(headers.get('Authorization'));
        revokedCookies.push(browserRefreshCookie);
        const res = await logoutDeferred.promise;
        browserRefreshCookie = '';
        return res;
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    let pendingLogout: Promise<void> | undefined;

    function Probe() {
      const { user, status, logoutUser } = useAuth();
      return (
        <div>
          <span data-testid="auth-status">{status}</span>
          <span data-testid="auth-user">{user?.email ?? 'none'}</span>
          <button
            type="button"
            onClick={() => {
              pendingLogout = logoutUser();
            }}
          >
            Trigger logout
          </button>
        </div>
      );
    }

    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );

    // AuthProvider mounts with initializeSession() -> refresh in flight.
    expect(screen.getByTestId('auth-status').textContent).toBe('loading');

    // User clicks logout before initial refresh completes.
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Trigger logout' }));
    });
    expect(screen.getByTestId('auth-status').textContent).toBe('unauthenticated');
    expect(screen.getByTestId('auth-user').textContent).toBe('none');

    // Refresh completes while logout is underway.
    await act(async () => {
      refreshDeferred.resolve(
        jsonResponse({
          data: {
            accessToken: 'late-refresh-token',
            expiresInSeconds: 900,
            user: makeUser(),
          },
        }),
      );
      await flushMicrotasks();
    });

    // AuthProvider state must remain unauthenticated while logout finishes.
    expect(screen.getByTestId('auth-status').textContent).toBe('unauthenticated');
    expect(screen.getByTestId('auth-user').textContent).toBe('none');
    expect(apiClient.getAccessToken()).toBeNull();
    expect(logoutHeaders).toEqual(['Bearer late-refresh-token']);
    expect(revokedCookies).toEqual(['refresh-cookie-v2']);

    // Finish backend logout.
    await act(async () => {
      logoutDeferred.resolve(jsonResponse({ data: { success: true } }, 200));
      await pendingLogout;
      await flushMicrotasks();
    });

    expect(screen.getByTestId('auth-status').textContent).toBe('unauthenticated');
    expect(browserRefreshCookie).toBe('');
  });

  it('prevents a late refresh response from restoring a cleared session', async () => {
    const refreshDeferred = createDeferred<Response>();

    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith('/api/v1/auth/refresh')) {
        return refreshDeferred.promise;
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const listener = vi.fn();
    const unsub = apiClient.subscribeSession(listener);

    const lateRefresh = apiClient.refreshSession();
    await flushMicrotasks();

    // Session cleared while refresh is still pending.
    apiClient.setClientSession(null);
    listener.mockClear();

    refreshDeferred.resolve(
      jsonResponse({
        data: {
          accessToken: 'zombie-token',
          expiresInSeconds: 900,
          user: makeUser(),
        },
      }),
    );

    const result = await lateRefresh;
    unsub();

    expect(result).toBeNull();
    expect(apiClient.getAccessToken()).toBeNull();
    expect(apiClient.getCurrentUser()).toBeNull();
    expect(listener).not.toHaveBeenCalled();
  });

  it('rotates once for logout if captured access token is expired, without restoring frontend state', async () => {
    apiClient.setClientSession({
      accessToken: 'expired-access-token',
      expiresInSeconds: 900,
      user: makeUser(),
    });

    let browserCookie = 'refresh-idle-v1';
    const events: string[] = [];
    const listener = vi.fn();
    const unsub = apiClient.subscribeSession(listener);

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const headers = new Headers(init?.headers);
      if (url.endsWith('/api/v1/auth/logout')) {
        const auth = headers.get('Authorization');
        events.push(`logout:${auth ?? 'none'}:${browserCookie}`);
        if (auth === 'Bearer expired-access-token') {
          return jsonResponse(
            { error: { code: 'UNAUTHORIZED', messageKey: 'errors.unauthorized', requestId: 'r1' } },
            401,
          );
        }
        browserCookie = '';
        return jsonResponse({ data: { success: true } }, 200);
      }
      if (url.endsWith('/api/v1/auth/refresh')) {
        events.push(`refresh:${browserCookie}`);
        browserCookie = 'refresh-rotated-v2';
        return jsonResponse({
          data: {
            accessToken: 'fresh-for-logout',
            expiresInSeconds: 900,
            user: makeUser(),
          },
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    await apiClient.logout();
    unsub();

    expect(events).toEqual([
      'logout:Bearer expired-access-token:refresh-idle-v1',
      'refresh:refresh-idle-v1',
      'logout:Bearer fresh-for-logout:refresh-rotated-v2',
    ]);
    expect(browserCookie).toBe('');
    expect(apiClient.getAccessToken()).toBeNull();
    expect(apiClient.getCurrentUser()).toBeNull();
    // Listener only saw the immediate null clear, never 'fresh-for-logout'.
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith(null);
  });

  it('clears local authenticated state even when logout fails with network error or HTTP 500', async () => {
    apiClient.setClientSession({
      accessToken: 'valid-token',
      expiresInSeconds: 900,
      user: makeUser(),
    });

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockRejectedValueOnce(new TypeError('Network disconnected'));

    await apiClient.logout();
    expect(apiClient.getAccessToken()).toBeNull();
    expect(apiClient.getCurrentUser()).toBeNull();

    apiClient.setClientSession({
      accessToken: 'valid-token-2',
      expiresInSeconds: 900,
      user: makeUser(),
    });
    fetchSpy.mockResolvedValueOnce(
      jsonResponse(
        { error: { code: 'INTERNAL_ERROR', messageKey: 'errors.internal', requestId: 'r500' } },
        500,
      ),
    );

    await apiClient.logout();
    expect(apiClient.getAccessToken()).toBeNull();
    expect(apiClient.getCurrentUser()).toBeNull();
  });

  it('prevents concurrent login, refresh, and logout from overwriting newer sessions', async () => {
    const refreshDeferred = createDeferred<Response>();
    const loginDeferred = createDeferred<Response>();
    const pharmacist = makeUser({
      id: '22222222-2222-4222-8222-222222222222',
      email: 'pharmacist1@tenabridge.test',
      role: 'PHARMACIST',
    });
    const order: string[] = [];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith('/api/v1/auth/refresh')) {
        order.push('refresh:start');
        const res = await refreshDeferred.promise;
        order.push('refresh:end');
        return res;
      }
      if (url.endsWith('/api/v1/auth/login')) {
        order.push('login:start');
        const res = await loginDeferred.promise;
        order.push('login:end');
        return res;
      }
      if (url.endsWith('/api/v1/auth/logout')) {
        order.push('logout');
        return jsonResponse({ data: { success: true } }, 200);
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    // Scenario A: Refresh in flight, then user logs in as pharmacist.
    const staleRefresh = apiClient.refreshSession();
    await flushMicrotasks();
    const loginPromise = apiClient.login('pharmacist1@tenabridge.test', 'Demo-Pharma-123');
    await flushMicrotasks();

    // Login waits for stale refresh Set-Cookie to finish before firing /auth/login.
    expect(order).toEqual(['refresh:start']);

    refreshDeferred.resolve(
      jsonResponse({
        data: { accessToken: 'stale-patient-token', expiresInSeconds: 900, user: makeUser() },
      }),
    );
    await flushMicrotasks();

    expect(await staleRefresh).toBeNull();
    expect(order).toEqual(['refresh:start', 'refresh:end', 'login:start']);

    loginDeferred.resolve(
      jsonResponse({
        data: { accessToken: 'pharmacist-token', expiresInSeconds: 900, user: pharmacist },
      }),
    );

    const session = await loginPromise;
    expect(session.user.role).toBe('PHARMACIST');
    expect(apiClient.getAccessToken()).toBe('pharmacist-token');
    expect(apiClient.getCurrentUser()?.email).toBe('pharmacist1@tenabridge.test');

    // Scenario B: Login in flight, then user logs out before login resolves.
    const abortedLoginDeferred = createDeferred<Response>();
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith('/api/v1/auth/login')) {
        return abortedLoginDeferred.promise;
      }
      if (url.endsWith('/api/v1/auth/logout')) {
        return Promise.resolve(jsonResponse({ data: { success: true } }, 200));
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const pendingLogin = apiClient.login('patient1@tenabridge.test', 'Demo-Patient-123');
    await flushMicrotasks();
    const pendingLogout = apiClient.logout();

    abortedLoginDeferred.resolve(
      jsonResponse({
        data: { accessToken: 'aborted-login-token', expiresInSeconds: 900, user: makeUser() },
      }),
    );

    await expect(pendingLogin).rejects.toBeInstanceOf(ApiClientError);
    await pendingLogout;
    expect(apiClient.getAccessToken()).toBeNull();
    expect(apiClient.getCurrentUser()).toBeNull();
  });

  it('hardens mock mode against production builds and never falls back to mock auth on API failure', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('NEXT_PUBLIC_MOCK_MODE', 'true');

    expect(apiClient.isMockModeEnabled()).toBe(false);
    expect(() => nextConfig(PHASE_PRODUCTION_BUILD)).toThrow(/NEXT_PUBLIC_MOCK_MODE=true/);
    expect(() => nextConfig(PHASE_PRODUCTION_SERVER)).toThrow(/NEXT_PUBLIC_MOCK_MODE=true/);
    expect(() => nextConfig(PHASE_DEVELOPMENT_SERVER)).not.toThrow();

    // In live mode, a network failure must fail loudly and never fall back to mock auth.
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('NEXT_PUBLIC_MOCK_MODE', 'false');
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('ECONNREFUSED'));

    await expect(apiClient.login('patient1@tenabridge.test', 'Demo-Patient-123')).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
      messageKey: 'errors.networkError',
    });
    expect(apiClient.getAccessToken()).toBeNull();
  });

  it('validates login form, toggles password visibility, and redirects on login', async () => {
    vi.spyOn(apiClient, 'initializeSession').mockResolvedValue(null);
    const loginSpy = vi.spyOn(apiClient, 'login').mockResolvedValue({
      accessToken: 'tok-123',
      expiresInSeconds: 900,
      user: makeUser({
        email: 'pharmacist1@tenabridge.test',
        firstName: 'Senait',
        lastName: 'Kebede',
        role: 'PHARMACIST',
      }),
    });

    renderWithProviders(<LoginPage />);

    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Enter your email address or phone number.')).toBeTruthy();

    const pwdInput = screen.getByLabelText(/^Password/i, { selector: 'input' }) as HTMLInputElement;
    expect(pwdInput.type).toBe('password');
    fireEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(pwdInput.type).toBe('text');

    fireEvent.change(screen.getByLabelText(/Email or phone number/i), {
      target: { value: 'pharmacist1@tenabridge.test' },
    });
    fireEvent.change(pwdInput, {
      target: { value: 'Demo-Pharma-123' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => {
      expect(loginSpy).toHaveBeenCalledWith('pharmacist1@tenabridge.test', 'Demo-Pharma-123');
      expect(replaceMock).toHaveBeenCalledWith('/pharmacist/inventory');
    });
  });

  it('validates registration fields and registers a patient with phone or email', async () => {
    vi.spyOn(apiClient, 'initializeSession').mockResolvedValue(null);
    const regSpy = vi.spyOn(apiClient, 'registerPatient').mockResolvedValue({
      accessToken: 'tok-reg',
      expiresInSeconds: 900,
      user: makeUser({
        id: '22222222-2222-4222-8222-222222222222',
        phone: '+251911223344',
        email: null,
        firstName: 'Abebe',
        lastName: 'Bikila',
      }),
    });

    renderWithProviders(<RegisterPage />);

    fireEvent.click(screen.getByRole('button', { name: 'Phone' }));
    fireEvent.change(screen.getByLabelText(/First name/i), { target: { value: 'Abebe' } });
    fireEvent.change(screen.getByLabelText(/Last name/i), { target: { value: 'Bikila' } });
    fireEvent.change(screen.getByLabelText(/Phone number/i), { target: { value: '0911223344' } });
    fireEvent.change(screen.getByLabelText(/^Password/i, { selector: 'input' }), {
      target: { value: 'short' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText(/Use E\.164 format/i)).toBeTruthy();
    expect(screen.getByText(/Password must be at least 8 characters/i)).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/Phone number/i), { target: { value: '+251911223344' } });
    fireEvent.change(screen.getByLabelText(/^Password/i, { selector: 'input' }), {
      target: { value: 'StrongPass123' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

    await waitFor(() => {
      expect(regSpy).toHaveBeenCalledWith({
        firstName: 'Abebe',
        lastName: 'Bikila',
        phone: '+251911223344',
        password: 'StrongPass123',
        preferredLocale: 'en',
      });
      expect(replaceMock).toHaveBeenCalledWith('/patient');
    });
  });
});
