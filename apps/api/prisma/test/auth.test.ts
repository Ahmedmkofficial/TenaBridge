import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import * as argon2 from 'argon2';
import jwt from 'jsonwebtoken';
import { AccountStatus, Prisma, Role } from '@prisma/client';
import { createApp } from '../../src/app.js';
import { prisma } from '../../src/db/client.js';
import {
  cleanupExpiredRefreshIdempotencyRecords,
  hashRefreshToken,
  isUniqueRequestIdViolation,
} from '../../src/modules/auth/auth.service.js';

const app = createApp();
const accessSecret =
  process.env.JWT_ACCESS_SECRET ??
  'tenabridge-test-access-secret-at-least-32-characters';

function extractCookiePair(setCookieHeader: string): string {
  return setCookieHeader.split(';')[0] ?? '';
}

function extractRefreshTokenValue(setCookieHeader: string): string {
  const pair = extractCookiePair(setCookieHeader);
  const idx = pair.indexOf('=');
  return idx >= 0 ? pair.slice(idx + 1) : '';
}

async function clearAuthData(): Promise<void> {
  await prisma.refreshTokenIdempotency.deleteMany();
  await prisma.refreshToken.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.pharmacistProfile.deleteMany();
  await prisma.patientProfile.deleteMany();
  await prisma.user.deleteMany();
}

async function createPatient(
  email = `patient-${Date.now()}@tenabridge.test`,
  password = 'Test-Patient-123',
) {
  await prisma.user.create({
    data: {
      email,
      passwordHash: await argon2.hash(password),
      firstName: 'Test',
      lastName: 'Patient',
      role: Role.PATIENT,
      status: AccountStatus.ACTIVE,
      preferredLocale: 'am',
      patientProfile: { create: { subCity: 'Bole' } },
    },
  });
  return { email, password };
}

beforeAll(async () => {
  await clearAuthData();
});

beforeEach(async () => {
  await clearAuthData();
});

