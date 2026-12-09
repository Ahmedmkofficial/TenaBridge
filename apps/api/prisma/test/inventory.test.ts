import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import {
  AccountStatus,
  MedicineForm,
  Role,
  StockMovementType,
  VerificationStatus,
} from '@prisma/client';
import { createApp } from '../../src/app.js';
import { prisma } from '../../src/db/client.js';
import { signAccessToken } from '../../src/modules/auth/auth.service.js';
import { restockInventory, upsertInventory } from '../../src/modules/inventory/inventory.service.js';

const app = createApp();
const secret = 'tenabridge-test-access-secret-at-least-32-characters';

function token(userId: string, role: Role, status: AccountStatus): string {
  return signAccessToken(
    { sub: userId, role, status },
    process.env.JWT_ACCESS_SECRET ?? secret,
  ).accessToken;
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

  it('rejects invalid price, negative stock, and malformed medicine IDs', async () => {
    const pharmacy = await prisma.pharmacy.create({
      data: {
        name: 'Validation Pharmacy',
        licenseNumber: `VAL-${Date.now()}`,
        subCity: 'Bole',
        address: 'Bole',
        latitude: 9,
        longitude: 38,
        phone: '+251944444444',
        verificationStatus: VerificationStatus.VERIFIED,
      },
    });
    const pharmacist = await prisma.user.create({
      data: {
        email: `val-${Date.now()}@tenabridge.test`,
        passwordHash: 'test',
        firstName: 'Val',
        lastName: 'Pharmacist',
        role: Role.PHARMACIST,
        status: AccountStatus.ACTIVE,
      },
    });
    await prisma.pharmacistProfile.create({
      data: { userId: pharmacist.id, pharmacyId: pharmacy.id, isOwner: true },
    });
    const medicine = await prisma.medicine.create({
      data: {
        genericName: `Validation-${Date.now()}`,
        brandName: null,
        strength: '25 mg',
        form: MedicineForm.TABLET,
      },
    });
    const access = token(pharmacist.id, Role.PHARMACIST, AccountStatus.ACTIVE);

    const negPrice = await request(app)
      .put(`/api/v1/pharmacy/inventory/${medicine.id}`)
      .set('Authorization', `Bearer ${access}`)
      .send({ quantityTotal: 10, price: '-5.00', isListed: true });
    expect(negPrice.status).toBe(400);
    expect(negPrice.body.error.code).toBe('VALIDATION_ERROR');

    const malformedPrice = await request(app)
      .put(`/api/v1/pharmacy/inventory/${medicine.id}`)
      .set('Authorization', `Bearer ${access}`)
      .send({ quantityTotal: 10, price: 'abc', isListed: true });
    expect(malformedPrice.status).toBe(400);
    expect(malformedPrice.body.error.code).toBe('VALIDATION_ERROR');

    const negStock = await request(app)
      .put(`/api/v1/pharmacy/inventory/${medicine.id}`)
      .set('Authorization', `Bearer ${access}`)
      .send({ quantityTotal: -3, price: '12.50', isListed: true });
    expect(negStock.status).toBe(400);
    expect(negStock.body.error.code).toBe('VALIDATION_ERROR');

    const badUuid = await request(app)
      .put('/api/v1/pharmacy/inventory/not-a-uuid')
      .set('Authorization', `Bearer ${access}`)
      .send({ quantityTotal: 10, price: '12.50', isListed: true });
    expect(badUuid.status).toBe(400);
    expect(badUuid.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('isolates pharmacy inventory retrieval and reflects pharmacist price updates in search', async () => {
    const pharmacyA = await prisma.pharmacy.create({
      data: {
        name: 'Alpha Pharmacy',
        licenseNumber: `ALPHA-${Date.now()}`,
        subCity: 'Bole',
        address: 'Bole Road',
        latitude: 9.01,
        longitude: 38.78,
        phone: '+251911111112',
        verificationStatus: VerificationStatus.VERIFIED,
      },
    });
    const pharmacyB = await prisma.pharmacy.create({
      data: {
        name: 'Beta Pharmacy',
        licenseNumber: `BETA-${Date.now()}`,
        subCity: 'Arada',
        address: 'Churchill Ave',
        latitude: 9.03,
        longitude: 38.75,
        phone: '+251922222223',
        verificationStatus: VerificationStatus.VERIFIED,
      },
    });
    const pharmacistA = await prisma.user.create({
      data: {
        email: `alpha-${Date.now()}@tenabridge.test`,
        passwordHash: 'test',
        firstName: 'Alpha',
        lastName: 'User',
        role: Role.PHARMACIST,
        status: AccountStatus.ACTIVE,
      },
    });
    const pharmacistB = await prisma.user.create({
      data: {
        email: `beta-${Date.now()}@tenabridge.test`,
        passwordHash: 'test',
        firstName: 'Beta',
        lastName: 'User',
        role: Role.PHARMACIST,
        status: AccountStatus.ACTIVE,
      },
    });
    await prisma.pharmacistProfile.createMany({
      data: [
        { userId: pharmacistA.id, pharmacyId: pharmacyA.id, isOwner: true },
        { userId: pharmacistB.id, pharmacyId: pharmacyB.id, isOwner: true },
      ],
    });
    const medicine = await prisma.medicine.create({
      data: {
        genericName: 'Metformin',
        brandName: 'Glucophage',
        strength: '850 mg',
        form: MedicineForm.TABLET,
      },
    });
    const rowA = await prisma.pharmacyInventory.create({
      data: {
        pharmacyId: pharmacyA.id,
        medicineId: medicine.id,
        quantityTotal: 15,
        quantityReserved: 0,
        price: '90.00',
        isListed: true,
      },
    });

    const tokenA = token(pharmacistA.id, Role.PHARMACIST, AccountStatus.ACTIVE);
    const tokenB = token(pharmacistB.id, Role.PHARMACIST, AccountStatus.ACTIVE);

    // Pharmacist B cannot see Pharmacy A's inventory
    const listB = await request(app)
      .get('/api/v1/pharmacy/inventory')
      .set('Authorization', `Bearer ${tokenB}`);
    expect(listB.status).toBe(200);
    expect(listB.body.data).toHaveLength(0);

    // Pharmacist B updating the same medicineId only affects Pharmacy B, leaving Pharmacy A untouched
    const updateB = await request(app)
      .put(`/api/v1/pharmacy/inventory/${medicine.id}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ quantityTotal: 8, price: '44.50', isListed: true });
    expect(updateB.status).toBe(200);
    expect(updateB.body.data.pharmacyId).toBe(pharmacyB.id);

    const unchangedA = await prisma.pharmacyInventory.findUniqueOrThrow({ where: { id: rowA.id } });
    expect(unchangedA.price.toFixed(2)).toBe('90.00');
    expect(unchangedA.quantityTotal).toBe(15);

    // Pharmacist A updates their price and stock, and patient search reflects it immediately
    const updateA = await request(app)
      .put(`/api/v1/pharmacy/inventory/${medicine.id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ quantityTotal: 30, price: '39.75', isListed: true });
    expect(updateA.status).toBe(200);

    const search = await request(app)
      .get('/api/v1/medicines/search')
      .query({ q: 'metformin', sort: 'price' });
    expect(search.status).toBe(200);
    expect(search.body.data[0].pharmacy.id).toBe(pharmacyA.id);
    expect(search.body.data[0].price).toBe('39.75');
    expect(search.body.data[0].quantityAvailable).toBe(30);
  });

  async function setupConcurrencyFixture(initial?: {
    quantityTotal: number;
    quantityReserved: number;
    price: string;
  }) {
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const pharmacy = await prisma.pharmacy.create({
      data: {
        name: `Concurrency Pharmacy ${suffix}`,
        licenseNumber: `CONC-${suffix}`,
        subCity: 'Bole',
        address: 'Bole',
        latitude: 9.0,
        longitude: 38.78,
        phone: '+251911000099',
        verificationStatus: VerificationStatus.VERIFIED,
      },
    });
    const pharmacist = await prisma.user.create({
      data: {
        email: `conc-${suffix}@tenabridge.test`,
        passwordHash: 'test',
        firstName: 'Conc',
        lastName: 'Pharmacist',
        role: Role.PHARMACIST,
        status: AccountStatus.ACTIVE,
      },
    });
    await prisma.pharmacistProfile.create({
      data: { userId: pharmacist.id, pharmacyId: pharmacy.id, isOwner: true },
    });
    const medicine = await prisma.medicine.create({
      data: {
        genericName: `ConcurrentMed-${suffix}`,
        brandName: null,
        strength: '50 mg',
        form: MedicineForm.TABLET,
      },
    });
    const inventory = initial
      ? await prisma.pharmacyInventory.create({
          data: {
            pharmacyId: pharmacy.id,
            medicineId: medicine.id,
            quantityTotal: initial.quantityTotal,
            quantityReserved: initial.quantityReserved,
            price: initial.price,
            isListed: true,
          },
        })
      : null;

    return {
      pharmacy,
      pharmacist,
      medicine,
      inventory,
      access: token(pharmacist.id, Role.PHARMACIST, AccountStatus.ACTIVE),
    };
  }

  it('Test A: serializes concurrent restocks without losing increments or ledger deltas', async () => {
    const { medicine, inventory, access } = await setupConcurrencyFixture({
      quantityTotal: 10,
      quantityReserved: 0,
      price: '20.00',
    });

    const [resA, resB] = await Promise.all([
      request(app)
        .post(`/api/v1/pharmacy/inventory/${medicine.id}/restock`)
        .set('Authorization', `Bearer ${access}`)
        .send({ quantity: 5, reason: 'Delivery batch A' }),
      request(app)
        .post(`/api/v1/pharmacy/inventory/${medicine.id}/restock`)
        .set('Authorization', `Bearer ${access}`)
        .send({ quantity: 5, reason: 'Delivery batch B' }),
    ]);

    expect(resA.status).toBe(200);
    expect(resB.status).toBe(200);

    const finalInventory = await prisma.pharmacyInventory.findUniqueOrThrow({
      where: { id: inventory!.id },
    });
    expect(finalInventory.quantityTotal).toBe(20);

    const movements = await prisma.stockMovement.findMany({
      where: { inventoryId: inventory!.id },
      orderBy: { id: 'asc' },
    });
    expect(movements).toHaveLength(2);
    expect(movements.every((m) => m.type === StockMovementType.RESTOCK)).toBe(true);
    expect(movements.every((m) => m.totalDelta === 5)).toBe(true);
  });

  it('Test B: enforces reserved-stock invariant across concurrent adjustments and skips failed movement rows', async () => {
    const { medicine, inventory, access } = await setupConcurrencyFixture({
      quantityTotal: 10,
      quantityReserved: 4,
      price: '35.00',
    });

    const [invalidAdj, validAdj] = await Promise.all([
      request(app)
        .post(`/api/v1/pharmacy/inventory/${medicine.id}/adjust`)
        .set('Authorization', `Bearer ${access}`)
        .send({ quantityTotal: 2, reason: 'Invalid drop below reserved' }),
      request(app)
        .post(`/api/v1/pharmacy/inventory/${medicine.id}/adjust`)
        .set('Authorization', `Bearer ${access}`)
        .send({ quantityTotal: 8, reason: 'Valid recount' }),
    ]);

    expect(invalidAdj.status).toBe(409);
    expect(invalidAdj.body.error.code).toBe('STOCK_RESERVED');

    expect(validAdj.status).toBe(200);
    expect(validAdj.body.data.quantityTotal).toBe(8);

    const finalInventory = await prisma.pharmacyInventory.findUniqueOrThrow({
      where: { id: inventory!.id },
    });
    expect(finalInventory.quantityReserved).toBeLessThanOrEqual(finalInventory.quantityTotal);
    expect(finalInventory.quantityTotal).toBe(8);

    const movements = await prisma.stockMovement.findMany({
      where: { inventoryId: inventory!.id },
    });
    expect(movements).toHaveLength(1);
    expect(movements[0]!.type).toBe(StockMovementType.ADJUSTMENT);
    expect(movements[0]!.totalDelta).toBe(-2);
  });

  it('Test C: handles simultaneous first-time inventory creation safely with consistent ledger deltas', async () => {
    const { pharmacy, medicine, access } = await setupConcurrencyFixture();

    const [res1, res2] = await Promise.all([
      request(app)
        .put(`/api/v1/pharmacy/inventory/${medicine.id}`)
        .set('Authorization', `Bearer ${access}`)
        .send({
          quantityTotal: 12,
          price: '25.00',
          isListed: true,
          movementType: 'RESTOCK',
          note: 'Initial batch 1',
        }),
      request(app)
        .put(`/api/v1/pharmacy/inventory/${medicine.id}`)
        .set('Authorization', `Bearer ${access}`)
        .send({
          quantityTotal: 18,
          price: '27.50',
          isListed: true,
          movementType: 'ADJUSTMENT',
          note: 'Initial batch 2',
        }),
    ]);

    expect(res1.status).toBe(200);
    expect(res2.status).toBe(200);

    const rows = await prisma.pharmacyInventory.findMany({
      where: { pharmacyId: pharmacy.id, medicineId: medicine.id },
    });
    expect(rows).toHaveLength(1);
    const created = rows[0]!;

    const movements = await prisma.stockMovement.findMany({
      where: { inventoryId: created.id },
      orderBy: { id: 'asc' },
    });
    expect(movements).toHaveLength(2);
    const deltaSum = movements.reduce((sum, item) => sum + item.totalDelta, 0);
    expect(deltaSum).toBe(created.quantityTotal);
  });

  it('Test D: serializes concurrent upsert and restock consistently with movement history', async () => {
    const { medicine, inventory, access } = await setupConcurrencyFixture({
      quantityTotal: 10,
      quantityReserved: 0,
      price: '20.00',
    });

    const [upsertRes, restockRes] = await Promise.all([
      request(app)
        .put(`/api/v1/pharmacy/inventory/${medicine.id}`)
        .set('Authorization', `Bearer ${access}`)
        .send({
          quantityTotal: 15,
          price: '22.00',
          isListed: true,
          movementType: 'ADJUSTMENT',
          note: 'Concurrent upsert',
        }),
      request(app)
        .post(`/api/v1/pharmacy/inventory/${medicine.id}/restock`)
        .set('Authorization', `Bearer ${access}`)
        .send({ quantity: 5, reason: 'Concurrent restock' }),
    ]);

    expect(upsertRes.status).toBe(200);
    expect(restockRes.status).toBe(200);

    const finalInventory = await prisma.pharmacyInventory.findUniqueOrThrow({
      where: { id: inventory!.id },
    });
    const movements = await prisma.stockMovement.findMany({
      where: { inventoryId: inventory!.id },
      orderBy: { id: 'asc' },
    });
    expect(movements).toHaveLength(2);

    const deltaSum = movements.reduce((sum, item) => sum + item.totalDelta, 0);
    expect(10 + deltaSum).toBe(finalInventory.quantityTotal);
    expect([15, 20]).toContain(finalInventory.quantityTotal);
  });

  it('Test E: rolls back inventory changes completely when movement insertion or DB constraints fail', async () => {
    const { pharmacist, medicine, inventory, access } = await setupConcurrencyFixture({
      quantityTotal: 10,
      quantityReserved: 0,
      price: '15.00',
    });

    await prisma.$executeRawUnsafe(`
      CREATE OR REPLACE FUNCTION fail_stock_movement_insert()
      RETURNS TRIGGER AS $$
      BEGIN
        RAISE EXCEPTION 'simulated ledger write failure';
      END;
      $$ LANGUAGE plpgsql;
    `);
    await prisma.$executeRawUnsafe(`
      CREATE TRIGGER test_fail_stock_movement
      BEFORE INSERT ON "stock_movements"
      FOR EACH ROW
      EXECUTE FUNCTION fail_stock_movement_insert();
    `);

    try {
      const failedUpsert = await request(app)
        .put(`/api/v1/pharmacy/inventory/${medicine.id}`)
        .set('Authorization', `Bearer ${access}`)
        .send({
          quantityTotal: 99,
          price: '99.99',
          isListed: false,
          movementType: 'ADJUSTMENT',
          note: 'Should rollback completely',
        });

      expect(failedUpsert.status).toBe(500);
      expect(failedUpsert.body.error.code).toBe('INTERNAL_ERROR');
      expect(JSON.stringify(failedUpsert.body)).not.toContain('simulated ledger write failure');

      const intact = await prisma.pharmacyInventory.findUniqueOrThrow({
        where: { id: inventory!.id },
      });
      expect(intact.quantityTotal).toBe(10);
      expect(intact.price.toFixed(2)).toBe('15.00');
      expect(intact.isListed).toBe(true);
      expect(await prisma.stockMovement.count({ where: { inventoryId: inventory!.id } })).toBe(0);
    } finally {
      await prisma.$executeRawUnsafe('DROP TRIGGER IF EXISTS test_fail_stock_movement ON "stock_movements";');
      await prisma.$executeRawUnsafe('DROP FUNCTION IF EXISTS fail_stock_movement_insert();');
    }

    // Also verify recognized inventory CHECK constraints translate cleanly without leaking raw PostgreSQL errors.
    await expect(
      upsertInventory(pharmacist.id, {
        medicineId: medicine.id,
        quantityTotal: 12,
        price: '-5.00',
        isListed: true,
      }),
    ).rejects.toMatchObject({
      status: 400,
      code: 'VALIDATION_ERROR',
      messageKey: 'errors.validation',
    });

    await expect(
      restockInventory(pharmacist.id, medicine.id, {
        quantity: -15,
        reason: 'Verify nonnegative quantity constraint',
      }),
    ).rejects.toMatchObject({
      status: 400,
      code: 'VALIDATION_ERROR',
      messageKey: 'errors.validation',
    });

    const stillIntact = await prisma.pharmacyInventory.findUniqueOrThrow({
      where: { id: inventory!.id },
    });
    expect(stillIntact.quantityTotal).toBe(10);
    expect(await prisma.stockMovement.count({ where: { inventoryId: inventory!.id } })).toBe(0);
  });

  it('Test F: translates reserved-within-total CHECK constraint and rethrows unknown constraint/P2004 errors', async () => {
    const reservedFixture = await setupConcurrencyFixture({
      quantityTotal: 10,
      quantityReserved: 4,
      price: '15.00',
    });

    await expect(
      restockInventory(reservedFixture.pharmacist.id, reservedFixture.medicine.id, {
        quantity: -8,
        reason: 'Would violate reserved <= total at DB level',
      }),
    ).rejects.toMatchObject({
      status: 409,
      code: 'STOCK_RESERVED',
      messageKey: 'errors.stockReserved',
    });

    // Unrecognized PostgreSQL CHECK constraints (23514) must NOT be disguised as client validation errors.
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "pharmacy_inventory"
      ADD CONSTRAINT "pharmacy_inventory_test_unknown_check"
      CHECK ("quantityTotal" < 500);
    `);

    try {
      const unknownCheckRes = await request(app)
        .put(`/api/v1/pharmacy/inventory/${reservedFixture.medicine.id}`)
        .set('Authorization', `Bearer ${reservedFixture.access}`)
        .send({
          quantityTotal: 600,
          price: '15.00',
          isListed: true,
          movementType: 'ADJUSTMENT',
        });

      expect(unknownCheckRes.status).toBe(500);
      expect(unknownCheckRes.body.error.code).toBe('INTERNAL_ERROR');
      expect(unknownCheckRes.body.error.messageKey).toBe('errors.internal');
      expect(JSON.stringify(unknownCheckRes.body)).not.toContain('pharmacy_inventory_test_unknown_check');
      expect(JSON.stringify(unknownCheckRes.body)).not.toContain('23514');
      expect(JSON.stringify(unknownCheckRes.body)).not.toContain('check constraint');
    } finally {
      await prisma.$executeRawUnsafe(
        'ALTER TABLE "pharmacy_inventory" DROP CONSTRAINT IF EXISTS "pharmacy_inventory_test_unknown_check";',
      );
    }

    // Generic / unknown Prisma P2004 constraint errors must NOT be masked as 400 VALIDATION_ERROR.
    const txSpy = vi.spyOn(prisma, '$transaction').mockRejectedValueOnce(
      Object.assign(new Error('A constraint failed on the database: unexpected_p2004_failure'), {
        code: 'P2004',
      }),
    );

    try {
      const unknownP2004Res = await request(app)
        .put(`/api/v1/pharmacy/inventory/${reservedFixture.medicine.id}`)
        .set('Authorization', `Bearer ${reservedFixture.access}`)
        .send({
          quantityTotal: 12,
          price: '15.00',
          isListed: true,
          movementType: 'ADJUSTMENT',
        });

      expect(unknownP2004Res.status).toBe(500);
      expect(unknownP2004Res.body.error.code).toBe('INTERNAL_ERROR');
      expect(unknownP2004Res.body.error.messageKey).toBe('errors.internal');
      expect(JSON.stringify(unknownP2004Res.body)).not.toContain('unexpected_p2004_failure');
    } finally {
      txSpy.mockRestore();
    }

    const unchanged = await prisma.pharmacyInventory.findUniqueOrThrow({
      where: { id: reservedFixture.inventory!.id },
    });
    expect(unchanged.quantityTotal).toBe(10);
    expect(unchanged.quantityReserved).toBe(4);
    expect(await prisma.stockMovement.count({ where: { inventoryId: reservedFixture.inventory!.id } })).toBe(0);
  });
});
