import { XMLParser } from 'fast-xml-parser';
import { parseXmltvDate } from '@israeltv/shared';

export interface ParsedProgramme { channel: string; start: Date; end: Date; title: string; titles: Record<string, string>; description: string | null; category: string | null; imageUrl: string | null; rating: number | null }
export interface XmltvParseResult { channels: Array<{ id: string; name: string }>; programmes: ParsedProgramme[]; rejected: number }

const text = (v: unknown): string | null => {
  if (v == null) return null;
  if (typeof v === 'string' || typeof v === 'number') return String(v);
  if (Array.isArray(v)) return text(v[0]);
  if (typeof v === 'object' && '#text' in (v as Record<string, unknown>)) return String((v as Record<string, unknown>)['#text']);
  return null;
};
const arr = <T>(v: T | T[] | undefined): T[] => (v == null ? [] : Array.isArray(v) ? v : [v]);

/** Parses & validates XMLTV. Rejects programmes with bad dates, >24h duration or empty title. */
export function parseXmltv(xml: string): XmltvParseResult {
  const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@', processEntities: true, allowBooleanAttributes: true });
  const doc = parser.parse(xml) as { tv?: Record<string, unknown> };
  if (!doc.tv) throw new Error('not an XMLTV document (missing <tv>)');
  const channels = arr(doc.tv.channel as Record<string, unknown>[]).map((c) => ({ id: String(c['@id']), name: text(c['display-name']) ?? String(c['@id']) }));
  let rejected = 0;
  const programmes: ParsedProgramme[] = [];
  for (const p of arr(doc.tv.programme as Record<string, unknown>[])) {
    const start = parseXmltvDate(String(p['@start'] ?? ''));
    const end = parseXmltvDate(String(p['@stop'] ?? ''));
    const titles: Record<string, string> = {};
    for (const t of arr(p.title as unknown[])) {
      const val = text(t); const lang = typeof t === 'object' && t ? String((t as Record<string, unknown>)['@lang'] ?? 'und') : 'und';
      if (val) titles[lang] = val.slice(0, 300);
    }
    const title = titles.he ?? titles.en ?? Object.values(titles)[0];
    if (!start || !end || end <= start || end.getTime() - start.getTime() > 24 * 3600_000 || !title) { rejected++; continue; }
    const icon = arr(p.icon as Record<string, unknown>[])[0];
    const iconSrc = icon ? String(icon['@src'] ?? '') : '';
    const ratingVal = text((arr(p.rating as Record<string, unknown>[])[0] ?? {}).value);
    programmes.push({
      channel: String(p['@channel']), start, end, title, titles,
      description: text(p.desc)?.slice(0, 4000) ?? null,
      category: text(p.category)?.slice(0, 80) ?? null,
      imageUrl: iconSrc.startsWith('https://') ? iconSrc : null,
      rating: ratingVal && /^\d+/.test(ratingVal) ? Math.min(18, parseInt(ratingVal, 10)) : null,
    });
  }
  return { channels, programmes, rejected };
}
