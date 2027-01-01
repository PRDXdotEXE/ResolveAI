'use client';

// Landing preview. Built with the Stageshow kit (MIT, Benji Taylor).
// Gold example: stageshow/examples/bento. Five tiles, hero and strip.
//
//   Tile       Span   Kind        The one thing                         Moves
//   Inbox      2 × 1  Hero UI     a customer question gets a draft      the draft drops in, Waiting turns Draft ready
//   Person     1 × 1  Stat        "1 person", on the one dark tile      counts up from 0
//   Docs       1 × 1  Object      a knowledge-base page                 rises out of the crop
//   Review     1 × 1  Component   one request, Approve                  the button presses and turns Approved
//   Sources    1 × 1  Diagram     question, docs, draft                 the lines draw in
//
// One window in the whole grid (the hero's). Every neighbor is a different
// kind. Each picture is its own Stage at 1:1, pinned to its tile's bottom
// and cropped by the tile; the copy is page text beside it. Each tile plays
// one beat, once, as it scrolls in, 110ms after the tile before it.

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  Avatar,
  Badge,
  Bar,
  Connector,
  Count,
  Icon,
  Stage,
  States,
  Text,
  Window,
  useReducedMotion,
} from './kit';
import type { Act, Layout, Rect } from './kit';
import './resolve-bento.css';

const STEP = 110;
const LEAD = 450;

type Beat = { on: boolean };
const before: Beat = { on: false };
const after: Beat = { on: true };
const beat = (i: number) => async (a: Act<Beat>) => {
  await a.wait(LEAD + i * STEP);
  await a.set({ on: true });
};

function Tile({
  area,
  title,
  children,
  picture,
  dark,
}: {
  area: string;
  title: ReactNode;
  children?: ReactNode;
  picture?: ReactNode;
  dark?: boolean;
}) {
  return (
    <section
      className={`rb-tile rb-tile--${area}`}
      data-dark={dark || undefined}
      data-crop
    >
      {title ? (
        <p className="rb-copy">
          {title} {children}
        </p>
      ) : (
        children
      )}
      {picture}
    </section>
  );
}

/* ---------------- Inbox (hero) ---------------- */

const THREADS = [
  { name: 78, preview: 96 },
  { real: true },
  { name: 64, preview: 88 },
  { name: 90, preview: 72 },
  { name: 58, preview: 80 },
];

function InboxPane({ on, layout }: { on: boolean; layout: Layout }) {
  const wide = layout === 'wide';
  const list = (
    <div className="rb-threads">
      {THREADS.map((row, i) =>
        row.real ? (
          <div key={i} className="rb-thread" data-real>
            <Avatar name="Sarah Wilson" size={28} tone="accent" />
            <span className="rb-thread-copy">
              <Text className="rb-thread-name">Sarah Wilson</Text>
              <Text className="rb-thread-preview">Refund question</Text>
            </span>
            <span className="rb-slot" data-on={on || undefined}>
              <span className="rb-draft" aria-hidden>
                <Bar w={18} h={3} r={1.5} tone={4} />
                <Bar w={28} h={2} r={1} tone={3} />
                <Bar w={22} h={2} r={1} tone={3} />
              </span>
              <States
                value={on ? 'ready' : 'waiting'}
                align={wide ? 'start' : 'end'}
                className="rb-status"
                states={{
                  waiting: (
                    <Badge tone="warning" className="rb-pill">
                      Waiting
                    </Badge>
                  ),
                  ready: (
                    <Badge
                      tone="success"
                      className="rb-pill"
                      icon={<Icon name="check" size={12} />}
                    >
                      Draft ready
                    </Badge>
                  ),
                }}
              />
            </span>
          </div>
        ) : (
          <div key={i} className="rb-thread">
            <Bar w={28} h={28} r={14} tone={2} />
            <span className="rb-thread-copy">
              <Bar w={row.name!} h={6} tone={3} />
              <Bar w={row.preview!} h={5} tone={2} />
            </span>
            <Bar w={62} h={22} r={11} tone={1} />
          </div>
        ),
      )}
    </div>
  );

  if (!wide) {
    return (
      <Window
        title="Inbox"
        className="rb-window rb-window--compact"
        body={{ 'data-crop': '' }}
      >
        {list}
      </Window>
    );
  }

  return (
    <Window
      className="rb-window"
      body={{ 'data-crop': '' }}
      title="Inbox"
      sidebarWidth={148}
      sidebar={
        <nav className="rb-side">
          {[58, 74, 46, 62].map((w, i) => (
            <span key={i} className="rb-nav" data-active={i === 0 || undefined}>
              <Bar w={12} h={12} r={3} tone={i === 0 ? 4 : 2} />
              <Bar w={w} h={6} tone={i === 0 ? 4 : 2} />
            </span>
          ))}
        </nav>
      }
    >
      {list}
    </Window>
  );
}

function usePictureWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(340);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const measure = () =>
      setWidth(Math.max(1, node.getBoundingClientRect().width));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

function Inbox() {
  const [picture, width] = usePictureWidth();
  return (
    <Tile
      area="hero"
      title={<b>Review before send.</b>}
      picture={
        <div ref={picture} className="rb-picture rb-picture--hero">
          <Stage<Beat>
            width={width}
            height={width < 600 ? 300 : 286}
            initial={before}
            poster={after}
            play="once"
            script={beat(0)}
            className="rb-stage"
            tokens={{
              '--ss-accent': '#1d4e89',
              '--ss-accent-2': '#163a66',
              '--ss-accent-soft': '#e8eef5',
              '--ss-accent-text': '#163a66',
              '--ss-success': '#1f7a4d',
              '--ss-success-soft': '#eef7f1',
              '--ss-success-text': '#1f7a4d',
            }}
          >
            {(s) => (
              <InboxPane
                on={s.on}
                layout={width < 600 ? 'compact' : 'wide'}
              />
            )}
          </Stage>
        </div>
      }
    >
      A customer asks. ResolveAI drafts. A person approves, edits, or rejects.
    </Tile>
  );
}

/* ---------------- Person (stat) ---------------- */

function useInView<T extends Element>(delay: number) {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let t = 0;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e?.isIntersecting) return;
        io.disconnect();
        t = window.setTimeout(() => setSeen(true), delay);
      },
      { threshold: 0.4 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      clearTimeout(t);
    };
  }, [delay]);
  return [ref, seen] as const;
}

function Person() {
  const reduced = useReducedMotion();
  const [ref, seen] = useInView<HTMLDivElement>(LEAD + STEP);
  return (
    <Tile area="stat" dark title={null}>
      <div ref={ref} className="rb-stat">
        <span className="rb-stat-lead">Every reply needs</span>
        <span className="rb-stat-number">
          <Count value={seen || reduced ? 1 : 0} duration={900} />
          <span className="rb-stat-unit"> person</span>
        </span>
        <span className="rb-stat-label">
          to send it. The model only drafts.
        </span>
      </div>
    </Tile>
  );
}

/* ---------------- Docs (object) ---------------- */

function Docs() {
  return (
    <Tile
      area="docs"
      title={<b>Your documents.</b>}
      picture={
        <div className="rb-picture rb-picture--small">
          <Stage<Beat>
            width={360}
            height={206}
            initial={before}
            poster={after}
            play="once"
            script={beat(2)}
            className="rb-stage"
          >
            {(s) => (
              <div className="rb-page" data-on={s.on || undefined}>
                <Text className="rb-page-kicker">Knowledge base</Text>
                <Text className="rb-page-title">Shipping Policy</Text>
                <Text className="rb-page-body">
                  Ships in two business days.
                </Text>
                <span className="rb-page-lines" aria-hidden>
                  <Bar w={168} h={5} tone={2} />
                  <Bar w={142} h={5} tone={2} />
                  <Bar w={156} h={5} tone={2} />
                </span>
              </div>
            )}
          </Stage>
        </div>
      }
    >
      Drafts can cite only what your team uploaded.
    </Tile>
  );
}

