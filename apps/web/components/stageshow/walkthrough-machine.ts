import type { ChapterNumber, Hotspot } from './walkthrough-copy';

export type WalkMode = 'interactive' | 'watch';

export type Beat =
  | 'arrive-play'
  | 'wait-conversation'
  | 'open-play'
  | 'wait-generate'
  | 'draft-play'
  | 'wait-citation'
  | 'cite-play'
  | 'wait-edit'
  | 'edit-play'
  | 'wait-approve'
  | 'send-play'
  | 'done';

export type MachineState = {
  beat: Beat;
  mode: WalkMode;
  reduced: boolean;
  run: number;
};

export type MachineEvent =
  | { type: 'playFinished' }
  | { type: 'click'; hotspot: Hotspot }
  | { type: 'idle' }
  | { type: 'setMode'; mode: WalkMode }
  | { type: 'jump'; chapter: ChapterNumber }
  | { type: 'replay' }
  | { type: 'setReduced'; reduced: boolean };

const CHAPTER_START: Record<ChapterNumber, Beat> = {
  1: 'arrive-play',
  2: 'open-play',
  3: 'cite-play',
  4: 'edit-play',
  5: 'send-play',
};

const WAIT_HOTSPOT: Partial<Record<Beat, Hotspot>> = {
  'wait-conversation': 'conversation',
  'wait-generate': 'generate',
  'wait-citation': 'citation',
  'wait-edit': 'edit',
  'wait-approve': 'approve',
};

const AFTER_WAIT: Record<Hotspot, Beat> = {
  conversation: 'open-play',
  generate: 'draft-play',
  citation: 'cite-play',
  edit: 'edit-play',
  approve: 'send-play',
};

const AFTER_PLAY: Partial<Record<Beat, Beat>> = {
  'arrive-play': 'wait-conversation',
  'open-play': 'wait-generate',
  'draft-play': 'wait-citation',
  'cite-play': 'wait-edit',
  'edit-play': 'wait-approve',
  'send-play': 'done',
};

export function chapterOf(beat: Beat): ChapterNumber | 'done' {
  if (beat === 'done' || beat === 'send-play') return beat === 'done' ? 'done' : 5;
  if (beat === 'arrive-play' || beat === 'wait-conversation') return 1;
  if (
    beat === 'open-play' ||
    beat === 'wait-generate' ||
    beat === 'draft-play' ||
    beat === 'wait-citation'
  ) {
    return 2;
  }
  if (beat === 'cite-play' || beat === 'wait-edit') return 3;
  if (beat === 'edit-play' || beat === 'wait-approve') return 4;
  return 5;
}

export function waitingHotspot(beat: Beat): Hotspot | null {
  return WAIT_HOTSPOT[beat] ?? null;
}

export function isPlaying(beat: Beat): boolean {
  return beat.endsWith('-play');
}

export function initialMachine(opts?: {
  mode?: WalkMode;
  reduced?: boolean;
  chapter?: ChapterNumber;
}): MachineState {
  const reduced = opts?.reduced ?? false;
  const chapter = opts?.chapter ?? 1;
  let beat = CHAPTER_START[chapter];
  if (reduced) {
    beat = reducedBeatForChapter(chapter);
  }
  return {
    beat,
    mode: opts?.mode ?? 'interactive',
    reduced,
    run: 0,
  };
}

function reducedBeatForChapter(chapter: ChapterNumber): Beat {
  if (chapter === 1) return 'wait-conversation';
  if (chapter === 2) return 'wait-generate';
  if (chapter === 3) return 'wait-citation';
  if (chapter === 4) return 'wait-edit';
  return 'wait-approve';
}

export function reduce(state: MachineState, event: MachineEvent): MachineState {
  switch (event.type) {
    case 'setMode':
      return { ...state, mode: event.mode };
    case 'setReduced':
      return {
        ...state,
        reduced: event.reduced,
        beat: event.reduced ? reducedBeatForChapter(1) : 'arrive-play',
        run: state.run + 1,
      };
    case 'replay':
      return {
        ...initialMachine({ mode: state.mode, reduced: state.reduced }),
        run: state.run + 1,
      };
    case 'jump':
      return {
        ...state,
        beat: state.reduced
          ? reducedBeatForChapter(event.chapter)
          : CHAPTER_START[event.chapter],
        run: state.run + 1,
      };
    case 'playFinished': {
      if (state.reduced) return state;
      const next = AFTER_PLAY[state.beat];
      return next ? { ...state, beat: next } : state;
    }
    case 'click':
    case 'idle': {
      const hotspot = waitingHotspot(state.beat);
      if (!hotspot) return state;
      if (event.type === 'click' && event.hotspot !== hotspot) return state;
      if (state.reduced) {
        return reducedAdvance(state, hotspot);
      }
      return { ...state, beat: AFTER_WAIT[hotspot] };
    }
    default:
      return state;
  }
}

function reducedAdvance(state: MachineState, hotspot: Hotspot): MachineState {
  if (hotspot === 'conversation') return { ...state, beat: 'wait-generate' };
  if (hotspot === 'generate') return { ...state, beat: 'wait-citation' };
  if (hotspot === 'citation') return { ...state, beat: 'wait-edit' };
  if (hotspot === 'edit') return { ...state, beat: 'wait-approve' };
  return { ...state, beat: 'done' };
}

export function canAcceptClick(state: MachineState, hotspot: Hotspot): boolean {
  return waitingHotspot(state.beat) === hotspot;
}

export function startBeatForChapter(
  chapter: ChapterNumber,
  reduced: boolean,
): Beat {
  return reduced ? reducedBeatForChapter(chapter) : CHAPTER_START[chapter];
}
