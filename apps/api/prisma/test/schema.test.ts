import 'dotenv/config';
import assert from 'node:assert/strict';
import test from 'node:test';
import { PrismaPg } from '@prisma/adapter-pg';
import { MedicineForm, PrismaClient } from '@prisma/client';

const connectionString =
  process.env.TEST_DATABASE_URL ??
  'postgresql://tenabridge:tenabridge_dev_password@localhost:55432/tenabridge_test';
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

test.after(async () => {
  await prisma.$disconnect();
});

test('negative inventory quantities are rejected', async () => {
  const suffix = Date.now();
  const pharmacy = await prisma.pharmacy.create({
    data: { name: 'Constraint Test Pharmacy', licenseNumber: `TEST-${suffix}`, subCity: 'Test', address: 'Test', latitude: 9, longitude: 38, phone: '+251900000000' },
  });
  const medicine = await prisma.medicine.create({
    data: { genericName: `Constraint Test ${suffix}`, strength: '1 mg', form: MedicineForm.TABLET },
  });

  await assert.rejects(prisma.pharmacyInventory.create({
    data: { pharmacyId: pharmacy.id, medicineId: medicine.id, quantityTotal: -1, quantityReserved: 0, price: '10.00' },
  }));
});

test('reserved quantity cannot exceed total', async () => {
  const suffix = Date.now();
  const pharmacy = await prisma.pharmacy.create({
    data: { name: 'Reserved Test Pharmacy', licenseNumber: `RESERVED-${suffix}`, subCity: 'Test', address: 'Test', latitude: 9, longitude: 38, phone: '+251900000001' },
  });
  const medicine = await prisma.medicine.create({
    data: { genericName: `Reserved Test ${suffix}`, strength: '1 mg', form: MedicineForm.TABLET },
  });

  await assert.rejects(prisma.pharmacyInventory.create({
    data: { pharmacyId: pharmacy.id, medicineId: medicine.id, quantityTotal: 2, quantityReserved: 3, price: '10.00' },
  }));
});

test('medicine catalog and pharmacy inventory enforce uniqueness', async () => {
  const suffix = Date.now();
  const medicineData = { genericName: `Unique Medicine ${suffix}`, strength: '5 mg', form: MedicineForm.TABLET };
  await prisma.medicine.create({ data: medicineData });
  await assert.rejects(prisma.medicine.create({ data: medicineData }));

  const pharmacyData = { name: 'Unique Pharmacy', licenseNumber: `UNIQUE-${suffix}`, subCity: 'Test', address: 'Test', latitude: 9, longitude: 38, phone: '+251900000002' };
  await prisma.pharmacy.create({ data: pharmacyData });
  await assert.rejects(prisma.pharmacy.create({ data: pharmacyData }));
});

test('deleting a user cascades to the patient profile', async () => {
  const suffix = Date.now();
  const user = await prisma.user.create({
    data: {
      email: `cascade-${suffix}@tenabridge.test`,
      passwordHash: 'test-only',
      firstName: 'Cascade',
      lastName: 'Test',
      role: 'PATIENT',
    },
  });
  const profile = await prisma.patientProfile.create({
    data: { userId: user.id, subCity: 'Test' },
  });

  await prisma.user.delete({ where: { id: user.id } });
  assert.equal(await prisma.patientProfile.findUnique({ where: { id: profile.id } }), null);
});
