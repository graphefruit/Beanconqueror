import { countedReads } from '../../../test-utils/counted-reads';
import { BurrMill } from '../../mills/burr-rules';
import { beanAsGroup, prefillIndex } from '../brew-prefill-index';
import {
  burrInMill,
  grindChain,
  GrindChoice,
  newestWith,
} from '../prefill-rules';

let counter = 0;
function brew(fields: {
  at: number;
  bean?: string;
  mill?: string;
  burr?: string;
  prep?: string;
  grind?: unknown;
  speed?: unknown;
  feed?: unknown;
  timer?: number;
  timerMs?: number;
}): Record<string, unknown> {
  counter++;
  return {
    ...(fields.burr ? { mill_burr: fields.burr } : {}),
    config: { uuid: `b${counter}`, unix_timestamp: fields.at },
    bean: fields.bean ?? 'chelbesa',
    mill: fields.mill ?? 'niche',
    method_of_preparation: fields.prep ?? 'espresso',
    grind_size: fields.grind ?? '',
    mill_speed: fields.speed ?? 0,
    mill_feed: fields.feed ?? 0,
    mill_timer: fields.timer ?? 0,
    mill_timer_milliseconds: fields.timerMs ?? 0,
  };
}

const ESPRESSO_ON_NICHE = {
  group: 'chelbesa',
  mill: 'niche',
  preparation: 'espresso',
};

function chain(
  brews: readonly unknown[],
  choice: GrindChoice = ESPRESSO_ON_NICHE,
) {
  return grindChain(prefillIndex(brews), choice);
}

describe('grindChain', () => {
  it('takes the newest setting of this bean, grinder and preparation', () => {
    const brews = [
      brew({ at: 1, grind: '14' }),
      brew({ at: 3, grind: '13.5', speed: 900, timer: 12, timerMs: 300 }),
      brew({ at: 2, grind: '15' }),
    ];

    const prefill = chain(brews);

    expect(prefill.grind_size).toEqual({
      value: '13.5',
      source: {
        at: 3,
        brew: jasmine.any(String),
        rule: 'group-mill-preparation',
      },
    });
    expect(prefill.mill_speed?.value).toBe(900);
    expect(prefill.mill_timer?.value).toEqual({
      mill_timer: 12,
      mill_timer_milliseconds: 300,
    });
  });

  it('takes the bean feed of the same grinder and burrs, also of a brew with nothing else', () => {
    const feedOf = (choice: Partial<GrindChoice>, ...brews: object[]) =>
      chain(brews, { ...ESPRESSO_ON_NICHE, ...choice }).mill_feed.value;
    const fed = brew({ at: 2, feed: 60 });

    expect(feedOf({}, fed, brew({ at: 1, grind: '14', feed: 40 }))).toBe(60);
    expect(feedOf({ mill: 'c40' }, fed)).toBeUndefined();
    expect(feedOf({ burr: 'ssp' }, fed)).toBeUndefined();
    expect(
      feedOf({ burr: 'ssp' }, brew({ at: 1, burr: 'ssp', feed: 80 })),
    ).toBe(80);
    // No feed is no value, however new the brew is.
    for (const none of [0, null, 'fast', Number.NaN]) {
      expect(feedOf({}, fed, brew({ at: 9, grind: '14', feed: none })))
        .withContext(String(none))
        .toBe(60);
    }
  });

  it('falls back to the newest setting of this grinder and preparation', () => {
    const brews = [
      brew({ at: 5, bean: 'kiambu', grind: '12' }),
      brew({ at: 1, bean: '', grind: '11' }),
    ];

    const prefill = chain(brews);

    expect(prefill.grind_size?.value).toBe('12');
    expect(prefill.grind_size?.source?.rule).toBe('mill-preparation');
  });

  it('never takes a setting of another preparation or another grinder', () => {
    const brews = [
      brew({ at: 9, prep: 'v60', grind: '42' }),
      brew({ at: 8, mill: 'c40', grind: '24' }),
    ];

    const prefill = chain(brews);

    expect(prefill.grind_size).toEqual({ value: undefined, source: undefined });
    expect(prefill.mill_speed?.value).toBeUndefined();
    expect(prefill.mill_timer?.value).toBeUndefined();
  });

  it('follows a change of grinder with the setting of the new one', () => {
    const brews = [
      brew({ at: 9, mill: 'niche', grind: '14' }),
      brew({ at: 1, mill: 'c40', grind: '24' }),
    ];

    expect(
      chain(brews, { ...ESPRESSO_ON_NICHE, mill: 'c40' }).grind_size?.value,
    ).toBe('24');
    expect(
      chain(brews, { ...ESPRESSO_ON_NICHE, mill: 'df64' }).grind_size?.value,
    ).toBeUndefined();
  });

  it('does not let a newer brew without a value push out an older one with it', () => {
    const brews = [
      brew({ at: 1, grind: '14', speed: 800, timer: 10 }),
      brew({ at: 2, grind: '', speed: 0 }),
      brew({ at: 3, grind: '   ', speed: Number.NaN }),
      brew({ at: 4, grind: '0', speed: -5 }),
      brew({ at: 5, grind: null, speed: '900' }),
    ];

    const prefill = chain(brews);

    expect(prefill.grind_size?.value).toBe('14');
    expect(prefill.mill_speed?.value).toBe(800);
    expect(prefill.mill_timer?.value?.mill_timer).toBe(10);
  });

  it('takes each field from the newest brew that has it', () => {
    const brews = [
      brew({ at: 1, grind: '14', speed: 800 }),
      brew({ at: 2, grind: '13' }),
    ];

    const prefill = chain(brews);

    expect([prefill.grind_size?.value, prefill.mill_speed?.value]).toEqual([
      '13',
      800,
    ]);
    expect(prefill.mill_speed?.source?.at).toBe(1);
  });

  it('reads a grind size an old version stored as a number', () => {
    expect(chain([brew({ at: 1, grind: 14 })]).grind_size?.value).toBe('14');
    expect(
      chain([brew({ at: 1, grind: 0 })]).grind_size?.value,
    ).toBeUndefined();
  });

  it('counts brews of archived beans and grinders as a source', () => {
    // The index does not know what is archived: the last package often is.
    expect(
      chain([brew({ at: 1, bean: 'old-package', grind: '14' })], {
        ...ESPRESSO_ON_NICHE,
        group: 'old-package',
      }).grind_size?.value,
    ).toBe('14');
  });

  it('has no group stage for a brew without a bean', () => {
    const brews = [
      brew({ at: 2, bean: '', grind: '11' }),
      brew({ at: 1, grind: '14' }),
    ];

    const prefill = chain(brews, { ...ESPRESSO_ON_NICHE, group: '' });

    expect(prefill.grind_size?.value).toBe('11');
    expect(prefill.grind_size?.source?.rule).toBe('mill-preparation');
  });

  it('skips damaged entries and changes no brew', () => {
    const brews = [null, 'x', 7, brew({ at: 1, grind: '14' })];
    const frozen = Object.freeze(
      brews.map((entry) =>
        entry && typeof entry === 'object' ? Object.freeze(entry) : entry,
      ),
    );

    expect(chain(frozen).grind_size?.value).toBe('14');
  });

  it('uses the bean of a brew as its group', () => {
    expect(beanAsGroup({ bean: 'a' })).toBe('a');
    expect(beanAsGroup({ bean: 5 })).toBe('');
    expect(beanAsGroup({})).toBe('');
  });

  it('takes settings of the chosen burrs only, never of other burrs', () => {
    const brews = [
      brew({ at: 1, grind: '14' }),
      brew({ at: 2, grind: '250', burr: 'ssp' }),
      brew({ at: 3, grind: '15', burr: 'niche' }),
    ];

    expect(chain(brews).grind_size.value).toBe('15');
    expect(
      chain(brews, { ...ESPRESSO_ON_NICHE, burr: 'ssp' }).grind_size.value,
    ).toBe('250');
    expect(
      chain(brews, { ...ESPRESSO_ON_NICHE, burr: 'niche' }).grind_size.value,
    ).toBe('15');
    expect(
      chain(brews, { ...ESPRESSO_ON_NICHE, burr: 'new' }).grind_size,
    ).toEqual({ value: undefined, source: undefined });
    expect(
      chain([brews[1]], { ...ESPRESSO_ON_NICHE, burr: '' }).grind_size.value,
    ).toBeUndefined();
  });

  it('reads each of 30,000 brews once for the index and none for a change', () => {
    const { list, reads } = countedReads(
      Array.from({ length: 30_000 }, (_, i) =>
        brew({
          at: 1_600_000_000 + i * 60,
          bean: `bean${i % 400}`,
          mill: `mill${i % 4}`,
          prep: `prep${i % 7}`,
          grind: String(i % 30),
          speed: i % 3 === 0 ? 900 : 0,
        }),
      ),
    );

    const index = prefillIndex(list);
    expect(reads()).toBe(30_000);

    for (let i = 0; i < 100; i++) {
      grindChain(index, {
        group: `bean${i}`,
        mill: `mill${i % 4}`,
        preparation: `prep${i % 7}`,
      });
    }
    expect(reads()).toBe(30_000);
  });
});

