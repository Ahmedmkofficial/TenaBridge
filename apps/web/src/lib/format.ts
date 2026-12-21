import type { MedicineSummary, Role } from '@/lib/types';

export function getRoleHomePath(role: Role | string): string {
  if (role === 'ADMIN') return '/admin';
  return role === 'PHARMACIST' ? '/pharmacist/inventory' : '/patient';
}

export function getMedicinePrimaryName(medicine: MedicineSummary, locale: string): string {
  if (locale === 'am' && medicine.localizedNames?.am) {
    return medicine.localizedNames.am;
  }
  return medicine.genericName;
}

export function getMedicineSecondaryName(medicine: MedicineSummary, locale: string): string | null {
  if (locale === 'am' && medicine.localizedNames?.am) {
    return medicine.brandName && medicine.brandName !== medicine.genericName
      ? `${medicine.genericName} (${medicine.brandName})`
      : medicine.genericName;
  }
  if (medicine.brandName && medicine.brandName !== medicine.genericName) {
    return medicine.brandName;
  }
  if (locale === 'en' && medicine.localizedNames?.am) {
    return medicine.localizedNames.am;
  }
  return null;
}

export function formatMoney(amount: string | number): string {
  const num = typeof amount === 'number' ? amount : Number(amount);
  if (!Number.isFinite(num)) return String(amount);
  return num.toFixed(2);
}

export function formatMedicineForm(form: MedicineSummary['form']): string {
  return form.charAt(0) + form.slice(1).toLowerCase();
}
