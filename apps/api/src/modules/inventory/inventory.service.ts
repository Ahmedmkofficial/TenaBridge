import { Prisma, Role, StockMovementType, VerificationStatus } from '@prisma/client';
import { ApiError } from '../../lib/http.js';
import { prisma } from '../../db/client.js';

interface SearchRow {
  id: string;
  distanceKm: number | null;
  rank: number;
}

function stockLevel(quantityAvailable: number): 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK' {
  if (quantityAvailable <= 0) return 'OUT_OF_STOCK';
  if (quantityAvailable <= 5) return 'LOW_STOCK';
  return 'IN_STOCK';
}

export async function searchOffers(input: {
  q: string;
  subCity?: string;
  lat?: number;
  lng?: number;
  sort: 'distance' | 'price' | 'availability';
  page: number;
  limit: number;
}) {
  const hasLocation =
    input.lat !== undefined && input.lng !== undefined;
  const rows = await prisma.$queryRaw<SearchRow[]>(
    Prisma.sql`
      SELECT i."id",
        CASE
          WHEN ${hasLocation} THEN (
            6371 * acos(
              least(1.0,
                cos(radians(${input.lat ?? 0})) *
                cos(radians(p."latitude")) *
                cos(radians(p."longitude" - ${input.lng ?? 0})) +
                sin(radians(${input.lat ?? 0})) *
                sin(radians(p."latitude"))
              )
            )
          )
          ELSE NULL
        END AS "distanceKm",
        greatest(
          similarity(lower(m."genericName"), lower(${input.q})),
          similarity(lower(coalesce(m."brandName", '')), lower(${input.q})),
          similarity(lower(coalesce(m."localizedNames"::text, '')), lower(${input.q}))
        ) AS "rank"
      FROM "pharmacy_inventory" i
      JOIN "medicines" m ON m."id" = i."medicineId"
      JOIN "pharmacies" p ON p."id" = i."pharmacyId"
      WHERE i."isListed" = true
        AND p."verificationStatus" = ${VerificationStatus.VERIFIED}::"VerificationStatus"
        AND i."quantityTotal" > i."quantityReserved"
        AND (
          similarity(lower(m."genericName"), lower(${input.q})) > 0.08
          OR similarity(lower(coalesce(m."brandName", '')), lower(${input.q})) > 0.08
          OR similarity(lower(coalesce(m."localizedNames"::text, '')), lower(${input.q})) > 0.08
          OR lower(m."genericName") LIKE '%' || lower(${input.q}) || '%'
          OR lower(coalesce(m."brandName", '')) LIKE '%' || lower(${input.q}) || '%'
          OR lower(coalesce(m."localizedNames"::text, '')) LIKE '%' || lower(${input.q}) || '%'
        )
        AND (${input.subCity ?? null}::text IS NULL OR lower(p."subCity") = lower(${input.subCity ?? null}::text))
    `,
  );

  if (rows.length === 0) {
    return { data: [], meta: { page: input.page, limit: input.limit, total: 0, totalPages: 0 } };
  }

  const inventory = await prisma.pharmacyInventory.findMany({
    where: { id: { in: rows.map((row) => row.id) } },
    include: { medicine: true, pharmacy: true },
  });

  const distanceById = new Map(rows.map((row) => [row.id, row.distanceKm]));
  const offers = inventory.map((item) => {
    const quantityAvailable = item.quantityTotal - item.quantityReserved;
    return {
      inventoryId: item.id,
      medicine: {
        id: item.medicine.id,
        genericName: item.medicine.genericName,
        brandName: item.medicine.brandName,
        strength: item.medicine.strength,
        form: item.medicine.form,
        requiresPrescription: item.medicine.requiresPrescription,
        localizedNames: item.medicine.localizedNames as Record<string, string> | null,
      },
      pharmacy: {
        id: item.pharmacy.id,
        name: item.pharmacy.name,
        licenseNumber: item.pharmacy.licenseNumber,
        subCity: item.pharmacy.subCity,
        woreda: item.pharmacy.woreda,
        address: item.pharmacy.address,
        latitude: item.pharmacy.latitude,
        longitude: item.pharmacy.longitude,
        phone: item.pharmacy.phone,
        verificationStatus: item.pharmacy.verificationStatus,
      },
      price: item.price.toFixed(2),
      quantityAvailable,
      stockLevel: stockLevel(quantityAvailable),
      distanceKm: distanceById.get(item.id) ?? null,
    };
  });

  if (input.sort === 'price') {
    offers.sort((a, b) => Number(a.price) - Number(b.price));
  } else if (input.sort === 'availability') {
    offers.sort((a, b) => b.quantityAvailable - a.quantityAvailable);
  } else {
    offers.sort((a, b) => {
      if (a.distanceKm === null) return 1;
      if (b.distanceKm === null) return -1;
      return a.distanceKm - b.distanceKm;
    });
  }

  const total = offers.length;
  const offset = (input.page - 1) * input.limit;
  const paginated = offers.slice(offset, offset + input.limit);
  return {
    data: paginated,
    meta: {
      page: input.page,
      limit: input.limit,
      total,
      totalPages: Math.ceil(total / input.limit),
    },
  };
}

