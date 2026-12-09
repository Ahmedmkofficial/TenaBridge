import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import {
  AccountStatus,
  MedicineForm,
  Role,
  VerificationStatus,
} from '@prisma/client';
import { createApp } from '../../src/app.js';
import { prisma } from '../../src/db/client.js';

const app = createApp();
const secret = 'tenabridge-test-access-secret-at-least-32-characters';

function token(userId: string, role: Role, status: AccountStatus): string {
  return jwt.sign(
    { sub: userId, role, status },
    process.env.JWT_ACCESS_SECRET ?? secret,
    { expiresIn: 900 },
  );
}

async function clearInventoryData(): Promise<void> {
  await prisma.stockMovement.deleteMany();
  await prisma.reservation.deleteMany();
  await prisma.pharmacyInventory.deleteMany();
  await prisma.pharmacistProfile.deleteMany();
  await prisma.patientProfile.deleteMany();
  await prisma.refreshToken.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.user.deleteMany();
  await prisma.medicine.deleteMany();
  await prisma.pharmacy.deleteMany();
}

beforeAll(clearInventoryData);
beforeEach(clearInventoryData);

describe('search and stock API', () => {
  it('matches metformin and sorts offers by price', async () => {
    const medicine = await prisma.medicine.create({
      data: {
        genericName: 'Metformin',
        brandName: 'Glucophage',
        strength: '500 mg',
        form: MedicineForm.TABLET,
        requiresPrescription: false,
        localizedNames: { am: 'ሜትፎርሚን' },
      },
    });
    const pharmacyA = await prisma.pharmacy.create({
      data: {
        name: 'A Pharmacy',
        licenseNumber: `A-${Date.now()}`,
        subCity: 'Bole',
        address: 'Bole',
        latitude: 9.0068,
        longitude: 38.7805,
        phone: '+251911111111',
        verificationStatus: VerificationStatus.VERIFIED,
      },
    });
    const pharmacyB = await prisma.pharmacy.create({
      data: {
        name: 'B Pharmacy',
        licenseNumber: `B-${Date.now()}`,
        subCity: 'Arada',
        address: 'Arada',
        latitude: 9.0353,
        longitude: 38.752,
        phone: '+251922222222',
        verificationStatus: VerificationStatus.VERIFIED,
      },
    });
    await prisma.pharmacyInventory.createMany({
      data: [
        { pharmacyId: pharmacyA.id, medicineId: medicine.id, quantityTotal: 20, quantityReserved: 2, price: '80.50', isListed: true },
        { pharmacyId: pharmacyB.id, medicineId: medicine.id, quantityTotal: 12, quantityReserved: 0, price: '65.00', isListed: true },
      ],
    });

    const response = await request(app)
      .get('/api/v1/medicines/search')
      .query({ q: 'metformin', sort: 'price', subCity: 'Bole', lat: 9.0068, lng: 38.7805 });

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(1);
    expect(response.body.data[0].medicine.genericName).toBe('Metformin');
    expect(response.body.data[0].quantityAvailable).toBe(18);

    const sorted = await request(app)
      .get('/api/v1/medicines/search')
      .query({ q: 'metformin', sort: 'price' });
    expect(sorted.status).toBe(200);
    expect(sorted.body.data.map((offer: { price: string }) => Number(offer.price))).toEqual([65, 80.5]);
  });

  it('rejects patient access to pharmacy inventory', async () => {
    const patient = await prisma.user.create({
      data: {
        email: `patient-${Date.now()}@tenabridge.test`,
        passwordHash: 'test',
        firstName: 'Test',
        lastName: 'Patient',
        role: Role.PATIENT,
        status: AccountStatus.ACTIVE,
      },
    });
    await prisma.patientProfile.create({ data: { userId: patient.id } });

    const response = await request(app)
      .get('/api/v1/pharmacy/inventory')
      .set('Authorization', `Bearer ${token(patient.id, Role.PATIENT, AccountStatus.ACTIVE)}`);

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
  });

  it('limits a pharmacist to their own pharmacy and writes stock movements', async () => {
    const pharmacyA = await prisma.pharmacy.create({
      data: {
        name: 'A',
        licenseNumber: `PHARM-A-${Date.now()}`,
        subCity: 'Bole',
        address: 'A',
        latitude: 9,
        longitude: 38,
        phone: '+251911111111',
        verificationStatus: VerificationStatus.VERIFIED,
      },
    });
    const pharmacyB = await prisma.pharmacy.create({
      data: {
        name: 'B',
        licenseNumber: `PHARM-B-${Date.now()}`,
        subCity: 'Arada',
        address: 'B',
        latitude: 9.1,
        longitude: 38.1,
        phone: '+251922222222',
        verificationStatus: VerificationStatus.VERIFIED,
      },
    });
    const pharmacistA = await prisma.user.create({
      data: {
        email: `pharmacist-a-${Date.now()}@tenabridge.test`,
        passwordHash: 'test',
        firstName: 'A',
        lastName: 'Pharmacist',
        role: Role.PHARMACIST,
        status: AccountStatus.ACTIVE,
      },
    });
    await prisma.pharmacistProfile.create({
      data: { userId: pharmacistA.id, pharmacyId: pharmacyA.id, isOwner: true },
    });
    const medicine = await prisma.medicine.create({
      data: {
        genericName: `Medicine-${Date.now()}`,
        brandName: null,
        strength: '10 mg',
        form: MedicineForm.TABLET,
      },
    });
    await prisma.pharmacyInventory.create({
      data: {
        pharmacyId: pharmacyB.id,
        medicineId: medicine.id,
        quantityTotal: 10,
        quantityReserved: 2,
        price: '20.00',
      },
    });

    const access = token(pharmacistA.id, Role.PHARMACIST, AccountStatus.ACTIVE);
    const cross = await request(app)
      .post(`/api/v1/pharmacy/inventory/${medicine.id}/adjust`)
      .set('Authorization', `Bearer ${access}`)
      .send({ quantityTotal: 5, reason: 'Correct opening count' });

    expect(cross.status).toBe(404);

    const listed = await request(app)
      .put('/api/v1/pharmacy/inventory')
      .set('Authorization', `Bearer ${access}`)
      .send({
        medicineId: medicine.id,
        quantityTotal: 15,
        price: '18.50',
        isListed: true,
        movementType: 'RESTOCK',
        note: 'Morning restock',
      });
    expect(listed.status).toBe(200);

    const restocked = await request(app)
      .post(`/api/v1/pharmacy/inventory/${medicine.id}/restock`)
      .set('Authorization', `Bearer ${access}`)
      .send({ quantity: 5, reason: 'Supplier delivery' });
    expect(restocked.status).toBe(200);
    expect(restocked.body.data.quantityTotal).toBe(20);
    expect(await prisma.stockMovement.count()).toBe(2);
  });

  it('rejects dropping stock below reserved and requires restock reasons', async () => {
    const pharmacy = await prisma.pharmacy.create({
      data: {
        name: 'Constraint',
        licenseNumber: `CON-${Date.now()}`,
        subCity: 'Bole',
        address: 'Bole',
        latitude: 9,
        longitude: 38,
        phone: '+251933333333',
        verificationStatus: VerificationStatus.VERIFIED,
      },
    });
    const pharmacist = await prisma.user.create({
      data: {
        email: `constraint-${Date.now()}@tenabridge.test`,
        passwordHash: 'test',
        firstName: 'Constraint',
        lastName: 'Pharmacist',
        role: Role.PHARMACIST,
        status: AccountStatus.ACTIVE,
      },
    });
    await prisma.pharmacistProfile.create({
      data: { userId: pharmacist.id, pharmacyId: pharmacy.id, isOwner: true },
    });
    const medicine = await prisma.medicine.create({
      data: { genericName: `Constraint-${Date.now()}`, brandName: null, strength: '5 mg', form: MedicineForm.TABLET },
    });
    await prisma.pharmacyInventory.create({
      data: { pharmacyId: pharmacy.id, medicineId: medicine.id, quantityTotal: 10, quantityReserved: 4, price: '10.00' },
    });
    const access = token(pharmacist.id, Role.PHARMACIST, AccountStatus.ACTIVE);

    const adjustment = await request(app)
      .post(`/api/v1/pharmacy/inventory/${medicine.id}/adjust`)
      .set('Authorization', `Bearer ${access}`)
      .send({ quantityTotal: 2, reason: 'Correction' });
    expect(adjustment.status).toBe(409);
    expect(adjustment.body.error.code).toBe('STOCK_RESERVED');

    const missingReason = await request(app)
      .post(`/api/v1/pharmacy/inventory/${medicine.id}/restock`)
      .set('Authorization', `Bearer ${access}`)
      .send({ quantity: 5 });
    expect(missingReason.status).toBe(400);
  });
});
