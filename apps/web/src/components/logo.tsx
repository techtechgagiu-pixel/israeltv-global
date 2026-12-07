/** Original wordmark: a rounded screen with a forward "signal" triangle and two horizon lines (blue/white). */
export function Logo({ className = 'h-8', withText = true }: { className?: string; withText?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <svg viewBox="0 0 48 48" className="h-full w-auto" role="img" aria-label="IsraelTV Global">
        <defs>
          <linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#5aa9ff" /><stop offset="1" stopColor="#1d4ed8" /></linearGradient>
        </defs>
        <rect x="3" y="7" width="42" height="30" rx="8" fill="url(#lg)" />
        <path d="M20 15.5v13l11-6.5z" fill="#fff" />
        <rect x="9" y="11" width="30" height="1.6" rx=".8" fill="#fff" opacity=".55" />
        <rect x="9" y="31.4" width="30" height="1.6" rx=".8" fill="#fff" opacity=".55" />
        <rect x="16" y="40" width="16" height="2.6" rx="1.3" fill="#5aa9ff" />
      </svg>
      {withText && <span className="text-lg font-bold tracking-tight"><span className="text-white">IsraelTV</span> <span className="text-primary-text">Global</span></span>}
    </span>
  );
}
