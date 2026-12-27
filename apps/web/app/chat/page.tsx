import Link from 'next/link';

export default function CustomerChatPage() {
  return (
    <PlaceholderPage
      title="Customer Chat"
      body="Placeholder for the customer conversation UI. Live messages and Socket.IO wiring come next."
    />
  );
}

function PlaceholderPage({ title, body }: { title: string; body: string }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col gap-6 px-6 py-16">
      <Link href="/" className="text-sm text-[var(--accent)]">
        Back to ResolveAI
      </Link>
      <h1 className="text-3xl font-semibold">{title}</h1>
      <p className="text-[var(--muted)]">{body}</p>
    </main>
  );
}
