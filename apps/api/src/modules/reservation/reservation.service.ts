
import {
  Prisma,
  ReservationStatus,
  PrescriptionStatus,
  StockMovementType,
  VerificationStatus,
} from '@prisma/client';
import { randomBytes } from 'node:crypto';
import { ApiError } from '../../lib/http.js';
import { prisma } from '../../db/client.js';
import { acquireInventoryLock } from '../inventory/inventory.service.js';

interface CreateReservationInput {
  inventoryId: string;
  quantity: number;
  prescriptionId?: string;
  idempotencyKey: string;
}

function generateReservationCode(): string {
  return `TB-${randomBytes(4).toString('hex').toUpperCase()}`;
}

export async function createReservation(
  userId: string,
  input: CreateReservationInput,
) {
  if (!Number.isInteger(input.quantity) || input.quantity < 1) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'errors.validation');
  }

  const patient = await prisma.patientProfile.findUnique({
    where: { userId },
  });

  if (!patient) {
    throw new ApiError(403, 'FORBIDDEN', 'errors.forbidden');
  }

  try {
    return await prisma.$transaction(async (tx) => {
      // Serialize reservations belonging to the same patient.
      const patientLockKey = `patient_reservations:${patient.id}`;

      await tx.$queryRaw(
        Prisma.sql`
          SELECT pg_advisory_xact_lock(
            hashtextextended(${patientLockKey}, 0)
          )::text AS locked
        `,
      );

      // An idempotency key prevents duplicate submissions.
      const existingReservation = await tx.reservation.findUnique({
        where: {
          patientId_idempotencyKey: {
            patientId: patient.id,
            idempotencyKey: input.idempotencyKey,
          },
        },
      });

      if (existingReservation) {
        return {
          id: existingReservation.id,
          code: existingReservation.code,
          status: existingReservation.status,
          expiresAt: existingReservation.expiresAt.toISOString(),
          quantity: existingReservation.quantity,
          price: existingReservation.unitPrice.toFixed(2),
        };
      }

      const inventory = await tx.pharmacyInventory.findUnique({
        where: { id: input.inventoryId },
        include: {
          medicine: true,
          pharmacy: true,
        },
      });

      if (!inventory || !inventory.isListed) {
        throw new ApiError(404, 'NOT_FOUND', 'errors.notFound');
      }

      if (
        inventory.pharmacy.verificationStatus !==
        VerificationStatus.VERIFIED
      ) {
        throw new ApiError(403, 'FORBIDDEN', 'errors.forbidden');
      }

      if (!inventory.medicine.isActive) {
        throw new ApiError(409, 'MEDICINE_UNAVAILABLE', 'errors.conflict');
      }

      // Use the same lock as inventory updates.
      await acquireInventoryLock(
        tx,
        inventory.pharmacyId,
        inventory.medicineId,
      );

      // Re-read stock after acquiring the lock.
      const currentInventory = await tx.pharmacyInventory.findUnique({
        where: { id: input.inventoryId },
        include: {
          medicine: true,
          pharmacy: true,
        },
      });

      if (
        !currentInventory ||
        !currentInventory.isListed ||
        currentInventory.pharmacy.verificationStatus !==
          VerificationStatus.VERIFIED ||
        !currentInventory.medicine.isActive
      ) {
        throw new ApiError(404, 'NOT_FOUND', 'errors.notFound');
      }

      const available =
        currentInventory.quantityTotal -
        currentInventory.quantityReserved;

      if (input.quantity > available) {
        throw new ApiError(409, 'INSUFFICIENT_STOCK', 'errors.stockReserved');
      }

      // Prescription validation.
      let prescriptionId: string | null = null;

      if (currentInventory.medicine.requiresPrescription) {
        if (!input.prescriptionId) {
          throw new ApiError(
            400,
            'PRESCRIPTION_REQUIRED',
            'errors.validation',
          );
        }

        const prescription = await tx.prescription.findFirst({
          where: {
            id: input.prescriptionId,
            patientId: patient.id,
            status: PrescriptionStatus.VERIFIED,
            deletedAt: null,
            OR: [
              { validUntil: null },
              { validUntil: { gt: new Date() } },
            ],
          },
        });

        if (!prescription) {
          throw new ApiError(
            400,
            'INVALID_PRESCRIPTION',
            'errors.validation',
          );
        }

        prescriptionId = prescription.id;
      }

      // Read configurable reservation settings.
      const settings = await tx.systemSetting.findMany({
        where: {
          key: {
            in: [
              'reservation.holdHours',
              'reservation.maxActivePerPatient',
              'reservation.requireApproval',
            ],
          },
        },
      });

      const settingValue = (key: string) =>
        settings.find((setting) => setting.key === key)?.value;

      const rawHoldHours = settingValue('reservation.holdHours');
      const rawMaxActive = settingValue(
        'reservation.maxActivePerPatient',
      );
      const rawRequireApproval = settingValue(
        'reservation.requireApproval',
      );

      const holdHours =
        typeof rawHoldHours === 'number' &&
        Number.isFinite(rawHoldHours) &&
        rawHoldHours > 0
          ? rawHoldHours
          : 24;

      const maxActive =
        typeof rawMaxActive === 'number' &&
        Number.isInteger(rawMaxActive) &&
        rawMaxActive > 0
          ? rawMaxActive
          : 2;

      const requireApproval =
        typeof rawRequireApproval === 'boolean'
          ? rawRequireApproval
          : false;

      // Count active and pending reservations.
      const activeCount = await tx.reservation.count({
        where: {
          patientId: patient.id,
          status: {
            in: [
              ReservationStatus.ACTIVE,
              ReservationStatus.PENDING_REVIEW,
            ],
          },
          expiresAt: { gt: new Date() },
        },
      });

      if (activeCount >= maxActive) {
        throw new ApiError(
          409,
          'RESERVATION_LIMIT',
          'errors.conflict',
        );
      }

      const now = new Date();
      const expiresAt = new Date(
        now.getTime() + holdHours * 60 * 60 * 1000,
      );

      const status = requireApproval
        ? ReservationStatus.PENDING_REVIEW
        : ReservationStatus.ACTIVE;

      // Increase reserved stock.
      await tx.pharmacyInventory.update({
        where: { id: currentInventory.id },
        data: {
          quantityReserved: {
            increment: input.quantity,
          },
        },
      });

      // Create reservation.
      const reservation = await tx.reservation.create({
        data: {
          code: generateReservationCode(),
          patientId: patient.id,
          pharmacyId: currentInventory.pharmacyId,
          inventoryId: currentInventory.id,
          prescriptionId,
          quantity: input.quantity,
          unitPrice: currentInventory.price,
          status,
          idempotencyKey: input.idempotencyKey,
          expiresAt,
        },
      });

      // Record the stock movement.
      await tx.stockMovement.create({
        data: {
          inventoryId: currentInventory.id,
          type: StockMovementType.RESERVE,
          totalDelta: 0,
          reservedDelta: input.quantity,
          reservationId: reservation.id,
          actorUserId: userId,
          note: 'Patient reservation created',
        },
      });

      return {
        id: reservation.id,
        code: reservation.code,
        status: reservation.status,
        quantity: reservation.quantity,
        price: reservation.unitPrice.toFixed(2),
        expiresAt: reservation.expiresAt.toISOString(),
      };
    });
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }

    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'P2002'
    ) {
      throw new ApiError(409, 'CONFLICT', 'errors.conflict');
    }

    throw error;
  }
}


