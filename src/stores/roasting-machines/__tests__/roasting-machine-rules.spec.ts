import { lastUseOf } from '../../brews/brew-usage-rules';
import { sortedByUse } from '../../brews/usage-sort';
import { roastIndex } from '../../roasts/roast-history-rules';
import {
  byArchive,
  byName,
  machineName,
  machinePick,
  machineUsage,
  presetMachine,
  roastedOn,
} from '../roasting-machine-rules';

const machine = (name: string, finished?: boolean) => ({ name, finished });

const bean = (machineUuid: string | undefined, weight = 0) => ({
  weight,
  bean_roast_information:
    machineUuid === undefined ? undefined : { roaster_machine: machineUuid },
});

let stamp = 0;

/** A bean roasted from `green` on `machineUuid` on day `day` of November. */
const roast = (
  green: string,
  machineUuid: string,
  day: number,
  weights: { green: number; roasted: number } = { green: 200, roasted: 170 },
  frozenGroupId = '',
) => ({
  config: { uuid: `bean-${++stamp}`, unix_timestamp: stamp },
  roastingDate: `2026-11-${String(day).padStart(2, '0')}T10:00:00.000Z`,
  weight: weights.roasted,
  frozenGroupId,
  bean_roast_information: {
    bean_uuid: green,
    roaster_machine: machineUuid,
    green_bean_weight: weights.green,
  },
});

/** Test beans hold only what the roast rules read. */
const asBeans = (beans: readonly ReturnType<typeof roast>[]) =>
  beans as unknown as Parameters<typeof presetMachine>[0];

const stored = (uuid: string, name: string, finished = false) => ({
  name,
  finished,
  config: { uuid },
});

describe('roasting machine rules', () => {
  it('splits the machines into current and archived ones, keeping their order', () => {
    const machines = [
      machine('Gene', false),
      machine('Behmor', true),
      machine('Aillio'),
      machine('Ikawa', false),
    ];

    expect(byArchive(machines)).toEqual({
      open: [machines[0], machines[2], machines[3]],
      archive: [machines[1]],
    });
  });

  it('sorts a copy by name in the order of the language', () => {
    const machines = [machine('Zeta'), machine('Öfen'), machine('aillio')];

    const sorted = byName(machines);

    expect(sorted.map((entry) => entry.name)).toEqual([
      'aillio',
      'Öfen',
      'Zeta',
    ]);
    expect(machines.map((entry) => entry.name)).toEqual([
      'Zeta',
      'Öfen',
      'aillio',
    ]);
  });

  it('finds the beans roasted on a machine, also among beans without roast', () => {
    const beans = [bean('a'), bean(undefined), bean('b'), bean('a')];

    expect(roastedOn(beans, 'a')).toEqual([beans[0], beans[3]]);
    expect(roastedOn(beans, 'c')).toEqual([]);
  });

  it('names a machine stored without a name by the words given', () => {
    expect(machineName({ name: 'Gene Café' }, 'Unnamed')).toBe('Gene Café');
    expect(machineName({ name: '' }, 'Unnamed')).toBe('Unnamed');
    expect(machineName({ name: '  ' }, 'Unnamed')).toBe('Unnamed');
  });

  describe('machineUsage', () => {
    const beans = [
      roast('kenya', 'nano', 1),
      roast('kenya', 'nano', 14, { green: 92, roasted: 78 }, 'bag'),
      roast('kenya', 'nano', 14, { green: 92, roasted: 78 }, 'bag'),
      roast('sidamo', 'gene', 20, { green: 0, roasted: 150 }),
    ];
    const usage = machineUsage(roastIndex(beans));

    it('counts the frozen portions of a bag as one roast and sums the green weight', () => {
      expect(usage.get('nano')?.brews).toBe(2);
      expect(usage.get('nano')?.quantity).toBe(384);
      expect(usage.get('gene')?.brews).toBe(1);
      expect(usage.get('gene')?.quantity).toBe(0);
      expect(usage.has('bullet')).toBeFalse();
    });

    it('is used last on the day of its newest roast', () => {
      expect(lastUseOf(usage.get('nano'))).toBe(
        Date.parse('2026-11-14T10:00:00.000Z') / 1000,
      );
    });

    it('sorts the machines used last first, those never used at the end by name', () => {
      const machines = [
        stored('bullet', 'Aillio Bullet'),
        stored('nano', 'Kaffelogic Nano 7'),
        stored('gene', 'Gene Café'),
        stored('behmor', 'Behmor'),
      ];

      expect(
        sortedByUse(machines, usage, 'lastUsed', false).map(
          (entry) => entry.config.uuid,
        ),
      ).toEqual(['gene', 'nano', 'bullet', 'behmor']);
    });
  });

  describe('presetMachine', () => {
    const machines = [stored('nano', 'Nano'), stored('gene', 'Gene')];

    it('takes the machine of the last roast of this green bean', () => {
      const beans = [roast('kenya', 'nano', 5), roast('sidamo', 'gene', 9)];

      expect(presetMachine(asBeans(beans), machines, 'kenya')).toEqual({
        uuid: 'nano',
        own: true,
      });
    });

    it('takes the machine of the last roast of all for a green bean never roasted', () => {
      const beans = [roast('kenya', 'nano', 5), roast('sidamo', 'gene', 9)];

      expect(presetMachine(asBeans(beans), machines, 'huila')).toEqual({
        uuid: 'gene',
        own: false,
      });
    });

    it('passes over roasts without a machine and on a deleted one', () => {
      const beans = [
        roast('kenya', 'nano', 5),
        roast('kenya', '', 9),
        roast('kenya', 'deleted', 12),
      ];

      expect(presetMachine(asBeans(beans), machines, 'kenya')).toEqual({
        uuid: 'nano',
        own: true,
      });
    });

    it('is null before the first roast on a machine', () => {
      expect(presetMachine(asBeans([]), machines, 'kenya')).toBeNull();
      expect(
        presetMachine(asBeans([roast('kenya', '', 3)]), machines, 'kenya'),
      ).toBe(null);
    });
  });

  describe('machinePick', () => {
    const machines = [
      stored('nano', 'Kaffelogic Nano 7'),
      stored('gene', 'Gene Café CBR-101'),
      stored('behmor', 'Behmor 1600+', true),
      stored('bullet', 'Aillio Bullet R2'),
    ];
    const names = (rows: readonly { name: string }[]) =>
      rows.map((row) => row.name);

    it('puts the preset machine on top and the other current ones by name below', () => {
      const pick = machinePick(machines, { uuid: 'nano', own: true }, '', '');

      expect(pick.recent?.name).toBe('Kaffelogic Nano 7');
      expect(names(pick.all)).toEqual([
        'Aillio Bullet R2',
        'Gene Café CBR-101',
      ]);
    });

    it('shows an archived machine only while it is chosen', () => {
      expect(names(machinePick(machines, null, 'behmor', '').all)).toEqual([
        'Aillio Bullet R2',
        'Behmor 1600+',
        'Gene Café CBR-101',
        'Kaffelogic Nano 7',
      ]);
    });

    it('finds archived machines, too, and drops the top row while searching', () => {
      const pick = machinePick(
        machines,
        { uuid: 'behmor', own: false },
        'nano',
        'behm',
      );

      expect(pick.recent).toBeUndefined();
      expect(names(pick.all)).toEqual(['Behmor 1600+']);
    });

    it('has no top row for an archived preset machine that is not chosen', () => {
      const pick = machinePick(machines, { uuid: 'behmor', own: true }, '', '');

      expect(pick.recent).toBeUndefined();
      expect(pick.all.length).toBe(3);
    });
  });
});
