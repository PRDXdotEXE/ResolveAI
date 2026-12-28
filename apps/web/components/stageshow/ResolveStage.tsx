'use client';

// ResolveAI landing demo. Built with the Stageshow kit (MIT, Benji Taylor).
// The script is an illustration: the cursor is drawn, and no live inbox is called.

import { Sparkles, Zap } from 'lucide-react';
import { Collapse, Count, Stage, Window, type Act } from './kit';
import './resolve-stage.css';

type Scene = {
  message: boolean;
  generating: boolean;
  retrieval: boolean;
  draft: boolean;
  confidence: number;
  sent: boolean;
};

const initial: Scene = {
  message: true,
  generating: false,
  retrieval: false,
  draft: false,
  confidence: 0,
  sent: false,
};

/** Reduced motion shows the signature draft, landed, not mid-roll. */
const poster: Scene = {
  message: true,
  generating: false,
  retrieval: true,
  draft: true,
  confidence: 92,
  sent: false,
};

const QUESTION = 'Can I get a refund if I opened the box?';
const REPLY =
  'Opened items can be returned within 30 days when the original packaging is intact. I can start that return for you.';
const POLICY_EXCERPT =
  'Opened items can be returned within 30 days when the original packaging is intact. Keep the receipt with the return.';

const REST = { wide: { x: 470, y: 300 }, compact: { x: 210, y: 360 } };

async function script(a: Act<Scene>) {
  await a.wait(900);
  a.mark('arrive');
  await a.wait(400);

  a.mark('generate');
  await a.move({ at: 'generate', x: 0.72, y: 0.55 });
  await a.wait(280);
  await a.click();
  await a.set({ generating: true });
  await a.wait(900);

  a.mark('retrieve');
  await a.set({ retrieval: true });
  await a.wait(700);
  await a.set({ generating: false, draft: true, confidence: 92 });
  await a.wait(1200);

  a.mark('cite');
  await a.move({ at: 'citation', x: 0.72, y: 0.5 });
  await a.wait(800);

  a.mark('approve');
  await a.move({ at: 'approve', x: 0.55, y: 0.55 });
  await a.wait(280);
  await a.click();
  await a.set({ draft: false, sent: true });
  await a.wait(2200);

  // The reply and the draft leave together, then the question, so the loop
  // returns to the opening inbox without rewinding a send in view.
  await a.set({ sent: false, retrieval: false, confidence: 0 });
  await a.wait(500);
  await a.move(REST[a.layout]);
  await a.wait(700);
}

export function ResolveStage() {
  return (
    <div className="rs-host" id="resolve-stage">
      <Stage<Scene>
        className="rs"
        width={760}
        height={548}
        compact={{ below: 420, width: 358, height: 668 }}
        initial={initial}
        poster={poster}
        script={script}
        play="loop"
        fidelity="standard"
        greys="cool"
        cursor={{ at: REST, ripple: true }}
        tokens={{
          '--ss-accent': '#6366F1',
          '--ss-accent-2': '#8B5CF6',
          '--ss-accent-soft': '#EEF2FF',
          '--ss-accent-text': '#4338CA',
          '--ss-font': 'var(--font-inter), Inter, ui-sans-serif, system-ui, sans-serif',
          '--ss-success': '#10B981',
          '--ss-success-soft': '#ECFDF5',
          '--ss-success-text': '#047857',
        }}
      >
        {(scene, _rect, layout) => (
          <>
            <Window className="rs-window">
              <div
                className="rs-shell"
                data-layout={layout}
                data-compact={layout === 'compact' || undefined}
              >
                {layout === 'compact' ? null : <Queue />}
                <Main scene={scene} compact={layout === 'compact'} />
                <Sources retrieval={scene.retrieval} compact={layout === 'compact'} />
              </div>
            </Window>
            <span
              data-target="rest"
              className="rs-rest"
              style={{ left: REST[layout].x, top: REST[layout].y }}
            />
          </>
        )}
      </Stage>
    </div>
  );
}

function Queue() {
  return (
    <aside className="rs-queue">
      <div className="rs-queue-brand">
        <span className="rs-mark" aria-hidden>
          <Zap size={11} strokeWidth={2.4} />
        </span>
        <div>
          <p className="rs-queue-title">Inbox</p>
          <p className="rs-queue-sub">3 open threads</p>
        </div>
      </div>
      <article className="rs-thread-card" data-active="">
        <span className="rs-avatar" aria-hidden>
          SW
        </span>
        <div className="rs-thread-copy">
          <div className="rs-thread-row">
            <strong>Sarah Wilson</strong>
            <span>2m</span>
          </div>
          <p>Refund question</p>
          <div className="rs-thread-meta">
            <span className="rs-pill rs-pill-open">Open</span>
            <span className="rs-pill rs-pill-unread">1 unread</span>
          </div>
        </div>
      </article>
      <article className="rs-thread-card">
        <span className="rs-avatar rs-avatar-slate" aria-hidden>
          JL
        </span>
        <div className="rs-thread-copy">
          <div className="rs-thread-row">
            <strong>Jordan Lee</strong>
            <span>18m</span>
          </div>
          <p>Where is my shipment?</p>
          <div className="rs-thread-meta">
            <span className="rs-pill rs-pill-open">Open</span>
          </div>
        </div>
      </article>
      <article className="rs-thread-card">
        <span className="rs-avatar rs-avatar-violet" aria-hidden>
          PS
        </span>
        <div className="rs-thread-copy">
          <div className="rs-thread-row">
            <strong>Priya Shah</strong>
            <span>1h</span>
          </div>
          <p>Need to update billing</p>
          <div className="rs-thread-meta">
            <span className="rs-pill rs-pill-muted">Resolved</span>
          </div>
        </div>
      </article>
    </aside>
  );
}

