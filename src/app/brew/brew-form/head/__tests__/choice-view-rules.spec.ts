import type { BeanLine } from '../../../../../stores/brews/bean-line-rules';
import type { ChosenView } from '../../plate/chosen-view';
import {
  beanRow,
  methodRow,
  millRow,
  missingText,
  type MillFacts,
} from '../choice-view-rules';

/** Keys as they are, with what goes in. */
const t = (key: string, params?: object) =>
  params ? `${key} ${Object.values(params).join(' ')}` : key;

const KIAMBU: BeanLine = {
  bean: 'kiambu',
  name: 'Kiambu AA',
  apart: '',
  roast: 2,
  rest: { text: '178 g left', short: '178 g' },
  isLow: false,
  age: '14 days old',
  ageShort: '14 days',
};
const ALONE = { at: 0, count: 1, isAnyThere: true };

describe('the row of a bean', () => {
  const notes = (line: Partial<BeanLine>) =>
    beanRow({ ...KIAMBU, ...line }, ALONE, t).notes;

  it('has what is left and its age, and of several which one it is', () => {
    expect(notes({})).toEqual([{ text: '178 g' }, { text: '14 days' }]);
    expect(notes({ rest: undefined })).toEqual([{ text: '14 days old' }]);
    expect(notes({ rest: undefined, age: undefined })).toEqual([]);
    expect(beanRow(KIAMBU, ALONE, t).sort).toBe('BEAN_DETAIL_TITLE');
    expect(beanRow(KIAMBU, { ...ALONE, at: 1, count: 2 }, t).sort).toBe(
      'BREW_HEAD.BEAN_OF 2 2',
    );
  });

  it('says that little is left, and alone what is not enough', () => {
    expect(notes({ isLow: true })[0]).toEqual({
      text: '178 g, BREW_BEAN_LINE.ALMOST_EMPTY',
      tone: 'low',
    });
    expect(
      notes({ isLow: true, rest: { text: 'empty', short: 'empty' } })[0],
    ).toEqual({ text: 'empty', tone: 'low' });
    expect(notes({ isLow: true, tooMuch: 'only 14 g left' })).toEqual([
      { text: 'only 14 g left', tone: 'warn' },
    ]);
  });

  it('has no degree of roast over a photo', () => {
    expect(beanRow(KIAMBU, ALONE, t).roast).toBe(2);
    const withPhoto = beanRow({ ...KIAMBU, photo: 'a.jpg' }, ALONE, t);
    expect([withPhoto.roast, withPhoto.picture.photo]).toEqual([0, 'a.jpg']);
  });
});

describe('the row of what is missing', () => {
  it('leads to the choice, or to the form where there is none yet', () => {
    const gone = { ...KIAMBU, bean: '' };
    const states = [true, false].map((isAnyThere) => {
      const { name, state, notes } = beanRow(gone, { ...ALONE, isAnyThere }, t);
      return [name, state, notes[0].text];
    });
    expect(states).toEqual([
      ['BREW_HEAD.CHOOSE_BEAN', 'missing', 'BREW_HEAD.NOT_CHOSEN'],
      ['BREW_HEAD.ADD_BEAN', 'noneYet', 'BREW_HEAD.NONE_YET'],
    ]);
    expect(methodRow(undefined, { isAnyThere: true, style: '' }, t).name).toBe(
      'BREW_HEAD.CHOOSE_METHOD',
    );
    expect(missingText('mill', true)).toBe('BREW_HEAD.CHOOSE_MILL_FIRST');
    expect(missingText('mill', false)).toBe('BREW_HEAD.ADD_MILL_FIRST');
  });
});

describe('the row of method and grinder', () => {
  const NICHE: ChosenView = { name: 'Niche', picture: { icon: 'mill' } };
  const FACTS: MillFacts = { isAnyThere: true, isBuiltIn: true, isNew: false };
  const note = (chosen: ChosenView, facts: Partial<MillFacts>) =>
    millRow(chosen, { ...FACTS, ...facts }, t).notes.map(({ text }) => text);

  it('has the style, and how the machine stands', () => {
    const style = 'PREPARATION_STYLE_ESPRESSO';
    const machine = { state: 'connecting', isBusy: true, isThere: false };
    expect(
      methodRow(NICHE, { isAnyThere: true, style, machine }, t).notes,
    ).toEqual([{ text: style }, { text: 'connecting', isBusy: true }]);
    expect(methodRow(NICHE, { isAnyThere: true, style }, t).notes).toEqual([
      { text: style },
    ]);
  });

  it('has the last grind size, and says of a new pair that it is one', () => {
    expect(note(NICHE, { lastGrind: '14,5' })).toEqual([
      'BREW_HEAD.LAST_GRIND 14,5',
    ]);
    expect(note(NICHE, { isNew: true })).toEqual(['BREW_HEAD.NEVER_WITH_BEAN']);
    // It was used, but nobody has noted down how.
    expect(note(NICHE, {})).toEqual([]);
  });

  it('names one of several burrs, and whether it is in the grinder', () => {
    const withBurrs = { ...NICHE, detail: 'SSP' };
    expect(note(withBurrs, { lastGrind: '14' })).toEqual([
      'BREW_HEAD.BUILT_IN SSP',
    ]);
    expect(note(withBurrs, { isBuiltIn: false })).toEqual([
      'BREW_HEAD.NOT_BUILT_IN SSP',
    ]);
  });
});
