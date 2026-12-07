'use client';
import { useEffect, useState } from 'react';
export function useClock(ms = 30_000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const i = setInterval(() => setNow(new Date()), ms); return () => clearInterval(i); }, [ms]);
  return now;
}
