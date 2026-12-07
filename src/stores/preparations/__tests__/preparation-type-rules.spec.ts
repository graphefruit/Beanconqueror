import { PreparationDeviceType } from '../../../classes/preparationDevice';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { PREPARATION_TYPES } from '../../../enums/preparations/preparationTypes';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import {
  duplicatePreparation,
  groupOfType,
  isVessel,
  machineLink,
  presetStyleOf,
  typeGroups,
  typeNameKey,
  typesMatching,
} from '../preparation-type-rules';
import { storedPreparation } from './preparation-fixtures';

const T = PREPARATION_TYPES;
const S = PREPARATION_STYLE_TYPE;
const ALL_ON = { SANREMO_YOU: true, MOVE2: true };

describe('typeGroups', () => {
  it('offers the four groups of the concept in their order', () => {
    expect(typeGroups(ALL_ON).map((group) => group.group)).toEqual([
      S.POUR_OVER,
      S.FULL_IMMERSION,
      S.ESPRESSO,
      S.PERCOLATION,
    ]);
  });

  it('starts each group with the types of the concept in their order', () => {
    const [pourOver, immersion, espresso, pots] = typeGroups(ALL_ON);

    expect(pourOver.types.slice(0, 3)).toEqual([
      T.V60,
      T.KALITA_WAVE,
      T.ORIGAMI,
    ]);
    expect(immersion.types.slice(0, 2)).toEqual([T.AEROPRESS, T.FRENCH_PRESS]);
    expect(espresso.types.slice(0, 6)).toEqual([
      T.PORTAFILTER,
      T.FLAIR,
      T.CAFELAT,
      T.HAND_LEVER,
      T.SANREMO_YOU,
      T.MOVE2,
    ]);
    expect(pots.types).toContain(T.BIALETTI);
    expect(pots.types).toContain(T.CUSTOM_PREPARATION);
  });

  it('keeps every type of today exactly once, so no method loses its type', () => {
    const offered = typeGroups(ALL_ON).flatMap((group) => group.types);

    expect([...offered].sort()).toEqual(Object.values(T).sort());
  });

  it('puts types the concept does not draw in the group of their style', () => {
    expect(groupOfType(T.AEROPRESS_INVERTED)).toBe(S.FULL_IMMERSION);
    expect(groupOfType(T.DECENT_ESPRESSO)).toBe(S.ESPRESSO);
    expect(groupOfType(T.COLD_DRIP)).toBe(S.PERCOLATION);
    expect(groupOfType(T.HARIO_WOODNECK)).toBe(S.POUR_OVER);
  });

  it('shows pots and own methods under "Pot & machine" without changing their style', () => {
    expect(groupOfType(T.TURKISH)).toBe(S.PERCOLATION);
    expect(groupOfType(T.KARLSBADER_KANNE)).toBe(S.PERCOLATION);
    expect(presetStyleOf(T.TURKISH)).toBe(S.FULL_IMMERSION);
    expect(presetStyleOf(T.KARLSBADER_KANNE)).toBe(S.POUR_OVER);
  });

  it('offers Melitta, Clever Dripper and the filter machine where the concept draws them', () => {
    const [pourOver, immersion, , pots] = typeGroups(ALL_ON);

    expect(pourOver.types.slice(3, 6)).toEqual([
      T.CHEMEX,
      T.MELITTA,
      T.FELLOW_STAGG,
    ]);
    expect(immersion.types.slice(1, 4)).toEqual([
      T.FRENCH_PRESS,
      T.CLEVER_DRIPPER,
      T.HARIO_SWITCH,
    ]);
    expect(pots.types.slice(0, 3)).toEqual([
      T.BIALETTI,
      T.FILTER_MACHINE,
      T.MOCCA_MASTER,
    ]);
    expect(presetStyleOf(T.MELITTA)).toBe(S.POUR_OVER);
    expect(presetStyleOf(T.CLEVER_DRIPPER)).toBe(S.FULL_IMMERSION);
    expect(presetStyleOf(T.FILTER_MACHINE)).toBe(S.PERCOLATION);
  });

  it('puts an unknown type, as from a newer app, under pour-over', () => {
    expect(groupOfType('NEW_DRIPPER')).toBe(S.POUR_OVER);
  });

  it('leaves out the machines behind a switch that is off', () => {
    const espresso = typeGroups({})[2];

    expect(espresso.types).not.toContain(T.SANREMO_YOU);
    expect(espresso.types).not.toContain(T.MOVE2);
    expect(espresso.types).toContain(T.XENIA);
  });
});

describe('typeNameKey', () => {
  it('names a type by its own text', () => {
    expect(typeNameKey(T.MELITTA)).toBe('PREPARATION_TYPE_MELITTA');
  });

  it('names an unknown type, as from a newer app, as an own method', () => {
    expect(typeNameKey('NEW_DRIPPER')).toBe(
      'PREPARATION_TYPE_CUSTOM_PREPARATION',
    );
  });
});