export async function cancelReservation(
  userId: string,
  reservationId: string,
) {
  const patient = await prisma.patientProfile.findUnique({
    where: { userId },
  });

  if (!patient) {
    throw new ApiError(403, 'FORBIDDEN', 'errors.forbidden');
  }

  return prisma.$transaction(async (tx) => {
    // Find the reservation and verify ownership.
    const existing = await tx.reservation.findFirst({
      where: {
        id: reservationId,
        patientId: patient.id,
      },
    });

    if (!existing) {
      throw new ApiError(404, 'NOT_FOUND', 'errors.notFound');
    }

    // Only active or pending reservations can be cancelled.
    if (
      existing.status !== ReservationStatus.ACTIVE &&
      existing.status !== ReservationStatus.PENDING_REVIEW
    ) {
      throw new ApiError(409, 'RESERVATION_NOT_CANCELLABLE', 'errors.conflict');
    }

    // Read inventory details to acquire the shared inventory lock.
    const inventory = await tx.pharmacyInventory.findUnique({
      where: { id: existing.inventoryId },
    });

    if (!inventory) {
      throw new ApiError(404, 'NOT_FOUND', 'errors.notFound');
    }

    await acquireInventoryLock(
      tx,
      inventory.pharmacyId,
      inventory.medicineId,
    );

    // Recheck reservation status after acquiring the lock.
    const reservation = await tx.reservation.findFirst({
      where: {
        id: reservationId,
        patientId: patient.id,
      },
    });

    if (
      !reservation ||
      (reservation.status !== ReservationStatus.ACTIVE &&
        reservation.status !== ReservationStatus.PENDING_REVIEW)
    ) {
      throw new ApiError(409, 'RESERVATION_NOT_CANCELLABLE', 'errors.conflict');
    }

    const currentInventory = await tx.pharmacyInventory.findUnique({
      where: { id: reservation.inventoryId },
    });

    if (
      !currentInventory ||
      currentInventory.quantityReserved < reservation.quantity
    ) {
      throw new ApiError(409, 'STOCK_INTEGRITY_ERROR', 'errors.conflict');
    }

    // Release the reserved stock.
    await tx.pharmacyInventory.update({
      where: { id: currentInventory.id },
      data: {
        quantityReserved: {
          decrement: reservation.quantity,
        },
      },
    });

    // Mark the reservation as cancelled.
    const cancelled = await tx.reservation.update({
      where: { id: reservation.id },
      data: {
        status: ReservationStatus.CANCELLED,
        cancelledAt: new Date(),
        cancelReason: 'Cancelled by patient',
      },
    });

    // Record the stock release.
    await tx.stockMovement.create({
      data: {
        inventoryId: currentInventory.id,
        type: StockMovementType.RELEASE,
        totalDelta: 0,
        reservedDelta: -reservation.quantity,
        reservationId: reservation.id,
        actorUserId: userId,
        note: 'Reservation cancelled by patient',
      },
    });

    return {
      id: cancelled.id,
      code: cancelled.code,
      status: cancelled.status,
      cancelledAt: cancelled.cancelledAt?.toISOString() ?? null,
    };
  });
}


