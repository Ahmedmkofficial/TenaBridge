import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import * as argon2 from 'argon2';
import { AccountStatus, Role } from '@prisma/client';
import { createApp } from '../../src/app.js';
import { prisma } from '../../src/db/client.js';

const app = createApp();

async function clearAuthData(): Promise<void> {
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
});