export async function getOffer(inventoryId: string) {
  const item = await prisma.pharmacyInventory.findFirst({
    where: {
      id: inventoryId,
      isListed: true,
      pharmacy: { verificationStatus: VerificationStatus.VERIFIED },
    },
    include: { medicine: true, pharmacy: true },
  });
  if (!item) {
    throw new ApiError(404, 'NOT_FOUND', 'errors.notFound');
  }

  const quantityAvailable = item.quantityTotal - item.quantityReserved;
  const holdSetting = await prisma.systemSetting.findUnique({
    where: { key: 'reservation.holdHours' },
  });
  const holdHours =
    typeof holdSetting?.value === 'number' ? holdSetting.value : 24;

  return {
    inventoryId: item.id,
    medicine: {
      id: item.medicine.id,
      genericName: item.medicine.genericName,
      brandName: item.medicine.brandName,
      strength: item.medicine.strength,
      form: item.medicine.form,
      requiresPrescription: item.medicine.requiresPrescription,
      localizedNames: item.medicine.localizedNames as Record<string, string> | null,
    },
    pharmacy: {
      id: item.pharmacy.id,
      name: item.pharmacy.name,
      licenseNumber: item.pharmacy.licenseNumber,
      subCity: item.pharmacy.subCity,
      woreda: item.pharmacy.woreda,
      address: item.pharmacy.address,
      latitude: item.pharmacy.latitude,
      longitude: item.pharmacy.longitude,
      phone: item.pharmacy.phone,
      verificationStatus: item.pharmacy.verificationStatus,
    },
    price: item.price.toFixed(2),
    quantityAvailable,
    stockLevel: stockLevel(quantityAvailable),
    distanceKm: null,
    holdHours,
  };
}

async function pharmacyForUser(userId: string) {
  const profile = await prisma.pharmacistProfile.findUnique({
    where: { userId },
  });
  if (!profile) {
    throw new ApiError(403, 'FORBIDDEN', 'errors.forbidden');
  }
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (
    user?.role !== Role.PHARMACIST ||
    user.status !== 'ACTIVE'
  ) {
    throw new ApiError(403, 'ACCOUNT_PENDING', 'errors.accountPending');
  }
  return profile;
}

