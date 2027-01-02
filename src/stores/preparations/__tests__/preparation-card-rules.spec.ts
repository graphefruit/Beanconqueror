import moment from 'moment';

import { PreparationDeviceType } from '../../../classes/preparationDevice';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { PREPARATION_TYPES } from '../../../enums/preparations/preparationTypes';
import { EquipmentUsage } from '../../brews/brew-usage-rules';
import {
  machineState,
  preparationCardFacts,
  preparationLastUsed,
  spokenFormats,
  spokenName,
} from '../preparation-card-rules';
import { storedPreparation } from './preparation-fixtures';

const S = PREPARATION_STYLE_TYPE;

function usage(brews: number, at: number | undefined): EquipmentUsage {
  return {
    brews,
    grindWeight: 0,
    quantity: 0,
    beans: new Set(),
    lastBrew: at === undefined ? {} : { config: { unix_timestamp: at } },
  };
}

describe('preparationCardFacts', () => {
  it('names the style of a method without a machine, its brews and last use', () => {
    const v60 = storedPreparation('p1', {
      type: PREPARATION_TYPES.V60,
      style_type: S.POUR_OVER,
      tools: [
        {
          name: 'Paper',
          archived: false,
          config: { uuid: 't1', unix_timestamp: 1 },
        },
        {
          name: 'Old',
          archived: true,
          config: { uuid: 't2', unix_timestamp: 1 },
        },
      ],
    });

    expect(
      preparationCardFacts(v60, usage(412, 1_800_000_000), 'checking'),
    ).toEqual({
      picture: { icon: 'beanconqueror-preparation-v60' },
      styleKey: 'PREPARATION_STYLE_POUR_OVER',
      machine: undefined,
      machineState: undefined,
      brews: 412,
      lastAt: 1_800_000_000,
      archived: false,
      tools: ['Paper'],
    });
  });

  it('names the style of an old method without one by its type', () => {
    const old = storedPreparation('p1', { type: PREPARATION_TYPES.AEROPRESS });

    expect(preparationCardFacts(old, undefined, 'checking').styleKey).toBe(
      'PREPARATION_STYLE_FULL_IMMERSION',
    );
  });

  it('names the style of the method, which the user may have chosen', () => {
    const own = storedPreparation('p1', {
      type: PREPARATION_TYPES.BIALETTI,
      style_type: S.PERCOLATION,
    });

    expect(preparationCardFacts(own, undefined, 'checking').styleKey).toBe(
      'PREPARATION_STYLE_PERCOLATION',
    );
  });

  it('names the machine and, for one that can be switched, its state', () => {
    const sanremo = storedPreparation('p1', {
      type: PREPARATION_TYPES.SANREMO_YOU,
    });
    sanremo.connectedPreparationDevice.type = PreparationDeviceType.SANREMO_YOU;
    const move2 = storedPreparation('p2', { type: PREPARATION_TYPES.MOVE2 });
    move2.connectedPreparationDevice.type = PreparationDeviceType.MOVE2;

    const sanremoFacts = preparationCardFacts(sanremo, undefined, 'off');
    const move2Facts = preparationCardFacts(move2, undefined, 'on');

    expect([sanremoFacts.machine, sanremoFacts.machineState]).toEqual([
      PreparationDeviceType.SANREMO_YOU,
      'standby',
    ]);
    expect([move2Facts.machine, move2Facts.machineState]).toEqual([
      PreparationDeviceType.MOVE2,
      undefined,
    ]);
  });

  it('shows the photo of a machine over a portafilter, an own photo before it', () => {
    const sanremo = storedPreparation('p1', {
      type: PREPARATION_TYPES.SANREMO_YOU,
    });
    const mine = storedPreparation('p2', {
      type: PREPARATION_TYPES.SANREMO_YOU,
      attachments: ['mine.jpg'],
    });

    expect(
      preparationCardFacts(sanremo, undefined, 'checking').picture,
    ).toEqual({
      icon: 'beanconqueror-preparation-portafilter',
      image:
        'assets/custom-ion-icons/beanconqueror-preparation-sanremo-you.svg',
    });
    expect(preparationCardFacts(mine, undefined, 'checking').picture).toEqual({
      icon: 'beanconqueror-preparation-portafilter',
      image:
        'assets/custom-ion-icons/beanconqueror-preparation-sanremo-you.svg',
      photo: 'mine.jpg',
    });
  });

  it('has no brews and no last use without usage, and knows the archive', () => {
    const old = storedPreparation('p1', { finished: true });

    const facts = preparationCardFacts(old, undefined, 'checking');

    expect([facts.brews, facts.lastAt, facts.archived]).toEqual([
      0,
      undefined,
      true,
    ]);
  });

  it('keeps a brew without a time apart from no brew', () => {
    const facts = preparationCardFacts(
      storedPreparation('p1'),
      usage(1, undefined),
      'checking',
    );

    expect(facts.lastAt).toBe(-1);
  });
});

describe('machineState', () => {
  it('says on, standby and not reachable, and nothing while it asks', () => {
    expect(machineState('on')).toBe('on');
    expect(machineState('off')).toBe('standby');
    expect(machineState('offline')).toBe('offline');
    expect(machineState('checking')).toBeUndefined();
  });
});

describe('preparationLastUsed', () => {
  const now = moment('2026-12-05T10:00:00');
  const t = (key: string) => key;
  const formats = { date: 'D.M.', withYear: 'D.M.YYYY' };
  const at = (date: string) => moment(date).unix();

  it('says today and yesterday in the words of a sentence', () => {
    expect(
      preparationLastUsed(at('2026-12-05T07:10:00'), t, formats, now),
    ).toBe('PREPARATION_LIST_TODAY');
    expect(
      preparationLastUsed(at('2026-12-04T07:10:00'), t, formats, now),
    ).toBe('PREPARATION_LIST_YESTERDAY');
  });

  it('names the year only for a date outside this year', () => {
    expect(
      preparationLastUsed(at('2026-08-14T07:10:00'), t, formats, now),
    ).toBe('14.8.');
    expect(
      preparationLastUsed(at('2025-08-14T07:10:00'), t, formats, now),
    ).toBe('14.8.2025');
  });

  it('says nothing without a brew', () => {
    expect(preparationLastUsed(undefined, t, formats, now)).toBeUndefined();
    expect(preparationLastUsed(-1, t, formats, now)).toBeUndefined();
  });
});

describe('spokenFormats', () => {
  it('writes the month out for a screen reader ("Dec" said "December")', () => {
    expect(spokenFormats({ date: 'D. MMM', withYear: 'MMM D, YYYY' })).toEqual({
      date: 'D. MMMM',
      withYear: 'MMMM D, YYYY',
    });
  });

  it('leaves a month written out or in numbers as it is', () => {
    const formats = { date: 'MMMM D', withYear: 'DD.MM.YYYY' };
    expect(spokenFormats(formats)).toEqual(formats);
  });
});

describe('spokenName', () => {
  it('joins the parts with commas and never speaks a middle dot', () => {
    expect(
      spokenName([
        'Espresso Sanremo',
        'Sanremo YOU',
        undefined,
        '',
        '2.380 brews · today',
      ]),
    ).toBe('Espresso Sanremo, Sanremo YOU, 2.380 brews, today');
  });
});
