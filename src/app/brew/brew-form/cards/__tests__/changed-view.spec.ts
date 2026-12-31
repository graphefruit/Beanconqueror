import english from '../../../../../assets/i18n/en.json';
import {
  kitchen,
  open,
  sourcesOf,
} from '../../../../../stores/brews/__tests__/kitchen-to-brew-in';
import { chooseBean } from '../../../../../stores/brews/brew-choice-rules';
import { fileTranslator } from '../../../../../test-utils/translator';
import { changedView } from '../changed-view';

const WORDS = { t: fileTranslator(english), language: 'en' };

describe('the line for what a choice has changed', () => {
  const { draft } = open({ by: 'method', method: 'espresso' }).entry;

  it('names each field that another bean has moved', () => {
    const { change } = chooseBean(
      draft,
      { bean: 'brazil' },
      sourcesOf(kitchen()),
    );

    expect(changedView(change, WORDS)?.text).toBe('Grind Setting');
  });

  it('is not there where nothing has followed, or nothing was chosen', () => {
    const { change } = chooseBean(
      draft,
      { bean: 'brazil' },
      sourcesOf(kitchen()),
    );

    expect(changedView(undefined, WORDS)).toBeUndefined();
    expect(changedView({ ...change, fields: [] }, WORDS)).toBeUndefined();
  });
});
