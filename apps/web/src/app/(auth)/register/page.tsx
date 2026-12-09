'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { register } from '@/lib/api-client';

export default function RegisterPage() {
  const t = useTranslations('auth');
  const router = useRouter();
  const [form, setForm] = useState({
    email: '',
    password: '',
    firstName: '',
    lastName: '',
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError('');
    try {
      const session = await register(form);
      window.localStorage.setItem('user', JSON.stringify(session.user));
      router.push('/patient');
    } catch {
      setError(t('error'));
    } finally {
      setLoading(false);
    }
  }

  function update(field: keyof typeof form, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  return (
    <Card>
      <h1 className="mb-5 text-2xl font-bold">{t('registerTitle')}</h1>
      <form className="space-y-4" onSubmit={submit}>
        {([
          ['firstName', t('firstName')],
          ['lastName', t('lastName')],
          ['email', t('email')],
        ] as const).map(([field, label]) => (
          <label className="block space-y-1" key={field}>
            <span className="text-sm font-semibold">{label}</span>
            <Input
              name={field}
              type={field === 'email' ? 'email' : 'text'}
              value={form[field]}
              onChange={(event) => update(field, event.target.value)}
              required
            />
          </label>
        ))}
        <label className="block space-y-1">
          <span className="text-sm font-semibold">{t('password')}</span>
          <Input
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={8}
            value={form.password}
            onChange={(event) => update('password', event.target.value)}
            required
          />
        </label>
        {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
        <Button type="submit" className="w-full" disabled={loading}>
          {loading ? t('loading') : t('register')}
        </Button>
      </form>
      <p className="mt-5 text-center text-sm">
        {t('hasAccount')}{' '}
        <Link className="font-semibold text-primary underline" href="/login">
          {t('login')}
        </Link>
      </p>
    </Card>
  );
}
