'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Award, MapPin, X } from 'lucide-react';
import { Badge, StockBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { formatMoney, getMedicinePrimaryName } from '@/lib/format';
import type { OfferSummary } from '@/lib/types';

export function CompareOffersDialog({
  open,
  offers,
  onClose,
  onRemove,
  onClear,
}: {
  open: boolean;
  offers: OfferSummary[];
  onClose: () => void;
  onRemove: (inventoryId: string) => void;
  onClear: () => void;
}) {
  const t = useTranslations('patient');
  const tCommon = useTranslations('common');
  const locale = useLocale();

  const lowestPrice =
    offers.length > 0 ? Math.min(...offers.map((item) => Number(item.price))) : Infinity;
  const highestStock =
    offers.length > 0 ? Math.max(...offers.map((item) => item.quantityAvailable)) : 0;

  const stockLabel = (level: OfferSummary['stockLevel']) =>
    level === 'IN_STOCK' ? t('inStock') : level === 'LOW_STOCK' ? t('lowStock') : t('outOfStock');

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('compareDrawerTitle')}
      description={t('compareSubtitle')}
      className="sm:max-w-3xl"
    >
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          {offers.map((offer) => {
            const isLowest = Number(offer.price) === lowestPrice;
            const isHighest = offer.quantityAvailable === highestStock && highestStock > 0;
            return (
              <div
                key={offer.inventoryId}
                className="relative flex flex-col justify-between rounded-2xl border border-border bg-surface-elevated p-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-bold text-foreground">{offer.pharmacy.name}</h3>
                      <p className="text-xs text-muted-foreground">
                        {offer.pharmacy.subCity}
                        {offer.pharmacy.address ? ` · ${offer.pharmacy.address}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemove(offer.inventoryId)}
                      aria-label={`${t('removeFromCompare')} ${offer.pharmacy.name}`}
                      className="-mr-1 -mt-1 inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl text-muted-foreground hover:bg-muted hover:text-foreground"
                    >
                      <X size={16} aria-hidden="true" />
                    </button>
                  </div>

                  <p className="mt-2 text-sm font-medium text-foreground">
                    {getMedicinePrimaryName(offer.medicine, locale)} · {offer.medicine.strength}
                  </p>

                  <div className="mt-3 flex items-baseline justify-between gap-2">
                    <span className="text-xl font-bold tabular-nums text-primary">
                      {t('priceEtb', { price: formatMoney(offer.price) })}
                    </span>
                    <StockBadge level={offer.stockLevel} label={stockLabel(offer.stockLevel)} />
                  </div>
                </div>

                <div className="mt-3 space-y-2 border-t border-border pt-3 text-sm">
                  <div className="flex items-center justify-between text-muted-foreground">
                    <span>{t('unitsAvailable', { count: offer.quantityAvailable })}</span>
                    {offer.distanceKm != null ? (
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <MapPin size={14} aria-hidden="true" />
                        {t('distanceKm', { km: offer.distanceKm.toFixed(1) })}
                      </span>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {isLowest ? (
                      <Badge variant="accent">
                        <Award size={13} aria-hidden="true" />
                        <span>{t('lowestPrice')}</span>
                      </Badge>
                    ) : null}
                    {isHighest && offers.length > 1 ? (
                      <Badge variant="secondary">{t('highestStock')}</Badge>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <Button variant="ghost" size="sm" onClick={onClear}>
            {t('clearComparison')}
          </Button>
          <Button variant="primary" onClick={onClose}>
            {tCommon('close')}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
