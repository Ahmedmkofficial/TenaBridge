'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import {
  adjustPharmacyInventory,
  restockPharmacyInventory,
  updatePharmacyInventoryItem,
} from '@/lib/api-client';
import { resolveApiErrorMessage } from '@/lib/error-messages';
import { getMedicinePrimaryName } from '@/lib/format';
import type { PharmacyInventoryItem } from '@/lib/types';
import {
  validatePriceInput,
  validateRestockInput,
  validateTotalStockInput,
} from '@/lib/validation';

export function EditInventoryDialog({
  item,
  onClose,
  onSuccess,
}: {
  item: PharmacyInventoryItem | null;
  onClose: () => void;
  onSuccess: (message: string) => void;
}) {
  const t = useTranslations('pharmacist');
  const tCommon = useTranslations('common');
  const tErrors = useTranslations('errors');
  const locale = useLocale();

  const [price, setPrice] = useState('');
  const [quantityTotal, setQuantityTotal] = useState('');
  const [isListed, setIsListed] = useState(true);
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<{
    price?: string | undefined;
    quantityTotal?: string | undefined;
  }>({});
  const [submitError, setSubmitError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!item) return;
    setPrice(item.price);
    setQuantityTotal(String(item.quantityTotal));
    setIsListed(item.isListed);
    setNote(item.lastNote ?? '');
    setErrors({});
    setSubmitError('');
  }, [item]);

  if (!item || !item.medicine) return null;
  const medicineName = getMedicinePrimaryName(item.medicine, locale);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!item || saving) return;

    const priceErrorKey = validatePriceInput(price);
    const stockCheck = validateTotalStockInput(quantityTotal, item.quantityReserved);

    const nextErrors: { price?: string; quantityTotal?: string } = {};
    if (priceErrorKey) {
      nextErrors.price = t(`validation.${priceErrorKey}`);
    }
    if (stockCheck.errorKey) {
      nextErrors.quantityTotal =
        stockCheck.errorKey === 'stockBelowReserved'
          ? t('validation.stockBelowReserved', { reserved: item.quantityReserved })
          : t(`validation.${stockCheck.errorKey}`);
    }

    if (nextErrors.price || nextErrors.quantityTotal || stockCheck.value === undefined) {
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    setSubmitError('');
    setSaving(true);
    try {
      await updatePharmacyInventoryItem(item.medicineId, {
        quantityTotal: stockCheck.value,
        price: Number(price.trim()).toFixed(2),
        isListed,
        movementType: 'ADJUSTMENT',
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      onSuccess(t('updateSuccess', { medicine: medicineName }));
    } catch (error) {
      setSubmitError(resolveApiErrorMessage(error, (key) => tErrors(key)));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={Boolean(item)}
      onClose={onClose}
      title={t('editItem')}
      description={`${medicineName} · ${item.medicine.strength}`}
    >
      <form className="space-y-4" onSubmit={handleSubmit} noValidate>
        <FormField id="edit-price" label={t('priceLabel')} error={errors.price} required>
          <Input
            id="edit-price"
            name="price"
            inputMode="decimal"
            value={price}
            hasError={Boolean(errors.price)}
            onChange={(event) => {
              setPrice(event.target.value);
              if (errors.price) setErrors((prev) => ({ ...prev, price: undefined }));
            }}
            required
          />
        </FormField>

        <FormField
          id="edit-quantity-total"
          label={t('quantityTotalLabel')}
          hint={
            item.quantityReserved > 0
              ? t('reservedNote', { count: item.quantityReserved })
              : undefined
          }
          error={errors.quantityTotal}
          required
        >
          <Input
            id="edit-quantity-total"
            name="quantityTotal"
            type="number"
            min={item.quantityReserved}
            step={1}
            value={quantityTotal}
            hasError={Boolean(errors.quantityTotal)}
            onChange={(event) => {
              setQuantityTotal(event.target.value);
              if (errors.quantityTotal) {
                setErrors((prev) => ({ ...prev, quantityTotal: undefined }));
              }
            }}
            required
          />
        </FormField>

        <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-border bg-background/70 px-3.5 py-2">
          <input
            type="checkbox"
            checked={isListed}
            onChange={(event) => setIsListed(event.target.checked)}
            className="h-5 w-5 accent-primary"
          />
          <span className="text-sm font-medium text-foreground">{t('isListedLabel')}</span>
        </label>

        <FormField id="edit-note" label={t('noteLabel')}>
          <Input
            id="edit-note"
            name="note"
            maxLength={300}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </FormField>

        {submitError ? (
          <div
            role="alert"
            className="rounded-xl border border-destructive/35 bg-destructive-soft px-3.5 py-2.5 text-sm font-medium text-destructive"
          >
            {submitError}
          </div>
        ) : null}

        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose} disabled={saving}>
            {tCommon('cancel')}
          </Button>
          <Button type="submit" loading={saving}>
            {saving ? t('updating') : tCommon('save')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function StockActionDialog({
  item,
  mode,
  onClose,
  onSuccess,
}: {
  item: PharmacyInventoryItem | null;
  mode: 'restock' | 'adjust';
  onClose: () => void;
  onSuccess: (message: string) => void;
}) {
  const t = useTranslations('pharmacist');
  const tCommon = useTranslations('common');
  const tErrors = useTranslations('errors');
  const locale = useLocale();

  const [value, setValue] = useState('');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<{
    value?: string | undefined;
    reason?: string | undefined;
  }>({});
  const [submitError, setSubmitError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!item) return;
    setValue(mode === 'restock' ? '10' : String(item.quantityTotal));
    setReason('');
    setErrors({});
    setSubmitError('');
  }, [item, mode]);

  if (!item || !item.medicine) return null;
  const medicineName = getMedicinePrimaryName(item.medicine, locale);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!item || saving) return;

    setSubmitError('');
    if (mode === 'restock') {
      const check = validateRestockInput(value, reason);
      if (check.qtyError || check.reasonError || check.quantity === undefined) {
        setErrors({
          ...(check.qtyError ? { value: t(`validation.${check.qtyError}`) } : {}),
          ...(check.reasonError ? { reason: t(`validation.${check.reasonError}`) } : {}),
        });
        return;
      }

      setErrors({});
      setSaving(true);
      try {
        await restockPharmacyInventory(item.medicineId, {
          quantity: check.quantity,
          reason: reason.trim(),
        });
        onSuccess(t('restockSuccess', { medicine: medicineName, quantity: check.quantity }));
      } catch (error) {
        setSubmitError(resolveApiErrorMessage(error, (key) => tErrors(key)));
      } finally {
        setSaving(false);
      }
    } else {
      const check = validateTotalStockInput(value, item.quantityReserved);
      const reasonErr = reason.trim().length < 1 ? t('validation.reasonRequired') : undefined;
      if (check.errorKey || reasonErr || check.value === undefined) {
        setErrors({
          ...(check.errorKey
            ? {
                value:
                  check.errorKey === 'stockBelowReserved'
                    ? t('validation.stockBelowReserved', { reserved: item.quantityReserved })
                    : t(`validation.${check.errorKey}`),
              }
            : {}),
          ...(reasonErr ? { reason: reasonErr } : {}),
        });
        return;
      }

      setErrors({});
      setSaving(true);
      try {
        await adjustPharmacyInventory(item.medicineId, {
          quantityTotal: check.value,
          reason: reason.trim(),
        });
        onSuccess(t('adjustSuccess', { medicine: medicineName }));
      } catch (error) {
        setSubmitError(resolveApiErrorMessage(error, (key) => tErrors(key)));
      } finally {
        setSaving(false);
      }
    }
  }

  return (
    <Dialog
      open={Boolean(item)}
      onClose={onClose}
      title={mode === 'restock' ? t('restockItem') : t('adjustItem')}
      description={`${medicineName} · ${item.medicine.strength}`}
    >
      <form className="space-y-4" onSubmit={handleSubmit} noValidate>
        <FormField
          id="stock-action-value"
          label={mode === 'restock' ? t('restockQtyLabel') : t('quantityTotalLabel')}
          hint={
            mode === 'adjust' && item.quantityReserved > 0
              ? t('reservedNote', { count: item.quantityReserved })
              : undefined
          }
          error={errors.value}
          required
        >
          <Input
            id="stock-action-value"
            name="stockValue"
            type="number"
            min={mode === 'restock' ? 1 : item.quantityReserved}
            step={1}
            value={value}
            hasError={Boolean(errors.value)}
            onChange={(event) => {
              setValue(event.target.value);
              if (errors.value) setErrors((prev) => ({ ...prev, value: undefined }));
            }}
            required
          />
        </FormField>

        <FormField id="stock-action-reason" label={t('reasonLabel')} error={errors.reason} required>
          <Input
            id="stock-action-reason"
            name="reason"
            maxLength={300}
            value={reason}
            hasError={Boolean(errors.reason)}
            onChange={(event) => {
              setReason(event.target.value);
              if (errors.reason) setErrors((prev) => ({ ...prev, reason: undefined }));
            }}
            required
          />
        </FormField>

        {submitError ? (
          <div
            role="alert"
            className="rounded-xl border border-destructive/35 bg-destructive-soft px-3.5 py-2.5 text-sm font-medium text-destructive"
          >
            {submitError}
          </div>
        ) : null}

        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose} disabled={saving}>
            {tCommon('cancel')}
          </Button>
          <Button type="submit" loading={saving}>
            {saving ? t('updating') : tCommon('confirm')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
