export const ISRAEL_TZ = 'Asia/Jerusalem';

export function formatTime(date: Date | string, timeZone: string, locale = 'en-GB'): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  return new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hour12: false, timeZone }).format(d);
}

/** 0..1 progress of a programme at `now`. */
export function programmeProgress(start: Date | string, end: Date | string, now = new Date()): number {
  const s = new Date(start).getTime();
  const e = new Date(end).getTime();
  if (e <= s) return 0;
  return Math.min(1, Math.max(0, (now.getTime() - s) / (e - s)));
}

export function isValidTimeZone(tz: string): boolean {
  try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch { return false; }
}

/** Parses XMLTV timestamps like "20261207183000 +0200". */
export function parseXmltvDate(v: string): Date | null {
  const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?\s*([+-]\d{4})?$/.exec(v.trim());
  if (!m) return null;
  const [, y, mo, d, h, mi, s = '00', off = '+0000'] = m;
  const iso = `${y}-${mo}-${d}T${h}:${mi}:${s}${off.slice(0, 3)}:${off.slice(3)}`;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}
