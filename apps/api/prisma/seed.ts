import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import {
  AccountStatus,
  MedicineForm,
  Role,
  VerificationStatus,
  PrismaClient,
} from '@prisma/client';
import * as argon2 from 'argon2';

const connectionString =
  process.env.DATABASE_URL ??
  'postgresql://tenabridge:tenabridge_dev_password@localhost:55432/tenabridge';
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

const medicines = [
  ['Metformin', '500 mg', MedicineForm.TABLET, false, 'ሜትፎርሚን'],
  ['Metformin', '850 mg', MedicineForm.TABLET, false, 'ሜትፎርሚን'],
  ['Metformin', '1000 mg', MedicineForm.TABLET, false, 'ሜትፎርሚን'],
  ['Glibenclamide', '5 mg', MedicineForm.TABLET, true, 'ግሊቤንክላሚድ'],
  ['Insulin Glargine', '100 units/mL', MedicineForm.INJECTION, true, 'ኢንሱሊን ግላርጂን'],
  ['Insulin NPH', '100 units/mL', MedicineForm.INJECTION, true, 'ኢንሱሊን'],
  ['Amlodipine', '5 mg', MedicineForm.TABLET, false, 'አምሎዲፒን'],
  ['Amlodipine', '10 mg', MedicineForm.TABLET, false, 'አምሎዲፒን'],
  ['Enalapril', '5 mg', MedicineForm.TABLET, true, 'ኤናላፕሪል'],
  ['Enalapril', '10 mg', MedicineForm.TABLET, true, 'ኤናላፕሪል'],
  ['Atenolol', '50 mg', MedicineForm.TABLET, true, 'አቲኖሎል'],
  ['Losartan', '50 mg', MedicineForm.TABLET, true, 'ሎሳርታን'],
  ['Losartan', '100 mg', MedicineForm.TABLET, true, 'ሎሳርታን'],
  ['Salbutamol', '100 mcg/dose', MedicineForm.INHALER, false, 'ሳልቡታሞል'],
  ['Salbutamol', '2 mg/5 mL', MedicineForm.SYRUP, false, 'ሳልቡታሞል'],
  ['Carbamazepine', '200 mg', MedicineForm.TABLET, true, 'ካርባማዜፒን'],
  ['Sodium Valproate', '200 mg', MedicineForm.TABLET, true, 'ሶዲየም ቫልፕሮኤት'],
  ['Phenytoin', '100 mg', MedicineForm.TABLET, true, 'ፌኒቶይን'],
  ['Levothyroxine', '50 mcg', MedicineForm.TABLET, true, 'ሌቮቲሮክሲን'],
  ['Levothyroxine', '100 mcg', MedicineForm.TABLET, true, 'ሌቮቲሮክሲን'],
  ['Atorvastatin', '10 mg', MedicineForm.TABLET, true, 'አቶርቫስታቲን'],
  ['Atorvastatin', '20 mg', MedicineForm.TABLET, true, 'አቶርቫስታቲን'],
  ['Hydrochlorothiazide', '25 mg', MedicineForm.TABLET, false, 'ሃይድሮክሎሮታያዚድ'],
  ['Furosemide', '40 mg', MedicineForm.TABLET, true, 'ፉሮሴሚድ'],
  ['Omeprazole', '20 mg', MedicineForm.CAPSULE, false, 'ኦሜፕራዞል'],
  ['Warfarin', '5 mg', MedicineForm.TABLET, true, 'ዋርፈሪን'],
  ['Clopidogrel', '75 mg', MedicineForm.TABLET, true, 'ክሎፒዶግረል'],
  ['Aspirin', '81 mg', MedicineForm.TABLET, false, 'አስፒሪን'],
  ['Digoxin', '0.25 mg', MedicineForm.TABLET, true, 'ዲጎክሲን'],
  ['Hydralazine', '25 mg', MedicineForm.TABLET, true, 'ሃይድራላዚን'],
  ['Isosorbide Dinitrate', '5 mg', MedicineForm.TABLET, true, 'ኢሶሶርባይድ ዳይናይትራት'],
  ['Prednisolone', '5 mg', MedicineForm.TABLET, true, 'ፕሪድኒሶሎን'],
  ['Allopurinol', '100 mg', MedicineForm.TABLET, true, 'አሎፕዩሪኖል'],
  ['Gabapentin', '300 mg', MedicineForm.CAPSULE, true, 'ጋባፔንቲን'],
  ['Methotrexate', '2.5 mg', MedicineForm.TABLET, true, 'ሜቶትረክሳት'],
  ['Donepezil', '5 mg', MedicineForm.TABLET, true, 'ዶኔፔዚል'],
  ['Montelukast', '10 mg', MedicineForm.TABLET, true, 'ሞንተሉካስት'],
  ['Cetirizine', '10 mg', MedicineForm.TABLET, false, 'ሴቲሪዚን'],
  ['Calcium Carbonate', '500 mg', MedicineForm.TABLET, false, 'ካልሲየም ካርቦኔት'],
  ['Vitamin B Complex', 'Daily', MedicineForm.TABLET, false, 'ቫይታሚን ቢ'],
] as const;

