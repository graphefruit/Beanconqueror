import moment from 'moment';

import { IMill } from '../../../interfaces/mill/iMill';
import { DeepReadonly } from '../../core/read-only';
import {
  countKey,
  lastUsedText,
  millCardFacts,
  millIllustration,
  millLead,
  millPickSubline,
  millSubline,
  scaleKindKey,
} from '../mill-card-rules';

type Mill = DeepReadonly<IMill>;

function mill(values: Partial<IMill> = {}): Mill {
  const entry: Partial<IMill> = {
    name: 'C40',
    note: '',
    finished: false,
    attachments: [],
    has_adjustable_speed: false,
    has_timer: false,
    config: { uuid: 'm1', unix_timestamp: 100 },
    ...values,
  };
  return entry as Mill;
}

function brew(values: Record<string, unknown>): Record<string, unknown> {
  return { mill: 'm1', config: { unix_timestamp: 500 }, ...values };
}

describe('millCardFacts', () => {
  it('reads the last grind size in the scale of the grinder', () => {
    const facts = millCardFacts(
      mill({ grind_scale: { kind: 'number', min: 0, max: 50, step: 0.5 } }),
      { brews: 3, lastBrew: brew({ grind_size: '12,5' }) },
      () => [],
      'de',
    );
    expect(facts).toEqual({
      kind: undefined,
      scaleKey: 'MILL_SCALE_KIND_NUMBER',
      installed: undefined,
      brews: 3,
      lastAt: 500,
      lastGrind: '12,5',
      lastGrindHeard: {
        key: 'MILL_GRIND_SAY_NUMBER',
        params: { value: '12,5' },
      },
    });
  });

  it('keeps an old text that does not fit the scale as it is', () => {
    const facts = millCardFacts(
      mill({ grind_scale: { kind: 'clicks', min: 0, max: 40 } }),
      { brews: 1, lastBrew: brew({ grind_size: ' 24 fein ' }) },
      () => [],
      'en',
    );
    expect(facts.lastGrind).toBe('24 fein');
    expect(facts.lastGrindHeard).toBeUndefined();
  });

  it('has no last use and no grind size without brews', () => {
    const facts = millCardFacts(mill(), undefined, () => [], 'en');
    expect(facts.brews).toBe(0);
    expect(facts.lastAt).toBeUndefined();
    expect(facts.lastGrind).toBeUndefined();
    expect(facts.scaleKey).toBe('MILL_SCALE_KIND_TEXT');
  });

  it('names the kind of the model the grinder was set up from', () => {
    expect(
      millCardFacts(
        mill({ model: 'comandante-c40' }),
        undefined,
        () => [],
        'en',
      ).kind,
    ).toBe('hand');
    expect(
      millCardFacts(mill({ model: 'unknown' }), undefined, () => [], 'en').kind,
    ).toBeUndefined();
  });

  it('reads the brews only for a grinder with two active burrs, and names the installed ones', () => {
    const base = {
      config: { uuid: 'm1', unix_timestamp: 100 },
      name: 'Original',
      archived: false,
    };
    // Burrs of a test build still carry a scale of their own; the grinder's counts.
    const ssp = {
      config: { uuid: 'b2', unix_timestamp: 200 },
      name: 'SSP MP',
      archived: false,
      grind_scale: { kind: 'clicks' as const, min: 0, max: 80, rc: true },
    };
    const number = { kind: 'number' as const, min: 0, max: 90 };
    const brews = jasmine
      .createSpy('brews')
      .and.returnValue([brew({ mill_burr: 'b2', grind_size: '30' })]);
    const facts = millCardFacts(
      mill({ grind_scale: number, burrs: [base, ssp] }),
      { brews: 1, lastBrew: brew({ mill_burr: 'b2', grind_size: '30' }) },
      brews,
      'en',
    );
    expect(facts.installed).toBe('SSP MP');
    expect(facts.scaleKey).toBe('MILL_SCALE_KIND_NUMBER');
    expect(facts.lastGrind).toBe('30');

    brews.calls.reset();
    const one = millCardFacts(
      mill({ grind_scale: number, burrs: [base, { ...ssp, archived: true }] }),
      { brews: 1, lastBrew: brew({ grind_size: '30' }) },
      brews,
      'en',
    );
    expect(brews).not.toHaveBeenCalled();
    expect(one.installed).toBeUndefined();
    expect(one.scaleKey).toBe('MILL_SCALE_KIND_NUMBER');
  });
});

