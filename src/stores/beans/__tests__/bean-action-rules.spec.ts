import { Bean } from '../../../classes/bean/bean';
import { Brew } from '../../../classes/brew/brew';
import { BEAN_ACTION } from '../../../enums/beans/beanAction';
import { IBean } from '../../../interfaces/bean/iBean';
import { UIBrewHelper } from '../../../services/uiBrewHelper';
import {
  beanKeys,
  beanMenu,
  BeanRole,
  beanShareMenu,
  detailKeys,
  newShareCode,
  pickRepeatBrew,
  randomShareCode,
} from '../bean-action-rules';

const A = BEAN_ACTION;
const FROZEN_AT = '2026-01-10T10:00:00.000Z';
const THAWED_AT = '2026-02-10T10:00:00.000Z';

/** A bean in stock with a photo, a code and a frozen id. */
function bean(fields: Partial<IBean> = {}): Bean {
  const result = new Bean();
  Object.assign(
    result,
    { frozenId: 'F1', qr_code: 'qr', attachments: ['photo.jpg'] },
    fields,
  );
  return result;
}

const EVERYTHING = { freezeEnabled: true, hasActiveBrews: true, brews: 3 };

/** The roles of the sheet, then of its choice "Share …". */
function roles(
  fields: Partial<IBean>,
  context: Partial<typeof EVERYTHING> = {},
  portion = false,
): BeanRole[] {
  const shown = bean(fields);
  return [
    ...beanMenu(shown, { ...EVERYTHING, ...context, portion }).flat(),
    ...beanShareMenu(shown),
  ].map((entry) => entry.role);
}

