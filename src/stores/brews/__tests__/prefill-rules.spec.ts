import { beanAsGroup, GrindField, prefillIndex } from '../brew-prefill-index';
import {
  grindChain,
  GrindChoice,
  millChangeFill,
  newestBrew,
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
  options = {},
) {
  return grindChain(prefillIndex(brews), choice, options);
}

/** The brews as a list that counts how often one is taken out of it. */
function counted(brews: readonly unknown[]) {
  let taken = 0;
  const list = new Proxy(brews, {
    get(target, key) {
      if (/^\d+$/.test(String(key))) {
        taken++;
      }
      return Reflect.get(target, key) as unknown;
    },
  });
  return { list, read: () => taken };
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
    const { list, read } = counted(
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
    expect(read()).toBe(30_000);

    for (let i = 0; i < 100; i++) {
      grindChain(index, {
        group: `bean${i}`,
        mill: `mill${i % 4}`,
        preparation: `prep${i % 7}`,
      });
    }
    expect(read()).toBe(30_000);
  });
});

describe('millChangeFill', () => {
  const ON_COMANDANTE = { ...ESPRESSO_ON_NICHE, mill: 'comandante' };

  it('takes the grind of the new grinder, not that of the grinder before', () => {
    const brews = [
      brew({ at: 1, grind: '14', speed: 900, timer: 12 }),
      brew({ at: 2, mill: 'comandante', grind: '22' }),
    ];

    const fill = millChangeFill(prefillIndex(brews), ON_COMANDANTE);

    expect(fill).toEqual({
      grind_size: '22',
      grindRule: 'group-mill-preparation',
      mill_speed: 0,
      mill_timer: { mill_timer: 0, mill_timer_milliseconds: 0 },
    });
  });

  it('empties the fields when the new grinder has no value', () => {
    const fill = millChangeFill(
      prefillIndex([brew({ at: 1, grind: '14', speed: 900 })]),
      ON_COMANDANTE,
    );

    expect(fill.grind_size).toBe('');
    expect(fill.grindRule).toBeUndefined();
    expect(fill.mill_speed).toBe(0);
  });

  it('names the grinder rule when only another bean was ground with it', () => {
    const fill = millChangeFill(
      prefillIndex([
        brew({ at: 1, mill: 'comandante', bean: 'x', grind: '20' }),
      ]),
      ON_COMANDANTE,
    );

    expect(fill.grind_size).toBe('20');
    expect(fill.grindRule).toBe('mill-preparation');
  });

  it('follows the burrs', () => {
    const brews = [
      brew({ at: 1, grind: '14' }),
      brew({ at: 2, burr: 'ssp', grind: '38.5' }),
    ];
    const index = prefillIndex(brews);

    expect(
      millChangeFill(index, { ...ESPRESSO_ON_NICHE, burr: 'ssp' }).grind_size,
    ).toBe('38.5');
    expect(millChangeFill(index, ESPRESSO_ON_NICHE).grind_size).toBe('14');
  });

  it('leaves the fields the user touched', () => {
    const fill = millChangeFill(
      prefillIndex([brew({ at: 1, mill: 'comandante', grind: '22' })]),
      ON_COMANDANTE,
      { touched: new Set<GrindField>(['grind_size', 'mill_timer']) },
    );

    expect('grind_size' in fill).toBeFalse();
    expect('mill_timer' in fill).toBeFalse();
    expect(fill.mill_speed).toBe(0);
  });

  it('lets only the grind size follow when a brew is repeated', () => {
    const fill = millChangeFill(
      prefillIndex([
        brew({ at: 1, mill: 'comandante', grind: '22', speed: 600 }),
      ]),
      ON_COMANDANTE,
      { repeat: true },
    );

    expect(fill).toEqual({
      grind_size: '22',
      grindRule: 'group-mill-preparation',
    });
  });
});

describe('newestBrew', () => {
  const at = (uuid: string, unix_timestamp: number, prep = 'espresso') => ({
    uuid,
    prep,
    config: { unix_timestamp },
  });

  it('compares old millisecond times with second times', () => {
    // 2019 in milliseconds is older than 2024 in seconds.
    const brews = [at('old-ms', 1_560_000_000_000), at('new-s', 1_710_000_000)];
    expect(newestBrew(brews)?.uuid).toBe('new-s');
    expect(newestBrew([...brews].reverse())?.uuid).toBe('new-s');
    expect(
      newestBrew([
        at('older-s', 1_500_000_000),
        at('newer-ms', 1_710_000_000_000),
      ])?.uuid,
    ).toBe('newer-ms');
  });

  it('takes only brews matching the predicate', () => {
    const brews = [
      at('filter', 1_710_000_300, 'v60'),
      at('espresso', 1_710_000_000),
      at('older', 1_700_000_000),
    ];
    expect(newestBrew(brews, (brew) => brew.prep === 'espresso')?.uuid).toBe(
      'espresso',
    );
    expect(newestBrew(brews, () => false)).toBeUndefined();
    expect(newestBrew([])).toBeUndefined();
  });

  it('keeps the brew stored first of the same time and leaves the order', () => {
    const brews = [at('first', 1_710_000_000), at('second', 1_710_000_000)];
    expect(newestBrew(brews)?.uuid).toBe('first');
    expect(brews.map((brew) => brew.uuid)).toEqual(['first', 'second']);
  });

  it('counts a brew without a time as the oldest', () => {
    expect(newestBrew([at('none', Number.NaN), at('dated', 1_000)])?.uuid).toBe(
      'dated',
    );
    expect(newestBrew([at('none', Number.NaN)])?.uuid).toBe('none');
  });
});
