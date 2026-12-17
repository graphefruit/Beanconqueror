import { BEAN_MIX_ENUM } from '../../../enums/beans/mix';
import { IBeanInformation } from '../../../interfaces/bean/iBeanInformation';
import {
  addedOrigin,
  emptyOrigin,
  mixChange,
  offerBlendText,
  originRemoveQuestion,
  originSharesText,
  originSummary,
  sharesOff,
} from '../bean-origin-rules';

/** Says the key and its values, as a test reads it. */
const t = (key: string, params?: object): string =>
  params ? `${key} ${JSON.stringify(params)}` : key;

function origin(values: Partial<IBeanInformation>): IBeanInformation {
  return { ...emptyOrigin(), ...values };
}

const brazil = origin({ country: 'Brasilien', percentage: 60 });
const india = origin({ country: 'Indien', variety: 'Robusta', percentage: 30 });

describe('bean origin rules', () => {
  describe('mixChange', () => {
    it('keeps all origins of a blend', () => {
      expect(mixChange(BEAN_MIX_ENUM.BLEND, [brazil, india])).toEqual({
        kind: 'apply',
        origins: [brazil, india],
      });
      // Stored with the key of the mix instead of its name.
      expect(mixChange('BLEND', [brazil, india]).kind).toBe('apply');
    });

    for (const mix of [BEAN_MIX_ENUM.SINGLE_ORIGIN, BEAN_MIX_ENUM.UNKNOWN]) {
      it(`asks before ${mix} removes an origin with values`, () => {
        expect(mixChange(mix, [brazil, india])).toEqual({
          kind: 'confirm',
          origins: [brazil],
          removed: [india],
        });
      });
    }

    it('drops empty origins without asking', () => {
      expect(
        mixChange(BEAN_MIX_ENUM.SINGLE_ORIGIN, [brazil, emptyOrigin(), null]),
      ).toEqual({ kind: 'apply', origins: [brazil] });
    });

    it('names only the origins with values among those that go', () => {
      const change = mixChange(BEAN_MIX_ENUM.SINGLE_ORIGIN, [
        brazil,
        emptyOrigin(),
        india,
      ]);

      expect(change.kind === 'confirm' && change.removed).toEqual([india]);
    });

    it('keeps the first origin with values, not an empty first one', () => {
      expect(
        mixChange(BEAN_MIX_ENUM.SINGLE_ORIGIN, [emptyOrigin(), india]),
      ).toEqual({ kind: 'apply', origins: [india] });
      expect(
        mixChange(BEAN_MIX_ENUM.SINGLE_ORIGIN, [null, brazil, india]),
      ).toEqual({ kind: 'confirm', origins: [brazil], removed: [india] });
    });

    it('changes nothing for one origin or none', () => {
      expect(mixChange(BEAN_MIX_ENUM.SINGLE_ORIGIN, [brazil])).toEqual({
        kind: 'apply',
        origins: [brazil],
      });
      expect(mixChange(BEAN_MIX_ENUM.UNKNOWN, [])).toEqual({
        kind: 'apply',
        origins: [],
      });
    });
  });

  describe('originRemoveQuestion', () => {
    it('counts and names the origins that would go', () => {
      expect(originRemoveQuestion([india], 'de', t)).toEqual({
        question: 'BEAN_ORIGIN_REMOVE_QUESTION_ONE {"count":1}',
        names: ['Indien ·\u00a0Robusta'],
      });
      expect(originRemoveQuestion([india, brazil], 'en', t).question).toBe(
        'BEAN_ORIGIN_REMOVE_QUESTION_OTHER {"count":2}',
      );
    });
  });

  describe('originSummary', () => {
    it('joins the values given, legacy numbers and gaps left out', () => {
      expect(
        originSummary(
          origin({
            country: 'Brasilien',
            region: '',
            variety: 'Bourbon',
            processing: 'natural',
          }),
        ),
      ).toBe('Brasilien ·\u00a0Bourbon ·\u00a0natural');
      const legacy: unknown = { country: 7 };
      expect(originSummary(legacy as IBeanInformation)).toBe('');
    });
  });

  describe('originSharesText', () => {
    it('says what is missing to 100 %', () => {
      expect(
        originSharesText(BEAN_MIX_ENUM.BLEND, [brazil, india], 'de', t),
      ).toBe(
        'BEAN_ORIGIN_SHARES {"sum":"90"} · BEAN_ORIGIN_SHARES_MISSING {"share":"10"}',
      );
    });

    it('says what is too much', () => {
      const over = origin({ country: 'Kolumbien', percentage: 20.5 });

      expect(
        originSharesText(BEAN_MIX_ENUM.BLEND, [brazil, india, over], 'de', t),
      ).toBe(
        'BEAN_ORIGIN_SHARES {"sum":"110,5"} · BEAN_ORIGIN_SHARES_OVER {"share":"10,5"}',
      );
    });

    it('counts the origins without share once the shares are whole', () => {
      const stored = [
        origin({ country: 'Brasilien', percentage: 100 }),
        origin({ country: 'Kolumbien' }),
        origin({ country: 'Indien' }),
      ];

      expect(originSharesText(BEAN_MIX_ENUM.BLEND, stored, 'de', t)).toBe(
        'BEAN_ORIGIN_SHARES {"sum":"100"} · BEAN_ORIGIN_WITHOUT_SHARE_OTHER {"count":2}',
      );
    });

    it('takes thirds as whole', () => {
      const thirds = [33.3, 33.3, 33.4].map((percentage) =>
        origin({ percentage }),
      );

      expect(originSharesText(BEAN_MIX_ENUM.BLEND, thirds, 'en', t)).toBe(
        'BEAN_ORIGIN_SHARES {"sum":"100"}',
      );
    });

    it('says nothing before the first share, or for no blend', () => {
      expect(
        originSharesText(
          BEAN_MIX_ENUM.BLEND,
          [origin({}), origin({})],
          'de',
          t,
        ),
      ).toBeUndefined();
      expect(
        originSharesText(BEAN_MIX_ENUM.SINGLE_ORIGIN, [brazil, india], 'de', t),
      ).toBeUndefined();
    });

    it('reads a share stored as text', () => {
      const legacy = [
        { percentage: '50' },
        { percentage: '12,5' },
        { percentage: 'x' },
        { percentage: null },
      ] as unknown as IBeanInformation[];

      expect(originSharesText('BLEND', legacy, 'de', t)).toBe(
        'BEAN_ORIGIN_SHARES {"sum":"62,5"} · BEAN_ORIGIN_SHARES_MISSING {"share":"37,5"}',
      );
    });
  });

  describe('addedOrigin', () => {
    it('takes the share still missing', () => {
      expect(addedOrigin([brazil, india])).toEqual(origin({ percentage: 10 }));
      expect(
        addedOrigin([
          origin({ percentage: 33.3 }),
          origin({ percentage: 33.3 }),
        ]).percentage,
      ).toBe(33.4);
    });

    it('takes no share before the first or once they are whole', () => {
      expect(addedOrigin([origin({})]).percentage).toBe(0);
      expect(
        addedOrigin([brazil, india, origin({ percentage: 20 })]).percentage,
      ).toBe(0);
    });
  });

  describe('offerBlendText', () => {
    const two = [
      origin({ country: 'Ethiopia' }),
      origin({ country: 'Ethiopia' }),
    ];

    it('asks a bean with several origins and no blend to be kept as one', () => {
      expect(offerBlendText(BEAN_MIX_ENUM.UNKNOWN, two, 'de', t)).toBe(
        'BEAN_ORIGIN_OFFER_BLEND_OTHER {"count":2}',
      );
      expect(offerBlendText(undefined, two, 'de', t)).toBe(
        'BEAN_ORIGIN_OFFER_BLEND_OTHER {"count":2}',
      );
    });

    it('asks nothing of a blend or of one origin', () => {
      expect(offerBlendText(BEAN_MIX_ENUM.BLEND, two, 'de', t)).toBeUndefined();
      expect(
        offerBlendText(BEAN_MIX_ENUM.SINGLE_ORIGIN, [two[0]], 'de', t),
      ).toBeUndefined();
    });
  });

  it('marks the shares of a blend that do not make 100 %', () => {
    const at = (percentage: number) => ({ percentage });
    expect(sharesOff('BLEND', [at(60), at(30)])).toBeTrue();
    expect(sharesOff('BLEND', [at(60), at(50)])).toBeTrue();
    expect(sharesOff('BLEND', [at(33.3), at(33.3), at(33.4)])).toBeFalse();
    expect(sharesOff('BLEND', [at(100), at(0)])).toBeFalse();
    expect(sharesOff('BLEND', [at(0), at(0)])).toBeFalse();
    expect(sharesOff('SINGLE_ORIGIN', [at(60)])).toBeFalse();
  });
});