describe('bean action rules', () => {
  describe('beanActions', () => {
    it('groups the actions of a bean in stock as the sheet shows them', () => {
      expect(beanMenu(bean(), EVERYTHING)).toEqual([
        [
          {
            role: A.DETAIL,
            translationKey: 'DETAIL_ALL',
            icon: 'list-outline',
          },
          { role: A.EDIT, translationKey: 'EDIT', icon: 'create-outline' },
        ],
        [
          {
            role: 'BREW',
            translationKey: 'BEAN_ACTION_BREW',
            icon: 'beanconqueror-nodo-coffee',
          },
          {
            role: A.REPEAT_LAST_OR_BEST_BREW,
            translationKey: 'REPEAT_LAST_BREW',
            icon: 'repeat-outline',
          },
          {
            role: A.FREEZE,
            translationKey: 'BEAN_ACTION_FREEZE',
            icon: 'beanconqueror-nodo-snowflake',
          },
          {
            role: A.REPEAT,
            translationKey: 'BEAN_ACTION_REBUY',
            icon: 'beanconqueror-nodo-shopping-bag-plus',
          },
          {
            role: A.SHOW_BREWS,
            translationKey: 'BEAN_DETAIL_BREWS',
            icon: 'reorder-three-outline',
            count: 3,
          },
          {
            role: A.PHOTO_GALLERY,
            translationKey: 'POPOVER_BREWS_OPTION_PHOTO_GALLERY',
            icon: 'images-outline',
          },
          {
            role: A.CUPPING,
            translationKey: 'POPOVER_BREWS_OPTION_CUPPING',
            icon: 'beanconqueror-nodo-chart-radar',
          },
          {
            role: A.REFRESH_DATA_FROM_QR_CODE,
            translationKey: 'POPOVER_QR_CODE_REFRESH',
            icon: 'refresh-outline',
          },
          {
            role: 'SHARE_CHOICE',
            translationKey: 'BEAN_ACTION_SHARE',
            icon: 'share-outline',
          },
        ],
        [
          {
            role: A.BEANS_CONSUMED,
            translationKey: 'BEANS_CONSUMED',
            icon: 'archive-outline',
          },
          {
            role: A.DELETE,
            translationKey: 'DELETE',
            icon: 'trash-outline',
            danger: true,
          },
        ],
      ]);
    });

    it('offers sharing as a link, a picture, a code and the frozen id in one choice', () => {
      expect(beanShareMenu(bean())).toEqual([
        {
          role: A.SHARE,
          translationKey: 'SHARE_BEAN_URL',
          icon: 'share-outline',
        },
        {
          role: A.SHARE_IMAGE,
          translationKey: 'SHARE_CARD.MENU',
          icon: 'image-outline',
        },
        {
          role: A.GENERATE_INTERNAL_SHARE_CODE,
          translationKey: 'POPOVER_BEAN_OPTION_GENERATE_INTERNAL_SHARE_CODE',
          icon: 'qr-code-outline',
        },
        {
          role: A.COPY_FROZEN_ID,
          translationKey: 'POPOVER_COPY_FROZEN_ID',
          icon: 'copy-outline',
        },
      ]);
    });

    it('has eleven entries for a usual bean, ten without freezing, at most fourteen', () => {
      const count = (
        fields: Partial<IBean>,
        context: Partial<typeof EVERYTHING> = {},
        portion = false,
      ) =>
        beanMenu(bean(fields), { ...EVERYTHING, ...context, portion }).flat()
          .length;
      const usual = { frozenId: '', qr_code: '', attachments: [] };
      expect(count(usual)).toBe(11);
      expect(count(usual, { freezeEnabled: false })).toBe(10);
      expect(count({})).toBe(13);
      // A frozen portion offers thawing and brewing, and its favourite.
      expect(count({ frozenDate: FROZEN_AT }, {}, true)).toBe(14);
    });

    it('leaves the favourite to the heart, but not on a portion of a bag', () => {
      expect(roles({})).not.toContain(A.TOGGLE_FAVOURITE);
      const portion = beanMenu(bean({ frozenDate: FROZEN_AT }), {
        ...EVERYTHING,
        portion: true,
      });
      expect(portion[1]).toContain({
        role: A.TOGGLE_FAVOURITE,
        translationKey: 'POPOVER_BREWS_OPTION_TOGGLE_FAVOURITE',
        icon: 'heart-outline',
      });
    });

    it('starts the middle with the main action of the bar', () => {
      for (const fields of [
        {},
        { frozenDate: FROZEN_AT },
        { finished: true },
        { frozenDate: FROZEN_AT, finished: true },
        { finished: null },
      ]) {
        for (const freezeEnabled of [true, false]) {
          expect(
            beanMenu(bean(fields), { ...EVERYTHING, freezeEnabled })[1][0].role,
          ).toBe(beanKeys(bean(fields), freezeEnabled)[1].id);
        }
      }
    });

    it('takes an archived bean back first and thaws it in the middle, and brews no archived bean', () => {
      const frozenArchive = beanMenu(
        bean({ frozenDate: FROZEN_AT, finished: true }),
        EVERYTHING,
      );

      expect(
        frozenArchive.map((group) => group.map((entry) => entry.role)),
      ).toEqual([
        [A.DETAIL, A.EDIT],
        [
          A.UNARCHIVE,
          A.UNFREEZE,
          A.REPEAT_LAST_OR_BEST_BREW,
          A.REPEAT,
          A.SHOW_BREWS,
          A.PHOTO_GALLERY,
          A.CUPPING,
          A.REFRESH_DATA_FROM_QR_CODE,
          'SHARE_CHOICE',
        ],
        [A.DELETE],
      ]);
      expect(frozenArchive[1][1]).toEqual({
        role: A.UNFREEZE,
        translationKey: 'BEAN_ACTION_THAW',
        icon: 'beanconqueror-iconoven-thaw',
      });
      expect(frozenArchive[1][0]).toEqual({
        role: A.UNARCHIVE,
        translationKey: 'BEANS_UNARCHIVE',
        icon: 'arrow-undo-outline',
      });
    });

    it('always offers the actions that need nothing', () => {
      expect(
        roles(
          {
            frozenId: '',
            qr_code: '',
            attachments: [],
            finished: undefined,
          },
          { freezeEnabled: false, hasActiveBrews: false, brews: 0 },
        ),
      ).toEqual([
        A.DETAIL,
        A.EDIT,
        'BREW',
        A.REPEAT,
        A.CUPPING,
        'SHARE_CHOICE',
        A.DELETE,
        A.SHARE,
        A.SHARE_IMAGE,
        A.GENERATE_INTERNAL_SHARE_CODE,
      ]);
    });

    interface Offer {
      name: string;
      bean?: Partial<IBean>;
      context?: Partial<typeof EVERYTHING>;
      shown?: BeanRole[];
      hidden?: BeanRole[];
    }
    const offers: Offer[] = [
      {
        name: 'a bean in stock',
        shown: [A.FREEZE, A.BEANS_CONSUMED],
        hidden: [A.UNFREEZE, A.UNARCHIVE],
      },
      {
        name: 'an archived bean',
        bean: { finished: true },
        shown: [A.UNARCHIVE],
        hidden: [A.BEANS_CONSUMED],
      },
      {
        name: 'a bean that is neither archived nor in stock',
        bean: { finished: null },
        hidden: [A.UNARCHIVE, A.BEANS_CONSUMED],
      },
      {
        // Brewed straight from the freezer, as the bean age allows for.
        name: 'a frozen bean',
        bean: { frozenDate: FROZEN_AT },
        shown: [A.UNFREEZE, 'BREW'],
        hidden: [A.FREEZE],
      },
      {
        name: 'an archived bean, also a frozen one',
        bean: { frozenDate: FROZEN_AT, finished: true },
        hidden: ['BREW'],
      },
      {
        name: 'a frozen bean with an empty thaw date',
        bean: { frozenDate: FROZEN_AT, unfrozenDate: '' },
        shown: [A.UNFREEZE],
        hidden: [A.FREEZE],
      },
      {
        name: 'a thawed bean',
        bean: { frozenDate: FROZEN_AT, unfrozenDate: THAWED_AT },
        shown: [A.FREEZE],
        hidden: [A.UNFREEZE],
      },
      {
        name: 'a bean with only a thaw date',
        bean: { frozenDate: undefined, unfrozenDate: THAWED_AT },
        shown: [A.FREEZE],
        hidden: [A.UNFREEZE],
      },
      {
        name: 'a frozen bean when freezing is switched off',
        bean: { frozenDate: FROZEN_AT },
        context: { freezeEnabled: false },
        hidden: [A.FREEZE, A.UNFREEZE],
      },
      {
        name: 'a bean in stock when freezing is switched off',
        context: { freezeEnabled: false },
        hidden: [A.FREEZE, A.UNFREEZE],
      },
      {
        name: 'a bean with a photo',
        shown: [A.PHOTO_GALLERY],
      },
      {
        name: 'a bean without a photo',
        bean: { attachments: [] },
        hidden: [A.PHOTO_GALLERY],
      },
      {
        name: 'a bean with a code',
        shown: [A.REFRESH_DATA_FROM_QR_CODE],
      },
      {
        name: 'a bean with an empty code',
        bean: { qr_code: '' },
        hidden: [A.REFRESH_DATA_FROM_QR_CODE],
      },
      {
        name: 'a bean with a code of null',
        bean: { qr_code: null },
        hidden: [A.REFRESH_DATA_FROM_QR_CODE],
      },
      {
        name: 'a bean with a frozen id',
        shown: [A.COPY_FROZEN_ID],
      },
      {
        name: 'a bean with an empty frozen id',
        bean: { frozenId: '' },
        hidden: [A.COPY_FROZEN_ID],
      },
      {
        name: 'a bean without a frozen id',
        bean: { frozenId: undefined },
        hidden: [A.COPY_FROZEN_ID],
      },
      {
        name: 'a bean with a brew to repeat',
        shown: [A.REPEAT_LAST_OR_BEST_BREW],
      },
      {
        name: 'a bean without a brew to repeat',
        context: { hasActiveBrews: false },
        hidden: [A.REPEAT_LAST_OR_BEST_BREW],
      },
      {
        name: 'a bean without brews',
        context: { brews: 0 },
        hidden: [A.SHOW_BREWS],
      },
    ];
    for (const { name, bean: fields, context, shown, hidden } of offers) {
      it(`offers what fits ${name}`, () => {
        const offered = roles(fields ?? {}, context);

        for (const action of shown ?? []) {
          expect(offered).toContain(action);
        }
        for (const action of hidden ?? []) {
          expect(offered).not.toContain(action);
        }
      });
    }

    it('agrees with Bean on what counts as frozen', () => {
      for (const fields of [
        {},
        { frozenDate: FROZEN_AT },
        { frozenDate: FROZEN_AT, unfrozenDate: '' },
        { frozenDate: FROZEN_AT, unfrozenDate: THAWED_AT },
        { unfrozenDate: THAWED_AT },
      ]) {
        const legacy = bean(fields);

        expect(roles(fields).includes(A.UNFREEZE)).toBe(legacy.isFrozen());
        expect(roles(fields).includes(A.FREEZE)).toBe(!legacy.isFrozen());
      }
    });

    it('fills the heart of a favourite', () => {
      const icon = (favourite: boolean) =>
        beanMenu(bean({ favourite }), { ...EVERYTHING, portion: true })
          .flat()
          .find((entry) => entry.role === A.TOGGLE_FAVOURITE).icon;

      expect(icon(true)).toBe('heart');
      expect(icon(false)).toBe('heart-outline');
      expect(icon(undefined)).toBe('heart-outline');
    });
  });

  describe('beanMenu in the details', () => {
    it('leaves details and editing to the head of the details', () => {
      const groups = beanMenu(bean(), { ...EVERYTHING, inDetail: true });
      const shown = groups.flat().map((entry) => entry.role);
      expect(shown).not.toContain(A.DETAIL);
      expect(shown).not.toContain(A.EDIT);
      expect(groups[0][0].role).toBe('BREW');
      expect(groups.at(-1)?.at(-1)?.role).toBe(A.DELETE);
    });
  });

  describe('beanKeys', () => {
    const keys = (fields: Partial<IBean>, freezeEnabled = true) =>
      beanKeys(bean(fields), freezeEnabled).map((key) => key.id);

    it('offers buying again, brewing in red and editing as a symbol on a bean in stock', () => {
      expect(beanKeys(bean({}), true)).toEqual([
        {
          id: A.REPEAT,
          label: 'BEAN_ACTION_REBUY',
          icon: 'beanconqueror-nodo-shopping-bag-plus',
        },
        { id: 'BREW', label: 'BEAN_ACTION_BREW', primary: true },
        {
          id: A.EDIT,
          label: 'EDIT',
          icon: 'pencil-outline',
          iconOnly: true,
        },
      ]);
    });

    it('offers taking back an archived bean, also a frozen one', () => {
      const back = [A.REPEAT, A.UNARCHIVE, A.EDIT];
      expect(keys({ finished: true })).toEqual(back);
      expect(keys({ finished: true, frozenDate: FROZEN_AT })).toEqual(back);
    });

    it('offers thawing a frozen bean, and brewing when freezing is off', () => {
      const frozen = { frozenDate: FROZEN_AT };
      expect(keys(frozen)).toEqual([A.REPEAT, A.UNFREEZE, A.EDIT]);
      expect(keys(frozen, false)).toEqual([A.REPEAT, 'BREW', A.EDIT]);
    });

    it('buys a bag of portions again and leads to all of them, each of which has its own key', () => {
      const portions = beanKeys(bean({ frozenDate: FROZEN_AT }), true, true);
      expect(portions.map((key) => key.id)).toEqual([A.REPEAT, 'PACKS']);
    });

    it('has a symbol alone only for what the sheet of "…" offers as well', () => {
      const sheet = beanMenu(bean({}), {
        freezeEnabled: true,
        hasActiveBrews: false,
        brews: 0,
      })
        .flat()
        .map((entry) => entry.role);
      for (const key of beanKeys(bean({}), true)) {
        expect(sheet).toContain(key.id);
      }
    });
  });

  describe('detailKeys', () => {
    const roles = (fields: Partial<IBean>, freezeEnabled = true) => {
      const { main, beside } = detailKeys(bean(fields), freezeEnabled);
      return [beside?.role, main.role];
    };

    it('brews with a bean in stock or thawed and buys it again beside it', () => {
      expect(roles({})).toEqual([A.REPEAT, 'BREW']);
      expect(roles({ frozenDate: FROZEN_AT, unfrozenDate: THAWED_AT })).toEqual(
        [A.REPEAT, 'BREW'],
      );
      // Roasted by the user as well.
      const roast = { bean_uuid: 'green' } as IBean['bean_roast_information'];
      expect(roles({ bean_roast_information: roast })).toEqual([
        A.REPEAT,
        'BREW',
      ]);
    });

    it('thaws a frozen bean and brews with it beside that, which is all there is with freezing off', () => {
      expect(roles({ frozenDate: FROZEN_AT })).toEqual(['BREW', A.UNFREEZE]);
      expect(roles({ frozenDate: FROZEN_AT }, false)).toEqual([
        undefined,
        'BREW',
      ]);
    });

    it('only takes an archived bean back, a frozen one as well', () => {
      expect(roles({ finished: true })).toEqual([undefined, A.UNARCHIVE]);
      expect(roles({ finished: true, frozenDate: FROZEN_AT })).toEqual([
        undefined,
        A.UNARCHIVE,
      ]);
    });
  });

  describe('pickRepeatBrew', () => {
    function brew(at: number | undefined, best = false): Brew {
      const result = new Brew();
      result.config.unix_timestamp = at;
      result.best_brew = best;
      return result;
    }

    it('picks nothing without brews', () => {
      expect(pickRepeatBrew([], true)).toBeUndefined();
      expect(pickRepeatBrew([], false)).toBeUndefined();
    });

    it('takes the latest brew and leaves the list as it was', () => {
      const [old, latest, middle] = [brew(100), brew(300), brew(200)];
      const brews = [old, latest, middle];

      const choice = pickRepeatBrew(brews, true);

      expect(choice.latest).toBe(latest);
      expect(choice.best).toBeUndefined();
      expect(brews).toEqual([old, latest, middle]);
    });

    it('takes the first stored of two brews of the same time', () => {
      const [first, second] = [brew(100), brew(100)];

      expect(pickRepeatBrew([first, second], true).latest).toBe(first);
    });

    it('takes the latest of the best brews', () => {
      const [oldBest, latestBest, latest] = [
        brew(100, true),
        brew(200, true),
        brew(300),
      ];

      const choice = pickRepeatBrew([oldBest, latest, latestBest], true);

      expect(choice.latest).toBe(latest);
      expect(choice.best).toBe(latestBest);
    });

    it('names the latest brew as the best one when it is', () => {
      const [old, latestBest] = [brew(100), brew(300, true)];

      const choice = pickRepeatBrew([old, latestBest], true);

      expect(choice.latest).toBe(latestBest);
      expect(choice.best).toBe(latestBest);
    });

    it('names no best brew when best brews are switched off', () => {
      const [best, latest] = [brew(100, true), brew(300)];

      const choice = pickRepeatBrew([best, latest], false);

      expect(choice.latest).toBe(latest);
      expect(choice.best).toBeUndefined();
    });

    it('names no best brew when no brew says it is one', () => {
      const [latest, old] = [brew(300), brew(100)];
      // As a brew stored before there were best brews has it.
      latest.best_brew = undefined;
      old.best_brew = null;

      const choice = pickRepeatBrew([latest, old], true);

      expect(choice.latest).toBe(latest);
      expect(choice.best).toBeUndefined();
    });

    it('orders brews without a timestamp as the lists of brews do', () => {
      const [a, b, c, d] = [
        brew(100),
        brew(undefined, true),
        brew(300, true),
        brew(200),
      ];
      const orders = [
        [a, b, c, d],
        [b, a, d, c],
        [c, d, b, a],
        [d, c, a, b],
        [b, c],
        [c, b],
      ];
      for (const brews of orders) {
        const sorted = UIBrewHelper.sortBrews([...brews]);

        const choice = pickRepeatBrew(brews, true);

        expect(choice.latest).toBe(sorted[0]);
        expect(choice.best).toBe(sorted.find((entry) => entry.best_brew));
      }
    });
  });
});

describe('newShareCode', () => {
  it('draws again until no bean has the code', () => {
    const drawn = ['AAAAAA', 'BBBBBB', 'CCCCCC'];
    const random = jasmine
      .createSpy('random')
      .and.callFake(() => drawn.shift());

    const code = newShareCode(
      [{ internal_share_code: 'AAAAAA' }, { internal_share_code: 'BBBBBB' }],
      random,
    );

    expect(code).toBe('CCCCCC');
    expect(random).toHaveBeenCalledTimes(3);
  });

  it('is six hex digits in upper case', () => {
    for (let i = 0; i < 20; i++) {
      expect(randomShareCode()).toMatch(/^[0-9A-F]{6}$/);
    }
    expect(newShareCode([])).toMatch(/^[0-9A-F]{6}$/);
  });
});
