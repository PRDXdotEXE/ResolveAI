'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Avatar,
  Badge,
  Bar,
  Bubble,
  Collapse,
  Connector,
  Count,
  Meter,
  Receipt,
  Roll,
  Row,
  Stage,
  Stream,
  Text,
  Thread,
  Window,
  useReducedMotion,
  type Act,
  type Layout,
  type Rect,
} from './kit';
import {
  CHAPTERS,
  CUSTOMER_LINE,
  DRAFT_ORIGINAL,
  EDIT_TO,
  LEARN_NOTE,
  MODEL_CHIP,
  PAYOFF,
  SOURCE_PASSAGE,
  SOURCE_TITLE,
  chapterMeta,
  type ChapterNumber,
  type Hotspot,
} from './walkthrough-copy';
import {
  canAcceptClick,
  chapterOf,
  initialMachine,
  isPlaying,
  reduce,
  waitingHotspot,
  type MachineState,
  type WalkMode,
} from './walkthrough-machine';
import {
  OPENING,
  POSTER,
  draftText,
  sceneForBeat,
  type Scene,
} from './walkthrough-scene';
import './walkthrough.css';

const IDLE_MS = 6000;
const REST = { wide: { x: 620, y: 520 }, compact: { x: 250, y: 540 } };

type Gate = {
  waiting: Hotspot | null;
  clicked: Hotspot | null;
  mode: WalkMode;
  idleDue: boolean;
};

function readStart(): { mode: WalkMode; chapter: ChapterNumber } {
  if (typeof window === 'undefined') return { mode: 'interactive', chapter: 1 };
  const params = new URLSearchParams(window.location.search);
  const play = params.get('play');
  const chapter = Number(params.get('chapter') ?? '1');
  return {
    mode: play === 'watch' ? 'watch' : 'interactive',
    chapter: chapter >= 1 && chapter <= 5 ? (chapter as ChapterNumber) : 1,
  };
}

