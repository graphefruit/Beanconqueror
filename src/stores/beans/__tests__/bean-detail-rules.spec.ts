import {
  BeanDetailFacts,
  beanDetailGroups,
  beanDetailHead,
  BeanDetailKey,
} from '../bean-detail-rules';

function facts(values: Partial<BeanDetailFacts> = {}): BeanDetailFacts {
  return {
    freezing: true,
    selfRoasted: false,
    varieties: 'one',
    has: () => true,
    ...values,
  };
}

function keysOf(id: string, bean = facts()): readonly BeanDetailKey[] {
  return beanDetailGroups(bean).find((group) => group.id === id)?.keys ?? [];
}

describe('beanDetailGroups', () => {
  it('shows the values in topical groups, in a fixed order', () => {
    expect(
      beanDetailGroups(facts({ selfRoasted: true })).map((group) => group.id),
    ).toEqual([
      'freshness',
      'roast',
      'roastLog',
      'origin',
      'purchase',
      'tasting',
      'note',
      'photos',
    ]);
  });

  it('dates the bean under freshness, frozen or not', () => {
    expect(keysOf('freshness')).toEqual([
      'roastingDate',
      'age',
      'bestDate',
      'openDate',
      'frozenDate',
      'unfrozenDate',
      'frozenId',
      'frozenStorageType',
      'frozenNote',
    ]);
  });

  it('shows nothing of freezing while freezing is switched off', () => {
    expect(keysOf('freshness', facts({ freezing: false }))).toEqual([
      'roastingDate',
      'age',
      'bestDate',
      'openDate',
    ]);
  });

  it('puts degree, roast, roast type, mix and decaf under the roast', () => {
    expect(keysOf('roast')).toEqual([
      'roast_range',
      'roast',
      'bean_roasting_type',
      'beanMix',
      'decaffeinated',
    ]);
  });

  it('shows the roast log only for a bean roasted by the user', () => {
    expect(keysOf('roastLog')).toEqual([]);
    expect(keysOf('roastLog', facts({ selfRoasted: true }))).toEqual([
      'roaster_machine',
      'green_bean_weight',
      'weight_after',
      'weight_loss',
      'roast_length',
      'first_crack',
      'second_crack',
      'drop_temperature',
      'outside_temperature',
      'humidity',
    ]);
  });

  it('shows the origin of one variety value by value', () => {
    expect(keysOf('origin')).toEqual([
      'country',
      'region',
      'farm',
      'farmer',
      'elevation',
      'variety',
      'processing',
      'harvest_time',
      'certification',
      'percentage',
      'purchasing_price',
      'fob_price',
    ]);
  });

  it('shows each variety of a blend as a line with its share', () => {
    expect(keysOf('origin', facts({ varieties: 'several' }))).toEqual([
      'varieties',
    ]);
  });

  it('shows no origin without varieties', () => {
    expect(keysOf('origin', facts({ varieties: 'none' }))).toEqual([]);
  });

  it('puts cost, buy date, weight, website, EAN and CO₂ under the purchase', () => {
    expect(keysOf('purchase')).toEqual([
      'cost',
      'buyDate',
      'weight',
      'url',
      'ean_article_number',
      'co2e_kg',
    ]);
  });

  it('puts the aromas and points of the roaster, then the own cupping under tasting', () => {
    expect(keysOf('tasting')).toEqual([
      'aromatics',
      'cupping_points',
      'flavors',
      'cupping',
      'cupping_note',
    ]);
  });

  it('shows a stored value also with its field switched off in the form', () => {
    expect(keysOf('purchase')).toContain('co2e_kg');
    expect(keysOf('origin')).toContain('farm');
    expect(keysOf('freshness')).toContain('age');
  });

  it('leaves out values the bean lacks and groups left empty', () => {
    const filled = new Set<BeanDetailKey>(['roastingDate', 'age', 'note']);
    expect(beanDetailGroups(facts({ has: (key) => filled.has(key) }))).toEqual([
      { id: 'freshness', keys: ['roastingDate', 'age'] },
      { id: 'note', keys: ['note'] },
    ]);
  });
});

describe('beanDetailHead', () => {
  const bean = {
    roaster: 'The Barn',
    finished: false,
    frozenDate: '',
    unfrozenDate: '',
    decaffeinated: true,
    attachments: ['photo.jpg'],
    bean_roast_information: { bean_uuid: '' },
  };
  const on = { roaster: true, attachments: true };

  it('names the roaster, also of a frozen bean, and its state', () => {
    expect(beanDetailHead(bean, on, true).parts).toEqual([
      { text: 'The Barn' },
    ]);
    expect(
      beanDetailHead({ ...bean, frozenDate: '2026-01-01' }, on, true).parts,
    ).toEqual([{ key: 'FROZEN_BEANS' }, { text: 'The Barn' }]);
    expect(
      beanDetailHead(
        {
          ...bean,
          finished: true,
          frozenDate: '2026-01-01',
          unfrozenDate: '2026-02-01',
        },
        on,
        true,
      ).parts,
    ).toEqual([
      { key: 'ARCHIVED' },
      { key: 'BEAN_CARD_THAWED' },
      { text: 'The Barn' },
    ]);
  });

  it('names a bean the user roasted as such', () => {
    expect(
      beanDetailHead(
        { ...bean, bean_roast_information: { bean_uuid: 'green' } },
        on,
        true,
      ).parts,
    ).toEqual([{ key: 'A11Y.SELF_ROASTED' }]);
  });

  it('leaves out what is switched off, and decaf, which its group names', () => {
    const frozen = { ...bean, frozenDate: '2026-01-01' };
    const head = beanDetailHead(
      frozen,
      { roaster: false, attachments: false },
      false,
    );
    expect(head.parts).toEqual([]);
    expect(head.photo).toBeFalse();
    expect(beanDetailHead(frozen, on, true).photo).toBeTrue();
    expect(
      beanDetailHead({ ...bean, attachments: [] }, on, true).photo,
    ).toBeFalse();
  });
});
