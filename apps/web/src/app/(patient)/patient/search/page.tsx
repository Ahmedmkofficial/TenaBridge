import { Suspense } from 'react';
import { useTranslations } from 'next-intl';
import { MedicineSearchView } from '@/components/patient/medicine-search-view';
import { PageLoadingState } from '@/components/ui/states';

export default function PatientSearchPage() {
  const tCommon = useTranslations('common');

  return (
    <Suspense fallback={<PageLoadingState label={tCommon('loading')} />}>
      <MedicineSearchView />
    </Suspense>
  );
}
