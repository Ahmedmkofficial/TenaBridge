'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import {
  AlertTriangle,
  Boxes,
  Edit3,
  PackagePlus,
  RefreshCw,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import { useAuth } from '@/components/auth-provider';
import { EditInventoryDialog, StockActionDialog } from '@/components/pharmacist/inventory-dialogs';
import { useToast } from '@/components/toast-provider';
import { Badge, StockBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/ui/states';
import { listPharmacyInventory } from '@/lib/api-client';
import { resolveApiErrorMessage } from '@/lib/error-messages';
import {
  formatMedicineForm,
  formatMoney,
  getMedicinePrimaryName,
  getMedicineSecondaryName,
} from '@/lib/format';
import type { PharmacyInventoryItem, StockLevel } from '@/lib/types';
import { cn } from '@/lib/utils';

type StatusFilter = 'ALL' | StockLevel;

function getStockLevel(item: PharmacyInventoryItem): StockLevel {
  const available = item.quantityTotal - item.quantityReserved;
  if (available <= 0) return 'OUT_OF_STOCK';
  if (available <= 5) return 'LOW_STOCK';
  return 'IN_STOCK';
}

export function PharmacistInventoryView() {
  const t = useTranslations('pharmacist');
  const tPatient = useTranslations('patient');
  const tCommon = useTranslations('common');
  const tErrors = useTranslations('errors');
  const locale = useLocale();
  const { user } = useAuth();
  const { showToast } = useToast();

  const [items, setItems] = useState<PharmacyInventoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');

  const [editItem, setEditItem] = useState<PharmacyInventoryItem | null>(null);
  const [stockDialog, setStockDialog] = useState<{
    item: PharmacyInventoryItem;
    mode: 'restock' | 'adjust';
  } | null>(null);

  const loadInventory = useCallback(
    async (isBackgroundRefresh = false) => {
      if (isBackgroundRefresh) setRefreshing(true);
      else setLoading(true);
      setError('');

      try {
        const res = await listPharmacyInventory({ limit: 100 });
        setItems(res.data);
      } catch (err) {
        setError(resolveApiErrorMessage(err, (key) => tErrors(key)));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [tErrors],
  );

  useEffect(() => {
    void loadInventory(false);
  }, [loadInventory]);

  const stats = useMemo(() => {
    let lowStock = 0;
    let outOfStock = 0;
    let listed = 0;
    for (const item of items) {
      const level = getStockLevel(item);
      if (level === 'LOW_STOCK') lowStock += 1;
      if (level === 'OUT_OF_STOCK') outOfStock += 1;
      if (item.isListed) listed += 1;
    }
    return {
      total: items.length,
      lowStock,
      outOfStock,
      attentionCount: lowStock + outOfStock,
      listed,
      pharmacyId: items[0]?.pharmacyId ?? null,
    };
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (statusFilter !== 'ALL' && getStockLevel(item) !== statusFilter) {
        return false;
      }
      if (!q || !item.medicine) return true;
      const med = item.medicine;
      return (
        med.genericName.toLowerCase().includes(q) ||
        (med.brandName ?? '').toLowerCase().includes(q) ||
        med.strength.toLowerCase().includes(q) ||
        (med.localizedNames?.am ?? '').toLowerCase().includes(q)
      );
    });
  }, [items, searchQuery, statusFilter]);

  const stockLabel = (level: StockLevel) =>
    level === 'IN_STOCK'
      ? tPatient('inStock')
      : level === 'LOW_STOCK'
        ? tPatient('lowStock')
        : tPatient('outOfStock');

  function handleMutationSuccess(message: string) {
    setEditItem(null);
    setStockDialog(null);
    showToast(message, 'success');
    void loadInventory(true);
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <PageHeader
        badge={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary">{t('verifiedBadge')}</Badge>
            {user ? (
              <Badge variant="default">
                {user.firstName} {user.lastName}
              </Badge>
            ) : null}
            {stats.pharmacyId ? (
              <Badge variant="default" className="font-mono text-xs">
                {t('pharmacyIdLabel', { id: stats.pharmacyId.slice(0, 8) })}
              </Badge>
            ) : null}
          </div>
        }
        title={t('inventoryTitle')}
        subtitle={t('inventorySubtitle')}
        action={
          <Button
            variant="outline"
            size="sm"
            loading={refreshing}
            onClick={() => void loadInventory(true)}
          >
            <RefreshCw size={16} aria-hidden="true" />
            <span>{t('refreshInventory')}</span>
          </Button>
        }
      />

      {!loading && !error ? (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Card className="p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {t('totalItems')}
              </p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-foreground">{stats.total}</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {t('listedCount')}
              </p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-primary">{stats.listed}</p>
            </Card>
            <Card
              className={cn('p-4', stats.lowStock > 0 && 'border-warning/40 bg-warning-soft/40')}
            >
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {t('lowStockCount')}
              </p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-warning">{stats.lowStock}</p>
            </Card>
            <Card
              className={cn(
                'p-4',
                stats.outOfStock > 0 && 'border-destructive/40 bg-destructive-soft/40',
              )}
            >
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {t('outOfStockCount')}
              </p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-destructive">
                {stats.outOfStock}
              </p>
            </Card>
          </div>

          {stats.attentionCount > 0 ? (
            <div
              role="status"
              className="flex items-center gap-3 rounded-2xl border border-warning/35 bg-warning-soft px-4 py-3 text-sm font-medium text-warning"
            >
              <AlertTriangle size={18} className="shrink-0" aria-hidden="true" />
              <span>{t('lowStockAlertBanner', { count: stats.attentionCount })}</span>
            </div>
          ) : null}
        </>
      ) : null}

      <Card className="p-4 sm:p-5">
        <div className="grid gap-3 sm:grid-cols-[1fr_220px]">
          <div className="relative">
            <Search
              size={18}
              aria-hidden="true"
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              type="search"
              aria-label={t('searchPlaceholder')}
              placeholder={t('searchPlaceholder')}
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              className="pl-10"
            />
          </div>
          <Select
            aria-label={t('filterStatus')}
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
          >
            <option value="ALL">{t('filterAll')}</option>
            <option value="IN_STOCK">{t('filterInStock')}</option>
            <option value="LOW_STOCK">{t('filterLowStock')}</option>
            <option value="OUT_OF_STOCK">{t('filterOutOfStock')}</option>
          </Select>
        </div>
      </Card>

      {loading ? <LoadingSkeleton count={4} /> : null}

      {!loading && error ? (
        <ErrorState
          title={t('errorTitle')}
          message={error}
          onRetry={() => void loadInventory(false)}
          retryLabel={tCommon('retry')}
        />
      ) : null}

      {!loading && !error && items.length === 0 ? (
        <EmptyState
          title={t('emptyTitle')}
          description={t('emptyDesc')}
          icon={<Boxes size={24} aria-hidden="true" />}
        />
      ) : null}

      {!loading && !error && items.length > 0 && filteredItems.length === 0 ? (
        <EmptyState
          title={t('noMatchTitle')}
          description={t('noMatchDesc')}
          action={
            <Button
              variant="secondary"
              onClick={() => {
                setSearchQuery('');
                setStatusFilter('ALL');
              }}
            >
              {tCommon('clear')}
            </Button>
          }
        />
      ) : null}

      {!loading && !error && filteredItems.length > 0 ? (
        <>
          {/* Desktop table */}
          <Card className="hidden overflow-hidden p-0 md:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="border-b border-border bg-surface-elevated text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-4 py-3.5">
                      {t('tableMedicine')}
                    </th>
                    <th scope="col" className="px-4 py-3.5 text-right">
                      {t('tablePrice')}
                    </th>
                    <th scope="col" className="px-4 py-3.5 text-right">
                      {t('tableTotalStock')}
                    </th>
                    <th scope="col" className="px-4 py-3.5 text-right">
                      {t('tableReserved')}
                    </th>
                    <th scope="col" className="px-4 py-3.5 text-right">
                      {t('tableAvailable')}
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      {t('tableStatus')}
                    </th>
                    <th scope="col" className="px-4 py-3.5 text-right">
                      {t('tableActions')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredItems.map((item) => {
                    const level = getStockLevel(item);
                    const available = item.quantityTotal - item.quantityReserved;
                    const primaryName = item.medicine
                      ? getMedicinePrimaryName(item.medicine, locale)
                      : item.medicineId;
                    const secondaryName = item.medicine
                      ? getMedicineSecondaryName(item.medicine, locale)
                      : null;

                    return (
                      <tr
                        key={item.id}
                        data-testid={`inventory-row-${item.medicineId}`}
                        className={cn(
                          'transition hover:bg-muted/40',
                          level === 'LOW_STOCK' && 'bg-warning-soft/20',
                          level === 'OUT_OF_STOCK' && 'bg-destructive-soft/20',
                        )}
                      >
                        <td className="px-4 py-3.5">
                          <div className="font-semibold text-foreground">{primaryName}</div>
                          {secondaryName ? (
                            <div className="text-xs text-muted-foreground">{secondaryName}</div>
                          ) : null}
                          {item.medicine ? (
                            <div className="mt-0.5 text-xs text-muted-foreground">
                              {item.medicine.strength} · {formatMedicineForm(item.medicine.form)}
                            </div>
                          ) : null}
                          {item.lastNote ? (
                            <div className="mt-1 text-xs italic text-foreground">
                              {item.lastNote}
                            </div>
                          ) : null}
                        </td>
                        <td className="px-4 py-3.5 text-right font-semibold tabular-nums text-foreground">
                          {tPatient('priceEtb', { price: formatMoney(item.price) })}
                        </td>
                        <td className="px-4 py-3.5 text-right tabular-nums text-foreground">
                          {item.quantityTotal}
                        </td>
                        <td className="px-4 py-3.5 text-right tabular-nums text-muted-foreground">
                          {item.quantityReserved}
                        </td>
                        <td className="px-4 py-3.5 text-right font-semibold tabular-nums text-foreground">
                          {available}
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex flex-col items-start gap-1">
                            <StockBadge level={level} label={stockLabel(level)} />
                            <span className="text-xs text-muted-foreground">
                              {item.isListed ? t('listed') : t('unlisted')}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex justify-end gap-1.5">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setEditItem(item)}
                              data-testid={`edit-item-${item.medicineId}`}
                            >
                              <Edit3 size={15} aria-hidden="true" />
                              <span>{t('editItem')}</span>
                            </Button>
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => setStockDialog({ item, mode: 'restock' })}
                              data-testid={`restock-item-${item.medicineId}`}
                            >
                              <PackagePlus size={15} aria-hidden="true" />
                              <span>{t('restockItem')}</span>
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setStockDialog({ item, mode: 'adjust' })}
                              data-testid={`adjust-item-${item.medicineId}`}
                              aria-label={`${t('adjustItem')} ${primaryName}`}
                            >
                              <SlidersHorizontal size={15} aria-hidden="true" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Mobile cards */}
          <div className="space-y-3 md:hidden">
            {filteredItems.map((item) => {
              const level = getStockLevel(item);
              const available = item.quantityTotal - item.quantityReserved;
              const primaryName = item.medicine
                ? getMedicinePrimaryName(item.medicine, locale)
                : item.medicineId;

              return (
                <Card
                  key={item.id}
                  data-testid={`inventory-card-${item.medicineId}`}
                  className={cn(
                    'space-y-3',
                    level === 'LOW_STOCK' && 'border-warning/40',
                    level === 'OUT_OF_STOCK' && 'border-destructive/40',
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="font-bold text-foreground">{primaryName}</h2>
                      {item.medicine ? (
                        <p className="text-xs text-muted-foreground">
                          {item.medicine.strength} · {formatMedicineForm(item.medicine.form)}
                        </p>
                      ) : null}
                    </div>
                    <p className="text-lg font-bold tabular-nums text-primary">
                      {tPatient('priceEtb', { price: formatMoney(item.price) })}
                    </p>
                  </div>

                  {item.lastNote ? (
                    <p className="text-xs italic text-foreground">{item.lastNote}</p>
                  ) : null}

                  <div className="flex flex-wrap items-center gap-2">
                    <StockBadge level={level} label={stockLabel(level)} />
                    <Badge variant="default" className="tabular-nums">
                      {t('tableTotalStock')}: {item.quantityTotal}
                    </Badge>
                    <Badge variant="default" className="tabular-nums">
                      {t('tableAvailable')}: {available}
                    </Badge>
                  </div>

                  <div className="flex flex-wrap gap-2 border-t border-border pt-3">
                    <Button
                      variant="outline"
                      size="sm"
                      className="flex-1"
                      onClick={() => setEditItem(item)}
                    >
                      <Edit3 size={15} aria-hidden="true" />
                      <span>{t('editItem')}</span>
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      className="flex-1"
                      onClick={() => setStockDialog({ item, mode: 'restock' })}
                    >
                      <PackagePlus size={15} aria-hidden="true" />
                      <span>{t('restockItem')}</span>
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setStockDialog({ item, mode: 'adjust' })}
                      aria-label={`${t('adjustItem')} ${primaryName}`}
                    >
                      <SlidersHorizontal size={15} aria-hidden="true" />
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>
        </>
      ) : null}

      <EditInventoryDialog
        item={editItem}
        onClose={() => setEditItem(null)}
        onSuccess={handleMutationSuccess}
      />

      {stockDialog ? (
        <StockActionDialog
          item={stockDialog.item}
          mode={stockDialog.mode}
          onClose={() => setStockDialog(null)}
          onSuccess={handleMutationSuccess}
        />
      ) : null}
    </div>
  );
}
