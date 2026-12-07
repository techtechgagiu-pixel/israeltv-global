import { WatchView } from './watch-view';
export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <WatchView initialSlug={slug} />;
}
