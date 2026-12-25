import moment from 'moment';

import 'moment/locale/de';

import german from '../../../../assets/i18n/de.json';
import english from '../../../../assets/i18n/en.json';
import type {
  ProgramCell,
  ShotRow,
} from '../../../../stores/baristamode/barista-view-rules';
import { fileTranslator } from '../../../../test-utils/translator';
import { programTexts, ProgramWords, shotTexts } from '../barista-texts';
import { CELLS, ROWS, TODAY } from './example-day';

const DE: ProgramWords = {
  t: fileTranslator(german),
  language: 'de',
  today: TODAY,
};
const EN: ProgramWords = {
  t: fileTranslator(english),
  language: 'en',
  today: TODAY,
};
const [P1, P2, P3, M] = CELLS;
const [ROW] = ROWS;

describe('The words of the barista page', () => {
  let locale: string;
  beforeAll(() => (locale = moment.locale()));
  afterAll(() => moment.locale(locale));
  beforeEach(() => moment.locale('de'));

  describe('for a program', () => {
    it('are its target, how the last shot hit it and its lag', () => {
      expect(programTexts(P1, true, DE)).toEqual({
        name: 'P1',
        target: '36,0',
        last: { when: 'zuletzt', miss: '+0,4' },
        lag: { text: '0,80\u00a0s', isSettled: true },
        said: 'P1, Programm 1, Stopp bei 36,0 Gramm, letzter Shot: 0,4 Gramm über dem Ziel, Nachlauf 0,80 Sekunden, eingespielt',
      });
    });

    it('say how its lag does until that has settled, and its time only to a screen reader', () => {
      const learning = programTexts(P2, true, DE);
      expect(learning.lag).toEqual({ text: 'lernt noch', isSettled: false });
      expect(learning.said).toContain('Nachlauf 0,95 Sekunden, lernt noch');

      const varying = programTexts(P3, true, DE);
      expect(varying.lag).toEqual({ text: 'schwankt', isSettled: false });
      expect(varying.said).toContain('Nachlauf 0,90 Sekunden, schwankt');
    });

    it('name the day of a last shot that was not today', () => {
      const { last, said } = programTexts(P3, true, DE);
      expect(last).toEqual({ when: '12.\u00a0Dez.', miss: '+1,1' });
      expect(said).toContain(
        'letzter Shot am 12.\u00a0Dezember: 1,1 Gramm über dem Ziel',
      );
    });

    it('name its year as well once that is over', () => {
      const today = new Date(2027, 0, 2).getTime();
      const { last, said } = programTexts(P3, true, { ...DE, today });
      expect(last?.when).toBe('12.\u00a0Dez. 2026');
      expect(said).toContain(
        'letzter Shot am 12.\u00a0Dezember 2026: 1,1 Gramm',
      );
    });

    it('are its name and "off" where it stops at no weight', () => {
      expect(programTexts(M, true, DE)).toEqual({
        name: 'M',
        called: 'Manuell',
        said: 'M, Manuell, Stopp bei Gewicht: aus',
      });
    });

    it('leave out what its shots have hit once it is off', () => {
      const off: ProgramCell = { ...P1, stop: { ...P1.stop, weight: 0 } };
      expect(programTexts(off, true, DE)).toEqual({
        name: 'P1',
        called: 'Programm 1',
        said: 'P1, Programm 1, Stopp bei Gewicht: aus',
      });
    });

    it('have no last shot before there was one', () => {
      const cell: ProgramCell = { ...P1, lastHit: undefined };
      const { last, said } = programTexts(cell, true, DE);
      expect(last).toBeUndefined();
      expect(said).toBe(
        'P1, Programm 1, Stopp bei 36,0 Gramm, Nachlauf 0,80 Sekunden, eingespielt',
      );
    });

    it('are its target alone while no scale weighs the shots, and do not say that it stops', () => {
      expect(programTexts(P1, false, DE)).toEqual({
        name: 'P1',
        target: '36,0',
        said: 'P1, Programm 1, Ziel 36,0 Gramm',
      });
      expect(programTexts(M, false, DE)).toEqual(programTexts(M, true, DE));
    });
  });

  describe('for how far a shot is from its target', () => {
    const missed = (miss: number, words = DE) => {
      const { last, said } = programTexts(
        { ...P1, lastHit: { miss, at: ROW.at, isOfToday: true } },
        true,
        words,
      );
      return [last?.miss, /letzter Shot: ([^,]*(,\d)?[^,]*)/.exec(said)?.[1]];
    };

    for (const { miss, shown, said } of [
      { miss: 0.35, shown: '+0,4', said: '0,4 Gramm über dem Ziel' },
      { miss: -0.2, shown: '\u22120,2', said: '0,2 Gramm unter dem Ziel' },
      { miss: -12, shown: '\u221212,0', said: '12,0 Gramm unter dem Ziel' },
      { miss: 0, shown: '0,0', said: 'genau am Ziel' },
      // What is shown as nothing is said as nothing.
      { miss: 0.04, shown: '0,0', said: 'genau am Ziel' },
      { miss: -0.04, shown: '0,0', said: 'genau am Ziel' },
    ]) {
      it(`are "${shown}" for ${miss}, said "${said}"`, () => {
        expect(missed(miss)).toEqual([shown, said]);
      });
    }
  });

  describe('for a shot', () => {
    it('are its time, program, weight, how far that is from the target, and how long it took', () => {
      expect(shotTexts(ROW, DE)).toEqual({
        time: '08:12',
        program: 'P1',
        grams: '36,4',
        miss: '+0,4',
        duration: '0:29',
        said: '08:12, Programm 1, 36,4 Gramm, 0,4 Gramm über dem Ziel, 29 Sekunden, Graph anzeigen',
      });
    });

    it('do not say a weight that nobody has measured', () => {
      const row: ShotRow = { ...ROW, grams: undefined, miss: undefined };
      const { grams, miss, said } = shotTexts(row, DE);
      expect([grams, miss]).toEqual([undefined, undefined]);
      expect(said).toBe(
        '08:12, Programm 1, ohne Gewicht, 29 Sekunden, Graph anzeigen',
      );
    });

    it('are its weight alone where its program had no target', () => {
      const { grams, miss, said } = shotTexts({ ...ROW, miss: undefined }, DE);
      expect([grams, miss]).toEqual(['36,4', undefined]);
      expect(said).toBe(
        '08:12, Programm 1, 36,4 Gramm, 29 Sekunden, Graph anzeigen',
      );
    });

    it('call the program without a number by its name', () => {
      const { program, said } = shotTexts({ ...ROW, program: 'M' }, DE);
      expect(program).toBe('M');
      expect(said).toContain('08:12, Manuell, 36,4 Gramm');
    });

    it('say that the machine has not named its program', () => {
      const { program, said } = shotTexts({ ...ROW, program: '' }, DE);
      expect(program).toBe('–');
      expect(said).toContain('08:12, Programm unbekannt, 36,4 Gramm');
    });

    it('count in minutes from one on', () => {
      const { duration, said } = shotTexts({ ...ROW, seconds: 72 }, DE);
      expect(duration).toBe('1:12');
      expect(said).toContain('1 Minute 12 Sekunden');
    });
  });

  it('are there in English as well', () => {
    moment.locale('en');
    expect(CELLS.map((cell) => programTexts(cell, true, EN).said)).toEqual([
      'P1, Program 1, stop at 36.0 grams, last shot: 0.4 grams over the target, Lag 0.80 seconds, settled',
      'P2, Program 2, stop at 40.0 grams, last shot: 0.3 grams over the target, Lag 0.95 seconds, still learning',
      'P3, Program 3, stop at 32.0 grams, last shot on December\u00a012: 1.1 grams over the target, Lag 0.90 seconds, unstable',
      'M, Manual, Stop at weight: off',
    ]);
    expect(programTexts(P3, true, EN).last?.when).toBe('Dec\u00a012');
    expect(ROWS.map((row) => shotTexts(row, EN).said)).toEqual([
      '08:12, Program 1, 36.4 grams, 0.4 grams over the target, 29 seconds, Show graph',
      '07:58, Program 1, 35.8 grams, 0.2 grams under the target, 27 seconds, Show graph',
      '07:41, Program 2, 40.3 grams, 0.3 grams over the target, 31 seconds, Show graph',
    ]);
  });
});
