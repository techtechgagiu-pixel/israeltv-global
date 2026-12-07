'use client';
import dynamic from 'next/dynamic';
import { Skeleton } from '@/components/ui/primitives';

// The grid depends on the current time and the viewer's stored time zone, so it renders on the client only
// (avoids hydration mismatches); the skeleton reserves the same space to prevent layout shift.
const GuideView = dynamic(() => import('./guide-view').then((m) => m.GuideView), {
  ssr: false,
  loading: () => <div className="container space-y-4 py-6" aria-busy="true"><Skeleton className="h-10 w-full" /><Skeleton className="h-[70vh] w-full" /></div>,
});
export default function GuidePage() { return <GuideView />; }
