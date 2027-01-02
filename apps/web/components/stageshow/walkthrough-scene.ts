import {
  DRAFT_EDITED,
  DRAFT_ORIGINAL,
  DRAFT_WORDS,
  EDITED_WORDS,
} from './walkthrough-copy';
import type { Beat } from './walkthrough-machine';
import type { Hotspot } from './walkthrough-copy';

export type Scene = {
  arrived: boolean;
  unread: boolean;
  selected: boolean;
  thread: boolean;
  generateReady: boolean;
  thinking: boolean;
  source: boolean;
  draft: boolean;
  words: number;
  citation: boolean;
  chips: boolean;
  confidence: number;
  cited: boolean;
  editing: boolean;
  edited: boolean;
  typed: string;
  note: boolean;
  sending: boolean;
  sent: boolean;
  delivered: boolean;
  read: boolean;
  resolved: boolean;
  phone: boolean;
  phoneReply: boolean;
  hotspot: Hotspot | null;
  showCursor: boolean;
};

export const OPENING: Scene = {
  arrived: false,
  unread: false,
  selected: false,
  thread: false,
  generateReady: false,
  thinking: false,
  source: false,
  draft: false,
  words: 0,
  citation: false,
  chips: false,
  confidence: 0,
  cited: false,
  editing: false,
  edited: false,
  typed: '',
  note: false,
  sending: false,
  sent: false,
  delivered: false,
  read: false,
  resolved: false,
  phone: false,
  phoneReply: false,
  hotspot: null,
  showCursor: false,
};

const AFTER_ARRIVE: Scene = {
  ...OPENING,
  arrived: true,
  unread: true,
  hotspot: 'conversation',
};

const AFTER_OPEN: Scene = {
  ...AFTER_ARRIVE,
  selected: true,
  unread: false,
  thread: true,
  generateReady: true,
  hotspot: 'generate',
};

const AFTER_DRAFT: Scene = {
  ...AFTER_OPEN,
  generateReady: false,
  thinking: false,
  source: true,
  draft: true,
  words: DRAFT_WORDS,
  citation: true,
  chips: true,
  confidence: 92,
  hotspot: 'citation',
};

const AFTER_CITE: Scene = {
  ...AFTER_DRAFT,
  cited: true,
  hotspot: 'edit',
};

const AFTER_EDIT: Scene = {
  ...AFTER_CITE,
  cited: false,
  editing: false,
  edited: true,
  words: EDITED_WORDS,
  typed: '',
  note: true,
  hotspot: 'approve',
};

export const POSTER: Scene = {
  ...AFTER_EDIT,
  note: false,
  sending: false,
  sent: true,
  delivered: true,
  read: true,
  resolved: true,
  phone: true,
  phoneReply: true,
  hotspot: null,
  citation: true,
  source: true,
  chips: true,
  confidence: 92,
  draft: true,
  words: EDITED_WORDS,
};

export function sceneForBeat(beat: Beat): Scene {
  switch (beat) {
    case 'arrive-play':
      return OPENING;
    case 'wait-conversation':
      return AFTER_ARRIVE;
    case 'open-play':
      return AFTER_ARRIVE;
    case 'wait-generate':
      return AFTER_OPEN;
    case 'draft-play':
      return AFTER_OPEN;
    case 'wait-citation':
      return AFTER_DRAFT;
    case 'cite-play':
      return AFTER_DRAFT;
    case 'wait-edit':
      return AFTER_CITE;
    case 'edit-play':
      return AFTER_CITE;
    case 'wait-approve':
      return AFTER_EDIT;
    case 'send-play':
      return AFTER_EDIT;
    case 'done':
      return POSTER;
  }
}

export function draftText(scene: Scene): string {
  return scene.edited ? DRAFT_EDITED : DRAFT_ORIGINAL;
}