function Main({ scene, compact }: { scene: Scene; compact: boolean }) {
  return (
    <section className="rs-main">
      <header className="rs-head">
        <span className="rs-avatar" aria-hidden>
          SW
        </span>
        <div className="rs-who">
          <p className="rs-name">Sarah Wilson</p>
          <p className="rs-mail">Refund question</p>
        </div>
        <span className="rs-pill rs-pill-open">
          <span className="rs-dot" aria-hidden />
          Open
        </span>
        <span className="rs-pill rs-pill-live">Live</span>
      </header>

      <div className="rs-thread">
        <Collapse open={scene.message} reveal="drop">
          <div className="rs-bubble">{QUESTION}</div>
        </Collapse>

        {compact ? (
          <Collapse open={scene.retrieval}>
            <div className="rs-source" data-on={scene.retrieval || undefined}>
              <span className="rs-source-kicker">Retrieved</span>
              <span>Refund Policy.pdf · Page 2</span>
            </div>
          </Collapse>
        ) : null}

        <Collapse open={scene.draft} reveal="drop">
          <article className="rs-draft">
            <div className="rs-draft-top">
              <Sparkles className="rs-sparkle" size={13} strokeWidth={2.2} aria-hidden />
              <p className="rs-draft-title">
                AI Draft ·{' '}
                <span className="rs-confidence">
                  <Count
                    value={scene.confidence}
                    format={(n) => `${Math.round(n)}%`}
                  />
                </span>{' '}
                confidence · 1 citation
              </p>
              <span className="rs-pill rs-pill-grounded">
                <span className="rs-dot" aria-hidden />
                Grounded
              </span>
            </div>
            <div
              className="rs-meter"
              role="meter"
              aria-label="Draft confidence"
              aria-valuenow={scene.confidence}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <span style={{ width: `${scene.confidence}%` }} />
            </div>
            <p className="rs-draft-body">{REPLY}</p>
            <button
              type="button"
              className="rs-cite"
              data-target="citation"
              data-cursor="pointer"
            >
              Refund Policy.pdf · Page 2
            </button>
            <div className="rs-actions">
              <button
                type="button"
                className="rs-btn rs-btn-approve"
                data-target="approve"
                data-cursor="pointer"
              >
                Approve
              </button>
              <button type="button" className="rs-btn rs-btn-edit">
                Edit
              </button>
              <button type="button" className="rs-btn rs-btn-reject">
                Reject
              </button>
            </div>
          </article>
        </Collapse>

        <Collapse open={scene.sent} reveal="drop" from="below">
          <div className="rs-sent">
            <p>{REPLY}</p>
            <span className="rs-sent-meta">✓ Sent</span>
          </div>
        </Collapse>
      </div>

      <div className="rs-foot">
        <button
          type="button"
          className="rs-generate"
          data-target="generate"
          data-cursor="pointer"
        >
          <Sparkles size={12} strokeWidth={2.2} aria-hidden />
          {scene.generating ? 'Drafting…' : 'Generate AI Draft'}
        </button>
      </div>
    </section>
  );
}

function Sources({
  retrieval,
  compact,
}: {
  retrieval: boolean;
  compact: boolean;
}) {
  return (
    <aside className="rs-sources" data-compact={compact || undefined}>
      <div className="rs-tabs" role="tablist" aria-label="Intelligence">
        <span className="rs-tab" data-active="" role="tab" aria-selected>
          Sources
        </span>
        <span className="rs-tab" role="tab" aria-selected={false}>
          Evaluation
        </span>
        <span className="rs-tab" role="tab" aria-selected={false}>
          Customer
        </span>
      </div>
      <div className="rs-sources-body">
        {retrieval ? (
          <>
            <span className="rs-pill rs-pill-grounded">
              <span className="rs-dot" aria-hidden />
              Grounded Answer
            </span>
            <article className="rs-source-card" data-on="">
              <p className="rs-source-title">Refund Policy.pdf</p>
              <p className="rs-source-page">Page 2</p>
              <p className="rs-source-excerpt">{POLICY_EXCERPT}</p>
            </article>
          </>
        ) : (
          <p className="rs-sources-empty">
            Sources appear after ResolveAI retrieves a knowledge-base passage.
          </p>
        )}
      </div>
    </aside>
  );
}
