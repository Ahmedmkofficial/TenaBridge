'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ArrowRight, MapPin, Scale, Search } from 'lucide-react';
import { useAuth } from '@/components/auth-provider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';

const QUICK_MEDICINES = [
  'Metformin',
  'Amlodipine',
  'Enalapril',
  'Salbutamol',
  'Atorvastatin',
  'Omeprazole',
] as const;

export default function PatientHomePage() {
  const t = useTranslations('patient');
  const router = useRouter();
  const { user } = useAuth();
  const [query, setQuery] = useState('');

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) {
      router.push('/patient/search');
      return;
    }
    router.push(`/patient/search?q=${encodeURIComponent(trimmed)}`);
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-6 sm:px-6 sm:py-8">
      <PageHeader
        badge={<Badge variant="secondary">{t('rolePatient')}</Badge>}
        title={t('welcomeBack', { name: user?.firstName ?? '' })}
        subtitle={t('dashboardSubtitle')}
      />

      <Card className="border-primary/20 bg-surface shadow-sm">
        <CardHeader>
          <CardTitle className="text-xl">{t('quickSearchTitle')}</CardTitle>
          <CardDescription>{t('quickSearchSubtitle')}</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={submitSearch} className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search
                size={18}
                aria-hidden="true"
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                type="search"
                aria-label={t('quickSearchTitle')}
                placeholder={t('quickSearchPlaceholder')}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className="pl-10"
              />
            </div>
            <Button type="submit" size="lg" className="sm:w-auto">
              <span>{t('openSearch')}</span>
              <ArrowRight size={18} aria-hidden="true" />
            </Button>
          </form>

          <div className="pt-2">
            <p className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {t('searchSuggestions')}
            </p>
            <div className="flex flex-wrap gap-2">
              {QUICK_MEDICINES.map((medicine) => (
                <Link
                  key={medicine}
                  href={`/patient/search?q=${encodeURIComponent(medicine)}`}
                  className="inline-flex min-h-11 items-center rounded-full border border-border bg-background px-3.5 text-sm font-medium text-foreground transition hover:border-primary/40 hover:bg-secondary hover:text-secondary-foreground"
                >
                  {medicine}
                </Link>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      <section className="mt-8" aria-labelledby="how-it-works-heading">
        <h2 id="how-it-works-heading" className="mb-4 text-lg font-semibold text-foreground">
          {t('howItWorksTitle')}
        </h2>
        <div className="grid gap-4 sm:grid-cols-3">
          {[
            {
              icon: Search,
              title: t('stepSearchTitle'),
              desc: t('stepSearchDesc'),
            },
            {
              icon: Scale,
              title: t('stepCompareTitle'),
              desc: t('stepCompareDesc'),
            },
            {
              icon: MapPin,
              title: t('stepVisitTitle'),
              desc: t('stepVisitDesc'),
            },
          ].map(({ icon: Icon, title, desc }) => (
            <Card key={title} className="p-4 sm:p-5">
              <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-secondary text-secondary-foreground">
                <Icon size={20} aria-hidden="true" />
              </div>
              <h3 className="text-base font-semibold text-foreground">{title}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{desc}</p>
            </Card>
          ))}
        </div>
      </section>
    </main>
  );
}
