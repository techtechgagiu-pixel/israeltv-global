import type { Metadata } from 'next';
import { serverApi } from '@/lib/server-api';
import { serverLocale } from '@/i18n/server';
import type { ChannelCard, ChannelDetail } from '@/lib/types';
import { WatchView } from './watch-view';

type Props = { params: Promise<{ slug: string }> };
const SLUG = /^[a-z0-9-]{1,64}$/;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  if (!SLUG.test(slug)) return {};
  const [ch, locale] = await Promise.all([serverApi<ChannelDetail>(`/v1/channels/${slug}`), serverLocale()]);
  if (!ch) return {};
  return { title: ch.names[locale] ?? ch.name, description: ch.description[locale] ?? ch.description.en ?? undefined };
}

export default async function Page({ params }: Props) {
  const { slug } = await params;
  // Prefetch on the server so the first paint already has the final layout (no layout shift); the client
  // keeps these queries fresh afterwards.
  const [channel, channels] = SLUG.test(slug)
    ? await Promise.all([serverApi<ChannelDetail>(`/v1/channels/${slug}`), serverApi<ChannelCard[]>('/v1/channels')])
    : [null, null];
  return <WatchView initialSlug={slug} initialChannel={channel} initialChannels={channels} />;
}
