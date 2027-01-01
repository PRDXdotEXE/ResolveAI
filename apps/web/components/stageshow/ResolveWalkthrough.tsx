'use client';

import dynamic from 'next/dynamic';
import './walkthrough.css';

function WalkthroughPoster() {
  return (
    <section
      className="rw"
      id="see-how-it-feels"
      aria-label="See how it feels"
    >
      <div className="rw-head">
        <div>
          <h2 className="rw-title">See how it feels</h2>
          <p className="rw-lead">
            Click through a billing question the way an agent would. The model
            drafts. You decide.
          </p>
        </div>
      </div>
      <div className="rw-poster" aria-hidden />
    </section>
  );
}

const WalkthroughStage = dynamic(
  () => import('./WalkthroughStage').then((mod) => mod.WalkthroughStage),
  { ssr: false, loading: WalkthroughPoster },
);

export function ResolveWalkthrough() {
  return <WalkthroughStage />;
}
