import {
  byArchive,
  byName,
  roastedOn,
  roastTotals,
} from '../roasting-machine-rules';

const machine = (name: string, finished?: boolean) => ({ name, finished });

const bean = (machineUuid: string | undefined, weight = 0) => ({
  weight,
  bean_roast_information:
    machineUuid === undefined ? undefined : { roaster_machine: machineUuid },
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

  it('counts the roasts of a machine and adds up their weight', () => {
    const beans = [bean('a', 250), bean('b', 1000), bean('a', 500.5)];

    expect(roastTotals(beans, 'a')).toEqual({ count: 2, quantity: 750.5 });
    expect(roastTotals(beans, 'none')).toEqual({ count: 0, quantity: 0 });
  });
});
