'use client';

// ResolveAI landing demo. Built with the Stageshow kit (MIT, Benji Taylor).
// The script is an illustration: the cursor is drawn, and no live inbox is called.

import {
  Avatar,
  Badge,
  Bar,
  Button,
  Collapse,
  Count,
  Row,
  Stage,
  Text,
  Window,
  type Act,
} from './kit';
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
  'Opened items can be returned within 30 days when the box is intact. I can start that return for you.';

const REST = { wide: { x: 430, y: 250 }, compact: { x: 250, y: 300 } };

async function script(a: Act<Scene>) {
  await a.wait(900);
  a.mark('arrive');
  await a.wait(400);

  a.mark('generate');
  await a.move({ at: 'generate', x: 0.78, y: 0.55 });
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
  await a.move({ at: 'approve', x: 0.82, y: 0.55 });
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
        width={640}
        height={460}
        compact={{ below: 420, width: 358, height: 540 }}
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
            <Window
              className="rs-window"
              title="Inbox"
              sidebarWidth={layout === 'compact' ? 0 : 168}
              sidebar={layout === 'compact' ? undefined : <Sidebar />}
            >
              <div className="rs-body">
                <header className="rs-head">
                  <Avatar name="Sarah Wilson" size={28} tone="accent" />
                  <div className="rs-who">
                    <Text className="rs-name">Sarah Wilson</Text>
                    <Text className="rs-mail">Refund question</Text>
                  </div>
                  <Badge tone="success" dot>
                    Open
                  </Badge>
                </header>

                <div className="rs-thread">
                  <Collapse open={scene.message} reveal="drop">
                    <div className="rs-bubble">{QUESTION}</div>
                  </Collapse>

                  <Collapse open={scene.retrieval}>
                    <div className="rs-source" data-on={scene.retrieval || undefined}>
                      <span className="rs-source-kicker">Retrieved</span>
                      <span>Refund Policy.pdf · Page 2</span>
                    </div>
                  </Collapse>

                  <Collapse open={scene.draft} reveal="drop">
                    <article className="rs-draft">
                      <div className="rs-draft-top">
                        <Text className="rs-draft-title">AI Draft</Text>
                        <span className="rs-confidence">
                          <Count
                            value={scene.confidence}
                            format={(n) => `${Math.round(n)}%`}
                          />
                        </span>
                        <Badge tone="success" dot>
                          Grounded
                        </Badge>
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
                        <Button
                          variant="primary"
                          data-target="approve"
                          data-cursor="pointer"
                        >
                          Approve & Send
                        </Button>
                        <Button variant="secondary">Edit</Button>
                        <Button variant="ghost">Reject</Button>
                      </div>
                    </article>
                  </Collapse>

                  <Collapse open={scene.sent} reveal="drop" from="below">
                    <div className="rs-sent">
                      <p>{REPLY}</p>
                      <span className="rs-sent-meta">Approved by Alex · Sent</span>
                    </div>
                  </Collapse>
                </div>

                <div className="rs-foot">
                  <Button
                    variant="primary"
                    data-target="generate"
                    data-cursor="pointer"
                  >
                    {scene.generating ? 'Drafting…' : 'Generate AI Draft'}
                  </Button>
                </div>
                <div className="rs-filler" aria-hidden>
                  <Bar w={180} h={8} tone={2} />
                  <Bar w={140} h={8} tone={1} />
                  <Bar w={200} h={8} tone={2} />
                </div>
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

function Sidebar() {
  return (
    <div className="rs-side">
      <Row
        selected
        title="Sarah Wilson"
        subtitle="Refund"
        lead={<Avatar name="Sarah Wilson" size={22} tone="accent" />}
      />
      <Row
        title={<Bar w={72} h={7} tone={3} />}
        subtitle={<Bar w={54} h={6} tone={2} />}
        lead={<Avatar size={22} />}
      />
      <Row
        title={<Bar w={64} h={7} tone={3} />}
        subtitle={<Bar w={48} h={6} tone={2} />}
        lead={<Avatar size={22} />}
      />
      <Row
        title={<Bar w={80} h={7} tone={2} />}
        subtitle={<Bar w={40} h={6} tone={1} />}
        lead={<Avatar size={22} />}
      />
      <Row
        title={<Bar w={70} h={7} tone={2} />}
        subtitle={<Bar w={46} h={6} tone={1} />}
        lead={<Avatar size={22} />}
      />
      <Row
        title={<Bar w={58} h={7} tone={2} />}
        subtitle={<Bar w={36} h={6} tone={1} />}
        lead={<Avatar size={22} />}
      />
    </div>
  );
}
