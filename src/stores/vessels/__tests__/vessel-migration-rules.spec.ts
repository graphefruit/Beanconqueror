import {
  assignVessels,
  hasLegacyVessel,
  isUnreadableWeight,
  legacyVesselOf,
  vesselsToAdd,
} from '../vessel-migration-rules';

interface Brew {
  vessel?: unknown;
  vessel_name?: unknown;
  vessel_weight?: unknown;
}

interface Vessel {
  config: { uuid: string };
  name: string;
  weight: number;
  finished?: boolean;
  sort_index?: number;
}

/** What the data update does: adds the missing vessels, then points the brews. */
function migrate(brews: Brew[], vessels: Vessel[]): number {
  const added = vesselsToAdd(brews, vessels);
  added.forEach((vessel, index) =>
    vessels.push({ ...vessel, config: { uuid: `new-${index}` } }),
  );
  return assignVessels(brews, vessels);
}

describe('legacyVesselOf', () => {
  it('reads name and weight, a weight typed as text with comma or point', () => {
    expect(
      legacyVesselOf({ vessel_name: 'Carafe', vessel_weight: 300 }),
    ).toEqual({ name: 'Carafe', weight: 300 });
    expect(
      legacyVesselOf({ vessel_name: 'Carafe', vessel_weight: '238,5' }),
    ).toEqual({ name: 'Carafe', weight: 238.5 });
    expect(
      legacyVesselOf({ vessel_name: 'Carafe', vessel_weight: '238.5' }),
    ).toEqual({ name: 'Carafe', weight: 238.5 });
  });

  it('trims the spaces around the name but keeps upper and lower case', () => {
    expect(
      legacyVesselOf({ vessel_name: '  V60 Kanne ', vessel_weight: 0 }),
    ).toEqual({ name: 'V60 Kanne', weight: 0 });
  });

  it('names a vessel with a weight only by its weight', () => {
    expect(legacyVesselOf({ vessel_name: '', vessel_weight: '238,5' })).toEqual(
      {
        name: '238.5 g',
        weight: 238.5,
      },
    );
  });

  it('takes a name only with the weight 0', () => {
    expect(legacyVesselOf({ vessel_name: 'Cup' })).toEqual({
      name: 'Cup',
      weight: 0,
    });
    expect(
      legacyVesselOf({ vessel_name: 'Cup', vessel_weight: 'abc' }),
    ).toEqual({
      name: 'Cup',
      weight: 0,
    });
  });

  it('has no vessel when name and weight are empty', () => {
    expect(
      legacyVesselOf({ vessel_name: '', vessel_weight: 0 }),
    ).toBeUndefined();
    expect(
      legacyVesselOf({ vessel_name: '  ', vessel_weight: '' }),
    ).toBeUndefined();
    expect(
      legacyVesselOf({ vessel_name: null, vessel_weight: null }),
    ).toBeUndefined();
    expect(legacyVesselOf({ vessel_weight: -3 })).toBeUndefined();
  });
});

describe('isUnreadableWeight', () => {
  it('knows a typed weight that is no number of grams', () => {
    expect(isUnreadableWeight('ca. 300')).toBeTrue();
    expect(isUnreadableWeight(-3)).toBeTrue();
    expect(isUnreadableWeight('238,5')).toBeFalse();
    expect(isUnreadableWeight(0)).toBeFalse();
    expect(isUnreadableWeight('0,0')).toBeFalse();
    expect(isUnreadableWeight(' ')).toBeFalse();
    expect(isUnreadableWeight(null)).toBeFalse();
    expect(isUnreadableWeight(undefined)).toBeFalse();
  });
});

describe('hasLegacyVessel', () => {
  it('knows the brews that still have name or weight of their own', () => {
    expect(hasLegacyVessel({ vessel_name: '' })).toBeTrue();
    expect(hasLegacyVessel({ vessel_weight: 0 })).toBeTrue();
    expect(hasLegacyVessel({ vessel: 'v1' })).toBeFalse();
    expect(hasLegacyVessel(null)).toBeFalse();
  });
});

describe('vesselsToAdd', () => {
  it('adds each pair of name and weight once, in the order of the brews', () => {
    const brews: Brew[] = [
      { vessel_name: 'Carafe', vessel_weight: 300 },
      { vessel_name: 'Carafe ', vessel_weight: '300' },
      { vessel_name: 'Carafe', vessel_weight: 350 },
      { vessel_name: 'carafe', vessel_weight: 300 },
      { vessel_name: '', vessel_weight: 0 },
    ];

    expect(vesselsToAdd(brews, [])).toEqual([
      { name: 'Carafe', weight: 300, sort_index: 0 },
      { name: 'Carafe', weight: 350, sort_index: 1 },
      { name: 'carafe', weight: 300, sort_index: 2 },
    ]);
  });

  it('adds none that is stored and places the new ones after the stored', () => {
    const vessels: Vessel[] = [
      { config: { uuid: 'v1' }, name: 'Carafe', weight: 300, sort_index: 4 },
    ];
    const brews: Brew[] = [
      { vessel_name: 'Carafe', vessel_weight: '300' },
      { vessel_name: 'Cup', vessel_weight: 120 },
    ];

    expect(vesselsToAdd(brews, vessels)).toEqual([
      { name: 'Cup', weight: 120, sort_index: 5 },
    ]);
  });

  it('adds none for a brew that points at a stored vessel', () => {
    const vessels: Vessel[] = [
      { config: { uuid: 'v1' }, name: 'Cup', weight: 120 },
    ];

    expect(
      vesselsToAdd(
        [{ vessel: 'v1', vessel_name: 'Other', vessel_weight: 1 }],
        vessels,
      ),
    ).toEqual([]);
  });
});