export async function listInventory(userId: string, q: string | undefined, page: number, limit: number) {
  const profile = await pharmacyForUser(userId);
  const items = await prisma.pharmacyInventory.findMany({
    where: {
      pharmacyId: profile.pharmacyId,
      ...(q ? { medicine: { OR: [
        { genericName: { contains: q, mode: 'insensitive' } },
        { brandName: { contains: q, mode: 'insensitive' } },
      ] } } : {}),
    },
    include: { medicine: true },
    orderBy: { updatedAt: 'desc' },
  });
  const offset = (page - 1) * limit;
  const total = items.length;
  return {
    data: items.slice(offset, offset + limit).map((item) => ({
      id: item.id,
      pharmacyId: item.pharmacyId,
      medicineId: item.medicineId,
      quantityTotal: item.quantityTotal,
      quantityReserved: item.quantityReserved,
      price: item.price.toFixed(2),
      isListed: item.isListed,
      updatedAt: item.updatedAt.toISOString(),
      medicine: {
        id: item.medicine.id,
        genericName: item.medicine.genericName,
        brandName: item.medicine.brandName,
        strength: item.medicine.strength,
        form: item.medicine.form,
        requiresPrescription: item.medicine.requiresPrescription,
        localizedNames: item.medicine.localizedNames as Record<string, string> | null,
      },
    })),
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
}

export async function upsertInventory(
  userId: string,
  input: { medicineId: string; quantityTotal: number; price: string; isListed: boolean; movementType?: 'RESTOCK' | 'ADJUSTMENT'; note?: string },
) {
  const profile = await pharmacyForUser(userId);
  const medicine = await prisma.medicine.findUnique({ where: { id: input.medicineId } });
  if (!medicine) throw new ApiError(404, 'NOT_FOUND', 'errors.notFound');

  return prisma.$transaction(async (tx) => {
    const existing = await tx.pharmacyInventory.findUnique({
      where: { pharmacyId_medicineId: { pharmacyId: profile.pharmacyId, medicineId: input.medicineId } },
    });
    if (existing && input.quantityTotal < existing.quantityReserved) {
      throw new ApiError(409, 'STOCK_RESERVED', 'errors.stockReserved');
    }
    const oldTotal = existing?.quantityTotal ?? 0;
    const item = await tx.pharmacyInventory.upsert({
      where: { pharmacyId_medicineId: { pharmacyId: profile.pharmacyId, medicineId: input.medicineId } },
      update: { quantityTotal: input.quantityTotal, price: input.price, isListed: input.isListed },
      create: { pharmacyId: profile.pharmacyId, medicineId: input.medicineId, quantityTotal: input.quantityTotal, quantityReserved: 0, price: input.price, isListed: input.isListed },
      include: { medicine: true },
    });
    await tx.stockMovement.create({
      data: {
        inventoryId: item.id,
        type: input.movementType === 'RESTOCK' ? StockMovementType.RESTOCK : StockMovementType.ADJUSTMENT,
        totalDelta: input.quantityTotal - oldTotal,
        reservedDelta: 0,
        actorUserId: userId,
        note: input.note ?? null,
      },
    });
    return {
      id: item.id,
      pharmacyId: item.pharmacyId,
      medicineId: item.medicineId,
      quantityTotal: item.quantityTotal,
      quantityReserved: item.quantityReserved,
      price: item.price.toFixed(2),
      isListed: item.isListed,
      updatedAt: item.updatedAt.toISOString(),
      medicine: {
        id: item.medicine.id,
        genericName: item.medicine.genericName,
        brandName: item.medicine.brandName,
        strength: item.medicine.strength,
        form: item.medicine.form,
        requiresPrescription: item.medicine.requiresPrescription,
        localizedNames: item.medicine.localizedNames as Record<string, string> | null,
      },
    };
  });
}

export async function restockInventory(
  userId: string,
  medicineId: string,
  input: { quantity: number; reason: string },
) {
  const profile = await pharmacyForUser(userId);
  return prisma.$transaction(async (tx) => {
    const existing = await tx.pharmacyInventory.findUnique({
      where: { pharmacyId_medicineId: { pharmacyId: profile.pharmacyId, medicineId } },
    });
    if (!existing) throw new ApiError(404, 'NOT_FOUND', 'errors.notFound');
    const quantityTotal = existing.quantityTotal + input.quantity;
    const item = await tx.pharmacyInventory.update({
      where: { id: existing.id },
      data: { quantityTotal },
    });
    await tx.stockMovement.create({
      data: {
        inventoryId: item.id,
        type: StockMovementType.RESTOCK,
        totalDelta: input.quantity,
        reservedDelta: 0,
        actorUserId: userId,
        note: input.reason,
      },
    });
    return {
      id: item.id,
      quantityTotal: item.quantityTotal,
      quantityReserved: item.quantityReserved,
      price: item.price.toFixed(2),
      isListed: item.isListed,
    };
  });
}

export async function adjustInventory(
  userId: string,
  medicineId: string,
  input: { quantityTotal: number; reason: string },
) {
  const profile = await pharmacyForUser(userId);
  return prisma.$transaction(async (tx) => {
    const existing = await tx.pharmacyInventory.findUnique({
      where: { pharmacyId_medicineId: { pharmacyId: profile.pharmacyId, medicineId } },
    });
    if (!existing) throw new ApiError(404, 'NOT_FOUND', 'errors.notFound');
    if (input.quantityTotal < existing.quantityReserved) {
      throw new ApiError(409, 'STOCK_RESERVED', 'errors.stockReserved');
    }
    const item = await tx.pharmacyInventory.update({
      where: { id: existing.id },
      data: { quantityTotal: input.quantityTotal },
    });
    await tx.stockMovement.create({
      data: {
        inventoryId: item.id,
        type: StockMovementType.ADJUSTMENT,
        totalDelta: input.quantityTotal - existing.quantityTotal,
        reservedDelta: 0,
        actorUserId: userId,
        note: input.reason,
      },
    });
    return {
      id: item.id,
      quantityTotal: item.quantityTotal,
      quantityReserved: item.quantityReserved,
      price: item.price.toFixed(2),
      isListed: item.isListed,
    };
  });
}
