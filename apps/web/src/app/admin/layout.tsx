'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { isStaff, type Permission, type Role } from '@israeltv/shared';
import { useSession } from '@/lib/queries';
import { useCan } from '@/components/admin/kit';
import { cn } from '@/lib/utils';

const NAV: Array<[string, string, Permission]> = [
  ['/admin', 'Overview', 'health:read'], ['/admin/channels', 'Channels & sources', 'channels:read'], ['/admin/health', 'Health & alerts', 'health:read'],
  ['/admin/epg', 'EPG', 'channels:read'], ['/admin/licenses', 'Licenses', 'channels:read'], ['/admin/users', 'Users & roles', 'users:read'],
  ['/admin/billing', 'Plans & subscriptions', 'subscriptions:read'], ['/admin/analytics', 'Analytics', 'analytics:read'], ['/admin/flags', 'Feature flags', 'channels:read'],
  ['/admin/notifications', 'Notifications', 'channels:read'], ['/admin/audit', 'Audit log', 'audit:read'], ['/admin/reports', 'Reports', 'reports:export'],
];
export default function AdminLayout({ children }: { children: ReactNode }) {
  const { data, isLoading } = useSession(); const router = useRouter(); const path = usePathname(); const allowed = useCan();
  const staff = !!data?.user && isStaff(data.user.role as Role);
  useEffect(() => { if (!isLoading && !staff) router.replace(data?.user ? '/' : '/auth/login'); }, [isLoading, staff, data, router]);
  if (!staff) return null;
  return (
    <div lang="en" dir="ltr" className="container grid gap-6 py-6 md:grid-cols-[220px_1fr]">
      <nav aria-label="Admin" className="space-y-1 md:sticky md:top-20 md:self-start">
        <p className="mb-2 px-3 text-xs uppercase text-muted-foreground">Admin · {data!.user!.role}</p>
        {NAV.filter(([, , p]) => allowed(p)).map(([href, label]) => (
          <Link key={href} href={href} className={cn('block rounded-md px-3 py-2 text-sm hover:bg-muted', path === href && 'bg-primary/15 text-primary-text')}>{label}</Link>
        ))}
      </nav>
      <main className="min-w-0">{children}</main>
    </div>
  );
}
