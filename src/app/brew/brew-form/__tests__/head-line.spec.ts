import moment from 'moment';

import english from '../../../../assets/i18n/en.json';
import {
  BREWS,
  open,
} from '../../../../stores/brews/__tests__/kitchen-to-brew-in';
import type { BrewEntry } from '../../../../stores/brews/brew-entry';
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
    headLine({ entry, phase: 'before', isLiveOpen: false, ...changes }, WORDS);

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

  it('says that a draft is one', () => {
    const keptAt = moment('2026-12-24T08:41:00').unix();

    expect(line({ keptAt }).text).toBe('Draft from 08:41');
  });

  it('leads in the shot to the live view, as long as that is closed', () => {
    const running = line({ phase: 'running' });

    expect(running.isRecording).toBeTrue();
    expect(running.leadsTo).toEqual({ do: 'live' });
    expect(line({ phase: 'running', isLiveOpen: true })).toEqual({});
  });

  it('is empty after the shot of a new brew', () => {
    expect(line({ phase: 'done' })).toEqual({});
  });

  it('is the time of a stored brew, a key to change it', () => {
    const stored = {
      ...BREWS[0],
      config: {
        uuid: 'stored',
        unix_timestamp: moment('2026-12-24T07:42:00').unix(),
      },
    } as unknown as BrewEntry['stored'];
    const ofStored = line({ entry: { ...entry, stored }, phase: 'done' });

    expect(ofStored).toEqual({
      text: 'today, 07:42',
      leadsTo: { do: 'open', sheet: 'timeOfDay' },
    });
    const at = moment('2026-12-23T15:20:00').unix();
    expect(line({ entry: { ...entry, stored, at }, phase: 'done' }).text).toBe(
      'yesterday, 15:20',
    );
  });
});
