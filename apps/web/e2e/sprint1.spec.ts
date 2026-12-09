import { expect, test } from '@playwright/test';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

test.describe('Sprint 1 end-to-end verification', () => {
  test('theme, locale switching, and responsive auth layout at 360px, 768px, and 1280px', async ({
    page,
  }) => {
    for (const viewport of [
      { width: 360, height: 800 },
      { width: 768, height: 1024 },
      { width: 1280, height: 800 },
    ]) {
      await page.setViewportSize(viewport);
      await page.goto('/login');

      // English must be the first-time default
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');
      await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();

      // Verify no horizontal overflow on mobile/tablet/desktop
      const hasOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      );
      expect(hasOverflow).toBe(false);
    }

    // Switch to Amharic and confirm persistence across reload
    await page.getByTestId('lang-am').click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'am');
    await expect(page.getByRole('heading', { name: 'እንኳን ደህና መጡ' })).toBeVisible();

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('lang', 'am');

    // Switch back to English
    await page.getByTestId('lang-en').click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');

    // Toggle dark theme and confirm persistence across reload
    const themeToggle = page.getByTestId('theme-toggle');
    await themeToggle.click();
    await expect(page.locator('html')).toHaveClass(/dark/);
    await page.reload();
    await expect(page.locator('html')).toHaveClass(/dark/);

    // Switch back to light theme
    await page.getByTestId('theme-toggle').click();
    await expect(page.locator('html')).not.toHaveClass(/dark/);
  });

  test('patient searches and compares offers, pharmacist updates price/stock, second pharmacist is isolated, and patient sees updated price', async ({
    page,
    request,
  }) => {
    // Capture pharmacist1's original Metformin inventory row so we can restore it cleanly afterward
    const pharmaLoginRes = await request.post(`${API_URL}/api/v1/auth/login`, {
      data: { identifier: 'pharmacist1@tenabridge.test', password: 'Demo-Pharma-123' },
    });
    expect(pharmaLoginRes.ok()).toBe(true);
    const pharmaToken = (await pharmaLoginRes.json()).data.accessToken as string;

    const invRes = await request.get(`${API_URL}/api/v1/pharmacy/inventory?q=Metformin&limit=20`, {
      headers: { Authorization: `Bearer ${pharmaToken}` },
    });
    expect(invRes.ok()).toBe(true);
    const metforminItems = (await invRes.json()).data as Array<{
      id: string;
      pharmacyId: string;
      medicineId: string;
      quantityTotal: number;
      price: string;
      isListed: boolean;
      medicine: { genericName: string; strength: string };
    }>;
    const targetItem =
      metforminItems.find((item) => item.medicine.strength === '500 mg') ?? metforminItems[0]!;
    expect(targetItem).toBeTruthy();

    const originalPrice = targetItem.price;
    const originalQty = targetItem.quantityTotal;
    const originalListed = targetItem.isListed;
    const testNewPrice = '29.25';
    const testNewQty = Math.max(originalQty + 5, 25);

    try {
      // 1. Patient logs in (360px mobile-first viewport)
      await page.setViewportSize({ width: 360, height: 800 });
      await page.goto('/login');
      await page.getByLabel(/Email or phone number/i).fill('patient1@tenabridge.test');
      await page.getByLabel(/^Password/i).fill('Demo-Patient-123');
      await page.getByRole('button', { name: 'Sign in' }).click();

      await expect(page).toHaveURL(/\/patient$/);
      await expect(page.getByRole('heading', { name: /Hello, Mulu/i })).toBeVisible();

      // Confirm access token is NOT persisted in localStorage
      const storedToken = await page.evaluate(() => window.localStorage.getItem('accessToken'));
      expect(storedToken).toBeNull();

      // Reload verifies HttpOnly refresh cookie restores session cleanly without flash/logout
      await page.reload();
      await expect(page).toHaveURL(/\/patient$/);
      await expect(page.getByRole('heading', { name: /Hello, Mulu/i })).toBeVisible();

      // 2. Patient searches for Metformin and compares offers
      await page.getByLabel('Search for a medicine').fill('Metformin');
      await page.getByRole('button', { name: 'Search pharmacies' }).click();

      await expect(page).toHaveURL(/\/patient\/search\?q=Metformin/);
      const cards = page.getByTestId('offer-card');
      await expect(cards.first()).toBeVisible();
      const cardCount = await cards.count();
      expect(cardCount).toBeGreaterThanOrEqual(2);

      // Select two offers for comparison
      await cards.nth(0).getByRole('button', { name: 'Compare' }).click();
      await cards.nth(1).getByRole('button', { name: 'Compare' }).click();
      await page.getByRole('button', { name: /Compare offers \(2\)/i }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await expect(page.getByText('Pharmacy offer comparison')).toBeVisible();
      await page.getByRole('button', { name: 'Close' }).last().click();

      // Open offer detail
      await cards.first().getByRole('button', { name: 'View pharmacy details' }).click();
      const offerDialog = page.getByRole('dialog');
      await expect(offerDialog).toBeVisible();
      await expect(offerDialog.getByText('Verified pharmacy')).toBeVisible();
      await offerDialog.getByRole('button', { name: 'Close' }).last().click();

      // Patient logs out cleanly
      await page.getByRole('link', { name: 'Account' }).click();
      await expect(page).toHaveURL(/\/patient\/profile/);
      await page.getByTestId('logout-button').click();
      await expect(page).toHaveURL(/\/login/);

      // 3. Pharmacist 1 logs in (1280px desktop viewport) and updates Metformin price & stock
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.getByLabel(/Email or phone number/i).fill('pharmacist1@tenabridge.test');
      await page.getByLabel(/^Password/i).fill('Demo-Pharma-123');
      await page.getByRole('button', { name: 'Sign in' }).click();

      await expect(page).toHaveURL(/\/pharmacist\/inventory/);
      await expect(page.getByRole('heading', { name: 'Pharmacy inventory' })).toBeVisible();

      // Reload verifies pharmacist session restoration and role route guard
      await page.reload();
      await expect(page).toHaveURL(/\/pharmacist\/inventory/);
      await expect(page.getByRole('heading', { name: 'Pharmacy inventory' })).toBeVisible();

      await page.getByTestId(`edit-item-${targetItem.medicineId}`).click();
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();

      // Reject negative stock & negative price first
      await dialog.getByLabel(/Unit price/i).fill('-15');
      await dialog.getByLabel(/Total stock quantity/i).fill('-2');
      await dialog.getByRole('button', { name: 'Save changes' }).click();
      await expect(dialog.getByText(/Price cannot be negative/i)).toBeVisible();
      await expect(dialog.getByText(/Stock quantity cannot be negative/i)).toBeVisible();

      // Submit valid price and stock update
      await dialog.getByLabel(/Unit price/i).fill(testNewPrice);
      await dialog.getByLabel(/Total stock quantity/i).fill(String(testNewQty));
      await dialog.getByRole('checkbox').check();
      await dialog.getByRole('button', { name: 'Save changes' }).click();

      await expect(dialog).toBeHidden();
      const updatedRow = page.getByTestId(`inventory-row-${targetItem.medicineId}`);
      await expect(updatedRow).toContainText(`${testNewPrice} ETB`);

      await page.getByTestId('logout-button').click();
      await expect(page).toHaveURL(/\/login/);

      // 4. Pharmacist 2 cannot see Pharmacist 1's updated price in their own pharmacy inventory
      await page.getByLabel(/Email or phone number/i).fill('pharmacist2@tenabridge.test');
      await page.getByLabel(/^Password/i).fill('Demo-Pharma-123');
      await page.getByRole('button', { name: 'Sign in' }).click();
      await expect(page).toHaveURL(/\/pharmacist\/inventory/);

      await expect(page.locator('table')).not.toContainText(`${testNewPrice} ETB`);

      await page.getByTestId('logout-button').click();
      await expect(page).toHaveURL(/\/login/);

      // 5. Patient searches again and sees the updated price & stock from Pharmacist 1
      await page.getByLabel(/Email or phone number/i).fill('patient1@tenabridge.test');
      await page.getByLabel(/^Password/i).fill('Demo-Patient-123');
      await page.getByRole('button', { name: 'Sign in' }).click();

      await expect(page).toHaveURL(/\/patient$/);
      await page.getByLabel('Search for a medicine').fill('Metformin');
      await page.getByRole('button', { name: 'Search pharmacies' }).click();

      await expect(page.getByTestId('offer-card').first()).toContainText(`${testNewPrice} ETB`);
      await expect(page.getByTestId('offer-card').first()).toContainText('Sunshine Pharmacy');
    } finally {
      // Restore pharmacist1's seeded inventory row cleanly
      await request.put(`${API_URL}/api/v1/pharmacy/inventory/${targetItem.medicineId}`, {
        headers: { Authorization: `Bearer ${pharmaToken}` },
        data: {
          quantityTotal: originalQty,
          price: originalPrice,
          isListed: originalListed,
          movementType: 'ADJUSTMENT',
          note: 'Restore seeded demo baseline after E2E test',
        },
      });
    }
  });

  test('enforces route protection for unauthenticated users and cross-role access, and supports mobile pharmacist inventory', async ({
    page,
    request,
  }) => {
    // Unauthenticated navigation to protected routes redirects to /login
    await page.goto('/patient');
    await expect(page).toHaveURL(/\/login/);

    await page.goto('/pharmacist/inventory');
    await expect(page).toHaveURL(/\/login/);

    // Registration form validates password length & email format
    await page.goto('/register');
    await page.getByLabel(/First name/i).fill('Test');
    await page.getByLabel(/Last name/i).fill('Patient');
    await page.getByLabel(/Email address/i).fill('invalid-email');
    await page.getByLabel(/^Password/i).fill('short');
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByText(/Enter a valid email address/i)).toBeVisible();
    await expect(page.getByText(/Password must be at least 8 characters/i)).toBeVisible();

    // Logged-in patient attempting to visit pharmacist route is redirected to /patient
    await page.goto('/login');
    await page.getByLabel(/Email or phone number/i).fill('patient1@tenabridge.test');
    await page.getByLabel(/^Password/i).fill('Demo-Patient-123');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/patient$/);

    await page.goto('/pharmacist/inventory');
    await expect(page).toHaveURL(/\/patient$/);
    await page.getByRole('link', { name: 'Account' }).click();
    await page.getByTestId('logout-button').click();
    await expect(page).toHaveURL(/\/login/);

    // Pharmacist can use mobile inventory view (360px) and restock with required reason
    const pharmaLoginRes = await request.post(`${API_URL}/api/v1/auth/login`, {
      data: { identifier: 'pharmacist1@tenabridge.test', password: 'Demo-Pharma-123' },
    });
    const pharmaToken = (await pharmaLoginRes.json()).data.accessToken as string;
    const invRes = await request.get(`${API_URL}/api/v1/pharmacy/inventory?limit=5`, {
      headers: { Authorization: `Bearer ${pharmaToken}` },
    });
    const firstItem = (await invRes.json()).data[0] as {
      medicineId: string;
      quantityTotal: number;
      price: string;
      isListed: boolean;
    };

    try {
      await page.setViewportSize({ width: 360, height: 800 });
      await page.getByLabel(/Email or phone number/i).fill('pharmacist1@tenabridge.test');
      await page.getByLabel(/^Password/i).fill('Demo-Pharma-123');
      await page.getByRole('button', { name: 'Sign in' }).click();
      await expect(page).toHaveURL(/\/pharmacist\/inventory/);

      const card = page.getByTestId(`inventory-card-${firstItem.medicineId}`);
      await expect(card).toBeVisible();
      await card.getByRole('button', { name: 'Restock' }).click();
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      await dialog.getByRole('button', { name: 'Confirm' }).click();
      await expect(dialog.getByText(/Please enter a brief reason/i)).toBeVisible();

      await dialog.getByLabel(/Quantity to add/i).fill('4');
      await dialog.getByLabel(/Reason for change/i).fill('Mobile restock check');
      await dialog.getByRole('button', { name: 'Confirm' }).click();
      await expect(dialog).toBeHidden();
      await expect(card).toContainText(`Total stock: ${firstItem.quantityTotal + 4}`);
    } finally {
      await request.put(`${API_URL}/api/v1/pharmacy/inventory/${firstItem.medicineId}`, {
        headers: { Authorization: `Bearer ${pharmaToken}` },
        data: {
          quantityTotal: firstItem.quantityTotal,
          price: firstItem.price,
          isListed: firstItem.isListed,
          movementType: 'ADJUSTMENT',
          note: 'Restore seeded demo baseline after mobile restock E2E test',
        },
      });
    }
  });
});
