'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { login } from '@/lib/api-client';

export default function LoginPage() {
  const t = useTranslations('auth');
  const router = useRouter();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError('');
    try {
      const session = await login(identifier, password);
      window.localStorage.setItem('user', JSON.stringify(session.user));
      const role = (session.user as { role: string }).role;
      router.push(role === 'PHARMACIST' ? '/pharmacist/inventory' : '/patient');
    } catch {
      setError(t('error'));
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card>
      <h1 className="mb-5 text-2xl font-bold">{t('loginTitle')}</h1>
      {process.env.NEXT_PUBLIC_MOCK_MODE === 'true' ? (
        <p className="mb-4 text-sm text-text-muted">{t('mockNotice')}</p>
      ) : null}
      <form className="space-y-4" onSubmit={submit}>
        <label className="block space-y-1">
          <span className="text-sm font-semibold">{t('identifier')}</span>
          <Input
            name="identifier"
            autoComplete="username"
            value={identifier}
            onChange={(event) => setIdentifier(event.target.value)}
            required
          />
        </label>
        <label className="block space-y-1">
          <span className="text-sm font-semibold">{t('password')}</span>
          <Input
            name="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </label>
        {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
        <Button type="submit" className="w-full" disabled={loading}>
          {loading ? t('loading') : t('login')}
        </Button>
      </form>
      <p className="mt-5 text-center text-sm">
        {t('noAccount')}{' '}
        <Link className="font-semibold text-primary underline" href="/register">
          {t('register')}
        </Link>
      </p>
    </Card>
  );
}
