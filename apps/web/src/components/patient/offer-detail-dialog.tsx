
'use client';

import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import {
  Building2,
  Clock,
  FileCheck2,
  MapPin,
  Phone,
  ShieldCheck,
} from 'lucide-react';

import { Badge, StockBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { ErrorState, LoadingSkeleton } from '@/components/ui/states';
import { createReservation, getOfferDetail } from '@/lib/api-client';
import { resolveApiErrorMessage } from '@/lib/error-messages';
import {
  formatMedicineForm,
  formatMoney,
  getMedicinePrimaryName,
  getMedicineSecondaryName,
} from '@/lib/format';

import type {
  OfferDetail,
  OfferSummary,
  ReservationResult,
} from '@/lib/types';

export function OfferDetailDialog({
  offer,
  onClose,
}: {
  offer: OfferSummary | null;
  onClose: () => void;
}) {
  const t = useTranslations('patient');
  const tCommon = useTranslations('common');
  const tErrors = useTranslations('errors');
  const locale = useLocale();

  const [detail, setDetail] = useState<OfferDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [reserving, setReserving] = useState(false);
  const [reservation, setReservation] =
    useState<ReservationResult | null>(null);
  const [reservationError, setReservationError] = useState('');

  useEffect(() => {
    if (!offer) {
      setDetail(null);
      setError('');
      return;
    }

    let cancelled = false;

    setLoading(true);
    setError('');
    setQuantity(1);
    setReservation(null);
    setReservationError('');

    void getOfferDetail(offer.inventoryId)
      .then((data) => {
        if (!cancelled) {
          setDetail({
            ...data,
            distanceKm: offer.distanceKm ?? data.distanceKm ?? null,
          });
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(resolveApiErrorMessage(err, (key) => tErrors(key)));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [offer, tErrors]);

  const activeOffer = detail ?? offer;

  async function handleReserve() {
    if (!offer || !activeOffer || reserving || reservation) {
      return;
    }

    if (activeOffer.medicine.requiresPrescription) {
      return;
    }

    if (
      quantity < 1 ||
      quantity > activeOffer.quantityAvailable
    ) {
      return;
    }

    setReserving(true);
    setReservationError('');

    try {
      const result = await createReservation({
        inventoryId: offer.inventoryId,
        quantity,
        idempotencyKey: crypto.randomUUID(),
      });

      setReservation(result);
    } catch (err) {
      setReservationError(
        resolveApiErrorMessage(err, (key) => tErrors(key)),
      );
    } finally {
      setReserving(false);
    }
  }

  const stockLabel =
    activeOffer?.stockLevel === 'IN_STOCK'
      ? t('inStock')
      : activeOffer?.stockLevel === 'LOW_STOCK'
        ? t('lowStock')
        : t('outOfStock');

  return (
    <Dialog
      open={Boolean(offer)}
      onClose={onClose}
      title={t('offerDetailTitle')}
    >
      {loading && !detail ? <LoadingSkeleton count={1} /> : null}

      {error ? (
        <ErrorState title={t('errorTitle')} message={error} />
      ) : null}

      {activeOffer && !error ? (
        <div className="space-y-5">
          <div className="rounded-2xl border border-border bg-surface-elevated p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-foreground">
                  {getMedicinePrimaryName(activeOffer.medicine, locale)}
                </h3>

                {getMedicineSecondaryName(activeOffer.medicine, locale) ? (
                  <p className="text-sm text-muted-foreground">
                    {getMedicineSecondaryName(activeOffer.medicine, locale)}
                  </p>
                ) : null}

                <p className="mt-1 text-sm text-muted-foreground">
                  {activeOffer.medicine.strength} ·{' '}
                  {formatMedicineForm(activeOffer.medicine.form)}
                </p>
              </div>

              <div className="text-right">
                <p className="text-2xl font-bold tabular-nums text-primary">
                  {t('priceEtb', {
                    price: formatMoney(activeOffer.price),
                  })}
                </p>

                <div className="mt-1 flex justify-end">
                  <StockBadge
                    level={activeOffer.stockLevel}
                    label={stockLabel}
                  />
                </div>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <Badge variant="default">
                {t('unitsAvailable', {
                  count: activeOffer.quantityAvailable,
                })}
              </Badge>

              <Badge
                variant={
                  activeOffer.medicine.requiresPrescription
                    ? 'warning'
                    : 'secondary'
                }
              >
                <FileCheck2 size={14} aria-hidden="true" />
                <span>
                  {activeOffer.medicine.requiresPrescription
                    ? t('prescriptionRequired')
                    : t('otcMedicine')}
                </span>
              </Badge>

              {activeOffer.distanceKm != null ? (
                <Badge variant="info">
                  <MapPin size={14} aria-hidden="true" />
                  <span>
                    {t('distanceKm', {
                      km: activeOffer.distanceKm.toFixed(1),
                    })}
                  </span>
                </Badge>
              ) : null}
            </div>
          </div>

          <div className="space-y-3 rounded-2xl border border-border bg-surface p-4">
            <div className="flex items-center justify-between gap-2">
              <h4 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                <Building2 size={16} aria-hidden="true" />
                <span>{t('pharmacyInfo')}</span>
              </h4>

              {activeOffer.pharmacy.verificationStatus === 'VERIFIED' ? (
                <Badge variant="success">
                  <ShieldCheck size={14} aria-hidden="true" />
                  <span>{t('verifiedPharmacy')}</span>
                </Badge>
              ) : null}
            </div>

            <p className="text-base font-semibold text-foreground">
              {activeOffer.pharmacy.name}
            </p>

            <dl className="space-y-2 text-sm">
              <div className="flex items-start gap-2.5">
                <dt className="sr-only">{t('address')}</dt>
                <MapPin
                  size={16}
                  className="mt-0.5 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <dd className="text-foreground">
                  {activeOffer.pharmacy.subCity}
                  {activeOffer.pharmacy.address
                    ? ` · ${activeOffer.pharmacy.address}`
                    : ''}
                </dd>
              </div>

              <div className="flex items-center gap-2.5">
                <dt className="sr-only">{t('phone')}</dt>
                <Phone
                  size={16}
                  className="shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <dd className="tabular-nums text-foreground">
                  {activeOffer.pharmacy.phone}
                </dd>
              </div>

              {activeOffer.pharmacy.licenseNumber ? (
                <div className="text-xs text-muted-foreground">
                  {t('license')}: {activeOffer.pharmacy.licenseNumber}
                </div>
              ) : null}
            </dl>

            {detail?.holdHours ? (
              <p className="flex items-center gap-2 rounded-xl bg-muted px-3 py-2 text-xs font-medium text-muted-foreground">
                <Clock size={14} aria-hidden="true" />
                <span>
                  {t('holdWindowInfo', {
                    hours: detail.holdHours,
                  })}
                </span>
              </p>
            ) : null}
          </div>

          {reservation ? (
            <div className="space-y-2 rounded-2xl border border-border bg-surface p-4">
              <p className="font-semibold text-foreground">
                {t('reservationSuccess')}
              </p>

              <p className="text-sm text-muted-foreground">
                {t('reservationCode')}: <strong>{reservation.code}</strong>
              </p>

              <p className="text-sm text-muted-foreground">
                {t('reservationExpires')}:{' '}
                {new Date(reservation.expiresAt).toLocaleString(locale)}
              </p>
            </div>
          ) : activeOffer.medicine.requiresPrescription ? (
            <div className="rounded-xl border border-border bg-muted p-3 text-sm text-muted-foreground">
              {t('prescriptionNeededMessage')}
            </div>
          ) : (
            <div className="space-y-3 rounded-2xl border border-border bg-surface p-4">
              <label
                htmlFor="reservation-quantity"
                className="block text-sm font-medium text-foreground"
              >
                {t('quantityLabel')}
              </label>

              <input
                id="reservation-quantity"
                type="number"
                min={1}
                max={activeOffer.quantityAvailable}
                value={quantity}
                onChange={(event) => {
                  const value = Number(event.target.value);
                  setQuantity(
                    Number.isFinite(value) ? value : 1,
                  );
                }}
                className="min-h-11 w-full rounded-xl border border-border bg-background px-3 text-foreground"
                disabled={reserving || activeOffer.quantityAvailable < 1}
              />

              {reservationError ? (
                <p role="alert" className="text-sm text-destructive">
                  {reservationError}
                </p>
              ) : null}

              <Button
  className="w-full"
  onClick={handleReserve}
  loading={reserving}
  disabled={reserving || quantity < 1 || quantity > activeOffer.quantityAvailable}
>
  {t('reserveButton')}
</Button>
            </div>
          )}

          <div className="flex justify-end">
            <Button variant="secondary" onClick={onClose}>
              {tCommon('close')}
            </Button>
          </div>
        </div>
      ) : null}
    </Dialog>
  );
}
