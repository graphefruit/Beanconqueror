import moment from 'moment';

import { IMill } from '../../../interfaces/mill/iMill';
import { DeepReadonly } from '../../core/read-only';
import {
  isLongGrind,
  lastUsedText,
  millCardFacts,
  millFormFacts,
  millFormLine,
  millIllustration,
  millLead,
  millPickSubline,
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
      lastSpeed: undefined,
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

  it('takes the last grind size entered, also where a later brew has none', () => {
    const scale = { kind: 'number' as const, min: 0, max: 50, step: 0.5 };
    const older = brew({
      config: { unix_timestamp: 400 },
      grind_size: '14.5',
      mill_speed: 900,
    });
    for (const grind_size of ['', '0', ' ', null, undefined]) {
      const lastBrew = brew({ grind_size });
      const facts = millCardFacts(
        mill({ grind_scale: scale }),
        { brews: 2, lastBrew },
        () => [older, lastBrew],
        'en',
      );
      expect(facts.lastGrind).withContext(String(grind_size)).toBe('14.5');
      expect(facts.lastSpeed).toBe(900);
      // The last use is still that of the last brew.
      expect(facts.lastAt).toBe(500);
    }
    const none = brew({ grind_size: '' });
    expect(
      millCardFacts(
        mill({ grind_scale: scale }),
        { brews: 1, lastBrew: none },
        () => [none],
        'en',
      ).lastGrind,
    ).toBeUndefined();
  });

  it('compares old times in milliseconds with those in seconds', () => {
    // The usage takes the largest stored number for the latest.
    const old = brew({
      config: { unix_timestamp: 1_500_000_000_000 },
      grind_size: '20',
    });
    const latest = brew({
      config: { unix_timestamp: 1_700_000_000 },
      grind_size: '14.5',
    });
    expect(
      millCardFacts(
        mill({ grind_scale: { kind: 'number', min: 0, max: 50 } }),
        { brews: 2, lastBrew: old },
        () => [old, latest],
        'en',
      ).lastGrind,
    ).toBe('14.5');
  });

  it('reads no other brews where the last one has a grind size', () => {
    const brews = jasmine.createSpy('brews').and.returnValue([]);
    millCardFacts(
      mill(),
      { brews: 3, lastBrew: brew({ grind_size: '12' }) },
      brews,
      'en',
    );
    expect(brews).not.toHaveBeenCalled();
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

  it('names the installed burrs of a grinder with two active ones without reading its brews', () => {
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
      installed_at: 300,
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

describe('millLead', () => {
  const t = (key: string, params?: Record<string, unknown>) =>
    params ? `${key}(${params.name as string})` : key;

  it('says what the grinder is', () => {
    expect(millLead({ kind: 'hand', installed: undefined }, '', t)).toBe(
      'MILL_KIND_HAND',
    );
    expect(millLead({ kind: 'electric', installed: undefined }, '', t)).toBe(
      'MILL_KIND_ELECTRIC',
    );
  });

  it('puts the installed burrs, or where a merged one went, in place of the kind', () => {
    const facts = { kind: 'hand', installed: 'SSP MP' } as const;
    expect(millLead(facts, '', t)).toBe('MILL_CARD_INSTALLED(SSP MP)');
    expect(millLead(facts, 'Niche', t)).toBe('MILL_CARD_MERGED(Niche)');
  });

  it('guesses no kind', () => {
    expect(
      millLead({ kind: undefined, installed: undefined }, '', t),
    ).toBeUndefined();
  });
});

describe('isLongGrind', () => {
  it('counts more than nine signs as many words', () => {
    expect(isLongGrind('2.4.7')).toBeFalse();
    expect(isLongGrind('123456789')).toBeFalse();
    expect(isLongGrind('kurz vor 4')).toBeTrue();
  });
});

describe('millIllustration', () => {
  it('draws the kind of the grinder, and a neutral grinder without one', () => {
    expect(millIllustration('hand')).toBe('beanconqueror-mill-hand');
    expect(millIllustration('electric')).toBe('beanconqueror-mill-electric');
    expect(millIllustration(undefined)).toBe('beanconqueror-mill');
  });
});

describe('millFormLine', () => {
  const t = (key: string) => key;
  const line = (name: string, model?: string) =>
    millFormLine({ name, model }, t);

  it('names the model, unless the name does, and what it is', () => {
    expect(line('Espressobar', 'df64v')).toEqual([
      'Turin DF64V',
      'MILL_KIND_ELECTRIC',
    ]);
    expect(line(' Turin DF64V ', 'df64v')).toEqual(['MILL_KIND_ELECTRIC']);
    expect(line('', 'df64v')).toEqual(['MILL_KIND_ELECTRIC']);
  });

  it('says that no model is known, which the head says itself of one without a name', () => {
    expect(line('Old one')).toEqual(['MILL_MODEL_OTHER_GRINDER']);
    expect(line('Old one', 'gone')).toEqual(['MILL_MODEL_OTHER_GRINDER']);
    expect(line(' ')).toEqual([]);
  });
});

describe('millFormFacts', () => {
  it('has all that the line can say, whatever the name is', () => {
    const t = (key: string) => key;
    expect(millFormFacts('df64v', t)).toEqual([
      'Turin DF64V',
      'MILL_KIND_ELECTRIC',
    ]);
    expect(millFormFacts(undefined, t)).toEqual(['MILL_MODEL_OTHER_GRINDER']);
  });
});

describe('millPickSubline', () => {
  const t = (key: string) => key;
  const count = (brews: number) => `${brews} brews`;

  it('says kind, kind of scale and brews in one line', () => {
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