const pharmacies = [
  ['Sunshine Pharmacy', 'LIC-ADD-001', 'Bole', 'Bole Road', 9.0068, 38.7805],
  ['Addis Care Pharmacy', 'LIC-ADD-002', 'Arada', 'Churchill Avenue', 9.0353, 38.7520],
  ['EthioHealth Pharmacy', 'LIC-ADD-003', 'Yeka', 'CMC Road', 9.0367, 38.8302],
  ['Bright Meds', 'LIC-ADD-004', 'Kirkos', 'Kazanchis', 8.9974, 38.7634],
  ['Central Pharmacy', 'LIC-ADD-005', 'Lideta', 'Meskel Square', 9.0106, 38.7467],
  ['Families Pharmacy', 'LIC-ADD-006', 'Nifas Silk-Lafto', 'Lafto', 8.9546, 38.7374],
  ['Gulele Health Pharmacy', 'LIC-ADD-007', 'Gulele', 'Shiro Meda', 9.0551, 38.7397],
  ['Akaki Lifeline', 'LIC-ADD-008', 'Akaki Kality', 'Akaki Road', 8.8774, 38.7918],
] as const;

async function main(): Promise<void> {
  await prisma.systemSetting.createMany({
    data: [
      { key: 'reservation.holdHours', value: 24 },
      { key: 'reservation.maxActivePerPatient', value: 2 },
      { key: 'reservation.requireApproval', value: false },
    ],
    skipDuplicates: true,
  });

  for (const [genericName, strength, form, requiresPrescription, amharicName] of medicines) {
    await prisma.medicine.upsert({
      where: {
        genericName_strength_form: { genericName, strength, form },
      },
      update: {
        brandName: genericName,
        requiresPrescription,
        localizedNames: { am: amharicName },
        isActive: true,
      },
      create: {
        genericName,
        brandName: genericName,
        strength,
        form,
        requiresPrescription,
        // Amharic names need native-speaker review.
        localizedNames: { am: amharicName },
      },
    });
  }

  for (const [name, licenseNumber, subCity, address, latitude, longitude] of pharmacies) {
    await prisma.pharmacy.upsert({
      where: { licenseNumber },
      update: { name, subCity, address, latitude, longitude, verificationStatus: VerificationStatus.VERIFIED, verifiedAt: new Date() },
      create: { name, licenseNumber, subCity, address, latitude, longitude, phone: '+251900000000', verificationStatus: VerificationStatus.VERIFIED, verifiedAt: new Date() },
    });
  }

  const patientPassword = await argon2.hash('Demo-Patient-123');
  const pharmacistPassword = await argon2.hash('Demo-Pharma-123');
  const adminPassword = await argon2.hash('Demo-Admin-123');

  const patient = await prisma.user.upsert({
    where: { email: 'patient1@tenabridge.test' },
    update: { passwordHash: patientPassword },
    create: { email: 'patient1@tenabridge.test', phone: '+251911000001', passwordHash: patientPassword, firstName: 'Mulu', lastName: 'Tesfaye', role: Role.PATIENT, status: AccountStatus.ACTIVE, preferredLocale: 'am' },
  });
  await prisma.patientProfile.upsert({
    where: { userId: patient.id },
    update: { subCity: 'Bole' },
    create: { userId: patient.id, subCity: 'Bole' },
  });

  const pharmacyRows = await prisma.pharmacy.findMany({ orderBy: { createdAt: 'asc' } });
  for (let index = 0; index < 2; index += 1) {
    const pharmacy = pharmacyRows[index];
    const email = `pharmacist${index + 1}@tenabridge.test`;
    const user = await prisma.user.upsert({
      where: { email },
      update: { passwordHash: pharmacistPassword },
      create: { email, phone: `+25192200000${index + 1}`, passwordHash: pharmacistPassword, firstName: index === 0 ? 'Senait' : 'Abel', lastName: 'Kebede', role: Role.PHARMACIST, status: AccountStatus.ACTIVE, preferredLocale: 'am' },
    });
    await prisma.pharmacistProfile.upsert({
      where: { userId: user.id },
      update: { pharmacyId: pharmacy.id, isOwner: index === 0 },
      create: { userId: user.id, pharmacyId: pharmacy.id, isOwner: index === 0 },
    });
  }

  await prisma.user.upsert({
    where: { email: 'admin@tenabridge.test' },
    update: { passwordHash: adminPassword },
    create: { email: 'admin@tenabridge.test', phone: '+251933000001', passwordHash: adminPassword, firstName: 'Demo', lastName: 'Admin', role: Role.ADMIN, status: AccountStatus.ACTIVE, preferredLocale: 'am' },
  });

  await prisma.user.upsert({
    where: { email: 'caregiver@tenabridge.test' },
    update: { passwordHash: patientPassword },
    create: { email: 'caregiver@tenabridge.test', phone: '+251944000001', passwordHash: patientPassword, firstName: 'Demo', lastName: 'Caregiver', role: Role.CAREGIVER, status: AccountStatus.ACTIVE, preferredLocale: 'en' },
  });
  await prisma.user.upsert({
    where: { email: 'manager@tenabridge.test' },
    update: { passwordHash: adminPassword },
    create: { email: 'manager@tenabridge.test', phone: '+251955000001', passwordHash: adminPassword, firstName: 'Demo', lastName: 'Manager', role: Role.PROGRAMME_MANAGER, status: AccountStatus.ACTIVE, preferredLocale: 'en' },
  });

  const medicineRows = await prisma.medicine.findMany();
  const metformin = await prisma.medicine.findMany({
    where: { genericName: { startsWith: 'Metformin', mode: 'insensitive' } },
  });
  for (let pharmacyIndex = 0; pharmacyIndex < pharmacyRows.length; pharmacyIndex += 1) {
    const pharmacy = pharmacyRows[pharmacyIndex];
    for (let medicineIndex = 0; medicineIndex < medicineRows.length; medicineIndex += 1) {
      const medicine = medicineRows[medicineIndex];
      const include = medicineIndex < 18 || metformin.some((item) => item.id === medicine.id) || (pharmacyIndex + medicineIndex) % 5 === 0;
      if (!include) continue;

      const quantitySeed = (pharmacyIndex * 7 + medicineIndex * 3) % 19;
      const quantityTotal = quantitySeed === 0 ? 0 : quantitySeed < 4 ? 3 : quantitySeed;
      const quantityReserved = quantityTotal > 0 && quantitySeed % 7 === 0 ? 1 : 0;
      const price = 45 + ((pharmacyIndex * 31 + medicineIndex * 7) % 220) + (medicineIndex % 3) * 0.5;
      await prisma.pharmacyInventory.upsert({
        where: { pharmacyId_medicineId: { pharmacyId: pharmacy.id, medicineId: medicine.id } },
        update: { quantityTotal, quantityReserved, price, isListed: true },
        create: { pharmacyId: pharmacy.id, medicineId: medicine.id, quantityTotal, quantityReserved, price, isListed: true },
      });
    }
  }
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