describe('scaleKindKey', () => {
  it('names each kind of scale', () => {
    expect(scaleKindKey({ kind: 'clicks' })).toBe('MILL_SCALE_KIND_CLICKS');
    expect(scaleKindKey({ kind: 'turns' })).toBe('MILL_SCALE_KIND_TURNS');
    expect(scaleKindKey({ kind: 'micron' })).toBe('MILL_SCALE_KIND_MICRON');
  });
});

describe('lastUsedText', () => {
  const now = moment('2026-03-01T09:00:00');
  const t = (key: string) => key;
  const at = (text: string) => moment(text).unix();

  it('says today and yesterday, else the date, nothing without a brew', () => {
    expect(lastUsedText(at('2026-03-01T00:10:00'), 'DD.MM.YYYY', t, now)).toBe(
      'TODAY',
    );
    expect(lastUsedText(at('2026-02-28T23:50:00'), 'DD.MM.YYYY', t, now)).toBe(
      'YESTERDAY',
    );
    expect(lastUsedText(at('2026-02-27T12:00:00'), 'DD.MM.YYYY', t, now)).toBe(
      '27.02.2026',
    );
    expect(lastUsedText(undefined, 'DD.MM.YYYY', t, now)).toBeUndefined();
    expect(lastUsedText(-1, 'DD.MM.YYYY', t, now)).toBeUndefined();
  });
});

describe('countKey', () => {
  it('picks the plural form of the language with the count', () => {
    expect(countKey('X', 1, 'en')).toEqual({
      key: 'X_ONE',
      params: { count: 1 },
    });
    expect(countKey('X', 0, 'en')).toEqual({
      key: 'X_OTHER',
      params: { count: 0 },
    });
    expect(countKey('X', 3, 'pl')).toEqual({
      key: 'X_FEW',
      params: { count: 3 },
    });
  });
});

describe('millLead and millSubline', () => {
  const t = (key: string, params?: Record<string, unknown>) =>
    params ? `${key}(${params.name as string})` : key;
  const count = (brews: number) => `${brews} brews`;

  it('says what the grinder is, its brews and when it was used last (V5 T10)', () => {
    expect(
      millSubline(
        { kind: 'hand', installed: undefined, brews: 1312 },
        'Gestern',
        '',
        t,
        count,
      ),
    ).toEqual(['MILL_KIND_HAND', '1312 brews', 'Gestern']);
    expect(millLead({ kind: 'electric', installed: undefined }, '', t)).toBe(
      'MILL_KIND_ELECTRIC',
    );
  });

  it('puts the installed burrs, or where a merged one went, in place of the kind', () => {
    expect(
      millSubline(
        { kind: 'hand', installed: 'SSP MP', brews: 0 },
        'Heute',
        '',
        t,
        count,
      ),
    ).toEqual(['MILL_CARD_INSTALLED(SSP MP)', 'Heute']);
    expect(
      millSubline(
        { kind: 'hand', installed: 'SSP MP', brews: 0 },
        undefined,
        'Niche',
        t,
        count,
      ),
    ).toEqual(['MILL_CARD_MERGED(Niche)']);
  });

  it('guesses no kind and leaves out what is not known, also no brews', () => {
    expect(
      millSubline(
        { kind: undefined, installed: undefined, brews: 0 },
        '1.12.',
        '',
        t,
        count,
      ),
    ).toEqual(['1.12.']);
    expect(
      millSubline(
        { kind: undefined, installed: undefined, brews: 0 },
        undefined,
        '',
        t,
        count,
      ),
    ).toEqual([]);
    expect(
      millLead({ kind: undefined, installed: undefined }, '', t),
    ).toBeUndefined();
  });
});

describe('millIllustration', () => {
  it('draws the kind of the grinder, and a neutral grinder without one', () => {
    expect(millIllustration('hand')).toBe('beanconqueror-mill-hand');
    expect(millIllustration('electric')).toBe('beanconqueror-mill-electric');
    expect(millIllustration(undefined)).toBe('beanconqueror-mill');
  });
});

describe('millPickSubline', () => {
  const t = (key: string) => key;
  const count = (brews: number) => `${brews} brews`;

  it('says kind, kind of scale and brews in one line (V4 K10 frame 16)', () => {
    expect(
      millPickSubline(
        mill({
          model: 'comandante-c40',
          grind_scale: { kind: 'clicks', min: 0, max: 40 },
        }),
        84,
        t,
        count,
      ),
    ).toBe('MILL_KIND_HAND · MILL_SCALE_KIND_CLICKS · 84 brews');
  });

  it('guesses no kind and leaves out brews before the first one', () => {
    expect(millPickSubline(mill(), 0, t, count)).toBe('MILL_SCALE_KIND_TEXT');
  });
});
