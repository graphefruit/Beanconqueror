import moment from 'moment';

import de from '../../../assets/i18n/de.json';
import en from '../../../assets/i18n/en.json';
import { Bean } from '../../../classes/bean/bean';
import type { IBean } from '../../../interfaces/bean/iBean';
import { fileTranslator } from '../../../test-utils/translator';
import {
  beanChoiceRow,
  beanChoices,
  BeanOffer,
  ChoiceWords,
  noBeanOnOffer,
  offeredBeans,
  openFromStart,
} from '../bean-choice-rules';
import type { BeanUsage } from '../bean-usage.store';

const NOW = moment('2026-12-24T09:41').valueOf();
const daysAgo = (days: number) =>
  moment(NOW).subtract(days, 'days').toISOString();

function bean(uuid: string, fields: Partial<IBean> = {}): IBean {
  const stored = Object.assign(new Bean(), { name: uuid }, fields);
  stored.config.uuid = uuid;
  return JSON.parse(JSON.stringify(stored)) as IBean;
}

const FROZEN = { frozenDate: daysAgo(90), frozenId: 'A3F9K2' };

const kiambu = bean('Kiambu');
const daterra = bean('Daterra');
const portion = bean('Portion', FROZEN);
const thawed = bean('Thawed', { ...FROZEN, unfrozenDate: daysAgo(3) });
const empty = bean('Empty', { finished: true });
const ALL = [kiambu, portion, daterra, empty, thawed];

const OFFER: BeanOffer = {
  chosen: [],
  excluded: [],
  withFrozen: true,
  withArchive: false,
};
const names = (beans: readonly IBean[]) => beans.map(({ name }) => name);
const offered = (changes: Partial<BeanOffer>) =>
  names(offeredBeans(ALL, { ...OFFER, ...changes }));

describe('the beans that a chooser offers', () => {
  it('are those that are not archived', () => {
    expect(offered({})).toEqual(['Kiambu', 'Portion', 'Daterra', 'Thawed']);
  });

  it('are the archived ones as well where these are asked for', () => {
    expect(offered({ withArchive: true })).toEqual(names(ALL));
  });

  it('are no frozen ones where the app does not freeze', () => {
    expect(offered({ withFrozen: false })).toEqual([
      'Kiambu',
      'Daterra',
      'Thawed',
    ]);
  });

  it('are not the others of a blend', () => {
    expect(offered({ excluded: ['Kiambu', 'Portion'] })).toEqual([
      'Daterra',
      'Thawed',
    ]);
  });

  it('always hold the chosen one, in whatever state it is by now', () => {
    expect(offered({ chosen: ['Empty'] })).toContain('Empty');
    expect(offered({ chosen: ['Portion'], withFrozen: false })).toContain(
      'Portion',
    );
  });
});

describe('a chooser without a bean', () => {
  const t = fileTranslator(de);
  const why = (beans: readonly IBean[], excluded: readonly string[] = []) =>
    t(noBeanOnOffer(beans, excluded));

  it('says that there is none yet', () => {
    expect(why([])).toBe('Noch keine Bohnen.');
  });

  it('says that the brew has them all already', () => {
    expect(why([kiambu, empty], ['Kiambu', 'Empty'])).toBe(
      'Alle deine Bohnen sind schon in dieser Brühung.',
    );
  });

  it('says that no other is in stock where one is left that it does not offer', () => {
    expect(why([kiambu, empty], ['Kiambu'])).toBe(
      'Keine weitere Bohne vorrätig.',
    );
    expect(why([portion])).toBe('Keine weitere Bohne vorrätig.');
  });
});

describe('the groups of a chooser of beans', () => {
  const groups = (chosen: readonly string[] = []) => {
    const { open, frozen, archive } = beanChoices(ALL, chosen);
    return {
      open: names(open),
      frozen: names(frozen),
      archive: names(archive),
    };
  };

  it('go by the state of a bean and keep the order of the list', () => {
    expect(groups()).toEqual({
      open: ['Kiambu', 'Daterra', 'Thawed'],
      frozen: ['Portion'],
      archive: ['Empty'],
    });
  });

  it('put a chosen bean from the archive before those in stock, so nobody has to look for it', () => {
    expect(groups(['Empty'])).toEqual({
      open: ['Empty', 'Kiambu', 'Daterra', 'Thawed'],
      frozen: ['Portion'],
      archive: [],
    });
  });

  it('leave a chosen bean at its place otherwise', () => {
    expect(groups(['Daterra', 'Portion'])).toEqual(groups());
  });

  const startsOpen = (beans: readonly IBean[], chosen: readonly string[]) =>
    openFromStart(beanChoices(beans, chosen), chosen);

  it('are folded at first, but for the beans in stock', () => {
    expect(startsOpen(ALL, ['Kiambu'])).toEqual([]);
  });

  it('open the frozen ones where the chosen bean is one of them', () => {
    expect(startsOpen(ALL, ['Portion'])).toEqual(['frozen']);
  });

  it('open the frozen ones where nothing else is left', () => {
    expect(startsOpen([portion, empty], [])).toEqual(['frozen']);
    expect(startsOpen([empty], [])).toEqual([]);
  });
});

