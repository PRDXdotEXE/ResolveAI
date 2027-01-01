export type ConnectionState =
  | 'connecting'
  | 'live'
  | 'reconnecting'
  | 'offline'
  | 'timed_out';

const labels: Record<ConnectionState, string> = {
  connecting: 'Connecting…',
  live: 'Connected',
  reconnecting: 'Connecting…',
  offline: 'Offline',
  timed_out: 'Timed out',
};

const styles: Record<ConnectionState, string> = {
  connecting: 'bg-[var(--warning-bg)] text-[#B45309] ring-[#FDE68A]',
  live: 'bg-[var(--success-bg)] text-[#047857] ring-[#A7F3D0]',
  reconnecting: 'bg-[var(--warning-bg)] text-[#B45309] ring-[#FDE68A]',
  offline: 'bg-[var(--danger-bg)] text-[#B91C1C] ring-[#FECACA]',
  timed_out: 'bg-[var(--danger-bg)] text-[#B91C1C] ring-[#FECACA]',
};

export function ConnectionPill({ state }: { state: ConnectionState }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ${styles[state]}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          state === 'live'
            ? 'bg-[var(--success)]'
            : state === 'offline' || state === 'timed_out'
              ? 'bg-[var(--danger)]'
              : 'bg-[var(--warning)]'
        }`}
        aria-hidden
      />
      {labels[state]}
    </span>
  );
}
