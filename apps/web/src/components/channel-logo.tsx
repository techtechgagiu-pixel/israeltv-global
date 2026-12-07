import { cn, hashHue, monogram } from '@/lib/utils';

/** No broadcaster logo is licensed yet → generated monogram tile (see LICENSE_REGISTER.md). */
export function ChannelLogo({ name, slug, logoUrl, className }: { name: string; slug: string; logoUrl?: string | null; className?: string }) {
  if (logoUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={logoUrl} alt="" loading="lazy" decoding="async" className={cn('object-contain', className)} />;
  }
  const h = hashHue(slug);
  return (
    <span aria-hidden className={cn('grid place-items-center rounded-lg font-bold text-white', className)}
      style={{ background: `linear-gradient(135deg, hsl(${h} 70% 45%), hsl(${(h + 40) % 360} 75% 28%))` }}>
      <span className="text-[clamp(0.8rem,2.5vw,1.4rem)] leading-none">{monogram(name)}</span>
    </span>
  );
}
