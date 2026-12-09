import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import PatientHomePage from '@/app/(patient)/patient/page';
import { AuthProvider } from '@/components/auth-provider';
import { MedicineSearchView } from '@/components/patient/medicine-search-view';
import { PharmacistInventoryView } from '@/components/pharmacist/inventory-view';
import { ToastProvider } from '@/components/toast-provider';
import * as apiClient from '@/lib/api-client';
import { ApiClientError } from '@/lib/error-messages';
import type { OfferSummary, PharmacyInventoryItem } from '@/lib/types';
import { IntlTestWrapper } from './test-utils';

const pushMock = vi.fn();
const replaceMock = vi.fn();
let currentSearchParams = new URLSearchParams();

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: pushMock,
    replace: replaceMock,
    refresh: vi.fn(),
  }),
  useSearchParams: () => currentSearchParams,
  usePathname: () => '/patient/search',
}));

const sampleOffers: OfferSummary[] = [
  {
    inventoryId: '10000000-0000-4000-8000-000000000001',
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
      subCity: 'Bole',
      address: 'Bole Road',
      latitude: 9.0,
      longitude: 38.78,
      phone: '+251900000001',
      verificationStatus: 'VERIFIED',
    },
    price: '55.00',
    quantityAvailable: 14,
    stockLevel: 'IN_STOCK',
    distanceKm: null,
  },
  {
    inventoryId: '10000000-0000-4000-8000-000000000002',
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
      subCity: 'Arada',
      address: 'Churchill Ave',
      latitude: 9.03,
      longitude: 38.75,
      phone: '+251900000002',
      verificationStatus: 'VERIFIED',
    },
    price: '72.00',
    quantityAvailable: 3,
    stockLevel: 'LOW_STOCK',
    distanceKm: null,
  },
];

const sampleInventory: PharmacyInventoryItem[] = [
  {
    id: 'inv-1',
    pharmacyId: 'pharm-1',
    medicineId: 'med-1',
    quantityTotal: 8,
    quantityReserved: 3,
    price: '60.00',
    isListed: true,
    updatedAt: new Date().toISOString(),
    medicine: sampleOffers[0]!.medicine,
  },
  {
    id: 'inv-2',
    pharmacyId: 'pharm-1',
    medicineId: 'med-2',
    quantityTotal: 2,
    quantityReserved: 0,
    price: '120.00',
    isListed: true,
    updatedAt: new Date().toISOString(),
    medicine: {
      id: 'med-2',
      genericName: 'Amlodipine',
      brandName: 'Amlodipine',
      strength: '5 mg',
      form: 'TABLET',
      requiresPrescription: false,
      localizedNames: { am: 'አምሎዲፒን' },
    },
  },
];

function renderApp(ui: React.ReactElement) {
  return render(
    <IntlTestWrapper locale="en">
      <AuthProvider>
        <ToastProvider>{ui}</ToastProvider>
      </AuthProvider>
    </IntlTestWrapper>,
  );
}

