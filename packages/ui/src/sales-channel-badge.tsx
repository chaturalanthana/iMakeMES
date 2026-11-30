import { salesChannelLabels, type SalesChannel } from '@imake/shared';
import { cn } from './cn.js';

const tones: Record<SalesChannel, string> = {
  web: 'bg-sky-50 text-sky-800',
  pos: 'bg-[#76b852]/15 text-[var(--color-success)]',
  mobile: 'bg-amber-50 text-[var(--color-warning)]',
};

function ChannelIcon({ channel }: { channel: SalesChannel }) {
  if (channel === 'pos') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
        <rect x="3" y="4" width="18" height="12" rx="2" />
        <path d="M7 20h10M9 16v4M15 16v4" strokeLinecap="round" />
      </svg>
    );
  }
  if (channel === 'mobile') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
        <rect x="7" y="2" width="10" height="20" rx="2" />
        <path d="M11 18h2" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <rect x="3" y="4" width="18" height="14" rx="2" />
      <path d="M8 21h8M12 18v3" strokeLinecap="round" />
    </svg>
  );
}

export function SalesChannelBadge({ channel }: { channel: SalesChannel }) {
  const label = salesChannelLabels[channel];
  return (
    <span
      className={cn(
        'inline-flex h-6 w-6 items-center justify-center rounded-full [&_svg]:h-3.5 [&_svg]:w-3.5',
        tones[channel],
      )}
      title={label}
      aria-label={label}
    >
      <ChannelIcon channel={channel} />
    </span>
  );
}
