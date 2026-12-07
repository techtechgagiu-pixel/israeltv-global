import type { Metadata, Viewport } from 'next';
import { isRtl } from '@israeltv/shared';
import './globals.css';
import { Providers } from '@/components/providers';
import { Footer, Header, OfflineBanner } from '@/components/header';
import { serverLocale } from '@/i18n/server';

export const metadata: Metadata = {
  title: { default: 'IsraelTV Global', template: '%s · IsraelTV Global' },
  description: 'Israeli television, legally, wherever you are. Live channels from authorized sources, TV guide, MultiView.',
  manifest: '/manifest.webmanifest',
  icons: { icon: '/icons/icon.svg', apple: '/icons/icon-192.png' },
  appleWebApp: { capable: true, statusBarStyle: 'black-translucent', title: 'IsraelTV' },
};
export const viewport: Viewport = { themeColor: '#070b14', width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await serverLocale();
  return (
    <html lang={locale} dir={isRtl(locale) ? 'rtl' : 'ltr'} className="dark" suppressHydrationWarning>
      <body className="min-h-screen bg-cinema">
        <Providers locale={locale}>
          <OfflineBanner />
          <Header />
          <main id="main" className="min-h-[70vh]">{children}</main>
          <Footer />
        </Providers>
      </body>
    </html>
  );
}