describe('authentication', () => {
  it('registers a patient and returns profile data', async () => {
    const response = await request(app).post('/api/v1/auth/register').send({
      email: `new-${Date.now()}@tenabridge.test`,
      password: 'New-Patient-123',
      firstName: 'Mulu',
      lastName: 'Tesfaye',
      subCity: 'Bole',
    });

    expect(response.status).toBe(201);
    expect(response.body.data.user.role).toBe('PATIENT');
    expect(response.headers['set-cookie'][0]).toContain('HttpOnly');

    const regTokenRaw = extractRefreshTokenValue(response.headers['set-cookie'][0]!);
    const regRow = await prisma.refreshToken.findUniqueOrThrow({
      where: { tokenHash: hashRefreshToken(regTokenRaw) },
    });
    expect(regRow.familyId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
  });

  it('rejects registration validation with an error envelope', async () => {
    const response = await request(app).post('/api/v1/auth/register').send({
      password: 'short',
      firstName: '',
      lastName: '',
    });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.requestId).toBeTruthy();
  });

  it('returns a generic credential error for a wrong password', async () => {
    const { email } = await createPatient();
    const response = await request(app).post('/api/v1/auth/login').send({
      identifier: email,
      password: 'Wrong-Password-123',
    });

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('denies a patient from a pharmacist route and writes an audit entry', async () => {
    const { email, password } = await createPatient();
    const login = await request(app).post('/api/v1/auth/login').send({
      identifier: email,
      password,
    });
    const response = await request(app)
      .get('/api/v1/auth/role-check/pending')
      .set('Authorization', `Bearer ${login.body.data.accessToken}`);

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
    expect(
      await prisma.auditLog.findFirst({
        where: { action: 'auth.role.denied' },
      }),
    ).not.toBeNull();
  });

  it('blocks a pending pharmacist login', async () => {
    const email = `pending-${Date.now()}@tenabridge.test`;
    await prisma.user.create({
      data: {
        email,
        passwordHash: await argon2.hash('Demo-Pharma-123'),
        firstName: 'Pending',
        lastName: 'Pharmacist',
        role: Role.PHARMACIST,
        status: AccountStatus.PENDING_APPROVAL,
        preferredLocale: 'am',
      },
    });

    const response = await request(app).post('/api/v1/auth/login').send({
      identifier: email,
      password: 'Demo-Pharma-123',
    });
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('ACCOUNT_PENDING');
  });

  it('rotates refresh tokens and rejects reuse of the old token', async () => {
    const { email, password } = await createPatient();
    const login = await request(app).post('/api/v1/auth/login').send({
      identifier: email,
      password,
    });
    const oldCookie = login.headers['set-cookie'][0];

    const rotated = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', oldCookie);
    expect(rotated.status).toBe(200);

    const reused = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', oldCookie);
    expect(reused.status).toBe(401);
    expect(reused.body.error.code).toBe('REFRESH_TOKEN_REUSE');
  });

  it('revokes refresh tokens on logout and blocks subsequent refresh', async () => {
    const { email, password } = await createPatient();
    const login = await request(app).post('/api/v1/auth/login').send({
      identifier: email,
      password,
    });
    expect(login.status).toBe(200);
    const cookie = login.headers['set-cookie'][0];
    const token = login.body.data.accessToken as string;

    const loggedOut = await request(app)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', cookie);
    expect(loggedOut.status).toBe(200);
    expect(loggedOut.body.data.success).toBe(true);

    const afterLogout = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookie);
    expect(afterLogout.status).toBe(401);
  });

  it('supports login with phone and updates profile locale', async () => {
    const phone = '+251911778899';
    const reg = await request(app).post('/api/v1/auth/register').send({
      phone,
      password: 'Phone-User-123',
      firstName: 'Selam',
      lastName: 'Bekele',
      preferredLocale: 'en',
    });
    expect(reg.status).toBe(201);

    const login = await request(app).post('/api/v1/auth/login').send({
      identifier: phone,
      password: 'Phone-User-123',
    });
    expect(login.status).toBe(200);
    const accessToken = login.body.data.accessToken as string;

    const updated = await request(app)
      .patch('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ preferredLocale: 'am' });
    expect(updated.status).toBe(200);
    expect(updated.body.data.preferredLocale).toBe('am');
  });

  it('accepts HS256 access tokens with valid issuer and audience', async () => {
    const { email, password } = await createPatient();
    const login = await request(app).post('/api/v1/auth/login').send({
      identifier: email,
      password,
    });
    expect(login.status).toBe(200);

    const token = login.body.data.accessToken as string;
    const decoded = jwt.decode(token, { complete: true });
    expect(decoded).not.toBeNull();
    expect(decoded?.header.alg).toBe('HS256');
    expect((decoded?.payload as jwt.JwtPayload).iss).toBe('tenabridge-api');
    expect((decoded?.payload as jwt.JwtPayload).aud).toBe('tenabridge-web');

    const me = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${token}`);
    expect(me.status).toBe(200);
    expect(me.body.data.email).toBe(email);
  });

  it('rejects none/wrong-algorithm JWTs and mismatched issuer or audience', async () => {
    const { email, password } = await createPatient();
    const login = await request(app).post('/api/v1/auth/login').send({
      identifier: email,
      password,
    });
    const userId = login.body.data.user.id as string;

    const unsignedHeader = Buffer.from(
      JSON.stringify({ alg: 'none', typ: 'JWT' }),
    ).toString('base64url');
    const unsignedPayload = Buffer.from(
      JSON.stringify({
        sub: userId,
        role: Role.PATIENT,
        status: AccountStatus.ACTIVE,
        iss: 'tenabridge-api',
        aud: 'tenabridge-web',
        exp: Math.floor(Date.now() / 1000) + 900,
      }),
    ).toString('base64url');
    const noneToken = `${unsignedHeader}.${unsignedPayload}.`;

    const hs384Token = jwt.sign(
      { sub: userId, role: Role.PATIENT, status: AccountStatus.ACTIVE },
      accessSecret,
      {
        algorithm: 'HS384',
        expiresIn: 900,
        issuer: 'tenabridge-api',
        audience: 'tenabridge-web',
      },
    );

    const wrongIssuerToken = jwt.sign(
      { sub: userId, role: Role.PATIENT, status: AccountStatus.ACTIVE },
      accessSecret,
      {
        algorithm: 'HS256',
        expiresIn: 900,
        issuer: 'untrusted-issuer',
        audience: 'tenabridge-web',
      },
    );

    const wrongAudienceToken = jwt.sign(
      { sub: userId, role: Role.PATIENT, status: AccountStatus.ACTIVE },
      accessSecret,
      {
        algorithm: 'HS256',
        expiresIn: 900,
        issuer: 'tenabridge-api',
        audience: 'other-audience',
      },
    );

    for (const invalidToken of [
      noneToken,
      hs384Token,
      wrongIssuerToken,
      wrongAudienceToken,
    ]) {
      const res = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${invalidToken}`);
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('UNAUTHORIZED');
    }
  });

  it('rotates refresh tokens within the same family and stores only hashes', async () => {
    const { email, password } = await createPatient();
    const login = await request(app).post('/api/v1/auth/login').send({
      identifier: email,
      password,
    });
    expect(login.status).toBe(200);

    const initialCookie = login.headers['set-cookie'][0]!;
    const initialRaw = extractRefreshTokenValue(initialCookie);
    const initialRow = await prisma.refreshToken.findUniqueOrThrow({
      where: { tokenHash: hashRefreshToken(initialRaw) },
    });
    expect(initialRow.tokenHash).not.toBe(initialRaw);
    expect(initialRow.revokedAt).toBeNull();
    expect(initialRow.replacedById).toBeNull();

    const refreshed = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', initialCookie);
    expect(refreshed.status).toBe(200);
    expect(refreshed.body.data.accessToken).toBeTruthy();

    const nextCookie = refreshed.headers['set-cookie'][0]!;
    const nextRaw = extractRefreshTokenValue(nextCookie);
    expect(nextRaw).not.toBe(initialRaw);

    const updatedOld = await prisma.refreshToken.findUniqueOrThrow({
      where: { id: initialRow.id },
    });
    const newRow = await prisma.refreshToken.findUniqueOrThrow({
      where: { tokenHash: hashRefreshToken(nextRaw) },
    });

    expect(newRow.familyId).toBe(initialRow.familyId);
    expect(newRow.revokedAt).toBeNull();
    expect(updatedOld.revokedAt).not.toBeNull();
    expect(updatedOld.replacedById).toBe(newRow.id);

    // The newly issued token in the same family rotates cleanly.
    const secondRefresh = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', nextCookie);
    expect(secondRefresh.status).toBe(200);
  });

  it('revokes only the affected token family on reuse without affecting other sessions', async () => {
    const { email, password } = await createPatient();
    const sessionA = await request(app).post('/api/v1/auth/login').send({
      identifier: email,
      password,
    });
    const sessionB = await request(app).post('/api/v1/auth/login').send({
      identifier: email,
      password,
    });
    expect(sessionA.status).toBe(200);
    expect(sessionB.status).toBe(200);

    const cookieA0 = sessionA.headers['set-cookie'][0]!;
    const cookieB0 = sessionB.headers['set-cookie'][0]!;

    const rowA0 = await prisma.refreshToken.findUniqueOrThrow({
      where: { tokenHash: hashRefreshToken(extractRefreshTokenValue(cookieA0)) },
    });
    const rowB0 = await prisma.refreshToken.findUniqueOrThrow({
      where: { tokenHash: hashRefreshToken(extractRefreshTokenValue(cookieB0)) },
    });
    expect(rowA0.familyId).not.toBe(rowB0.familyId);

    const rotatedA = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookieA0);
    expect(rotatedA.status).toBe(200);
    const cookieA1 = rotatedA.headers['set-cookie'][0]!;

    // Replay old token from Session A.
    const reuseA = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookieA0);
    expect(reuseA.status).toBe(401);
    expect(reuseA.body.error.code).toBe('REFRESH_TOKEN_REUSE');
    expect(reuseA.headers['set-cookie'][0]).toContain('refreshToken=;');

    // Session A's newer replacement token must now be revoked.
    const followUpA1 = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookieA1);
    expect(followUpA1.status).toBe(401);
    expect(followUpA1.body.error.code).toBe('REFRESH_TOKEN_REUSE');

    // Session B (different family) must remain active and usable.
    const sessionC = await request(app).post('/api/v1/auth/login').send({
      identifier: email,
      password,
    });
    expect(sessionC.status).toBe(200);
    const cookieC0 = sessionC.headers['set-cookie'][0]!;

    const refreshB = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookieB0);
    expect(refreshB.status).toBe(200);
    expect(refreshB.body.data.accessToken).toBeTruthy();

    // Logging out Session B revokes only Session B's family, leaving Session C active.
    const logoutB = await request(app)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${refreshB.body.data.accessToken as string}`)
      .set('Cookie', refreshB.headers['set-cookie'][0]!);
    expect(logoutB.status).toBe(200);

    const refreshC = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookieC0);
    expect(refreshC.status).toBe(200);
  });

  it('rejects an expired refresh token cleanly without revoking other active sessions', async () => {
    const { email, password } = await createPatient();
    const expiredSession = await request(app).post('/api/v1/auth/login').send({
      identifier: email,
      password,
    });
    const activeSession = await request(app).post('/api/v1/auth/login').send({
      identifier: email,
      password,
    });

    const expiredCookie = expiredSession.headers['set-cookie'][0]!;
    const activeCookie = activeSession.headers['set-cookie'][0]!;
    const expiredHash = hashRefreshToken(extractRefreshTokenValue(expiredCookie));
    const activeHash = hashRefreshToken(extractRefreshTokenValue(activeCookie));

    await prisma.refreshToken.update({
      where: { tokenHash: expiredHash },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });

    const res = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', expiredCookie);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
    expect(res.headers['set-cookie'][0]).toContain('refreshToken=;');

    const expiredRow = await prisma.refreshToken.findUniqueOrThrow({
      where: { tokenHash: expiredHash },
    });
    const activeRow = await prisma.refreshToken.findUniqueOrThrow({
      where: { tokenHash: activeHash },
    });
    expect(expiredRow.revokedAt).toBeNull();
    expect(activeRow.revokedAt).toBeNull();
    expect(
      await prisma.auditLog.findFirst({ where: { action: 'auth.refresh.reuse' } }),
    ).toBeNull();
    expect(
      await prisma.auditLog.findFirst({ where: { action: 'auth.refresh.expired' } }),
    ).not.toBeNull();

    // Active session must remain valid and refreshable.
    const activeRefresh = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', activeCookie);
    expect(activeRefresh.status).toBe(200);
  });

  it('handles concurrent refresh requests across separate OS API instances using persistent idempotency', async () => {
    const { email, password } = await createPatient();
    const login = await request(app).post('/api/v1/auth/login').send({
      identifier: email,
      password,
    });
    const initialCookie = login.headers['set-cookie'][0]!;
    const cookieHeader = extractCookiePair(initialCookie);
    const initialHash = hashRefreshToken(extractRefreshTokenValue(initialCookie));
    const idempotencyKey = randomUUID();

    const instanceA = createApp();
    const serverA = instanceA.listen(0);

    // Boot an independent Node/Express process with its own module graph and Prisma pool.
    const workerScript = `
      import { createApp } from './src/app.js';
      import { disconnectDatabase } from './src/db/client.js';
      const server = createApp().listen(0, () => {
        console.log('PORT:' + server.address().port);
      });
      const shutdown = async () => {
        server.close(async () => {
          await disconnectDatabase();
          process.exit(0);
        });
      };
      process.on('SIGTERM', shutdown);
      process.on('SIGINT', shutdown);
    `;
    const child = spawn(
      process.execPath,
      ['--import', 'tsx', '--input-type=module', '-e', workerScript],
      {
        cwd: process.cwd(),
        env: process.env,
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );

    const portB = await new Promise<number>((resolve, reject) => {
      let stdout = '';
      let stderr = '';
      const timer = setTimeout(() => {
        reject(new Error(`Worker startup timeout. stdout=${stdout} stderr=${stderr}`));
      }, 10_000);
      child.stdout.on('data', (chunk: Buffer) => {
        stdout += chunk.toString('utf8');
        const match = stdout.match(/PORT:(\d+)/);
        if (match) {
          clearTimeout(timer);
          resolve(Number(match[1]));
        }
      });
      child.stderr.on('data', (chunk: Buffer) => {
        stderr += chunk.toString('utf8');
      });
      child.once('exit', (code) => {
        clearTimeout(timer);
        reject(new Error(`Worker exited early (${code}). stderr=${stderr}`));
      });
    });

    try {
      const portA = (serverA.address() as AddressInfo).port;

      const [resA, resB] = await Promise.all([
        fetch(`http://127.0.0.1:${portA}/api/v1/auth/refresh`, {
          method: 'POST',
          headers: {
            Cookie: cookieHeader,
            'Idempotency-Key': idempotencyKey,
          },
        }),
        fetch(`http://127.0.0.1:${portB}/api/v1/auth/refresh`, {
          method: 'POST',
          headers: {
            Cookie: cookieHeader,
            'Idempotency-Key': idempotencyKey,
          },
        }),
      ]);

      expect(resA.status).toBe(200);
      expect(resB.status).toBe(200);

      const cookieA = resA.headers.get('set-cookie');
      const cookieB = resB.headers.get('set-cookie');
      expect(cookieA).toBeTruthy();
      expect(cookieB).toBeTruthy();

      const rawTokenA = extractRefreshTokenValue(cookieA!);
      const rawTokenB = extractRefreshTokenValue(cookieB!);
      expect(rawTokenA).toBe(rawTokenB);
      expect(rawTokenA).not.toBe(extractRefreshTokenValue(initialCookie));

      // Post-commit retry against the independent worker process also returns the exact same token.
      const postCommitOnB = await fetch(`http://127.0.0.1:${portB}/api/v1/auth/refresh`, {
        method: 'POST',
        headers: {
          Cookie: cookieHeader,
          'Idempotency-Key': idempotencyKey,
        },
      });
      expect(postCommitOnB.status).toBe(200);
      expect(extractRefreshTokenValue(postCommitOnB.headers.get('set-cookie')!)).toBe(rawTokenA);

      const oldRow = await prisma.refreshToken.findUniqueOrThrow({
        where: { tokenHash: initialHash },
      });
      const familyRows = await prisma.refreshToken.findMany({
        where: { familyId: oldRow.familyId },
      });
      // Only one replacement token was minted across both OS processes.
      expect(familyRows).toHaveLength(2);
      const newRow = await prisma.refreshToken.findUniqueOrThrow({
        where: { tokenHash: hashRefreshToken(rawTokenA) },
      });
      expect(oldRow.replacedById).toBe(newRow.id);
      expect(newRow.revokedAt).toBeNull();

      // The single replacement token rotates cleanly on Instance B with a new Idempotency-Key.
      const followUp = await fetch(`http://127.0.0.1:${portB}/api/v1/auth/refresh`, {
        method: 'POST',
        headers: {
          Cookie: extractCookiePair(cookieA!),
          'Idempotency-Key': randomUUID(),
        },
      });
      expect(followUp.status).toBe(200);
    } finally {
      await new Promise<void>((resolve, reject) => serverA.close((err) => (err ? reject(err) : resolve())));
      if (!child.killed && child.exitCode === null) {
        await new Promise<void>((resolve) => {
          child.once('exit', () => resolve());
          child.kill('SIGTERM');
        });
      }
    }
  });

  it('replays replacement token after commit for matching request ID, rejects mismatched bindings, and treats distinct keys as reuse', async () => {
    const { email, password } = await createPatient();
    const sessionA = await request(app).post('/api/v1/auth/login').send({
      identifier: email,
      password,
    });
    const sessionB = await request(app).post('/api/v1/auth/login').send({
      identifier: email,
      password,
    });

    const cookieA0 = sessionA.headers['set-cookie'][0]!;
    const cookieB0 = sessionB.headers['set-cookie'][0]!;
    const rawA0 = extractRefreshTokenValue(cookieA0);
    const key1 = randomUUID();

    const instanceA = createApp();
    const instanceB = createApp();

    // 1. Original transaction commits on Instance A.
    const first = await request(instanceA)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookieA0)
      .set('Idempotency-Key', key1);
    expect(first.status).toBe(200);
    const cookieA1 = first.headers['set-cookie'][0]!;
    const rawA1 = extractRefreshTokenValue(cookieA1);

    // 2. Verify replacement token confidentiality at rest + AEAD key-version envelope.
    const idemRow = await prisma.refreshTokenIdempotency.findUniqueOrThrow({
      where: { requestId: key1 },
    });
    expect(idemRow.consumedTokenHash).toBe(hashRefreshToken(rawA0));
    expect(idemRow.encryptedReplacementToken).not.toContain(rawA1);
    expect(idemRow.encryptedReplacementToken).not.toContain(
      Buffer.from(rawA1, 'utf8').toString('base64url'),
    );
    expect(idemRow.encryptedReplacementToken.startsWith('v1:')).toBe(true);
    expect(idemRow.encryptedReplacementToken.split(':')).toHaveLength(4);

    // 3. Same Idempotency-Key retried sequentially after commit on Instance B replays the exact same replacement token.
    const retried = await request(instanceB)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookieA0)
      .set('Idempotency-Key', key1);
    expect(retried.status).toBe(200);
    expect(extractRefreshTokenValue(retried.headers['set-cookie'][0]!)).toBe(rawA1);
    expect(
      await prisma.refreshToken.count({ where: { familyId: idemRow.familyId } }),
    ).toBe(2);

    // 4. Same Idempotency-Key sent with a DIFFERENT consumed token (Session B) fails with 409 IDEMPOTENCY_CONFLICT without consuming Session B.
    const mismatchedTokenRes = await request(instanceB)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookieB0)
      .set('Idempotency-Key', key1);
    expect(mismatchedTokenRes.status).toBe(409);
    expect(mismatchedTokenRes.body.error.code).toBe('IDEMPOTENCY_CONFLICT');
    const sessionBRow = await prisma.refreshToken.findUniqueOrThrow({
      where: { tokenHash: hashRefreshToken(extractRefreshTokenValue(cookieB0)) },
    });
    expect(sessionBRow.revokedAt).toBeNull();

    // 5. Key rotation test: reconfiguring primary key to v2 while retaining v1 in PREVIOUS_KEYS still decrypts cleanly.
    const origKeyId = process.env.REFRESH_TOKEN_ENCRYPTION_KEY_ID;
    const origKey = process.env.REFRESH_TOKEN_ENCRYPTION_KEY;
    const origPrev = process.env.REFRESH_TOKEN_ENCRYPTION_PREVIOUS_KEYS;
    try {
      process.env.REFRESH_TOKEN_ENCRYPTION_KEY_ID = 'v2';
      process.env.REFRESH_TOKEN_ENCRYPTION_KEY = 'rotated-v2-refresh-token-encryption-key-32-chars';
      process.env.REFRESH_TOKEN_ENCRYPTION_PREVIOUS_KEYS = `${origKeyId}:${origKey}`;

      const rotatedKeyRetry = await request(instanceA)
        .post('/api/v1/auth/refresh')
        .set('Cookie', cookieA0)
        .set('Idempotency-Key', key1);
      expect(rotatedKeyRetry.status).toBe(200);
      expect(extractRefreshTokenValue(rotatedKeyRetry.headers['set-cookie'][0]!)).toBe(rawA1);
    } finally {
      process.env.REFRESH_TOKEN_ENCRYPTION_KEY_ID = origKeyId;
      process.env.REFRESH_TOKEN_ENCRYPTION_KEY = origKey;
      if (origPrev === undefined) {
        delete process.env.REFRESH_TOKEN_ENCRYPTION_PREVIOUS_KEYS;
      } else {
        process.env.REFRESH_TOKEN_ENCRYPTION_PREVIOUS_KEYS = origPrev;
      }
    }

    // 6. Different Idempotency-Key attempting to reuse consumed A0 triggers confirmed reuse for family A only.
    const reuseWithDifferentKey = await request(instanceA)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookieA0)
      .set('Idempotency-Key', randomUUID());
    expect(reuseWithDifferentKey.status).toBe(401);
    expect(reuseWithDifferentKey.body.error.code).toBe('REFRESH_TOKEN_REUSE');

    const revokedA1 = await prisma.refreshToken.findUniqueOrThrow({
      where: { tokenHash: hashRefreshToken(rawA1) },
    });
    expect(revokedA1.revokedAt).not.toBeNull();

    // Session B remains unaffected and refreshes cleanly.
    const validB = await request(instanceB)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookieB0)
      .set('Idempotency-Key', randomUUID());
    expect(validB.status).toBe(200);

    // 7. Invalid Idempotency-Key format is rejected with 400 VALIDATION_ERROR.
    const badKey = await request(instanceA)
      .post('/api/v1/auth/refresh')
      .set('Cookie', validB.headers['set-cookie'][0]!)
      .set('Idempotency-Key', 'x');
    expect(badKey.status).toBe(400);
    expect(badKey.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('expires idempotency records, cleans them up, and rejects post-expiry retries as reuse', async () => {
    const { email, password } = await createPatient();
    const login = await request(app).post('/api/v1/auth/login').send({
      identifier: email,
      password,
    });
    const cookie0 = login.headers['set-cookie'][0]!;
    const key1 = randomUUID();

    const first = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookie0)
      .set('Idempotency-Key', key1);
    expect(first.status).toBe(200);
    const cookie1 = first.headers['set-cookie'][0]!;

    // Backdate idempotency record beyond TTL.
    await prisma.$executeRawUnsafe(
      `UPDATE "refresh_token_idempotency" SET "expiresAt" = NOW() - interval '10 minutes' WHERE "requestId" = $1`,
      key1,
    );

    // Retrying with the expired idempotency key does NOT replay cookie1 and treats consumed cookie0 as reuse.
    const expiredRetry = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookie0)
      .set('Idempotency-Key', key1);
    expect(expiredRetry.status).toBe(401);
    expect(expiredRetry.body.error.code).toBe('REFRESH_TOKEN_REUSE');
    expect(
      await prisma.refreshTokenIdempotency.findUnique({ where: { requestId: key1 } }),
    ).toBeNull();

    const afterReuse = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookie1)
      .set('Idempotency-Key', randomUUID());
    expect(afterReuse.status).toBe(401);

    // Verify cleanupExpiredRefreshIdempotencyRecords deletes expired rows while retaining active ones.
    const freshLogin = await request(app).post('/api/v1/auth/login').send({
      identifier: email,
      password,
    });
    const freshKeyA = randomUUID();
    const freshKeyB = randomUUID();
    const rotA = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', freshLogin.headers['set-cookie'][0]!)
      .set('Idempotency-Key', freshKeyA);
    expect(rotA.status).toBe(200);
    const rotB = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', rotA.headers['set-cookie'][0]!)
      .set('Idempotency-Key', freshKeyB);
    expect(rotB.status).toBe(200);

    await prisma.$executeRawUnsafe(
      `UPDATE "refresh_token_idempotency" SET "expiresAt" = NOW() - interval '5 minutes' WHERE "requestId" = $1`,
      freshKeyA,
    );
    const deletedCount = await cleanupExpiredRefreshIdempotencyRecords();
    expect(deletedCount).toBe(1);
    expect(
      await prisma.refreshTokenIdempotency.findUnique({ where: { requestId: freshKeyA } }),
    ).toBeNull();
    expect(
      await prisma.refreshTokenIdempotency.findUnique({ where: { requestId: freshKeyB } }),
    ).not.toBeNull();
  });

  it('keeps registration, login, refresh, and logout succeeding with structured logging if audit DB write fails', async () => {
    const errorLogSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const auditSpy = vi
      .spyOn(prisma.auditLog, 'create')
      .mockRejectedValue(new Error('Audit DB unavailable'));

    try {
      const regEmail = `audit-fail-${Date.now()}@tenabridge.test`;
      const regRes = await request(app).post('/api/v1/auth/register').send({
        email: regEmail,
        password: 'Audit-User-123',
        firstName: 'Abeba',
        lastName: 'Girma',
      });
      expect(regRes.status).toBe(201);
      expect(regRes.body.data.accessToken).toBeTruthy();
      expect(regRes.headers['set-cookie'][0]).toContain('refreshToken=');

      const loginRes = await request(app).post('/api/v1/auth/login').send({
        identifier: regEmail,
        password: 'Audit-User-123',
      });
      expect(loginRes.status).toBe(200);
      expect(loginRes.body.data.accessToken).toBeTruthy();
      const loginCookie = loginRes.headers['set-cookie'][0]!;

      const refreshRes = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', loginCookie)
        .set('Idempotency-Key', randomUUID());
      expect(refreshRes.status).toBe(200);
      expect(refreshRes.body.data.accessToken).toBeTruthy();
      const rotatedCookie = refreshRes.headers['set-cookie'][0]!;

      const logoutRes = await request(app)
        .post('/api/v1/auth/logout')
        .set('Authorization', `Bearer ${refreshRes.body.data.accessToken as string}`)
        .set('Cookie', rotatedCookie);
      expect(logoutRes.status).toBe(200);
      expect(logoutRes.body.data.success).toBe(true);

      expect(auditSpy).toHaveBeenCalledTimes(4);
      const loggedActions = errorLogSpy.mock.calls.map(
        (call) => (call[1] as { event?: string; action?: string } | undefined),
      );
      expect(loggedActions.map((entry) => entry?.action)).toEqual([
        'auth.register',
        'auth.login.success',
        'auth.refresh',
        'auth.logout',
      ]);
      expect(loggedActions.every((entry) => entry?.event === 'auth.audit.write_failed')).toBe(
        true,
      );
    } finally {
      auditSpy.mockRestore();
      errorLogSpy.mockRestore();
    }
  });

  it('immediately rejects active access tokens once an account is suspended, deactivated, pending, or deleted', async () => {
    const { email, password } = await createPatient();
    const login = await request(app).post('/api/v1/auth/login').send({
      identifier: email,
      password,
    });
    expect(login.status).toBe(200);
    const accessToken = login.body.data.accessToken as string;
    const userId = login.body.data.user.id as string;

    const initialMe = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(initialMe.status).toBe(200);

    await prisma.user.update({
      where: { id: userId },
      data: { status: AccountStatus.SUSPENDED },
    });
    const suspendedMe = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(suspendedMe.status).toBe(403);
    expect(suspendedMe.body.error.code).toBe('ACCOUNT_INACTIVE');

    await prisma.user.update({
      where: { id: userId },
      data: { status: AccountStatus.DEACTIVATED },
    });
    const deactivatedPatch = await request(app)
      .patch('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ preferredLocale: 'en' });
    expect(deactivatedPatch.status).toBe(403);
    expect(deactivatedPatch.body.error.code).toBe('ACCOUNT_INACTIVE');

    await prisma.user.update({
      where: { id: userId },
      data: { status: AccountStatus.PENDING_APPROVAL },
    });
    const pendingMe = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(pendingMe.status).toBe(403);
    expect(pendingMe.body.error.code).toBe('ACCOUNT_PENDING');

    await prisma.user.update({
      where: { id: userId },
      data: { status: AccountStatus.ACTIVE, deletedAt: new Date() },
    });
    const deletedMe = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(deletedMe.status).toBe(401);
    expect(deletedMe.body.error.code).toBe('UNAUTHORIZED');
  });

  it('supports multiple configured CORS_ORIGIN values for credentialed requests and rejects unapproved origins', async () => {
    const origCors = process.env.CORS_ORIGIN;
    process.env.CORS_ORIGIN = 'http://localhost:3000, https://app.tenabridge.org';

    try {
      const multiCorsApp = createApp();
      const { email, password } = await createPatient();
      const login = await request(multiCorsApp).post('/api/v1/auth/login').send({
        identifier: email,
        password,
      });
      let cookie = login.headers['set-cookie'][0]!;

      for (const allowedOrigin of ['http://localhost:3000', 'https://app.tenabridge.org']) {
        const preflight = await request(multiCorsApp)
          .options('/api/v1/auth/refresh')
          .set('Origin', allowedOrigin)
          .set('Access-Control-Request-Method', 'POST')
          .set('Access-Control-Request-Headers', 'Idempotency-Key');
        expect(preflight.status).toBe(204);
        expect(preflight.headers['access-control-allow-origin']).toBe(allowedOrigin);
        expect(preflight.headers['access-control-allow-credentials']).toBe('true');

        const refreshRes = await request(multiCorsApp)
          .post('/api/v1/auth/refresh')
          .set('Origin', allowedOrigin)
          .set('Cookie', cookie)
          .set('Idempotency-Key', randomUUID());
        expect(refreshRes.status).toBe(200);
        expect(refreshRes.headers['access-control-allow-origin']).toBe(allowedOrigin);
        expect(refreshRes.headers['access-control-allow-credentials']).toBe('true');
        cookie = refreshRes.headers['set-cookie'][0]!;
      }

      const disallowedPreflight = await request(multiCorsApp)
        .options('/api/v1/auth/refresh')
        .set('Origin', 'https://untrusted.example')
        .set('Access-Control-Request-Method', 'POST');
      expect(disallowedPreflight.headers['access-control-allow-origin']).toBeUndefined();

      const disallowedRefresh = await request(multiCorsApp)
        .post('/api/v1/auth/refresh')
        .set('Origin', 'https://untrusted.example')
        .set('Cookie', cookie);
      expect(disallowedRefresh.status).toBe(403);
      expect(disallowedRefresh.headers['access-control-allow-origin']).toBeUndefined();
    } finally {
      process.env.CORS_ORIGIN = origCors;
    }
  });

  it('rejects refresh and revokes the family for suspended, deactivated, pending, or deleted accounts', async () => {
    const cases: Array<{
      status?: AccountStatus;
      deletedAt?: Date;
      expectedStatus: number;
      expectedCode: string;
    }> = [
      {
        status: AccountStatus.SUSPENDED,
        expectedStatus: 403,
        expectedCode: 'ACCOUNT_INACTIVE',
      },
      {
        status: AccountStatus.DEACTIVATED,
        expectedStatus: 403,
        expectedCode: 'ACCOUNT_INACTIVE',
      },
      {
        status: AccountStatus.PENDING_APPROVAL,
        expectedStatus: 403,
        expectedCode: 'ACCOUNT_PENDING',
      },
      {
        deletedAt: new Date(),
        expectedStatus: 401,
        expectedCode: 'UNAUTHORIZED',
      },
    ];

    for (const [index, testCase] of cases.entries()) {
      const { email, password } = await createPatient(
        `status-check-${index}-${Date.now()}@tenabridge.test`,
      );
      const login = await request(app).post('/api/v1/auth/login').send({
        identifier: email,
        password,
      });
      expect(login.status).toBe(200);
      const userId = login.body.data.user.id as string;
      const cookie = login.headers['set-cookie'][0]!;
      const tokenHash = hashRefreshToken(extractRefreshTokenValue(cookie));

      await prisma.user.update({
        where: { id: userId },
        data: {
          ...(testCase.status ? { status: testCase.status } : {}),
          ...(testCase.deletedAt ? { deletedAt: testCase.deletedAt } : {}),
        },
      });

      const refreshRes = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', cookie);
      expect(refreshRes.status).toBe(testCase.expectedStatus);
      expect(refreshRes.body.error.code).toBe(testCase.expectedCode);
      expect(refreshRes.headers['set-cookie'][0]).toContain('refreshToken=;');

      const tokenRow = await prisma.refreshToken.findUniqueOrThrow({
        where: { tokenHash },
      });
      expect(tokenRow.revokedAt).not.toBeNull();
    }
  });

  it('enforces CORS_ORIGIN CSRF validation and allows non-browser requests without Origin', async () => {
    const { email, password } = await createPatient();
    const login = await request(app).post('/api/v1/auth/login').send({
      identifier: email,
      password,
    });
    const cookie = login.headers['set-cookie'][0]!;
    const tokenHash = hashRefreshToken(extractRefreshTokenValue(cookie));

    // Reject mismatched, null, and empty Origin headers without revoking the legitimate session.
    for (const badOrigin of ['https://evil.example', 'http://localhost:3001', 'null', '']) {
      const res = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Origin', badOrigin)
        .set('Cookie', cookie);
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    }

    // Reject missing Origin combined with disallowed Referer or cross-site Sec-Fetch-Site.
    const badReferer = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Referer', 'https://evil.example/csrf.html')
      .set('Cookie', cookie);
    expect(badReferer.status).toBe(403);
    expect(badReferer.body.error.code).toBe('FORBIDDEN');

    const crossSite = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Sec-Fetch-Site', 'cross-site')
      .set('Cookie', cookie);
    expect(crossSite.status).toBe(403);
    expect(crossSite.body.error.code).toBe('FORBIDDEN');

    // Forged requests must not have consumed or revoked the user's token.
    const intactRow = await prisma.refreshToken.findUniqueOrThrow({
      where: { tokenHash },
    });
    expect(intactRow.revokedAt).toBeNull();

    // Valid allowlisted Origin matching CORS_ORIGIN succeeds.
    const allowedOriginRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', 'http://localhost:3000')
      .set('Cookie', cookie);
    expect(allowedOriginRes.status).toBe(200);
    const rotatedCookie = allowedOriginRes.headers['set-cookie'][0]!;

    // Non-browser client policy: request without Origin, Referer, or cross-site Sec-Fetch-Site succeeds.
    const nonBrowserRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', rotatedCookie);
    expect(nonBrowserRes.status).toBe(200);
  });

  it('returns 409 IDEMPOTENCY_RESULT_EXPIRED without revoking family or touching cookies on delayed stale replay, while enforcing reuse and inactive accounts', async () => {
    const { email, password } = await createPatient();

    // Test A + B: Delayed retry after subsequent rotation vs different-key reuse.
    const sessionA = await request(app).post('/api/v1/auth/login').send({
      identifier: email,
      password,
    });
    const sessionOther = await request(app).post('/api/v1/auth/login').send({
      identifier: email,
      password,
    });

    const r0Cookie = sessionA.headers['set-cookie'][0]!;
    const otherCookie = sessionOther.headers['set-cookie'][0]!;
    const keyA = randomUUID();
    const keyB = randomUUID();
    const keyC = randomUUID();

    // 1. Rotate R0 -> R1 using key A.
    const rot1 = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', r0Cookie)
      .set('Idempotency-Key', keyA);
    expect(rot1.status).toBe(200);
    const r1Cookie = rot1.headers['set-cookie'][0]!;

    // 2. Rotate R1 -> R2 using key B.
    const rot2 = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', r1Cookie)
      .set('Idempotency-Key', keyB);
    expect(rot2.status).toBe(200);
    const r2Cookie = rot2.headers['set-cookie'][0]!;
    const r2RowBefore = await prisma.refreshToken.findUniqueOrThrow({
      where: { tokenHash: hashRefreshToken(extractRefreshTokenValue(r2Cookie)) },
    });

    // 3. Delayed retry of R0 using key A must return 409 IDEMPOTENCY_RESULT_EXPIRED without Set-Cookie or family revocation.
    const staleReplay = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', r0Cookie)
      .set('Idempotency-Key', keyA);
    expect(staleReplay.status).toBe(409);
    expect(staleReplay.body.error.code).toBe('IDEMPOTENCY_RESULT_EXPIRED');
    expect(staleReplay.headers['set-cookie']).toBeUndefined();

    const r2RowAfter = await prisma.refreshToken.findUniqueOrThrow({
      where: { id: r2RowBefore.id },
    });
    expect(r2RowAfter.revokedAt).toBeNull();
    expect(
      await prisma.auditLog.findFirst({
        where: { action: 'auth.refresh.idempotency_stale_replay' },
      }),
    ).not.toBeNull();
    expect(
      await prisma.auditLog.findFirst({ where: { action: 'auth.refresh.reuse' } }),
    ).toBeNull();

    // 4. R2 remains valid and rotates to R3.
    const rot3 = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', r2Cookie)
      .set('Idempotency-Key', randomUUID());
    expect(rot3.status).toBe(200);
    const r3Cookie = rot3.headers['set-cookie'][0]!;

    // 5. Retrying R0 with DIFFERENT key C triggers confirmed family-scoped reuse (401 REFRESH_TOKEN_REUSE).
    const differentKeyReuse = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', r0Cookie)
      .set('Idempotency-Key', keyC);
    expect(differentKeyReuse.status).toBe(401);
    expect(differentKeyReuse.body.error.code).toBe('REFRESH_TOKEN_REUSE');

    const r3AfterReuse = await prisma.refreshToken.findUniqueOrThrow({
      where: { tokenHash: hashRefreshToken(extractRefreshTokenValue(r3Cookie)) },
    });
    expect(r3AfterReuse.revokedAt).not.toBeNull();

    // Unrelated second family stays active.
    const otherRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', otherCookie)
      .set('Idempotency-Key', randomUUID());
    expect(otherRes.status).toBe(200);

    // Test C: Expired idempotency record falls back to strict reuse detection.
    const expLogin = await request(app).post('/api/v1/auth/login').send({
      identifier: email,
      password,
    });
    const expCookie0 = expLogin.headers['set-cookie'][0]!;
    const expKey = randomUUID();
    const expRot1 = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', expCookie0)
      .set('Idempotency-Key', expKey);
    expect(expRot1.status).toBe(200);
    await prisma.$executeRawUnsafe(
      `UPDATE "refresh_token_idempotency" SET "expiresAt" = NOW() - interval '1 minute' WHERE "requestId" = $1`,
      expKey,
    );
    const expRetry = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', expCookie0)
      .set('Idempotency-Key', expKey);
    expect(expRetry.status).toBe(401);
    expect(expRetry.body.error.code).toBe('REFRESH_TOKEN_REUSE');

    // Test D: Missing replacement row produces non-destructive stale replay (409) without revoking R2.
    const missingLogin = await request(app).post('/api/v1/auth/login').send({
      identifier: email,
      password,
    });
    const m0Cookie = missingLogin.headers['set-cookie'][0]!;
    const mKeyA = randomUUID();
    const mRot1 = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', m0Cookie)
      .set('Idempotency-Key', mKeyA);
    expect(mRot1.status).toBe(200);
    const m1Raw = extractRefreshTokenValue(mRot1.headers['set-cookie'][0]!);
    const m1Row = await prisma.refreshToken.findUniqueOrThrow({
      where: { tokenHash: hashRefreshToken(m1Raw) },
    });
    const mRot2 = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', mRot1.headers['set-cookie'][0]!)
      .set('Idempotency-Key', randomUUID());
    expect(mRot2.status).toBe(200);
    const m2Cookie = mRot2.headers['set-cookie'][0]!;

    await prisma.refreshToken.delete({ where: { id: m1Row.id } });

    const missingReplay = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', m0Cookie)
      .set('Idempotency-Key', mKeyA);
    expect(missingReplay.status).toBe(409);
    expect(missingReplay.body.error.code).toBe('IDEMPOTENCY_RESULT_EXPIRED');
    expect(missingReplay.headers['set-cookie']).toBeUndefined();

    const m2StillValid = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', m2Cookie)
      .set('Idempotency-Key', randomUUID());
    expect(m2StillValid.status).toBe(200);

    // Test E: Stale replay cannot restore a session for a suspended or deactivated account.
    for (const inactiveStatus of [AccountStatus.SUSPENDED, AccountStatus.DEACTIVATED]) {
      const inactiveEmail = `stale-inactive-${inactiveStatus.toLowerCase()}-${Date.now()}@tenabridge.test`;
      await createPatient(inactiveEmail, password);
      const inactLogin = await request(app).post('/api/v1/auth/login').send({
        identifier: inactiveEmail,
        password,
      });
      const userId = inactLogin.body.data.user.id as string;
      const c0 = inactLogin.headers['set-cookie'][0]!;
      const kA = randomUUID();
      const rotOne = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', c0)
        .set('Idempotency-Key', kA);
      expect(rotOne.status).toBe(200);
      const rotTwo = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', rotOne.headers['set-cookie'][0]!)
        .set('Idempotency-Key', randomUUID());
      expect(rotTwo.status).toBe(200);
      const c2Hash = hashRefreshToken(extractRefreshTokenValue(rotTwo.headers['set-cookie'][0]!));

      await prisma.user.update({
        where: { id: userId },
        data: { status: inactiveStatus },
      });

      const staleInactiveRetry = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', c0)
        .set('Idempotency-Key', kA);
      expect(staleInactiveRetry.status).toBe(403);
      expect(staleInactiveRetry.body.error.code).toBe('ACCOUNT_INACTIVE');
      expect(staleInactiveRetry.headers['set-cookie'][0]).toContain('refreshToken=;');

      const revokedC2 = await prisma.refreshToken.findUniqueOrThrow({
        where: { tokenHash: c2Hash },
      });
      expect(revokedC2.revokedAt).not.toBeNull();
    }
  });

  it('maps only refresh_token_idempotency.requestId unique violations to 409 IDEMPOTENCY_CONFLICT and propagates unrelated unique errors', async () => {
    const { email, password } = await createPatient();

    // 1. Concurrent requests with the same Idempotency-Key across distinct active tokens must reject one with 409 IDEMPOTENCY_CONFLICT.
    const sess1 = await request(app).post('/api/v1/auth/login').send({
      identifier: email,
      password,
    });
    const sess2 = await request(app).post('/api/v1/auth/login').send({
      identifier: email,
      password,
    });
    const cookie1 = sess1.headers['set-cookie'][0]!;
    const cookie2 = sess2.headers['set-cookie'][0]!;
    const sharedKey = randomUUID();

    const server = app.listen(0);
    try {
      const { port } = server.address() as AddressInfo;
      const baseUrl = `http://127.0.0.1:${port}`;
      const [res1, res2] = await Promise.all([
        fetch(`${baseUrl}/api/v1/auth/refresh`, {
          method: 'POST',
          headers: {
            Cookie: extractCookiePair(cookie1),
            'Idempotency-Key': sharedKey,
          },
        }),
        fetch(`${baseUrl}/api/v1/auth/refresh`, {
          method: 'POST',
          headers: {
            Cookie: extractCookiePair(cookie2),
            'Idempotency-Key': sharedKey,
          },
        }),
      ]);

      const responses = [res1, res2];
      const winner = responses.find((r) => r.status === 200);
      const loser = responses.find((r) => r.status !== 200);
      expect(winner).toBeDefined();
      expect(loser).toBeDefined();
      expect(loser!.status).toBe(409);
      const loserBody = (await loser!.json()) as { error: { code: string } };
      expect(loserBody.error.code).toBe('IDEMPOTENCY_CONFLICT');

      // Ensure the unconsumed losing session can still refresh cleanly with its own key.
      const winnerRaw = extractRefreshTokenValue(winner!.headers.get('set-cookie')!);
      const losingCookie =
        (await prisma.refreshToken.findUnique({
          where: { tokenHash: hashRefreshToken(extractRefreshTokenValue(cookie1)) },
        }))?.replacedById !== null
          ? cookie2
          : cookie1;
      expect(winnerRaw).toBeTruthy();

      const recoveredOther = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', losingCookie)
        .set('Idempotency-Key', randomUUID());
      expect(recoveredOther.status).toBe(200);
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve())),
      );
    }

    // 2. Real PostgreSQL unique violation on a DIFFERENT constraint during refresh must NOT map to IDEMPOTENCY_CONFLICT.
    const isolateEmail = `unrelated-uniq-${Date.now()}@tenabridge.test`;
    await createPatient(isolateEmail, password);
    const isoLogin = await request(app).post('/api/v1/auth/login').send({
      identifier: isolateEmail,
      password,
    });
    const r0Cookie = isoLogin.headers['set-cookie'][0]!;
    const userId = isoLogin.body.data.user.id as string;

    const r1Res = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', r0Cookie)
      .set('Idempotency-Key', randomUUID());
    expect(r1Res.status).toBe(200);
    const r1Cookie = r1Res.headers['set-cookie'][0]!;
    const r1Hash = hashRefreshToken(extractRefreshTokenValue(r1Cookie));

    await prisma.$executeRawUnsafe(`
      CREATE UNIQUE INDEX "refresh_token_idempotency_test_family_key"
      ON "refresh_token_idempotency"("familyId");
    `);

    try {
      const unrelatedUniqueRes = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', r1Cookie)
        .set('Idempotency-Key', randomUUID());
      expect(unrelatedUniqueRes.status).toBe(500);
      expect(unrelatedUniqueRes.body.error.code).toBe('INTERNAL_ERROR');

      const r1Intact = await prisma.refreshToken.findUniqueOrThrow({
        where: { tokenHash: r1Hash },
      });
      expect(r1Intact.revokedAt).toBeNull();
    } finally {
      await prisma.$executeRawUnsafe(
        'DROP INDEX IF EXISTS "refresh_token_idempotency_test_family_key";',
      );
    }

    // 3. Direct classification check against actual @prisma/adapter-pg P2002 and raw 23505 errors.
    const dupReqId = randomUUID();
    const r1Row = await prisma.refreshToken.findUniqueOrThrow({
      where: { tokenHash: r1Hash },
    });
    await prisma.refreshTokenIdempotency.create({
      data: {
        id: randomUUID(),
        requestId: dupReqId,
        userId,
        familyId: r1Row.familyId,
        consumedTokenHash: `probe-hash-${Date.now()}`,
        replacementTokenId: r1Row.id,
        encryptedReplacementToken: 'v1:probe:tag:cipher',
        replacementExpiresAt: new Date(Date.now() + 60_000),
        expiresAt: new Date(Date.now() + 60_000),
      },
    });

    let capturedPrismaReqIdError: unknown;
    try {
      await prisma.refreshTokenIdempotency.create({
        data: {
          id: randomUUID(),
          requestId: dupReqId,
          userId,
          familyId: r1Row.familyId,
          consumedTokenHash: `probe-hash-2-${Date.now()}`,
          replacementTokenId: r1Row.id,
          encryptedReplacementToken: 'v1:probe:tag:cipher',
          replacementExpiresAt: new Date(Date.now() + 60_000),
          expiresAt: new Date(Date.now() + 60_000),
        },
      });
    } catch (error) {
      capturedPrismaReqIdError = error;
    }
    expect(isUniqueRequestIdViolation(capturedPrismaReqIdError)).toBe(true);

    let capturedRawReqIdError: unknown;
    try {
      await prisma.$executeRaw(
        Prisma.sql`
          INSERT INTO "refresh_token_idempotency" (
            "id", "requestId", "userId", "familyId", "consumedTokenHash",
            "replacementTokenId", "encryptedReplacementToken", "replacementExpiresAt", "expiresAt"
          ) VALUES (
            ${randomUUID()}::uuid, ${dupReqId}, ${userId}::uuid, ${r1Row.familyId}::uuid,
            ${`probe-hash-3-${Date.now()}`}, ${r1Row.id}::uuid, 'v1:probe:tag:cipher', NOW(), NOW()
          )
        `,
      );
    } catch (error) {
      capturedRawReqIdError = error;
    }
    expect(isUniqueRequestIdViolation(capturedRawReqIdError)).toBe(true);

    let capturedTokenHashError: unknown;
    try {
      await prisma.refreshToken.create({
        data: {
          id: randomUUID(),
          userId,
          familyId: r1Row.familyId,
          tokenHash: r1Hash,
          expiresAt: new Date(Date.now() + 60_000),
        },
      });
    } catch (error) {
      capturedTokenHashError = error;
    }
    expect(isUniqueRequestIdViolation(capturedTokenHashError)).toBe(false);

    let capturedEmailError: unknown;
    try {
      await prisma.user.create({
        data: {
          email: isolateEmail,
          passwordHash: 'test',
          firstName: 'Dup',
          lastName: 'User',
          role: Role.PATIENT,
        },
      });
    } catch (error) {
      capturedEmailError = error;
    }
    expect(isUniqueRequestIdViolation(capturedEmailError)).toBe(false);
    expect(isUniqueRequestIdViolation({ code: 'P2002' })).toBe(false);
  });
});
