export type Role = 'PATIENT' | 'PHARMACIST' | 'CAREGIVER' | 'ADMIN' | 'PROGRAMME_MANAGER';
export type AccountStatus = 'PENDING_APPROVAL' | 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED';
export type VerificationStatus = 'PENDING' | 'VERIFIED' | 'REJECTED';
export type MedicineForm =
  | 'TABLET'
  | 'CAPSULE'
  | 'SYRUP'
  | 'INJECTION'
  | 'INHALER'
  | 'CREAM'
  | 'DROPS'
  | 'OTHER';
export type StockLevel = 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK';
export type MedicineSortOption = 'distance' | 'price' | 'availability';

export interface UserSummary {
  id: string;
  phone: string | null;
  email: string | null;
  firstName: string;
  lastName: string;
  role: Role;
  status: AccountStatus;
  preferredLocale: 'am' | 'en' | string;
  createdAt: string;
}

export interface AuthSession {
  accessToken: string;
  expiresInSeconds: number;
  user: UserSummary;
}

export interface MedicineSummary {
  id: string;
  genericName: string;
  brandName: string | null;
  strength: string;
  form: MedicineForm;
  requiresPrescription: boolean;
  localizedNames?: Record<string, string> | null;
}

export interface PharmacySummary {
  id: string;
  name: string;
  licenseNumber?: string;
  subCity: string;
  woreda?: string | null;
  address: string;
  latitude: number;
  longitude: number;
  phone: string;
  verificationStatus: VerificationStatus;
}

export interface OfferSummary {
  inventoryId: string;
  medicine: MedicineSummary;
  pharmacy: PharmacySummary;
  price: string;
  quantityAvailable: number;
  stockLevel: StockLevel;
  distanceKm?: number | null;
}

export interface OfferDetail extends OfferSummary {
  holdHours: number;
}

export type ReservationStatus =
  | 'PENDING_REVIEW'
  | 'ACTIVE'
  | 'COLLECTED'
  | 'EXPIRED'
  | 'CANCELLED'
  | 'REJECTED';

export interface CreateReservationInput {
  inventoryId: string;
  quantity: number;
  prescriptionId?: string;
  idempotencyKey: string;
}

export interface ReservationResult {
  id: string;
  code: string;
  status: ReservationStatus;
  quantity: number;
  price: string;
  expiresAt: string;
}

export interface PharmacyInventoryItem {
  id: string;
  pharmacyId: string;
  medicineId: string;
  quantityTotal: number;
  quantityReserved: number;
  price: string;
  isListed: boolean;
  updatedAt: string;
  medicine?: MedicineSummary;
}

export interface StockMutationResult {
  id: string;
  quantityTotal: number;
  quantityReserved: number;
  price: string;
  isListed: boolean;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface PaginatedResponse<T> {
  data: T[];
  meta: PaginationMeta;
}

export const ADDIS_ABABA_SUB_CITIES = [
  'Addis Ketema',
  'Akaki Kality',
  'Arada',
  'Bole',
  'Gulele',
  'Kirkos',
  'Kolfe Keranio',
  'Lemi Kura',
  'Lideta',
  'Nifas Silk-Lafto',
  'Yeka',
] as const;

export interface PatientReservation {
  id: string;
  code: string;
  status: ReservationStatus;
  quantity: number;
  price: string;
  expiresAt: string;
  createdAt: string;
  cancelledAt: string | null;
  medicine: {
    genericName: string;
    brandName: string | null;
    strength: string;
    form: string;
  };
  pharmacy: {
    name: string;
    address: string;
    phone: string;
    subCity: string;
  };
}
