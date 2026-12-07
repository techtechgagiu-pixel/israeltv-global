'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import * as DM from '@radix-ui/react-dropdown-menu';
import { Globe, LogOut, Menu, Search, Shield, Tv, User, Users } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { LOCALES, isStaff, type Role } from '@israeltv/shared';
import { Logo } from './logo';
import { Button } from './ui/button';
import { useI18n } from '@/i18n/provider';
import { LOCALE_LABELS } from '@/i18n/messages';
import { useSession } from '@/lib/queries';
import { api } from '@/lib/api';
import { usePrefs } from '@/stores/prefs';
import { cn } from '@/lib/utils';
import { useEffect, useState } from 'react';

export function Header() {
  const { t, setLocale, locale } = useI18n();
  const path = usePathname();
  const router = useRouter();
  const qc = useQueryClient();
  const { data: session } = useSession();
  const { profileId, set } = usePrefs();
  const [open, setOpen] = useState(false);
  const nav = [
    ['/', t('nav.home')], ['/guide', t('nav.guide')], ['/multiview', t('nav.multiview')], ['/tv', t('nav.tv')], ['/plans', t('nav.plans')],
  ] as const;
  const logout = async () => { await api('/v1/auth/logout', { method: 'POST' }); set({ profileId: null }); await qc.invalidateQueries(); router.push('/'); };
  const activeProfile = session?.profiles.find((p) => p.id === profileId) ?? session?.profiles[0];

  return (
    <header className="sticky top-0 z-40 border-b border-white/5 bg-background/80 backdrop-blur-xl">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:start-2 focus:top-2 focus:z-50 focus:rounded focus:bg-primary focus:px-3 focus:py-2">{t('nav.skip')}</a>
      <div className="container flex h-16 items-center gap-4">
        <Link href="/" aria-label={t('app.name')} className="shrink-0"><Logo className="h-8" /></Link>
        <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
          {nav.map(([href, label]) => (
            <Link key={href} href={href} className={cn('rounded-md px-3 py-2 text-sm font-medium text-muted-foreground hover:text-foreground', path === href && 'text-foreground')} aria-current={path === href ? 'page' : undefined}>{label}</Link>
          ))}
        </nav>
        <div className="ms-auto flex items-center gap-1">
          <Button variant="ghost" size="icon" asChild><Link href="/search" aria-label={t('nav.search')}><Search className="h-5 w-5" /></Link></Button>
          <DM.Root>
            <DM.Trigger asChild><Button variant="ghost" size="icon" aria-label={t('nav.language')} data-testid="lang-switch"><Globe className="h-5 w-5" /></Button></DM.Trigger>
            <DM.Portal>
              <DM.Content align="end" className="z-50 min-w-40 rounded-lg border bg-popover p-1 shadow-xl">
                {LOCALES.map((l) => (
                  <DM.Item key={l} onSelect={() => { setLocale(l); router.refresh(); }} className={cn('cursor-pointer rounded px-3 py-2 text-sm outline-none data-[highlighted]:bg-secondary', l === locale && 'text-primary-text')} data-testid={`lang-${l}`}>{LOCALE_LABELS[l]}</DM.Item>
                ))}
              </DM.Content>
            </DM.Portal>
          </DM.Root>
          {session?.user ? (
            <DM.Root>
              <DM.Trigger asChild>
                <Button variant="ghost" className="gap-2 px-2" aria-label={t('nav.account')}>
                  <span className="grid h-8 w-8 place-items-center rounded-full text-sm font-bold" style={{ background: activeProfile?.avatarColor ?? '#3b82f6' }}>{(activeProfile?.name ?? session.user.displayName)[0]}</span>
                </Button>
              </DM.Trigger>
              <DM.Portal>
                <DM.Content align="end" className="z-50 min-w-56 rounded-lg border bg-popover p-1 shadow-xl">
                  {session.profiles.length > 1 && <>
                    <DM.Label className="px-3 py-1 text-xs text-muted-foreground"><Users className="me-1 inline h-3 w-3" />{t('acc.profiles')}</DM.Label>
                    {session.profiles.map((p) => <DM.Item key={p.id} onSelect={() => { set({ profileId: p.id }); void qc.invalidateQueries(); }} className={cn('cursor-pointer rounded px-3 py-2 text-sm outline-none data-[highlighted]:bg-secondary', p.id === activeProfile?.id && 'text-primary-text')}>{p.name}{p.isKids ? ' 🧸' : ''}</DM.Item>)}
                    <DM.Separator className="my-1 h-px bg-border" />
                  </>}
                  <DM.Item asChild><Link href="/account" className="flex items-center gap-2 rounded px-3 py-2 text-sm outline-none data-[highlighted]:bg-secondary"><User className="h-4 w-4" />{t('nav.account')}</Link></DM.Item>
                  {isStaff(session.user.role as Role) && <DM.Item asChild><Link href="/admin" className="flex items-center gap-2 rounded px-3 py-2 text-sm outline-none data-[highlighted]:bg-secondary"><Shield className="h-4 w-4" />{t('nav.admin')}</Link></DM.Item>}
                  <DM.Item onSelect={() => void logout()} className="flex cursor-pointer items-center gap-2 rounded px-3 py-2 text-sm outline-none data-[highlighted]:bg-secondary"><LogOut className="h-4 w-4" />{t('nav.signout')}</DM.Item>
                </DM.Content>
              </DM.Portal>
            </DM.Root>
          ) : (
            <Button asChild size="sm"><Link href="/auth/login">{t('nav.signin')}</Link></Button>
          )}
          <Button variant="ghost" size="icon" className="md:hidden" aria-label="Menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}><Menu className="h-5 w-5" /></Button>
        </div>
      </div>
      {open && (
        <nav aria-label="Mobile" className="border-t border-white/5 md:hidden">
          <div className="container flex flex-col py-2">
            {nav.map(([href, label]) => <Link key={href} href={href} onClick={() => setOpen(false)} className="rounded px-2 py-3 text-sm">{label}</Link>)}
            <Link href="/support" onClick={() => setOpen(false)} className="rounded px-2 py-3 text-sm">{t('nav.support')}</Link>
          </div>
        </nav>
      )}
    </header>
  );
}

export function Footer() {
  const { t } = useI18n();
  return (
    <footer className="mt-16 border-t border-white/5 py-8 text-sm text-muted-foreground">
      <div className="container flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-3"><Logo className="h-6" withText={false} /><p className="max-w-xl">{t('footer.legal')}</p></div>
        <nav className="flex gap-4" aria-label="Footer">
          <Link href="/legal/sources" className="hover:text-foreground">{t('nav.sources')}</Link>
          <Link href="/support" className="hover:text-foreground">{t('nav.support')}</Link>
          <Link href="/tv" className="inline-flex items-center gap-1 hover:text-foreground"><Tv className="h-4 w-4" />{t('nav.tv')}</Link>
        </nav>
      </div>
    </footer>
  );
}

export function OfflineBanner() {
  const { t } = useI18n();
  const [off, setOff] = useState(false);
  useEffect(() => {
    const sync = () => setOff(!navigator.onLine);
    sync();
    window.addEventListener('offline', sync);
    window.addEventListener('online', sync);
    return () => { window.removeEventListener('offline', sync); window.removeEventListener('online', sync); };
  }, []);
  if (!off) return null;
  return <div role="status" className="bg-amber-500 py-1 text-center text-sm font-medium text-black">{t('offline.banner')}</div>;
}
