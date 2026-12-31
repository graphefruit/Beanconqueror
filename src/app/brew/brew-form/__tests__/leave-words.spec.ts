import moment from 'moment';

import de from '../../../../assets/i18n/de.json';
import en from '../../../../assets/i18n/en.json';
import {
  brewAt,
  kitchen,
  NEW,
  open,
} from '../../../../stores/brews/__tests__/kitchen-to-brew-in';
import type { KeptEntry } from '../../../../stores/brews/brew-entry-open-rules';
import type { LeaveQuestion } from '../../../../stores/brews/brew-leave-rules';
import { fileTranslator } from '../../../../test-utils/translator';
import { LeaveWords, questionOf } from '../leave-words';

const NAMES: Readonly<Record<string, string>> = {
  kenya: 'Kiambu AA',
  brazil: 'Daterra',
};
const IN_ALL = {
  formats: { date: 'DD.MM.', withYear: 'DD.MM.YYYY' },
  now: moment('2026-12-24T18:00'),
  beanName: (uuid: string) => NAMES[uuid],
};
const GERMAN: LeaveWords = { ...IN_ALL, t: fileTranslator(de), language: 'de' };
const ENGLISH: LeaveWords = {
  ...IN_ALL,
  t: fileTranslator(en),
  language: 'en',
};

/** The last brew once more, put aside at that time. */
const keptAt = (time: string, stored = kitchen()): KeptEntry => ({
  ...open(NEW, stored),
  at: moment(time).unix(),
});

describe('the words of a question on leaving a brew', () => {
  const said = (question: LeaveQuestion, words = GERMAN) => {
    const { title, text, answers } = questionOf(question, words);
    return [title, text, answers.map((one) => one.text).join(' · ')];
  };

  it('are those of what would be lost', () => {
    expect(said({ about: 'recording' })).toEqual([
      'Aufnahme läuft',
      'Die Brühung ist noch nicht gespeichert.',
      'Weiter aufnehmen · Verwerfen',
    ]);
    expect(said({ about: 'newRecording' })).toEqual([
      'Aufnahme läuft',
      'Die neue Aufnahme geht sonst verloren. Die gespeicherte Brühung bleibt, wie sie war.',
      'Weiter aufnehmen · Verwerfen',
    ]);
    expect(said({ about: 'shot' })).toEqual([
      'Noch nicht gespeichert',
      'Die aufgezeichnete Brühung geht sonst verloren.',
      'Zurück zur Brühung · Verwerfen',
    ]);
    expect(said({ about: 'changes' })).toEqual([
      'Änderungen nicht gespeichert',
      'Was du an dieser Brühung geändert hast, geht sonst verloren.',
      'Zurück zur Brühung · Verwerfen',
    ]);
  });

  it('are plain English, too, as most other languages show that until they are translated', () => {
    const text = (about: 'recording' | 'newRecording' | 'shot' | 'changes') =>
      said({ about }, ENGLISH)[1];

    expect(text('recording')).toBe('The brew is not saved yet.');
    expect(text('newRecording')).toBe(
      'If you leave now, the new recording is lost. The saved brew stays as it was.',
    );
    expect(text('shot')).toBe('If you leave now, the recorded brew is lost.');
    expect(text('changes')).toBe(
      'If you leave now, your changes to this brew are lost.',
    );
  });

  it('ask whether to keep it, and say how long a draft waits', () => {
    expect(said({ about: 'draft' })).toEqual([
      'Als Entwurf behalten?',
      'Deine nächste neue Brühung beginnt damit. Beendest du die App, geht er verloren.',
      'Behalten · Zurück zur Brühung · Verwerfen',
    ]);
    expect(said({ about: 'draft' }, ENGLISH)).toEqual([
      'Keep as draft?',
      'You can continue it with your next new brew. It is lost if you close the app completely.',
      'Keep · Back to the brew · Discard',
    ]);
  });

  it('name the draft that it would replace, by its time and its beans', () => {
    const text = (replaces: KeptEntry, words = GERMAN) =>
      said({ about: 'draft', replaces }, words)[1];

    expect(text(keptAt('2026-12-24T09:41'))).toBe(
      'Deine nächste neue Brühung beginnt damit. Er ersetzt den Entwurf von 09:41 (Kiambu AA).',
    );
    expect(text(keptAt('2026-12-23T21:15'), ENGLISH)).toBe(
      'You can continue it with your next new brew. It replaces the draft from yesterday, 21:15 (Kiambu AA).',
    );
    const blend = brewAt(50, {
      bean: 'kenya',
      method_of_preparation: 'v60',
      mill: 'comandante',
      bean_parts: [
        { bean: 'kenya', grind_weight: 10 },
        { bean: 'brazil', grind_weight: 5 },
      ],
    });
    expect(text(keptAt('2026-12-24T09:41', kitchen({ brews: [blend] })))).toBe(
      'Deine nächste neue Brühung beginnt damit. Er ersetzt den Entwurf von 09:41 (Kiambu AA und Daterra).',
    );
  });

  it('say its time alone where its bean was deleted', () => {
    const replaces = keptAt('2026-12-24T09:41');
    const [, text] = said(
      { about: 'draft', replaces },
      { ...GERMAN, beanName: () => undefined },
    );

    expect(text).toBe(
      'Deine nächste neue Brühung beginnt damit. Er ersetzt den Entwurf von 09:41.',
    );
  });

  it('put first what loses nothing, and make only "Keep" the main answer', () => {
    const answers = (question: LeaveQuestion) =>
      questionOf(question, GERMAN).answers.map(({ answer, isMain }) =>
        isMain ? `${answer}!` : answer,
      );

    expect(answers({ about: 'draft' })).toEqual(['keep!', 'stay', 'discard']);
    for (const about of [
      'recording',
      'newRecording',
      'shot',
      'changes',
    ] as const) {
      expect(answers({ about }))
        .withContext(about)
        .toEqual(['stay', 'discard']);
    }
  });
});
