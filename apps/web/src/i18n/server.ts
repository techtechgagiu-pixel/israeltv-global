import { cookies, headers } from 'next/headers';
import { DEFAULT_LOCALE, LOCALES, type Locale } from '@israeltv/shared';

/** Locale negotiation: cookie → Accept-Language → Hebrew (primary). */
export async function serverLocale(): Promise<Locale> {
  const c = (await cookies()).get('itv_locale')?.value;
  if (c && (LOCALES as readonly string[]).includes(c)) return c as Locale;
  const al = (await headers()).get('accept-language') ?? '';
  for (const part of al.split(',')) {
    const code = part.split(';')[0]!.trim().slice(0, 2).toLowerCase();
    if (code === 'iw') return 'he';
    if ((LOCALES as readonly string[]).includes(code)) return code as Locale;
  }
  return DEFAULT_LOCALE;
}