describe('patient and pharmacist sprint 1 workflows', () => {
  beforeEach(() => {
    pushMock.mockReset();
    replaceMock.mockReset();
    currentSearchParams = new URLSearchParams();
    apiClient.setClientSession({
      accessToken: 'test-token',
      expiresInSeconds: 900,
      user: {
        id: 'u1',
        phone: null,
        email: 'patient1@tenabridge.test',
        firstName: 'Mulu',
        lastName: 'Tesfaye',
        role: 'PATIENT',
        status: 'ACTIVE',
        preferredLocale: 'en',
        createdAt: new Date().toISOString(),
      },
    });
  });

  it('renders patient dashboard and navigates to search with query', () => {
    renderApp(<PatientHomePage />);
    expect(screen.getByText('Hello, Mulu')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Search for a medicine'), {
      target: { value: 'Metformin' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Search pharmacies' }));
    expect(pushMock).toHaveBeenCalledWith('/patient/search?q=Metformin');
  });

  it('handles medicine search results, empty/error states, and pharmacy comparison', async () => {
    const searchSpy = vi.spyOn(apiClient, 'searchMedicines').mockResolvedValueOnce({
      data: sampleOffers,
      meta: { page: 1, limit: 40, total: 2, totalPages: 1 },
    });

    currentSearchParams = new URLSearchParams('q=Metformin');
    renderApp(<MedicineSearchView />);

    expect(await screen.findByText('Sunshine Pharmacy')).toBeTruthy();
    expect(screen.getByText('Addis Care Pharmacy')).toBeTruthy();
    expect(screen.getByText('2 offers found')).toBeTruthy();

    // Select both offers for comparison
    const compareButtons = screen.getAllByRole('button', { name: 'Compare' });
    fireEvent.click(compareButtons[0]!);
    fireEvent.click(compareButtons[1]!);

    fireEvent.click(screen.getByRole('button', { name: /Compare offers \(2\)/i }));
    expect(await screen.findByText('Pharmacy offer comparison')).toBeTruthy();
    expect(screen.getByText('Best price')).toBeTruthy();

    // Close dialog and test error + empty states
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[1]!);
    searchSpy.mockRejectedValueOnce(new ApiClientError(500, 'INTERNAL_ERROR', 'errors.internal'));
    fireEvent.change(screen.getByRole('searchbox', { name: 'Find medicines' }), {
      target: { value: 'Insulin' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));

    expect(await screen.findByText('Could not load search results')).toBeTruthy();

    searchSpy.mockResolvedValueOnce({
      data: [],
      meta: { page: 1, limit: 40, total: 0, totalPages: 0 },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No matching pharmacy offers found')).toBeTruthy();
  });

  it('loads pharmacist inventory, validates edits, and updates price/stock', async () => {
    apiClient.setClientSession({
      accessToken: 'pharma-token',
      expiresInSeconds: 900,
      user: {
        id: 'p1',
        phone: null,
        email: 'pharmacist1@tenabridge.test',
        firstName: 'Senait',
        lastName: 'Kebede',
        role: 'PHARMACIST',
        status: 'ACTIVE',
        preferredLocale: 'en',
        createdAt: new Date().toISOString(),
      },
    });

    const listSpy = vi
      .spyOn(apiClient, 'listPharmacyInventory')
      .mockResolvedValue({
        data: sampleInventory,
        meta: { page: 1, limit: 100, total: 2, totalPages: 1 },
      });
    const updateSpy = vi
      .spyOn(apiClient, 'updatePharmacyInventoryItem')
      .mockResolvedValue({ ...sampleInventory[0]!, price: '49.50', quantityTotal: 25 });

    renderApp(<PharmacistInventoryView />);

    expect(await screen.findByText(/2 medicines are running low or out of stock/i)).toBeTruthy();
    expect(screen.getAllByText('Metformin').length).toBeGreaterThan(0);

    // Open Edit dialog for Metformin (reserved = 3)
    fireEvent.click(screen.getByTestId('edit-item-med-1'));
    const priceInput = await screen.findByLabelText(/Unit price \(ETB\)/i);
    const qtyInput = screen.getByLabelText(/Total stock quantity/i);

    // Reject invalid price and stock below reserved (3)
    fireEvent.change(priceInput, { target: { value: '-10' } });
    fireEvent.change(qtyInput, { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByText(/Price cannot be negative/i)).toBeTruthy();
    expect(screen.getByText(/Total stock cannot be less than reserved stock \(3\)/i)).toBeTruthy();
    expect(updateSpy).not.toHaveBeenCalled();

    // Valid update submits and refreshes inventory
    fireEvent.change(priceInput, { target: { value: '49.50' } });
    fireEvent.change(qtyInput, { target: { value: '25' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith('med-1', {
        quantityTotal: 25,
        price: '49.50',
        isListed: true,
        movementType: 'ADJUSTMENT',
      });
      expect(listSpy).toHaveBeenCalledTimes(2);
    });

    // Test restock validation (required reason) and valid restock stock update
    const restockSpy = vi
      .spyOn(apiClient, 'restockPharmacyInventory')
      .mockResolvedValue({
        id: 'inv-1',
        quantityTotal: 35,
        quantityReserved: 3,
        price: '49.50',
        isListed: true,
      });

    fireEvent.click(screen.getByTestId('restock-item-med-1'));
    expect(await screen.findByText(/Reason for change/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(await screen.findByText(/Please enter a brief reason/i)).toBeTruthy();
    expect(restockSpy).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/Reason for change/i), {
      target: { value: 'New batch arrived' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));

    await waitFor(() => {
      expect(restockSpy).toHaveBeenCalledWith('med-1', {
        quantity: 10,
        reason: 'New batch arrived',
      });
      expect(listSpy).toHaveBeenCalledTimes(3);
    });
  });
});
