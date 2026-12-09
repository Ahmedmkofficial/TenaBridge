export class ApiClientError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    public readonly messageKey: string,
    public readonly details?: Record<string, unknown>,
    public readonly requestId?: string,
  ) {
    super(messageKey);
    this.name = 'ApiClientError';
  }
}

const KNOWN_ERROR_SUBKEYS = new Set([
  'validation',
  'validationError',
  'unauthorized',
  'forbidden',
  'notFound',
  'conflict',
  'rateLimited',
  'internal',
  'internalError',
  'invalidCredentials',
  'accountPending',
  'accountPendingApproval',
  'accountInactive',
  'refreshTokenReuse',
  'stockReserved',
  'invalidStockReduction',
  'networkError',
  'requestFailed',
  'invalidResponse',
]);

export function resolveApiErrorMessage(
  error: unknown,
  tErrors: (key: string) => string,
): string {
  if (error instanceof ApiClientError) {
    const rawKey = error.messageKey.startsWith('errors.')
      ? error.messageKey.slice('errors.'.length)
      : error.messageKey;
    if (KNOWN_ERROR_SUBKEYS.has(rawKey)) {
      return tErrors(rawKey);
    }
    if (error.status === 429) return tErrors('rateLimited');
    if (error.status === 401) return tErrors('unauthorized');
    if (error.status === 403) return tErrors('forbidden');
    if (error.status === 404) return tErrors('notFound');
    return tErrors('requestFailed');
  }
  if (error instanceof Error && error.message.startsWith('errors.')) {
    const sub = error.message.slice('errors.'.length);
    if (KNOWN_ERROR_SUBKEYS.has(sub)) return tErrors(sub);
  }
  return tErrors('requestFailed');
}