describe('burrInMill', () => {
  it('is what the pages of the grinder call installed, none without burrs', () => {
    const mill: BurrMill = {
      config: { uuid: 'df64', unix_timestamp: 1 },
      burrs: ['df64', 'ssp'].map((uuid) => ({
        config: { uuid, unix_timestamp: 1 },
        name: uuid,
        archived: false,
      })),
    };

    expect(burrInMill(mill)).toBe('df64');
    expect(burrInMill({ ...mill, burrs: undefined })).toBeUndefined();
  });
});

describe('newestWith', () => {
  const brews = [
    brew({ at: 1, prep: 'v60' }),
    brew({ at: 3, prep: 'v60', bean: 'x' }),
    brew({ at: 2, prep: 'espresso' }),
  ];
  const [ofBean, ofAnother] = brews;
  const index = prefillIndex(brews);

  it('finds the newest brew of the bean with the preparation, though another bean was brewed later', () => {
    expect(
      newestWith(index, { group: 'chelbesa', preparation: 'v60' }),
    ).toEqual({ brew: ofBean, at: 1, rule: 'group-preparation' });
  });

  it('falls back to the newest brew with the preparation', () => {
    const newest = { brew: ofAnother, at: 3, rule: 'preparation' as const };

    expect(newestWith(index, { group: 'new', preparation: 'v60' })).toEqual(
      newest,
    );
    expect(newestWith(index, { group: '', preparation: 'v60' })).toEqual(
      newest,
    );
  });

  it('finds none with a preparation that was never used', () => {
    expect(
      newestWith(index, { group: 'chelbesa', preparation: 'aeropress' }),
    ).toBeUndefined();
  });
});
