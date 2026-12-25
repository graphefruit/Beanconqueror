import type { BrewState } from '../../../brew-session/brew-session';
import { PreparationDeviceType } from '../../../enums/preparationDevice/preparationDeviceType';
import { sourcesWith } from '../../../test-utils/sources-with';
import type { BrewEntry } from '../brew-entry';
import type { BrewFieldKey, FieldTool } from '../brew-fields';
import { fieldState, fieldTools, isWeighed } from '../field-use-rules';
import type { FieldState } from '../field-view';
import {
  BEFORE,
  COMPUTED,
  DONE,
  factsOf,
  FILTER_WEIGHED,
  KEYS,
  LOADED,
  RUNNING,
  UNDER_WAY,
  WEIGHED,
  type Given,
} from './field-facts';
import { correctedTo } from './played-brew';

describe('a field of a brew', () => {
  const inState = (state: FieldState, given: Given) =>
    KEYS.filter((key) => fieldState(key, factsOf(given)) === state);
  const stateOf = (key: BrewFieldKey, given: Given) =>
    fieldState(key, factsOf(given));

  it('can be changed before the brew and after it, unless it is worked out', () => {
    for (const state of [BEFORE, DONE, LOADED]) {
      expect(inState('open', { state, sources: WEIGHED })).toEqual(
        KEYS.filter((key) => !COMPUTED.includes(key)),
      );
      expect(inState('readonly', { state, sources: WEIGHED })).toEqual(
        COMPUTED,
      );
    }
  });

  it('keeps the bean, the method and the grinder from the tap on "Start" on', () => {
    for (const state of UNDER_WAY) {
      expect(inState('locked', { state }))
        .withContext(JSON.stringify(state))
        .toEqual(['bean_type', 'method_of_preparation', 'mill']);
    }
  });

  it('is locked where there is nothing to choose from', () => {
    const nothingToChoose = new Set<BrewFieldKey>([
      'water',
      'method_of_preparation_tool',
    ]);

    expect(inState('locked', { nothingToChoose })).toEqual([
      'water',
      'method_of_preparation_tool',
    ]);
  });

  it('is only to read while somebody measures it, or its mark has a key of its own', () => {
    const during = (given: Given) => [
      inState('runs', { state: RUNNING, ...given }),
      inState('readonly', { state: RUNNING, ...given }).filter(
        (key) => !COMPUTED.includes(key),
      ),
    ];
    const MARKS: BrewFieldKey[] = [
      'coffee_first_drip_time',
      'coffee_blooming_time',
    ];
    const MACHINE = sourcesWith({ machine: PreparationDeviceType.METICULOUS });
    const TWO_WEIGHTS = sourcesWith({
      scale: true,
      twoWeights: true,
      espresso: false,
    });

    expect(during({})).toEqual([['brew_time'], MARKS]);
    for (const sources of [WEIGHED, MACHINE, TWO_WEIGHTS]) {
      expect(during({ sources })).toEqual([
        ['brew_beverage_quantity', 'brew_time'],
        MARKS,
      ]);
    }
    expect(during({ sources: FILTER_WEIGHED })).toEqual([['brew_time'], MARKS]);
  });

  it('has a time that runs already while the machine has not told anything', () => {
    const waiting = (what: 'scale' | 'machine') =>
      stateOf('brew_time', { state: { phase: 'waiting', for: what } });

    expect(waiting('machine')).toBe('runs');
    expect(waiting('scale')).toBe('open');
  });

  it('runs while a clock of its own counts for it', () => {
    const ticking = new Set<BrewFieldKey>(['mill_timer']);

    expect(stateOf('mill_timer', { ticking })).toBe('runs');
    expect(stateOf('brew_temperature_time', { ticking })).toBe('open');
  });

  it('is only to read where several beans add up to it', () => {
    const values = {
      grind_weight: 15,
      bean_parts: [
        { bean: 'a', grind_weight: 10 },
        { bean: 'b', grind_weight: 5 },
      ],
    };

    expect(stateOf('grind_weight', { values })).toBe('readonly');
    expect(stateOf('bean_weight_in', { values })).toBe('readonly');
    expect(stateOf('tds', { values })).toBe('open');
  });
});

describe('an amount', () => {
  it('was weighed where this very brew has measured it, and nobody has corrected it', () => {
    const weighed = (state: BrewState, entry: Partial<BrewEntry> = {}) => {
      const measured = { beverage: 36, temperature: 93 };
      const facts = factsOf({ state, measured, entry });
      return KEYS.filter((key) => isWeighed(key, facts));
    };
    const corrected = {
      brew_beverage_quantity: correctedTo({ brew_beverage_quantity: 36.2 }),
    };

    expect(weighed(DONE)).toEqual(['brew_beverage_quantity']);
    expect(weighed(DONE, { corrected })).toEqual([]);
    for (const state of [BEFORE, ...UNDER_WAY, LOADED]) {
      expect(weighed(state)).withContext(state.phase).toEqual([]);
    }
  });
});