describe('typesMatching', () => {
  const names: Partial<Record<string, string>> = {
    V60: 'V60',
    KALITA_WAVE: 'Kalita Wave',
    AEROPRESS: 'AeroPress',
    PORTAFILTER: 'Siebträger',
  };
  const nameOf = (type: string) => names[type] ?? type;

  it('keeps the groups with a type whose name has a word starting so', () => {
    const groups = typesMatching(typeGroups(ALL_ON), 'wave', nameOf);

    expect(groups).toEqual([{ group: S.POUR_OVER, types: [T.KALITA_WAVE] }]);
  });

  it('ignores accents and case', () => {
    const groups = typesMatching(typeGroups(ALL_ON), 'SIEBTRAGER', nameOf);

    expect(groups.flatMap((group) => group.types)).toEqual([T.PORTAFILTER]);
  });

  it('keeps all for an empty search', () => {
    const all = typeGroups(ALL_ON);

    expect(typesMatching(all, '  ', nameOf)).toBe(all);
  });
});

describe('machineLink', () => {
  it('names how each machine is reached', () => {
    expect(machineLink(T.SANREMO_YOU)).toBe('wifi');
    expect(machineLink(T.METICULOUS)).toBe('wifi');
    expect(machineLink(T.XENIA)).toBe('wifi');
    expect(machineLink(T.MOVE2)).toBe('bluetooth');
    expect(machineLink(T.GAGGIUINO)).toBe('import');
    expect(machineLink(T.GAGGIMATE)).toBe('import');
    expect(machineLink(T.V60)).toBeUndefined();
  });
});

describe('isVessel', () => {
  it('knows pots and carafes, which are the vessel when brewing', () => {
    expect(isVessel('Hario-Kanne')).toBeTrue();
    expect(isVessel('Glaskaraffe')).toBeTrue();
    expect(isVessel('Glass carafe')).toBeTrue();
    expect(isVessel('Melodrip')).toBeFalse();
  });
});

describe('duplicatePreparation', () => {
  let source: IPreparation;
  let ids: number;
  const newUuid = () => `new-${++ids}`;

  beforeEach(() => {
    ids = 0;
    source = storedPreparation('src', {
      name: 'Espresso Sanremo',
      note: 'Rinse the basket',
      type: T.SANREMO_YOU,
      style_type: S.ESPRESSO,
      finished: true,
      attachments: ['photo.jpg'],
      use_custom_parameters: true,
    });
    source.tools = [
      {
        name: 'Basket 18 g',
        archived: false,
        config: { uuid: 't1', unix_timestamp: 5 },
      },
      {
        name: 'Old tamper',
        archived: true,
        config: { uuid: 't2', unix_timestamp: 6 },
      },
    ];
    source.connectedPreparationDevice = {
      type: PreparationDeviceType.SANREMO_YOU,
      url: 'http://192.168.0.20',
      bluetoothId: '',
      bluetoothName: '',
      customParams: { residualLagTimeP1: 0.8 },
    };
    source.manage_parameters.coffee_blooming_time = false;
  });

  it('copies type, style, note and own fields under the new name', () => {
    const copy = duplicatePreparation(
      source,
      'Copy of Espresso Sanremo',
      newUuid,
    );

    expect(copy.name).toBe('Copy of Espresso Sanremo');
    expect(copy.note).toBe('Rinse the basket');
    expect(copy.type).toBe(T.SANREMO_YOU);
    expect(copy.style_type).toBe(S.ESPRESSO);
    expect(copy.use_custom_parameters).toBeTrue();
    expect(copy.manage_parameters.coffee_blooming_time).toBeFalse();
  });

  it('takes no machine, no photos and no archive mark along', () => {
    const copy = duplicatePreparation(source, 'Copy', newUuid);

    expect(copy.connectedPreparationDevice).toEqual({
      type: PreparationDeviceType.NONE,
      url: '',
      bluetoothId: '',
      bluetoothName: '',
      customParams: {},
    });
    expect(copy.attachments).toEqual([]);
    expect(copy.finished).toBeFalse();
  });

  it('gives the copy and its tools ids of their own, so brews stay with the source', () => {
    const copy = duplicatePreparation(source, 'Copy', newUuid);

    expect(copy.config.uuid).toBe('');
    expect(
      copy.tools.map((tool) => [tool.name, tool.config.uuid, tool.archived]),
    ).toEqual([
      ['Basket 18 g', 'new-1', false],
      ['Old tamper', 'new-2', true],
    ]);
  });

  it('leaves the source as it was', () => {
    const before = JSON.stringify(source);

    duplicatePreparation(source, 'Copy', newUuid);

    expect(JSON.stringify(source)).toBe(before);
  });
});
