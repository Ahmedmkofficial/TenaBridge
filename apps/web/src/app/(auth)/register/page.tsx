'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { UserPlus } from 'lucide-react';
import { useAuth } from '@/components/auth-provider';
import { useToast } from '@/components/toast-provider';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input, PasswordInput, Select } from '@/components/ui/input';
import { registerPatient } from '@/lib/api-client';
import { resolveApiErrorMessage } from '@/lib/error-messages';
import { getRoleHomePath } from '@/lib/format';
import { ADDIS_ABABA_SUB_CITIES } from '@/lib/types';
import { cn } from '@/lib/utils';
import { registerFormSchema } from '@/lib/validation';

type FieldErrors = {
  firstName?: string | undefined;
  lastName?: string | undefined;
  email?: string | undefined;
  phone?: string | undefined;
  password?: string | undefined;
};

export default function RegisterPage() {
  const t = useTranslations('auth');
  const tErrors = useTranslations('errors');
  const locale = useLocale();
  const router = useRouter();
  const { user, status, setSession } = useAuth();
  const { showToast } = useToast();

  const [contactMethod, setContactMethod] = useState<'email' | 'phone'>('email');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [subCity, setSubCity] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (status === 'authenticated' && user) {
      router.replace(getRoleHomePath(user.role));
    }
  }, [status, user, router]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;

    setFormError('');
    const parsed = registerFormSchema.safeParse({
      contactMethod,
      email: contactMethod === 'email' ? email : undefined,
      phone: contactMethod === 'phone' ? phone : undefined,
      firstName,
      lastName,
      subCity: subCity || undefined,
      password,
    });

    if (!parsed.success) {
      const nextErrors: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof FieldErrors | undefined;
        const msgKey = issue.message;
        if (key === 'firstName') nextErrors.firstName = t('validation.firstNameRequired');
        else if (key === 'lastName') nextErrors.lastName = t('validation.lastNameRequired');
        else if (key === 'email') nextErrors.email = t('validation.emailInvalid');
        else if (key === 'phone') nextErrors.phone = t('validation.phoneInvalid');
        else if (key === 'password') nextErrors.password = t('validation.passwordMin');
        else if (msgKey) setFormError(t('validation.contactRequired'));
      }
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setLoading(true);
    try {
      const session = await registerPatient({
        firstName: parsed.data.firstName,
        lastName: parsed.data.lastName,
        ...(parsed.data.contactMethod === 'email' && parsed.data.email
          ? { email: parsed.data.email }
          : parsed.data.phone
            ? { phone: parsed.data.phone }
            : {}),
        ...(parsed.data.subCity ? { subCity: parsed.data.subCity } : {}),
        password: parsed.data.password,
        preferredLocale: locale === 'am' ? 'am' : 'en',
      });
      setSession(session);
      showToast(t('registerSuccess'), 'success');
      router.replace('/patient');
    } catch (error) {
      setFormError(resolveApiErrorMessage(error, (key) => tErrors(key)));
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card className="shadow-sm">
      <CardHeader>
        <div className="mb-1 inline-flex w-fit items-center gap-1.5 rounded-full bg-secondary px-3 py-1 text-xs font-semibold text-secondary-foreground">
          <UserPlus size={14} aria-hidden="true" />
          <span>TenaBridge</span>
        </div>
        <CardTitle className="text-2xl font-bold">{t('registerTitle')}</CardTitle>
        <CardDescription>{t('registerSubtitle')}</CardDescription>
      </CardHeader>

      <form className="space-y-4" onSubmit={submit} noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            id="reg-first-name"
            label={t('firstName')}
            error={fieldErrors.firstName}
            required
          >
            <Input
              id="reg-first-name"
              name="firstName"
              autoComplete="given-name"
              value={firstName}
              hasError={Boolean(fieldErrors.firstName)}
              onChange={(event) => {
                setFirstName(event.target.value);
                if (fieldErrors.firstName) setFieldErrors((p) => ({ ...p, firstName: undefined }));
              }}
              required
            />
          </FormField>

          <FormField
            id="reg-last-name"
            label={t('lastName')}
            error={fieldErrors.lastName}
            required
          >
            <Input
              id="reg-last-name"
              name="lastName"
              autoComplete="family-name"
              value={lastName}
              hasError={Boolean(fieldErrors.lastName)}
              onChange={(event) => {
                setLastName(event.target.value);
                if (fieldErrors.lastName) setFieldErrors((p) => ({ ...p, lastName: undefined }));
              }}
              required
            />
          </FormField>
        </div>

        <div className="space-y-2">
          <span className="block text-sm font-semibold text-foreground">{t('contactMethod')}</span>
          <div className="grid grid-cols-2 gap-2" role="group" aria-label={t('contactMethod')}>
            {(['email', 'phone'] as const).map((method) => (
              <button
                key={method}
                type="button"
                aria-pressed={contactMethod === method}
                onClick={() => {
                  setContactMethod(method);
                  setFieldErrors((p) => ({ ...p, email: undefined, phone: undefined }));
                }}
                className={cn(
                  'min-h-11 rounded-xl border px-3 text-sm font-semibold transition',
                  contactMethod === method
                    ? 'border-primary bg-secondary text-secondary-foreground'
                    : 'border-border bg-surface text-muted-foreground hover:bg-muted hover:text-foreground',
                )}
              >
                {method === 'email' ? t('useEmail') : t('usePhone')}
              </button>
            ))}
          </div>
        </div>

        {contactMethod === 'email' ? (
          <FormField id="reg-email" label={t('email')} error={fieldErrors.email} required>
            <Input
              id="reg-email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder={t('emailPlaceholder')}
              value={email}
              hasError={Boolean(fieldErrors.email)}
              onChange={(event) => {
                setEmail(event.target.value);
                if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: undefined }));
              }}
              required
            />
          </FormField>
        ) : (
          <FormField id="reg-phone" label={t('phone')} error={fieldErrors.phone} required>
            <Input
              id="reg-phone"
              name="phone"
              type="tel"
              autoComplete="tel"
              placeholder={t('phonePlaceholder')}
              value={phone}
              hasError={Boolean(fieldErrors.phone)}
              onChange={(event) => {
                setPhone(event.target.value);
                if (fieldErrors.phone) setFieldErrors((p) => ({ ...p, phone: undefined }));
              }}
              required
            />
          </FormField>
        )}

        <FormField id="reg-subcity" label={t('subCityOptional')}>
          <Select
            id="reg-subcity"
            name="subCity"
            value={subCity}
            onChange={(event) => setSubCity(event.target.value)}
          >
            <option value="">{t('selectSubCity')}</option>
            {ADDIS_ABABA_SUB_CITIES.map((city) => (
              <option key={city} value={city}>
                {city}
              </option>
            ))}
          </Select>
        </FormField>

        <FormField
          id="reg-password"
          label={t('password')}
          hint={t('passwordHint')}
          error={fieldErrors.password}
          required
        >
          <PasswordInput
            id="reg-password"
            name="password"
            autoComplete="new-password"
            value={password}
            hasError={Boolean(fieldErrors.password)}
            showLabel={t('showPassword')}
            hideLabel={t('hidePassword')}
            onChange={(event) => {
              setPassword(event.target.value);
              if (fieldErrors.password) setFieldErrors((p) => ({ ...p, password: undefined }));
            }}
            required
          />
        </FormField>

        {formError ? (
          <div
            role="alert"
            className="rounded-xl border border-destructive/35 bg-destructive-soft px-3.5 py-2.5 text-sm font-medium text-destructive"
          >
            {formError}
          </div>
        ) : null}

        <Button type="submit" className="w-full" size="lg" loading={loading}>
          {loading ? t('loading') : t('register')}
        </Button>
      </form>

      <p className="mt-6 border-t border-border pt-5 text-center text-sm text-muted-foreground">
        {t('hasAccount')}{' '}
        <Link className="font-semibold text-primary underline underline-offset-4 hover:opacity-80" href="/login">
          {t('login')}
        </Link>
      </p>
    </Card>
  );
}
