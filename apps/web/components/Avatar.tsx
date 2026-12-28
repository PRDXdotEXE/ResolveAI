export function initials(label: string): string {
  const parts = label
    .split(/[\s@._-]+/)
    .map((part) => part.trim())
    .filter(Boolean);
  const letters = parts
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
  return letters || '•';
}

export function Avatar({ label, size = 32 }: { label: string; size?: number }) {
  return (
    <span
      aria-hidden
      className="grid shrink-0 place-items-center rounded-full bg-[var(--primary-light)] font-semibold text-[var(--primary-hover)]"
      style={{ width: size, height: size, fontSize: size <= 28 ? 10 : 12 }}
    >
      {initials(label)}
    </span>
  );
}