describe('assignVessels', () => {
  it('points the brews of one pair at one vessel and takes their own fields away', () => {
    const brews: Brew[] = [
      { vessel_name: 'Carafe', vessel_weight: 300 },
      { vessel_name: ' Carafe', vessel_weight: '300,0' },
      { vessel_name: 'Carafe', vessel_weight: 350 },
      { vessel_name: '', vessel_weight: 238 },
      { vessel_name: 'Cup' },
    ];
    const vessels: Vessel[] = [];

    expect(migrate(brews, vessels)).toBe(5);

    expect(vessels.map(({ name, weight }) => [name, weight])).toEqual([
      ['Carafe', 300],
      ['Carafe', 350],
      ['238 g', 238],
      ['Cup', 0],
    ]);
    expect(brews).toEqual([
      { vessel: 'new-0' },
      { vessel: 'new-0' },
      { vessel: 'new-1' },
      { vessel: 'new-2' },
      { vessel: 'new-3' },
    ]);
  });

  it('gives a brew without name and weight no vessel', () => {
    const brews: Brew[] = [{ vessel_name: '', vessel_weight: 0 }];
    const vessels: Vessel[] = [];

    expect(migrate(brews, vessels)).toBe(1);

    expect(vessels).toEqual([]);
    expect(brews).toEqual([{ vessel: '' }]);
  });

  it('takes the stored vessel first, an open one before an archived one', () => {
    const vessels: Vessel[] = [
      { config: { uuid: 'old' }, name: 'Carafe', weight: 300, finished: true },
      { config: { uuid: 'open' }, name: 'Carafe', weight: 300 },
      { config: { uuid: 'later' }, name: 'Carafe', weight: 300 },
    ];
    const brews: Brew[] = [{ vessel_name: 'Carafe', vessel_weight: '300' }];

    migrate(brews, vessels);

    expect(vessels.length).toBe(3);
    expect(brews).toEqual([{ vessel: 'open' }]);
  });

  it('keeps the vessel a brew points at', () => {
    const vessels: Vessel[] = [
      { config: { uuid: 'v1' }, name: 'Cup', weight: 120 },
    ];
    const brews: Brew[] = [
      { vessel: 'v1', vessel_name: 'Other', vessel_weight: 1 },
    ];

    migrate(brews, vessels);

    expect(brews).toEqual([{ vessel: 'v1' }]);
  });

  it('leaves a brew whose vessel is not stored as it is', () => {
    const brews: Brew[] = [{ vessel_name: 'Cup', vessel_weight: 120 }];

    expect(assignVessels(brews, [])).toBe(0);

    expect(brews).toEqual([{ vessel_name: 'Cup', vessel_weight: 120 }]);
  });

  it('changes nothing when it runs again', () => {
    const brews: Brew[] = [
      { vessel_name: 'Carafe', vessel_weight: 300 },
      { vessel: 'gone' },
    ];
    const vessels: Vessel[] = [];
    migrate(brews, vessels);
    const before = structuredClone({ brews, vessels });

    expect(migrate(brews, vessels)).toBe(0);

    expect({ brews, vessels }).toEqual(before);
  });

  it('keeps a weight that is no number of grams, so nothing typed is lost', () => {
    const brews: Brew[] = [
      { vessel_name: 'Cup', vessel_weight: 'ca. 300' },
      { vessel_name: '', vessel_weight: -3 },
    ];
    const vessels: Vessel[] = [];

    expect(migrate(brews, vessels)).toBe(2);

    expect(vessels.map(({ name, weight }) => [name, weight])).toEqual([
      ['Cup', 0],
    ]);
    expect(brews).toEqual([
      { vessel: 'new-0', vessel_weight: 'ca. 300' },
      { vessel: '', vessel_weight: -3 },
    ]);
    expect(migrate(brews, vessels)).toBe(0);
  });

  it('adds no copies for imported brews of vessels that are stored', () => {
    const vessels: Vessel[] = [
      { config: { uuid: 'v1' }, name: 'Carafe', weight: 300 },
      { config: { uuid: 'v2' }, name: '238.5 g', weight: 238.5 },
    ];
    const brews: Brew[] = [
      { vessel_name: 'Carafe', vessel_weight: 300 },
      { vessel_name: '', vessel_weight: '238,5' },
    ];

    migrate(brews, vessels);

    expect(vessels.length).toBe(2);
    expect(brews).toEqual([{ vessel: 'v1' }, { vessel: 'v2' }]);
  });

  it('moves 30,000 brews in one pass in reasonable time', () => {
    const brews: Brew[] = Array.from({ length: 30000 }, (_, index) => ({
      vessel_name: `Vessel ${index % 50}`,
      vessel_weight: String(200 + (index % 50)),
    }));
    const vessels: Vessel[] = [];
    const start = performance.now();

    expect(migrate(brews, vessels)).toBe(30000);

    expect(performance.now() - start).toBeLessThan(1000);
    expect(vessels.length).toBe(50);
    expect(brews[51]).toEqual({ vessel: 'new-1' });
  });
});
