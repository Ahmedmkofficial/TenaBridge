
'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
  ArrowRight,
  MapPin,
  Scale,
  Search,
  Pill,
  Clock,
  XCircle,
} from 'lucide-react';

import { useAuth } from '@/components/auth-provider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';

import {
  cancelReservation,
  getPatientReservations,
} from '@/lib/api-client';

import type { PatientReservation } from '@/lib/types';

const QUICK_MEDICINES = [
  'Metformin',
  'Amlodipine',
  'Enalapril',
  'Salbutamol',
  'Atorvastatin',
  'Omeprazole',
] as const;

function formatDate(date: string) {
  return new Date(date).toLocaleString();
}

export default function PatientHomePage() {
  const t = useTranslations('patient');
  const router = useRouter();
  const { user } = useAuth();

  const [query, setQuery] = useState('');
  const [reservations, setReservations] = useState<PatientReservation[]>([]);
  const [loadingReservations, setLoadingReservations] = useState(true);
  const [reservationError, setReservationError] = useState('');
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function loadReservations() {
      try {
        const data = await getPatientReservations();

        if (active) {
          setReservations(data);
          setReservationError('');
        }
      } catch {
        if (active) {
          setReservationError('Could not load your reservations. Please try again.');
        }
      } finally {
        if (active) {
          setLoadingReservations(false);
        }
      }
    }

    void loadReservations();

    return () => {
      active = false;
    };
  }, []);

  async function handleCancel(reservation: PatientReservation) {
    const confirmed = window.confirm(
      `Are you sure you want to cancel reservation ${reservation.code}?`,
    );

    if (!confirmed) return;

    setCancellingId(reservation.id);
    setReservationError('');

    try {
      await cancelReservation(reservation.id);

      const updatedReservations = await getPatientReservations();
      setReservations(updatedReservations);
    } catch {
      setReservationError(
        'Could not cancel this reservation. Please try again.',
      );
    } finally {
      setCancellingId(null);
    }
  }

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

      {/* Patient reservations */}
      <section className="mb-8" aria-labelledby="reservations-heading">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h2
              id="reservations-heading"
              className="text-lg font-semibold text-foreground"
            >
              My Reservations
            </h2>
            <p className="text-sm text-muted-foreground">
              View your medicine reservations and pickup details.
            </p>
          </div>

          <Badge variant="secondary">
            {reservations.length} total
          </Badge>
        </div>

        {reservationError && (
          <p role="alert" className="mb-3 text-sm text-destructive">
            {reservationError}
          </p>
        )}

        {loadingReservations ? (
          <Card>
            <CardContent className="p-5 text-sm text-muted-foreground">
              Loading your reservations...
            </CardContent>
          </Card>
        ) : reservations.length === 0 ? (
          <Card>
            <CardContent className="flex flex-col items-center p-6 text-center">
              <Pill
                size={32}
                className="mb-3 text-muted-foreground"
                aria-hidden="true"
              />
              <h3 className="font-semibold">No reservations yet</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                Search for medicine and reserve it from a pharmacy.
              </p>
              <Link href="/patient/search">
  <Button className="mt-4">
    Find medicine
    <ArrowRight size={16} className="ml-2" />
  </Button>
</Link>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-4">
            {reservations.map((reservation) => {
              const canCancel =
                reservation.status === 'ACTIVE' ||
                reservation.status === 'PENDING_REVIEW';

              const medicineName =
                reservation.medicine.brandName ||
                reservation.medicine.genericName;

              return (
                <Card key={reservation.id}>
                  <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <CardTitle className="text-base">
                          {medicineName} {reservation.medicine.strength}
                        </CardTitle>
                        <CardDescription className="mt-1">
                          {reservation.medicine.form}
                        </CardDescription>
                      </div>

                      <Badge variant="secondary">
                        {reservation.status.replaceAll('_', ' ')}
                      </Badge>
                    </div>
                  </CardHeader>

                  <CardContent className="space-y-3">
                    <div className="rounded-lg bg-muted/50 p-3">
                      <p className="text-xs text-muted-foreground">
                        Reservation code / token
                      </p>
                      <p className="mt-1 font-mono text-lg font-bold tracking-wider">
                        {reservation.code}
                      </p>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <p className="text-xs text-muted-foreground">
                          Pharmacy
                        </p>
                        <p className="font-medium">
                          {reservation.pharmacy.name}
                        </p>
                        <p className="text-sm text-muted-foreground">
                          {reservation.pharmacy.address}
                        </p>
                        <p className="text-sm text-muted-foreground">
                          {reservation.pharmacy.subCity}
                        </p>
                        <p className="text-sm text-muted-foreground">
                          {reservation.pharmacy.phone}
                        </p>
                      </div>

                      <div className="space-y-2">
                        <div>
                          <p className="text-xs text-muted-foreground">
                            Quantity
                          </p>
                          <p className="font-medium">
                            {reservation.quantity}
                          </p>
                        </div>

                        <div>
                          <p className="text-xs text-muted-foreground">
                            Total price
                          </p>
                          <p className="font-medium">
                            {reservation.price} ETB
                          </p>
                        </div>

                        <div>
                          <p className="text-xs text-muted-foreground">
                            Expires
                          </p>
                          <p className="text-sm font-medium">
                            {formatDate(reservation.expiresAt)}
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="border-t pt-3">
                      <p className="text-xs text-muted-foreground">
                        Created: {formatDate(reservation.createdAt)}
                      </p>

                      {reservation.cancelledAt && (
                        <p className="mt-1 text-xs text-muted-foreground">
                          Cancelled: {formatDate(reservation.cancelledAt)}
                        </p>
                      )}
                    </div>

                    {canCancel && (
                      <Button
                        type="button"
                        variant="outline"
                        className="w-full sm:w-auto"
                        disabled={cancellingId === reservation.id}
                        onClick={() => void handleCancel(reservation)}
                      >
                        <XCircle size={16} className="mr-2" />
                        {cancellingId === reservation.id
                          ? 'Cancelling...'
                          : 'Cancel reservation'}
                      </Button>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      {/* Medicine search */}
      <Card className="border-primary/20 bg-surface shadow-sm">
        <CardHeader>
          <CardTitle className="text-xl">
            {t('quickSearchTitle')}
          </CardTitle>
          <CardDescription>
            {t('quickSearchSubtitle')}
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form
            onSubmit={submitSearch}
            className="flex flex-col gap-3 sm:flex-row"
          >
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

      {/* How it works */}
      <section className="mt-8" aria-labelledby="how-it-works-heading">
        <h2
          id="how-it-works-heading"
          className="mb-4 text-lg font-semibold text-foreground"
        >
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
              <h3 className="text-base font-semibold text-foreground">
                {title}
              </h3>
              <p className="mt-1 text-sm text-muted-foreground">{desc}</p>
            </Card>
          ))}
        </div>
      </section>
    </main>
  );
}
