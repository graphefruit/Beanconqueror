import { Preparation } from '../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../classes/preparationDevice';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { PREPARATION_TYPES } from '../../../enums/preparations/preparationTypes';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import {
  duplicatePreparation,
  isPreparationTypeOffered,
  isVessel,
  machineLink,
  preparationIcon,
  presetStyleOf,
  styleOf,
  typeGroups,
  typeNameKey,
  typesMatching,
} from '../preparation-type-rules';
import { storedPreparation } from './preparation-fixtures';

const T = PREPARATION_TYPES;
const S = PREPARATION_STYLE_TYPE;
const ALL_ON = { SANREMO_YOU: true, MOVE2: true };
const groupOf = (type: PREPARATION_TYPES) =>
  typeGroups(ALL_ON).find((group) => group.types.includes(type))?.group;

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
    expect(groupOf(T.AEROPRESS_INVERTED)).toBe(S.FULL_IMMERSION);
    expect(groupOf(T.DECENT_ESPRESSO)).toBe(S.ESPRESSO);
    expect(groupOf(T.COLD_DRIP)).toBe(S.PERCOLATION);
    expect(groupOf(T.HARIO_WOODNECK)).toBe(S.POUR_OVER);
  });

  it('shows pots and own methods under "Pot & machine" without changing their style', () => {
    expect(groupOf(T.TURKISH)).toBe(S.PERCOLATION);
    expect(groupOf(T.KARLSBADER_KANNE)).toBe(S.PERCOLATION);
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

  it('leaves out the machines behind a switch that is off', () => {
    const espresso = typeGroups({})[2];

    expect(espresso.types).not.toContain(T.SANREMO_YOU);
    expect(espresso.types).not.toContain(T.MOVE2);
    expect(espresso.types).toContain(T.XENIA);
    expect(espresso.types.length).toBe(10);
    expect(typeGroups({}).flatMap((group) => group.types).length).toBe(46);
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
  const groupNames: Record<string, string> = {
    [S.POUR_OVER]: 'Handfilter',
    [S.FULL_IMMERSION]: 'Immersion',
    [S.ESPRESSO]: 'Espresso',
    [S.PERCOLATION]: 'Kanne & Maschine',
  };
  const groupNameOf = (group: string) => groupNames[group];
  const found = (query: string) =>
    typesMatching(typeGroups(ALL_ON), query, nameOf, groupNameOf);

  it('keeps the groups with a type whose name has a word starting so', () => {
    expect(found('wave')).toEqual([
      { group: S.POUR_OVER, types: [T.KALITA_WAVE] },
    ]);
  });

  it('ignores accents and case', () => {
    for (const query of ['SIEBTRAGER', 'siebtraeger']) {
      expect(found(query)).toEqual([
        { group: S.ESPRESSO, types: [T.PORTAFILTER] },
      ]);
    }
  });

  it('keeps all types of a group whose name matches', () => {
    const [pourOver, , , pots] = typeGroups(ALL_ON);

    expect(found('Handfilter')).toEqual([pourOver]);
    expect(pourOver.types.length).toBe(21);
    for (const query of ['Kanne', 'maschine']) {
      expect(found(query)).toContain(pots);
    }
    expect(pots.types.length).toBe(8);
    expect(pots.types).toEqual(
      jasmine.arrayContaining([
        T.TURKISH,
        T.KARLSBADER_KANNE,
        T.CUSTOM_PREPARATION,
      ]),
    );
  });

  it('keeps all for an empty search', () => {
    const all = typeGroups(ALL_ON);

    expect(typesMatching(all, '  ', nameOf, groupNameOf)).toBe(all);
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

describe('isPreparationTypeOffered', () => {
  it('offers a type behind a feature switch only while it is on', () => {
    expect(isPreparationTypeOffered('V60', {})).toBeTrue();
    expect(isPreparationTypeOffered('SANREMO_YOU', {})).toBeFalse();
    expect(isPreparationTypeOffered('MOVE2', { MOVE2: false })).toBeFalse();
    expect(isPreparationTypeOffered('MOVE2', { MOVE2: true })).toBeTrue();
  });
});

describe('preparationIcon', () => {
  it('names the icon of a type, the same one for kindred types', () => {
    expect(preparationIcon(T.V60)).toBe('beanconqueror-preparation-v60');
    expect(preparationIcon(T.MELITTA)).toBe(preparationIcon(T.CLEVER_DRIPPER));
    expect(preparationIcon(T.FILTER_MACHINE)).toBe(
      'beanconqueror-preparation-mocca-master',
    );
  });

  it('gives an own method and a type of a newer app the custom icon', () => {
    expect(preparationIcon(T.CUSTOM_PREPARATION)).toBe(
      'beanconqueror-preparation-custom',
    );
    expect(preparationIcon('NEW_TYPE_OF_A_NEWER_APP')).toBe(
      'beanconqueror-preparation-custom',
    );
  });
});

describe('styleOf', () => {
  it('takes the stored style, and that of the type for a missing or an empty one', () => {
    const type = T.V60;
    expect(styleOf({ type, style_type: S.ESPRESSO })).toBe(S.ESPRESSO);
    expect(styleOf({ type })).toBe(S.POUR_OVER);
    expect(
      styleOf({ type, style_type: '' as unknown as PREPARATION_STYLE_TYPE }),
    ).toBe(S.POUR_OVER);
  });
});

describe('presetStyleOf and Preparation', () => {
  it('let a new method of a type start with the style of the table', () => {
    const preparation = new Preparation();
    preparation.type = T.CUSTOM_PREPARATION;
    expect(preparation.getPresetStyleType()).toBe(S.ESPRESSO);
    expect(preparation.getIcon(T.AEROPRESS)).toBe(
      'beanconqueror-preparation-aeropress',
    );
    expect(presetStyleOf('NEW_TYPE_OF_A_NEWER_APP')).toBe(S.POUR_OVER);
  });
});
