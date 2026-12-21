'use client';

import { useEffect, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/components/auth-provider';
import { BrandMark } from '@/components/brand-mark';
import { LocaleShell } from '@/components/locale-shell';
import { Button } from '@/components/ui/button';
import { PageLoadingState } from '@/components/ui/states';
import { getRoleHomePath } from '@/lib/format';

export default function AdminLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { user, status, logoutUser } = useAuth();

  useEffect(() => {
    if (status === 'unauthenticated') router.replace('/login');
    else if (user && user.role !== 'ADMIN') router.replace(getRoleHomePath(user.role));
  }, [status, user, router]);

  const allowed = user?.role === 'ADMIN';

  return (
    <LocaleShell
      headerStart={<BrandMark compact />}
      headerEnd={
        allowed ? (
          <Button variant="ghost" size="sm" onClick={() => void logoutUser()}>
            Log out
          </Button>
        ) : null
      }
    >
      {allowed ? children : <PageLoadingState label="Redirecting…" />}
    </LocaleShell>
  );
}