describe('a bean in a chooser', () => {
  const words = (file: object, language: string): ChoiceWords => ({
    t: fileTranslator(file),
    language,
    at: NOW,
    day: (stored) => moment(stored).format('D.M.'),
  });
  const GERMAN = words(de, 'de');
  const used = (grams: number): BeanUsage => ({
    brews: 1,
    grams,
    lastBrewAt: NOW / 1000,
  });
  const rowOf = (
    fields: Partial<IBean>,
    { usage, isApart = false, language = GERMAN } = {} as {
      usage?: BeanUsage;
      isApart?: boolean;
      language?: ChoiceWords;
    },
  ) => beanChoiceRow(bean('Kiambu AA', fields), usage, language, isApart);
  /** Its parts as a line; a "!" is said in red. */
  const lineOf = (...asked: Parameters<typeof rowOf>) =>
    rowOf(...asked)
      .parts.map(({ text, tone }) => (tone === 'low' ? `${text}!` : text))
      .join(' · ')
      .replaceAll('\u00a0', ' ');

  const NORD = {
    roaster: 'Rösterei Nord',
    weight: 250,
    roastingDate: daysAgo(14),
  };

  it('says what is left of it, how old its roast is and who roasted it', () => {
    expect(lineOf(NORD, { usage: used(72) })).toBe(
      'noch 178 g · 14 Tage alt · Rösterei Nord',
    );
    expect(lineOf(NORD, { usage: used(72), language: words(en, 'en') })).toBe(
      '178 g left · 14 days old · Rösterei Nord',
    );
  });

  it('says in red that it is almost empty', () => {
    expect(lineOf(NORD, { usage: used(236) })).toBe(
      'noch 14 g · fast leer! · 14 Tage alt · Rösterei Nord',
    );
  });

  it('says once that nothing is left', () => {
    expect(lineOf(NORD, { usage: used(250) })).toBe(
      'leer! · 14 Tage alt · Rösterei Nord',
    );
  });

  it('leaves out what nobody has entered', () => {
    expect(lineOf({ ...NORD, weight: 0 })).toBe('14 Tage alt · Rösterei Nord');
    expect(lineOf({ ...NORD, roastingDate: '', roaster: '' })).toBe(
      'noch 250 g',
    );
  });

  it('says that there is no roasting date where it knows nothing at all', () => {
    expect(lineOf({ weight: 0 })).toBe('ohne Röstdatum');
  });

  it('is one of your own roasts', () => {
    expect(
      lineOf({
        ...NORD,
        bean_roast_information: { bean_uuid: 'green' } as never,
      }),
    ).toBe('noch 250 g · 14 Tage alt · Selbst geröstet');
  });

  it('is told apart from the other portions of its bag by what stands on its tin', () => {
    const frozen = { ...NORD, ...FROZEN, roastingDate: daysAgo(104) };

    expect(lineOf({ ...frozen, weight: 60 })).toBe(
      'A3F9K2 · noch 60 g · 15 Tage alt · Rösterei Nord',
    );
  });

  it('says that it is thawed, and which one it was', () => {
    expect(
      lineOf({
        ...NORD,
        ...FROZEN,
        roastingDate: daysAgo(100),
        unfrozenDate: daysAgo(3),
      }),
    ).toBe('Aufgetaut · A3F9K2 · noch 250 g · 13 Tage alt · Rösterei Nord');
  });

  it('from the archive has a day in the place of an age, and no rest that anybody could take', () => {
    expect(lineOf({ ...NORD, finished: true }, { usage: used(248) })).toBe(
      'geröstet 10.12. · Rösterei Nord',
    );
  });

  it('from the archive says so where it stands among the others', () => {
    expect(lineOf({ ...NORD, finished: true }, { isApart: true })).toBe(
      'Archiviert · geröstet 10.12. · Rösterei Nord',
    );
  });

  it('is read out in one piece', () => {
    expect(
      rowOf(NORD, { usage: used(236) }).said.replaceAll('\u00a0', ' '),
    ).toBe('Kiambu AA, noch 14 g, fast leer, 14 Tage alt, Rösterei Nord');
  });

  it('shows its first photo, and else the colour of its roast', () => {
    const pictured = rowOf({ attachments: ['bag.jpg', 'back.jpg'] });
    expect(pictured.photo).toBe('bag.jpg');
    expect(rowOf({ roast_range: 3.5 }).roast).toBe(3.5);
    expect(rowOf({}).photo).toBeUndefined();
  });

  it('is read as older apps have stored it', () => {
    const old = {
      name: 1886,
      roaster: null,
      roast_range: undefined,
      attachments: undefined,
      weight: 250,
      config: { uuid: 'old' },
    } as unknown as IBean;

    const row = beanChoiceRow(old, undefined, GERMAN);

    expect(row.name).toBe('1886');
    expect(row.roast).toBe(0);
    expect(row.said.replaceAll('\u00a0', ' ')).toBe('1886, noch 250 g');
  });
});
