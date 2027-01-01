import { describe, expect, it } from 'vitest';
import {
  canAcceptClick,
  chapterOf,
  initialMachine,
  reduce,
  waitingHotspot,
} from './walkthrough-machine';

describe('walkthrough machine', () => {
  it('starts on chapter 1 playing the arrival', () => {
    const state = initialMachine();
    expect(state.beat).toBe('arrive-play');
    expect(chapterOf(state.beat)).toBe(1);
    expect(state.mode).toBe('interactive');
  });

  it('pauses for a click after the arrival plays', () => {
    const waiting = reduce(initialMachine(), { type: 'playFinished' });
    expect(waiting.beat).toBe('wait-conversation');
    expect(waitingHotspot(waiting.beat)).toBe('conversation');
  });

  it('advances when the visitor clicks the waiting control', () => {
    let state = reduce(initialMachine(), { type: 'playFinished' });
    state = reduce(state, { type: 'click', hotspot: 'conversation' });
    expect(state.beat).toBe('open-play');
    expect(chapterOf(state.beat)).toBe(2);
  });

  it('ignores a click on the wrong control and a click during play', () => {
    const playing = initialMachine();
    expect(reduce(playing, { type: 'click', hotspot: 'conversation' })).toEqual(
      playing,
    );
    const waiting = reduce(playing, { type: 'playFinished' });
    expect(reduce(waiting, { type: 'click', hotspot: 'generate' })).toEqual(
      waiting,
    );
    expect(canAcceptClick(waiting, 'conversation')).toBe(true);
    expect(canAcceptClick(playing, 'conversation')).toBe(false);
  });

  it('auto-advances on idle from a your-turn pause', () => {
    let state = reduce(initialMachine(), { type: 'playFinished' });
    state = reduce(state, { type: 'idle' });
    expect(state.beat).toBe('open-play');
  });

  it('chains the full interactive path through five chapters', () => {
    let state = initialMachine();
    const path: Array<Parameters<typeof reduce>[1]> = [
      { type: 'playFinished' },
      { type: 'click', hotspot: 'conversation' },
      { type: 'playFinished' },
      { type: 'click', hotspot: 'generate' },
      { type: 'playFinished' },
      { type: 'click', hotspot: 'citation' },
      { type: 'playFinished' },
      { type: 'click', hotspot: 'edit' },
      { type: 'playFinished' },
      { type: 'click', hotspot: 'approve' },
      { type: 'playFinished' },
    ];
    for (const event of path) state = reduce(state, event);
    expect(state.beat).toBe('done');
    expect(chapterOf(state.beat)).toBe('done');
  });

  it('lets watch mode use the same click path the cursor will fire', () => {
    let state = initialMachine({ mode: 'watch' });
    state = reduce(state, { type: 'playFinished' });
    expect(state.mode).toBe('watch');
    state = reduce(state, { type: 'click', hotspot: 'conversation' });
    expect(state.beat).toBe('open-play');
  });

  it('resets to the opening beat on replay', () => {
    let state = initialMachine();
    state = reduce(state, { type: 'playFinished' });
    state = reduce(state, { type: 'replay' });
    expect(state.beat).toBe('arrive-play');
    expect(state.run).toBe(1);
  });

  it('jumps to a chapter start', () => {
    const state = reduce(initialMachine(), { type: 'jump', chapter: 4 });
    expect(state.beat).toBe('edit-play');
    expect(chapterOf(state.beat)).toBe(4);
  });

  it('shows settled frames and still accepts clicks under reduced motion', () => {
    let state = initialMachine({ reduced: true });
    expect(state.beat).toBe('wait-conversation');
    expect(waitingHotspot(state.beat)).toBe('conversation');
    state = reduce(state, { type: 'click', hotspot: 'conversation' });
    expect(state.beat).toBe('wait-generate');
    state = reduce(state, { type: 'click', hotspot: 'generate' });
    expect(state.beat).toBe('wait-citation');
    state = reduce(state, { type: 'click', hotspot: 'citation' });
    state = reduce(state, { type: 'click', hotspot: 'edit' });
    state = reduce(state, { type: 'click', hotspot: 'approve' });
    expect(state.beat).toBe('done');
  });
});
