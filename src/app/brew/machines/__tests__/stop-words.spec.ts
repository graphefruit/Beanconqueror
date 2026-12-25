import german from '../../../../assets/i18n/de.json';
import english from '../../../../assets/i18n/en.json';
import { sentenceText } from '../../../../interfaces/i18n/sentence';
import { fileTranslator } from '../../../../test-utils/translator';
import type { MachineFacts } from '../machine-face';
import { stopLine, stopPart, stopSource } from '../stop-words';

const EN = { t: fileTranslator(english), language: 'en' };
const DE = { t: fileTranslator(german), language: 'de' };

function facts(changes: Partial<MachineFacts> = {}): MachineFacts {
  return {
    method: 'lever',
    connected: true,
    phase: 'before',
    isGone: false,
    isWeighed: true,
    hasFirstDrip: true,
    ...changes,
  };
}

describe('what the app does at a weight', () => {
  const line = (grams: number, changes?: Partial<MachineFacts>, words = EN) =>
    sentenceText(stopLine(grams, facts(changes), 'It runs on', words));

  it('is to stop there, in the digits of values', () => {
    expect(stopLine(36.5, facts(), 'It runs on', DE)).toEqual([
      'Die App stoppt bei ',
      { number: '36,5', unit: 'g' },
    ]);
    expect(line(36)).toBe('The app stops at 36 g');
  });

  it('is nothing without one, or without a scale: then the shot goes on as said', () => {
    expect(line(0)).toBe('It runs on');
    expect(line(36, { isWeighed: false })).toBe('It runs on');
  });

  it('stands there afterwards as it was set, also once the scale is gone', () => {
    const phase = 'done';
    expect(line(36, { phase, isWeighed: false })).toBe('Stop at 36 g');
    expect(line(36, { phase }, DE)).toBe('Stopp bei 36 g');
    expect(line(0, { phase })).toBe('without a stop at weight');
    expect(line(0, { phase }, DE)).toBe('ohne Stopp bei Gewicht');
  });
});

describe('the weight to stop at, to read', () => {
  const value = (grams: number, changes?: Partial<MachineFacts>) =>
    sentenceText(stopPart(grams, facts(changes), EN).value);

  it('is named, and says the grams or that there are none', () => {
    expect(stopPart(36, facts(), DE)).toEqual({
      name: 'Stopp bei Gewicht',
      value: [{ number: '36', unit: 'g' }],
    });
    expect(value(0)).toBe('none');
  });

  it('says that nobody stops without a scale, but not of a shot that is over', () => {
    const isWeighed = false;
    expect(value(36, { isWeighed })).toBe('no stop without a scale');
    expect(value(0, { isWeighed })).toBe('no stop without a scale');
    expect(value(36, { isWeighed, phase: 'done' })).toBe('36 g');
    expect(value(0, { isWeighed, phase: 'done' })).toBe('none');
  });
});

describe('where the weight to stop at comes from', () => {
  it('is said in the words of the page of the machine, with the program', () => {
    expect(stopSource('own', 'P1', EN)).toBe('yours · P1');
    expect(stopSource('bean', 'P1', EN)).toBe('Per bean · P1');
    expect(stopSource('fixed', 'P2', DE)).toBe('Fester Wert · P2');
    expect(stopSource('last', 'Platz 14', DE)).toBe('Wie zuletzt · Platz 14');
    expect(stopSource('own', '', DE)).toBe('von dir');
  });

  it('is only the program where it came with the brew that is repeated', () => {
    expect(stopSource('form', 'P1', EN)).toBe('P1');
    expect(stopSource(undefined, 'P1', EN)).toBe('P1');
  });
});
