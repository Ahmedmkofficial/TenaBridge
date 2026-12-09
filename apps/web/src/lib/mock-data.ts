import type { OfferDetail, OfferSummary, PharmacyInventoryItem } from '@/lib/types';

export const MOCK_OFFERS: OfferDetail[] = [
  {
    inventoryId: '10000000-0000-4000-8000-000000000101',
    medicine: {
      id: '20000000-0000-4000-8000-000000000001',
      genericName: 'Metformin',
      brandName: 'Metformin',
      strength: '500 mg',
      form: 'TABLET',
      requiresPrescription: false,
      localizedNames: { am: 'ሜትፎርሚን' },
    },
    pharmacy: {
      id: '30000000-0000-4000-8000-000000000001',
      name: 'Sunshine Pharmacy',
      licenseNumber: 'LIC-ADD-001',
      subCity: 'Bole',
      address: 'Bole Road',
      latitude: 9.0068,
      longitude: 38.7805,
      phone: '+251900000000',
      verificationStatus: 'VERIFIED',
    },
    price: '65.00',
    quantityAvailable: 14,
    stockLevel: 'IN_STOCK',
    distanceKm: null,
    holdHours: 24,
  },
  {
    inventoryId: '10000000-0000-4000-8000-000000000102',
    medicine: {
      id: '20000000-0000-4000-8000-000000000001',
      genericName: 'Metformin',
      brandName: 'Metformin',
      strength: '500 mg',
      form: 'TABLET',
      requiresPrescription: false,
      localizedNames: { am: 'ሜትፎርሚን' },
    },
    pharmacy: {
      id: '30000000-0000-4000-8000-000000000002',
      name: 'Addis Care Pharmacy',
      licenseNumber: 'LIC-ADD-002',
      subCity: 'Arada',
      address: 'Churchill Avenue',
      latitude: 9.0353,
      longitude: 38.752,
      phone: '+251900000000',
      verificationStatus: 'VERIFIED',
    },
    price: '72.50',
    quantityAvailable: 4,
    stockLevel: 'LOW_STOCK',
    distanceKm: null,
    holdHours: 24,
  },
];

export const MOCK_INVENTORY: PharmacyInventoryItem[] = [
  {
    id: '10000000-0000-4000-8000-000000000101',
    pharmacyId: '30000000-0000-4000-8000-000000000001',
    medicineId: '20000000-0000-4000-8000-000000000001',
    quantityTotal: 15,
    quantityReserved: 1,
    price: '65.00',
    isListed: true,
    updatedAt: new Date().toISOString(),
    medicine: MOCK_OFFERS[0]!.medicine,
  },
];

export function filterMockOffers(query: string, subCity?: string): OfferSummary[] {
  const q = query.trim().toLowerCase();
  return MOCK_OFFERS.filter((offer) => {
    const matchesQ =
      offer.medicine.genericName.toLowerCase().includes(q) ||
      (offer.medicine.brandName ?? '').toLowerCase().includes(q);
    const matchesSubCity =
      !subCity || offer.pharmacy.subCity.toLowerCase() === subCity.toLowerCase();
    return matchesQ && matchesSubCity;
  });
}
