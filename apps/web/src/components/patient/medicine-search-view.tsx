'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { Check, MapPin, Scale, Search, ShieldCheck, X } from 'lucide-react';
import { CompareOffersDialog } from '@/components/patient/compare-offers-dialog';
import { OfferDetailDialog } from '@/components/patient/offer-detail-dialog';
import { useToast } from '@/components/toast-provider';
import { Badge, StockBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/ui/states';
import { searchMedicines } from '@/lib/api-client';
import { resolveApiErrorMessage } from '@/lib/error-messages';
import {
  formatMedicineForm,
  formatMoney,
  getMedicinePrimaryName,
  getMedicineSecondaryName,
} from '@/lib/format';
import {
  ADDIS_ABABA_SUB_CITIES,
  type MedicineSortOption,
  type OfferSummary,
} from '@/lib/types';
import { cn } from '@/lib/utils';

export function MedicineSearchView() {
  const t = useTranslations('patient');
  const tCommon = useTranslations('common');
  const tErrors = useTranslations('errors');
  const locale = useLocale();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { showToast } = useToast();

  const initialQuery = searchParams.get('q') ?? '';
  const initialSubCity = searchParams.get('subCity') ?? '';
  const initialSortParam = searchParams.get('sort');
  const initialSort: MedicineSortOption =
    initialSortParam === 'availability' || initialSortParam === 'distance'
      ? initialSortParam
      : 'price';

  const [queryInput, setQueryInput] = useState(initialQuery);
  const [submittedQuery, setSubmittedQuery] = useState(initialQuery);
  const [subCity, setSubCity] = useState(initialSubCity);
  const [sort, setSort] = useState<MedicineSortOption>(initialSort);
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [validationError, setValidationError] = useState('');

  const [offers, setOffers] = useState<OfferSummary[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [hasSearched, setHasSearched] = useState(Boolean(initialQuery.trim()));
  const [loading, setLoading] = useState(Boolean(initialQuery.trim()));
  const [error, setError] = useState('');

  const [selectedOffer, setSelectedOffer] = useState<OfferSummary | null>(null);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareOffers, setCompareOffers] = useState<OfferSummary[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);

  const requestSeq = useRef(0);

  const executeSearch = useCallback(
    async (
      rawQuery: string,
      nextSubCity: string,
      nextSort: MedicineSortOption,
      activeCoords: { lat: number; lng: number } | null,
    ) => {
      const q = rawQuery.trim();
      if (!q) {
        setOffers([]);
        setTotalCount(0);
        setHasSearched(false);
        setLoading(false);
        setError('');
        return;
      }

      const seq = ++requestSeq.current;
      setLoading(true);
      setError('');
      setHasSearched(true);

      try {
        const res = await searchMedicines({
          q,
          ...(nextSubCity ? { subCity: nextSubCity } : {}),
          ...(activeCoords ? { lat: activeCoords.lat, lng: activeCoords.lng } : {}),
          sort: nextSort,
          limit: 40,
        });
        if (seq !== requestSeq.current) return;
        setOffers(res.data);
        setTotalCount(res.meta.total);
      } catch (err) {
        if (seq !== requestSeq.current) return;
        setOffers([]);
        setTotalCount(0);
        setError(resolveApiErrorMessage(err, (key) => tErrors(key)));
      } finally {
        if (seq === requestSeq.current) {
          setLoading(false);
        }
      }
    },
    [tErrors],
  );

  // Sync URL query param changes (e.g. clicking suggestion chips from dashboard)
  useEffect(() => {
    const urlQ = searchParams.get('q') ?? '';
    setQueryInput(urlQ);
    setSubmittedQuery(urlQ);
  }, [searchParams]);

  // Execute search whenever committed query / filter / sort / coords change
  useEffect(() => {
    if (!submittedQuery.trim()) return;
    void executeSearch(submittedQuery, subCity, sort, coords);
  }, [submittedQuery, subCity, sort, coords, executeSearch]);

  // Debounce live typing when length >= 2
  useEffect(() => {
    const trimmed = queryInput.trim();
    if (!trimmed) {
      if (submittedQuery) {
        setSubmittedQuery('');
        setHasSearched(false);
        setOffers([]);
        setTotalCount(0);
        setError('');
      }
      return;
    }

    if (trimmed.length < 2 || trimmed === submittedQuery.trim()) {
      return;
    }

    const timer = window.setTimeout(() => {
      setValidationError('');
      setSubmittedQuery(trimmed);
    }, 350);

    return () => window.clearTimeout(timer);
  }, [queryInput, submittedQuery]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = queryInput.trim();
    if (!trimmed) {
      setValidationError(t('minQueryHint'));
      return;
    }
    setValidationError('');
    setSubmittedQuery(trimmed);
    const params = new URLSearchParams();
    params.set('q', trimmed);
    if (subCity) params.set('subCity', subCity);
    if (sort) params.set('sort', sort);
    router.replace(`/patient/search?${params.toString()}`, { scroll: false });
  }

  function requestLocation() {
    if (typeof window === 'undefined' || !('geolocation' in window.navigator)) {
      showToast(t('locationUnavailable'), 'info');
      return;
    }
    window.navigator.geolocation.getCurrentPosition(
      (position) => {
        const nextCoords = {
          lat: Number(position.coords.latitude.toFixed(5)),
          lng: Number(position.coords.longitude.toFixed(5)),
        };
        setCoords(nextCoords);
        setSort('distance');
      },
      () => {
        showToast(t('locationUnavailable'), 'info');
      },
      { timeout: 6000, maximumAge: 120000 },
    );
  }

function toggleCompare(offer: OfferSummary) {
  const isSelected = compareIds.includes(offer.inventoryId);

  if (isSelected) {
    setCompareIds((prevIds) =>
      prevIds.filter((id) => id !== offer.inventoryId),
    );

    setCompareOffers((prevOffers) =>
      prevOffers.filter(
        (item) => item.inventoryId !== offer.inventoryId,
      ),
    );

    return;
  }

  if (compareIds.length >= 4) {
    showToast(t('compareLimitReached'), 'info');
    return;
  }

  setCompareIds((prevIds) =>
    prevIds.includes(offer.inventoryId)
      ? prevIds
      : [...prevIds, offer.inventoryId],
  );

  setCompareOffers((prevOffers) =>
    prevOffers.some(
      (item) => item.inventoryId === offer.inventoryId,
    )
      ? prevOffers
      : [...prevOffers, offer],
  );
}

  function removeCompare(inventoryId: string) {
    setCompareIds((prev) => prev.filter((id) => id !== inventoryId));
    setCompareOffers((prev) => prev.filter((item) => item.inventoryId !== inventoryId));
  }

  function clearCompare() {
    setCompareIds([]);
    setCompareOffers([]);
    setCompareOpen(false);
  }

  const stockLabel = (level: OfferSummary['stockLevel']) =>
    level === 'IN_STOCK' ? t('inStock') : level === 'LOW_STOCK' ? t('lowStock') : t('outOfStock');

  return (
    <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
      <PageHeader title={t('searchTitle')} subtitle={t('searchSubtitle')} />

      <Card className="mb-6">
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search
                size={18}
                aria-hidden="true"
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                type="search"
                aria-label={t('searchTitle')}
                placeholder={t('searchPlaceholder')}
                value={queryInput}
                hasError={Boolean(validationError)}
                onChange={(event) => {
                  setQueryInput(event.target.value);
                  if (validationError) setValidationError('');
                }}
                className="pl-10 pr-10"
              />
              {queryInput ? (
                <button
                  type="button"
                  onClick={() => {
                    setQueryInput('');
                    setSubmittedQuery('');
                    setOffers([]);
                    setTotalCount(0);
                    setHasSearched(false);
                    setValidationError('');
                    router.replace('/patient/search', { scroll: false });
                  }}
                  aria-label={tCommon('clear')}
                  className="absolute right-1 top-1/2 inline-flex min-h-11 min-w-11 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground"
                >
                  <X size={16} aria-hidden="true" />
                </button>
              ) : null}
            </div>
            <Button type="submit" size="lg" loading={loading}>
              {t('searchButton')}
            </Button>
          </div>

          {validationError ? (
            <p role="alert" className="text-sm font-medium text-destructive">
              {validationError}
            </p>
          ) : null}

          <div className="grid gap-3 pt-1 sm:grid-cols-3">
            <label className="space-y-1 text-sm">
              <span className="font-semibold text-foreground">{t('subCityFilter')}</span>
              <Select
                aria-label={t('subCityFilter')}
                value={subCity}
                onChange={(event) => setSubCity(event.target.value)}
              >
                <option value="">{t('allSubCities')}</option>
                {ADDIS_ABABA_SUB_CITIES.map((city) => (
                  <option key={city} value={city}>
                    {city}
                  </option>
                ))}
              </Select>
            </label>

            <label className="space-y-1 text-sm">
              <span className="font-semibold text-foreground">{t('sortBy')}</span>
              <Select
                aria-label={t('sortBy')}
                value={sort}
                onChange={(event) => {
                  const next = event.target.value as MedicineSortOption;
                  if (next === 'distance' && !coords) {
                    requestLocation();
                  }
                  setSort(next);
                }}
              >
                <option value="price">{t('sortPrice')}</option>
                <option value="availability">{t('sortAvailability')}</option>
                <option value="distance">{t('sortDistance')}</option>
              </Select>
            </label>

            <div className="flex items-end">
              <Button
                type="button"
                variant={coords ? 'secondary' : 'outline'}
                onClick={requestLocation}
                className="w-full"
              >
                <MapPin size={16} aria-hidden="true" />
                <span>{coords ? t('locationEnabled') : t('useLocation')}</span>
              </Button>
            </div>
          </div>
        </form>
      </Card>

      {loading ? <LoadingSkeleton count={3} /> : null}

      {!loading && error ? (
        <ErrorState
          title={t('errorTitle')}
          message={error}
          onRetry={() => void executeSearch(submittedQuery, subCity, sort, coords)}
          retryLabel={tCommon('retry')}
        />
      ) : null}

      {!loading && !error && !hasSearched ? (
        <EmptyState
          title={t('emptyPromptTitle')}
          description={t('emptyPromptDesc')}
          icon={<Search size={24} aria-hidden="true" />}
        />
      ) : null}

      {!loading && !error && hasSearched && offers.length === 0 ? (
        <EmptyState
          title={t('noResultsTitle')}
          description={t('noResultsDesc')}
          action={
            subCity ? (
              <Button variant="secondary" onClick={() => setSubCity('')}>
                {t('allSubCities')}
              </Button>
            ) : undefined
          }
        />
      ) : null}

      {!loading && !error && offers.length > 0 ? (
        <section aria-label={t('searchTitle')} className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-muted-foreground">
              {t('resultsCount', { count: totalCount })}
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {offers.map((offer) => {
              const selected = compareIds.includes(offer.inventoryId);
              const secondaryName = getMedicineSecondaryName(offer.medicine, locale);
              return (
                <Card
                  key={offer.inventoryId}
                  data-testid="offer-card"
                  className={cn(
                    'flex flex-col justify-between gap-4 transition',
                    selected && 'border-primary ring-2 ring-primary/20',
                  )}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h2 className="text-lg font-bold text-foreground">
                          {getMedicinePrimaryName(offer.medicine, locale)}
                        </h2>
                        {secondaryName ? (
                          <p className="text-xs text-muted-foreground">{secondaryName}</p>
                        ) : null}
                        <p className="mt-0.5 text-sm text-muted-foreground">
                          {offer.medicine.strength} · {formatMedicineForm(offer.medicine.form)}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-xl font-bold tabular-nums text-primary" data-testid="offer-price">
                          {t('priceEtb', { price: formatMoney(offer.price) })}
                        </p>
                      </div>
                    </div>

                    <div className="rounded-xl border border-border bg-background/70 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-semibold text-foreground">{offer.pharmacy.name}</p>
                        {offer.pharmacy.verificationStatus === 'VERIFIED' ? (
                          <Badge variant="secondary">
                            <ShieldCheck size={13} aria-hidden="true" />
                            <span>{t('verifiedPharmacy')}</span>
                          </Badge>
                        ) : null}
                      </div>
                      <p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
                        <MapPin size={14} className="shrink-0" aria-hidden="true" />
                        <span>
                          {offer.pharmacy.subCity}
                          {offer.pharmacy.address ? ` · ${offer.pharmacy.address}` : ''}
                        </span>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <StockBadge level={offer.stockLevel} label={stockLabel(offer.stockLevel)} />
                      <Badge variant="default" className="tabular-nums">
                        {t('unitsAvailable', { count: offer.quantityAvailable })}
                      </Badge>
                      {offer.distanceKm != null ? (
                        <Badge variant="info" className="tabular-nums">
                          {t('distanceKm', { km: offer.distanceKm.toFixed(1) })}
                        </Badge>
                      ) : null}
                      <Badge variant={offer.medicine.requiresPrescription ? 'warning' : 'default'}>
                        {offer.medicine.requiresPrescription
                          ? t('prescriptionRequired')
                          : t('otcMedicine')}
                      </Badge>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
                    <Button
                      variant={selected ? 'secondary' : 'outline'}
                      size="sm"
                      onClick={() => toggleCompare(offer)}
                      aria-pressed={selected}
                      className="flex-1"
                    >
                      {selected ? (
                        <Check size={16} aria-hidden="true" />
                      ) : (
                        <Scale size={16} aria-hidden="true" />
                      )}
                      <span>{selected ? t('removeFromCompare') : t('addToCompare')}</span>
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => setSelectedOffer(offer)}
                      className="flex-1"
                    >
                      {t('viewOffer')}
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>
        </section>
      ) : null}

      {compareOffers.length > 0 ? (
        <div className="fixed inset-x-4 bottom-20 z-30 mx-auto max-w-2xl rounded-2xl border border-primary/30 bg-surface-elevated p-3 shadow-lg md:bottom-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm font-semibold text-foreground">
              {t('compareBarTitle', { count: compareOffers.length })}
            </span>
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" onClick={clearCompare}>
                {t('clearComparison')}
              </Button>
              <Button variant="primary" size="sm" onClick={() => setCompareOpen(true)}>
                <Scale size={16} aria-hidden="true" />
                <span>{t('compareButton', { count: compareOffers.length })}</span>
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      <OfferDetailDialog offer={selectedOffer} onClose={() => setSelectedOffer(null)} />
      <CompareOffersDialog
        open={compareOpen}
        offers={compareOffers}
        onClose={() => setCompareOpen(false)}
        onRemove={removeCompare}
        onClear={clearCompare}
      />
    </main>
  );
}