describe('what helps to fill in a field', () => {
  /** The fields that offer a tool, all with the same text. */
  const offering = (tool: FieldTool, given: Given, text = '') =>
    KEYS.filter((key) => fieldTools(key, text, factsOf(given)).includes(tool));
  const inReach = { scale: true, refractometer: true };

  it('is the scale before the brew, for the beverage only where that does not weigh it', () => {
    const DOSES: BrewFieldKey[] = [
      'grind_weight',
      'brew_quantity',
      'bean_weight_in',
    ];

    expect(offering('scale', { inReach, sources: WEIGHED })).toEqual(DOSES);
    for (const sources of [sourcesWith({}), FILTER_WEIGHED]) {
      expect(offering('scale', { inReach, sources })).toEqual([
        ...DOSES,
        'brew_beverage_quantity',
      ]);
    }
    expect(offering('scale', { sources: WEIGHED })).toEqual([]);
  });

  it('is the scale after the brew for the beverage alone, unless that was weighed', () => {
    const after: Given = { inReach, state: DONE, sources: WEIGHED };
    const measured = { beverage: 36 };

    expect(offering('scale', after)).toEqual(['brew_beverage_quantity']);
    expect(offering('scale', { ...after, measured })).toEqual([]);
    // Stored as measured, but nobody knows by what.
    expect(offering('scale', { ...after, state: LOADED, measured })).toEqual([
      'brew_beverage_quantity',
    ]);
  });

  it('is neither scale nor refractometer while the brew is under way', () => {
    for (const state of UNDER_WAY) {
      for (const tool of ['scale', 'refractometer'] as const) {
        expect(offering(tool, { inReach, state }))
          .withContext(`${tool} ${state.phase}`)
          .toEqual([]);
      }
    }
  });

  it('is the refractometer once the brew is over, or before one that nobody weighs', () => {
    for (const state of [DONE, LOADED]) {
      expect(
        offering('refractometer', { inReach, state, sources: WEIGHED }),
      ).toEqual(['tds']);
      expect(offering('refractometer', { state })).toEqual([]);
    }
    // Whoever writes a brew down by hand never taps "Start".
    expect(offering('refractometer', { inReach })).toEqual(['tds']);
    expect(offering('refractometer', { inReach, sources: WEIGHED })).toEqual(
      [],
    );
  });

  it('are the calculators and the units for the result, once there is one or where nobody weighs it', () => {
    for (const [tool, ...keys] of [
      ['brixCalculator', 'tds'],
      ['amounts', 'brew_quantity', 'brew_beverage_quantity'],
    ] as const) {
      expect(offering(tool, { state: DONE, sources: WEIGHED })).toEqual(keys);
      expect(offering(tool, {})).toEqual(keys);
      expect(offering(tool, { sources: WEIGHED })).toEqual([]);
      expect(offering(tool, { state: RUNNING })).toEqual([]);
    }
  });

  it('is the chart of the extraction as soon as there is a yield', () => {
    expect(offering('extractionChart', {}, '19,01')).toEqual([
      'calculated_extraction_yield',
    ]);
    expect(offering('extractionChart', {})).toEqual([]);
  });

  it('is the way to an address that somebody has entered as the profile', () => {
    const link = (profile: string) => offering('link', {}, profile);

    expect(link('https://example.com/recipe')).toEqual(['pressure_profile']);
    expect(link('HTTP://example.com')).toEqual(['pressure_profile']);
    expect(link('example.com')).toEqual([]);
    expect(link('9 bar')).toEqual([]);
  });

  it('are the grind sizes of before, for the brew that is still to come', () => {
    for (const tool of ['lastGrinds', 'grindHistory'] as const) {
      for (const state of [BEFORE, ...UNDER_WAY]) {
        expect(offering(tool, { state })).toEqual(['grind_size']);
      }
      for (const state of [DONE, LOADED]) {
        expect(offering(tool, { state })).toEqual([]);
      }
    }
  });

  it('is what belongs to a choice, as long as that is not locked', () => {
    for (const [tool, key] of [
      ['anotherBean', 'bean_type'],
      ['grinderSetup', 'mill'],
    ] as const) {
      expect(offering(tool, {})).toEqual([key]);
      expect(offering(tool, { state: RUNNING })).toEqual([]);
    }
  });

  it('is the way back to the time of saving, for a new brew that has got another', () => {
    const stored = { flow_profile: '' } as BrewEntry['stored'];

    expect(offering('now', {})).toEqual([]);
    expect(offering('now', { entry: { at: 100 } })).toEqual([
      'set_custom_brew_time',
    ]);
    expect(offering('now', { entry: { at: 100, stored } })).toEqual([]);
  });
});
