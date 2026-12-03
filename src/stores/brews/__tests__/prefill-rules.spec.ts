import {
  beanAsGroup,
  grindChain,
  GrindField,
  prefillIndex,
} from '../prefill-rules';

let counter = 0;
function brew(fields: {
  at: number;
  bean?: string;
  mill?: string;
  prep?: string;
  grind?: unknown;
  speed?: unknown;
  timer?: number;
  timerMs?: number;
}): Record<string, unknown> {
  counter++;
  return {
    config: { uuid: `b${counter}`, unix_timestamp: fields.at },
    bean: fields.bean ?? 'chelbesa',
    mill: fields.mill ?? 'niche',
    method_of_preparation: fields.prep ?? 'espresso',
    grind_size: fields.grind ?? '',
    mill_speed: fields.speed ?? 0,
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
  choice = ESPRESSO_ON_NICHE,
  options = {},
) {
  return grindChain(prefillIndex(brews), choice, options);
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
    expect(prefill.olderGrind).toBeUndefined();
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

  it('keeps the fields the user set and leaves them out', () => {
    const touched = new Set<GrindField>(['grind_size', 'mill_timer']);

    const prefill = chain(
      [brew({ at: 1, grind: '14', speed: 800 })],
      ESPRESSO_ON_NICHE,
      { touched },
    );

    expect(Object.keys(prefill)).toEqual(['mill_speed']);
  });

  it('takes only settings since the last event of the grinder, with the older one as a hint', () => {
    const brews = [
      brew({ at: 100, grind: '14', speed: 800 }),
      brew({ at: 50, bean: 'kiambu', grind: '15' }),
    ];

    const prefill = chain(brews, ESPRESSO_ON_NICHE, { since: 101 });

    expect(prefill.grind_size?.value).toBeUndefined();
    expect(prefill.mill_speed?.value).toBeUndefined();
    expect(prefill.olderGrind).toEqual({
      value: '14',
      at: 100,
      brew: jasmine.any(String),
    });
  });

  it('counts a brew at the time of the event as made since it', () => {
    const brews = [
      brew({ at: 100, grind: '14' }),
      brew({ at: 120, bean: 'kiambu', grind: '15' }),
    ];

    expect(
      chain(brews, ESPRESSO_ON_NICHE, { since: 100 }).grind_size?.value,
    ).toBe('14');
    expect(
      chain(brews, ESPRESSO_ON_NICHE, { since: 110 }).grind_size?.value,
    ).toBe('15');
  });

  it('can take older settings too, should that rule change', () => {
    const brews = [brew({ at: 100, grind: '14' })];

    expect(
      chain(brews, ESPRESSO_ON_NICHE, { since: 101, onlySinceEvent: false })
        .grind_size?.value,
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

  it('indexes 30,000 brews in one pass and answers a change within a few milliseconds', () => {
    const brews = Array.from({ length: 30_000 }, (_, i) =>
      brew({
        at: 1_600_000_000 + i * 60,
        bean: `bean${i % 400}`,
        mill: `mill${i % 4}`,
        prep: `prep${i % 7}`,
        grind: String(i % 30),
        speed: i % 3 === 0 ? 900 : 0,
      }),
    );

    let started = performance.now();
    const index = prefillIndex(brews);
    const indexing = performance.now() - started;
    started = performance.now();
    for (let i = 0; i < 100; i++) {
      grindChain(
        index,
        {
          group: `bean${i}`,
          mill: `mill${i % 4}`,
          preparation: `prep${i % 7}`,
        },
        { since: 1_600_500_000 },
      );
    }
    const perChange = (performance.now() - started) / 100;

    expect(indexing).toBeLessThan(150);
    expect(perChange).toBeLessThan(2);
  });
});