export async function getPatientReservations(userId: string) {
  const patient = await prisma.patientProfile.findUnique({
    where: { userId },
  });

  if (!patient) {
    throw new ApiError(403, 'FORBIDDEN', 'errors.forbidden');
  }

  const reservations = await prisma.reservation.findMany({
    where: {
      patientId: patient.id,
    },
    include: {
      inventory: {
        include: {
          medicine: true,
        },
      },
      pharmacy: true,
    },
    orderBy: {
      createdAt: 'desc',
    },
  });

  return reservations.map((reservation) => ({
    id: reservation.id,
    code: reservation.code,
    status: reservation.status,
    quantity: reservation.quantity,
    price: reservation.unitPrice.toFixed(2),
    expiresAt: reservation.expiresAt.toISOString(),
    createdAt: reservation.createdAt.toISOString(),
    cancelledAt: reservation.cancelledAt?.toISOString() ?? null,
    medicine: {
      genericName: reservation.inventory.medicine.genericName,
      brandName: reservation.inventory.medicine.brandName,
      strength: reservation.inventory.medicine.strength,
      form: reservation.inventory.medicine.form,
    },
    pharmacy: {
      name: reservation.pharmacy.name,
      address: reservation.pharmacy.address,
      phone: reservation.pharmacy.phone,
      subCity: reservation.pharmacy.subCity,
    },
  }));
}