export function WalkthroughStage() {
  const reduced = useReducedMotion();
  const start = useMemo(() => readStart(), []);
  const [machine, setMachine] = useState<MachineState>(() =>
    initialMachine({
      mode: start.mode,
      reduced,
      chapter: start.chapter,
    }),
  );
  const gate = useRef<Gate>({
    waiting: null,
    clicked: null,
    mode: start.mode,
    idleDue: false,
  });
  useEffect(() => {
    gate.current.mode = machine.mode;
  }, [machine.mode]);

  const dispatchClick = useCallback((hotspot: Hotspot) => {
    setMachine((current) => {
      if (!canAcceptClick(current, hotspot)) return current;
      gate.current.clicked = hotspot;
      gate.current.waiting = null;
      return reduce(current, { type: 'click', hotspot });
    });
  }, []);

  useEffect(() => {
    const waiting = waitingHotspot(machine.beat);
    gate.current.waiting = waiting;
    gate.current.idleDue = false;
    if (!waiting || machine.mode === 'watch' || reduced) return;
    const id = window.setTimeout(() => {
      gate.current.idleDue = true;
      setMachine((current) =>
        waitingHotspot(current.beat) === waiting
          ? reduce(current, { type: 'idle' })
          : current,
      );
    }, IDLE_MS);
    return () => window.clearTimeout(id);
  }, [machine.beat, machine.mode, reduced, machine.run]);

  const onPlayFinished = useCallback(() => {
    setMachine((current) => reduce(current, { type: 'playFinished' }));
  }, []);

  const jump = (chapter: ChapterNumber) => {
    setMachine((current) => reduce(current, { type: 'jump', chapter }));
  };

  const replay = () => {
    setMachine((current) => reduce(current, { type: 'replay' }));
  };

  const setMode = (mode: WalkMode) => {
    gate.current.mode = mode;
    setMachine((current) => reduce(current, { type: 'setMode', mode }));
  };

  const chapter = chapterOf(machine.beat);
  const waiting = waitingHotspot(machine.beat);
  const caption =
    chapter === 'done'
      ? PAYOFF
      : chapterMeta(chapter).caption;
  const hint = waiting
    ? CHAPTERS.find((item) => item.hotspot === waiting)?.hint ?? null
    : machine.beat === 'done'
      ? null
      : isPlaying(machine.beat)
        ? null
        : null;

  const startChapter =
    machine.beat === 'arrive-play' || machine.beat === 'wait-conversation'
      ? 1
      : machine.beat === 'open-play' ||
          machine.beat === 'wait-generate' ||
          machine.beat === 'draft-play' ||
          machine.beat === 'wait-citation'
        ? 2
        : machine.beat === 'cite-play' || machine.beat === 'wait-edit'
          ? 3
          : machine.beat === 'edit-play' || machine.beat === 'wait-approve'
            ? 4
            : 5;

  return (
    <section
      className="rw"
      id="see-how-it-feels"
      aria-label="See how it feels"
      data-waiting={waiting ?? undefined}
      data-beat={machine.beat}
      data-mode={machine.mode}
      data-chapter={chapter}
    >
      <div className="rw-head">
        <div>
          <h2 className="rw-title">See how it feels</h2>
          <p className="rw-lead">
            Click through a billing question the way an agent would. The model
            drafts. You decide.
          </p>
        </div>
        <div className="rw-tools">
          <div className="rw-chapters" role="tablist" aria-label="Walkthrough chapters">
            {CHAPTERS.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={chapter === item.id}
                className="rw-chapter"
                data-current={chapter === item.id || undefined}
                onClick={() => jump(item.id)}
              >
                {item.id}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="rw-watch"
            aria-pressed={machine.mode === 'watch'}
            onClick={() =>
              setMode(machine.mode === 'watch' ? 'interactive' : 'watch')
            }
          >
            {machine.mode === 'watch' ? 'Click it yourself' : 'Watch it play'}
          </button>
        </div>
      </div>

      <p className="rw-caption" aria-live="polite">
        {caption}
      </p>
      {hint ? <p className="rw-hint">{hint}</p> : <p className="rw-hint rw-hint--empty">&nbsp;</p>}

      {reduced ? (
        <ReducedScene
          scene={sceneForBeat(
            machine.beat.endsWith('-play')
              ? machine.beat === 'arrive-play'
                ? 'wait-conversation'
                : machine.beat === 'open-play' || machine.beat === 'draft-play'
                  ? 'wait-generate'
                  : machine.beat === 'cite-play'
                    ? 'wait-citation'
                    : machine.beat === 'edit-play'
                      ? 'wait-edit'
                      : machine.beat === 'send-play'
                        ? 'done'
                        : machine.beat
              : machine.beat,
          )}
          waiting={waiting}
          onHotspot={dispatchClick}
        />
      ) : (
        <StageHost
          key={machine.run}
          startChapter={startChapter}
          initial={sceneForBeat(
            startChapter === 1
              ? 'arrive-play'
              : startChapter === 2
                ? 'open-play'
                : startChapter === 3
                  ? 'cite-play'
                  : startChapter === 4
                    ? 'edit-play'
                    : 'send-play',
          )}
          gate={gate}
          mode={machine.mode}
          waiting={waiting}
          onHotspot={dispatchClick}
          onPlayFinished={onPlayFinished}
        />
      )}

      {machine.beat === 'done' ? (
        <div className="rw-end">
          <p className="rw-payoff">{PAYOFF}</p>
          <div className="rw-end-actions">
            <a className="rw-demo" href="/login">
              Try the live demo
            </a>
            <button type="button" className="rw-replay" onClick={replay}>
              Replay
            </button>
          </div>
        </div>
      ) : (
        <div className="rw-end rw-end--hold" />
      )}
    </section>
  );
}

function StageHost({
  startChapter,
  initial,
  gate,
  mode,
  waiting,
  onHotspot,
  onPlayFinished,
}: {
  startChapter: ChapterNumber;
  initial: Scene;
  gate: { current: Gate };
  mode: WalkMode;
  waiting: Hotspot | null;
  onHotspot: (hotspot: Hotspot) => void;
  onPlayFinished: () => void;
}) {
  const started = useRef(startChapter).current;
  const script = useCallback(
    async (a: Act<Scene>) => {
      await runStory(a, started, gate, onPlayFinished, onHotspot);
    },
    [started, gate, onPlayFinished, onHotspot],
  );

  return (
    <div className="rw-stage" data-cursor-mode={mode}>
      <Stage<Scene>
        className="rw-fit"
        width={1040}
        height={700}
        compact={{ below: 720, width: 358, height: 640 }}
        initial={initial}
        poster={POSTER}
        script={script}
        play="once"
        fidelity="standard"
        cursor={{
          at: REST,
          ripple: true,
          idle: false,
        }}
        tokens={{
          '--ss-accent': '#1d4e89',
          '--ss-accent-2': '#1d4e89',
          '--ss-accent-soft': '#e8eef5',
          '--ss-accent-text': '#163a66',
          '--ss-canvas': '#f6f5f2',
          '--ss-surface': '#ffffff',
          '--ss-text-strong': '#1c1b19',
          '--ss-text': '#4f4c46',
          '--ss-line': '#e3e1da',
          '--ss-success': '#1f7a4d',
          '--ss-success-soft': '#eef7f1',
          '--ss-success-text': '#1f7a4d',
          '--ss-font':
            'var(--font-inter), Inter, ui-sans-serif, system-ui, sans-serif',
        }}
      >
        {(scene, rect, layout) => (
          <InboxScene
            scene={scene}
            rect={rect}
            layout={layout}
            waiting={waiting}
            onHotspot={onHotspot}
          />
        )}
      </Stage>
    </div>
  );
}

async function waitTurn(
  a: Act<Scene>,
  hotspot: Hotspot,
  gate: { current: Gate },
  onHotspot: (hotspot: Hotspot) => void,
) {
  await a.set({ hotspot, showCursor: gate.current.mode === 'watch' });
  gate.current.waiting = hotspot;
  gate.current.clicked = null;
  const watch = gate.current.mode === 'watch';
  if (watch) {
    await a.wait(500);
    await a.move({ at: hotspot, x: 0.82, y: 0.58 });
    await a.wait(220);
    await a.click();
    gate.current.clicked = hotspot;
    onHotspot(hotspot);
  } else {
    while (gate.current.clicked !== hotspot) {
      if (gate.current.mode === 'watch' || gate.current.idleDue) {
        await a.set({ showCursor: true });
        await a.move({ at: hotspot, x: 0.82, y: 0.58 });
        await a.wait(180);
        await a.click();
        gate.current.clicked = hotspot;
        onHotspot(hotspot);
        break;
      }
      await a.wait(160);
    }
  }
  await a.set({ hotspot: null, showCursor: gate.current.mode === 'watch' });
}

async function playArrive(a: Act<Scene>) {
  a.mark('arrive');
  await a.wait(700);
  await a.set({ arrived: true });
  await a.wait(420);
  await a.set({ unread: true });
  await a.wait(900);
}

async function playOpen(a: Act<Scene>) {
  a.mark('open');
  await a.set({ selected: true, unread: false, thread: true });
  await a.wait(700);
  await a.set({ generateReady: true });
  await a.wait(500);
}

async function playDraft(a: Act<Scene>) {
  a.mark('draft');
  await a.set({ generateReady: false, thinking: true });
  await a.wait(900);
  await a.set({ thinking: false, source: true, draft: true, words: 0 });
  const words = DRAFT_ORIGINAL.split(' ').length;
  for (let i = 1; i <= words; i++) {
    await a.set({ words: i });
    await a.wait(42);
  }
  await a.wait(280);
  await a.set({ citation: true });
  await a.wait(320);
  await a.set({ chips: true });
  await a.wait(240);
  await a.set({ confidence: 92 });
  await a.wait(800);
}

async function playCite(a: Act<Scene>) {
  a.mark('cite');
  await a.set({ cited: true });
  await a.wait(1600);
}

async function playEdit(a: Act<Scene>) {
  a.mark('edit');
  await a.set({ editing: true, showCursor: true, cited: false });
  await a.wait(300);
  await a.move({ at: 'phrase', x: 0.2, y: 0.5 });
  await a.wait(160);
  await a.set({ typed: '' });
  await a.type('typed', EDIT_TO, { interval: 42 });
  await a.wait(280);
  await a.set({
    editing: false,
    edited: true,
    typed: '',
    words: DRAFT_ORIGINAL.split(' ').length,
    note: true,
  });
  await a.wait(1100);
}

async function playSend(a: Act<Scene>) {
  a.mark('send');
  await a.set({ sending: true, note: false });
  await a.wait(420);
  await a.set({
    sending: false,
    sent: true,
    draft: false,
    delivered: true,
    phone: true,
  });
  await a.wait(700);
  await a.set({ phoneReply: true, read: true });
  await a.wait(500);
  await a.set({ resolved: true });
  await a.wait(1800);
}

async function runStory(
  a: Act<Scene>,
  startChapter: ChapterNumber,
  gate: { current: Gate },
  onPlayFinished: () => void,
  onHotspot: (hotspot: Hotspot) => void,
) {
  if (startChapter <= 1) {
    await playArrive(a);
    onPlayFinished();
    await waitTurn(a, 'conversation', gate, onHotspot);
  }
  if (startChapter <= 2) {
    await playOpen(a);
    onPlayFinished();
    await waitTurn(a, 'generate', gate, onHotspot);
    await playDraft(a);
    onPlayFinished();
    await waitTurn(a, 'citation', gate, onHotspot);
  }
  if (startChapter <= 3) {
    await playCite(a);
    onPlayFinished();
    await waitTurn(a, 'edit', gate, onHotspot);
  }
  if (startChapter <= 4) {
    await playEdit(a);
    onPlayFinished();
    await waitTurn(a, 'approve', gate, onHotspot);
  }
  await playSend(a);
  onPlayFinished();
}

function ReducedScene({
  scene,
  waiting,
  onHotspot,
}: {
  scene: Scene;
  waiting: Hotspot | null;
  onHotspot: (hotspot: Hotspot) => void;
}) {
  return (
    <div className="rw-stage rw-stage--reduced">
      <div className="rw-reduced-frame">
        <InboxScene
          scene={{ ...scene, hotspot: waiting }}
          rect={() => ({ x: 0, y: 0, width: 0, height: 0 })}
          layout="wide"
          waiting={waiting}
          onHotspot={onHotspot}
        />
      </div>
    </div>
  );
}

function InboxScene({
  scene,
  rect,
  layout,
  waiting,
  onHotspot,
}: {
  scene: Scene;
  rect: (name: string) => Rect;
  layout: Layout;
  waiting: Hotspot | null;
  onHotspot: (hotspot: Hotspot) => void;
}) {
  const compact = layout === 'compact';
  const hot = waiting ?? scene.hotspot;
  return (
    <>
      {compact ? (
        <div className="rw-win rw-panel">
          <div className="rw-shell" data-compact="">
            <ThreadPane
              scene={scene}
              hot={hot}
              compact
              onHotspot={onHotspot}
            />
          </div>
        </div>
      ) : (
        <Window
          title="Inbox"
          className="rw-win"
          toolbar={<span className="rw-bar-balance" aria-hidden />}
        >
          <div className="rw-shell">
            <Nav />
            <Queue scene={scene} hot={hot} onHotspot={onHotspot} />
            <ThreadPane
              scene={scene}
              hot={hot}
              compact={false}
              onHotspot={onHotspot}
            />
            <Sources scene={scene} />
          </div>
        </Window>
      )}
      {scene.cited ? (
        <Connector
          from={rect('citation')}
          to={rect('source')}
          show={scene.cited}
        />
      ) : null}
      {scene.phone ? (
        <aside className="rw-satellite" data-compact={compact || undefined}>
          <p className="rw-phone-name">Customer chat</p>
          <Thread app="chat">
            <Bubble from="them">{CUSTOMER_LINE}</Bubble>
            {scene.phoneReply ? (
              <Bubble from="me">{draftText(scene)}</Bubble>
            ) : null}
            <Receipt show={scene.delivered}>
              {scene.read ? 'Read' : 'Delivered'}
            </Receipt>
          </Thread>
        </aside>
      ) : null}
      <span
        data-target="rest"
        className="rw-rest"
        style={{ left: REST[layout].x, top: REST[layout].y }}
      />
    </>
  );
}

function Nav() {
  return (
    <aside className="rw-nav">
      <p className="rw-nav-brand">ResolveAI</p>
      <p className="rw-nav-item" data-active="">
        Inbox
      </p>
      <Bar w={72} h={8} r={4} tone={2} />
      <Bar w={58} h={8} r={4} tone={2} />
      <Bar w={80} h={8} r={4} tone={1} />
      <Bar w={64} h={8} r={4} tone={2} />
      <Bar w={70} h={8} r={4} tone={1} />
      <Bar w={52} h={8} r={4} tone={2} />
      <Bar w={76} h={8} r={4} tone={1} />
      <Bar w={60} h={8} r={4} tone={2} />
      <Bar w={68} h={8} r={4} tone={1} />
      <Bar w={48} h={8} r={4} tone={2} />
      <Bar w={74} h={8} r={4} tone={1} />
      <Bar w={56} h={8} r={4} tone={2} />
    </aside>
  );
}

function Queue({
  scene,
  hot,
  onHotspot,
}: {
  scene: Scene;
  hot: Hotspot | null;
  onHotspot: (hotspot: Hotspot) => void;
}) {
  return (
    <aside className="rw-queue">
      <p className="rw-queue-title">Open</p>
      <Collapse open={scene.arrived} reveal="drop">
        <button
          type="button"
          className="rw-row-btn"
          data-target="conversation"
          data-cursor="pointer"
          data-hot={hot === 'conversation' || undefined}
          aria-label={CUSTOMER_LINE}
          onClick={() => onHotspot('conversation')}
        >
          <Row
            lead={<Avatar name="Casey" size={28} />}
            title={<Text>Casey Nguyen</Text>}
            subtitle={<Text wrap>{CUSTOMER_LINE}</Text>}
            unread={scene.unread}
            selected={scene.selected}
            pad={8}
          />
        </button>
      </Collapse>
      <Row
        lead={<Avatar size={28} tone="ink" />}
        pad={8}
        title={<Bar w={88} h={8} r={4} tone={3} />}
        subtitle={<Bar w={120} h={7} r={4} tone={2} />}
      />
      <Row
        lead={<Avatar size={28} tone="ink" />}
        pad={8}
        title={<Bar w={70} h={8} r={4} tone={3} />}
        subtitle={<Bar w={108} h={7} r={4} tone={2} />}
      />
      <Row
        lead={<Avatar size={28} tone="ink" />}
        pad={8}
        title={<Bar w={96} h={8} r={4} tone={3} />}
        subtitle={<Bar w={84} h={7} r={4} tone={2} />}
      />
      <Row
        lead={<Avatar size={28} tone="ink" />}
        pad={8}
        title={<Bar w={64} h={8} r={4} tone={3} />}
        subtitle={<Bar w={112} h={7} r={4} tone={2} />}
      />
      <Row
        lead={<Avatar size={28} tone="ink" />}
        pad={8}
        title={<Bar w={78} h={8} r={4} tone={3} />}
        subtitle={<Bar w={100} h={7} r={4} tone={2} />}
      />
      <Row
        lead={<Avatar size={28} tone="ink" />}
        pad={8}
        title={<Bar w={90} h={8} r={4} tone={3} />}
        subtitle={<Bar w={118} h={7} r={4} tone={2} />}
      />
      <Row
        lead={<Avatar size={28} tone="ink" />}
        pad={8}
        title={<Bar w={70} h={8} r={4} tone={3} />}
        subtitle={<Bar w={96} h={7} r={4} tone={2} />}
      />
    </aside>
  );
}

function ThreadPane({
  scene,
  hot,
  compact,
  onHotspot,
}: {
  scene: Scene;
  hot: Hotspot | null;
  compact: boolean;
  onHotspot: (hotspot: Hotspot) => void;
}) {
  const text = draftText(scene);
  return (
    <section className="rw-thread">
      <header className="rw-thread-head">
        <div>
          <p className="rw-thread-name">{scene.thread ? 'Casey Nguyen' : 'Inbox'}</p>
          <p className="rw-thread-sub">
            {scene.thread ? CUSTOMER_LINE : 'Open a conversation to review it.'}
          </p>
        </div>
        <Badge tone={scene.resolved ? 'success' : 'accent'} dot>
          <Roll>{scene.resolved ? 'Resolved' : 'Open'}</Roll>
        </Badge>
      </header>

      <div className="rw-thread-body">
        {scene.thread ? (
          <div className="rw-bubble">{CUSTOMER_LINE}</div>
        ) : compact && scene.arrived ? (
          <button
            type="button"
            className="rw-compact-arrive"
            data-target="conversation"
            data-cursor="pointer"
            data-hot={hot === 'conversation' || undefined}
            onClick={() => onHotspot('conversation')}
          >
            {CUSTOMER_LINE}
          </button>
        ) : compact ? (
          <p className="rw-empty">A customer message will land here.</p>
        ) : (
          <p className="rw-empty">A new conversation will land here.</p>
        )}

        {compact && scene.source ? (
          <article className="rw-source-inline" data-on={scene.cited || undefined} data-target="source">
            <p className="rw-source-title">{SOURCE_TITLE}</p>
            <p className="rw-source-passage">{SOURCE_PASSAGE}</p>
          </article>
        ) : null}

        {scene.generateReady ? (
          <button
            type="button"
            className="rw-generate"
            data-target="generate"
            data-cursor="pointer"
            data-hot={hot === 'generate' || undefined}
            onClick={() => onHotspot('generate')}
          >
            Generate AI Draft
          </button>
        ) : null}

        <Collapse open={scene.thinking}>
          <p className="rw-thinking">Thinking</p>
        </Collapse>

        <Collapse open={scene.draft} reveal="drop">
          <article className="rw-draft">
            <div className="rw-draft-top">
              <p className="rw-draft-title">
                <span>Suggested reply</span>
                {scene.confidence > 0 ? (
                  <span className="rw-confidence">
                    <Count
                      value={scene.confidence}
                      format={(n) => `${Math.round(n)}%`}
                    />
                    <span>confidence</span>
                  </span>
                ) : null}
              </p>
              {scene.chips ? (
                <>
                  <Badge tone="success" dot>
                    Based on your docs
                  </Badge>
                  <span className="rw-model">{MODEL_CHIP}</span>
                </>
              ) : null}
            </div>
            {scene.confidence > 0 ? (
              <Meter value={scene.confidence / 100} className="rw-meter" />
            ) : null}
            <p className="rw-draft-body" data-cited={scene.cited || undefined}>
              {scene.editing ? (
                <>
                  <span className="rw-phrase" data-target="phrase" data-cursor="ibeam">
                    {scene.typed || 'Thanks for reaching out.'}
                  </span>
                  {DRAFT_ORIGINAL.slice('Thanks for reaching out.'.length)}
                </>
              ) : (
                <Stream text={text} count={scene.words} />
              )}
              {scene.citation ? (
                <button
                  type="button"
                  className="rw-cite"
                  data-target="citation"
                  data-cursor="pointer"
                  data-hot={hot === 'citation' || undefined}
                  data-on={scene.cited || undefined}
                  aria-label="Citation 1"
                  onClick={() => onHotspot('citation')}
                >
                  [1]
                </button>
              ) : null}
            </p>
            <div className="rw-actions">
              <button
                type="button"
                className="rw-approve rw-approve-btn"
                data-target="approve"
                data-cursor="pointer"
                data-hot={hot === 'approve' || undefined}
                onClick={() => onHotspot('approve')}
              >
                <Roll>{scene.sending || scene.sent ? 'Sent' : 'Approve and send'}</Roll>
              </button>
              <button
                type="button"
                className="rw-edit"
                data-target="edit"
                data-cursor="pointer"
                data-hot={hot === 'edit' || undefined}
                onClick={() => onHotspot('edit')}
              >
                Edit
              </button>
              <span className="rw-reject">Reject</span>
            </div>
          </article>
        </Collapse>

        <Collapse open={scene.note} reveal="drop">
          <p className="rw-note">{LEARN_NOTE}</p>
        </Collapse>

        <Collapse open={scene.sent} reveal="drop" from="below">
          <div className="rw-sent">
            <p>{draftText({ ...scene, edited: true })}</p>
            <span>{scene.read ? 'Read' : 'Delivered'}</span>
          </div>
        </Collapse>
      </div>

      <div className="rw-foot">
        <span className="rw-foot-quiet">
          {scene.thread
            ? 'Review the draft before anything is sent.'
            : 'Waiting for a conversation.'}
        </span>
      </div>
    </section>
  );
}

function Sources({ scene }: { scene: Scene }) {
  return (
    <aside className="rw-sources">
      <p className="rw-sources-title">Sources</p>
      {scene.source ? (
        <article
          className="rw-source"
          data-target="source"
          data-on={scene.cited || undefined}
        >
          <p className="rw-source-kicker">[1]</p>
          <p className="rw-source-title">{SOURCE_TITLE}</p>
          <p className="rw-source-passage">{SOURCE_PASSAGE}</p>
        </article>
      ) : (
        <>
          <Bar w="80%" h={8} r={4} tone={2} />
          <Bar w="64%" h={8} r={4} tone={1} />
          <Bar w="72%" h={8} r={4} tone={2} />
          <Bar w="58%" h={8} r={4} tone={1} />
          <Bar w="76%" h={8} r={4} tone={2} />
          <Bar w="60%" h={8} r={4} tone={1} />
          <Bar w="70%" h={8} r={4} tone={2} />
          <Bar w="54%" h={8} r={4} tone={1} />
          <Bar w="78%" h={8} r={4} tone={2} />
          <Bar w="62%" h={8} r={4} tone={1} />
          <Bar w="68%" h={8} r={4} tone={2} />
          <Bar w="50%" h={8} r={4} tone={1} />
          <Bar w="74%" h={8} r={4} tone={2} />
        </>
      )}
      {scene.source ? (
        <>
          <Bar w="72%" h={8} r={4} tone={1} />
          <Bar w="58%" h={8} r={4} tone={2} />
          <Bar w="66%" h={8} r={4} tone={1} />
          <Bar w="48%" h={8} r={4} tone={2} />
        </>
      ) : null}
    </aside>
  );
}

export { OPENING };
