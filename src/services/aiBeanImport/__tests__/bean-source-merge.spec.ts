import { BEAN_ROASTING_TYPE_ENUM } from '../../../enums/beans/beanRoastingType';
import { BEAN_MIX_ENUM } from '../../../enums/beans/mix';
import { IBeanInformation } from '../../../interfaces/bean/iBeanInformation';
import { emptyOrigin } from '../../../stores/beans/bean-origin-rules';
import { TopLevelFieldsResult } from '../bean-extraction-types';
import {
  BeanSource,
  hasBeanValue,
  mergeBeanSources,
} from '../bean-source-merge';

function source(
  topLevel: Partial<TopLevelFieldsResult> = {},
  origins: Partial<IBeanInformation>[] = [],
  beanMix = BEAN_MIX_ENUM.UNKNOWN,
): BeanSource {
  return {
    topLevel: { name: '', roaster: '', weight: 0, ...topLevel },
    origin: {
      beanMix,
      bean_information: origins.map((one) => ({ ...emptyOrigin(), ...one })),
    },
  };
}

const FULL_LABEL: TopLevelFieldsResult = {
  name: 'Kiambu',
  roaster: 'Nord',
  weight: 250,
  bean_roasting_type: BEAN_ROASTING_TYPE_ENUM.FILTER,
  decaffeinated: false,
  aromatics: 'Plum',
  cupping_points: 86,
  note: 'Short bag note.',
  roastingDate: '2026-12-01',
};
const FULL_PAGE: TopLevelFieldsResult = {
  name: 'Kiambu AA Lot 3',
  roaster: 'Nord Coffee GmbH',
  weight: 1000,
  bean_roasting_type: BEAN_ROASTING_TYPE_ENUM.ESPRESSO,
  decaffeinated: true,
  aromatics: 'Plum, Lime',
  cupping_points: 87.5,
  note: 'Longer story from the product page.',
  roastingDate: '2026-12-20',
};

describe('mergeBeanSources', () => {
  it('takes bag details from the label, coffee details from the page', () => {
    expect(
      mergeBeanSources(source(FULL_LABEL), source(FULL_PAGE)).topLevel,
    ).toEqual({
      ...FULL_LABEL,
      name: 'Kiambu AA Lot 3',
      roaster: 'Nord Coffee GmbH',
      aromatics: 'Plum, Lime',
      cupping_points: 87.5,
      note: 'Longer story from the product page.',
    });
  });

  it('fills what the label leaves open, but never the roast date', () => {
    const label = source({
      bean_roasting_type: BEAN_ROASTING_TYPE_ENUM.UNKNOWN,
    });

    expect(mergeBeanSources(label, source(FULL_PAGE)).topLevel).toEqual({
      ...FULL_PAGE,
      roastingDate: undefined,
    });
  });

  it('keeps what only the label says', () => {
    const label = source(
      FULL_LABEL,
      [{ country: 'Kenya' }],
      BEAN_MIX_ENUM.SINGLE_ORIGIN,
    );

    expect(mergeBeanSources(label, source())).toEqual(label);
  });

  it('takes a single origin from the page, completed from the label', () => {
    const { origin } = mergeBeanSources(
      source({}, [{ country: 'Kenia', farm: 'Karatu' }], BEAN_MIX_ENUM.BLEND),
      source(
        {},
        [{ country: 'Kenya', elevation: '1800 MASL' }],
        BEAN_MIX_ENUM.SINGLE_ORIGIN,
      ),
    );

    expect(origin).toEqual({
      beanMix: BEAN_MIX_ENUM.SINGLE_ORIGIN,
      bean_information: [
        {
          ...emptyOrigin(),
          country: 'Kenya',
          farm: 'Karatu',
          elevation: '1800 MASL',
        },
      ],
    });
  });

  it('takes the origin of a page about one over several read from the label', () => {
    const label = source(
      {},
      [{ country: 'Kenya', percentage: 60 }, { region: 'Kiambu' }],
      BEAN_MIX_ENUM.BLEND,
    );
    const page = source(
      {},
      [{ country: 'Kenya', variety: 'SL28', farm: 'Karatu' }, {}],
      BEAN_MIX_ENUM.SINGLE_ORIGIN,
    );

    expect(mergeBeanSources(label, page).origin).toEqual({
      beanMix: BEAN_MIX_ENUM.SINGLE_ORIGIN,
      bean_information: [page.origin.bean_information[0]],
    });
  });

  it('completes each origin of a blend from the one of its country', () => {
    const label = source({}, [
      { country: 'Brasilien', region: 'Cerrado', percentage: 60 },
      { country: 'ÄTHIOPIEN ', region: 'Sidamo', percentage: 40 },
    ]);
    const page = source({}, [
      { country: 'Äthiopien', region: 'Sidama', processing: 'Washed' },
      { country: 'Brasilien' },
    ]);

    expect(mergeBeanSources(label, page).origin.bean_information).toEqual([
      {
        ...emptyOrigin(),
        country: 'Äthiopien',
        region: 'Sidama',
        processing: 'Washed',
        percentage: 40,
      },
      {
        ...emptyOrigin(),
        country: 'Brasilien',
        region: 'Cerrado',
        percentage: 60,
      },
    ]);
  });

  const unpaired: [string, string[], string[]][] = [
    ['twice in the label', ['Brazil', 'Brazil'], ['Brazil', 'India']],
    ['twice on the page', ['Brazil', 'India'], ['Brazil', 'Brazil']],
    ['only on the page', ['Brazil', 'India'], ['Brazil', 'Peru']],
    ['more on the page', ['Brazil', 'India'], ['Brazil', 'India', 'Peru']],
    ['missing once in both', ['Brazil', ''], ['Brazil', '']],
  ];
  for (const [where, bag, shop] of unpaired) {
    it(`never mixes the origins of a blend with a country ${where}`, () => {
      const label = source(
        {},
        bag.map((country) => ({ country, farm: 'Bag', percentage: 50 })),
      );
      const page = source(
        {},
        shop.map((country) => ({ country, region: 'Shop' })),
      );

      expect(mergeBeanSources(label, page).origin.bean_information).toEqual(
        page.origin.bean_information,
      );
    });
  }

  it('keeps the blend of the label where the page names fewer origins', () => {
    const label = source({}, [{ country: 'Brazil' }, { country: 'India' }]);
    const page = source({}, [{ country: 'Brazil' }, {}]);

    expect(mergeBeanSources(label, page).origin.bean_information).toEqual(
      label.origin.bean_information,
    );
  });
});

describe('hasBeanValue', () => {
  const said: [string, BeanSource][] = [
    ['a name', source({ name: 'Kiambu' })],
    ['a roaster', source({ roaster: 'Nord' })],
    ['a weight', source({ weight: 250 })],
    ['aromas', source({ aromatics: 'Plum' })],
    ['cupping points', source({ cupping_points: 86 })],
    ['a note', source({ note: 'Grown high up.' })],
    ['an origin', source({}, [{}, { region: 'Kiambu' }])],
  ];
  for (const [what, one] of said) {
    it(`is given with ${what} alone`, () => {
      expect(hasBeanValue(one)).toBeTrue();
    });
  }

  it('is not given with what any page of a shop can say', () => {
    const empty = source(
      {
        bean_roasting_type: BEAN_ROASTING_TYPE_ENUM.ESPRESSO,
        decaffeinated: false,
        cupping_points: 0,
        roastingDate: '2026-12-20',
      },
      [{}],
      BEAN_MIX_ENUM.SINGLE_ORIGIN,
    );

    expect(hasBeanValue(empty)).toBeFalse();
  });
});
