export type ConnectionState = 'connecting' | 'live' | 'reconnecting' | 'offline';

const labels: Record<ConnectionState, string> = {
  connecting: 'Connecting',
  live: 'Live',
  reconnecting: 'Reconnecting',
  offline: 'Offline',
};

const styles: Record<ConnectionState, string> = {
  connecting: 'bg-amber-50 text-amber-800 ring-amber-200',
  live: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  reconnecting: 'bg-amber-50 text-amber-800 ring-amber-200',
  offline: 'bg-rose-50 text-rose-800 ring-rose-200',
};

export function ConnectionPill({ state }: { state: ConnectionState }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ${styles[state]}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          state === 'live'
            ? 'bg-emerald-500'
            : state === 'offline'
              ? 'bg-rose-500'
              : 'bg-amber-500'
        }`}
      />
      {labels[state]}
    </span>
  );
}