/* ---------------- Review (component) ---------------- */

function Review() {
  const [picture, width] = usePictureWidth();
  return (
    <Tile
      area="review"
      title={<b>A person decides.</b>}
      picture={
        <div ref={picture} className="rb-picture rb-picture--aligned">
          <Stage<Beat>
            width={width}
            height={206}
            initial={before}
            poster={after}
            play="once"
            script={beat(3)}
            className="rb-stage"
            tokens={{
              '--ss-accent': '#1d4e89',
              '--ss-success': '#1f7a4d',
            }}
          >
            {(s) => (
              <div className="rb-request">
                <div className="rb-request-who">
                  <Avatar name="Priya Shah" size={36} tone="accent" />
                  <span className="rb-request-text">
                    <Text className="rb-request-name">Priya Shah</Text>
                    <Text className="rb-request-what">Billing update</Text>
                  </span>
                </div>
                <div className="rb-request-actions">
                  <span className="rb-btn">Edit</span>
                  <span
                    className="rb-btn rb-btn--primary"
                    data-on={s.on || undefined}
                  >
                    <States
                      value={s.on ? 'done' : 'ask'}
                      states={{
                        ask: 'Approve',
                        done: (
                          <>
                            <Icon name="check" size={14} /> Approved
                          </>
                        ),
                      }}
                    />
                  </span>
                </div>
              </div>
            )}
          </Stage>
        </div>
      }
    >
      The draft waits until someone approves, edits, or rejects it.
    </Tile>
  );
}

/* ---------------- Sources (diagram) ---------------- */

const NODES = [
  { id: 'question', label: 'Question' },
  { id: 'docs', label: 'Docs' },
  { id: 'draft', label: 'Draft' },
];

function Sources() {
  const [picture, width] = usePictureWidth();
  return (
    <Tile
      area="sources"
      title={<b>Sources stay attached.</b>}
      picture={
        <div ref={picture} className="rb-picture rb-picture--aligned">
          <Stage<Beat>
            width={width}
            height={206}
            initial={before}
            poster={after}
            play="once"
            script={beat(4)}
            className="rb-stage"
            tokens={{ '--ss-accent': '#1d4e89' }}
          >
            {(s, rect) => {
              const right = (r: Rect) => ({
                x: r.x + r.width,
                y: r.y + r.height / 2,
              });
              const left = (r: Rect) => ({ x: r.x, y: r.y + r.height / 2 });
              const to = rect('draft');
              return (
                <>
                  <div className="rb-nodes">
                    {NODES.filter((n) => n.id !== 'draft').map((n) => (
                      <span
                        key={n.id}
                        className="rb-node"
                        data-target={n.id}
                      >
                        <Text>{n.label}</Text>
                      </span>
                    ))}
                  </div>
                  <span
                    className="rb-node rb-node--end"
                    data-target="draft"
                    data-on={s.on || undefined}
                  >
                    <Text>Draft</Text>
                  </span>
                  {to &&
                    NODES.filter((n) => n.id !== 'draft').map((n, i) => {
                      const from = rect(n.id);
                      return from ? (
                        <Connector
                          key={n.id}
                          from={right(from)}
                          to={left(to)}
                          route="step"
                          show={s.on}
                          className={`rb-line rb-line--${i}`}
                        />
                      ) : null;
                    })}
                </>
              );
            }}
          </Stage>
        </div>
      }
    >
      Each draft points at the passage it used.
    </Tile>
  );
}

export function ResolveBento() {
  return (
    <div className="resolve-bento" aria-label="Product preview">
      <div className="rb-grid">
        <Inbox />
        <Person />
        <Docs />
        <Review />
        <Sources />
      </div>
    </div>
  );
}
