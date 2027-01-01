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
  machineRunsOn: false,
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
      'Aufnahme läuft noch',
      'Beim Verlassen endet die Aufnahme, die Kurve geht verloren.',
      'Weiter aufnehmen · Verwerfen',
    ]);
    expect(said({ about: 'newRecording' })).toEqual([
      'Aufnahme läuft noch',
      'Die neue Aufnahme geht sonst verloren. Die gespeicherte Brühung bleibt, wie sie war.',
      'Weiter aufnehmen · Verwerfen',
    ]);
    expect(said({ about: 'shot' })).toEqual([
      'Brühung noch nicht gespeichert',
      'Ohne Speichern gehen Kurve und Werte verloren.',
      'Speichern · Verwerfen · Zurück zur Brühung',
    ]);
    expect(said({ about: 'changes' })).toEqual([
      'Änderungen verwerfen?',
      'Die Brühung bleibt, wie sie gespeichert ist.',
      'Speichern · Verwerfen · Weiter bearbeiten',
    ]);
  });

  it('say that the machine runs on, which nobody stops with the form', () => {
    const words = { ...GERMAN, machineRunsOn: true };

    expect(said({ about: 'recording' }, words)[1]).toBe(
      'Beim Verlassen endet die Aufnahme, die Kurve geht verloren. Die Maschine läuft weiter.',
    );
    expect(said({ about: 'shot' }, words)[1]).not.toContain('Maschine');
  });

  it('are plain English, too, as most other languages show that until they are translated', () => {
    const text = (about: 'recording' | 'newRecording' | 'shot' | 'changes') =>
      said({ about }, ENGLISH)[1];

    expect(text('recording')).toBe(
      'Leaving ends the recording, and its curve is lost.',
    );
    expect(text('newRecording')).toBe(
      'If you leave now, the new recording is lost. The saved brew stays as it was.',
    );
    expect(text('shot')).toBe('Without saving, curve and values are lost.');
    expect(text('changes')).toBe('The brew stays as it is stored.');
  });

  it('ask whether to keep it, and say how long a draft waits', () => {
    expect(said({ about: 'draft' })).toEqual([
      'Brühung verlassen?',
      'Ein Entwurf bleibt, bis du die App beendest.',
      'Entwurf behalten · Verwerfen · Weiter ausfüllen',
    ]);
    expect(said({ about: 'draft' }, ENGLISH)).toEqual([
      'Leave this brew?',
      'A draft stays until you close the app.',
      'Keep draft · Discard · Keep filling in',
    ]);
  });

  it('name the draft that it would replace, by its time and its beans', () => {
    const text = (replaces: KeptEntry, words = GERMAN) =>
      said({ about: 'draft', replaces }, words)[1];

    expect(text(keptAt('2026-12-24T09:41'))).toBe(
      'Ein Entwurf bleibt, bis du die App beendest. Er ersetzt den von 09:41 (Kiambu AA).',
    );
    expect(text(keptAt('2026-12-23T21:15'), ENGLISH)).toBe(
      'A draft stays until you close the app. It replaces the one from yesterday, 21:15 (Kiambu AA).',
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
      'Ein Entwurf bleibt, bis du die App beendest. Er ersetzt den von 09:41 (Kiambu AA und Daterra).',
    );
  });

  it('say its time alone where its bean was deleted', () => {
    const replaces = keptAt('2026-12-24T09:41');
    const [, text] = said(
      { about: 'draft', replaces },
      { ...GERMAN, beanName: () => undefined },
    );

    expect(text).toBe(
      'Ein Entwurf bleibt, bis du die App beendest. Er ersetzt den von 09:41.',
    );
  });

  it('put first what loses nothing, and make that the main answer', () => {
    const answers = (question: LeaveQuestion) =>
      questionOf(question, GERMAN).answers.map(({ answer, isMain }) =>
        isMain ? `${answer}!` : answer,
      );

    expect(answers({ about: 'draft' })).toEqual(['keep!', 'discard', 'stay']);
    for (const about of ['recording', 'newRecording'] as const) {
      expect(answers({ about }))
        .withContext(about)
        .toEqual(['stay!', 'discard']);
    }
    for (const about of ['shot', 'changes'] as const) {
      expect(answers({ about }))
        .withContext(about)
        .toEqual(['save!', 'discard', 'stay']);
    }
  });
});
