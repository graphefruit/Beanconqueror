import moment from 'moment';

import english from '../../../../assets/i18n/en.json';
import type { BrewState } from '../../../../brew-session/brew-session';
import {
  BREWS,
  open,
} from '../../../../stores/brews/__tests__/kitchen-to-brew-in';
import type { BrewEntry } from '../../../../stores/brews/brew-entry';
import { shotOf } from '../../../../test-utils/stand-in-session';
import { fileTranslator } from '../../../../test-utils/translator';
import { headLine, type HeadLineFacts } from '../head-line';

const WORDS = {
  t: fileTranslator(english),
  language: 'en',
  formats: { date: 'MMM D', withYear: 'MMM D, YYYY' },
  now: moment('2026-12-24T09:00:00'),
};

describe('the line below the title of a brew', () => {
  const { entry } = open({ by: 'method', method: 'espresso' });
  const line = (changes: Partial<HeadLineFacts> = {}) =>
    headLine(
      {
        entry,
        state: { phase: 'before' },
        fields: ['set_custom_brew_time'],
        isLiveOpen: false,
        hasEarlier: true,
        ...changes,
      },
      WORDS,
    );
  const running: BrewState = {
    phase: 'running',
    startedBy: 'button',
    weightIgnored: false,
  };
  const at = (time: string) => moment(time).unix();

  it('says before the shot where the values come from, and leads to the other brews', () => {
    const { text, leadsTo } = line();

    expect(text).toMatch(/^Filled in like /);
    expect(leadsTo).toEqual({ do: 'open', sheet: 'sources' });
  });

  it('is not there for a brew that nothing was filled into', () => {
    const empty: BrewEntry = {
      ...entry,
      leftOut: [],
      draft: { ...entry.draft, origins: {} },
    };

    expect(line({ entry: empty })).toEqual({});
  });

  it('leads nowhere where there is no other brew to choose and nothing to clear', () => {
    const old: BrewEntry = {
      ...entry,
      leftOut: [{ field: 'bean_type', name: 'old' }] as never,
      draft: { ...entry.draft, origins: {} },
    };

    expect(line({ entry: old, hasEarlier: false }).leadsTo).toBeUndefined();
    expect(line({ entry: old }).leadsTo).toBeDefined();
  });

  it('says that a draft is one', () => {
    const keptAt = moment('2026-12-24T08:41:00').unix();

    expect(line({ keptAt }).text).toBe('Draft from 08:41');
  });

  it('says what the brew waits for as it is saved, before the shot and after it', () => {
    const states: BrewState[] = [
      { phase: 'before' },
      { phase: 'done', shot: shotOf() },
    ];
    for (const state of states) {
      expect(line({ state, waitsFor: 'log' })).toEqual({
        text: 'Reading the machine logs\u00a0…',
        short: 'Reading logs\u00a0…',
      });
      expect(line({ state, waitsFor: 'storage' })).toEqual({
        text: 'Saving\u00a0…',
      });
    }
  });

  it('leads in the shot to the live view, as long as that is closed', () => {
    expect(line({ state: running })).toEqual({
      text: 'Recording · Live',
      short: 'Recording · Live',
      leadsTo: { do: 'live' },
      isRecording: true,
    });
    expect(line({ state: running, isLiveOpen: true })).toEqual({});
  });

  it('leads there also while the brew is about to begin, and says what it waits for', () => {
    const LINES: readonly [BrewState, string, string][] = [
      [{ phase: 'starting' }, 'Starting · Live', 'Starting · Live'],
      [
        { phase: 'waiting', for: 'scale' },
        'Waiting for the scale · Live',
        'Waiting · Live',
      ],
      [
        { phase: 'waiting', for: 'machine' },
        'Waiting for the machine · Live',
        'Waiting · Live',
      ],
    ];
    for (const [state, text, short] of LINES) {
      expect(line({ state })).toEqual({ text, short, leadsTo: { do: 'live' } });
      expect(line({ state, isLiveOpen: true })).toEqual({});
    }
  });

  it('says after the shot when that began, or the time that somebody has set, and leads nowhere', () => {
    const beganAt = at('2026-12-24T08:52:00') * 1000;
    const state: BrewState = { phase: 'done', shot: shotOf({ beganAt }) };

    expect(line({ state })).toEqual({ text: 'today, 08:52' });
    expect(
      line({ state, entry: { ...entry, at: at('2026-12-23T15:20:00') } }).text,
    ).toBe('yesterday, 15:20');
    // The time of saving, which nobody knows yet.
    expect(line({ state: { phase: 'done', shot: shotOf() } })).toEqual({});
  });

  describe('that is stored', () => {
    const stored = {
      ...BREWS[0],
      config: { uuid: 'stored', unix_timestamp: at('2026-12-24T07:42:00') },
    } as unknown as BrewEntry['stored'];
    const ofStored = (state: BrewState, changes: Partial<BrewEntry> = {}) =>
      line({ entry: { ...entry, stored, ...changes }, state });

    it('is the time that it was made at, a key to change it', () => {
      const done: BrewState = { phase: 'done', shot: shotOf() };

      expect(ofStored(done)).toEqual({
        text: 'today, 07:42',
        leadsTo: { do: 'open', sheet: 'timeOfDay' },
      });
      expect(ofStored(done, { at: at('2026-12-23T15:20:00') }).text).toBe(
        'yesterday, 15:20',
      );
      // It is recorded anew, but it is still the same brew.
      expect(ofStored({ phase: 'before' }).text).toBe('today, 07:42');
    });

    it('leads to the live view as well while it is recorded anew', () => {
      expect(ofStored(running).leadsTo).toEqual({ do: 'live' });
    });
  });
});
