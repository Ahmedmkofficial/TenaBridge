'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ShieldCheck } from 'lucide-react';
import { useAuth } from '@/components/auth-provider';
import { useToast } from '@/components/toast-provider';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input, PasswordInput } from '@/components/ui/input';
import { isMockModeEnabled, login } from '@/lib/api-client';
import { resolveApiErrorMessage } from '@/lib/error-messages';
import { getRoleHomePath } from '@/lib/format';
import { loginFormSchema } from '@/lib/validation';

export default function LoginPage() {
  const t = useTranslations('auth');
  const tErrors = useTranslations('errors');
  const router = useRouter();
  const { user, status, setSession } = useAuth();
  const { showToast } = useToast();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{
    identifier?: string | undefined;
    password?: string | undefined;
  }>({});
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
    const parsed = loginFormSchema.safeParse({ identifier, password });
    if (!parsed.success) {
      const nextErrors: { identifier?: string; password?: string } = {};
      for (const issue of parsed.error.issues) {
        if (issue.path[0] === 'identifier') {
          nextErrors.identifier = t('validation.identifierRequired');
        }
        if (issue.path[0] === 'password') {
          nextErrors.password = t('validation.passwordMin');
        }
      }
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setLoading(true);
    try {
      const session = await login(parsed.data.identifier, password);
      setSession(session);
      showToast(t('loginSuccess'), 'success');
      router.replace(getRoleHomePath(session.user.role));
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
          <ShieldCheck size={14} aria-hidden="true" />
          <span>TenaBridge</span>
        </div>
        <CardTitle className="text-2xl font-bold">{t('loginTitle')}</CardTitle>
        <CardDescription>{t('loginSubtitle')}</CardDescription>
      </CardHeader>

      {isMockModeEnabled() ? (
        <p className="mb-4 rounded-xl border border-info/30 bg-info-soft px-3.5 py-2.5 text-sm text-info">
          {t('mockNotice')}
        </p>
      ) : null}

      <form className="space-y-4" onSubmit={submit} noValidate>
        <FormField
          id="login-identifier"
          label={t('identifier')}
          error={fieldErrors.identifier}
          required
        >
          <Input
            id="login-identifier"
            name="identifier"
            autoComplete="username"
            placeholder={t('identifierPlaceholder')}
            value={identifier}
            hasError={Boolean(fieldErrors.identifier)}
            onChange={(event) => {
              setIdentifier(event.target.value);
              if (fieldErrors.identifier) {
                setFieldErrors((prev) => ({ ...prev, identifier: undefined }));
              }
            }}
            required
          />
        </FormField>

        <FormField
          id="login-password"
          label={t('password')}
          error={fieldErrors.password}
          required
        >
          <PasswordInput
            id="login-password"
            name="password"
            autoComplete="current-password"
            value={password}
            hasError={Boolean(fieldErrors.password)}
            showLabel={t('showPassword')}
            hideLabel={t('hidePassword')}
            onChange={(event) => {
              setPassword(event.target.value);
              if (fieldErrors.password) {
                setFieldErrors((prev) => ({ ...prev, password: undefined }));
              }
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
          {loading ? t('loading') : t('login')}
        </Button>
      </form>

      <p className="mt-6 border-t border-border pt-5 text-center text-sm text-muted-foreground">
        {t('noAccount')}{' '}
        <Link className="font-semibold text-primary underline underline-offset-4 hover:opacity-80" href="/register">
          {t('register')}
        </Link>
      </p>
    </Card>
  );
}
